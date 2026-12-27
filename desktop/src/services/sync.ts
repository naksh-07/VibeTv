import type { AppSettings, AudioDspMode, DataSaverHeight, PersonalSyncPayload, ThemeMode } from "../types";

export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const CODE_REGEX = /^[A-Z0-9]{6}$/;
const VALID_DSP_MODES = new Set<AudioDspMode>(["off", "dialogue", "night"]);
const VALID_DATA_SAVER = new Set<DataSaverHeight>([0, 480, 720, 1080]);
const VALID_THEME_MODES = new Set<ThemeMode>(["system", "light", "dark"]);
const RESERVED_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_SYNC_PAYLOAD_BYTES = 16 * 1024;
const MAX_SYNC_RESPONSE_BYTES = 64 * 1024;

export interface SyncResult {
  ok: boolean;
  code?: string;
  updatedAt?: number;
  updated?: AppSettings;
  themeChanged?: boolean;
  message: string;
}

export function generateSyncCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

export function normalizeSyncCode(raw: string): string {
  const code = String(raw || "").trim().toUpperCase();
  return CODE_REGEX.test(code) ? code : "";
}

const MAX_SAFE_EPOCH_MS = 8_640_000_000_000_000;

function sanitizeDismissedShows(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 200) break;
    const key = k.trim();
    if (!key || key.length > 120 || RESERVED_KEYS.has(key)) continue;
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > MAX_SAFE_EPOCH_MS) continue;
    const rounded = Math.round(v);
    if (!Number.isSafeInteger(rounded)) continue;
    out[key] = rounded;
    count++;
  }
  return out;
}

function sanitizeFollowedShows(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (out.length >= 100) break;
    if (typeof item !== "string") continue;
    const trimmed = item.trim().slice(0, 120);
    if (trimmed) out.push(trimmed);
  }
  return out;
}

function isHttpsWorkerBase(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:") return null;
    return trimmed;
  } catch {
    return null;
  }
}

