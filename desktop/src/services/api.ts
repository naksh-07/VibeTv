import { invoke } from "@tauri-apps/api/core";
import type {
  ActiveDvrStatus,
  AppSettings,
  Channel,
  ChannelSchedule,
  DvrBookmark,
  DvrRecording,
  EpgShow,
  ScheduledAlert,
  ScheduledRecording,
} from "../types";

export const api = {
  getProxyPort: () => invoke<number>("get_proxy_port"),
  getProxyToken: () => invoke<string>("get_proxy_token"),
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
  getAllDvrBookmarks: () => invoke<Record<string, DvrBookmark[]>>("get_all_dvr_bookmarks"),
  getDvrBookmarks: (recordingId: string) => invoke<DvrBookmark[]>("get_dvr_bookmarks", { recordingId }),
  addDvrBookmark: (recordingId: string, positionMs: number, label: string) =>
    invoke<DvrBookmark[]>("add_dvr_bookmark", { recordingId, positionMs, label }),
  removeDvrBookmark: (recordingId: string, bookmarkId: string) =>
    invoke<DvrBookmark[]>("remove_dvr_bookmark", { recordingId, bookmarkId }),
  setWindowTheme: (theme: "light" | "dark") => invoke<void>("set_window_theme", { theme }),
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
  resetCaptions: () => invoke<void>("reset_captions"),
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

export function getProxyBase(proxyPort: number, proxyToken = ""): string {
  if (!proxyPort || proxyPort <= 0) return "";
  return proxyToken
    ? `http://127.0.0.1:${proxyPort}/s/${encodeURIComponent(proxyToken)}`
    : `http://127.0.0.1:${proxyPort}`;
}

// PC-only catalog exclusions (keeps Mobile/Worker/GitHub untouched)
export const PC_EXCLUDED_CHANNEL_IDS = new Set([4611]); // Epic Bharat

const MASTER_CATALOG_URL =
  "https://raw.githubusercontent.com/naksh-07/VibeTv/vibetv-mobile/dist/master_catalog.json";

function isHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== "string" || !raw.trim()) return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function parseValidChannels(raw: unknown): Channel[] | null {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as { channels?: unknown }).channels)
      ? (raw as { channels: unknown[] }).channels
      : null;
  if (!list || list.length === 0) return null;
  const valid = list
    .filter(
      (item): item is Channel =>
        Boolean(item) &&
        typeof item === "object" &&
        Number.isInteger((item as Channel).id) &&
        (item as Channel).id > 0 &&
        !PC_EXCLUDED_CHANNEL_IDS.has((item as Channel).id) &&
        isHttpUrl((item as Channel).streamUrl)
    )
    .map((ch) => ({
      ...ch,
      streamUrl: ch.streamUrl.trim(),
      backupUrls: Array.isArray(ch.backupUrls) ? ch.backupUrls.filter(isHttpUrl) : undefined,
      country:
        typeof ch.country === "string" && /^[A-Za-z]{2}$/.test(ch.country.trim())
          ? ch.country.trim().toUpperCase()
          : undefined,
    }));
  return valid.length > 0 ? valid : null;
}

async function fetchJsonWithTimeout(url: string, timeoutMs: number): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function loadBundledChannels(): Promise<Channel[]> {
  const res = await fetch("/channels.json");
  if (!res.ok) return [];
  const raw = await res.json();
  return parseValidChannels(raw) || [];
}

export async function loadChannels(workerBaseUrl: string): Promise<Channel[]> {
  const base = workerBaseUrl.replace(/\/+$/, "");
  // Race Worker (3.5s) and GitHub (4s) in parallel so offline/stalled Worker never causes a 10s boot stall!
  const workerPromise = base
    ? fetchJsonWithTimeout(`${base}/v1/channels`, 3500).then(parseValidChannels)
    : Promise.resolve(null);
  const githubPromise = fetchJsonWithTimeout(MASTER_CATALOG_URL, 4000).then(parseValidChannels);

  const fromWorker = await workerPromise;
  if (fromWorker) return fromWorker;

  const fromGithub = await githubPromise;
  if (fromGithub) return fromGithub;

  return loadBundledChannels();
}

