import React from 'react';
import {
  ArrowLeft,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  PictureInPicture,
  Tv,
  List,
  Volume1,
  Ratio,
  Subtitles
} from 'lucide-react';
import { Channel, AspectRatioMode } from '../../types/channel';
import { ChannelSchedule } from '../../types/epg';
import { TimeshiftBar } from './TimeshiftBar';
import { Badge } from '../common/Badge';

interface PlayerHudProps {
  channel: Channel;
  schedule?: ChannelSchedule;
  progress: number;
  isPlaying: boolean;
  isMuted: boolean;
  volume: number;
  behindLiveSeconds: number;
  aspectRatio: AspectRatioMode;
  isFullscreen: boolean;
  visible: boolean;
  isSubtitleActive?: boolean;
  onBack: () => void;
  onTogglePlay: () => void;
  onPrevChannel: () => void;
  onNextChannel: () => void;
  onToggleMute: () => void;
  onVolumeChange: (vol: number) => void;
  onGoLive: () => void;
  onCycleAspectRatio: () => void;
  onOpenAudioModal: () => void;
  onOpenSubtitleModal: () => void;
  onTogglePip: () => void;
  onOpenGuide: () => void;
  onOpenChannelsDrawer: () => void;
  onToggleFullscreen: () => void;
}

