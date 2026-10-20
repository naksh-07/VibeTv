import { Channel } from '../types/channel';
import fallbackChannels from '../assets/channels.json';

const WORKER_CHANNELS_URL = 'https://vibetv-backend.riyasaksena502.workers.dev/v1/channels';
const STORAGE_CHANNELS_KEY = 'vibetv_channels_cache';
const STORAGE_LAST_WATCHED_KEY = 'vibetv_last_watched_id';
const STORAGE_FAVORITES_KEY = 'vibetv_favorite_ids';

export const ALLOWED_ELITE_IDS = new Set([
  127, 125, 2282, 1506, 478, 480, 506, 1503, 844, 158, 121, 279, 505
]);

export class ChannelService {
  private static cachedChannels: Channel[] = [];

  static getChannels(): Channel[] {
    if (this.cachedChannels.length > 0) {
      return this.cachedChannels;
    }

    // Try localStorage
    try {
      const stored = localStorage.getItem(STORAGE_CHANNELS_KEY);
      if (stored) {
        const parsed: Channel[] = JSON.parse(stored);
        const filtered = parsed.filter(c => ALLOWED_ELITE_IDS.has(c.id));
        if (filtered.length === ALLOWED_ELITE_IDS.size) {
          this.cachedChannels = filtered;
          return this.cachedChannels;
        }
      }
    } catch (e) {
      console.warn('Failed to read channels from localStorage', e);
    }

    // Fallback to bundled JSON
    const bundled = (fallbackChannels as Channel[]).filter(c => ALLOWED_ELITE_IDS.has(c.id));
    this.cachedChannels = bundled;
    return this.cachedChannels;
  }

  static async syncChannels(): Promise<Channel[]> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const res = await fetch(WORKER_CHANNELS_URL, {
        signal: controller.signal,
        headers: {
          'Accept': 'application/json'
        }
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data: Channel[] = await res.json();
        const elite = data.filter(c => ALLOWED_ELITE_IDS.has(c.id));
        if (elite.length > 0) {
          this.cachedChannels = elite;
          localStorage.setItem(STORAGE_CHANNELS_KEY, JSON.stringify(elite));
          return elite;
        }
      }
    } catch (err) {
      console.warn('Cloudflare channels sync failed, using cached/fallback channels:', err);
    }
    return this.getChannels();
  }

  static getLastWatchedId(): number | null {
    const val = localStorage.getItem(STORAGE_LAST_WATCHED_KEY);
    return val ? parseInt(val, 10) : null;
  }

  static setLastWatchedId(id: number): void {
    localStorage.setItem(STORAGE_LAST_WATCHED_KEY, id.toString());
  }

  static getFavorites(): number[] {
    try {
      const val = localStorage.getItem(STORAGE_FAVORITES_KEY);
      return val ? JSON.parse(val) : [];
    } catch {
      return [];
    }
  }

  static toggleFavorite(id: number): number[] {
    const favs = this.getFavorites();
    const idx = favs.indexOf(id);
    let updated: number[];
    if (idx >= 0) {
      updated = favs.filter(f => f !== id);
    } else {
      updated = [...favs, id];
    }
    localStorage.setItem(STORAGE_FAVORITES_KEY, JSON.stringify(updated));
    return updated;
  }
}
