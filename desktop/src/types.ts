export interface Channel {
  id: number;
  name: string;
  category: string;
  description?: string;
  streamUrl: string;
  logo?: string;
  country?: string;
  language?: string;
  target_lang?: string;
  tvgId?: string;
  jioId?: number;
  channel_id?: string;
  quality?: string;
  backupUrls?: string[];
  isHealthy?: boolean;
  isSubtitled?: boolean;
  is_subtitled_or_dual?: boolean;
  stream_preset?: string;
}

export interface EpgShow {
  title: string;
  description?: string;
  startEpoch: number;
  endEpoch: number;
  startTimeStr?: string;
  endTimeStr?: string;
  isLive?: boolean;
}

export interface ChannelSchedule {
  channelId: number;
  current: EpgShow | null;
  next: EpgShow | null;
  slots: EpgShow[];
}

export type ThemeMode = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";
export type AudioDspMode = "off" | "dialogue" | "night";
export type DataSaverHeight = 0 | 480 | 720 | 1080;

export interface AppSettings {
  workerBaseUrl: string;
  proxyShieldMode: "AUTO" | "FORCE_PROXY" | "DIRECT_ONLY";
  workerApiKey: string;
  themeMode: ThemeMode;
  audioDspMode: AudioDspMode;
  dataSaverHeight: DataSaverHeight;
  autoCcOnMute: boolean;
  syncCode: string;
  lastSyncAt: number;
  lastAiSyncDate: string;
  lastAiSyncStatus: string;
  sessionBudgetMin: number;
  windDownHour: number;
  dvrBudgetGb: number; // 0 = Unlimited, 5, 10, 20
  dvrDir: string;
  startWithWindows: boolean;
  favoriteChannelIds: number[];
  notifiedChannelIds: number[];
  followedShows: string[];
  autoRecordShows: string[];
  dismissedShows: Record<string, number>;
  lastChannelId: number | null;
  volume: number;
  aiCaptionsEnabled?: boolean;
  captionModel?: "distil-medium.en" | "small.en" | "base.en";
}

export interface PersonalSyncPayload {
  favorites: number[];
  followedShows: string[];
  dismissedShows: Record<string, number>;
  themeMode: ThemeMode | "amoled";
  sessionBudgetMin: number;
  windDownHour: number;
  lastChannelId: number;
  audioDspMode: AudioDspMode;
  dataSaverHeight: DataSaverHeight;
  autoCcOnMute: boolean;
}

export interface DvrBookmark {
  id: string;
  positionMs: number;
  label: string;
  createdAtMs: number;
}

export interface DvrRecording {
  id: string;
  channelId: number;
  channelName: string;
  showTitle: string;
  filePath: string;
  sizeBytes: number;
  durationSec: number;
  createdAt: number;
  retentionMode: "WATCH_LATER" | "PINNED" | "TEMP_2H";
  watched: boolean;
}

export interface ActiveDvrStatus {
  isRecording: boolean;
  id: string | null;
  channelId: number | null;
  channelName: string | null;
  showTitle: string | null;
  elapsedSec: number;
  filePath: string | null;
}

export interface ScheduledRecording {
  id: string;
  channelId: number;
  channelName: string;
  showTitle: string;
  startEpoch: number;
  endEpoch: number;
  source: "MANUAL" | "FOLLOW_RULE" | "AI_PICK";
  status: "PENDING" | "RECORDING" | "COMPLETED" | "FAILED" | "CANCELLED";
  recordingId: string | null;
}

export interface ScheduledAlert {
  id: string;
  channelId: number;
  channelName: string;
  showTitle: string;
  startEpoch: number;
  endEpoch: number;
  triggerEpoch: number;
  reason: string;
}

export interface AiPick {
  channelId: number;
  channelName: string;
  title: string;
  badge: string;
  reason: string;
  startEpoch: number;
  endEpoch: number;
  startTimeStr: string;
  isFollowed?: boolean;
  source?: string;
}

export interface DailyAiCuration {
  istDate: string;
  updatedAtMs: number;
  model: string;
  source?: string;
  topPicks: AiPick[];
}

export type ActiveTab = "live" | "today" | "library";
