import type { AiPick, DailyAiCuration } from "../types";
import { formatIstTime, getIstDateString, normalizeEpochMs, PC_EXCLUDED_CHANNEL_IDS } from "./api";

const JUNK_TITLES = new Set([
  "live broadcast",
  "to be announced",
  "tba",
  "tbd",
  "off air",
  "off-air",
  "programming",
  "unknown",
  "upcoming program",
  "no information",
  "sign off",
]);

export function isJunkHighlightTitle(rawTitle: string): boolean {
  if (!rawTitle || typeof rawTitle !== "string") return true;
  const title = rawTitle.trim();
  if (title.length < 3) return true;
  if (JUNK_TITLES.has(title.toLowerCase())) return true;
  if (/^[A-Z0-9]{2,}_[A-Z0-9]{4,}$/.test(title)) return true;
  if (/^[A-Z]{2,}\d{5,}$/.test(title)) return true;
  if (!/[a-zA-Z\u0900-\u097F]/.test(title)) return true;
  return false;
}

export function parseCloudflareHighlights(rawJson: string, nowMs = Date.now()): DailyAiCuration | null {
  if (!rawJson || typeof rawJson !== "string") return null;

  let parsed: Record<string, unknown>;
  try {
    const data = JSON.parse(rawJson);
    if (!data || typeof data !== "object") return null;
    parsed = data as Record<string, unknown>;
  } catch {
    return null;
  }

  const rawList = parsed.daily_top_5;
  if (!Array.isArray(rawList)) return null;

  const rawSource = typeof parsed.source === "string" ? parsed.source.trim().toLowerCase() : "";
  const source = rawSource.startsWith("cloudflare")
    ? rawSource
    : rawSource
      ? `cloudflare-${rawSource}`
      : "cloudflare-edge";
  const badge = rawSource.includes("gemini") ? "Curated" : "Pick";
  const generatedAt = normalizeEpochMs(parsed.generated_at);
  const updatedAtMs = generatedAt || nowMs;
  const istDate =
    typeof parsed.ist_date === "string" && parsed.ist_date.trim().length > 0
      ? parsed.ist_date.trim()
      : getIstDateString(new Date(updatedAtMs));

  const topPicks: AiPick[] = [];
  const seenSlots = new Set<string>();
  const seenTitles = new Set<string>();
  for (const entry of rawList) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const title = String(item.title ?? "").replace(/\s+/g, " ").trim();
    if (isJunkHighlightTitle(title)) continue;

    const endEpoch = normalizeEpochMs(item.end ?? item.endEpoch);
    if (endEpoch <= nowMs) continue;

    const startEpoch = normalizeEpochMs(item.start ?? item.startEpoch);
    const channelId = Number(item.channel_id ?? item.channelId);
    if (!Number.isInteger(channelId) || channelId <= 0 || PC_EXCLUDED_CHANNEL_IDS.has(channelId)) continue;

    const slotKey = `${channelId}_${startEpoch}`;
    const titleKey = `${channelId}_${title.toLowerCase()}`;
    if (seenSlots.has(slotKey) || seenTitles.has(titleKey)) continue;
    seenSlots.add(slotKey);
    seenTitles.add(titleKey);

    const channelName = String(item.channel_name ?? item.channelName ?? "VibeTV").trim() || "VibeTV";
    const startTimeStr =
      typeof item.start_time_str === "string" && item.start_time_str.trim().length > 0
        ? item.start_time_str.trim()
        : typeof item.startTimeStr === "string" && item.startTimeStr.trim().length > 0
          ? item.startTimeStr.trim()
          : startEpoch
            ? formatIstTime(startEpoch)
            : "";

    const reason = String(item.reason ?? item.desc ?? "Worth watching today")
      .replace(/[\r\n]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 100);

    topPicks.push({
      channelId,
      channelName,
      title,
      badge,
      reason,
      startEpoch,
      endEpoch,
      startTimeStr,
      isFollowed: Boolean(item.isFollowed),
      source,
    });
  }

  if (topPicks.length === 0) return null;

  return {
    istDate,
    updatedAtMs,
    model: source,
    source,
    topPicks,
  };
}

export async function fetchCloudflareHighlights(
  workerBaseUrl: string,
  nowMs = Date.now()
): Promise<DailyAiCuration | null> {
  const base = workerBaseUrl.replace(/\/+$/, "");
  if (!base) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${base}/v1/epg/highlights`, { signal: controller.signal });
    if (!res.ok) return null;
    const cl = res.headers.get("content-length");
    if (cl && Number(cl) > 256 * 1024) return null;
    const rawText = await res.text();
    if (rawText.length > 256 * 1024) return null;
    return parseCloudflareHighlights(rawText, nowMs);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchHighlightsStatus(
  workerBaseUrl: string
): Promise<{ kvBound: boolean; source?: string; updatedAt?: number } | null> {
  const base = workerBaseUrl.replace(/\/+$/, "");
  if (!base) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${base}/v1/epg/highlights/status`, { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    const lastRun =
      data.last_run && typeof data.last_run === "object"
        ? (data.last_run as Record<string, unknown>)
        : null;
    const updatedAtRaw = data.generated_at ?? data.updatedAt ?? lastRun?.last_run_at;
    const updatedAt = normalizeEpochMs(updatedAtRaw);
    return {
      kvBound: Boolean(data.kv_bound ?? data.kvBound),
      source: typeof data.source === "string" && data.source.trim() ? data.source.trim() : undefined,
      updatedAt: updatedAt > 0 ? updatedAt : undefined,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
