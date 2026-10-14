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
  assert.equal(res.headers.get("access-control-allow-methods"), "GET, HEAD, OPTIONS");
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

test("GET /v1/proxy fetches HLS manifest and rewrites relative segment URIs", async () => {
  const mockM3u8 = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-MAP:URI="init.mp4"
#EXTINF:6.0,
segment1.ts
#EXTINF:6.0,
chunk/segment2.ts
#EXTINF:6.0,
https://cdn.other.com/segment3.ts`;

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
    const targetUrl = "https://origin.cdn.com/live/master.m3u8";
    const req = new Request(`https://worker.local/v1/proxy?url=${encodeURIComponent(targetUrl)}`, { method: "GET" });
    const res = await worker.fetch(req, {}, {});

    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "application/vnd.apple.mpegurl");
    assert.equal(res.headers.get("access-control-allow-origin"), "*");

    const body = await res.text();

    // 1. Check relative segment rewriting
    assert.ok(body.includes("https://worker.local/v1/proxy?url=https%3A%2F%2Forigin.cdn.com%2Flive%2Fsegment1.ts"));
    assert.ok(body.includes("https://worker.local/v1/proxy?url=https%3A%2F%2Forigin.cdn.com%2Flive%2Fchunk%2Fsegment2.ts"));

    // 2. Check absolute segment wrapping
    assert.ok(body.includes("https://worker.local/v1/proxy?url=https%3A%2F%2Fcdn.other.com%2Fsegment3.ts"));

    // 3. Check tag URI attribute rewriting
    assert.ok(body.includes('URI="https://worker.local/v1/proxy?url=https%3A%2F%2Forigin.cdn.com%2Flive%2Finit.mp4"'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("GET /v1/epg/now-next returns 200 with proper JSON structure and covers 114 channels", async () => {
  const req = new Request("https://worker.local/v1/epg/now-next", { method: "GET" });
  const res = await worker.fetch(req, {}, {});

  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.ok(res.headers.get("content-type").includes("application/json"));
  assert.equal(res.headers.get("cache-control"), "public, max-age=900, s-maxage=1800");

  const data = await res.json();
  assert.ok(typeof data.updated_at === "number");
  assert.ok(data.updated_at > 0);
  assert.equal(data.total_channels, 114);
  assert.ok(data.channels && typeof data.channels === "object");

  // Verify key channels exist
  const sonySab = data.channels["77"];
  assert.ok(sonySab, "Sony SAB HD (77) must exist in channels");
  assert.equal(sonySab.channel_id, 77);
  assert.ok(sonySab.name.includes("Sony SAB"));
  assert.ok(sonySab.current && sonySab.current.title);
  assert.ok(typeof sonySab.current.start === "number");
  assert.ok(typeof sonySab.current.end === "number");
  assert.ok(sonySab.current.start <= sonySab.current.end);
  assert.ok(sonySab.current.progress >= 0 && sonySab.current.progress <= 100);
  assert.ok(sonySab.next && sonySab.next.title);
  assert.ok(typeof sonySab.next.start === "number");
  assert.ok(typeof sonySab.next.end === "number");

  // Verify channel "1" alias for prompt compatibility
  const ch1 = data.channels["1"];
  assert.ok(ch1, "Channel 1 alias must exist");
  assert.equal(ch1.channel_id, 1);
  assert.ok(ch1.name.includes("Sony SAB"));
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

test("GET /v1/epg/now-next provides normalized structured schedules for Japanese and Italian channels", async () => {
  const req = new Request("https://worker.local/v1/epg/now-next", { method: "GET" });
  const res = await worker.fetch(req, {}, {});
  assert.equal(res.status, 200);

  const data = await res.json();

  // 1. Tokyo MX (2433) - Japanese anime flagship
  const tokyoMx = data.channels["2433"];
  assert.ok(tokyoMx, "Tokyo MX must exist");
  assert.equal(tokyoMx.channel_id, 2433);
  assert.ok(tokyoMx.name.includes("Tokyo MX"));
  assert.ok(tokyoMx.current.title.length > 0);
  assert.ok(tokyoMx.current.start > 0);
  assert.ok(tokyoMx.current.end > tokyoMx.current.start);
  assert.ok(tokyoMx.next.title.length > 0);

  // 2. TV Tokyo (2428) - Japanese network
  const tvTokyo = data.channels["2428"];
  assert.ok(tvTokyo, "TV Tokyo must exist");
  assert.equal(tvTokyo.channel_id, 2428);
  assert.ok(tvTokyo.name.includes("TV Tokyo"));
  assert.ok(tvTokyo.current.title.length > 0);
  assert.ok(tvTokyo.next.title.length > 0);

  // 3. NHK BS (2424) - Japanese cultural & documentary
  const nhkBs = data.channels["2424"];
  assert.ok(nhkBs, "NHK BS must exist");
  assert.equal(nhkBs.channel_id, 2424);
  assert.ok(nhkBs.name.includes("NHK BS"));
  assert.ok(nhkBs.current.title.length > 0);
  assert.ok(nhkBs.next.title.length > 0);

  // 4. Rai Italia (1980) - Italian cultural flagship
  const raiItalia = data.channels["1980"];
  assert.ok(raiItalia, "Rai Italia must exist");
  assert.equal(raiItalia.channel_id, 1980);
  assert.ok(raiItalia.name.includes("Rai Italia"));
  assert.ok(raiItalia.current.title.length > 0);
  assert.ok(raiItalia.next.title.length > 0);
});

test("GET /v1/epg/now-next merges live JioTV CDN EPG when available and falls back gracefully", async () => {
  const now = Date.now();
  const mockJioLive = {
    epg: [
      {
        showname: "LIVE Special: Taarak Mehta Mahasangam",
        episode_desc: "Special 1-hour festive episode in Gokuldham Society.",
        startEpoch: now - 15 * 60 * 1000,
        endEpoch: now + 45 * 60 * 1000,
        showPoster: "tmkoc_special.jpg"
      },
      {
        showname: "Wagle Ki Duniya: Mahasaptah",
        episode_desc: "Rajesh faces an unforgettable family celebration.",
        startEpoch: now + 45 * 60 * 1000,
        endEpoch: now + 75 * 60 * 1000,
        showPoster: "wagle_special.jpg"
      }
    ]
  };

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    if (typeof url === "string" && url.includes("jiotv.data.cdn.jio.com") && url.includes("channel_id=144")) {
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

    // 1. Channel 77 (Sony SAB HD with Jio ID 144) should receive the live data
    const sab = data.channels["77"];
    assert.ok(sab);
    assert.equal(sab.current.title, "LIVE Special: Taarak Mehta Mahasangam");
    assert.equal(sab.next.title, "Wagle Ki Duniya: Mahasaptah");
    assert.equal(sab.current.poster_url, "https://jiotv.data.cdn.jio.com/dare_images/shows/tmkoc_special.jpg");
    assert.equal(sab.current.progress, 25); // 15 mins into 60 mins = 25%

    // 2. All other channels (where live fetch threw error) must still have valid rolling schedules (100% coverage)
    assert.equal(data.total_channels, 114);
    const tvTokyo = data.channels["2428"];
    assert.ok(tvTokyo && tvTokyo.current && tvTokyo.current.title);

    const rai = data.channels["1980"];
    assert.ok(rai && rai.current && rai.current.title);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("GET /v1/epg/now-next merges live Pluto TV EPG when available", async () => {
  const now = Date.now();
  const mockPlutoChannel = [
    {
      id: "65652f7fc0fc88000883537a",
      name: "Crunchyroll",
      timelines: [
        {
          title: "Chainsaw Man - Episode 8",
          description: "Gun Devil aftermath in Shinjuku.",
          start: new Date(now - 10 * 60 * 1000).toISOString(),
          stop: new Date(now + 20 * 60 * 1000).toISOString(),
          episode: {
            poster: { path: "https://images.pluto.tv/chainsaw_8.jpg" }
          }
        },
        {
          title: "Jujutsu Kaisen - Episode 12",
          description: "Megumi unleashes his domain expansion.",
          start: new Date(now + 20 * 60 * 1000).toISOString(),
          stop: new Date(now + 50 * 60 * 1000).toISOString()
        }
      ]
    }
  ];

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    if (typeof url === "string" && url.includes("api.pluto.tv") && url.includes("65652f7fc0fc88000883537a")) {
      return new Response(JSON.stringify(mockPlutoChannel), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
    return originalFetch(url, opts);
  };

  try {
    const req = new Request("https://worker.local/v1/epg/now-next", { method: "GET" });
    const res = await worker.fetch(req, {}, {});

    assert.equal(res.status, 200);
    const data = await res.json();

    const crunchyroll = data.channels["1444"];
    assert.ok(crunchyroll);
    assert.equal(crunchyroll.current.title, "Chainsaw Man - Episode 8");
    assert.equal(crunchyroll.next.title, "Jujutsu Kaisen - Episode 12");
    assert.equal(crunchyroll.current.poster_url, "https://images.pluto.tv/chainsaw_8.jpg");
    assert.ok(crunchyroll.current.progress >= 32 && crunchyroll.current.progress <= 35);
  } finally {
    globalThis.fetch = originalFetch;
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


