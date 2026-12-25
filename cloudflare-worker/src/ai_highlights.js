/**
 * VibeTV AI Recommendations Engine (Cloudflare Workers + KV + Gemini API)
 *
 * Moves Daily Top 5 curation off client devices & GitHub Actions onto Cloudflare Edge.
 * - Reads live region-matched schedules from dist/epg_live.json
 * - Filters out filler/placeholder/raw-ID titles (e.g. "HF_A01059143U")
 * - Calls Gemini API (GEMINI_API_KEY Worker Secret) with ref-indexed candidates
 *   so the model can NEVER hallucinate fake shows, channels, or timestamps
 * - Persists curated Daily Top 5 in KV (HIGHLIGHTS_KV) across all edge PoPs
 * - Falls back cleanly to deterministic scoring if Gemini is unavailable
 */

export const KV_HIGHLIGHTS_KEY = "ai_daily_top_5_v1";
export const KV_META_KEY = "ai_highlights_meta_v1";
export const KV_COOLDOWN_KEY = "ai_refresh_cooldown_v1";
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

const DEFAULT_EPG_LIVE_URL = "https://raw.githubusercontent.com/naksh-07/VibeTv/vibetv-mobile/dist/epg_live.json";
const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const MAX_CANDIDATES = 60;
const PER_CHANNEL_LIMIT = 3;
const HIGHLIGHTS_TTL_SEC = 86400;   // 24 hours
const META_TTL_SEC = 7 * 86400;     // 7 days
const COOLDOWN_TTL_SEC = 600;       // 10 minutes
const GEMINI_TIMEOUT_MS = 12000;
const EPG_TIMEOUT_MS = 5000;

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
  "sign off"
]);

export function isJunkTitle(rawTitle) {
  if (!rawTitle || typeof rawTitle !== "string") return true;
  const title = rawTitle.trim();
  if (title.length < 3) return true;
  if (JUNK_TITLES.has(title.toLowerCase())) return true;
  // Raw internal broadcast feed codes like "HF_A01059143U" or "EPG123456"
  if (/^[A-Z0-9]{2,}_[A-Z0-9]{4,}$/.test(title)) return true;
  if (/^[A-Z]{2,}\d{5,}$/.test(title)) return true;
  // Titles that are only digits/symbols
  if (!/[a-zA-Z\u0900-\u097F]/.test(title)) return true;
  return false;
}

export function cleanChannelName(name) {
  if (!name || typeof name !== "string") return "VibeTV";
  return name.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim() || name.trim();
}

