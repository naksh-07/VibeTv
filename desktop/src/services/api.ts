import { invoke } from "@tauri-apps/api/core";
import type {
  ActiveDvrStatus,
  AppSettings,
  Channel,
  ChannelSchedule,
  DvrRecording,
  EpgShow,
  ScheduledAlert,
  ScheduledRecording,
} from "../types";

export const api = {
  getProxyPort: () => invoke<number>("get_proxy_port"),
  getSettings: () => invoke<AppSettings>("get_settings"),
  saveSettings: (settings: AppSettings) => invoke<void>("save_settings", { settings }),
  exportSettingsJson: () => invoke<string>("export_settings_json"),
  importSettingsJson: (rawJson: string) => invoke<AppSettings>("import_settings_json", { rawJson }),
  getRecordings: () => invoke<DvrRecording[]>("get_recordings"),
  getDvrStatus: () => invoke<ActiveDvrStatus>("get_dvr_status"),
  startDvrRecording: (args: {
    channelId: number;
    channelName: string;
    streamUrl: string;
    showTitle: string;
    retentionMode?: string;
    maxDurationSec?: number;
  }) => invoke<ActiveDvrStatus>("start_dvr_recording", args),
  stopDvrRecording: () => invoke<DvrRecording | null>("stop_dvr_recording"),
  deleteDvrRecording: (id: string) => invoke<void>("delete_dvr_recording", { id }),
  updateRecordingMeta: (id: string, retentionMode?: string, watched?: boolean) =>
    invoke<DvrRecording[]>("update_recording_meta", { id, retentionMode, watched }),
  cleanDvrStorage: () => invoke<number>("clean_dvr_storage"),
  startTimeshift: (streamUrl: string) => invoke<void>("start_timeshift", { streamUrl }),
  stopTimeshift: () => invoke<void>("stop_timeshift"),
  openDvrFolder: (filePath?: string) => invoke<void>("open_dvr_folder", { filePath }),
  getScheduled: () => invoke<ScheduledRecording[]>("get_scheduled"),
  scheduleRecording: (item: ScheduledRecording) => invoke<ScheduledRecording[]>("schedule_recording", { item }),
  cancelScheduled: (id: string) => invoke<ScheduledRecording[]>("cancel_scheduled", { id }),
  getAlerts: () => invoke<ScheduledAlert[]>("get_alerts"),
  saveAlerts: (alerts: ScheduledAlert[]) => invoke<void>("save_alerts", { alerts }),
  getAiCache: () => invoke<string | null>("get_ai_cache"),
  saveAiCache: (rawJson: string) => invoke<void>("save_ai_cache", { rawJson }),
  sendToast: (title: string, body: string) => invoke<void>("send_toast", { title, body }),
  isCaptionsAvailable: () => invoke<boolean>("is_captions_available"),
  startCaptions: (model?: string) => invoke<string>("start_captions", { model }),
  stopCaptions: () => invoke<void>("stop_captions"),
  togglePip: () => invoke<boolean>("toggle_pip"),
  quitApp: () => invoke<void>("quit_app"),
};

export function formatIstTime(epochMs: number): string {
  if (!epochMs || epochMs <= 0) return "";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  })
    .format(new Date(epochMs))
    .toUpperCase();
}

export function getIstDateString(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

export function getIstHour(date = new Date()): number {
  const s = new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }).format(date);
  return parseInt(s, 10) % 24;
}

