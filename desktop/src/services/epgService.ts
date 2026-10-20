import { ChannelSchedule, EpgNowNextResponse, EpgChannelCatalogue, EpgCatalogueWorkerResponse, EpgCatalogueShow, EpgShow } from '../types/epg';

const EPG_NOW_NEXT_URL = 'https://vibetv-backend.riyasaksena502.workers.dev/v1/epg/now-next';
const EPG_CATALOGUE_URL = 'https://vibetv-backend.riyasaksena502.workers.dev/v1/epg/catalogue';

export class EpgService {
  private static scheduleCache: Record<number, ChannelSchedule> = {};
  private static lastSyncTime: number = 0;
  private static CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

  static calculateProgress(show: EpgShow | null): number {
    if (!show || !show.start || !show.end) return 0;
    const now = Date.now();
    if (now < show.start) return 0;
    if (now >= show.end) return 100;
    const duration = show.end - show.start;
    if (duration <= 0) return 0;
    return Math.min(100, Math.max(0, Math.round(((now - show.start) * 100) / duration)));
  }

  static formatTime(epochMs: number): string {
    const d = new Date(epochMs);
    let hours = d.getHours();
    const minutes = d.getMinutes();
    const ampm = hours >= 12 ? 'pm' : 'am';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const minutesStr = minutes < 10 ? '0' + minutes : minutes;
    return `${hours}:${minutesStr} ${ampm}`;
  }

