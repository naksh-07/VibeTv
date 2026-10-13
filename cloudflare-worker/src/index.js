/**
 * VibeTv Cloudflare Worker Edge Backend
 * Routes:
 *  - GET /health
 *  - GET /v1/channels  (Edge cached, with dynamic HOT_CHANNELS injection)
 *  - GET /v1/epg       (JioTV CDN proxy, cached, parses now/next/progress)
 *  - GET /v1/proxy     (Lightweight HLS manifest/header proxy)
 */

import fallbackChannels from "./fallback_channels.json" with { type: "json" };

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range, Authorization, User-Agent",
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

      // 4. EPG Endpoint (/v1/epg?channel_id=...)
      if (url.pathname === "/v1/epg") {
        return await handleEpg(request, url, env, ctx);
      }

      // 5. Stream Proxy Endpoint (/v1/proxy, /v1/proxy.m3u8, /v1/proxy/playlist.m3u8)
      if (url.pathname.startsWith("/v1/proxy")) {
        return await handleProxy(request, url);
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
  }
};

/**
 * Handle /v1/channels with Edge Caching & Hot Channels Injection
 */
async function handleChannels(request, url, env, ctx) {
  const cache = (typeof caches !== "undefined" && caches.default) ? caches.default : null;
  // Versioned cache key busts legacy 2400-channel cache immediately across all edge locations
  const cacheUrl = new URL(url.toString());
  cacheUrl.searchParams.set("catalog_rev", "403_v1");
  const cacheKey = new Request(cacheUrl.toString(), request);

  if (cache) {
    const cachedResponse = await cache.match(cacheKey);
    if (cachedResponse) {
      return cachedResponse;
    }
  }

  // Fallback upstream URL
  const upstreamUrl = env.UPSTREAM_CHANNELS_URL || "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/dist/channels.json";
  let channels = [];

  try {
    const upstreamResp = await fetch(upstreamUrl, {
      headers: { "User-Agent": DEFAULT_USER_AGENT }
    });
    if (upstreamResp.ok) {
      channels = await upstreamResp.json();
    }
  } catch (e) {
    // Upstream fetch failed
  }

  // Fallback to bundled curated channels if upstream is unreachable or empty
  if (!channels || !Array.isArray(channels) || channels.length === 0) {
    channels = fallbackChannels;
  }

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

  // Prepend hot channels to the top with sequential numbering
  const combined = [];
  let currentId = 1;

  for (const hot of hotChannels) {
    combined.push({
      id: currentId++,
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
      id: currentId++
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
 * Handle /v1/proxy with Fast Timeout (3.5s), Geo Spoofing & Port Guard
 */
async function handleProxy(request, url) {
  const target = url.searchParams.get("url");
  if (!target || !target.startsWith("http")) {
    return new Response(JSON.stringify({ error: "Missing or invalid url parameter" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
    });
  }

  // 1. Unroutable Port Guard: Fast-fail if port is unsupported by Cloudflare Workers
  try {
    const targetParsed = new URL(target);
    if (targetParsed.port) {
      const portNum = parseInt(targetParsed.port, 10);
      if (!CLOUDFLARE_SUPPORTED_PORTS.has(portNum)) {
        return new Response(JSON.stringify({
          error: "Unroutable non-standard port for Cloudflare Edge",
          port: portNum,
          hint: "Indian ISP / Custom port streams cannot be proxied via CF free tier."
        }), {
          status: 422,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
        });
      }
    }
  } catch (_) {}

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
      const originObj = new URL(target);
      customHeaders["Referer"] = originObj.origin + "/";
      customHeaders["Origin"] = originObj.origin;
    } catch (_) {}
  }

  const range = request.headers.get("Range");
  if (range) {
    customHeaders["Range"] = range;
  }

  // 4. Fast-Fail Timeout (3.5s via AbortController)
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3500);

  try {
    const upstreamResp = await fetch(target, {
      headers: customHeaders,
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    const responseHeaders = new Headers(CORS_HEADERS);
    const contentType = (upstreamResp.headers.get("Content-Type") || "").toLowerCase();
    const isM3u8 = target.toLowerCase().includes(".m3u8") ||
                   contentType.includes("mpegurl") ||
                   contentType.includes("application/x-mpegurl");

    if (isM3u8 && upstreamResp.ok) {
      const manifestText = await upstreamResp.text();
      const workerOrigin = url.origin;
      const rewrittenBody = rewriteM3u8Manifest(manifestText, target, workerOrigin);

      responseHeaders.set("Content-Type", "application/vnd.apple.mpegurl");
      responseHeaders.set("Cache-Control", "public, max-age=15");

      return new Response(rewrittenBody, {
        status: upstreamResp.status,
        headers: responseHeaders
      });
    }

    // Binary segment or key chunk (.ts, .m4s, .key, .mp4, etc.)
    responseHeaders.set("Content-Type", contentType || "video/MP2T");
    const contentRange = upstreamResp.headers.get("Content-Range");
    if (contentRange) responseHeaders.set("Content-Range", contentRange);
    const contentLength = upstreamResp.headers.get("Content-Length");
    if (contentLength) responseHeaders.set("Content-Length", contentLength);
    responseHeaders.set("Cache-Control", "public, max-age=3600");

    return new Response(upstreamResp.body, {
      status: upstreamResp.status,
      headers: responseHeaders
    });
  } catch (e) {
    clearTimeout(timeoutId);
    const isTimeout = e.name === "AbortError";
    return new Response(JSON.stringify({
      error: isTimeout ? "Upstream timeout after 3.5s" : "Failed to proxy stream",
      message: e.message
    }), {
      status: isTimeout ? 504 : 502,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
    });
  }
}

/**
 * Rewrites relative URIs and tag attributes in HLS manifests
 */
export function rewriteM3u8Manifest(manifestText, upstreamUrl, workerOrigin) {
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
      if (trimmed.startsWith("#EXT-X-MAP:") ||
          trimmed.startsWith("#EXT-X-KEY:") ||
          trimmed.startsWith("#EXT-X-MEDIA:")) {
        return line.replace(/URI="([^"]+)"/, (match, uri) => {
          try {
            const absoluteUri = new URL(uri, baseFolderUrl).toString();
            return `URI="${workerOrigin}/v1/proxy?url=${encodeURIComponent(absoluteUri)}"`;
          } catch (_) {
            return match;
          }
        });
      }
      return line;
    }

    // Segment or sub-playlist URI line
    try {
      const absoluteUri = new URL(trimmed, baseFolderUrl).toString();
      return `${workerOrigin}/v1/proxy?url=${encodeURIComponent(absoluteUri)}`;
    } catch (_) {
      return line;
    }
  });

  return rewritten.join("\n");
}