async function readSafeJsonObject(res: Response): Promise<Record<string, unknown> | null> {
  const cl = res.headers.get("content-length");
  if (cl && Number(cl) > MAX_SYNC_RESPONSE_BYTES) return null;
  const text = await res.text();
  if (!text || text.length > MAX_SYNC_RESPONSE_BYTES) return null;
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function buildSyncPayload(settings: AppSettings): PersonalSyncPayload {
  return {
    favorites: Array.isArray(settings.favoriteChannelIds)
      ? settings.favoriteChannelIds.filter((x) => Number.isInteger(x) && x > 0).slice(0, 200)
      : [],
    followedShows: sanitizeFollowedShows(settings.followedShows),
    dismissedShows: sanitizeDismissedShows(settings.dismissedShows),
    themeMode: VALID_THEME_MODES.has(settings.themeMode) ? settings.themeMode : "system",
    sessionBudgetMin: Number.isFinite(settings.sessionBudgetMin)
      ? Math.max(0, Math.min(240, Math.round(settings.sessionBudgetMin)))
      : 45,
    windDownHour: Number.isFinite(settings.windDownHour)
      ? Math.max(-1, Math.min(23, Math.round(settings.windDownHour)))
      : 23,
    lastChannelId:
      settings.lastChannelId !== null && Number.isInteger(settings.lastChannelId) && settings.lastChannelId > 0
        ? settings.lastChannelId
        : -1,
    audioDspMode: VALID_DSP_MODES.has(settings.audioDspMode) ? settings.audioDspMode : "dialogue",
    dataSaverHeight: VALID_DATA_SAVER.has(settings.dataSaverHeight) ? settings.dataSaverHeight : 0,
    autoCcOnMute: Boolean(settings.autoCcOnMute),
  };
}

export function applySyncPayload(
  prev: AppSettings,
  payload: Partial<PersonalSyncPayload>
): AppSettings {
  const incomingTheme = payload.themeMode;
  let themeMode: ThemeMode = prev.themeMode;
  if (incomingTheme === "amoled") {
    themeMode = "dark";
  } else if (incomingTheme && VALID_THEME_MODES.has(incomingTheme)) {
    themeMode = incomingTheme;
  }

  const audioDspMode: AudioDspMode =
    payload.audioDspMode && VALID_DSP_MODES.has(payload.audioDspMode)
      ? payload.audioDspMode
      : prev.audioDspMode;

  const dataSaverHeight: DataSaverHeight =
    payload.dataSaverHeight !== undefined && VALID_DATA_SAVER.has(payload.dataSaverHeight)
      ? payload.dataSaverHeight
      : prev.dataSaverHeight;

  const sessionBudgetMin =
    typeof payload.sessionBudgetMin === "number" && Number.isFinite(payload.sessionBudgetMin)
      ? Math.max(0, Math.min(240, Math.round(payload.sessionBudgetMin)))
      : prev.sessionBudgetMin;

  const windDownHour =
    typeof payload.windDownHour === "number" && Number.isFinite(payload.windDownHour)
      ? Math.max(-1, Math.min(23, Math.round(payload.windDownHour)))
      : prev.windDownHour;

  const favoriteChannelIds = Array.isArray(payload.favorites)
    ? payload.favorites.filter((x) => Number.isInteger(x) && x > 0).slice(0, 200)
    : prev.favoriteChannelIds;

  const followedShows = Array.isArray(payload.followedShows)
    ? sanitizeFollowedShows(payload.followedShows)
    : prev.followedShows;

  const dismissedShows =
    payload.dismissedShows && typeof payload.dismissedShows === "object" && !Array.isArray(payload.dismissedShows)
      ? sanitizeDismissedShows(payload.dismissedShows)
      : prev.dismissedShows;

  const lastChannelId =
    typeof payload.lastChannelId === "number" && Number.isInteger(payload.lastChannelId)
      ? payload.lastChannelId > 0
        ? payload.lastChannelId
        : prev.lastChannelId
      : prev.lastChannelId;

  const autoCcOnMute =
    typeof payload.autoCcOnMute === "boolean" ? payload.autoCcOnMute : prev.autoCcOnMute;

  return {
    ...prev,
    favoriteChannelIds,
    followedShows,
    dismissedShows,
    themeMode,
    sessionBudgetMin,
    windDownHour,
    lastChannelId,
    audioDspMode,
    dataSaverHeight,
    autoCcOnMute,
    // Explicitly preserve desktop-only fields
    dvrDir: prev.dvrDir,
    volume: prev.volume,
    aiCaptionsEnabled: prev.aiCaptionsEnabled,
    captionModel: prev.captionModel,
    startWithWindows: prev.startWithWindows,
    autoRecordShows: prev.autoRecordShows,
    notifiedChannelIds: prev.notifiedChannelIds,
    dvrBudgetGb: prev.dvrBudgetGb,
    proxyShieldMode: prev.proxyShieldMode,
    workerBaseUrl: prev.workerBaseUrl,
    workerApiKey: prev.workerApiKey,
  };
}

export async function pushPersonalSync(settings: AppSettings, rawCode: string): Promise<SyncResult> {
  const code = normalizeSyncCode(rawCode);
  if (!code) {
    return { ok: false, message: "Enter a valid 6-character sync code." };
  }
  const base = isHttpsWorkerBase(settings.workerBaseUrl);
  if (!base) {
    return { ok: false, message: "Worker URL must be a valid HTTPS address." };
  }

  const body = JSON.stringify(buildSyncPayload(settings));
  if (new TextEncoder().encode(body).length > MAX_SYNC_PAYLOAD_BYTES) {
    return {
      ok: false,
      code,
      message: "Sync profile exceeds 16 KB limit — trim followed or dismissed shows.",
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${base}/v1/sync?code=${encodeURIComponent(code)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: controller.signal,
    });
    const data = await readSafeJsonObject(res);
    if (!res.ok) {
      const errMsg =
        data && typeof data.error === "string"
          ? data.error.slice(0, 120)
          : `Sync push failed (HTTP ${res.status})`;
      return { ok: false, code, message: errMsg };
    }
    const updatedAt = data && typeof data.updatedAt === "number" ? data.updatedAt : Date.now();
    return {
      ok: true,
      code,
      updatedAt,
      message: `Synced to code ${code}.`,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      code,
      message: isAbort ? "Sync push timed out." : "Network error while pushing sync.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function pullPersonalSync(settings: AppSettings, rawCode: string): Promise<SyncResult> {
  const code = normalizeSyncCode(rawCode);
  if (!code) {
    return { ok: false, message: "Enter a valid 6-character sync code." };
  }
  const base = isHttpsWorkerBase(settings.workerBaseUrl);
  if (!base) {
    return { ok: false, message: "Worker URL must be a valid HTTPS address." };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${base}/v1/sync?code=${encodeURIComponent(code)}`, {
      method: "GET",
      signal: controller.signal,
    });
    const data = await readSafeJsonObject(res);
    if (!res.ok) {
      const errMsg =
        data && typeof data.error === "string"
          ? data.error.slice(0, 120)
          : `Sync pull failed (HTTP ${res.status})`;
      return { ok: false, code, message: errMsg };
    }
    if (!data) {
      return { ok: false, code, message: "Received invalid sync response from server." };
    }
    const updatedAt = typeof data.updatedAt === "number" ? data.updatedAt : Date.now();
    const updated: AppSettings = {
      ...applySyncPayload(settings, data as Partial<PersonalSyncPayload>),
      syncCode: code,
      lastSyncAt: updatedAt,
    };
    const themeChanged = updated.themeMode !== settings.themeMode;
    return {
      ok: true,
      code,
      updatedAt,
      updated,
      themeChanged,
      message: `Pulled profile ${code}.`,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      code,
      message: isAbort ? "Sync pull timed out." : "Network error while pulling sync.",
    };
  } finally {
    clearTimeout(timer);
  }
}
