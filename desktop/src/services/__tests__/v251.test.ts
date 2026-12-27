import { describe, expect, it } from "vitest";
import type { AppSettings } from "../../types";
import { JIO_EPG_MAP, PC_EXCLUDED_CHANNEL_IDS, getProxyBase } from "../api";
import { DSP_PROFILES } from "../audioDsp";
import { parseCloudflareHighlights } from "../highlights";
import {
  applySyncPayload,
  buildSyncPayload,
  CODE_ALPHABET,
  generateSyncCode,
  normalizeSyncCode,
  pushPersonalSync,
} from "../sync";

const makeSettings = (overrides: Partial<AppSettings> = {}): AppSettings => ({
  workerBaseUrl: "https://worker.example.com",
  proxyShieldMode: "AUTO",
  workerApiKey: "secret-key",
  themeMode: "system",
  audioDspMode: "dialogue",
  dataSaverHeight: 0,
  autoCcOnMute: false,
  syncCode: "ABC234",
  lastSyncAt: 0,
  lastAiSyncDate: "",
  lastAiSyncStatus: "",
  sessionBudgetMin: 45,
  windDownHour: 23,
  dvrBudgetGb: 10,
  dvrDir: "C:\\DVR",
  startWithWindows: true,
  favoriteChannelIds: [506, 480],
  notifiedChannelIds: [506],
  followedShows: ["Planet Earth"],
  autoRecordShows: ["Cosmos"],
  dismissedShows: { "Old Show": 9999999999999 },
  lastChannelId: 506,
  volume: 0.72,
  aiCaptionsEnabled: true,
  captionModel: "small.en",
  ...overrides,
});

describe("v2.5.1 highlights service", () => {
  it("filters expired shows, drops junk titles, and assigns Curated for gemini", () => {
    const now = 1_700_000_000_000;
    const raw = JSON.stringify({
      generated_at: now - 10_000,
      ist_date: "2026-12-26",
      source: "cloudflare-gemini",
      daily_top_5: [
        {
          channel_id: 506,
          channel_name: "Travelxp HD",
          title: "Great Indian Trails",
          reason: "Crisp scenic documentary",
          start: now + 60_000,
          end: now + 3_600_000,
          start_time_str: "9:00 PM",
        },
        {
          channel_id: 480,
          channel_name: "Sony BBC Earth",
          title: "Expired Show",
          reason: "Already ended",
          start: now - 7_200_000,
          end: now - 1_000,
        },
        {
          channel_id: 125,
          channel_name: "Nat Geo",
          title: "TBA",
          reason: "Junk title",
          start: now + 60_000,
          end: now + 3_600_000,
        },
        {
          channel_id: 127,
          channel_name: "Nat Geo Wild",
          title: "HF_A01059143U",
          reason: "Raw broadcast code",
          start: now + 60_000,
          end: now + 3_600_000,
        },
      ],
    });

    const parsed = parseCloudflareHighlights(raw, now);
    expect(parsed).not.toBeNull();
    expect(parsed?.source).toBe("cloudflare-gemini");
    expect(parsed?.model).toBe("cloudflare-gemini");
    expect(parsed?.updatedAtMs).toBe(now - 10_000);
    expect(parsed?.topPicks).toHaveLength(1);
    expect(parsed?.topPicks[0].title).toBe("Great Indian Trails");
    expect(parsed?.topPicks[0].badge).toBe("Curated");
  });

  it("assigns Pick badge for non-gemini fallback source", () => {
    const now = 1_700_000_000_000;
    const raw = JSON.stringify({
      generated_at: now,
      source: "heuristic",
      daily_top_5: [
        {
          channel_id: 480,
          channel_name: "Sony BBC Earth",
          title: "Wild India",
          reason: "Featured documentary pick",
          start: now + 60_000,
          end: now + 3_600_000,
        },
      ],
    });

    const parsed = parseCloudflareHighlights(raw, now);
    expect(parsed).not.toBeNull();
    expect(parsed?.source).toBe("cloudflare-heuristic");
    expect(parsed?.topPicks[0].badge).toBe("Pick");
  });
});

