import React, { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import Hls from "hls.js";
import type {
  ActiveDvrStatus,
  AppSettings,
  Channel,
  ChannelSchedule,
  DvrRecording,
} from "../types";
import {
  api,
  buildFailoverUrls,
  formatDurationShort,
  formatIstTime,
  isGenericShowTitle,
  minsLeft,
  normalizeAudioTrackLabel,
  showProgress,
} from "../services/api";
import { ChannelLogo } from "./ChannelLogo";
import { Icon } from "./Icon";

interface PlayerViewProps {
  channel: Channel;
  recording: DvrRecording | null;
  channels: Channel[];
  schedule?: ChannelSchedule;
  settings: AppSettings;
  proxyPort: number;
  dvrStatus: ActiveDvrStatus;
  isPip: boolean;
  modalOpen?: boolean;
  onTogglePip: () => void;
  onBack: () => void;
  onZap: (delta: number) => void;
  onSelectChannel: (channel: Channel) => void;
  onToggleFavorite: (channelId: number) => void;
  onToggleRecord: (showTitle?: string) => void;
  onOpenGuide: () => void;
  onOpenChannels: () => void;
  onVolumeChange: (v: number) => void;
  onBanner: (msg: string, actionLabel?: string, onAction?: () => void) => void;
  onRecordingEnded: (rec: DvrRecording) => void;
  onWatchActiveChange: (watching: boolean) => void;
}

const ASPECT_MODES = ["object-contain", "object-cover", "object-fill"] as const;
const ASPECT_LABELS = ["Fit (16:9)", "Zoom (Crop)", "Stretch (Fill)"];

export const PlayerView: React.FC<PlayerViewProps> = ({
  channel,
  recording,
  schedule,
  settings,
  proxyPort,
  dvrStatus,
  isPip,
  modalOpen = false,
  onTogglePip,
  onBack,
  onZap,
  onToggleFavorite,
  onToggleRecord,
  onOpenGuide,
  onOpenChannels,
  onVolumeChange,
  onBanner,
  onRecordingEnded,
  onWatchActiveChange,
}) => {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const hlsRef = React.useRef<Hls | null>(null);
  const hideTimerRef = React.useRef<number | null>(null);
  const pauseEpochRef = React.useRef<number>(0);

  const [hudVisible, setHudVisible] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isBuffering, setIsBuffering] = useState(true);
  const [pausedByUser, setPausedByUser] = useState(false);
  const [pausedSec, setPausedSec] = useState(0);
  const [isTimeshifting, setIsTimeshifting] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [aspectIdx, setAspectIdx] = useState(0);
  const [sleepMin, setSleepMin] = useState(0);
  const [stageLabel, setStageLabel] = useState("Connecting...");
  const [failed, setFailed] = useState(false);
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [showSubMenu, setShowSubMenu] = useState(false);
  const [audioTracks, setAudioTracks] = useState<{ id: number; name: string; selected: boolean }[]>([]);
  const [subTracks, setSubTracks] = useState<{ id: number; name: string; selected: boolean }[]>([]);
  const [stageIndex, setStageIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const supportsHevc = React.useMemo(() => {
    try {
      return (
        typeof MediaSource !== "undefined" &&
        MediaSource.isTypeSupported('video/mp4; codecs="hev1.1.6.L123.B0"')
      );
    } catch {
      return false;
    }
  }, []);

  const stages = React.useMemo(
    () => buildFailoverUrls(channel, settings.proxyShieldMode, proxyPort, settings.workerBaseUrl),
    [channel, settings.proxyShieldMode, proxyPort, settings.workerBaseUrl]
  );

  // Known HEVC-only feeds jump straight to H.264 fMP4 remux if WebView2 lacks HEVC extensions
  const initialStageIndex = React.useMemo(() => {
    if (!supportsHevc && (channel.id === 506 || channel.id === 3532)) {
      const idx = stages.findIndex((s) => s.isRemux);
      if (idx >= 0) return idx;
    }
    return 0;
  }, [supportsHevc, channel.id, stages]);

  // Track active watching state for Mindful session budget timer
  useEffect(() => {
    onWatchActiveChange(!pausedByUser);
    return () => onWatchActiveChange(false);
  }, [pausedByUser, onWatchActiveChange]);

  // Apply volume
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = Math.max(0, Math.min(1, settings.volume));
      videoRef.current.muted = muted;
    }
  }, [settings.volume, muted]);

  // Sleep timer
  useEffect(() => {
    if (sleepMin <= 0) return;
    const t = window.setTimeout(() => {
      videoRef.current?.pause();
      setPausedByUser(true);
      onBanner("Sleep timer finished · Goodnight");
    }, sleepMin * 60_000);
    return () => window.clearTimeout(t);
  }, [sleepMin, onBanner]);

  const showHud = React.useCallback(() => {
    setHudVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (!showAudioMenu && !showSubMenu && !pausedByUser) {
        setHudVisible(false);
      }
    }, 3200);
  }, [showAudioMenu, showSubMenu, pausedByUser]);

  const refreshTracks = React.useCallback(() => {
    const hls = hlsRef.current;
    if (!hls) {
      setAudioTracks([]);
      setSubTracks([]);
      return;
    }
    const aTracks = (hls.audioTracks || []).map((t, idx) => ({
      id: idx,
      name: normalizeAudioTrackLabel(channel.id, t.lang, t.name),
      selected: idx === hls.audioTrack,
    }));
    setAudioTracks(aTracks);
    const sTracks = [
      { id: -1, name: "Off", selected: hls.subtitleTrack === -1 },
      ...(hls.subtitleTracks || []).map((t, idx) => ({
        id: idx,
        name: t.name || t.lang?.toUpperCase() || `Subtitle ${idx + 1}`,
        selected: idx === hls.subtitleTrack,
      })),
    ];
    setSubTracks(sTracks);
  }, [channel.id]);

  // Load stream or plain local DVR recording
  const loadSource = React.useCallback(
    (srcUrl: string, label: string, isLocalDvr = false, seekToEnd = false) => {
      const video = videoRef.current;
      if (!video) return;

      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }

      setStageLabel(label);
      setIsBuffering(true);
      setFailed(false);

      if (isLocalDvr) {
        video.src = srcUrl;
        video.load();
        video.play().catch(() => {});
        return;
      }

      if (Hls.isSupported() && !srcUrl.includes("/remux?")) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          maxBufferLength: 30,
          maxMaxBufferLength: 60,
          backBufferLength: 120,
          startLevel: -1, // Auto up to 4K!
          capLevelToPlayerSize: false,
        });
        hlsRef.current = hls;
        hls.loadSource(srcUrl);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          setIsBuffering(false);
          refreshTracks();
          // Preferred audio auto-select (Hindi/English normalized for Broadpeak!)
          const prefIdx = hls.audioTracks.findIndex((t) => {
            const labelNorm = normalizeAudioTrackLabel(channel.id, t.lang, t.name).toLowerCase();
            return labelNorm.startsWith("hindi") || labelNorm.startsWith("english");
          });
          if (prefIdx >= 0 && hls.audioTrack !== prefIdx) {
            hls.audioTrack = prefIdx;
          }
          if (seekToEnd && Number.isFinite(video.duration)) {
            video.currentTime = Math.max(0, video.duration - 20);
          }
          video.play().catch(() => {});
        });
        hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, refreshTracks);
        hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, refreshTracks);
        hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, refreshTracks);
        hls.on(Hls.Events.LEVEL_SWITCHED, (_, data) => {
          const lvl = hls.levels[data.level];
          if (lvl?.height) {
            setStageLabel(lvl.height >= 2000 ? "4K UHD" : `${lvl.height}p HD`);
          }
        });
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) {
            const remuxIdx = stages.findIndex((s) => s.isRemux);
            const isCodecErr =
              data.details === "manifestIncompatibleCodecsError" ||
              data.details === "bufferAddCodecError";
            if (isCodecErr && remuxIdx >= 0) {
              setStageIndex(remuxIdx);
              return;
            }
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
              setStageIndex((prev) => prev + 1);
            } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
              hls.recoverMediaError();
              window.setTimeout(() => {
                if (video.readyState === 0) setStageIndex((prev) => prev + 1);
              }, 2000);
            } else {
              setStageIndex((prev) => prev + 1);
            }
          }
        });
      } else {
        // Direct fMP4 FFmpeg remux / native HLS fallback
        video.src = srcUrl;
        video.load();
        video.play().catch(() => {});
      }
    },
    [channel.id, refreshTracks, stages]
  );

  // Reset on channel / recording change
  useEffect(() => {
    setStageIndex(initialStageIndex);
    setPausedByUser(false);
    setIsTimeshifting(false);
    setPausedSec(0);
    setShowAudioMenu(false);
    setShowSubMenu(false);
    api.stopTimeshift().catch(() => {});
    if (recording) {
      loadSource(`http://127.0.0.1:${proxyPort}/dvr/${recording.id}`, "Saved Recording", true);
    } else if (stages[initialStageIndex]) {
      loadSource(stages[initialStageIndex].url, stages[initialStageIndex].label, false);
    }
    showHud();
    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      api.stopTimeshift().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel.id, recording?.id]);

  // Handle failover cascade
  useEffect(() => {
    if (recording || stageIndex === initialStageIndex) return;
    const next = stages[stageIndex];
    if (!next) {
      setFailed(true);
      setIsBuffering(false);
      return;
    }
    loadSource(next.url, next.label, false);
  }, [stageIndex, initialStageIndex, stages, recording, loadSource]);

  // Pause elapsed ticker
  useEffect(() => {
    if (!pausedByUser || recording) return;
    const id = window.setInterval(() => {
      setPausedSec(Math.floor((Date.now() - pauseEpochRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [pausedByUser, recording]);

  const togglePlayPause = React.useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;

    if (recording) {
      if (video.paused) {
        video.play().catch(() => {});
        setPausedByUser(false);
      } else {
        video.pause();
        setPausedByUser(true);
      }
      showHud();
      return;
    }

    if (!pausedByUser && !video.paused) {
      // Enter exact Live TV Pause + silently start 30m FFmpeg rolling buffer
      video.pause();
      setPausedByUser(true);
      pauseEpochRef.current = Date.now();
      setPausedSec(0);
      setHudVisible(true);
      api.startTimeshift(channel.streamUrl).catch(() => {});
    } else {
      const elapsedMs = Date.now() - pauseEpochRef.current;
      setPausedByUser(false);
      if (isTimeshifting) {
        video.play().catch(() => {});
      } else if (elapsedMs <= 15_000) {
        // <=15s: exact zero-reload RAM frame resume!
        api.stopTimeshift().catch(() => {});
        video.play().catch(() => {});
      } else {
        // >15s: switch cleanly to 30m local ring buffer!
        setIsTimeshifting(true);
        const tsUrl = `http://127.0.0.1:${proxyPort}/timeshift/live.m3u8`;
        loadSource(tsUrl, "Timeshift 30m", false, true);
        onBanner("Resumed from pause (30m Live Pause buffer)");
      }
      showHud();
    }
  }, [recording, pausedByUser, isTimeshifting, channel.streamUrl, proxyPort, loadSource, onBanner, showHud]);

  const jumpToLive = React.useCallback(() => {
    setPausedByUser(false);
    setIsTimeshifting(false);
    setPausedSec(0);
    api.stopTimeshift().catch(() => {});
    if (recording) {
      onBack();
      return;
    }
    if (stages[0]) loadSource(stages[0].url, stages[0].label, false);
    onBanner("Synced to Live");
    showHud();
  }, [recording, stages, loadSource, onBack, onBanner, showHud]);

  const toggleFullscreen = React.useCallback(async () => {
    const win = getCurrentWindow();
    const cur = await win.isFullscreen();
    await win.setFullscreen(!cur);
    setIsFullscreen(!cur);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === " " || e.key.toLowerCase() === "k") {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        onZap(-1);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        onZap(1);
      } else if (e.key === "ArrowLeft" && videoRef.current) {
        videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
        showHud();
      } else if (e.key === "ArrowRight" && videoRef.current) {
        videoRef.current.currentTime = Math.min(duration || videoRef.current.duration || 0, videoRef.current.currentTime + 10);
        showHud();
      } else if (e.key.toLowerCase() === "f") {
        toggleFullscreen();
      } else if (e.key.toLowerCase() === "m") {
        setMuted((v) => !v);
        showHud();
      } else if (e.key.toLowerCase() === "r" && !recording) {
        const curTitle = schedule?.current?.title;
        onToggleRecord(curTitle && !isGenericShowTitle(curTitle, channel.name) ? curTitle : channel.name);
      } else if (e.key.toLowerCase() === "g") {
        onOpenGuide();
      } else if (e.key.toLowerCase() === "c") {
        onOpenChannels();
      } else if (e.key.toLowerCase() === "p") {
        onTogglePip();
      } else if (e.key === "Escape") {
        if (modalOpen) return;
        if (isPip) onTogglePip();
        else if (isFullscreen) toggleFullscreen();
        else onBack();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    togglePlayPause,
    toggleFullscreen,
    onZap,
    onToggleRecord,
    onOpenGuide,
    onOpenChannels,
    onTogglePip,
    onBack,
    isPip,
    modalOpen,
    isFullscreen,
    duration,
    recording,
    schedule,
    channel.name,
    showHud,
  ]);

  const curShow = schedule?.current || null;
  const hasRealShow = curShow && !isGenericShowTitle(curShow.title, channel.name);
  const isFav = settings.favoriteChannelIds.includes(channel.id);

  return (
    <div
      className="fixed inset-0 bg-black z-40 overflow-hidden"
      onMouseMove={showHud}
      onWheel={(e) => {
        const next = Math.max(0, Math.min(1, settings.volume + (e.deltaY < 0 ? 0.05 : -0.05)));
        onVolumeChange(next);
        showHud();
      }}
      onDoubleClick={() => {
        if (!isPip) toggleFullscreen();
      }}
    >
      {/* Video surface */}
      <video
        ref={videoRef}
        className={`w-full h-full bg-black ${ASPECT_MODES[aspectIdx]}`}
        autoPlay
        playsInline
        onClick={() => {
          if (showAudioMenu || showSubMenu) {
            setShowAudioMenu(false);
            setShowSubMenu(false);
          } else {
            togglePlayPause();
          }
        }}
        onPlaying={() => {
          setIsPlaying(true);
          setIsBuffering(false);
          setFailed(false);
        }}
        onPause={() => setIsPlaying(false)}
        onWaiting={() => setIsBuffering(true)}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          setCurrentTime(v.currentTime || 0);
          setDuration(Number.isFinite(v.duration) ? v.duration : 0);
        }}
        onEnded={() => {
          if (recording) onRecordingEnded(recording);
        }}
      />

      {/* Buffering indicator */}
      {isBuffering && !failed && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          <div className="w-11 h-11 rounded-full border-2 border-white/20 border-t-white animate-spin" />
        </div>
      )}

      {/* Offline / Error Overlay */}
      {failed && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/70 backdrop-blur-md">
          <div className="glass-panel rounded-sheet p-7 max-w-sm text-center space-y-4">
            <h3 className="text-lg font-bold text-white">{channel.name} Offline</h3>
            <p className="text-[13px] text-text-secondary">
              Broadcast unreachable across direct mirrors, Cloudflare Edge & FFmpeg fallback.
            </p>
            <div className="flex items-center justify-center gap-2.5">
              <button
                onClick={() => {
                  setStageIndex(0);
                  setFailed(false);
                  if (stages[0]) loadSource(stages[0].url, stages[0].label, false);
                }}
                className="h-9 px-5 rounded-full bg-white text-black text-[13px] font-bold"
              >
                Retry
              </button>
              <button
                onClick={() => onZap(1)}
                className="h-9 px-5 rounded-full glass-pill text-[13px] font-semibold text-white"
              >
                Next Channel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Background DVR Status Pill (Always visible even when HUD hides!) */}
      {dvrStatus.isRecording && !isPip && (
        <button
          onClick={() => onToggleRecord()}
          title="Click to Stop & Save"
          className="fixed top-20 right-6 z-50 glass-pill rounded-full px-3.5 py-1.5 flex items-center gap-2 text-[12px] font-semibold text-white hover:bg-white/15 transition-colors"
        >
          <span className="w-2 h-2 rounded-full bg-accent-live animate-pulse" />
          REC {formatDurationShort(dvrStatus.elapsedSec)}
        </button>
      )}

      {/* Mini PiP Minimal Chrome */}
      {isPip ? (
        <div
          className={`fixed inset-0 transition-opacity duration-200 ${hudVisible ? "opacity-100" : "opacity-0"}`}
          data-tauri-drag-region
        >
          <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-2">
            <span className="glass-pill rounded-full px-2.5 py-1 text-[11px] font-semibold text-white truncate max-w-[65%] pointer-events-none">
              {recording ? recording.showTitle : channel.name}
            </span>
            <button
              onClick={onTogglePip}
              title="Exit Mini PiP (P)"
              className="w-7 h-7 rounded-full glass-pill flex items-center justify-center hover:bg-white/20"
            >
              <Icon name="ic_pip" size={14} />
            </button>
          </div>
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-2 glass-pill rounded-full px-3 py-1.5">
            <button onClick={togglePlayPause} className="p-1">
              <Icon name={isPlaying ? "ic_pause" : "ic_play_arrow"} size={16} />
            </button>
            <button onClick={() => setMuted((m) => !m)} className="p-1">
              <Icon name="ic_volume" size={15} className={muted ? "opacity-40" : ""} />
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Full Top HUD */}
          <div
            className={`fixed top-0 left-0 right-0 px-6 pt-5 pb-12 bg-gradient-to-b from-black/85 via-black/45 to-transparent flex items-center gap-4 transition-opacity duration-200 ${
              hudVisible ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
            data-tauri-drag-region
          >
            <button
              onClick={onBack}
              title="Back (Esc)"
              className="no-drag w-10 h-10 rounded-full glass-pill hover:bg-white/20 flex items-center justify-center"
            >
              <Icon name="ic_arrow_back" size={18} />
            </button>

            <ChannelLogo channel={channel} size={42} />

            <div className="min-w-0 flex-1 max-w-xl">
              <div className="flex items-center gap-2.5">
                <h2 className="text-[18px] font-bold text-white truncate">
                  {recording ? recording.showTitle : channel.name}
                </h2>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/10 text-white/80 shrink-0">
                  {recording ? "SAVED" : stageLabel}
                </span>
              </div>
              {!recording && hasRealShow ? (
                <div className="space-y-1">
                  <p className="text-[12.5px] text-white/80 truncate">
                    {curShow!.title}
                    {minsLeft(curShow) > 0 ? ` (${minsLeft(curShow)}m left)` : ""}
                    {schedule?.next?.title ? ` · Up next: ${schedule.next.title} @ ${formatIstTime(schedule.next.startEpoch)}` : ""}
                  </p>
                  <div className="h-[2.5px] w-72 max-w-full rounded-full bg-white/20 overflow-hidden">
                    <div className="h-full bg-accent-live" style={{ width: `${showProgress(curShow)}%` }} />
                  </div>
                </div>
              ) : (
                <p className="text-[12.5px] text-text-secondary truncate">
                  {recording ? `${recording.channelName} · ${formatDurationShort(recording.durationSec)}` : channel.category}
                </p>
              )}
            </div>

            <div className="no-drag flex items-center gap-2 shrink-0">
              {!recording && (
                <button
                  onClick={() => onToggleFavorite(channel.id)}
                  title="Favorite"
                  className="w-10 h-10 rounded-full glass-pill hover:bg-white/20 flex items-center justify-center"
                >
                  <Icon name={isFav ? "ic_star_filled" : "ic_star_outline"} size={18} />
                </button>
              )}
              <button
                onClick={() => {
                  const next = sleepMin === 0 ? 15 : sleepMin === 15 ? 30 : sleepMin === 30 ? 60 : sleepMin === 60 ? 90 : 0;
                  setSleepMin(next);
                  onBanner(next > 0 ? `Sleep timer set: ${next}m` : "Sleep timer off");
                }}
                title="Sleep Timer"
                className={`w-10 h-10 rounded-full glass-pill hover:bg-white/20 flex items-center justify-center ${
                  sleepMin > 0 ? "ring-1 ring-accent-amber" : ""
                }`}
              >
                <Icon name="ic_sleep_timer" size={18} />
              </button>
              <button
                onClick={onTogglePip}
                title="Mini PiP Always-on-Top (P)"
                className="w-10 h-10 rounded-full glass-pill hover:bg-white/20 flex items-center justify-center"
              >
                <Icon name="ic_pip" size={18} />
              </button>
              <button
                onClick={onOpenGuide}
                title="24h TV Guide (G)"
                className="w-10 h-10 rounded-full glass-pill hover:bg-white/20 flex items-center justify-center"
              >
                <Icon name="ic_calendar_guide" size={18} />
              </button>
              <button
                onClick={onOpenChannels}
                title="Channel Drawer (C)"
                className="w-10 h-10 rounded-full glass-pill hover:bg-white/20 flex items-center justify-center"
              >
                <Icon name="ic_channels" size={18} />
              </button>
            </div>
          </div>

          {/* Full Bottom HUD */}
          <div
            className={`fixed bottom-0 left-0 right-0 px-6 pb-5 pt-14 bg-gradient-to-t from-black/90 via-black/50 to-transparent flex flex-col gap-3 transition-opacity duration-200 ${
              hudVisible ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
          >
            {/* Timeshift / DVR Scrubber Row */}
            {(pausedByUser || isTimeshifting || recording) && (
              <div className="flex items-center gap-3">
                <span className="glass-pill rounded-full px-3 py-1 text-[12px] font-semibold text-white tabular-nums shrink-0">
                  {recording
                    ? `${formatDurationShort(currentTime)} / ${formatDurationShort(duration)}`
                    : pausedByUser
                      ? `PAUSED ${formatDurationShort(pausedSec)}`
                      : `-${formatDurationShort(Math.max(0, duration - currentTime))}`}
                </span>
                {(recording || isTimeshifting) && duration > 0 && (
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, duration)}
                    step={0.5}
                    value={Math.min(currentTime, duration)}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (videoRef.current) videoRef.current.currentTime = val;
                      setCurrentTime(val);
                    }}
                    className="vibe-range flex-1"
                  />
                )}
                <button
                  onClick={jumpToLive}
                  className="h-7 px-3.5 rounded-full bg-accent-live hover:bg-accent-live/90 text-[11.5px] font-bold text-white tracking-wide shrink-0"
                >
                  LIVE
                </button>
              </div>
            )}

            {/* Main Controls Row */}
            <div className="flex items-center justify-between gap-4">
              {/* Left tools */}
              <div className="flex items-center gap-2.5 w-60">
                <button
                  onClick={() => {
                    const next = (aspectIdx + 1) % ASPECT_MODES.length;
                    setAspectIdx(next);
                    onBanner(`Aspect: ${ASPECT_LABELS[next]}`);
                  }}
                  title="Aspect Ratio"
                  className="w-9 h-9 rounded-full glass-pill hover:bg-white/20 flex items-center justify-center"
                >
                  <Icon name="ic_aspect_ratio" size={17} />
                </button>
                <button
                  onClick={() => setMuted((m) => !m)}
                  title="Mute (M)"
                  className="w-9 h-9 rounded-full glass-pill hover:bg-white/20 flex items-center justify-center"
                >
                  <Icon name="ic_volume" size={17} className={muted ? "opacity-40" : ""} />
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={muted ? 0 : settings.volume}
                  onChange={(e) => {
                    setMuted(false);
                    onVolumeChange(Number(e.target.value));
                  }}
                  className="vibe-range w-24"
                />
              </div>

              {/* Center transport */}
              <div className="flex items-center gap-3">
                {!recording && (
                  <button
                    onClick={() => onZap(-1)}
                    title="Previous Channel (↑)"
                    className="w-10 h-10 rounded-full hover:bg-white/15 flex items-center justify-center"
                  >
                    <Icon name="ic_skip_previous" size={22} />
                  </button>
                )}
                <button
                  onClick={togglePlayPause}
                  title="Play / Pause (Space)"
                  className="w-[52px] h-[52px] rounded-full bg-white text-black hover:scale-105 active:scale-95 transition-transform flex items-center justify-center shadow-xl"
                >
                  <Icon
                    name={pausedByUser || !isPlaying ? "ic_play_arrow" : "ic_pause"}
                    size={24}
                    className="[&>svg>path]:fill-black"
                  />
                </button>
                {!recording && (
                  <button
                    onClick={() => onZap(1)}
                    title="Next Channel (↓)"
                    className="w-10 h-10 rounded-full hover:bg-white/15 flex items-center justify-center"
                  >
                    <Icon name="ic_skip_next" size={22} />
                  </button>
                )}
              </div>

              {/* Right tools */}
              <div className="relative flex items-center justify-end gap-2 w-60">
                <button
                  onClick={() => {
                    refreshTracks();
                    setShowSubMenu((v) => !v);
                    setShowAudioMenu(false);
                  }}
                  title="Subtitles"
                  className="w-9 h-9 rounded-full glass-pill hover:bg-white/20 flex items-center justify-center"
                >
                  <Icon name="ic_subtitles" size={17} />
                </button>
                <button
                  onClick={() => {
                    refreshTracks();
                    setShowAudioMenu((v) => !v);
                    setShowSubMenu(false);
                  }}
                  title="Audio Language"
                  className="w-9 h-9 rounded-full glass-pill hover:bg-white/20 flex items-center justify-center"
                >
                  <Icon name="ic_audio_language" size={17} />
                </button>
                {!recording && (
                  <button
                    onClick={() =>
                      onToggleRecord(
                        hasRealShow ? curShow!.title : channel.name
                      )
                    }
                    title={dvrStatus.isRecording ? "Stop & Save Recording (R)" : "Record Live TV (R)"}
                    className="w-9 h-9 rounded-full glass-pill hover:bg-white/20 flex items-center justify-center"
                  >
                    <Icon name={dvrStatus.isRecording ? "ic_stop" : "ic_record"} size={17} />
                  </button>
                )}
                <button
                  onClick={toggleFullscreen}
                  title="Fullscreen (F)"
                  className="h-9 px-3 rounded-full glass-pill hover:bg-white/20 text-[11.5px] font-semibold text-white"
                >
                  {isFullscreen ? "Exit" : "Full"}
                </button>

                {/* Audio Language Popover */}
                {showAudioMenu && (
                  <div className="absolute bottom-12 right-0 w-56 glass-panel rounded-2xl p-2 space-y-1 animate-sheet">
                    <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                      Audio Language
                    </p>
                    {audioTracks.length === 0 ? (
                      <p className="px-2.5 py-2 text-[12.5px] text-text-muted">Default stream audio</p>
                    ) : (
                      audioTracks.map((t) => (
                        <button
                          key={t.id}
                          onClick={() => {
                            if (hlsRef.current) hlsRef.current.audioTrack = t.id;
                            refreshTracks();
                            setShowAudioMenu(false);
                            onBanner(`Audio: ${t.name}`);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-xl text-[13px] font-medium ${
                            t.selected ? "bg-white text-black font-semibold" : "text-white hover:bg-white/10"
                          }`}
                        >
                          {t.name}
                        </button>
                      ))
                    )}
                  </div>
                )}

                {/* Subtitles Popover */}
                {showSubMenu && (
                  <div className="absolute bottom-12 right-0 w-56 glass-panel rounded-2xl p-2 space-y-1 animate-sheet">
                    <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                      Subtitles
                    </p>
                    {subTracks.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => {
                          if (hlsRef.current) hlsRef.current.subtitleTrack = t.id;
                          refreshTracks();
                          setShowSubMenu(false);
                          onBanner(`Subtitles: ${t.name}`);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-xl text-[13px] font-medium ${
                          t.selected ? "bg-white text-black font-semibold" : "text-white hover:bg-white/10"
                        }`}
                      >
                        {t.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
