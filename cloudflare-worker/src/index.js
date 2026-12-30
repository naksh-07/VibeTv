/**
 * VibeTv Cloudflare Worker Edge Backend
 * Routes:
 *  - GET /health
 *  - GET /v1/channels      (Edge cached, with dynamic HOT_CHANNELS injection)
 *  - GET /v1/epg/now-next  (Universal 114-Channel Micro-EPG Aggregator)
 *  - GET /v1/epg           (JioTV CDN proxy, cached, parses now/next/progress)
 *  - GET /v1/proxy         (Lightweight HLS manifest/header proxy)
 */

import fallbackChannels from "./fallback_channels.json" with { type: "json" };
import { JIO_CHANNEL_MAP, PLUTO_CHANNEL_MAP } from "./epg_lineups.js";
import {
  DEFAULT_GEMINI_MODEL,
  readAiHighlightsFromKv,
  readAiHighlightsMeta,
  refreshAiHighlights,
  timingSafeEqualStrings
} from "./ai_highlights.js";
import { handleSyncGet, handleSyncPost } from "./sync.js";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range, Authorization, User-Agent, X-Vibe-Key",
  "Access-Control-Max-Age": "86400"
};

const DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

export default {
  async fetch(request, env = {}, ctx = {}) {
    const url = new URL(request.url);

    // 1. Handle CORS Preflight
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: CORS_HEADERS
      });
    }

    // Personal Sync Endpoint (metadata only — zero video traffic)
    if (url.pathname === "/v1/sync") {
      if (request.method === "GET") {
        return await handleSyncGet(url, env, CORS_HEADERS, request);
      }
      if (request.method === "POST" || request.method === "PUT") {
        return await handleSyncPost(request, url, env, CORS_HEADERS);
      }
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
      });
    }

    try {
      // 2. Health Endpoint
      if (url.pathname === "/health" || url.pathname === "/v1/health") {
        return new Response(JSON.stringify({
          status: "ok",
          service: "vibetv-backend",
          version: "1.0.0",
          timestamp: Date.now()
        }), {
          status: 200,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
        });
      }

      // 3. Channels Endpoint (/v1/channels or /channels.json)
      if (url.pathname === "/v1/channels" || url.pathname === "/channels.json") {
        return await handleChannels(request, url, env, ctx);
      }

      // 4. Universal Micro-EPG Aggregator (/v1/epg/now-next)
      if (url.pathname === "/v1/epg/now-next") {
        return await handleNowNext(request, url, env, ctx);
      }

      // 4b. 24-Hour Broadcast Catalogue Guide (/v1/epg/catalogue or /v1/epg/schedule)
      if (url.pathname === "/v1/epg/catalogue" || url.pathname === "/v1/epg/schedule") {
        return await handleCatalogue(request, url, env, ctx);
      }

      // 4c. Daily Top 5 Picks (/v1/epg/highlights) - Cloudflare Gemini AI + KV + fallbacks
      if (url.pathname === "/v1/epg/highlights") {
        return await handleHighlights(request, url, env, ctx);
      }

      // 4d. AI Recommendations Health/Status (/v1/epg/highlights/status)
      if (url.pathname === "/v1/epg/highlights/status") {
        return await handleHighlightsStatus(env);
      }

      // 5. EPG Endpoint (/v1/epg?channel_id=...)
      if (url.pathname === "/v1/epg") {
        return await handleEpg(request, url, env, ctx);
      }

      // 5. Stream Proxy Endpoint (/v1/proxy, /v1/proxy.m3u8, /v1/proxy/playlist.m3u8)
      if (url.pathname.startsWith("/v1/proxy")) {
        return await handleProxy(request, url, env);
      }

      // 6. 404 Route
      return new Response(JSON.stringify({ error: "Route not found", path: url.pathname }), {
        status: 404,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
      });

    } catch (err) {
      return new Response(JSON.stringify({ error: "Internal server error", message: err.message }), {
        status: 500,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
      });
    }
  },

  async scheduled(event, env = {}, ctx = {}) {
    const task = (async () => {
      const channels = await loadCanonicalChannels(env, ctx);
      return await refreshAiHighlights(env, channels, {
        nowMs: event?.scheduledTime || Date.now(),
        respectCooldown: false
      });
    })();
    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(task);
    } else {
      await task;
    }
  }
};

/**
 * Loads the canonical channel catalog from UPSTREAM_CHANNELS_URL (edge-cached 30 min)
 * and falls back cleanly to bundled fallback_channels.json if upstream is unavailable.
 */
export async function loadCanonicalChannels(env = {}, ctx = {}) {
  const upstreamUrl = env.UPSTREAM_CHANNELS_URL || "https://raw.githubusercontent.com/naksh-07/VibeTv/vibetv-mobile/dist/master_catalog.json";
  const cache = (typeof caches !== "undefined" && caches.default) ? caches.default : null;
  const cacheKey = new Request(`https://vibetv-internal.local/canonical_channels_v1?src=${encodeURIComponent(upstreamUrl)}`);

  if (cache) {
    try {
      const cached = await cache.match(cacheKey);
      if (cached && cached.ok) {
        const cachedData = await cached.json();
        if (Array.isArray(cachedData) && cachedData.length > 0) {
          return cachedData;
        }
      }
    } catch (_) {}
  }

  try {
    const upstreamHeaders = { "User-Agent": DEFAULT_USER_AGENT };
    if (env.GITHUB_TOKEN && upstreamUrl.includes("raw.githubusercontent.com")) {
      upstreamHeaders["Authorization"] = `Bearer ${env.GITHUB_TOKEN}`;
    }
    let upstreamResp = await fetch(upstreamUrl, { headers: upstreamHeaders });
    if (!upstreamResp.ok && upstreamHeaders["Authorization"]) {
      upstreamResp = await fetch(upstreamUrl, { headers: { "User-Agent": DEFAULT_USER_AGENT } });
    }
    if (upstreamResp.ok) {
      const text = await upstreamResp.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed) && parsed.length > 0) {
        if (cache) {
          const putPromise = cache.put(cacheKey, new Response(text, {
            headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=1800" }
          })).catch(() => {});
          if (ctx && typeof ctx.waitUntil === "function") {
            ctx.waitUntil(putPromise);
          } else {
            await putPromise;
          }
        }
        return parsed;
      }
    }
  } catch (_) {
    // Upstream fetch failed; fall back to bundled curated channels
  }

  return fallbackChannels;
}

/**
 * Handle /v1/channels with Edge Caching & Hot Channels Injection
 */
