export interface EpgShow {
  title: string;
  start: number; // epoch ms
  end: number;   // epoch ms
  progress: number; // 0-100
  start_time_str?: string;
  description?: string;
  posterUrl?: string;
}

export interface ChannelSchedule {
  channel_id: number;
  name: string;
  current: EpgShow | null;
  next: EpgShow | null;
}

export interface EpgNowNextResponse {
  updated_at: number;
  generated_at: number;
  timezone: string;
  total_channels: number;
  channels: Record<string, ChannelSchedule>;
}

export interface EpgCatalogueItemFromWorker {
  title: string;
  desc?: string;
  duration?: number;
  start: number;
  end: number;
  start_time_str?: string;
  end_time_str?: string;
  is_live?: boolean;
  progress?: number;
}

export interface EpgCatalogueWorkerResponse {
  updated_at: number;
  timezone: string;
  catalogues: Record<string, {
    channel_id: number;
    name: string;
    category: string;
    total_shows: number;
    shows: EpgCatalogueItemFromWorker[];
  }>;
}

export interface EpgCatalogueShow {
  title: string;
  description?: string;
  durationMinutes: number;
  startEpoch: number;
  endEpoch: number;
  startTimeStr: string;
  endTimeStr: string;
  isLive: boolean;
  progress: number;
}

export interface EpgChannelCatalogue {
  channelId: number;
  channelName: string;
  category: string;
  shows: EpgCatalogueShow[];
}
