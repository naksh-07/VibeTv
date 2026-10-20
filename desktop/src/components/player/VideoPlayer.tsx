import React, { useEffect, useRef, useState, useImperativeHandle, forwardRef } from 'react';
import Hls from 'hls.js';
import { Channel, AspectRatioMode } from '../../types/channel';
import { SubtitleTrack } from './SubtitleModal';

export interface VideoPlayerRef {
  togglePlay: () => void;
  seekBy: (seconds: number) => void;
  goLive: () => void;
  setVolume: (vol: number) => void;
  getVolume: () => number;
  toggleMute: () => void;
  isMuted: () => boolean;
  isPlaying: () => boolean;
  getAudioTracks: () => { id: number; name: string; lang: string }[];
  setAudioTrack: (index: number) => void;
  getSubtitleTracks: () => SubtitleTrack[];
  setSubtitleTrack: (index: number) => void;
  getActiveSubtitleTrack: () => number;
  getBehindLiveOffset: () => number;
}

interface VideoPlayerProps {
  channel: Channel;
  aspectRatio: AspectRatioMode;
  onPlaybackStateChange?: (isPlaying: boolean) => void;
  onBufferingChange?: (isBuffering: boolean) => void;
  onError?: (msg: string) => void;
}

export const VideoPlayer = forwardRef<VideoPlayerRef, VideoPlayerProps>(({
  channel,
  aspectRatio,
  onPlaybackStateChange,
  onBufferingChange,
  onError
}, ref) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [activeUrlIndex, setActiveUrlIndex] = useState(0);
  const [isBuffering, setIsBuffering] = useState(true);
  const [activeSubTrack, setActiveSubTrack] = useState(-1); // -1 = OFF
  const [subtitleTracksList, setSubtitleTracksList] = useState<SubtitleTrack[]>([]);
  const [statusMessage, setStatusMessage] = useState<string>('Connecting...');

  // Compile list of available streams (Primary + Backups)
  const allUrls = [channel.streamUrl, ...(channel.backupUrls || [])];

  // Reset stream index when channel changes
  useEffect(() => {
    setActiveUrlIndex(0);
    setIsBuffering(true);
    setStatusMessage(`Tuning to ${channel.name}...`);
  }, [channel.id]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const currentStreamUrl = allUrls[activeUrlIndex] || channel.streamUrl;
    setIsBuffering(true);

    if (Hls.isSupported()) {
      if (hlsRef.current) {
        hlsRef.current.destroy();
      }

      // Ultra-Fast Live Playback Configuration (Sub-400ms startup parity with Android)
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        startFragPrefetch: true,       // Prefetch first media fragment alongside manifest
        liveSyncDurationCount: 2,      // Fast live start with 1-segment buffer safety margin
        liveMaxLatencyDurationCount: 5,// Keep latency tight
        maxBufferLength: 6,            // Lean buffer for fast zapping
        maxMaxBufferLength: 12,
        maxBufferSize: 30 * 1000 * 1000,
        maxBufferHole: 0.5,
        startPosition: -1,             // Direct to live head
        progressive: true,             // Feed decoders progressively as bytes stream in
        manifestLoadingTimeOut: 6000,
        manifestLoadingMaxRetry: 4,
        fragLoadingTimeOut: 6000,
        fragLoadingMaxRetry: 4,
        fragLoadingRetryDelay: 500,
        enableCEA708Captions: true
      });

      hls.subtitleDisplay = true;

      hls.loadSource(currentStreamUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setIsBuffering(false);
        setStatusMessage('');
        video.play().catch(e => {
          console.warn('Autoplay unmuted blocked, falling back to muted play:', e);
          video.muted = true;
          video.play().catch(console.error);
        });

        // Parse available subtitle tracks
        if (hls.subtitleTracks && hls.subtitleTracks.length > 0) {
          const subs: SubtitleTrack[] = hls.subtitleTracks.map((t, idx) => ({
            id: idx,
            name: t.name || `CC ${idx + 1}`,
            lang: t.lang || ''
          }));
          setSubtitleTracksList(subs);
        } else {
          setSubtitleTracksList([]);
        }
      });

      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_event, data) => {
        if (data.subtitleTracks && data.subtitleTracks.length > 0) {
          const subs: SubtitleTrack[] = data.subtitleTracks.map((t, idx) => ({
            id: idx,
            name: t.name || `CC ${idx + 1}`,
            lang: t.lang || ''
          }));
          setSubtitleTracksList(subs);
        }
      });

      hls.on(Hls.Events.FRAG_BUFFERED, () => {
        setIsBuffering(false);
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              console.warn('Network error encountered, switching or recovering stream...');
              if (activeUrlIndex < allUrls.length - 1) {
                const nextIdx = activeUrlIndex + 1;
                setStatusMessage(`Switching to backup mirror ${nextIdx}...`);
                setActiveUrlIndex(nextIdx);
              } else {
                setStatusMessage('Re-connecting to broadcast stream...');
                hls.startLoad();
              }
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              console.warn('Media error encountered, recovering media decoders...');
              hls.recoverMediaError();
              break;
            default:
              console.error('Unrecoverable HLS error:', data);
              hls.destroy();
              onError?.('Playback error occurred on stream.');
              break;
          }
        }
      });

      hlsRef.current = hls;

      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = currentStreamUrl;
      video.play().catch(console.warn);
    }
  }, [channel.id, activeUrlIndex]);

  // Video Event Listeners
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handlePlay = () => onPlaybackStateChange?.(true);
    const handlePause = () => onPlaybackStateChange?.(false);
    const handleWaiting = () => {
      setIsBuffering(true);
      onBufferingChange?.(true);
    };
    const handlePlaying = () => {
      setIsBuffering(false);
      onBufferingChange?.(false);
    };
    const handleCanPlay = () => {
      setIsBuffering(false);
    };

    video.addEventListener('play', handlePlay);
    video.addEventListener('pause', handlePause);
    video.addEventListener('waiting', handleWaiting);
    video.addEventListener('playing', handlePlaying);
    video.addEventListener('canplay', handleCanPlay);

    return () => {
      video.removeEventListener('play', handlePlay);
      video.removeEventListener('pause', handlePause);
      video.removeEventListener('waiting', handleWaiting);
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('canplay', handleCanPlay);
    };
  }, [onPlaybackStateChange, onBufferingChange]);

  // Imperative Methods
  useImperativeHandle(ref, () => ({
    togglePlay: () => {
      const v = videoRef.current;
      if (!v) return;
      if (v.paused) v.play();
      else v.pause();
    },
    seekBy: (seconds: number) => {
      const v = videoRef.current;
      if (!v) return;
      v.currentTime = Math.max(0, v.currentTime + seconds);
    },
    goLive: () => {
      const v = videoRef.current;
      const hls = hlsRef.current;
      if (!v || !hls) return;
      if (hls.liveSyncPosition) {
        v.currentTime = hls.liveSyncPosition;
      } else if (v.seekable.length > 0) {
        v.currentTime = v.seekable.end(v.seekable.length - 1);
      }
      v.play();
    },
    setVolume: (vol: number) => {
      if (videoRef.current) {
        videoRef.current.volume = Math.max(0, Math.min(1, vol));
        if (vol > 0 && videoRef.current.muted) {
          videoRef.current.muted = false;
        }
      }
    },
    getVolume: () => videoRef.current?.volume ?? 1,
    toggleMute: () => {
      if (videoRef.current) {
        videoRef.current.muted = !videoRef.current.muted;
      }
    },
    isMuted: () => videoRef.current?.muted ?? false,
    isPlaying: () => !videoRef.current?.paused,
    getAudioTracks: () => {
      const hls = hlsRef.current;
      if (!hls || !hls.audioTracks) return [];
      return hls.audioTracks.map((t, idx) => ({
        id: idx,
        name: t.name || `Track ${idx + 1}`,
        lang: t.lang || ''
      }));
    },
    setAudioTrack: (index: number) => {
      const hls = hlsRef.current;
      if (hls && hls.audioTracks && hls.audioTracks[index]) {
        hls.audioTrack = index;
      }
    },
    getSubtitleTracks: () => {
      const hls = hlsRef.current;
      if (hls && hls.subtitleTracks && hls.subtitleTracks.length > 0) {
        return hls.subtitleTracks.map((t, idx) => ({
          id: idx,
          name: t.name || `CC Track ${idx + 1}`,
          lang: t.lang || ''
        }));
      }
      return subtitleTracksList;
    },
    setSubtitleTrack: (index: number) => {
      const hls = hlsRef.current;
      setActiveSubTrack(index);
      if (hls) {
        hls.subtitleTrack = index; // -1 disables subtitles in Hls.js
      }
      if (videoRef.current && videoRef.current.textTracks) {
        for (let i = 0; i < videoRef.current.textTracks.length; i++) {
          videoRef.current.textTracks[i].mode = (i === index) ? 'showing' : 'disabled';
        }
      }
    },
    getActiveSubtitleTrack: () => activeSubTrack,
    getBehindLiveOffset: () => {
      const v = videoRef.current;
      const hls = hlsRef.current;
      if (!v || !hls) return 0;
      const livePos = hls.liveSyncPosition || (v.seekable.length > 0 ? v.seekable.end(v.seekable.length - 1) : v.currentTime);
      return Math.max(0, Math.round(livePos - v.currentTime));
    }
  }));

  // Map AspectRatioMode to CSS class
  const getAspectClass = () => {
    switch (aspectRatio) {
      case 'fit':
        return 'object-contain';
      case 'zoom':
        return 'object-cover';
      case 'stretch':
        return 'object-fill w-full h-full';
      default:
        return 'object-contain';
    }
  };

  return (
    <div className="relative w-full h-full bg-black flex items-center justify-center overflow-hidden">
      {/* Video Element */}
      <video
        ref={videoRef}
        playsInline
        autoPlay
        className={`w-full h-full max-h-screen transition-all duration-200 ${getAspectClass()}`}
      />

      {/* Centered Buffering / Tuning Indicator matching Android bufferingProgress */}
      {isBuffering && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 backdrop-blur-xs z-20 pointer-events-none transition-opacity duration-200">
          <div className="relative flex items-center justify-center mb-4">
            {/* Spinning Outer Ring */}
            <div className="w-16 h-16 rounded-full border-3 border-white/10 border-t-vibe-indigo animate-spin" />
            
            {/* Centered Channel Logo */}
            <div className="absolute w-10 h-10 rounded-lg bg-black/60 p-1.5 flex items-center justify-center">
              {channel.logo ? (
                <img src={channel.logo} alt="" className="max-w-full max-h-full object-contain" />
              ) : (
                <span className="text-sm font-bold text-white">{channel.name.charAt(0)}</span>
              )}
            </div>
          </div>

          <div className="text-center">
            <h3 className="text-sm font-bold text-white tracking-wide">
              {statusMessage || `Tuning to ${channel.name}...`}
            </h3>
            <p className="text-[11px] text-white/60 mt-1">
              Cloudflare Edge • Instant Stream Startup
            </p>
          </div>
        </div>
      )}
    </div>
  );
});

VideoPlayer.displayName = 'VideoPlayer';