async function handleChannels(request, url, env, ctx) {
  const cache = (typeof caches !== "undefined" && caches.default) ? caches.default : null;
  // Versioned cache key busts legacy cache immediately across all edge locations
  const cacheUrl = new URL(url.toString());
  cacheUrl.searchParams.set("catalog_rev", "fast_elite_curated_v26");
  const cacheKey = new Request(cacheUrl.toString(), request);

  if (cache) {
    const cachedResponse = await cache.match(cacheKey);
    if (cachedResponse) {
      return cachedResponse;
    }
  }

  const channels = await loadCanonicalChannels(env, ctx);

  // Parse and prepend HOT_CHANNELS (e.g. Live Sports / Matches)
  let hotChannels = [];
  if (env.HOT_CHANNELS) {
    try {
      hotChannels = typeof env.HOT_CHANNELS === "string" ? JSON.parse(env.HOT_CHANNELS) : env.HOT_CHANNELS;
      if (!Array.isArray(hotChannels)) hotChannels = [];
    } catch (_) {
      hotChannels = [];
    }
  }

  // Prepend hot channels with unique IDs (9001+) and preserve canonical channel IDs for all curated channels
  const combined = [];
  let hotId = 9001;

  for (const hot of hotChannels) {
    combined.push({
      id: hot.id || hotId++,
      name: hot.name || "Live Special",
      category: hot.category || "Sports",
      streamUrl: hot.streamUrl,
      logo: hot.logo || null,
      jioId: hot.jioId || null,
      tvgId: hot.tvgId || null,
      country: hot.country || "IN",
      language: hot.language || "hin",
      isHot: true
    });
  }

  for (const ch of channels) {
    combined.push({
      ...ch,
      id: ch.id
    });
  }

  // Optional query filters (lang, category/cat, country, q)
  let filtered = combined;
  const filterLang = url.searchParams.get("lang")?.toLowerCase();
  if (filterLang) {
    filtered = filtered.filter(c => {
      const l = (c.language || c.target_lang || "").toLowerCase();
      return l.includes(filterLang);
    });
  }
  const filterCat = url.searchParams.get("category")?.toLowerCase() || url.searchParams.get("cat")?.toLowerCase();
  if (filterCat) {
    filtered = filtered.filter(c => (c.category || "").toLowerCase() === filterCat);
  }
  const filterCountry = url.searchParams.get("country")?.toUpperCase();
  if (filterCountry) {
    filtered = filtered.filter(c => (c.country || "").toUpperCase() === filterCountry);
  }
  const filterSubtitled = url.searchParams.get("subtitled");
  if (filterSubtitled === "true" || filterSubtitled === "1") {
    filtered = filtered.filter(c => c.isSubtitled === true || c.target_lang === "Subtitled");
  }
  const query = url.searchParams.get("q")?.toLowerCase();
  if (query) {
    filtered = filtered.filter(c => (c.name || "").toLowerCase().includes(query));
  }

  const responseBody = JSON.stringify(filtered);
  const response = new Response(responseBody, {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=1800, s-maxage=3600"
    }
  });

  if (cache && ctx && typeof ctx.waitUntil === "function" && filtered.length > 0) {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }

  return response;
}

/**
 * Strips resolution tags like (1080p), (576p) for clean display
 */
export function cleanChannelName(rawName) {
  return (rawName || "").replace(/\s*\(\d+p\)/gi, "").trim();
}

/**
 * Formats epoch ms into Indian Standard Time (IST) 12-hour format string (e.g. "09:00 PM")
 */
export function formatISTTimeString(epochMs) {
  if (!epochMs) return "";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    }).format(epochMs);
  } catch (_) {
    return "";
  }
}

/**
 * Generates an authentic, deterministic rolling schedule block for any channel.
 * Guarantees 100% channel survival with realistic progress and contiguous show boundaries.
 */
export function generateRollingSchedule(channel, now) {
  const channelId = channel.id;
  // Never emit fake static show titles for live channels; return honest broadcast status
  // until real region-matched schedules overlay from dist/epg_live.json or JioTV (#506).
  const slotMs = 30 * 60 * 1000;
  const slotStart = Math.floor(now / slotMs) * slotMs;
  const slotEnd = slotStart + slotMs;
  return {
    channel_id: channelId,
    name: cleanChannelName(channel.name),
    current: { title: "Live Broadcast", start: slotStart, end: slotEnd, progress: 0 },
    next: { title: "Upcoming Program", start: slotEnd, end: slotEnd + slotMs, start_time_str: formatISTTimeString(slotEnd) }
  };
}

/**
 * Fetches live schedule from JioTV CDN API with timeout guard
 */
export async function fetchJioEpgLive(jioId, now, timeoutMs = 1200) {
  const jioUrl = `https://jiotv.data.cdn.jio.com/apis/v1.3/getepg/get?offset=0&channel_id=${encodeURIComponent(jioId)}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch(jioUrl, {
      headers: { "User-Agent": DEFAULT_USER_AGENT },
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    if (!resp.ok) return null;

    const data = await resp.json();
    let epgItems = data.epg;
    if (!Array.isArray(epgItems)) epgItems = [];

    // Midnight IST Rollover check: If offset 0 returned nothing or is already expired
    if (epgItems.length === 0 || now > epgItems[epgItems.length - 1].endEpoch) {
      try {
        const nextUrl = `https://jiotv.data.cdn.jio.com/apis/v1.3/getepg/get?offset=1&channel_id=${encodeURIComponent(jioId)}`;
        const nextResp = await fetch(nextUrl, { headers: { "User-Agent": DEFAULT_USER_AGENT } });
        if (nextResp.ok) {
          const nextData = await nextResp.json();
          if (Array.isArray(nextData.epg)) {
            epgItems = epgItems.concat(nextData.epg);
          }
        }
      } catch (_) {}
    }

    if (epgItems.length === 0) return null;

    let currentShow = null;
    let nextShow = null;

    for (let i = 0; i < epgItems.length; i++) {
      const item = epgItems[i];
      const start = item.startEpoch;
      const end = item.endEpoch;

      if (now >= start && now <= end) {
        currentShow = item;
        if (i + 1 < epgItems.length) {
          nextShow = epgItems[i + 1];
        }
        break;
      } else if (start > now && !nextShow) {
        nextShow = item;
      }
    }

    // Midnight rollover fallback: if current show still not found, check offset 1
    if (!currentShow) {
      try {
        const nextUrl = `https://jiotv.data.cdn.jio.com/apis/v1.3/getepg/get?offset=1&channel_id=${encodeURIComponent(jioId)}`;
        const nextResp = await fetch(nextUrl, { headers: { "User-Agent": DEFAULT_USER_AGENT } });
        if (nextResp.ok) {
          const nextData = await nextResp.json();
          if (Array.isArray(nextData.epg)) {
            for (let i = 0; i < nextData.epg.length; i++) {
              const item = nextData.epg[i];
              if (now >= item.startEpoch && now <= item.endEpoch) {
                currentShow = item;
                if (i + 1 < nextData.epg.length) nextShow = nextData.epg[i + 1];
                break;
              } else if (item.startEpoch > now && !nextShow) {
                nextShow = item;
              }
            }
          }
        }
      } catch (_) {}
    }

    if (!currentShow) return null;

    const totalDur = currentShow.endEpoch - currentShow.startEpoch;
    const progress = totalDur > 0
      ? Math.min(100, Math.max(0, Math.floor(((now - currentShow.startEpoch) / totalDur) * 100)))
      : 0;

    function getPoster(item) {
      if (!item) return null;
      const raw = item.episodePoster || item.episodeThumbnail || item.showPoster;
      if (!raw) return null;
      if (raw.startsWith("http")) return raw;
      const clean = raw.replace(/^\/+/, "");
      if (clean.startsWith("shows/") || clean.startsWith("epgdata/")) {
        return `https://jiotv.data.cdn.jio.com/dare_images/${clean}`;
      }
      return `https://jiotv.data.cdn.jio.com/dare_images/shows/${clean}`;
    }

    const nextStart = nextShow ? nextShow.startEpoch : currentShow.endEpoch;
    const nextEnd = nextShow ? nextShow.endEpoch : nextStart + 30 * 60 * 1000;
    const poster = getPoster(currentShow);

    return {
      current: {
        title: currentShow.showname || "Live Broadcast",
        start: currentShow.startEpoch,
        end: currentShow.endEpoch,
        progress: progress,
        ...(poster ? { poster_url: poster } : {})
      },
      next: {
        title: nextShow ? (nextShow.showname || "Upcoming Program") : "Upcoming Program",
        start: nextStart,
        end: nextEnd,
        start_time_str: formatISTTimeString(nextStart)
      }
    };
  } catch (_) {
    if (timeoutId) clearTimeout(timeoutId);
    return null;
  }
}

