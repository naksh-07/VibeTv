export interface Channel {
  id: number;
  name: string;
  category: string;
  streamUrl: string;
  logo?: string;
  jioId?: number;
  tvgId?: string;
  country?: string;
  language?: string;
  target_lang?: string;
  quality?: string;
  source?: string;
  isSubtitled?: boolean;
  backupUrls?: string[];
  isHealthy?: boolean;
  description?: string;
  isPriority?: boolean;
  isHot?: boolean;
}

export type LinguisticPillar = 'all' | 'hindi' | 'english' | 'subtitled';
export type AspectRatioMode = 'fit' | 'zoom' | 'stretch';
