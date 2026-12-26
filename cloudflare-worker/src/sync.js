/**
 * Lightweight Personal Sync Endpoint (Cloudflare KV)
 * Syncs ONLY tiny JSON state between Suraj's Phone & PC (favorites, follows,
 * theme, mindful prefs, dismissed picks, last channel). ZERO video traffic!
 */

const SYNC_KV_PREFIX = "personal_sync_v1_";
const SYNC_TTL_SEC = 90 * 86400; // 90 days
const MAX_PAYLOAD_BYTES = 16 * 1024;
const CODE_REGEX = /^[A-Z0-9]{6}$/;

export function normalizeSyncCode(raw) {
  const code = String(raw || "").trim().toUpperCase();
  return CODE_REGEX.test(code) ? code : "";
}

export async function handleSyncGet(url, env, corsHeaders) {
  const code = normalizeSyncCode(url.searchParams.get("code"));
  if (!code) {
    return jsonResp({ error: "Invalid sync code (expected 6 alphanumeric chars)" }, 400, corsHeaders);
  }
  const kv = env?.HIGHLIGHTS_KV;
  if (!kv) {
    return jsonResp({ error: "Sync KV not configured" }, 503, corsHeaders);
  }
  const raw = await kv.get(`${SYNC_KV_PREFIX}${code}`, "text");
  if (!raw) {
    return jsonResp({ error: "No sync profile found for code", code }, 404, corsHeaders);
  }
  return new Response(raw, {
    status: 200,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

export async function handleSyncPost(request, url, env, corsHeaders) {
  const code = normalizeSyncCode(url.searchParams.get("code"));
  if (!code) {
    return jsonResp({ error: "Invalid sync code (expected 6 alphanumeric chars)" }, 400, corsHeaders);
  }
  const kv = env?.HIGHLIGHTS_KV;
  if (!kv) {
    return jsonResp({ error: "Sync KV not configured" }, 503, corsHeaders);
  }

  let bodyText = "";
  try {
    bodyText = await request.text();
  } catch {
    return jsonResp({ error: "Failed to read body" }, 400, corsHeaders);
  }
  if (!bodyText || bodyText.length > MAX_PAYLOAD_BYTES) {
    return jsonResp({ error: "Payload empty or exceeds 16KB limit" }, 413, corsHeaders);
  }

  let parsed;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return jsonResp({ error: "Invalid JSON payload" }, 400, corsHeaders);
  }

  const sanitized = {
    code,
    updatedAt: Date.now(),
    favorites: Array.isArray(parsed.favorites)
      ? parsed.favorites.filter((x) => Number.isInteger(x) && x > 0).slice(0, 200)
      : [],
    followedShows: Array.isArray(parsed.followedShows)
      ? parsed.followedShows.map((s) => String(s).trim()).filter(Boolean).slice(0, 100)
      : [],
    dismissedShows: parsed.dismissedShows && typeof parsed.dismissedShows === "object"
      ? parsed.dismissedShows
      : {},
    themeMode: ["system", "light", "dark", "amoled"].includes(parsed.themeMode) ? parsed.themeMode : "system",
    sessionBudgetMin: Number.isFinite(parsed.sessionBudgetMin) ? Math.max(0, Math.min(240, Math.round(parsed.sessionBudgetMin))) : 45,
    windDownHour: Number.isFinite(parsed.windDownHour) ? Math.round(parsed.windDownHour) : 23,
    lastChannelId: Number.isInteger(parsed.lastChannelId) ? parsed.lastChannelId : -1,
    audioDspMode: ["off", "dialogue", "night"].includes(parsed.audioDspMode) ? parsed.audioDspMode : "dialogue",
    dataSaverHeight: [0, 480, 720, 1080].includes(parsed.dataSaverHeight) ? parsed.dataSaverHeight : 0,
    autoCcOnMute: Boolean(parsed.autoCcOnMute)
  };

  await kv.put(`${SYNC_KV_PREFIX}${code}`, JSON.stringify(sanitized), {
    expirationTtl: SYNC_TTL_SEC
  });

  return jsonResp({ ok: true, code, updatedAt: sanitized.updatedAt }, 200, corsHeaders);
}

function jsonResp(obj, status, corsHeaders) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}