export function getIstDateString(ms) {
  const istMs = ms + 5.5 * 3600 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export function formatIstTime(ms) {
  const istDate = new Date(ms + 5.5 * 3600 * 1000);
  let hours = istDate.getUTCHours();
  const minutes = istDate.getUTCMinutes();
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${hours}:${minutes < 10 ? "0" : ""}${minutes} ${ampm}`;
}

function getIstHour(ms) {
  return new Date(ms + 5.5 * 3600 * 1000).getUTCHours();
}

function heuristicScore(candidate, nowMs) {
  let score = 0;
  const hour = getIstHour(candidate.start);
  if (hour >= 18 && hour <= 23) score += 25;
  else if (hour >= 8 && hour < 18) score += 12;
  else score += 4;

  if (candidate.start <= nowMs && candidate.end > nowMs) score += 15;
  else if (candidate.start <= nowMs + 6 * 3600 * 1000) score += 14;
  else if (candidate.start <= nowMs + 12 * 3600 * 1000) score += 10;

  if (candidate.desc && candidate.desc.length >= 25) score += 8;
  if (candidate.category === "Documentary" || candidate.category === "Wildlife" || candidate.category === "Science") score += 6;
  return score;
}

export function buildCandidatesFromLiveEpg(channels, epgData, nowMs) {
  const chMap = new Map();
  for (const ch of channels || []) {
    if (ch && typeof ch.id === "number") chMap.set(ch.id, ch);
  }

  const rawChannels = epgData?.channels || {};
  const horizonMs = nowMs + 24 * 3600 * 1000;
  const minEndMs = nowMs + 5 * 60 * 1000;
  const perChannelBuckets = [];

  for (const [cidStr, shows] of Object.entries(rawChannels)) {
    const cid = Number(cidStr);
    const ch = chMap.get(cid);
    if (!ch || !Array.isArray(shows) || shows.length === 0) continue;

    const seenTitles = new Set();
    const chShows = [];

    for (const sh of shows) {
      const start = Number(sh?.start || 0);
      const end = Number(sh?.end || 0);
      if (!start || !end || end <= start || end <= minEndMs || start > horizonMs) continue;

      const title = String(sh?.title || "").replace(/\s+/g, " ").trim();
      if (isJunkTitle(title)) continue;

      const normTitle = title.toLowerCase();
      if (seenTitles.has(normTitle)) continue;
      seenTitles.add(normTitle);

      const desc = String(sh?.desc || "").replace(/\s+/g, " ").trim().slice(0, 140);
      const item = {
        channel_id: cid,
        channel_name: cleanChannelName(ch.name),
        category: ch.category || "Featured",
        language: ch.language || "eng",
        title,
        desc,
        start,
        end,
        start_time_str: formatIstTime(start)
      };
      item._score = heuristicScore(item, nowMs);
      chShows.push(item);
    }

    if (chShows.length === 0) continue;
    chShows.sort((a, b) => b._score - a._score || a.start - b.start);
    perChannelBuckets.push(chShows.slice(0, PER_CHANNEL_LIMIT));
  }

  // Round-robin across channels so every active channel gets represented in the prompt
  const selected = [];
  for (let round = 0; round < PER_CHANNEL_LIMIT && selected.length < MAX_CANDIDATES; round++) {
    for (const bucket of perChannelBuckets) {
      if (bucket[round]) {
        selected.push(bucket[round]);
        if (selected.length >= MAX_CANDIDATES) break;
      }
    }
  }

  return selected.map((item, idx) => ({
    ref: idx,
    channel_id: item.channel_id,
    channel_name: item.channel_name,
    category: item.category,
    language: item.language,
    title: item.title,
    desc: item.desc,
    start: item.start,
    end: item.end,
    start_time_str: item.start_time_str,
    _score: item._score
  }));
}

function toPublicPick(candidate, reason) {
  const cleanedReason = String(reason || "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);

  return {
    channel_id: candidate.channel_id,
    channel_name: candidate.channel_name,
    language: candidate.language,
    title: candidate.title,
    desc: candidate.desc || "",
    reason: cleanedReason || `${candidate.category} pick`,
    start: candidate.start,
    end: candidate.end,
    start_time_str: candidate.start_time_str
  };
}

export function deterministicTop5(candidates, existingPicks = []) {
  const usedChannels = new Set(existingPicks.map(p => p.channel_id));
  const picks = [...existingPicks];
  const sorted = [...candidates].sort((a, b) => (b._score || 0) - (a._score || 0) || a.start - b.start);

  for (const c of sorted) {
    if (picks.length >= 5) break;
    if (usedChannels.has(c.channel_id)) continue;
    usedChannels.add(c.channel_id);
    const hour = getIstHour(c.start);
    const slot = (hour >= 18 && hour <= 23) ? "Prime-time" : "Featured";
    picks.push(toPublicPick(c, `${slot} ${c.category.toLowerCase()} pick`));
  }

  picks.sort((a, b) => a.start - b.start);
  return picks.slice(0, 5);
}

function extractJsonText(geminiResponse) {
  const parts = geminiResponse?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return "";
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    if (p && !p.thought && typeof p.text === "string" && p.text.trim()) {
      return p.text.trim();
    }
  }
  return "";
}

export async function curateWithGemini(candidates, env, nowMs) {
  const apiKey = env?.GEMINI_API_KEY;
  if (!apiKey || candidates.length === 0) {
    return { picks: [], usedGemini: false, error: apiKey ? "no_candidates" : "missing_api_key", model: null };
  }

  const model = (env?.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
  const compactList = candidates.map(c => ({
    ref: c.ref,
    ch: c.channel_name,
    cat: c.category,
    lang: c.language,
    time: c.start_time_str,
    title: c.title,
    desc: c.desc ? c.desc.slice(0, 100) : ""
  }));

  const prompt = [
    `Current IST time: ${formatIstTime(nowMs)} (${getIstDateString(nowMs)}).`,
    "Select EXACTLY 5 standout upcoming TV shows from the JSON list below for a smart viewer in India.",
    "Rules:",
    "- Pick 5 DISTINCT channels (never repeat a channel).",
    "- Prefer high-craft documentaries, wildlife, science, history, automotive, cinema, or anime over generic filler.",
    "- Prefer English/Hindi titles with clear descriptions and prime-time IST slots when quality is close.",
    "- NEVER invent shows or timestamps; ONLY reference `ref` integers from the list.",
    "- Write a crisp, specific `reason` (4-8 words, English) describing why THAT exact show is worth watching.",
    'Return strictly JSON: {"picks":[{"ref":0,"reason":"..."}]}',
    "",
    JSON.stringify(compactList)
  ].join("\n");

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

  try {
    const resp = await fetch(`${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 512,
          responseMimeType: "application/json"
        }
      }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (!resp.ok) {
      const errBody = await resp.text().catch(() => "");
      return {
        picks: [],
        usedGemini: false,
        error: `gemini_http_${resp.status}:${errBody.slice(0, 160)}`,
        model
      };
    }

    const body = await resp.json();
    const jsonText = extractJsonText(body);
    if (!jsonText) {
      return { picks: [], usedGemini: false, error: "gemini_empty_text", model };
    }

    const parsed = JSON.parse(jsonText);
    const rawPicks = Array.isArray(parsed?.picks) ? parsed.picks : [];
    const byRef = new Map(candidates.map(c => [c.ref, c]));
    const usedChannels = new Set();
    const validated = [];

    for (const item of rawPicks) {
      const ref = Number(item?.ref);
      const candidate = byRef.get(ref);
      if (!candidate || usedChannels.has(candidate.channel_id)) continue;
      usedChannels.add(candidate.channel_id);
      validated.push(toPublicPick(candidate, item?.reason));
      if (validated.length >= 5) break;
    }

    if (validated.length === 0) {
      return { picks: [], usedGemini: false, error: "gemini_no_valid_refs", model };
    }

    validated.sort((a, b) => a.start - b.start);
    return { picks: validated, usedGemini: true, error: null, model };
  } catch (err) {
    clearTimeout(timeoutId);
    return {
      picks: [],
      usedGemini: false,
      error: `gemini_err:${err?.name === "AbortError" ? "timeout" : (err?.message || "unknown")}`,
      model
    };
  }
}

