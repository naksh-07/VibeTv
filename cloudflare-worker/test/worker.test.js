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

    // 1. First channel must be the hot channel
    assert.equal(channels[0].id, 1);
    assert.equal(channels[0].name, "LIVE: IND vs AUS Special");
    assert.equal(channels[0].isHot, true);

    // 2. Upstream channels are renumbered sequentially
    assert.equal(channels[1].id, 2);
    assert.equal(channels[1].name, "Colors Cineplex");

    assert.equal(channels[2].id, 3);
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

