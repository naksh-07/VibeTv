/**
 * Automated test suite for VibeTv Cloudflare Worker
 * Uses Node.js built-in test runner (node:test & node:assert)
 */

import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test("GET /health returns 200 with service status and CORS headers", async () => {
  const req = new Request("https://worker.local/health", { method: "GET" });
  const res = await worker.fetch(req, {}, {});

  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.equal(res.headers.get("content-type"), "application/json");

  const data = await res.json();
  assert.equal(data.status, "ok");
  assert.equal(data.service, "vibetv-backend");
  assert.equal(data.version, "1.0.0");
});

test("OPTIONS /v1/channels returns 204 with preflight CORS headers", async () => {
  const req = new Request("https://worker.local/v1/channels", { method: "OPTIONS" });
  const res = await worker.fetch(req, {}, {});

  assert.equal(res.status, 204);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.equal(res.headers.get("access-control-allow-methods"), "GET, POST, PUT, HEAD, OPTIONS");
});

test("GET /v1/channels injects HOT_CHANNELS at the top of playlist and merges upstream", async () => {
  const mockHotChannels = [
    {
      name: "LIVE: IND vs AUS Special",
      category: "Sports",
      streamUrl: "https://example.com/cricket.m3u8",
      jioId: 201
    }
  ];

  const mockUpstreamChannels = [
    { id: 1, name: "Colors Cineplex", category: "Movies", streamUrl: "https://stream1.m3u8", jioId: 245 },
    { id: 2, name: "Star Gold", category: "Movies", streamUrl: "https://stream2.m3u8", jioId: 142 }
  ];

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (url.includes("channels.json")) {
      return new Response(JSON.stringify(mockUpstreamChannels), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return originalFetch(url);
  };

  try {
    const env = {
      UPSTREAM_CHANNELS_URL: "https://api.test/channels.json",
      HOT_CHANNELS: JSON.stringify(mockHotChannels)
    };

    const req = new Request("https://worker.local/v1/channels", { method: "GET" });
    const res = await worker.fetch(req, env, {});

    assert.equal(res.status, 200);
    const channels = await res.json();
    assert.equal(channels.length, 3);

    // 1. First channel must be the hot channel with unique ID 9001
    assert.equal(channels[0].id, 9001);
    assert.equal(channels[0].name, "LIVE: IND vs AUS Special");
    assert.equal(channels[0].isHot, true);

    // 2. Upstream channels preserve their canonical IDs
    assert.equal(channels[1].id, 1);
    assert.equal(channels[1].name, "Colors Cineplex");

    assert.equal(channels[2].id, 2);
    assert.equal(channels[2].name, "Star Gold");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("GET /v1/epg without channel_id returns 400 error", async () => {
  const req = new Request("https://worker.local/v1/epg", { method: "GET" });
  const res = await worker.fetch(req, {}, {});

  assert.equal(res.status, 400);
  const data = await res.json();
  assert.ok(data.error.includes("channel_id"));
});

test("GET /v1/epg parses live show progress and next show accurately", async () => {
  const now = Date.now();
  const mockStart = now - 30 * 60 * 1000; // Started 30 mins ago
  const mockEnd = now + 30 * 60 * 1000;   // Ends in 30 mins (total 60 mins -> 50% progress)
  const mockNextStart = mockEnd;
  const mockNextEnd = mockNextStart + 60 * 60 * 1000;

  // Intercept global fetch for test
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (url.includes("jiotv.data.cdn.jio.com")) {
      return new Response(JSON.stringify({
        epg: [
          {
            showname: "Singham",
            episode_desc: "Action thriller movie",
            startEpoch: mockStart,
            endEpoch: mockEnd,
            showPoster: "singham.jpg"
          },
          {
            showname: "Golmaal 3",
            episode_desc: "Comedy movie",
            startEpoch: mockNextStart,
            endEpoch: mockNextEnd,
            showPoster: "golmaal.jpg"
          }
        ]
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return originalFetch(url);
  };

  try {
    const req = new Request("https://worker.local/v1/epg?channel_id=245", { method: "GET" });
    const res = await worker.fetch(req, {}, {});

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.channel_id, 245);
    assert.ok(data.now);
    assert.equal(data.now.title, "Singham");
    assert.ok(data.now.progress_percent >= 49 && data.now.progress_percent <= 51);
    assert.ok(data.now.ends_in_minutes >= 29 && data.now.ends_in_minutes <= 31);
    assert.equal(data.now.poster_url, "https://jiotv.data.cdn.jio.com/dare_images/shows/singham.jpg");

    assert.ok(data.next);
    assert.equal(data.next.title, "Golmaal 3");
    assert.ok(data.next.start_time_str.length > 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("GET /v1/proxy validates missing url param", async () => {
  const req = new Request("https://worker.local/v1/proxy", { method: "GET" });
  const res = await worker.fetch(req, {}, {});

  assert.equal(res.status, 400);
  const data = await res.json();
  assert.ok(data.error.includes("url"));
});

test("GET /unknown-path returns 404", async () => {
  const req = new Request("https://worker.local/unknown", { method: "GET" });
  const res = await worker.fetch(req, {}, {});

  assert.equal(res.status, 404);
  const data = await res.json();
  assert.equal(data.error, "Route not found");
});

test("GET /v1/channels supports query parameter filtering (category & lang)", async () => {
  const mockChannels = [
    { id: 1, name: "Goldmines", category: "Movies", language: "hin", streamUrl: "https://stream1.m3u8" },
    { id: 2, name: "Aaj Tak", category: "News", language: "hin", streamUrl: "https://stream2.m3u8" },
    { id: 3, name: "BBC News", category: "News", language: "eng", streamUrl: "https://stream3.m3u8" }
  ];

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify(mockChannels), { status: 200, headers: { "Content-Type": "application/json" } });

  try {
    const env = { UPSTREAM_CHANNELS_URL: "https://api.test/channels.json" };

    // 1. Filter by category
    const req1 = new Request("https://worker.local/v1/channels?category=News", { method: "GET" });
    const res1 = await worker.fetch(req1, env, {});
    const data1 = await res1.json();
    assert.equal(data1.length, 2);
    assert.ok(data1.every(c => c.category === "News"));

    // 2. Filter by language
    const req2 = new Request("https://worker.local/v1/channels?lang=eng", { method: "GET" });
    const res2 = await worker.fetch(req2, env, {});
    const data2 = await res2.json();
    assert.equal(data2.length, 1);
    assert.equal(data2[0].name, "BBC News");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("GET /v1/proxy fetches HLS manifest with Manifest-Only Smart Passthrough (ADR 011)", async () => {
  const mockM3u8 = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-KEY:METHOD=AES-128,URI="enc.key"
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="English",DEFAULT=YES,URI="subs/en.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=1280000
variant/720p.m3u8
#EXTINF:6.0,
segment1.ts
#EXTINF:6.0,
chunk/segment2.ts
#EXTINF:6.0,
https://live.akamaized.net/segment3.ts`;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (url.includes("master.m3u8")) {
      return new Response(mockM3u8, {
        status: 200,
        headers: { "Content-Type": "application/vnd.apple.mpegurl" }
      });
    }
    return originalFetch(url);
  };

  try {
    const targetUrl = "https://amg00170.amagi.tv/live/master.m3u8";

    // 1. Default mode: Manifest-Only Passthrough (Segments direct to CDN, playlists/keys/subs proxied)
    const req1 = new Request(`https://worker.local/v1/proxy?url=${encodeURIComponent(targetUrl)}`, { method: "GET" });
    const res1 = await worker.fetch(req1, {}, {});

    assert.equal(res1.status, 200);
    assert.equal(res1.headers.get("content-type"), "application/vnd.apple.mpegurl");
    assert.equal(res1.headers.get("access-control-allow-origin"), "*");

    const body1 = await res1.text();

    // Key and Subtitles must be proxied
    assert.ok(body1.includes('URI="https://worker.local/v1/proxy?url=https%3A%2F%2Famg00170.amagi.tv%2Flive%2Fenc.key"'));
    assert.ok(body1.includes('URI="https://worker.local/v1/proxy?url=https%3A%2F%2Famg00170.amagi.tv%2Flive%2Fsubs%2Fen.m3u8"'));

    // Sub-manifests must be proxied
    assert.ok(body1.includes("https://worker.local/v1/proxy?url=https%3A%2F%2Famg00170.amagi.tv%2Flive%2Fvariant%2F720p.m3u8"));

    // Media segments (.ts) must be DIRECT absolute CDN URLs by default (99% bandwidth offload!)
    assert.ok(body1.includes("https://amg00170.amagi.tv/live/segment1.ts"));
    assert.ok(body1.includes("https://amg00170.amagi.tv/live/chunk/segment2.ts"));
    assert.ok(body1.includes("https://live.akamaized.net/segment3.ts"));

    // 2. Explicit segment proxy mode: proxy_segments=true
    const req2 = new Request(`https://worker.local/v1/proxy?url=${encodeURIComponent(targetUrl)}&proxy_segments=true`, { method: "GET" });
    const res2 = await worker.fetch(req2, {}, {});
    const body2 = await res2.text();

    assert.ok(body2.includes("https://worker.local/v1/proxy?url=https%3A%2F%2Famg00170.amagi.tv%2Flive%2Fsegment1.ts"));
    assert.ok(body2.includes("https://worker.local/v1/proxy?url=https%3A%2F%2Famg00170.amagi.tv%2Flive%2Fchunk%2Fsegment2.ts"));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("GET /v1/epg/now-next returns 200 with proper JSON structure and covers all curated channels", async () => {
  const req = new Request("https://worker.local/v1/epg/now-next", { method: "GET" });
  const res = await worker.fetch(req, {}, {});

  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.ok(res.headers.get("content-type").includes("application/json"));
  assert.equal(res.headers.get("cache-control"), "public, max-age=300, s-maxage=600");

  const data = await res.json();
  assert.ok(typeof data.updated_at === "number");
  assert.ok(data.updated_at > 0);
  assert.equal(data.total_channels, 35);
  assert.ok(data.channels && typeof data.channels === "object");

  // Verify priority channel exists: Nat Geo Wild HD (127)
  const natGeoWild = data.channels["127"];
  assert.ok(natGeoWild, "Nat Geo Wild HD (127) must exist in channels");
  assert.equal(natGeoWild.channel_id, 127);
  assert.ok(natGeoWild.name.includes("Nat Geo Wild") || natGeoWild.name.includes("National Geographic Wild"));
  assert.ok(natGeoWild.current && natGeoWild.current.title);
  assert.ok(typeof natGeoWild.current.start === "number");
  assert.ok(typeof natGeoWild.current.end === "number");
  assert.ok(natGeoWild.current.start <= natGeoWild.current.end);
  assert.ok(natGeoWild.current.progress >= 0 && natGeoWild.current.progress <= 100);
  assert.ok(natGeoWild.next && natGeoWild.next.title);
  assert.ok(typeof natGeoWild.next.start === "number");
  assert.ok(typeof natGeoWild.next.end === "number");

  // Verify channel "1" alias points to Nat Geo Wild HD (Priority Channel)
  const ch1 = data.channels["1"];
  assert.ok(ch1, "Channel 1 alias must exist");
  assert.equal(ch1.channel_id, 1);
  assert.ok(ch1.name.includes("Nat Geo Wild") || ch1.name.includes("National Geographic Wild"));
  assert.ok(ch1.current && ch1.current.title);
  assert.ok(ch1.next && ch1.next.title);

  // Verify every channel has valid structure
  for (const [key, ch] of Object.entries(data.channels)) {
    assert.ok(ch.channel_id, `Channel ${key} must have channel_id`);
    assert.ok(ch.name, `Channel ${key} must have name`);
    assert.ok(ch.current, `Channel ${key} must have current show`);
    assert.ok(ch.current.title, `Channel ${key} current must have title`);
    assert.ok(typeof ch.current.start === "number", `Channel ${key} current must have numeric start`);
    assert.ok(typeof ch.current.end === "number", `Channel ${key} current must have numeric end`);
    assert.ok(ch.current.start < ch.current.end, `Channel ${key} current start must precede end`);
    assert.ok(ch.current.progress >= 0 && ch.current.progress <= 100, `Channel ${key} progress must be 0-100`);

    assert.ok(ch.next, `Channel ${key} must have next show`);
    assert.ok(ch.next.title, `Channel ${key} next must have title`);
    assert.ok(typeof ch.next.start === "number", `Channel ${key} next must have numeric start`);
    assert.ok(typeof ch.next.end === "number", `Channel ${key} next must have numeric end`);
    assert.ok(ch.next.start <= ch.next.end, `Channel ${key} next start must precede or equal end`);
  }
});

test("GET /v1/epg/now-next provides normalized structured schedules for elite knowledge channels", async () => {
  const req = new Request("https://worker.local/v1/epg/now-next", { method: "GET" });
  const res = await worker.fetch(req, {}, {});
  assert.equal(res.status, 200);

  const data = await res.json();

  // 1. Curiosity NOW (2282) - Knowledge aur discoveries
  const curiosity = data.channels["2282"];
  assert.ok(curiosity, "Curiosity NOW must exist");
  assert.equal(curiosity.channel_id, 2282);
  assert.ok(curiosity.name.includes("Curiosity NOW"));
  assert.ok(curiosity.current.title.length > 0);
  assert.ok(curiosity.current.start > 0);
  assert.ok(curiosity.current.end > curiosity.current.start);
  assert.ok(curiosity.next.title.length > 0);

  // 2. Bloomberg Originals (1506) - AI aur technology
  const bloomberg = data.channels["1506"];
  assert.ok(bloomberg, "Bloomberg Originals must exist");
  assert.equal(bloomberg.channel_id, 1506);
  assert.ok(bloomberg.name.includes("Bloomberg Originals"));
  assert.ok(bloomberg.current.title.length > 0);
  assert.ok(bloomberg.next.title.length > 0);

  // 3. History TV18 HD (121) - History aur society
  const history18 = data.channels["121"];
  assert.ok(history18, "History TV18 HD must exist");
  assert.equal(history18.channel_id, 121);
  assert.ok(history18.name.includes("History TV18"));
  assert.ok(history18.current.title.length > 0);
  assert.ok(history18.next.title.length > 0);

  // 4. Travelxp (506) - Travel aur culture
  const travelxp = data.channels["506"];
  assert.ok(travelxp, "Travelxp must exist");
  assert.equal(travelxp.channel_id, 506);
  assert.ok(travelxp.name.includes("Travelxp"));
  assert.ok(travelxp.current.title.length > 0);
  assert.ok(travelxp.next.title.length > 0);
});

test("GET /v1/epg/now-next merges live JioTV CDN EPG when available and falls back gracefully", async () => {
  const now = Date.now();
  const mockJioLive = {
    epg: [
      {
        showname: "LIVE Special: Planet Earth Wonders",
        episode_desc: "Special 1-hour natural history exploration.",
        startEpoch: now - 15 * 60 * 1000,
        endEpoch: now + 45 * 60 * 1000,
        showPoster: "planet_earth_special.jpg"
      },
      {
        showname: "Dynasties: Wild Kingdoms",
        episode_desc: "The struggle for power in the wild.",
        startEpoch: now + 45 * 60 * 1000,
        endEpoch: now + 75 * 60 * 1000,
        showPoster: "dynasties_special.jpg"
      }
    ]
  };

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    if (typeof url === "string" && url.includes("jiotv.data.cdn.jio.com") && url.includes("channel_id=164")) {
      return new Response(JSON.stringify(mockJioLive), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    // Simulate failure for other upstream URLs to test robust fallback
    if (typeof url === "string" && (url.includes("jiotv.data.cdn.jio.com") || url.includes("api.pluto.tv"))) {
      throw new Error("Simulated upstream network failure");
    }
    return originalFetch(url, opts);
  };

  try {
    const req = new Request("https://worker.local/v1/epg/now-next", { method: "GET" });
    const res = await worker.fetch(req, {}, {});

    assert.equal(res.status, 200);
    const data = await res.json();

    // 1. Channel 506 (Travelxp HD - only true Indian DTH stream, Jio ID 164) should receive the live data
    const travelxp = data.channels["506"];
    assert.ok(travelxp);
    assert.equal(travelxp.current.title, "LIVE Special: Planet Earth Wonders");
    assert.equal(travelxp.next.title, "Dynasties: Wild Kingdoms");
    assert.equal(travelxp.current.poster_url, "https://jiotv.data.cdn.jio.com/dare_images/shows/planet_earth_special.jpg");
    assert.equal(travelxp.current.progress, 25); // 15 mins into 60 mins = 25%

    // 2. All 13 channels must still have valid rolling schedules (100% coverage)
    assert.equal(data.total_channels, 35);
    const natgeo = data.channels["125"];
    assert.ok(natgeo && natgeo.current && natgeo.current.title);

    const curiosity = data.channels["2282"];
    assert.ok(curiosity && curiosity.current && curiosity.current.title);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("GET /v1/epg/now-next provides rolling schedules with 100% coverage across all curated channels", async () => {
  const req = new Request("https://worker.local/v1/epg/now-next", { method: "GET" });
  const res = await worker.fetch(req, {}, {});

  assert.equal(res.status, 200);
  const data = await res.json();

  assert.equal(data.total_channels, 35);
  const expectedIds = ["127", "125", "2282", "1506", "480", "506", "1503", "844", "121"];
  for (const id of expectedIds) {
    const ch = data.channels[id];
    assert.ok(ch, `Channel ${id} must exist in schedule`);
    assert.ok(ch.current.title.length > 0);
    assert.ok(ch.next.title.length > 0);
  }
});

test("GET /v1/proxy blocks unapproved domains and internal metadata IPs (SSRF defense)", async () => {
  // 1. Internal AWS/GCP metadata IP
  const req1 = new Request("https://worker.local/v1/proxy?url=http://169.254.169.254/latest/meta-data", { method: "GET" });
  const res1 = await worker.fetch(req1, {}, {});
  assert.equal(res1.status, 403);
  const data1 = await res1.json();
  assert.ok(data1.error.includes("not permitted"));

  // 2. Localhost
  const req2 = new Request("https://worker.local/v1/proxy?url=http://localhost:8080/secret", { method: "GET" });
  const res2 = await worker.fetch(req2, {}, {});
  assert.equal(res2.status, 403);

  // 3. Unapproved external domain
  const req3 = new Request("https://worker.local/v1/proxy?url=https://evil-hacker.com/stream.m3u8", { method: "GET" });
  const res3 = await worker.fetch(req3, {}, {});
  assert.equal(res3.status, 403);
});

test("GET /v1/epg/catalogue returns 24-hour programme guide with live indicators", async () => {
  const req = new Request("https://worker.local/v1/epg/catalogue?channel_id=506", { method: "GET" });
  const res = await worker.fetch(req, {}, {});
  assert.equal(res.status, 200);

  const data = await res.json();
  assert.ok(data.catalogues["506"], "Catalogue for channel 506 (Travelxp HD) must exist");

  const cat = data.catalogues["506"];
  assert.ok(cat.total_shows >= 20, "Should have at least 20 shows for 24h guide");
  assert.ok(cat.shows.length >= 20);

  // Exactly one show must be live right now
  const liveShows = cat.shows.filter(s => s.is_live);
  assert.equal(liveShows.length, 1, "Exactly one show must be live");
  assert.ok(liveShows[0].progress >= 0 && liveShows[0].progress <= 100);
});



test("GET /v1/proxy permits newly added broadcast domains (jmp2.uk, klowdtv.com, etc.)", async () => {
  const allowedUrls = [
    "https://jmp2.uk/stvp-IN3000003QJ",
    "https://a-cdn.klowdtv.com/live1/cine_720p/playlist.m3u8",
    "https://waterbear.com/live/master.m3u8",
    "https://103.185.24.134:3001/stream.m3u8"
  ];

  for (const streamUrl of allowedUrls) {
    const req = new Request(`https://worker.local/v1/proxy?url=${encodeURIComponent(streamUrl)}`, { method: "GET" });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response("#EXTM3U", { status: 200, headers: { "Content-Type": "application/vnd.apple.mpegurl" } });
    try {
      const res = await worker.fetch(req, {}, {});
      assert.notEqual(res.status, 403, `URL ${streamUrl} must not be blocked with 403 Forbidden`);
    } finally {
      globalThis.fetch = originalFetch;
    }
  }
});

test("Curated catalog integrity: 21 channels verified for categories, languages, presets, and 100% EPG coverage", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const { JIO_CHANNEL_MAP, CHANNEL_LINEUPS, GENRE_LINEUPS } = await import("../src/epg_lineups.js");

  const testDir = path.dirname(fileURLToPath(import.meta.url));
  const channelsPath = path.resolve(testDir, "../src/fallback_channels.json");
  const channels = JSON.parse(fs.readFileSync(channelsPath, "utf8"));

  assert.equal(channels.length, 35, "Catalog must contain exactly 35 curated elite live channels");

  const allowedPresets = new Set(["dth_satellite", "elite_fast", "relay_managed", "cable_jugaad"]);
  const allowedLanguages = new Set(["hin", "eng", "jpn", "spa"]);

  for (const ch of channels) {
    // 1. Essential fields
    assert.ok(ch.id > 0, `Channel ${ch.name} has invalid id: ${ch.id}`);
    assert.ok(ch.name && ch.name.length > 0, `Channel ${ch.id} missing name`);
    assert.ok(ch.category && ch.category.length > 0, `Channel ${ch.name} missing category`);
    assert.ok(ch.streamUrl && ch.streamUrl.startsWith("http"), `Channel ${ch.name} invalid streamUrl: ${ch.streamUrl}`);

    // 2. Stream preset
    assert.ok(allowedPresets.has(ch.stream_preset), `Channel ${ch.name} has invalid stream_preset: ${ch.stream_preset}`);
    if (ch.id >= 8000 && ch.id < 9000) {
      assert.ok(ch.stream_preset === "dth_satellite" || ch.stream_preset === "elite_fast", `Tata Play / migrated channel ${ch.name} must have valid preset, got: ${ch.stream_preset}`);
      if (ch.jioId !== null && ch.jioId !== undefined) {
        assert.equal(typeof ch.jioId, "number", `Tata Play channel ${ch.name} jioId must be number, not string`);
      }
    }

    // 3. Language & target_lang synchronization
    assert.ok(allowedLanguages.has(ch.language), `Channel ${ch.name} has invalid language code: ${ch.language}`);
    if (ch.language === "hin") {
      assert.equal(ch.target_lang, "Hindi", `Channel ${ch.name} with language 'hin' must have target_lang 'Hindi'`);
    } else if (ch.language === "eng") {
      assert.equal(ch.target_lang, "English", `Channel ${ch.name} with language 'eng' must have target_lang 'English'`);
    } else if (ch.language === "jpn") {
      assert.equal(ch.target_lang, "Japanese (Eng Sub)", `Channel ${ch.name} with language 'jpn' must have target_lang 'Japanese (Eng Sub)'`);
    } else if (ch.language === "spa") {
      assert.equal(ch.target_lang, "Spanish", `Channel ${ch.name} with language 'spa' must have target_lang 'Spanish'`);
    }

    // 4. EPG coverage (via Jio live, custom 24h lineup, or calibrated genre lineup)
    const effectiveJio = ch.jioId || JIO_CHANNEL_MAP[ch.id];
    const hasCustomLineup = !!CHANNEL_LINEUPS[ch.id] || !!CHANNEL_LINEUPS[String(ch.id)];
    const hasGenreLineup = !!GENRE_LINEUPS[ch.category];
    const hasCoverage = !!(effectiveJio || hasCustomLineup || hasGenreLineup);
    assert.ok(hasCoverage, `Channel ${ch.name} (${ch.id}) in category "${ch.category}" must have 100% EPG coverage`);
  }
});

test("GET /v1/channels sends Bearer GITHUB_TOKEN to private raw.githubusercontent.com upstream", async () => {
  let capturedAuth = null;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (url.includes("raw.githubusercontent.com")) {
      capturedAuth = init?.headers?.Authorization || null;
      return new Response(JSON.stringify([{ id: 1, name: "Test Ch", category: "News", streamUrl: "https://ex.com/a.m3u8" }]), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    return originalFetch(url, init);
  };

  try {
    const env = {
      UPSTREAM_CHANNELS_URL: "https://raw.githubusercontent.com/naksh-07/VibeTv/master/dist/master_catalog.json",
      GITHUB_TOKEN: "ghp_test_secret_123"
    };
    const req = new Request("https://worker.local/v1/channels", { method: "GET" });
    const res = await worker.fetch(req, env, {});
    assert.equal(res.status, 200);
    assert.equal(capturedAuth, "Bearer ghp_test_secret_123");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("GET /v1/proxy enforces optional VIBE_API_KEY when configured", async () => {
  const env = { VIBE_API_KEY: "my-personal-secret" };

  const unauthorizedReq = new Request("https://worker.local/v1/proxy?url=https%3A%2F%2Famagi.tv%2Ftest.m3u8", {
    method: "GET"
  });
  const unauthorizedRes = await worker.fetch(unauthorizedReq, env, {});
  assert.equal(unauthorizedRes.status, 401);

  const authorizedReq = new Request("https://worker.local/v1/proxy?url=https%3A%2F%2Finvalid-not-allowed.example%2Ftest.m3u8", {
    method: "GET",
    headers: { "X-Vibe-Key": "my-personal-secret" }
  });
  // Passes auth (401) and hits SSRF allowlist (403)
  const authorizedRes = await worker.fetch(authorizedReq, env, {});
  assert.equal(authorizedRes.status, 403);
});

function createMockKv() {
  const store = new Map();
  return {
    store,
    async get(key, type) {
      const val = store.get(key);
      if (val === undefined) return null;
      return type === "json" ? JSON.parse(val) : val;
    },
    async put(key, value) {
      store.set(key, String(value));
    },
    async delete(key) {
      store.delete(key);
    }
  };
}

test("AI highlights: isJunkTitle filters raw feed codes and placeholders", async () => {
  const { isJunkTitle } = await import("../src/ai_highlights.js");
  assert.equal(isJunkTitle("HF_A01059143U"), true);
  assert.equal(isJunkTitle("EPG123456"), true);
  assert.equal(isJunkTitle("TBA"), true);
  assert.equal(isJunkTitle("Live Broadcast"), true);
  assert.equal(isJunkTitle("  "), true);
  assert.equal(isJunkTitle("Planet Earth II"), false);
  assert.equal(isJunkTitle("How It's Made"), false);
  assert.equal(isJunkTitle("Top Gear"), false);
});

test("AI highlights: scheduled() curates Daily Top 5 with Gemini, prevents hallucination, and writes KV", async () => {
  const kv = createMockKv();
  const now = Date.now();
  const mockEpgLive = {
    channels: {
      "480": [{ title: "Planet Earth II", desc: "Iconic wildlife documentary", start: now + 3600000, end: now + 7200000 }],
      "844": [{ title: "How It's Made", desc: "Everyday engineering deep-dive", start: now + 4200000, end: now + 6000000 }],
      "127": [{ title: "Wild Yellowstone", desc: "Bears and wolves in winter", start: now + 5400000, end: now + 9000000 }],
      "1506": [{ title: "Bloomberg Tech", desc: "Latest AI & chips news", start: now + 6000000, end: now + 9600000 }],
      "2515": [{ title: "Top Gear", desc: "Supercar road trip", start: now + 7200000, end: now + 10800000 }],
      "3532": [{ title: "HF_A01059143U", desc: "Internal feed code", start: now + 3600000, end: now + 7200000 }]
    }
  };

  let geminiCalls = 0;
  let capturedKeyHeader = null;
  let capturedUrl = "";
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("epg_live.json")) {
      return new Response(JSON.stringify(mockEpgLive), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (String(url).includes("generativelanguage.googleapis.com")) {
      geminiCalls++;
      capturedUrl = String(url);
      capturedKeyHeader = init?.headers?.["x-goog-api-key"] || null;
      return new Response(JSON.stringify({
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                picks: [
                  { ref: 0, reason: "Stunning BBC wildlife cinematography" },
                  { ref: 1, reason: "Satisfying everyday engineering breakdown" },
                  { ref: 2, reason: "Gripping Yellowstone winter survival" },
                  { ref: 3, reason: "Sharp AI and semiconductor briefing" },
                  { ref: 4, reason: "Classic high-energy supercar road trip" },
                  { ref: 999, reason: "Hallucinated ref must be ignored" }
                ]
              })
            }]
          }
        }]
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return originalFetch(url, init);
  };

  try {
    const env = {
      GEMINI_API_KEY: "test_secret_never_exposed",
      GEMINI_MODEL: "gemini-3.5-flash-lite",
      HIGHLIGHTS_KV: kv
    };

    await worker.scheduled({ scheduledTime: now }, env, {});
    assert.equal(geminiCalls, 1);
    assert.equal(capturedKeyHeader, "test_secret_never_exposed");
    assert.ok(!capturedUrl.includes("test_secret_never_exposed"), "API key must never be placed in URL query");

    // Verify GET /v1/epg/highlights serves from KV without calling Gemini again
    const res = await worker.fetch(new Request("https://worker.local/v1/epg/highlights"), env, {});
    assert.equal(res.status, 200);
    assert.equal(geminiCalls, 1);

    const data = await res.json();
    assert.equal(data.source, "cloudflare-gemini");
    assert.equal(data.model, "gemini-3.5-flash-lite");
    assert.equal(data.daily_top_5.length, 5);
    assert.ok(!data.daily_top_5.some(p => p.title === "HF_A01059143U"), "Raw feed codes must be filtered out");
    assert.equal(new Set(data.daily_top_5.map(p => p.channel_id)).size, 5);

    // Verify /v1/epg/highlights/status never leaks secret value
    const statusRes = await worker.fetch(new Request("https://worker.local/v1/epg/highlights/status"), env, {});
    assert.equal(statusRes.status, 200);
    const statusText = await statusRes.text();
    assert.ok(!statusText.includes("test_secret_never_exposed"));
    const statusData = JSON.parse(statusText);
    assert.equal(statusData.configured, true);
    assert.equal(statusData.kv_bound, true);
    assert.equal(statusData.last_run.last_status, "ok_gemini");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AI highlights: falls back cleanly to heuristic scoring when Gemini fails", async () => {
  const kv = createMockKv();
  const now = Date.now();
  const mockEpgLive = {
    channels: {
      "480": [{ title: "Planet Earth II", desc: "Iconic wildlife documentary", start: now + 3600000, end: now + 7200000 }],
      "844": [{ title: "How It's Made", desc: "Engineering deep-dive", start: now + 4200000, end: now + 6000000 }],
      "127": [{ title: "Wild Yellowstone", desc: "Winter wildlife survival", start: now + 5400000, end: now + 9000000 }],
      "1506": [{ title: "Bloomberg Tech", desc: "AI and technology analysis", start: now + 6000000, end: now + 9600000 }],
      "2515": [{ title: "Top Gear", desc: "Supercar adventures", start: now + 7200000, end: now + 10800000 }]
    }
  };

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes("epg_live.json")) {
      return new Response(JSON.stringify(mockEpgLive), { status: 200 });
    }
    if (String(url).includes("generativelanguage.googleapis.com")) {
      return new Response("Server Error", { status: 500 });
    }
    return originalFetch(url);
  };

  try {
    const env = { GEMINI_API_KEY: "test_key", HIGHLIGHTS_KV: kv };
    const res = await worker.fetch(new Request("https://worker.local/v1/epg/highlights"), env, {});
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.source, "cloudflare-heuristic");
    assert.equal(data.daily_top_5.length, 5);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("AI highlights: ?refresh=1 enforces VIBE_API_KEY auth", async () => {
  const resNoSecret = await worker.fetch(new Request("https://worker.local/v1/epg/highlights?refresh=1"), {}, {});
  assert.equal(resNoSecret.status, 403);

  const resBadKey = await worker.fetch(new Request("https://worker.local/v1/epg/highlights?refresh=1", {
    headers: { "X-Vibe-Key": "wrong" }
  }), { VIBE_API_KEY: "real-secret" }, {});
  assert.equal(resBadKey.status, 401);
});

test("Canonical catalog parity: fallback_channels.json has 35 channels and excludes #4611", async () => {
  const { readFileSync } = await import("node:fs");
  const fb = JSON.parse(readFileSync(new URL("../src/fallback_channels.json", import.meta.url), "utf8"));
  assert.equal(fb.length, 35);
  assert.equal(fb.some(c => c.id === 4611), false);
});

test("GET /v1/epg/now-next and /v1/epg/catalogue use dynamic UPSTREAM_CHANNELS_URL", async () => {
  const now = Date.now();
  const mockCatalog = [
    { id: 7777, name: "Dynamic Test Channel", category: "Science", language: "eng", streamUrl: "https://example.com/live.m3u8" }
  ];
  const mockEpgLive = {
    channels: {
      "7777": [
        { title: "Quantum Frontier", desc: "Space physics", start: now - 600000, end: now + 3000000 }
      ]
    }
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const s = String(url);
    if (s.includes("dynamic-catalog.test")) {
      return new Response(JSON.stringify(mockCatalog), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (s.includes("epg_live.json")) {
      return new Response(JSON.stringify(mockEpgLive), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response("Not Found", { status: 404 });
  };
  try {
    const env = { UPSTREAM_CHANNELS_URL: "https://dynamic-catalog.test/master_catalog.json" };
    const nnRes = await worker.fetch(new Request("https://worker.local/v1/epg/now-next"), env, {});
    assert.equal(nnRes.status, 200);
    const nn = await nnRes.json();
    assert.equal(nn.total_channels, 1);
    assert.equal(nn.channels["7777"].current.title, "Quantum Frontier");

    const catRes = await worker.fetch(new Request("https://worker.local/v1/epg/catalogue?channel_id=7777"), env, {});
    assert.equal(catRes.status, 200);
    const cat = await catRes.json();
    assert.equal(cat.catalogues["7777"].name, "Dynamic Test Channel");
    assert.equal(cat.catalogues["7777"].shows[0].title, "Quantum Frontier");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("loadCanonicalChannels falls back to bundled 35 channels when upstream fails or returns empty", async () => {
  const { loadCanonicalChannels } = await import("../src/index.js");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
  try {
    const fallback = await loadCanonicalChannels({ UPSTREAM_CHANNELS_URL: "https://broken.test/catalog.json" }, {});
    assert.equal(fallback.length, 35);
    assert.equal(fallback.some(c => c.id === 4611), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("/v1/sync validates code, enforces VIBE_API_KEY, rejects >16KB, and sanitizes dismissedShows", async () => {
  const store = new Map();
  const kv = {
    get: async (k) => store.get(k) ?? null,
    put: async (k, v) => { store.set(k, v); }
  };
  const env = { HIGHLIGHTS_KV: kv, VIBE_API_KEY: "secret-sync-key" };

  // 1. Invalid code -> 400
  const badCode = await worker.fetch(new Request("https://worker.local/v1/sync?code=BAD", {
    method: "GET",
    headers: { "X-Vibe-Key": "secret-sync-key" }
  }), env, {});
  assert.equal(badCode.status, 400);

  // 2. Missing API key -> 401
  const unauth = await worker.fetch(new Request("https://worker.local/v1/sync?code=ABCD1234EFGH", {
    method: "GET"
  }), env, {});
  assert.equal(unauth.status, 401);

  // 3. Oversized payload -> 413
  const big = await worker.fetch(new Request("https://worker.local/v1/sync?code=ABCD1234EFGH", {
    method: "POST",
    headers: { "X-Vibe-Key": "secret-sync-key", "Content-Type": "application/json" },
    body: JSON.stringify({ pad: "x".repeat(17000) })
  }), env, {});
  assert.equal(big.status, 413);

  // 4. Valid POST sanitizes dismissedShows & blocks prototype/array/non-numeric entries
  const postRes = await worker.fetch(new Request("https://worker.local/v1/sync?code=ABCD1234EFGH", {
    method: "POST",
    headers: { "X-Vibe-Key": "secret-sync-key", "Content-Type": "application/json" },
    body: JSON.stringify({
      favorites: [127, -1, "bad", 506],
      followedShows: ["Planet Earth"],
      dismissedShows: {
        valid_show: 1735000000000,
        bad_str: "nope",
        neg: -5,
        ["__proto__"]: 999
      }
    })
  }), env, {});
  assert.equal(postRes.status, 200);

  const getRes = await worker.fetch(new Request("https://worker.local/v1/sync?code=ABCD1234EFGH", {
    method: "GET",
    headers: { "X-Vibe-Key": "secret-sync-key" }
  }), env, {});
  assert.equal(getRes.status, 200);
  const pulled = await getRes.json();
  assert.deepEqual(pulled.favorites, [127, 506]);
  assert.deepEqual(pulled.dismissedShows, { valid_show: 1735000000000 });
});

test("handleProxy rejects query ?key= and blocks IPv4-mapped IPv6 / hex / octal SSRF targets", async () => {
  const env = { VIBE_API_KEY: "proxy-secret" };

  const qKey = await worker.fetch(
    new Request("https://worker.local/v1/proxy?url=https://jmp2.uk/test.m3u8&key=proxy-secret"),
    env,
    {}
  );
  assert.equal(qKey.status, 401);

  for (const ssrf of [
    "http://[::ffff:127.0.0.1]/admin",
    "http://0x7f000001/admin",
    "http://0177.0.0.1/admin",
    "http://2130706433/admin"
  ]) {
    const res = await worker.fetch(
      new Request(`https://worker.local/v1/proxy?url=${encodeURIComponent(ssrf)}`, {
        headers: { "X-Vibe-Key": "proxy-secret" }
      }),
      env,
      {}
    );
    assert.equal(res.status, 403, `Expected 403 for ${ssrf}`);
  }
});

test("fetchGitHubLiveEpg handles malformed cached JSON without timeoutId ReferenceError", async () => {
  const { fetchGitHubLiveEpg } = await import("../src/index.js");
  const prevCaches = globalThis.caches;
  globalThis.caches = {
    default: {
      match: async () => ({
        ok: true,
        json: async () => ({ get channels() { throw new Error("corrupt cache"); } })
      })
    }
  };
  try {
    const res = await fetchGitHubLiveEpg({}, Date.now());
    assert.equal(res, null);
  } finally {
    globalThis.caches = prevCaches;
  }
});