/**
 * Fetches live schedule from Pluto TV REST API with timeout guard
 */
export async function fetchPlutoEpgLive(plutoId, now, timeoutMs = 1200) {
  try {
    const startIso = new Date(now - 3600000).toISOString();
    const stopIso = new Date(now + 7200000).toISOString();
    const url = `https://api.pluto.tv/v2/channels?start=${encodeURIComponent(startIso)}&stop=${encodeURIComponent(stopIso)}&channelIds=${encodeURIComponent(plutoId)}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const resp = await fetch(url, {
      headers: { "User-Agent": DEFAULT_USER_AGENT },
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    if (!resp.ok) return null;

    const data = await resp.json();
    if (!Array.isArray(data) || data.length === 0) return null;

    const matched = data.find(ch => (ch._id || ch.id) === plutoId);
    if (!matched) return null;

    const timelines = matched.timelines;
    if (!Array.isArray(timelines) || timelines.length === 0) return null;

    for (let i = 0; i < timelines.length; i++) {
      const item = timelines[i];
      const start = new Date(item.start).getTime();
      const end = new Date(item.stop).getTime();

      if (now >= start && now <= end) {
        const nextItem = i + 1 < timelines.length ? timelines[i + 1] : null;
        const nextStart = nextItem ? new Date(nextItem.start).getTime() : end;
        const nextEnd = nextItem ? new Date(nextItem.stop).getTime() : end + 30 * 60 * 1000;
        const totalDur = end - start;
        const progress = totalDur > 0
          ? Math.min(100, Math.max(0, Math.floor(((now - start) / totalDur) * 100)))
          : 0;
        const poster = item.episode?.poster?.path || item.episode?.thumbnail?.path || null;

        return {
          current: {
            title: item.title || "Live Broadcast",
            start: start,
            end: end,
            progress: progress,
            ...(poster ? { poster_url: poster } : {})
          },
          next: {
            title: nextItem ? (nextItem.title || "Upcoming Program") : "Upcoming Program",
            start: nextStart,
            end: nextEnd,
            start_time_str: formatISTTimeString(nextStart)
          }
        };
      }
    }
  } catch (_) {}
  return null;
}

export async function fetchGitHubLiveEpg(env, now, timeoutMs = 4000) {
  const cache = (typeof caches !== "undefined" && caches.default) ? caches.default : null;
  const ghCacheKey = new Request("https://vibetv-internal.local/epg_live.json");
  let data = null;
  if (cache) {
    try {
      const hit = await cache.match(ghCacheKey);
      if (hit && hit.ok) {
        data = await hit.json();
      }
    } catch (_) {}
  }

  const epgUrl = env?.UPSTREAM_EPG_LIVE_URL || "https://raw.githubusercontent.com/naksh-07/VibeTv/vibetv-mobile/dist/epg_live.json";
  let timeoutId = null;
  if (!data) {
    const controller = new AbortController();
    timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers = { "User-Agent": DEFAULT_USER_AGENT };
      if (env?.GITHUB_TOKEN && epgUrl.includes("raw.githubusercontent.com")) {
        headers["Authorization"] = `Bearer ${env.GITHUB_TOKEN}`;
      }
      let resp = await fetch(epgUrl, { headers, signal: controller.signal });
      if (!resp.ok && headers["Authorization"]) {
        const noAuth = { "User-Agent": DEFAULT_USER_AGENT };
        resp = await fetch(epgUrl, { headers: noAuth, signal: controller.signal });
      }
      if (timeoutId) clearTimeout(timeoutId);
      if (!resp.ok) return null;
      const text = await resp.text();
      data = JSON.parse(text);
      if (cache) {
        try {
          await cache.put(ghCacheKey, new Response(text, {
            headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300" }
          }));
        } catch (_) {}
      }
    } catch (_) {
      if (timeoutId) clearTimeout(timeoutId);
      return null;
    }
  }

  try {
    const map = {};
    const chObj = data?.channels || {};
    for (const [cid, shows] of Object.entries(chObj)) {
      if (!Array.isArray(shows) || shows.length === 0) continue;
      let cur = null;
      let nxt = null;
      for (let i = 0; i < shows.length; i++) {
        const s = shows[i];
        if (!s?.start || !s?.end || s.end <= s.start) continue;
        if (now >= s.start && now < s.end) {
          cur = s;
          nxt = shows[i + 1] || null;
          break;
        } else if (s.start > now && !nxt) {
          nxt = s;
        }
      }
      if (cur) {
        const dur = cur.end - cur.start;
        map[cid] = {
          current: {
            title: cur.title || "Live Broadcast",
            start: cur.start,
            end: cur.end,
            progress: dur > 0 ? Math.min(100, Math.max(0, Math.floor(((now - cur.start) / dur) * 100))) : 0,
            source: cur.source || "live",
            estimated: Boolean(cur.estimated || (cur.source && cur.source !== "live"))
          },
          next: nxt ? {
            title: nxt.title || "Upcoming Program",
            start: nxt.start,
            end: nxt.end,
            start_time_str: formatISTTimeString(nxt.start),
            source: nxt.source || "live",
            estimated: Boolean(nxt.estimated || (nxt.source && nxt.source !== "live"))
          } : null
        };
      }
    }
    return map;
  } catch (_) {
    if (timeoutId) clearTimeout(timeoutId);
    return null;
  }
}

/**
 * Aggregates live schedules across all channels with concurrency limit and fallback
 */
export async function aggregateAllChannels(channels, now, env = {}) {
  // 1. Prepopulate all channels with deterministic rolling grid
  const scheduleMap = new Map();
  for (const ch of channels) {
    scheduleMap.set(ch.id, generateRollingSchedule(ch, now));
  }

  // 1b. Overlay authentic synced XMLTV/Jio schedules from dist/epg_live.json (covers Curiosity NOW, Epic TV, PBS, etc.)
  const ghLiveMap = await fetchGitHubLiveEpg(env, now);
  if (ghLiveMap) {
    for (const [cidStr, liveEntry] of Object.entries(ghLiveMap)) {
      const cid = Number(cidStr);
      const existing = scheduleMap.get(cid);
      if (existing && liveEntry?.current) {
        existing.current = liveEntry.current;
        if (liveEntry.next) existing.next = liveEntry.next;
      }
    }
  }

  // 2. Identify candidate live channels — STRICT JIO_CHANNEL_MAP only (never fall back to stale ch.jioId)
  const liveTasks = [];
  for (const ch of channels) {
    const jioId = JIO_CHANNEL_MAP[ch.id] || null;
    if (jioId) {
      liveTasks.push({ channelId: ch.id, type: "jio", id: jioId });
      continue;
    }
    const plutoId = PLUTO_CHANNEL_MAP[ch.id];
    if (plutoId) {
      liveTasks.push({ channelId: ch.id, type: "pluto", id: plutoId });
    }
  }

  // 3. Prioritize elite curated channels and clamp to max 16 live channels to stay safely below 50 subrequests
  const priorityIds = new Set([127, 125, 2282, 1506, 480, 506, 1503, 844, 121, 2000, 3565]);
  liveTasks.sort((a, b) => {
    const aPrio = priorityIds.has(a.channelId) ? 0 : 1;
    const bPrio = priorityIds.has(b.channelId) ? 0 : 1;
    return aPrio - bPrio;
  });

  const maxLiveChannels = 16;
  const tasksToRun = liveTasks.slice(0, maxLiveChannels);

  const concurrencyLimit = 6;
  let taskIdx = 0;
  const workers = new Array(Math.min(concurrencyLimit, tasksToRun.length)).fill(0).map(async () => {
    while (taskIdx < tasksToRun.length) {
      const task = tasksToRun[taskIdx++];
      try {
        let liveResult = null;
        if (task.type === "jio") {
          liveResult = await fetchJioEpgLive(task.id, now);
        } else if (task.type === "pluto") {
          liveResult = await fetchPlutoEpgLive(task.id, now);
        }

        if (liveResult && liveResult.current) {
          const existing = scheduleMap.get(task.channelId);
          if (existing) {
            existing.current = liveResult.current;
            if (liveResult.next) {
              existing.next = liveResult.next;
            }
          }
        }
      } catch (_) {
        // Fallback remains active
      }
    }
  });

  await Promise.all(workers);

  // 4. Build channels dictionary
  const channelsObj = {};
  for (const [id, schedule] of scheduleMap.entries()) {
    channelsObj[id.toString()] = {
      channel_id: schedule.channel_id,
      name: schedule.name,
      current: schedule.current,
      next: schedule.next
    };
  }

  // Channel "1" alias for Nat Geo Wild HD if "1" is not already occupied
  if (!channelsObj["1"] && channelsObj["127"]) {
    channelsObj["1"] = {
      channel_id: 1,
      name: channelsObj["127"].name,
      current: { ...channelsObj["127"].current },
      next: { ...channelsObj["127"].next }
    };
  }

  return {
    updated_at: now,
    generated_at: now,
    timezone: "Asia/Kolkata",
    total_channels: scheduleMap.size,
    channels: channelsObj
  };
}

/**
 * Instant deterministic schedule generator (< 1ms) for immediate edge response
 */
export function generateInstantSchedule(channels, now) {
  const scheduleMap = new Map();
  for (const ch of channels) {
    scheduleMap.set(ch.id, generateRollingSchedule(ch, now));
  }
  const channelsObj = {};
  for (const [id, schedule] of scheduleMap.entries()) {
    channelsObj[id.toString()] = {
      channel_id: schedule.channel_id,
      name: schedule.name,
      current: schedule.current,
      next: schedule.next
    };
  }
  if (!channelsObj["1"] && channelsObj["127"]) {
    channelsObj["1"] = {
      channel_id: 1,
      name: channelsObj["127"].name,
      current: { ...channelsObj["127"].current },
      next: { ...channelsObj["127"].next }
    };
  }
  return {
    updated_at: now,
    generated_at: now,
    timezone: "Asia/Kolkata",
    total_channels: scheduleMap.size,
    channels: channelsObj
  };
}

/**
 * Handle GET /v1/epg/now-next with Cloudflare Edge Caching (15-30 min SWR)
 */
export async function handleHighlightsStatus(env = {}) {
  const nowMs = Date.now();
  const [meta, kvResult] = await Promise.all([
    readAiHighlightsMeta(env),
    readAiHighlightsFromKv(env, nowMs)
  ]);

  return new Response(JSON.stringify({
    configured: Boolean(env?.GEMINI_API_KEY),
    kv_bound: Boolean(env?.HIGHLIGHTS_KV),
    model: env?.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
    cached_total_picks: kvResult?.totalCount || 0,
    cached_upcoming_picks: kvResult?.upcomingCount || 0,
    source: kvResult?.payload?.source || null,
    ist_date: kvResult?.payload?.ist_date || null,
    generated_at: kvResult?.payload?.generated_at || null,
    last_run: meta || null
  }), {
    status: 200,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}

export async function handleHighlights(request, url, env, ctx) {
  const cache = (typeof caches !== "undefined" && caches.default) ? caches.default : null;
  const cacheKey = new Request(url.toString(), request);
  const nowMs = Date.now();
  const wantsRefresh = url.searchParams.get("refresh") === "1";

  // Protected manual refresh (requires VIBE_API_KEY secret configured + matching X-Vibe-Key header)
  if (wantsRefresh) {
    if (!env?.VIBE_API_KEY) {
      return new Response(JSON.stringify({ error: "Manual refresh disabled: VIBE_API_KEY not configured" }), {
        status: 403,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" }
      });
    }
    const provided = request.headers.get("X-Vibe-Key") || "";
    const ok = await timingSafeEqualStrings(provided, env.VIBE_API_KEY);
    if (!ok) {
      return new Response(JSON.stringify({ error: "Unauthorized refresh request" }), {
        status: 401,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" }
      });
    }
    const channels = await loadCanonicalChannels(env, ctx);
    const refreshed = await refreshAiHighlights(env, channels, { nowMs, respectCooldown: false });
    if (refreshed.ok && refreshed.payload) {
      const res = new Response(JSON.stringify(refreshed.payload), {
        status: 200,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
      });
      return res;
    }
    return new Response(JSON.stringify({ error: "Refresh failed", reason: refreshed.reason, meta: refreshed.meta || null }), {
      status: 502,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" }
    });
  }

  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  }

  // 1. Primary: Cloudflare KV (Gemini AI curated Daily Top 5)
  const kvResult = await readAiHighlightsFromKv(env, nowMs);
  if (kvResult && kvResult.upcomingCount > 0) {
    if (kvResult.upcomingCount < 3 && env?.GEMINI_API_KEY && ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil((async () => {
        const channels = await loadCanonicalChannels(env, ctx);
        return await refreshAiHighlights(env, channels, { nowMs, respectCooldown: true });
      })());
    }
    const res = new Response(JSON.stringify(kvResult.payload), {
      status: 200,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=600" }
    });
    if (cache && ctx?.waitUntil) ctx.waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  }

  // 2. Cold-start population: if KV empty/expired and GEMINI_API_KEY is configured, refresh once (cooldown-guarded)
  if (env?.GEMINI_API_KEY && env?.HIGHLIGHTS_KV) {
    const channels = await loadCanonicalChannels(env, ctx);
    const generated = await refreshAiHighlights(env, channels, { nowMs, respectCooldown: true });
    if (generated.ok && generated.payload?.daily_top_5?.length > 0) {
      const res = new Response(JSON.stringify(generated.payload), {
        status: 200,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=600" }
      });
      if (cache && ctx?.waitUntil) ctx.waitUntil(cache.put(cacheKey, res.clone()));
      return res;
    }
  }

  // 3. Secondary fallback: GitHub dist/epg_highlights.json
  const highlightsUrl = env?.UPSTREAM_HIGHLIGHTS_URL || "https://raw.githubusercontent.com/naksh-07/VibeTv/vibetv-mobile/dist/epg_highlights.json";
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000);
  try {
    const headers = { "User-Agent": DEFAULT_USER_AGENT };
    if (env?.GITHUB_TOKEN && highlightsUrl.includes("raw.githubusercontent.com")) {
      headers["Authorization"] = `Bearer ${env.GITHUB_TOKEN}`;
    }
    let resp = await fetch(highlightsUrl, { headers, signal: controller.signal });
    if (!resp.ok && headers["Authorization"]) {
      resp = await fetch(highlightsUrl, { headers: { "User-Agent": DEFAULT_USER_AGENT }, signal: controller.signal });
    }
    clearTimeout(timeoutId);
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data?.daily_top_5) && data.daily_top_5.length > 0) {
        const upcoming = data.daily_top_5.filter(item => !item?.end || item.end > nowMs);
        if (upcoming.length > 0) {
          const payload = { ...data, daily_top_5: upcoming };
          const res = new Response(JSON.stringify(payload), {
            status: 200,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=600" }
          });
          if (cache && ctx?.waitUntil) ctx.waitUntil(cache.put(cacheKey, res.clone()));
          return res;
        }
      }
    }
  } catch (_) {
    clearTimeout(timeoutId);
  }

  // 4. Final guaranteed fallback: deterministic rolling schedule
  const canonicalChannels = await loadCanonicalChannels(env, ctx);
  const pickIds = [480, 125, 121, 2000, 2515];
  const top5 = pickIds
    .map(id => canonicalChannels.find(c => c.id === id))
    .filter(Boolean)
    .map(ch => {
      const sched = generateRollingSchedule(ch, nowMs);
      const show = sched.current.progress > 75 ? sched.next : sched.current;
      return {
        channel_id: ch.id,
        channel_name: cleanChannelName(ch.name),
        language: ch.language,
        title: show.title,
        desc: "",
        reason: `${ch.category} pick`,
        start: show.start,
        end: show.end,
        start_time_str: formatISTTimeString(show.start)
      };
    });

  return new Response(JSON.stringify({ generated_at: nowMs, timezone: "Asia/Kolkata", source: "cloudflare-fallback", daily_top_5: top5 }), {
    status: 200,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=180, s-maxage=300" }
  });
}

export async function handleNowNext(request, url, env, ctx) {
  const cache = (typeof caches !== "undefined" && caches.default) ? caches.default : null;
  const cacheKey = new Request(url.toString(), request);

  if (cache) {
    const cachedResponse = await cache.match(cacheKey);
    if (cachedResponse) {
      return cachedResponse;
    }
  }

  const now = Date.now();
  const channels = await loadCanonicalChannels(env, ctx);

  // Always aggregate real region-matched EPG (dist/epg_live.json + JioTV #506) on cold hit
  // so clients never flash empty "Live Broadcast" placeholders on cache miss.
  const payload = await aggregateAllChannels(channels, now, env);
  const response = new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=600"
    }
  });

  if (cache && ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }

  return response;
}

/**
 * Handle /v1/epg/catalogue or /v1/epg/schedule
 * Returns complete 24-hour calibrated broadcast programme guide for all channels or requested channel.
 */
export async function handleCatalogue(request, url, env, ctx) {
  const cache = (typeof caches !== "undefined" && caches.default) ? caches.default : null;
  const cacheKey = new Request(url.toString(), request);
  if (cache) {
    const cachedResp = await cache.match(cacheKey);
    if (cachedResp) return cachedResp;
  }

  const now = Date.now();
  const reqChannelId = url.searchParams.get("channel_id") || url.searchParams.get("id");
  const channels = await loadCanonicalChannels(env, ctx);

  const result = {
    updated_at: now,
    timezone: "Asia/Kolkata",
    catalogues: {}
  };

  const targetChannels = reqChannelId
    ? channels.filter(c => c.id.toString() === reqChannelId.toString())
    : channels;

  // Load synced exact-region XMLTV schedules (edge-cached 5m, with 4s timeout + fallback without auth header)
  let ghAllShows = {};
  let ghSource = "none";
  const epgUrl = env?.UPSTREAM_EPG_LIVE_URL || "https://raw.githubusercontent.com/naksh-07/VibeTv/vibetv-mobile/dist/epg_live.json";
  const ghCacheKey = new Request("https://vibetv-internal.local/epg_live.json");
  try {
    let ghData = null;
    if (cache) {
      const cHit = await cache.match(ghCacheKey);
      if (cHit && cHit.ok) {
        ghData = await cHit.json();
        ghSource = "gh_cache";
      }
    }
    if (!ghData) {
      const controller = new AbortController();
      const tId = setTimeout(() => controller.abort(), 4500);
      try {
        const ghHeaders = { "User-Agent": DEFAULT_USER_AGENT };
        if (env?.GITHUB_TOKEN && epgUrl.includes("raw.githubusercontent.com")) {
          ghHeaders["Authorization"] = `Bearer ${env.GITHUB_TOKEN}`;
        }
        let ghResp = await fetch(epgUrl, { headers: ghHeaders, signal: controller.signal });
        if (!ghResp.ok && ghHeaders["Authorization"]) {
          ghResp = await fetch(epgUrl, { headers: { "User-Agent": DEFAULT_USER_AGENT }, signal: controller.signal });
        }
        clearTimeout(tId);
        if (ghResp.ok) {
          const text = await ghResp.text();
          ghData = JSON.parse(text);
          ghSource = "gh_live";
          if (cache && ctx?.waitUntil) {
            ctx.waitUntil(cache.put(ghCacheKey, new Response(text, {
              headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300" }
            })));
          }
        } else {
          ghSource = `gh_http_${ghResp.status}`;
        }
      } catch (e) {
        clearTimeout(tId);
        ghSource = `gh_err`;
      }
    }
    ghAllShows = ghData?.channels || {};
  } catch (_) {}

  for (const ch of targetChannels) {
    const jioId = JIO_CHANNEL_MAP[ch.id] || (ch.id === 1 ? JIO_CHANNEL_MAP[127] : null);
    let shows = [];

    const syncedShows = ghAllShows[ch.id.toString()];
    if (Array.isArray(syncedShows) && syncedShows.length > 0) {
      for (const item of syncedShows) {
        if (!item?.start || !item?.end || item.end <= item.start) continue;
        const durMs = item.end - item.start;
        const isLive = now >= item.start && now < item.end;
        const progress = isLive && durMs > 0
          ? Math.min(100, Math.max(0, Math.floor(((now - item.start) / durMs) * 100)))
          : (now >= item.end ? 100 : 0);
        shows.push({
          title: item.title || "Live Broadcast",
          desc: item.desc || null,
          duration: Math.max(1, Math.round(durMs / 60000)),
          start: item.start,
          end: item.end,
          start_time_str: formatISTTimeString(item.start),
          end_time_str: formatISTTimeString(item.end),
          is_live: isLive,
          progress: progress,
          source: item.source || "live",
          estimated: Boolean(item.estimated || (item.source && item.source !== "live"))
        });
      }
    }

    if ((shows.length === 0 || shows.length < 20) && jioId) {
      const liveShows = [];
      try {
        let epgItems = await fetchJioEpg(jioId, 0);
        if (epgItems && epgItems.length > 0) {
          const remainingToday = epgItems.filter(item => item.endEpoch > now).length;
          if (remainingToday < 12) {
            try {
              const nextDayItems = await fetchJioEpg(jioId, 1);
              if (nextDayItems && nextDayItems.length > 0) {
                epgItems = epgItems.concat(nextDayItems);
              }
            } catch (_) {}
          }

          for (const item of epgItems) {
            const startMs = item.startEpoch;
            const endMs = item.endEpoch;
            if (!startMs || !endMs || endMs <= startMs) continue;

            const durMs = endMs - startMs;
            const durMin = item.duration || Math.max(1, Math.round(durMs / 60000));
            const isLive = now >= startMs && now < endMs;
            const progress = isLive && durMs > 0
              ? Math.min(100, Math.max(0, Math.floor(((now - startMs) / durMs) * 100)))
              : (now >= endMs ? 100 : 0);

            liveShows.push({
              title: item.showname || "Live Broadcast",
              desc: item.description || item.episode_desc || null,
              duration: durMin,
              start: startMs,
              end: endMs,
              start_time_str: formatISTTimeString(startMs),
              end_time_str: formatISTTimeString(endMs),
              is_live: isLive,
              progress: progress
            });
          }
        }
      } catch (_) {}
      if (liveShows.length > shows.length) {
        shows = liveShows;
      }
    }

    if (shows.length === 0) {
      // Honest placeholder when no live exact-region EPG exists (zero fake static schedules)
      const slotMs = 60 * 60 * 1000;
      const startMs = Math.floor(now / slotMs) * slotMs;
      shows.push({
        title: "Live Broadcast",
        desc: `Live ${ch.quality || "HD"} stream (${ch.category || "Live TV"}). Real-time EPG unavailable for this regional feed.`,
        duration: 60,
        start: startMs,
        end: startMs + slotMs,
        start_time_str: formatISTTimeString(startMs),
        end_time_str: formatISTTimeString(startMs + slotMs),
        is_live: true,
        progress: 0
      });
    }

    result.catalogues[ch.id.toString()] = {
      channel_id: ch.id,
      name: cleanChannelName(ch.name),
      category: ch.category,
      total_shows: shows.length,
      shows: shows
    };
  }

  // Also include alias "1" if channel 127 is present
  if (result.catalogues["127"] && !result.catalogues["1"]) {
    result.catalogues["1"] = {
      ...result.catalogues["127"],
      channel_id: 1
    };
  }

  const finalResp = new Response(JSON.stringify(result), {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": ghSource.startsWith("gh_live") || ghSource === "gh_cache" ? "public, max-age=300, s-maxage=600" : "public, max-age=30, s-maxage=60",
      "X-VibeTV-EpgSource": ghSource
    }
  });
  if (cache && ctx?.waitUntil && (ghSource === "gh_live" || ghSource === "gh_cache")) {
    ctx.waitUntil(cache.put(cacheKey, finalResp.clone()));
  }
  return finalResp;
}

/**
 * Fetch JioTV EPG array for a channel and offset
 */
async function fetchJioEpg(channelId, offset = 0) {
  const jioUrl = `https://jiotv.data.cdn.jio.com/apis/v1.3/getepg/get?offset=${offset}&channel_id=${encodeURIComponent(channelId)}`;
  try {
    const jioResp = await fetch(jioUrl, {
      headers: { "User-Agent": DEFAULT_USER_AGENT }
    });
    if (jioResp.ok) {
      const data = await jioResp.json();
      return data.epg || [];
    }
  } catch (_) {}
  return [];
}

/**
 * Handle /v1/epg?channel_id=...
 * Proxies JioTV CDN, parses current & upcoming shows, computes progress percentage
 */
async function handleEpg(request, url, env, ctx) {
  const channelId = url.searchParams.get("channel_id") || url.searchParams.get("id");
  if (!channelId) {
    return new Response(JSON.stringify({ error: "Missing channel_id query parameter" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
    });
  }

  const cache = (typeof caches !== "undefined" && caches.default) ? caches.default : null;
  const cacheKey = new Request(url.toString(), request);

  if (cache) {
    const cachedResponse = await cache.match(cacheKey);
    if (cachedResponse) {
      return cachedResponse;
    }
  }

  const now = Date.now();
  let epgItems = await fetchJioEpg(channelId, 0);

  // Rollover check: If now is past the last show in offset=0, fetch offset=1 (IST past midnight)
  if (epgItems.length > 0 && now > epgItems[epgItems.length - 1].endEpoch) {
    const nextDayItems = await fetchJioEpg(channelId, 1);
    epgItems = epgItems.concat(nextDayItems);
  } else if (epgItems.length === 0) {
    // If offset 0 returned nothing, try offset 1
    epgItems = await fetchJioEpg(channelId, 1);
  }
  let currentShow = null;
  let nextShow = null;

  for (let i = 0; i < epgItems.length; i++) {
    const item = epgItems[i];
    const start = item.startEpoch;
    const end = item.endEpoch;

    if (now >= start && now <= end) {
      currentShow = item;
      // The immediately next item is upcoming
      if (i + 1 < epgItems.length) {
        nextShow = epgItems[i + 1];
      }
      break;
    } else if (start > now && !nextShow) {
      nextShow = item;
    }
  }

  let progressPercent = 0;
  let endsInMinutes = 0;

  if (currentShow) {
    const duration = currentShow.endEpoch - currentShow.startEpoch;
    if (duration > 0) {
      progressPercent = Math.min(100, Math.max(0, Math.floor(((now - currentShow.startEpoch) / duration) * 100)));
    }
    endsInMinutes = Math.max(0, Math.floor((currentShow.endEpoch - now) / 60000));
  }

  function getPosterUrl(item) {
    if (!item) return null;
    const raw = item.episodePoster || item.episodeThumbnail || item.showPoster;
    if (!raw) return null;
    if (raw.startsWith("http")) return raw;
    const clean = raw.replace(/^\/+/, "");
    if (clean.startsWith("shows/") || clean.startsWith("epgdata/")) {
      return `https://jiotv.data.cdn.jio.com/dare_images/${clean}`;
    }
    return `https://jiotv.data.cdn.jio.com/dare_images/shows/${clean}`;
  }

  function formatStartTime(epoch) {
    if (!epoch) return "";
    try {
      return new Date(epoch).toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
      });
    } catch (_) {
      return "";
    }
  }

  const result = {
    channel_id: parseInt(channelId, 10) || channelId,
    timestamp: now,
    now: currentShow ? {
      title: currentShow.showname || "Live Broadcast",
      desc: currentShow.episode_desc || null,
      start_epoch: currentShow.startEpoch,
      end_epoch: currentShow.endEpoch,
      poster_url: getPosterUrl(currentShow),
      progress_percent: progressPercent,
      ends_in_minutes: endsInMinutes
    } : null,
    next: nextShow ? {
      title: nextShow.showname || "Upcoming Show",
      desc: nextShow.episode_desc || null,
      start_epoch: nextShow.startEpoch,
      start_time_str: formatStartTime(nextShow.startEpoch)
    } : null
  };

  const response = new Response(JSON.stringify(result), {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600"
    }
  });

  if (cache && ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }

  return response;
}