async function fetchLiveEpgJson(env) {
  const epgUrl = env?.UPSTREAM_EPG_LIVE_URL || DEFAULT_EPG_LIVE_URL;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), EPG_TIMEOUT_MS);

  try {
    const headers = { "User-Agent": DEFAULT_USER_AGENT };
    if (env?.GITHUB_TOKEN && epgUrl.includes("raw.githubusercontent.com")) {
      headers["Authorization"] = `Bearer ${env.GITHUB_TOKEN}`;
    }
    let resp = await fetch(epgUrl, { headers, signal: controller.signal });
    if (!resp.ok && headers["Authorization"]) {
      resp = await fetch(epgUrl, { headers: { "User-Agent": DEFAULT_USER_AGENT }, signal: controller.signal });
    }
    clearTimeout(timeoutId);
    if (!resp.ok) return null;
    return await resp.json();
  } catch (_) {
    clearTimeout(timeoutId);
    return null;
  }
}

export async function readAiHighlightsFromKv(env, nowMs) {
  if (!env?.HIGHLIGHTS_KV) return null;
  try {
    const data = await env.HIGHLIGHTS_KV.get(KV_HIGHLIGHTS_KEY, "json");
    if (!data || !Array.isArray(data.daily_top_5) || data.daily_top_5.length === 0) {
      return null;
    }
    const upcoming = data.daily_top_5.filter(item => !item?.end || item.end > nowMs);
    return {
      payload: { ...data, daily_top_5: upcoming },
      totalCount: data.daily_top_5.length,
      upcomingCount: upcoming.length
    };
  } catch (_) {
    return null;
  }
}

