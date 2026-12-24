import type { AiPick, AppSettings, Channel, DailyAiCuration, EpgShow } from "../types";
import { fetchChannelCatalogue, formatIstTime, getIstDateString } from "./api";

const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
const FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-flash-latest",
  "gemini-3.6-flash",
  "gemini-2.5-flash-lite",
];

export async function runDailyGeminiCuration(
  channels: Channel[],
  settings: AppSettings,
  proxyPort = 0
): Promise<{ curation: DailyAiCuration; modelUsed: string }> {
  const apiKey = settings.geminiApiKey.trim();
  if (!apiKey) {
    throw new Error("Add your Gemini API key in Settings first.");
  }

  const istDate = getIstDateString();
  const now = Date.now();
  const slotLookup = new Map<string, { channel: Channel; show: EpgShow }>();
  const promptLines: string[] = [
    `You are VibeTV's calm, mindful daily TV curator for an Indian viewer (IST, date ${istDate}).`,
    "The viewer wants a FINITE, intentional alternative to endless scrolling — 5 rewarding picks.",
  ];

  if (settings.favoriteChannelIds.length > 0) {
    promptLines.push(`FAVORITE CHANNEL IDs: ${settings.favoriteChannelIds.join(",")}`);
  }
  if (settings.followedShows.length > 0) {
    promptLines.push(`FOLLOWED SHOWS: ${settings.followedShows.slice(0, 12).join("; ")}`);
  }
  const dismissed = Object.entries(settings.dismissedShows || {})
    .filter(([, exp]) => exp > now)
    .map(([k]) => k);
  if (dismissed.length > 0) {
    promptLines.push(`SKIP THESE: ${dismissed.slice(0, 20).join("; ")}`);
  }
  if (settings.windDownHour >= 18) {
    promptLines.push(`WIND-DOWN: After ${settings.windDownHour}:00 IST favor calmer documentaries or classic films.`);
  }

  promptLines.push(
    "",
    "Return JSON: { \"daily_top_5\": [{ \"channel_id\": int, \"slot_id\": int, \"badge\": \"2 words\", \"reason\": \"<85 chars\" }] }",
    "Pick 5 distinct channels with genuinely rewarding shows using ONLY exact channel_id and slot_id below:",
    ""
  );

  // Fetch 24h schedules in parallel (rich dist/epg_live.json + JioTV #506 + Worker fallback!)
  const catalogues = await Promise.all(
    channels.map(async (ch) => ({
      channel: ch,
      shows: (await fetchChannelCatalogue(settings.workerBaseUrl, ch.id, proxyPort).catch(() => [])).slice(0, 14),
    }))
  );

  let slotCounter = 1;
  for (const { channel, shows } of catalogues) {
    const valid = shows.filter(
      (s) => s.title && s.title.toLowerCase() !== "live broadcast" && s.endEpoch > now
    );
    if (valid.length === 0) continue;
    const favTag = settings.favoriteChannelIds.includes(channel.id) ? " [FAV]" : "";
    promptLines.push(`CHANNEL id=${channel.id} | ${channel.name}${favTag} | ${channel.category}`);
    for (const show of valid.slice(0, 10)) {
      const sid = slotCounter++;
      slotLookup.set(`${channel.id}:${sid}`, { channel, show });
      const desc = show.description ? ` — ${show.description.slice(0, 90)}` : "";
      promptLines.push(`  slot=${sid} | ${formatIstTime(show.startEpoch)} | ${show.title}${desc}`);
    }
  }

  if (slotLookup.size === 0) {
    throw new Error("No live 24h schedules available yet. Try Sync first.");
  }

  const prompt = promptLines.join("\n");
  const candidates = [
    settings.geminiModel || FALLBACK_MODELS[0],
    ...FALLBACK_MODELS.filter((m) => m !== settings.geminiModel),
  ];

  let lastErr = "Gemini request failed";
  for (const model of candidates) {
    try {
      const url = `${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.4,
          },
        }),
      });
      if (!res.ok) {
        lastErr = `Model ${model}: HTTP ${res.status}`;
        continue;
      }
      const data = await res.json();
      const rawText: string =
        data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      if (!rawText) {
        lastErr = `Model ${model}: empty response`;
        continue;
      }
      const parsed = JSON.parse(rawText);
      const arr: any[] = parsed.daily_top_5 || [];
      const topPicks: AiPick[] = [];
      const usedChannels = new Set<number>();

      for (const item of arr) {
        const key = `${item.channel_id}:${item.slot_id}`;
        const hit = slotLookup.get(key);
        if (!hit || usedChannels.has(hit.channel.id)) continue;
        usedChannels.add(hit.channel.id);
        topPicks.push({
          channelId: hit.channel.id,
          channelName: hit.channel.name,
          title: hit.show.title,
          badge: String(item.badge || "Worth Watching").slice(0, 22),
          reason: String(item.reason || hit.show.description || "Curated for calm viewing").slice(0, 100),
          startEpoch: hit.show.startEpoch,
          endEpoch: hit.show.endEpoch,
          startTimeStr: formatIstTime(hit.show.startEpoch),
          isFollowed: settings.followedShows.some((f) =>
            hit.show.title.toLowerCase().includes(f.toLowerCase())
          ),
        });
        if (topPicks.length >= 5) break;
      }

      if (topPicks.length === 0) {
        lastErr = `Model ${model}: no grounded picks returned`;
        continue;
      }

      return {
        curation: {
          istDate,
          updatedAtMs: Date.now(),
          model,
          topPicks,
        },
        modelUsed: model,
      };
    } catch (e: any) {
      lastErr = e?.message || String(e);
    }
  }

  throw new Error(lastErr);
}