/**
 * Handle /v1/proxy?url=<targetUrl>
 * Universal HLS Manifest Rewriter & Stream Proxy
 */
/**
 * Allowed standard ports supported by Cloudflare Workers outgoing fetch
 */
const CLOUDFLARE_SUPPORTED_PORTS = new Set([80, 443, 8080, 8443, 8880, 2052, 2053, 2082, 2083, 2086, 2087, 2095, 2096]);

/**
 * Resolves synthetic geo IP based on country/domain to bypass regional firewalls
 */
function resolveSyntheticGeoIp(targetUrl, requestedCountry) {
  const c = (requestedCountry || "").toUpperCase();
  if (c === "US" || targetUrl.includes(".us") || targetUrl.includes("wurl.com") || targetUrl.includes("pluto.tv")) {
    return "104.16.249.249"; // Cloudflare US Anycast / Edge IP
  }
  if (c === "UK" || c === "GB" || targetUrl.includes(".uk") || targetUrl.includes("bbc.")) {
    return "82.165.197.1"; // UK BT / Virgin Media range
  }
  if (c === "DE" || targetUrl.includes(".de")) {
    return "185.12.64.1"; // DE Frankfurt
  }
  // Default to High-Reputation Indian domestic IP
  return "103.208.71.1";
}

/**
 * Dynamic allowed domains and origins extracted from catalog and broadcast providers
 */