const RAW_LIVE_EPG_URL =
  "https://raw.githubusercontent.com/naksh-07/VibeTv/vibetv-mobile/dist/epg_live.json";
// Live official JioTV 24h EPG mapping strictly for #506 Travelxp HD (missing from dist/epg_live.json)
export const JIO_EPG_MAP = [{ channelId: 506, jioId: 164 }] as const;
const jioEpgUrl = (jioId: number) =>
  `https://jiotv.data.cdn.jio.com/apis/v1.3/getepg/get?offset=0&channel_id=${jioId}&langId=6`;

let liveCatalogueCache: {
  fetchedAt: number;
  istDate: string;
  usedProxy: boolean;
  map: Record<number, EpgShow[]>;
} | null = null;

/**
 * Fetches rich 24h schedules from the EXACT same sources as VibeTV Mobile:
 * 1) GitHub auto-synced dist/epg_live.json (17 real channels with descriptions!)
 * 2) Live JioTV CDN #164 for #506 Travelxp HD (49 real shows/day, routed via localhost proxy)
 * 3) Worker /v1/epg/catalogue fallback (properly parses nested catalogues[chId].shows!)
 */
export async function fetchAllLiveCatalogues(
  proxyPort: number,
  forceRefresh = false,
  proxyToken = ""
): Promise<Record<number, EpgShow[]>> {
  const now = Date.now();
  const istDate = getIstDateString(new Date(now));
  const hasProxy = proxyPort > 0;
  if (
    !forceRefresh &&
    liveCatalogueCache &&
    now >= liveCatalogueCache.fetchedAt &&
    now - liveCatalogueCache.fetchedAt < 10 * 60_000 &&
    liveCatalogueCache.istDate === istDate &&
    (!hasProxy || liveCatalogueCache.usedProxy)
  ) {
    // Recompute isLive dynamically against current wall clock so cached slots never go stale!
    const refreshed: Record<number, EpgShow[]> = {};
    for (const [k, shows] of Object.entries(liveCatalogueCache.map)) {
      refreshed[Number(k)] = shows.map((s) => ({
        ...s,
        isLive: s.startEpoch <= now && now < s.endEpoch,
      }));
    }
    return refreshed;
  }

  const out: Record<number, EpgShow[]> = {};
  let mainEpgSucceeded = false;

  const pBase = getProxyBase(proxyPort, proxyToken);
  const viaProxy = (u: string) =>
    pBase ? `${pBase}/proxy?url=${encodeURIComponent(u)}` : u;

  await Promise.all([
    // 1. dist/epg_live.json (with 6s timeout so hung CDN never blocks UI)
    fetchJsonWithTimeout(RAW_LIVE_EPG_URL, 6000)
      .then((data: any) => {
        const chMap = data?.channels;
        if (!chMap || typeof chMap !== "object") return;
        mainEpgSucceeded = true;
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

    // 2. Official JioTV 24h EPG strictly for #506 Travelxp HD (6s timeout)
    ...JIO_EPG_MAP.map(({ channelId, jioId }) =>
      fetchJsonWithTimeout(viaProxy(jioEpgUrl(jioId)), 6000)
        .then((data: any) => {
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

  // Only cache when the main epg_live.json succeeded so a transient error never poisons cache with 1 channel!
  if (mainEpgSucceeded && Object.keys(out).length > 0) {
    liveCatalogueCache = { fetchedAt: now, istDate, usedProxy: hasProxy, map: out };
  }
  return out;
}

export async function fetchNowNextEpg(
  workerBaseUrl: string,
  proxyPort = 0,
  forceRefresh = false,
  proxyToken = ""
): Promise<Record<number, ChannelSchedule>> {
  const now = Date.now();
  const out: Record<number, ChannelSchedule> = {};

  // 1. Primary rich source: dist/epg_live.json + JioTV #506
  const richMap = await fetchAllLiveCatalogues(proxyPort, forceRefresh, proxyToken).catch(
    () => ({} as Record<number, EpgShow[]>)
  );
  for (const [k, rawShows] of Object.entries(richMap)) {
    const chId = Number(k);
    const shows = [...rawShows].sort((a, b) => a.startEpoch - b.startEpoch);
    const current = shows.find((s) => s.startEpoch <= now && now < s.endEpoch) || null;
    const next = shows.find((s) => s.startEpoch >= (current?.endEpoch || now)) || null;
    if (current || next) {
      out[chId] = { channelId: chId, current, next, slots: shows };
    }
  }

  // 2. Backfill any missing channel from Cloudflare Worker /v1/epg/now-next (6s timeout)
  try {
    const base = workerBaseUrl.replace(/\/+$/, "");
    const data = base ? ((await fetchJsonWithTimeout(`${base}/v1/epg/now-next`, 6000)) as any) : null;
    if (data && typeof data === "object") {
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
  proxyPort = 0,
  proxyToken = ""
): Promise<EpgShow[]> {
  const now = Date.now();

  // 1. Prefer rich 24h catalogue (dist/epg_live.json + JioTV #506)
  const rich = await fetchAllLiveCatalogues(proxyPort, false, proxyToken).catch(
    () => ({} as Record<number, EpgShow[]>)
  );
  if (rich[channelId]?.length) {
    return rich[channelId]
      .filter((s) => s.endEpoch > now - 30 * 60_000)
      .sort((a, b) => a.startEpoch - b.startEpoch);
  }

  // 2. Fallback to Worker /v1/epg/catalogue (correct nested catalogues[id].shows schema + 6s timeout!)
  const base = workerBaseUrl.replace(/\/+$/, "");
  if (!base) return [];
  const data = (await fetchJsonWithTimeout(`${base}/v1/epg/catalogue?channel_id=${channelId}`, 6000)) as any;
  if (!data || typeof data !== "object") return [];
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
  workerBaseUrl: string,
  proxyToken = ""
): { url: string; label: string; isRemux?: boolean; isWorkerProxy?: boolean }[] {
  const pBase = getProxyBase(proxyPort, proxyToken);
  if (!pBase) return [];
  const localProxy = (u: string) => `${pBase}/proxy?url=${encodeURIComponent(u)}`;
  const base = workerBaseUrl.replace(/\/+$/, "");
  const workerProxy = (u: string) => {
    const rawC = (channel.country || "IN").trim().toUpperCase();
    const c = /^[A-Z]{2}$/.test(rawC) ? rawC : "IN";
    return localProxy(`${base}/v1/proxy?url=${encodeURIComponent(u)}&country=${encodeURIComponent(c)}`);
  };
  const remuxUrl = (u: string) => `${pBase}/remux?url=${encodeURIComponent(u)}`;

  const primary = channel.streamUrl.trim();
  const backups = (channel.backupUrls || []).map((b) => b.trim()).filter((b) => b && b !== primary);
  const out: { url: string; label: string; isRemux?: boolean; isWorkerProxy?: boolean }[] = [];

  if (mode === "FORCE_PROXY" && base) {
    out.push({ url: workerProxy(primary), label: "Cloudflare Edge", isWorkerProxy: true });
    backups.forEach((b, i) => out.push({ url: workerProxy(b), label: `Edge Mirror ${i + 1}`, isWorkerProxy: true }));
    out.push({ url: localProxy(primary), label: "Direct Fallback" });
  } else {
    out.push({ url: localProxy(primary), label: "Direct HD" });
    backups.forEach((b, i) => out.push({ url: localProxy(b), label: `Backup Mirror ${i + 1}` }));
    if (mode === "AUTO" && base) {
      out.push({ url: workerProxy(primary), label: "Cloudflare Edge", isWorkerProxy: true });
      backups.forEach((b, i) =>
        out.push({ url: workerProxy(b), label: `Edge Mirror ${i + 1}`, isWorkerProxy: true })
      );
    }
  }
  // Last-resort FFmpeg H.264/AAC remux fallback for unsupported HEVC streams
  out.push({ url: remuxUrl(primary), label: "FFmpeg Compat", isRemux: true });
  backups.forEach((b, i) =>
    out.push({ url: remuxUrl(b), label: `FFmpeg Mirror ${i + 1}`, isRemux: true })
  );
  return out;
}