export async function readAiHighlightsMeta(env) {
  if (!env?.HIGHLIGHTS_KV) return null;
  try {
    return await env.HIGHLIGHTS_KV.get(KV_META_KEY, "json");
  } catch (_) {
    return null;
  }
}

export async function refreshAiHighlights(env, channels, options = {}) {
  const nowMs = options.nowMs || Date.now();
  const respectCooldown = Boolean(options.respectCooldown);
  const kv = env?.HIGHLIGHTS_KV || null;

  if (respectCooldown && kv) {
    try {
      const cooling = await kv.get(KV_COOLDOWN_KEY);
      if (cooling) {
        return { ok: false, skipped: true, reason: "cooldown_active" };
      }
    } catch (_) {}
  }

  // Mark cooldown before external API calls to avoid parallel cold-start storms
  if (kv) {
    try {
      await kv.put(KV_COOLDOWN_KEY, String(nowMs), { expirationTtl: COOLDOWN_TTL_SEC });
    } catch (_) {}
  }

  const epgData = await fetchLiveEpgJson(env);
  if (!epgData) {
    const meta = {
      last_run_at: nowMs,
      last_status: "epg_unavailable",
      last_error: "failed_to_fetch_epg_live",
      model: env?.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
      ist_date: getIstDateString(nowMs),
      candidate_count: 0
    };
    if (kv) {
      try { await kv.put(KV_META_KEY, JSON.stringify(meta), { expirationTtl: META_TTL_SEC }); } catch (_) {}
    }
    console.log(JSON.stringify({ event: "ai_highlights_refresh", ...meta }));
    return { ok: false, reason: "epg_unavailable", meta };
  }

  const candidates = buildCandidatesFromLiveEpg(channels, epgData, nowMs);
  if (candidates.length === 0) {
    const meta = {
      last_run_at: nowMs,
      last_status: "no_candidates",
      last_error: "no_valid_upcoming_shows",
      model: env?.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
      ist_date: getIstDateString(nowMs),
      candidate_count: 0
    };
    if (kv) {
      try { await kv.put(KV_META_KEY, JSON.stringify(meta), { expirationTtl: META_TTL_SEC }); } catch (_) {}
    }
    console.log(JSON.stringify({ event: "ai_highlights_refresh", ...meta }));
    return { ok: false, reason: "no_candidates", meta };
  }

  const geminiResult = await curateWithGemini(candidates, env, nowMs);
  const top5 = geminiResult.picks.length >= 5
    ? geminiResult.picks
    : deterministicTop5(candidates, geminiResult.picks);

  const payload = {
    generated_at: nowMs,
    timezone: "Asia/Kolkata",
    source: geminiResult.usedGemini ? "cloudflare-gemini" : "cloudflare-heuristic",
    model: geminiResult.usedGemini ? geminiResult.model : null,
    ist_date: getIstDateString(nowMs),
    daily_top_5: top5
  };

  const meta = {
    last_run_at: nowMs,
    last_status: geminiResult.usedGemini ? "ok_gemini" : "ok_heuristic_fallback",
    last_error: geminiResult.error,
    model: geminiResult.model || env?.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
    ist_date: payload.ist_date,
    candidate_count: candidates.length,
    pick_count: top5.length
  };

  if (kv) {
    try {
      await Promise.all([
        kv.put(KV_HIGHLIGHTS_KEY, JSON.stringify(payload), { expirationTtl: HIGHLIGHTS_TTL_SEC }),
        kv.put(KV_META_KEY, JSON.stringify(meta), { expirationTtl: META_TTL_SEC })
      ]);
    } catch (err) {
      meta.kv_error = err?.message || "kv_write_failed";
    }
  }

  console.log(JSON.stringify({ event: "ai_highlights_refresh", ...meta }));
  return { ok: true, payload, meta };
}

export async function timingSafeEqualStrings(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b))
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}