const ALLOWED_PROXY_DOMAINS = [
  "jio.com",
  "jiotv.com",
  "akamaized.net",
  "akamai.net",
  "cloudfront.net",
  "fastly.net",
  "cloudflare.com",
  "pluto.tv",
  "plutotv.net",
  "amagi.tv",
  "wurl.com",
  "tubi.io",
  "tubitv.com",
  "samsung.com",
  "nhk.or.jp",
  "mxtv.jp",
  "tv-tokyo.co.jp",
  "rai.it",
  "bbc.co.uk",
  "bbc.com",
  "euronews.com",
  "bloomberg.com",
  "gpcdn.net",
  "rttv.com",
  "tangotv.in",
  "pishow.tv",
  "jmp2.uk",
  "klowdtv.com",
  "redbull.com",
  "redbull.tv",
  "reuters.com",
  "waterbear.com",
  "198.58.104.90",
  "88.212.15.29",
  "103.185.24.134",
  "103.151.60.162",
  "23.237.104.106",
  "15.204.246.24",
  "balajibroadband.com",
];

// Pre-build dynamic allowed hosts from fallback catalog
const DYNAMIC_ALLOWED_HOSTS = new Set();
try {
  const allFallbackChannels = Array.isArray(fallbackChannels) ? fallbackChannels : [];
  for (const ch of allFallbackChannels) {
    const urls = [ch.streamUrl, ...(ch.backupUrls || [])];
    for (const u of urls) {
      if (u) {
        try {
          DYNAMIC_ALLOWED_HOSTS.add(new URL(u).hostname.toLowerCase());
        } catch (_) {}
      }
    }
  }
} catch (_) {}