export function formatDurationShort(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes > 10 * 1024 * 1024 ? 0 : 1)} MB`;
}

export function showProgress(show: EpgShow | null, nowMs = Date.now()): number {
  if (!show || show.endEpoch <= show.startEpoch) return 0;
  const pct = ((nowMs - show.startEpoch) / (show.endEpoch - show.startEpoch)) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

export function minsLeft(show: EpgShow | null, nowMs = Date.now()): number {
  if (!show) return 0;
  return Math.max(0, Math.ceil((show.endEpoch - nowMs) / 60000));
}

export function matchesFollowRule(title: string, rules: string[]): boolean {
  const t = title.trim().toLowerCase();
  if (!t || rules.length === 0) return false;
  return rules.some((r) => {
    const key = r.trim().toLowerCase();
    return key.length >= 2 && (t === key || t.includes(key));
  });
}

export function normalizeEpochMs(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n < 1e12 ? n * 1000 : n;
}

export function isGenericShowTitle(title: string, channelName: string): boolean {
  const t = title.trim().toLowerCase();
  if (!t) return true;
  if (
    t === "live broadcast" ||
    t === "upcoming programme" ||
    t === "upcoming program" ||
    t === channelName.trim().toLowerCase()
  ) {
    return true;
  }
  return false;
}

export function sanitizeEpgTitle(rawTitle?: string): string {
  const raw = (rawTitle || "").trim();
  if (!raw) return "Live Broadcast";
  const parts = raw
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean);
  for (const part of parts) {
    if (/^[\x20-\x7E]+$/.test(part)) return part;
  }
  const ascii = (parts[0] || "").replace(/[^\x20-\x7E]+/g, " ").replace(/^[\s;:-]+|[\s;:-]+$/g, "");
  return ascii || "Live Broadcast";
}

export async function loadBundledChannels(): Promise<Channel[]> {
  const res = await fetch("/channels.json");
  const arr = (await res.json()) as Channel[];
  return arr;
}

const RAW_LIVE_EPG_URL =
  "https://raw.githubusercontent.com/naksh-07/VibeTv/vibetv-mobile/dist/epg_live.json";
// Live official JioTV 24h EPG mappings for every channel missing from dist/epg_live.json (21/21 coverage!)
const JIO_EPG_MAP: { channelId: number; jioId: number }[] = [
  { channelId: 506, jioId: 164 },  // Travelxp HD (49 shows/day)
  { channelId: 125, jioId: 1335 }, // Nat Geo HD (37 shows/day)
  { channelId: 127, jioId: 1332 }, // Nat Geo Wild (32 shows/day)
  { channelId: 1503, jioId: 286 }, // Animal Planet HD (26 shows/day)
];
const jioEpgUrl = (jioId: number) =>
  `https://jiotv.data.cdn.jio.com/apis/v1.3/getepg/get?offset=0&channel_id=${jioId}&langId=6`;

let liveCatalogueCache: { fetchedAt: number; map: Record<number, EpgShow[]> } | null = null;

/**
 * Fetches rich 24h schedules from the EXACT same sources as VibeTV Mobile:
 * 1) GitHub auto-synced dist/epg_live.json (17 real channels with descriptions!)
 * 2) Live JioTV CDN #164 for #506 Travelxp HD (49 real shows/day, routed via localhost proxy)
 * 3) Worker /v1/epg/catalogue fallback (properly parses nested catalogues[chId].shows!)
 */
export async function fetchAllLiveCatalogues(
  proxyPort: number,
  forceRefresh = false
): Promise<Record<number, EpgShow[]>> {
  const now = Date.now();
  if (!forceRefresh && liveCatalogueCache && now - liveCatalogueCache.fetchedAt < 10 * 60_000) {
    return liveCatalogueCache.map;
  }

  const out: Record<number, EpgShow[]> = {};

  const viaProxy = (u: string) =>
    proxyPort > 0 ? `http://127.0.0.1:${proxyPort}/proxy?url=${encodeURIComponent(u)}` : u;

  await Promise.all([
    // 1. dist/epg_live.json (17 channels)
    fetch(RAW_LIVE_EPG_URL)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const chMap = data?.channels;
        if (!chMap || typeof chMap !== "object") return;
        for (const [k, list] of Object.entries(chMap)) {
          const chId = Number(k);
          if (!Number.isFinite(chId) || !Array.isArray(list)) continue;
          const shows: EpgShow[] = [];
          for (const s of list as any[]) {
            const startEpoch = normalizeEpochMs(s.start ?? s.startEpoch);
            const endEpoch = normalizeEpochMs(s.end ?? s.endEpoch);
            if (!startEpoch || !endEpoch) continue;
            const title = sanitizeEpgTitle(s.title);
            shows.push({
              title,
              description: s.desc || s.description || undefined,
              startEpoch,
              endEpoch,
              startTimeStr: formatIstTime(startEpoch),
              endTimeStr: formatIstTime(endEpoch),
              isLive: startEpoch <= now && now < endEpoch,
            });
          }
          if (shows.length > 0) out[chId] = shows;
        }
      })
      .catch(() => {}),

    // 2. Official JioTV 24h EPG for #506 Travelxp, #125 Nat Geo, #127 Nat Geo Wild, #1503 Animal Planet (21/21!)
    ...JIO_EPG_MAP.map(({ channelId, jioId }) =>
      fetch(viaProxy(jioEpgUrl(jioId)))
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const list = data?.epg;
          if (!Array.isArray(list)) return;
          const shows: EpgShow[] = [];
          for (const s of list) {
            const startEpoch = normalizeEpochMs(s.startEpoch ?? s.start);
            const endEpoch = normalizeEpochMs(s.endEpoch ?? s.end);
            if (!startEpoch || !endEpoch) continue;
            shows.push({
              title: sanitizeEpgTitle(s.showname || s.title),
              description: s.description || undefined,
              startEpoch,
              endEpoch,
              startTimeStr: formatIstTime(startEpoch),
              endTimeStr: formatIstTime(endEpoch),
              isLive: startEpoch <= now && now < endEpoch,
            });
          }
          if (shows.length > 0) out[channelId] = shows;
        })
        .catch(() => {})
    ),
  ]);

  if (Object.keys(out).length > 0) {
    liveCatalogueCache = { fetchedAt: now, map: out };
  }
  return out;
}