  static async fetchNowNext(): Promise<Record<number, ChannelSchedule>> {
    const now = Date.now();
    if (Object.keys(this.scheduleCache).length > 0 && (now - this.lastSyncTime) < this.CACHE_TTL_MS) {
      return this.scheduleCache;
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const res = await fetch(EPG_NOW_NEXT_URL, {
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data: EpgNowNextResponse = await res.json();
        const map: Record<number, ChannelSchedule> = {};
        for (const [key, sched] of Object.entries(data.channels)) {
          const chId = parseInt(key, 10);
          if (!isNaN(chId)) {
            map[chId] = sched;
          }
        }
        this.scheduleCache = map;
        this.lastSyncTime = now;
        return map;
      }
    } catch (err) {
      console.warn('Failed to fetch live EPG, generating dynamic mock schedule:', err);
    }

    // Fallback: Generate dynamic local schedules if offline
    return this.generateMockSchedules();
  }

  static async fetchCatalogue(channelId: number, channelName = '', category = ''): Promise<EpgChannelCatalogue | null> {
    const now = Date.now();
    try {
      const effectiveKey = channelId === 1 ? '127' : channelId.toString();
      const url = `${EPG_CATALOGUE_URL}?channel_id=${channelId}`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (res.ok) {
        const root: EpgCatalogueWorkerResponse = await res.json();
        const anyRoot = root as any;
        const catObj = root.catalogues?.[effectiveKey] || root.catalogues?.[channelId.toString()] || (anyRoot.shows ? anyRoot : null);

        if (catObj && Array.isArray(catObj.shows) && catObj.shows.length > 0) {
          const shows: EpgCatalogueShow[] = catObj.shows.map((s) => {
            const start = s.start || 0;
            const end = s.end || 0;
            const durMs = end - start;
            const durMinutes = s.duration || Math.max(1, Math.round(durMs / 60000));
            const isLive = now >= start && now < end;
            const progress = isLive && durMs > 0
              ? Math.min(100, Math.max(0, Math.floor(((now - start) * 100) / durMs)))
              : (now >= end ? 100 : 0);

            return {
              title: s.title || 'Broadcast',
              description: s.desc || undefined,
              durationMinutes: durMinutes,
              startEpoch: start,
              endEpoch: end,
              startTimeStr: s.start_time_str || this.formatTime(start),
              endTimeStr: s.end_time_str || this.formatTime(end),
              isLive,
              progress
            };
          });

          return {
            channelId,
            channelName: catObj.name || channelName || `Channel ${channelId}`,
            category: catObj.category || category || 'General',
            shows
          };
        }
      }
    } catch (err) {
      console.warn(`Failed to fetch catalogue for channel ${channelId}:`, err);
    }

    // Fallback: generate dynamic 24h schedule if network or worker is unavailable
    return this.generateMockCatalogue(channelId, channelName, category);
  }

  private static generateMockCatalogue(channelId: number, channelName: string, category: string): EpgChannelCatalogue {
    const now = Date.now();
    const hourMs = 60 * 60 * 1000;
    const startOfDay = Math.floor(now / (24 * hourMs)) * (24 * hourMs);
    const shows: EpgCatalogueShow[] = [];

    const mockTitles: Record<number, string[]> = {
      127: ['Morning Safari: Kruger Live', 'Secrets of the Zoo', 'Deadly 60', 'Snake City', 'Wild Predators', 'Big Cat Odyssey', 'Dr. Oakley Yukon Vet', 'Mariana Trench Abyss'],
      125: ['Cosmos: A Spacetime Odyssey', 'Mars: Red Frontier', 'Drain the Oceans', 'Lost Cities with Albert Lin', 'James Webb Telescope', 'Brain Games: Perception', 'Science of Stupid', 'Origins of Humanity'],
      2282: ['Space Colonization', 'Cosmic Journey', 'Extreme Physics', 'AI Frontiers', 'Supermassive Black Holes', 'Secrets of Mind', 'Quantum Leap', 'The Void'],
      1506: ['AI & Quantitative Markets', 'Wall Street to Silicon Valley', 'Bloomberg Tech Watch', 'Future of Clean Energy', 'High Frequency Trading', 'Global Market Close'],
      478: ['Siberian Tigers', 'Monasteries of the North', 'Echoes of Empires', 'Arctic Highway', 'Silk Route Expedition', 'Secrets of Taiga'],
      480: ['Planet Earth II', 'Life That Glows: Attenborough', 'Seven Worlds One Planet', 'Blue Planet', 'Frozen Planet', 'Dynasties'],
      506: ['Swiss Alpine Express', 'Food Highway: Istanbul', 'Expedition Greece', 'Hidden Kyoto', 'Backpacker Europe', 'Wonders of Norway'],
      1503: ['Lone Star Law', 'Crocodile Hunter', 'River Monsters', 'Pit Bulls & Parolees', 'North Woods Law', 'Wild Amazon'],
      844: ['Expedition Unknown', 'Gold Rush', 'Deadliest Catch', 'MythBusters', 'Bering Sea Gold', 'Wheeler Dealers'],
      158: ['Mummy Ka Magic', 'Flavors of India: Rajasthan', 'Sanjeev Kapoor Kitchen', 'Khana Khazana Special', 'Ranveer Brar Secret Spices', 'Street Food Express'],
      121: ['Forged in Fire: Katana', 'The Proof Is Out There', 'Ancient Aliens', 'Pawn Stars', 'American Pickers', 'History Mysteries'],
      279: ['How The Universe Works', 'Impossible Engineering', 'Through the Wormhole', 'NASA Unexplained', 'Machines of War'],
      505: ['Highway On My Plate', 'My Yellow Table', 'Kunal Kapur Food Secrets', 'Chakh Le India', 'Rocky & Mayur Coastal Trail']
    };

    const titlePool = mockTitles[channelId] || ['Featured Documentary', 'Live Exploration', 'Science Frontier', 'Wildlife Chronicles'];

    for (let i = 0; i < 24; i++) {
      const showStart = startOfDay + (i * hourMs);
      const showEnd = showStart + hourMs;
      const title = titlePool[i % titlePool.length];
      const isLive = now >= showStart && now < showEnd;
      const progress = isLive
        ? Math.min(100, Math.max(0, Math.floor(((now - showStart) * 100) / hourMs)))
        : (now >= showEnd ? 100 : 0);

      shows.push({
        title,
        description: `Authentic daily broadcast episode featuring ${title}.`,
        durationMinutes: 60,
        startEpoch: showStart,
        endEpoch: showEnd,
        startTimeStr: this.formatTime(showStart),
        endTimeStr: this.formatTime(showEnd),
        isLive,
        progress
      });
    }

    return {
      channelId,
      channelName: channelName || `Channel ${channelId}`,
      category: category || 'Documentary',
      shows
    };
  }

  private static generateMockSchedules(): Record<number, ChannelSchedule> {
    const now = Date.now();
    const hourMs = 60 * 60 * 1000;
    const currentHourStart = Math.floor(now / hourMs) * hourMs;
    const nextHourStart = currentHourStart + hourMs;

    const mockTitles: Record<number, [string, string]> = {
      127: ['Morning Safari: Kruger Live', 'Secrets of the Zoo: Emergency Ward'],
      125: ['Brain Games: Illusion & Reality', 'Science of Stupid: Kinetic Catastrophes'],
      2282: ['Stephen Hawking\'s Universe', 'Secrets of the Brain: Synaptic Highway'],
      1506: ['Getting Warmer with Kal Penn', 'Morning Tech Brief: Wall Street to Valley'],
      478: ['Monasteries of the North: Solovki', 'Siberian Tigers: Phantom of the Taiga'],
      480: ['Life That Glows: David Attenborough', 'Planet Earth II: Mountains'],
      506: ['Great Escapes: Swiss Alpine Splendor', 'Food Highway: Turkish Delights of Istanbul'],
      1503: ['Lone Star Law: Gulf Patrol', 'Secrets of the Crocodile Hunter'],
      844: ['Expedition Unknown: Mayan Tomb', 'Bering Sea Gold: Emerald Dredge'],
      158: ['Mummy Ka Magic: Kid-Friendly Tiffins', 'Flavors of India: Rajasthani Thali'],
      121: ['The Proof Is Out There: Mysterious Sonar', 'Forged in Fire: The Katana Battle'],
      279: ['How the Universe Works: Birth of the Earth', 'Impossible Engineering: Maglev Supertrains'],
      505: ['Highway On My Plate: Coastal Seafood Trail', 'My Yellow Table: Kashmiri Wazwan Masterclass']
    };

    const map: Record<number, ChannelSchedule> = {};
    for (const [idStr, titles] of Object.entries(mockTitles)) {
      const id = parseInt(idStr, 10);
      map[id] = {
        channel_id: id,
        name: `Channel ${id}`,
        current: {
          title: titles[0],
          start: currentHourStart,
          end: nextHourStart,
          progress: Math.round(((now - currentHourStart) * 100) / hourMs),
          start_time_str: this.formatTime(currentHourStart)
        },
        next: {
          title: titles[1],
          start: nextHourStart,
          end: nextHourStart + hourMs,
          progress: 0,
          start_time_str: this.formatTime(nextHourStart)
        }
      };
    }
    this.scheduleCache = map;
    return map;
  }
}
