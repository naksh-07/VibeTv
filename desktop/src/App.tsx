import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Channel, LinguisticPillar, AspectRatioMode } from './types/channel';
import { ChannelSchedule } from './types/epg';
import { ChannelService } from './services/channelService';
import { EpgService } from './services/epgService';
import { useEpgTicker } from './hooks/useEpgTicker';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';

// Common Components
import { TitleBar } from './components/common/TitleBar';
import { SearchBar } from './components/common/SearchBar';

// Home View Components
import { PillarSelector } from './components/home/PillarSelector';
import { CategoryChips } from './components/home/CategoryChips';
import { ResumeCard } from './components/home/ResumeCard';
import { ChannelCard } from './components/home/ChannelCard';

// Player View Components
import { VideoPlayer, VideoPlayerRef } from './components/player/VideoPlayer';
import { PlayerHud } from './components/player/PlayerHud';
import { AudioTrackModal } from './components/player/AudioTrackModal';
import { SubtitleModal } from './components/player/SubtitleModal';

// Drawers
import { EpgGuideDrawer } from './components/drawers/EpgGuideDrawer';
import { ChannelDrawer } from './components/drawers/ChannelDrawer';

export default function App() {
  const [channels, setChannels] = useState<Channel[]>([]);
  const [schedules, setSchedules] = useState<Record<number, ChannelSchedule>>({});
  const [favorites, setFavorites] = useState<number[]>([]);
  const [lastWatchedChannel, setLastWatchedChannel] = useState<Channel | null>(null);

  // Home Screen Filters
  const [activePillar, setActivePillar] = useState<LinguisticPillar>('hindi');
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Active View & Playback State
  const [currentView, setCurrentView] = useState<'home' | 'player'>('home');
  const [selectedChannel, setSelectedChannel] = useState<Channel | null>(null);
  const [aspectRatio, setAspectRatio] = useState<AspectRatioMode>('fit');
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(1.0);
  const [behindLiveSeconds, setBehindLiveSeconds] = useState<number>(0);

  // HUD & Drawers
  const [hudVisible, setHudVisible] = useState<boolean>(true);
  const [isGuideOpen, setIsGuideOpen] = useState<boolean>(false);
  const [isChannelsDrawerOpen, setIsChannelsDrawerOpen] = useState<boolean>(false);
  const [isAudioModalOpen, setIsAudioModalOpen] = useState<boolean>(false);
  const [isSubtitleModalOpen, setIsSubtitleModalOpen] = useState<boolean>(false);
  const [activeSubtitleTrack, setActiveSubtitleTrack] = useState<number>(-1);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isPipActive, setIsPipActive] = useState<boolean>(false);

  const playerRef = useRef<VideoPlayerRef | null>(null);
  const hudTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // EPG Real-time advancement
  const { getProgress } = useEpgTicker(schedules);

  // 1. Initial Data Loading & Cloudflare Sync
  useEffect(() => {
    // Load local channels immediately
    const initialChannels = ChannelService.getChannels();
    setChannels(initialChannels);

    // Load favorites
    setFavorites(ChannelService.getFavorites());

    // Load last watched channel
    const lastId = ChannelService.getLastWatchedId();
    if (lastId) {
      const found = initialChannels.find(c => c.id === lastId);
      if (found) setLastWatchedChannel(found);
    }

    // Remote sync
    ChannelService.syncChannels().then(synced => {
      setChannels(synced);
      if (lastId) {
        const found = synced.find(c => c.id === lastId);
        if (found) setLastWatchedChannel(found);
      }
    });

    // Fetch live EPG Now-Next
    EpgService.fetchNowNext().then(data => {
      setSchedules(data);
    });

    // Refresh EPG every 5 minutes
    const epgTimer = setInterval(() => {
      EpgService.fetchNowNext().then(data => setSchedules(data));
    }, 5 * 60 * 1000);

    return () => clearInterval(epgTimer);
  }, []);

  // 2. Behind Live Tracker in Player mode
  useEffect(() => {
    if (currentView !== 'player') return;
    const interval = setInterval(() => {
      if (playerRef.current) {
        setBehindLiveSeconds(playerRef.current.getBehindLiveOffset());
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [currentView]);

  // 3. Auto-Hide HUD logic
  const resetHudTimer = useCallback(() => {
    setHudVisible(true);
    if (hudTimeoutRef.current) clearTimeout(hudTimeoutRef.current);
    hudTimeoutRef.current = setTimeout(() => {
      if (!isGuideOpen && !isChannelsDrawerOpen && !isAudioModalOpen && !isSubtitleModalOpen) {
        setHudVisible(false);
      }
    }, 3500);
  }, [isGuideOpen, isChannelsDrawerOpen, isAudioModalOpen, isSubtitleModalOpen]);

  useEffect(() => {
    if (currentView === 'player') {
      window.addEventListener('mousemove', resetHudTimer);
      resetHudTimer();
      return () => {
        window.removeEventListener('mousemove', resetHudTimer);
        if (hudTimeoutRef.current) clearTimeout(hudTimeoutRef.current);
      };
    }
  }, [currentView, resetHudTimer]);

  // 4. Categories extraction
  const categories = useMemo(() => {
    const set = new Set<string>();
    channels.forEach(c => {
      if (c.category) set.add(c.category);
    });
    return ['All', ...Array.from(set)];
  }, [channels]);

  // 5. Pillar Counts
  const pillarCounts = useMemo(() => {
    const hindiCount = channels.filter(c =>
      c.language === 'hin' || c.target_lang === 'Hindi' || [127, 480, 506, 1503, 844, 158, 279, 505].includes(c.id)
    ).length;
    const englishCount = channels.filter(c => c.language === 'eng' || c.target_lang === 'English').length;
    const subCount = channels.filter(c => c.isSubtitled).length;

    return {
      all: channels.length,
      hindi: hindiCount,
      english: englishCount,
      subtitled: subCount
    };
  }, [channels]);

  // 6. Filtered Channels
  const filteredChannels = useMemo(() => {
    return channels.filter(channel => {
      // Pillar filter
      if (activePillar === 'hindi') {
        const isHindi = channel.language === 'hin' ||
          channel.target_lang === 'Hindi' ||
          [127, 480, 506, 1503, 844, 158, 279, 505].includes(channel.id);
        if (!isHindi) return false;
      } else if (activePillar === 'english') {
        const isEng = channel.language === 'eng' || channel.target_lang === 'English';
        if (!isEng) return false;
      } else if (activePillar === 'subtitled') {
        if (!channel.isSubtitled) return false;
      }

      // Category filter
      if (activeCategory !== 'All' && channel.category !== activeCategory) {
        return false;
      }

      // Search filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = channel.name.toLowerCase().includes(q);
        const matchesCat = channel.category.toLowerCase().includes(q);
        const matchesShow = schedules[channel.id]?.current?.title.toLowerCase().includes(q);
        if (!matchesName && !matchesCat && !matchesShow) return false;
      }

      return true;
    }).sort((a, b) => {
      const aFav = favorites.includes(a.id) ? 1 : 0;
      const bFav = favorites.includes(b.id) ? 1 : 0;
      return bFav - aFav;
    });
  }, [channels, activePillar, activeCategory, searchQuery, schedules, favorites]);

  // 7. Channel Selection & Playback Triggers
  const handleSelectChannel = (channel: Channel) => {
    setSelectedChannel(channel);
    setLastWatchedChannel(channel);
    ChannelService.setLastWatchedId(channel.id);
    setCurrentView('player');
    setIsPlaying(true);
  };

  const handleToggleFavorite = (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    const updated = ChannelService.toggleFavorite(id);
    setFavorites(updated);
  };

  const handlePrevChannel = () => {
    if (!selectedChannel || channels.length === 0) return;
    const currentIndex = channels.findIndex(c => c.id === selectedChannel.id);
    const prevIndex = (currentIndex - 1 + channels.length) % channels.length;
    handleSelectChannel(channels[prevIndex]);
  };

  const handleNextChannel = () => {
    if (!selectedChannel || channels.length === 0) return;
    const currentIndex = channels.findIndex(c => c.id === selectedChannel.id);
    const nextIndex = (currentIndex + 1) % channels.length;
    handleSelectChannel(channels[nextIndex]);
  };

  const handleCycleAspectRatio = () => {
    const modes: AspectRatioMode[] = ['fit', 'zoom', 'stretch'];
    const next = modes[(modes.indexOf(aspectRatio) + 1) % modes.length];
    setAspectRatio(next);
  };

  const handleTogglePip = async () => {
    const nextPip = !isPipActive;
    setIsPipActive(nextPip);
    if (window.electronAPI) {
      await window.electronAPI.setPip(nextPip);
    }
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => setIsFullscreen(true));
    } else {
      document.exitFullscreen().then(() => setIsFullscreen(false));
    }
  };

  // 8. Keyboard Shortcuts
  useKeyboardShortcuts({
    onPlayPause: () => playerRef.current?.togglePlay(),
    onToggleFullscreen: handleToggleFullscreen,
    onToggleMute: () => {
      playerRef.current?.toggleMute();
      setIsMuted(prev => !prev);
    },
    onVolumeUp: () => {
      const newVol = Math.min(1, volume + 0.05);
      setVolume(newVol);
      playerRef.current?.setVolume(newVol);
    },
    onVolumeDown: () => {
      const newVol = Math.max(0, volume - 0.05);
      setVolume(newVol);
      playerRef.current?.setVolume(newVol);
    },
    onSeekBackward: () => playerRef.current?.seekBy(-10),
    onSeekForward: () => playerRef.current?.seekBy(10),
    onPrevChannel: handlePrevChannel,
    onNextChannel: handleNextChannel,
    onTogglePip: handleTogglePip,
    onToggleGuide: () => setIsGuideOpen(prev => !prev),
    onToggleChannels: () => setIsChannelsDrawerOpen(prev => !prev),
    onToggleSubtitles: () => setIsSubtitleModalOpen(prev => !prev),
    onEscape: () => {
      if (isGuideOpen) setIsGuideOpen(false);
      else if (isChannelsDrawerOpen) setIsChannelsDrawerOpen(false);
      else if (isAudioModalOpen) setIsAudioModalOpen(false);
      else if (isSubtitleModalOpen) setIsSubtitleModalOpen(false);
      else if (currentView === 'player') setCurrentView('home');
    }
  }, currentView === 'player');

  return (
    <div className={`w-screen h-screen flex flex-col select-none overflow-hidden transition-colors ${
      currentView === 'home' ? 'bg-vibe-canvas text-vibe-textPrimary' : 'bg-black text-white'
    }`}>
      {/* Frameless Glass Title Bar */}
      <TitleBar
        showBack={currentView === 'player'}
        onBackToHome={() => setCurrentView('home')}
      />

      {/* Main View Container */}
      <main className="flex-1 pt-9 overflow-hidden relative">
        {currentView === 'home' ? (
          <div className="w-full h-full overflow-y-auto p-6 md:p-8 space-y-6 max-w-7xl mx-auto scrollbar-thin">
            {/* Search & Header Section */}
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-black tracking-tight text-vibe-textPrimary flex items-center gap-2">
                  <span>Live Channels</span>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-indigo-50 text-vibe-indigo font-bold border border-indigo-100">
                    13 Elite
                  </span>
                </h1>
                <p className="text-xs text-vibe-textSecondary mt-1">
                  Cloudflare Edge Broadcast • Sub-400ms Zapping • 24h EPG
                </p>
              </div>

              <div className="w-full md:w-96">
                <SearchBar
                  value={searchQuery}
                  onChange={setSearchQuery}
                  totalChannels={channels.length}
                />
              </div>
            </div>

            {/* Linguistic Pillar Selector */}
            <div className="flex items-center justify-between flex-wrap gap-3">
              <PillarSelector
                activePillar={activePillar}
                onSelectPillar={setActivePillar}
                counts={pillarCounts}
              />
            </div>

            {/* Dynamic Category Chips */}
            <CategoryChips
              categories={categories}
              activeCategory={activeCategory}
              onSelectCategory={setActiveCategory}
            />

            {/* Resume Last Watched Card */}
            {lastWatchedChannel && !searchQuery && (
              <ResumeCard
                channel={lastWatchedChannel}
                schedule={schedules[lastWatchedChannel.id]}
                onPlay={handleSelectChannel}
              />
            )}

            {/* Channel Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 pb-12">
              {filteredChannels.length === 0 ? (
                <div className="col-span-full py-16 text-center text-vibe-textSecondary text-sm bg-white rounded-2xl border border-vibe-hairline shadow-xs">
                  No channels match your current filter. Try resetting search or category!
                </div>
              ) : (
                filteredChannels.map((channel) => (
                  <ChannelCard
                    key={channel.id}
                    channel={channel}
                    schedule={schedules[channel.id]}
                    progress={getProgress(channel.id)}
                    isFavorite={favorites.includes(channel.id)}
                    onToggleFavorite={handleToggleFavorite}
                    onSelectChannel={handleSelectChannel}
                  />
                ))
              )}
            </div>
          </div>
        ) : (
          /* Player View */
          <div className="relative w-full h-full bg-black flex items-center justify-center overflow-hidden">
            {selectedChannel && (
              <>
                <VideoPlayer
                  ref={playerRef}
                  channel={selectedChannel}
                  aspectRatio={aspectRatio}
                  onPlaybackStateChange={setIsPlaying}
                />

                <PlayerHud
                  channel={selectedChannel}
                  schedule={schedules[selectedChannel.id]}
                  progress={getProgress(selectedChannel.id)}
                  isPlaying={isPlaying}
                  isMuted={isMuted}
                  volume={volume}
                  behindLiveSeconds={behindLiveSeconds}
                  aspectRatio={aspectRatio}
                  isFullscreen={isFullscreen}
                  visible={hudVisible}
                  onBack={() => setCurrentView('home')}
                  onTogglePlay={() => playerRef.current?.togglePlay()}
                  onPrevChannel={handlePrevChannel}
                  onNextChannel={handleNextChannel}
                  onToggleMute={() => {
                    playerRef.current?.toggleMute();
                    setIsMuted(prev => !prev);
                  }}
                  onVolumeChange={(val) => {
                    setVolume(val);
                    playerRef.current?.setVolume(val);
                  }}
                  onGoLive={() => playerRef.current?.goLive()}
                  onCycleAspectRatio={handleCycleAspectRatio}
                  onOpenAudioModal={() => setIsAudioModalOpen(true)}
                  onOpenSubtitleModal={() => setIsSubtitleModalOpen(true)}
                  isSubtitleActive={activeSubtitleTrack !== -1}
                  onTogglePip={handleTogglePip}
                  onOpenGuide={() => setIsGuideOpen(true)}
                  onOpenChannelsDrawer={() => setIsChannelsDrawerOpen(true)}
                  onToggleFullscreen={handleToggleFullscreen}
                />

                {/* Modals & Drawers */}
                <AudioTrackModal
                  isOpen={isAudioModalOpen}
                  onClose={() => setIsAudioModalOpen(false)}
                  tracks={playerRef.current?.getAudioTracks() || []}
                  activeTrackId={0}
                  onSelectTrack={(idx) => playerRef.current?.setAudioTrack(idx)}
                />

                <SubtitleModal
                  isOpen={isSubtitleModalOpen}
                  onClose={() => setIsSubtitleModalOpen(false)}
                  tracks={playerRef.current?.getSubtitleTracks() || []}
                  activeTrackId={activeSubtitleTrack}
                  onSelectTrack={(idx) => {
                    setActiveSubtitleTrack(idx);
                    playerRef.current?.setSubtitleTrack(idx);
                  }}
                />

                <EpgGuideDrawer
                  isOpen={isGuideOpen}
                  onClose={() => setIsGuideOpen(false)}
                  channels={channels}
                  selectedChannelId={selectedChannel.id}
                  onSelectChannel={handleSelectChannel}
                />

                <ChannelDrawer
                  isOpen={isChannelsDrawerOpen}
                  onClose={() => setIsChannelsDrawerOpen(false)}
                  channels={channels}
                  schedules={schedules}
                  activeChannelId={selectedChannel.id}
                  onSelectChannel={handleSelectChannel}
                />
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