export function isProxyTargetAllowed(targetUrl) {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const hostname = parsed.hostname.toLowerCase();

    // Block private/internal ranges & cloud metadata services (SSRF defense)
    if (
      hostname === "localhost" ||
      hostname === "metadata.google.internal" ||
      hostname.endsWith(".internal") ||
      hostname.endsWith(".local") ||
      /^127\./.test(hostname) ||
      /^10\./.test(hostname) ||
      /^192\.168\./.test(hostname) ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(hostname) ||
      /^169\.254\./.test(hostname) ||
      hostname === "0.0.0.0" ||
      hostname === "::1" || hostname === "[::1]"
    ) {
      return false;
    }

    // Block IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1), IPv6 loopback/ULA/link-local,
    // and non-canonical numeric/hex/octal IPv4 literals.
    const unbracketed = hostname.replace(/^\[|\]$/g, "");
    if (
      unbracketed.includes("::ffff:") ||
      /^(fc|fd)[0-9a-f]{2}:/i.test(unbracketed) ||
      /^fe[89ab][0-9a-f]:/i.test(unbracketed) ||
      /^0x[0-9a-f]+$/i.test(unbracketed) ||
      /^\d+$/.test(unbracketed) ||
      /^0\d+\./.test(unbracketed) ||
      /\.0\d+(\.|$)/.test(unbracketed)
    ) {
      return false;
    }

    if (DYNAMIC_ALLOWED_HOSTS.has(hostname)) {
      return true;
    }

    return ALLOWED_PROXY_DOMAINS.some(domain =>
      hostname === domain || hostname.endsWith("." + domain)
    );
  } catch (_) {
    return false;
  }
}