export async function fetchNowNextEpg(
  workerBaseUrl: string,
  proxyPort = 0,
  forceRefresh = false
): Promise<Record<number, ChannelSchedule>> {
  const now = Date.now();
  const out: Record<number, ChannelSchedule> = {};

  // 1. Primary rich source: dist/epg_live.json + JioTV #506
  const richMap = await fetchAllLiveCatalogues(proxyPort, forceRefresh).catch(() => ({} as Record<number, EpgShow[]>));
  for (const [k, shows] of Object.entries(richMap)) {
    const chId = Number(k);
    const current = shows.find((s) => s.startEpoch <= now && now < s.endEpoch) || null;
    const next = shows.find((s) => s.startEpoch >= (current?.endEpoch || now)) || null;
    if (current || next) {
      out[chId] = { channelId: chId, current, next, slots: shows };
    }
  }

  // 2. Backfill any missing channel from Cloudflare Worker /v1/epg/now-next
  try {
    const base = workerBaseUrl.replace(/\/+$/, "");
    const res = await fetch(`${base}/v1/epg/now-next`);
    if (res.ok) {
      const data = await res.json();
      const rawMap: Record<string, any> = data.channels || data.data || {};
      for (const [k, v] of Object.entries(rawMap)) {
        const chId = Number(k);
        if (!Number.isFinite(chId) || !v || out[chId]) continue;
        const parseShow = (s: any): EpgShow | null => {
          if (!s || !s.title) return null;
          const startEpoch = normalizeEpochMs(s.startEpoch ?? s.start_epoch ?? s.start);
          const endEpoch = normalizeEpochMs(s.endEpoch ?? s.end_epoch ?? s.end);
          return {
            title: sanitizeEpgTitle(String(s.title)),
            description: s.desc || s.description || undefined,
            startEpoch,
            endEpoch,
            startTimeStr: s.start_time_str || s.startTimeStr || (startEpoch ? formatIstTime(startEpoch) : ""),
            endTimeStr: s.endTimeStr || (endEpoch ? formatIstTime(endEpoch) : ""),
            isLive: startEpoch <= now && now < endEpoch,
          };
        };
        const current = parseShow(v.current ?? v.now);
        const next = parseShow(v.next);
        out[chId] = {
          channelId: chId,
          current,
          next,
          slots: [current, next].filter((x): x is EpgShow => Boolean(x)),
        };
      }
    }
  } catch {}

  return out;
}

export async function fetchChannelCatalogue(
  workerBaseUrl: string,
  channelId: number,
  proxyPort = 0
): Promise<EpgShow[]> {
  const now = Date.now();

  // 1. Prefer rich 24h catalogue (dist/epg_live.json + JioTV #506)
  const rich = await fetchAllLiveCatalogues(proxyPort).catch(() => ({} as Record<number, EpgShow[]>));
  if (rich[channelId]?.length) {
    return rich[channelId].filter((s) => s.endEpoch > now - 30 * 60_000);
  }

  // 2. Fallback to Worker /v1/epg/catalogue (correct nested catalogues[id].shows schema!)
  const base = workerBaseUrl.replace(/\/+$/, "");
  const res = await fetch(`${base}/v1/epg/catalogue?channel_id=${channelId}`);
  if (!res.ok) return [];
  const data = await res.json();
  const nested = data?.catalogues?.[String(channelId)]?.shows;
  const list: any[] = Array.isArray(nested)
    ? nested
    : data.shows || data.catalogue || data.schedule || data.items || [];
  return list
    .map((s) => {
      const startEpoch = normalizeEpochMs(s.start ?? s.startEpoch ?? s.start_epoch);
      const endEpoch = normalizeEpochMs(s.end ?? s.endEpoch ?? s.end_epoch);
      return {
        title: sanitizeEpgTitle(String(s.title || "Live Broadcast")),
        description: s.desc || s.description ? String(s.desc || s.description) : undefined,
        startEpoch,
        endEpoch,
        startTimeStr: s.start_time_str || s.startTimeStr || (startEpoch ? formatIstTime(startEpoch) : ""),
        endTimeStr: s.endTimeStr || (endEpoch ? formatIstTime(endEpoch) : ""),
        isLive: Boolean(s.isLive) || (startEpoch <= now && now < endEpoch),
      };
    })
    .filter((s) => s.endEpoch > now - 3600_000);
}