describe("v2.5.1 EPG map", () => {
  it("keeps JIO_EPG_MAP strictly limited to #506 Travelxp HD", () => {
    expect(JIO_EPG_MAP).toEqual([{ channelId: 506, jioId: 164 }]);
  });
});

describe("v2.5.1 personal sync service", () => {
  it("generates 6-char codes without ambiguous 0/O/1/I characters", () => {
    for (let i = 0; i < 50; i++) {
      const code = generateSyncCode();
      expect(code).toMatch(/^[A-Z0-9]{6}$/);
      expect(code).not.toMatch(/[0O1I]/);
      for (const ch of code) {
        expect(CODE_ALPHABET).toContain(ch);
      }
    }
  });

  it("normalizes valid and invalid sync codes", () => {
    expect(normalizeSyncCode("  ab2c9z ")).toBe("AB2C9Z");
    expect(normalizeSyncCode("ABC")).toBe("");
    expect(normalizeSyncCode("ABC-12")).toBe("");
  });

  it("buildSyncPayload emits the exact 10 Worker keys", () => {
    const payload = buildSyncPayload(makeSettings({ lastChannelId: null }));
    expect(Object.keys(payload).sort()).toEqual([
      "audioDspMode",
      "autoCcOnMute",
      "dataSaverHeight",
      "dismissedShows",
      "favorites",
      "followedShows",
      "lastChannelId",
      "sessionBudgetMin",
      "themeMode",
      "windDownHour",
    ]);
    expect(payload.lastChannelId).toBe(-1);
  });

  it("applySyncPayload maps amoled -> dark, validates enums, and preserves desktop-only fields", () => {
    const prev = makeSettings();
    const next = applySyncPayload(prev, {
      themeMode: "amoled",
      audioDspMode: "invalid" as AppSettings["audioDspMode"],
      dataSaverHeight: 999 as AppSettings["dataSaverHeight"],
      sessionBudgetMin: 999,
      favorites: [125, -2, 480],
      autoCcOnMute: true,
    });

    expect(next.themeMode).toBe("dark");
    expect(next.audioDspMode).toBe(prev.audioDspMode);
    expect(next.dataSaverHeight).toBe(prev.dataSaverHeight);
    expect(next.sessionBudgetMin).toBe(240);
    expect(next.favoriteChannelIds).toEqual([125, 480]);
    expect(next.autoCcOnMute).toBe(true);

    // Desktop-only fields preserved
    expect(next.dvrDir).toBe(prev.dvrDir);
    expect(next.volume).toBe(prev.volume);
    expect(next.aiCaptionsEnabled).toBe(prev.aiCaptionsEnabled);
    expect(next.captionModel).toBe(prev.captionModel);
    expect(next.startWithWindows).toBe(prev.startWithWindows);
    expect(next.autoRecordShows).toBe(prev.autoRecordShows);
    expect(next.notifiedChannelIds).toEqual(prev.notifiedChannelIds);
    expect(next.dvrBudgetGb).toBe(prev.dvrBudgetGb);
    expect(next.proxyShieldMode).toBe(prev.proxyShieldMode);
    expect(next.workerBaseUrl).toBe(prev.workerBaseUrl);
    expect(next.workerApiKey).toBe(prev.workerApiKey);
  });
});