/**
 * Raw TCP HTTP/1.1 client for custom ports (:3001, :3500, :2122) via cloudflare:sockets
 */
async function fetchViaTcpSocket(targetUrl, customHeaders, timeoutMs = 6500) {
  let connectFn = null;
  try {
    const sockets = await import("cloudflare:sockets");
    connectFn = sockets.connect;
  } catch (_) {}

  if (!connectFn) {
    throw new Error("TCP Socket API (cloudflare:sockets) is not supported in this runtime environment.");
  }

  const parsed = new URL(targetUrl);
  const port = parseInt(parsed.port, 10) || (parsed.protocol === "https:" ? 443 : 80);
  const isTls = parsed.protocol === "https:";

  const socket = connectFn(
    { hostname: parsed.hostname, port: port },
    { secureTransport: isTls ? "on" : "off" }
  );

  let timerId = null;
  try {
    const readWithTimeout = async () => {
      const writer = socket.writable.getWriter();
      const path = parsed.pathname + (parsed.search || "");
      const sanitizeHeader = (val) => String(val || "").replace(/[\r\n]/g, "");
      let reqStr = `GET ${sanitizeHeader(path)} HTTP/1.1\r\nHost: ${sanitizeHeader(parsed.host)}\r\n`;
      for (const [k, v] of Object.entries(customHeaders)) {
        reqStr += `${sanitizeHeader(k)}: ${sanitizeHeader(v)}\r\n`;
      }
      reqStr += "Connection: close\r\n\r\n";

      await writer.write(new TextEncoder().encode(reqStr));
      writer.releaseLock();

      const reader = socket.readable.getReader();
      const chunks = [];
      let totalLen = 0;
      const maxBytes = 5 * 1024 * 1024; // 5MB cap for playlist text

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        totalLen += value.length;
        if (totalLen > maxBytes) break;
      }

      const combined = new Uint8Array(totalLen);
      let offset = 0;
      for (const c of chunks) {
        combined.set(c, offset);
        offset += c.length;
      }
      return combined;
    };

    const timeoutPromise = new Promise((_, reject) => {
      timerId = setTimeout(() => reject(new Error(`TCP socket timeout after ${timeoutMs}ms`)), timeoutMs);
    });
    const combined = await Promise.race([readWithTimeout(), timeoutPromise]);

    // Search binary [13,10,13,10] directly on raw bytes (safe for non-ASCII header bytes)
    let headerEnd = -1;
    for (let i = 0; i <= combined.length - 4; i++) {
      if (combined[i] === 13 && combined[i + 1] === 10 && combined[i + 2] === 13 && combined[i + 3] === 10) {
        headerEnd = i;
        break;
      }
    }
    if (headerEnd === -1) {
      throw new Error("Invalid HTTP response over TCP socket: no header separator");
    }

    const headerSection = new TextDecoder().decode(combined.subarray(0, headerEnd));
    const bodyBytes = combined.subarray(headerEnd + 4);

    const headerLines = headerSection.split("\r\n");
    const statusLine = headerLines[0] || "HTTP/1.1 200 OK";
    const statusMatch = statusLine.match(/HTTP\/\S+\s+(\d+)/);
    const status = statusMatch ? parseInt(statusMatch[1], 10) : 200;

    const respHeaders = new Headers();
    for (let i = 1; i < headerLines.length; i++) {
      const line = headerLines[i];
      const colonIdx = line.indexOf(":");
      if (colonIdx > 0) {
        const k = line.substring(0, colonIdx).trim();
        const v = line.substring(colonIdx + 1).trim();
        respHeaders.set(k, v);
      }
    }

    return {
      status,
      headers: respHeaders,
      ok: status >= 200 && status < 300,
      text: async () => new TextDecoder().decode(bodyBytes),
      body: bodyBytes
    };
  } finally {
    if (timerId) clearTimeout(timerId);
    try { socket.close(); } catch (_) {}
  }
}

/**
 * Handle /v1/proxy with Best-in-Breed Manifest-Only Passthrough, TCP Socket & Geo Spoofing
 */