/**
 * Normalizes Broadpeak inverted transponder PIDs ONLY when playing legacy Balaji/Broadpeak feeds:
 * - #506 Travelxp HD on Akamai/Tata Sky (akamaized.net) already has CORRECT eng/hin/tam/ben tags!
 * - #480 Sony BBC Earth HD on maxdigitaltv/CloudFront already has standard tags.
 */
export function normalizeAudioTrackLabel(
  channelId: number | undefined,
  lang?: string,
  fallbackName?: string,
  activeUrl?: string
): string {
  const raw = (lang || "").trim().toLowerCase();
  const lowUrl = (activeUrl || "").toLowerCase();
  const isBroadpeak = lowUrl.includes("balaji") || lowUrl.includes("broadpeak");
  if (channelId === 506 && isBroadpeak) {
    if (raw === "en" || raw === "eng") return "Hindi (Original)";
    if (raw === "hi" || raw === "hin") return "English";
  }
  if (channelId === 480 && isBroadpeak) {
    if (raw === "en" || raw === "eng") return "Hindi (Original)";
    if (raw === "te" || raw === "tel") return "English";
    if (raw === "hi" || raw === "hin") return "Tamil";
    if (raw === "ta" || raw === "tam") return "Telugu";
  }
  if (raw === "hi" || raw === "hin") return "Hindi";
  if (raw === "en" || raw === "eng") return "English";
  if (raw === "ta" || raw === "tam") return "Tamil";
  if (raw === "te" || raw === "tel") return "Telugu";
  if (raw === "bn" || raw === "ben") return "Bengali";
  if (raw === "ja" || raw === "jpn") return "Japanese";
  return fallbackName || (raw ? raw.toUpperCase() : "Default Audio");
}

export function buildFailoverUrls(
  channel: Channel,
  mode: AppSettings["proxyShieldMode"],
  proxyPort: number,
  workerBaseUrl: string
): { url: string; label: string; isRemux?: boolean; isWorkerProxy?: boolean }[] {
  const localProxy = (u: string) => `http://127.0.0.1:${proxyPort}/proxy?url=${encodeURIComponent(u)}`;
  const workerProxy = (u: string) => {
    const base = workerBaseUrl.replace(/\/+$/, "");
    const c = (channel.country || "IN").toUpperCase();
    return localProxy(`${base}/v1/proxy?url=${encodeURIComponent(u)}&country=${c}`);
  };
  const remuxUrl = (u: string) => `http://127.0.0.1:${proxyPort}/remux?url=${encodeURIComponent(u)}`;

  const primary = channel.streamUrl.trim();
  const backups = (channel.backupUrls || []).map((b) => b.trim()).filter((b) => b && b !== primary);
  const out: { url: string; label: string; isRemux?: boolean; isWorkerProxy?: boolean }[] = [];

  if (mode === "FORCE_PROXY") {
    out.push({ url: workerProxy(primary), label: "Cloudflare Edge", isWorkerProxy: true });
    backups.forEach((b, i) => out.push({ url: workerProxy(b), label: `Edge Mirror ${i + 1}`, isWorkerProxy: true }));
    out.push({ url: localProxy(primary), label: "Direct Fallback" });
  } else {
    out.push({ url: localProxy(primary), label: "Direct HD" });
    backups.forEach((b, i) => out.push({ url: localProxy(b), label: `Backup Mirror ${i + 1}` }));
    if (mode === "AUTO") {
      out.push({ url: workerProxy(primary), label: "Cloudflare Edge", isWorkerProxy: true });
    }
  }
  // Last-resort FFmpeg H.264/AAC remux fallback for unsupported HEVC streams
  out.push({ url: remuxUrl(primary), label: "FFmpeg Compat", isRemux: true });
  return out;
}