export const PlayerHud: React.FC<PlayerHudProps> = ({
  channel,
  schedule,
  progress,
  isPlaying,
  isMuted,
  volume,
  behindLiveSeconds,
  aspectRatio,
  isFullscreen,
  visible,
  isSubtitleActive = false,
  onBack,
  onTogglePlay,
  onPrevChannel,
  onNextChannel,
  onToggleMute,
  onVolumeChange,
  onGoLive,
  onCycleAspectRatio,
  onOpenAudioModal,
  onOpenSubtitleModal,
  onTogglePip,
  onOpenGuide,
  onOpenChannelsDrawer,
  onToggleFullscreen
}) => {
  const currentShow = schedule?.current;
  const nextShow = schedule?.next;

  const getAspectLabel = () => {
    switch (aspectRatio) {
      case 'fit':
        return '16:9 Fit';
      case 'zoom':
        return 'Zoom Crop';
      case 'stretch':
        return 'Stretch';
    }
  };

  return (
    <div
      className={`absolute inset-0 flex flex-col justify-between pointer-events-none transition-opacity duration-300 z-30 ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Top Floating Glass Controls HUD (matching activity_mobile_player.xml) */}
      <div className="bg-gradient-to-b from-[#0B0D13]/90 via-[#0B0D13]/60 to-transparent p-5 pt-10 flex items-start justify-between gap-4 pointer-events-auto">
        <div className="flex items-center gap-3.5 min-w-0">
          {/* Back Button */}
          <button
            onClick={onBack}
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white backdrop-blur-md transition-all flex items-center justify-center cursor-pointer shrink-0 shadow-md"
            title="Back to Catalog (Esc)"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          {/* Channel Logo */}
          <div className="w-11 h-11 rounded-xl bg-white/10 p-1.5 flex items-center justify-center border border-white/15 backdrop-blur-md shrink-0">
            {channel.logo ? (
              <img src={channel.logo} alt={channel.name} className="max-w-full max-h-full object-contain" />
            ) : (
              <span className="text-base font-bold text-gray-300">{channel.name.charAt(0)}</span>
            )}
          </div>

          {/* Clickable Channel Info Container (opens TV Guide) */}
          <div
            onClick={onOpenGuide}
            className="min-w-0 cursor-pointer group rounded-lg p-1 transition-colors hover:bg-white/5"
            title="Click to view 24h TV Guide"
          >
            <div className="flex items-center gap-2 mb-0.5 flex-wrap">
              <h2 className="text-base font-bold text-white truncate drop-shadow-md group-hover:text-vibe-indigo transition-colors">
                {channel.name}
              </h2>
              <Badge type="live" />
              <Badge type="quality" text={channel.quality || '1080p'} />
              {channel.isSubtitled && <Badge type="sub" />}
            </div>

            <div className="text-xs text-white/80 font-medium truncate">
              {currentShow ? currentShow.title : `${channel.category} • LIVE`}
            </div>

            {/* Horizontal Mini Progress Bar (Electric Crimson #E11D48) */}
            <div className="w-44 h-1 bg-white/20 rounded-full mt-1.5 overflow-hidden">
              <div
                className="h-full bg-vibe-live transition-all duration-300"
                style={{ width: `${Math.max(2, Math.min(100, progress))}%` }}
              />
            </div>

            {/* Up Next Preview */}
            {nextShow && (
              <div className="text-[10px] text-white/60 truncate mt-1">
                UP NEXT: <span className="text-white/80 font-medium">{nextShow.title}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right Quick Controls matching activity_mobile_player.xml */}
        <div className="flex items-center gap-2">
          {/* Subtitles CC Button */}
          <button
            onClick={onOpenSubtitleModal}
            className={`px-3 py-2 rounded-xl text-xs font-semibold backdrop-blur-md flex items-center gap-1.5 transition-all cursor-pointer border ${
              isSubtitleActive
                ? 'bg-indigo-600/40 text-indigo-300 border-indigo-400 shadow-xs'
                : 'bg-white/10 hover:bg-white/20 text-white border-white/10'
            }`}
            title="Subtitles & Closed Captions (S)"
          >
            <Subtitles className="w-4 h-4 text-indigo-400" />
            <span className="hidden sm:inline">CC Subtitles</span>
          </button>

          {/* TV Guide Button */}
          <button
            onClick={onOpenGuide}
            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold backdrop-blur-md flex items-center gap-1.5 transition-all cursor-pointer border border-white/10"
            title="Open 24h TV Guide (G)"
          >
            <Tv className="w-4 h-4 text-indigo-400" />
            <span className="hidden sm:inline">TV Guide</span>
          </button>

          {/* Channel Drawer Button */}
          <button
            onClick={onOpenChannelsDrawer}
            className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold backdrop-blur-md flex items-center gap-1.5 transition-all cursor-pointer border border-white/10"
            title="Channel List (C)"
          >
            <List className="w-4 h-4 text-emerald-400" />
            <span className="hidden sm:inline">Channels</span>
          </button>
        </div>
      </div>

      {/* Bottom Controls HUD */}
      <div className="bg-gradient-to-t from-[#0B0D13]/95 via-[#0B0D13]/70 to-transparent p-5 pb-6 flex flex-col gap-3 pointer-events-auto">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          {/* Left: Playback & Volume */}
          <div className="flex items-center gap-3">
            <button
              onClick={onPrevChannel}
              className="p-2 rounded-xl text-gray-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Previous Channel ([)"
            >
              <SkipBack className="w-5 h-5" />
            </button>

            <button
              onClick={onTogglePlay}
              className="p-3 rounded-2xl bg-vibe-indigo hover:bg-indigo-600 text-white shadow-xl shadow-indigo-500/30 transition-all cursor-pointer"
              title="Play / Pause (Space)"
            >
              {isPlaying ? <Pause className="w-5 h-5 fill-white" /> : <Play className="w-5 h-5 fill-white" />}
            </button>

            <button
              onClick={onNextChannel}
              className="p-2 rounded-xl text-gray-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Next Channel (])"
            >
              <SkipForward className="w-5 h-5" />
            </button>

            {/* Volume Control */}
            <div className="flex items-center gap-2 bg-white/10 px-3 py-1.5 rounded-xl border border-white/10 backdrop-blur-md">
              <button
                onClick={onToggleMute}
                className="text-gray-300 hover:text-white transition-colors cursor-pointer"
                title="Mute / Unmute (M)"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-vibe-live" />
                ) : volume > 0.5 ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <Volume1 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={isMuted ? 0 : volume}
                onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                className="w-16 sm:w-24 h-1 bg-white/20 rounded-lg appearance-none cursor-pointer accent-vibe-indigo"
              />
            </div>

            {/* Timeshift Status */}
            <TimeshiftBar behindLiveSeconds={behindLiveSeconds} onGoLive={onGoLive} />
          </div>

          {/* Right: Video Options */}
          <div className="flex items-center gap-2">
            {/* Aspect Ratio Toggle */}
            <button
              onClick={onCycleAspectRatio}
              className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-gray-200 text-xs font-medium flex items-center gap-1.5 backdrop-blur-md transition-colors cursor-pointer border border-white/10"
              title="Toggle Aspect Ratio"
            >
              <Ratio className="w-4 h-4 text-amber-400" />
              <span>{getAspectLabel()}</span>
            </button>

            {/* Audio Tracks */}
            <button
              onClick={onOpenAudioModal}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-gray-200 backdrop-blur-md transition-colors cursor-pointer border border-white/10"
              title="Audio Tracks (Hindi / English)"
            >
              <Volume2 className="w-4 h-4" />
            </button>

            {/* Subtitles / Closed Captions */}
            <button
              onClick={onOpenSubtitleModal}
              className={`p-2 rounded-xl backdrop-blur-md transition-all cursor-pointer border ${
                isSubtitleActive
                  ? 'bg-indigo-600/40 text-indigo-300 border-indigo-400 shadow-xs'
                  : 'bg-white/10 hover:bg-white/20 text-gray-200 border-white/10'
              }`}
              title="Subtitles & Closed Captions (S)"
            >
              <Subtitles className="w-4 h-4" />
            </button>

            {/* Picture-in-Picture */}
            <button
              onClick={onTogglePip}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-gray-200 backdrop-blur-md transition-colors cursor-pointer border border-white/10"
              title="Picture-in-Picture Mini-Player (P)"
            >
              <PictureInPicture className="w-4 h-4" />
            </button>

            {/* Fullscreen Toggle */}
            <button
              onClick={onToggleFullscreen}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white backdrop-blur-md transition-colors cursor-pointer border border-white/10"
              title="Toggle Fullscreen (F)"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