async function handleProxy(request, url, env = {}) {
  // Optional shared secret check when VIBE_API_KEY is configured in Worker environment
  if (env.VIBE_API_KEY) {
    const providedKey = request.headers.get("X-Vibe-Key") || "";
    const ok = await timingSafeEqualStrings(providedKey, env.VIBE_API_KEY);
    if (!ok) {
      return new Response(JSON.stringify({ error: "Unauthorized proxy access" }), {
        status: 401,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
      });
    }
  }

  const target = url.searchParams.get("url");
  if (!target || !target.startsWith("http")) {
    return new Response(JSON.stringify({ error: "Missing or invalid url parameter" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
    });
  }

  // 1. SSRF & Domain Allowlist Protection
  if (!isProxyTargetAllowed(target)) {
    return new Response(JSON.stringify({
      error: "Target domain not permitted for proxy streaming",
      hint: "Streaming proxy is restricted to authorized broadcast CDN origins."
    }), {
      status: 403,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
    });
  }

  const proxySegments = url.searchParams.get("proxy_segments") === "true";
  let targetParsed;
  try {
    targetParsed = new URL(target);
  } catch (_) {
    return new Response(JSON.stringify({ error: "Malformed target URL" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
    });
  }

  const portNum = targetParsed.port ? parseInt(targetParsed.port, 10) : (targetParsed.protocol === "https:" ? 443 : 80);
  const isRawIp = /^https?:\/\/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?/.test(target);
  const isCustomPort = !CLOUDFLARE_SUPPORTED_PORTS.has(portNum) || isRawIp;

  // 2. Synthetic Headers & Geo-Spoofing
  const reqCountry = url.searchParams.get("country");
  const syntheticIp = resolveSyntheticGeoIp(target, reqCountry);

  const customHeaders = {
    "User-Agent": url.searchParams.get("ua") || DEFAULT_USER_AGENT,
    "X-Forwarded-For": syntheticIp,
    "X-Real-IP": syntheticIp,
    "CF-Connecting-IP": syntheticIp
  };

  // 3. Domain-Aware Referer & Origin Synthesis
  const ref = url.searchParams.get("ref");
  if (ref) {
    customHeaders["Referer"] = ref;
  } else {
    try {
      customHeaders["Referer"] = targetParsed.origin + "/";
      customHeaders["Origin"] = targetParsed.origin;
    } catch (_) {}
  }

  const range = request.headers.get("Range");
  if (range) {
    customHeaders["Range"] = range;
  }

  // 4. Extended Timeout (6.5s via AbortController)
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6500);

  try {
    let upstreamResp;
    if (isCustomPort) {
      // Connect via raw TCP socket API for Indian ISP / custom port streams (:3001, :3500, :2122)
      try {
        upstreamResp = await fetchViaTcpSocket(target, customHeaders, 6500);
      } catch (tcpErr) {
        clearTimeout(timeoutId);
        return new Response(JSON.stringify({
          error: "Custom port stream TCP connection failed",
          port: portNum,
          message: tcpErr.message,
          hint: "Custom port streams (:3001, :3500) require direct client playback or active TCP socket."
        }), {
          status: 502,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
        });
      }
    } else {
      upstreamResp = await fetch(target, {
        headers: customHeaders,
        redirect: "manual",
        signal: controller.signal
      });
    }
    clearTimeout(timeoutId);

    const responseHeaders = new Headers(CORS_HEADERS);

    // Handle 301 / 302 Redirection (e.g. Broadpeak relay on :3500) with allowlist re-validation
    if (upstreamResp.status >= 300 && upstreamResp.status < 400) {
      const location = upstreamResp.headers.get("Location") || upstreamResp.headers.get("location");
      if (location) {
        const resolved = new URL(location, target).toString();
        if (!isProxyTargetAllowed(resolved)) {
          return new Response(JSON.stringify({ error: "Redirect target not allowed" }), {
            status: 403,
            headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
          });
        }
        responseHeaders.set("Location", `${url.origin}/v1/proxy?url=${encodeURIComponent(resolved)}&country=${encodeURIComponent(reqCountry || "IN")}`);
      }
      return new Response(null, { status: upstreamResp.status, headers: responseHeaders });
    }
    const contentType = (upstreamResp.headers.get("Content-Type") || "").toLowerCase();
    const isM3u8 = target.toLowerCase().includes(".m3u8") ||
                   contentType.includes("mpegurl") ||
                   contentType.includes("application/x-mpegurl");

    if (isM3u8 && upstreamResp.ok) {
      const manifestText = await upstreamResp.text();
      const workerOrigin = url.origin;
      const effectiveUrl = upstreamResp.url || target;
      const rewrittenBody = rewriteM3u8Manifest(manifestText, effectiveUrl, workerOrigin, proxySegments);

      responseHeaders.set("Content-Type", "application/vnd.apple.mpegurl");
      responseHeaders.set("Cache-Control", "public, max-age=10");

      return new Response(rewrittenBody, {
        status: upstreamResp.status,
        headers: responseHeaders
      });
    }

    // Binary segment or key chunk (.ts, .m4s, .key, .mp4, etc.) — never cache errors as video/MP2T!
    responseHeaders.set("Content-Type", upstreamResp.ok ? (contentType || "video/MP2T") : (contentType || "text/plain"));
    const contentRange = upstreamResp.headers.get("Content-Range");
    if (contentRange) responseHeaders.set("Content-Range", contentRange);
    const contentLength = upstreamResp.headers.get("Content-Length");
    if (contentLength) responseHeaders.set("Content-Length", contentLength);
    responseHeaders.set("Cache-Control", upstreamResp.ok ? "public, max-age=3600" : "no-store");

    return new Response(upstreamResp.body, {
      status: upstreamResp.status,
      headers: responseHeaders
    });
  } catch (e) {
    clearTimeout(timeoutId);
    const isTimeout = e.name === "AbortError";
    return new Response(JSON.stringify({
      error: isTimeout ? "Upstream timeout after 6.5s" : "Failed to proxy stream",
      message: e.message
    }), {
      status: isTimeout ? 504 : 502,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
    });
  }
}

/**
 * Rewrites relative URIs and tag attributes in HLS manifests.
 * Implements Manifest-Only HLS Smart Passthrough (ADR 011):
 * - Sub-playlists, Subtitles, and Encryption Keys are proxied.
 * - Media segments (.ts, .m4s) are resolved to DIRECT absolute CDN URLs by default,
 *   offloading 99% of bandwidth, eliminating CPU limits, and maximizing throughput.
 */
export function rewriteM3u8Manifest(manifestText, upstreamUrl, workerOrigin, proxySegments = false) {
  let baseFolderUrl;
  try {
    baseFolderUrl = new URL(".", upstreamUrl).toString();
  } catch (_) {
    baseFolderUrl = upstreamUrl;
  }

  const lines = manifestText.split("\n");
  const rewritten = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;

    if (trimmed.startsWith("#")) {
      // Attribute tag rewriting: #EXT-X-MAP, #EXT-X-KEY, #EXT-X-MEDIA
      if (trimmed.startsWith("#EXT-X-KEY:") ||
          trimmed.startsWith("#EXT-X-MAP:") ||
          trimmed.startsWith("#EXT-X-MEDIA:")) {
        return line.replace(/URI="([^"]+)"/g, (match, uri) => {
          try {
            const absoluteUri = new URL(uri, baseFolderUrl).toString();
            const encoded = encodeURIComponent(absoluteUri);
            // Guard: If URL length with proxy wrapper exceeds safe HTTP query limit (1500 chars), return direct URL to avoid HTTP 414 URI Too Long
            if (encoded.length > 1500) {
              return `URI="${absoluteUri}"`;
            }
            return `URI="${workerOrigin}/v1/proxy?url=${encoded}"`;
          } catch (_) {
            return match;
          }
        });
      }
      return line;
    }

    // URI line: either child playlist (.m3u8) or media segment (.ts, .m4s, etc.)
    try {
      const absoluteUri = new URL(trimmed, baseFolderUrl).toString();
      const isSubManifest = absoluteUri.toLowerCase().includes(".m3u8");

      if (isSubManifest || proxySegments) {
        const encoded = encodeURIComponent(absoluteUri);
        // Guard: If URL length with proxy wrapper exceeds safe HTTP query limit (1500 chars), return direct URL to avoid HTTP 414 URI Too Long
        if (encoded.length > 1500) {
          return absoluteUri;
        }
        return `${workerOrigin}/v1/proxy?url=${encoded}`;
      } else {
        // Manifest-Only HLS Smart Passthrough:
        // Video segment URLs are resolved to direct CDN absolute URLs!
        // Offloads 99% of bandwidth & request volume, 0 worker CPU choking!
        return absoluteUri;
      }
    } catch (_) {
      return line;
    }
  });

  return rewritten.join("\n");
}