describe("v2.5.1 Audio DSP profiles", () => {
  it("matches AudioDspMaster.kt frequencies, gains, compressor, and limiter thresholds", () => {
    expect(DSP_PROFILES.off.bypass).toBe(true);
    expect(DSP_PROFILES.off.eqBands).toEqual([]);
    expect(DSP_PROFILES.off.compressor).toBeNull();
    expect(DSP_PROFILES.off.limiter).toBeNull();

    expect(DSP_PROFILES.dialogue.eqBands).toEqual([
      { freq: 80, gainDb: -2.5 },
      { freq: 2500, gainDb: 3.5 },
      { freq: 7000, gainDb: 1.5 },
    ]);
    expect(DSP_PROFILES.dialogue.compressor).toBeNull();
    expect(DSP_PROFILES.dialogue.makeupGainDb).toBe(0);
    expect(DSP_PROFILES.dialogue.limiter).toEqual({
      thresholdDb: -2,
      attackSec: 0.001,
      releaseSec: 0.06,
      ratio: 12,
      kneeDb: 0,
    });

    expect(DSP_PROFILES.night.eqBands).toEqual([
      { freq: 90, gainDb: -4.5 },
      { freq: 320, gainDb: 0.5 },
      { freq: 2400, gainDb: 4.5 },
      { freq: 6800, gainDb: 0.5 },
    ]);
    expect(DSP_PROFILES.night.compressor).toEqual({
      thresholdDb: -20,
      ratio: 3,
      kneeDb: 8,
      attackSec: 0.006,
      releaseSec: 0.14,
    });
    expect(DSP_PROFILES.night.makeupGainDb).toBe(0);
    expect(DSP_PROFILES.night.limiter).toEqual({
      thresholdDb: -2,
      attackSec: 0.001,
      releaseSec: 0.08,
      ratio: 12,
      kneeDb: 0,
    });
  });

  it("excludes #4611 Epic Bharat on PC and builds token-scoped proxy base URLs", () => {
    expect(PC_EXCLUDED_CHANNEL_IDS.has(4611)).toBe(true);
    expect(getProxyBase(54321, "abc123")).toBe("http://127.0.0.1:54321/s/abc123");
    expect(getProxyBase(0, "abc123")).toBe("");
    const raw = JSON.stringify({
      generated_at: 1_700_000_000_000,
      source: "gemini",
      daily_top_5: [
        {
          channel_id: 4611,
          channel_name: "Epic Bharat",
          title: "Random Serial",
          start: 1_700_000_000_000,
          end: 1_700_003_600_000,
        },
      ],
    });
    expect(parseCloudflareHighlights(raw, 1_700_000_000_000)).toBeNull();
  });

  it("deduplicates duplicate highlights picks cleanly", () => {
    const now = 1_700_000_000_000;
    const raw = JSON.stringify({
      generated_at: now,
      source: "heuristic",
      daily_top_5: [
        {
          channel_id: 506,
          channel_name: "Travelxp HD",
          title: "Great Indian Trails",
          start: now + 60_000,
          end: now + 3_600_000,
        },
        {
          channel_id: 506,
          channel_name: "Travelxp HD",
          title: "Great Indian Trails",
          start: now + 60_000,
          end: now + 3_600_000,
        },
        {
          channel_id: 506,
          channel_name: "Travelxp HD",
          title: "great indian trails",
          start: now + 7_200_000,
          end: now + 10_800_000,
        },
      ],
    });
    const parsed = parseCloudflareHighlights(raw, now);
    expect(parsed?.topPicks).toHaveLength(1);
  });

  it("enforces 16 KB client payload limit and rejects invalid codes before network", async () => {
    const badCode = await pushPersonalSync(makeSettings(), "12");
    expect(badCode.ok).toBe(false);
    expect(badCode.message).toMatch(/valid 6-character/i);

    const hugeDismissed: Record<string, number> = {};
    for (let i = 0; i < 200; i++) {
      hugeDismissed[`${"X".repeat(100)}_${i}`] = 1_900_000_000_000;
    }
    const oversized = await pushPersonalSync(
      makeSettings({ dismissedShows: hugeDismissed }),
      "K7M4P9"
    );
    expect(oversized.ok).toBe(false);
    expect(oversized.message).toMatch(/16 KB/i);
  });
});
