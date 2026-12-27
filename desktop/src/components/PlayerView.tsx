import React, { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import Hls from "hls.js";
import type {
  ActiveDvrStatus,
  AppSettings,
  AudioDspMode,
  Channel,
  ChannelSchedule,
  DataSaverHeight,
  DvrBookmark,
  DvrRecording,
} from "../types";
import {
  applyDspMode,
  DSP_CYCLE_ORDER,
  getDspLabel,
  type DspChainHandle,
} from "../services/audioDsp";
import {
  api,
  buildFailoverUrls,
  formatDurationShort,
  formatIstTime,
  getProxyBase,
  isGenericShowTitle,
  minsLeft,
  normalizeAudioTrackLabel,
  showProgress,
} from "../services/api";
import {
  EMBEDDED_CUE_MAX_HOLD_MS,
  SUBTITLE_NONE,
  extractActiveCueText,
  formatNativeTrackLabel,
  isSubOrCaptionTrack,
  type SubtitleSelection,
} from "../services/subtitles";
import { ChannelLogo } from "./ChannelLogo";
import { Icon } from "./Icon";

interface PlayerViewProps {
  channel: Channel;
  recording: DvrRecording | null;
  channels: Channel[];
  schedule?: ChannelSchedule;
  settings: AppSettings;
  proxyPort: number;
  proxyToken: string;
  dvrStatus: ActiveDvrStatus;
  isPip: boolean;
  modalOpen?: boolean;
  onTogglePip: () => void;
  onBack: () => void;
  onZap: (delta: number) => void;
  onSelectChannel: (channel: Channel) => void;
  onToggleFavorite: (channelId: number) => void;
  onToggleRecord: (showTitle?: string, activeUrl?: string) => void;
  onOpenGuide: () => void;
  onOpenChannels: () => void;
  onOpenShortcuts: () => void;
  onVolumeChange: (v: number) => void;
  onCaptionPrefsChange: (enabled: boolean, model?: "distil-medium.en" | "small.en" | "base.en") => void;
  onDspModeChange?: (mode: AudioDspMode) => void;
  onBookmarksChanged?: (recordingId: string, bookmarks: DvrBookmark[]) => void;
  onBanner: (msg: string, actionLabel?: string, onAction?: () => void) => void;
  onRecordingEnded: (rec: DvrRecording) => void;
  onWatchActiveChange: (watching: boolean) => void;
}

type SleepPreset = 0 | 15 | 30 | 45 | 60 | 90 | "end";

const ASPECT_MODES = ["object-contain", "object-cover", "object-fill"] as const;
const ASPECT_LABELS = ["Fit (16:9)", "Zoom (Crop)", "Stretch (Fill)"];
const SLEEP_PRESETS: SleepPreset[] = [0, 15, 30, 45, 60, 90, "end"];
// Channels whose master playlists contain ONLY HEVC (hev1/hvc1) variants with zero avc1 fallback
const HEVC_ONLY_CHANNEL_IDS = new Set([506, 3532, 4621, 4623]);

// Keep Player HUD dark-translucent regardless of Warm Light / Dark main window theme
const HUD_PILL =
  "bg-[rgba(24,24,30,0.76)] border border-white/[0.15] text-white backdrop-blur-md";
const HUD_PANEL =
  "bg-[rgba(18,18,22,0.88)] border border-white/[0.14] text-white backdrop-blur-2xl shadow-2xl";

// Module-level cache survives React StrictMode unmount/remount so createMediaElementSource is NEVER called twice.
// Routing volume/mute through masterGain keeps <video> unmuted so Whisper AI captions ALWAYS get audio even when muted!
const mediaAudioGraphCache = new WeakMap<
  HTMLMediaElement,
  { ctx: AudioContext; source: MediaElementAudioSourceNode; masterGain: GainNode }
>();

function applyHlsQualityCap(
  hls: Hls | null,
  capHeight: DataSaverHeight,
  audioOnly: boolean
): void {
  if (!hls) return;
  const levels = hls.levels || [];
  if (audioOnly) {
    if (levels.length === 0) {
      hls.autoLevelCapping = 0;
      return;
    }
    let lowestIdx = 0;
    let lowestBr = levels[0]?.bitrate || Infinity;
    let lowestH = levels[0]?.height || Infinity;
    levels.forEach((lvl, idx) => {
      const br = lvl.bitrate || Infinity;
      const h = lvl.height || Infinity;
      if (br < lowestBr || (br === lowestBr && h < lowestH)) {
        lowestBr = br;
        lowestH = h;
        lowestIdx = idx;
      }
    });
    hls.autoLevelCapping = lowestIdx;
    hls.nextLevel = lowestIdx;
    return;
  }
  hls.nextLevel = -1;
  if (!capHeight || capHeight <= 0) {
    hls.autoLevelCapping = -1;
    return;
  }
  let bestIdx = -1;
  let bestHeight = -1;
  levels.forEach((lvl, idx) => {
    const h = lvl.height || 0;
    if (h > 0 && h <= capHeight && h >= bestHeight) {
      bestHeight = h;
      bestIdx = idx;
    }
  });
  if (bestIdx === -1 && levels.length > 0 && levels.some((l) => (l.height || 0) > 0)) {
    let lowestIdx = 0;
    let lowestH = levels[0].height || Infinity;
    levels.forEach((lvl, idx) => {
      const h = lvl.height || Infinity;
      if (h < lowestH) {
        lowestH = h;
        lowestIdx = idx;
      }
    });
    hls.autoLevelCapping = lowestIdx;
  } else {
    hls.autoLevelCapping = bestIdx;
  }
}

function getDspShortLabel(mode: AudioDspMode): string {
  return mode === "off" ? "DSP Off" : getDspLabel(mode);
}

export const PlayerView: React.FC<PlayerViewProps> = ({
  channel,
  recording,
  channels,
  schedule,
  settings,
  proxyPort,
  proxyToken,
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
  onOpenShortcuts,
  onVolumeChange,
  onCaptionPrefsChange,
  onDspModeChange,
  onBookmarksChanged,
  onBanner,
  onRecordingEnded,
  onWatchActiveChange,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const mediaRetryTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const volSaveTimerRef = useRef<number | null>(null);
  const pauseEpochRef = useRef<number>(0);
  const hoveringHudRef = useRef(false);
  const sessionTokenRef = useRef(0);
  const triedIndicesRef = useRef<Set<number>>(new Set());
  const stageChannelIdRef = useRef<number>(channel.id);
  const lastSavedVolRef = useRef<number>(settings.volume);
  const timeshiftRetriesRef = useRef(0);

  const [hudVisible, setHudVisible] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isBuffering, setIsBuffering] = useState(true);
  const [pausedByUser, setPausedByUser] = useState(false);
  const [pausedSec, setPausedSec] = useState(0);
  const [isTimeshifting, setIsTimeshifting] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(settings.volume);
  const [muted, setMuted] = useState(false);
  const [aspectIdx, setAspectIdx] = useState(0);
  const [sleepPreset, setSleepPreset] = useState<SleepPreset>(0);
  const [sleepEndsAt, setSleepEndsAt] = useState<number | null>(null);
  const [sleepRemainingSec, setSleepRemainingSec] = useState(0);
  const [showSleepMenu, setShowSleepMenu] = useState(false);
  const [audioOnly, setAudioOnly] = useState(false);
  const [localDspMode, setLocalDspMode] = useState<AudioDspMode>(settings.audioDspMode ?? "off");
  const [bookmarks, setBookmarks] = useState<DvrBookmark[]>([]);
  const [showMomentsMenu, setShowMomentsMenu] = useState(false);
  const [stageLabel, setStageLabel] = useState("Connecting...");
  const [failed, setFailed] = useState(false);
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [showSubMenu, setShowSubMenu] = useState(false);
  const [audioTracks, setAudioTracks] = useState<{ id: number; name: string; selected: boolean }[]>([]);
  const [subTracks, setSubTracks] = useState<
    { id: number; source: "none" | "hls" | "native"; name: string; selected: boolean }[]
  >([]);
  const [embeddedCueText, setEmbeddedCueText] = useState("");
  const [stageIndex, setStageIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activeStreamUrl, setActiveStreamUrl] = useState(channel.streamUrl);
  const activeStreamUrlRef = useRef(channel.streamUrl);
  activeStreamUrlRef.current = activeStreamUrl;
  const mediaRecoverAttemptsRef = useRef(0);
  const lastLoadedStageKeyRef = useRef("");
  const [feedbackPill, setFeedbackPill] = useState<string | null>(null);
  const [captionConfirmed, setCaptionConfirmed] = useState("");
  const [captionLive, setCaptionLive] = useState("");
  const [captionDevice, setCaptionDevice] = useState<"cuda" | "cpu" | null>(null);
  const [captionStatus, setCaptionStatus] = useState<"off" | "loading" | "ready" | "error">("off");
  const [captionError, setCaptionError] = useState<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const dspHandleRef = useRef<DspChainHandle | null>(null);
  const aaFilterRef = useRef<BiquadFilterNode | null>(null);
  const procNodeRef = useRef<ScriptProcessorNode | null>(null);
  const sinkNodeRef = useRef<GainNode | null>(null);
  const pcmAccumRef = useRef<number[]>([]);
  const resamplePhaseRef = useRef<number>(0);
  const prevSampleRef = useRef<number>(0);
  const autoCcFromMuteRef = useRef(false);
  const autoCcKindRef = useRef<"embedded" | "ai" | null>(null);
  const userOverrodeMuteCcRef = useRef(false);
  const selectedSubRef = useRef<SubtitleSelection>(SUBTITLE_NONE);
  const boundCueTrackRef = useRef<{ track: TextTrack; handler: () => void } | null>(null);
  const cueClearTimerRef = useRef<number | null>(null);
  const subSyncTimerRef = useRef<number | null>(null);
  const [autoAiCaptionsActive, setAutoAiCaptionsActive] = useState(false);
  const [subtitleTracksRev, setSubtitleTracksRev] = useState(0);
  const onBookmarksChangedRef = useRef(onBookmarksChanged);
  onBookmarksChangedRef.current = onBookmarksChanged;

  const dspMode: AudioDspMode = localDspMode;
  const dspModeRef = useRef<AudioDspMode>(dspMode);
  dspModeRef.current = dspMode;

  const dataSaverHeight: DataSaverHeight = settings.dataSaverHeight ?? 0;
  const dataSaverHeightRef = useRef<DataSaverHeight>(dataSaverHeight);
  dataSaverHeightRef.current = dataSaverHeight;

  const audioOnlyRef = useRef(audioOnly);
  audioOnlyRef.current = audioOnly;

  const aiCaptionsPref = Boolean(settings.aiCaptionsEnabled);
  const aiCaptionsOn = aiCaptionsPref || autoAiCaptionsActive;
  const aiCaptionsOnRef = useRef(aiCaptionsOn);
  aiCaptionsOnRef.current = aiCaptionsOn;

  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  const captionModel: "distil-medium.en" | "small.en" | "base.en" =
    settings.captionModel === "base.en" || settings.captionModel === "small.en"
      ? settings.captionModel
      : "distil-medium.en";

  const supportsHevc = React.useMemo(() => {
    try {
      if (typeof MediaSource === "undefined") return false;
      return (
        MediaSource.isTypeSupported('video/mp4; codecs="hev1.1.6.L120.B0"') &&
        MediaSource.isTypeSupported('video/mp4; codecs="hvc1.1.6.L120.B0"')
      );
    } catch {
      return false;
    }
  }, []);

  const stages = React.useMemo(() => {
    const raw = buildFailoverUrls(
      channel,
      settings.proxyShieldMode,
      proxyPort,
      settings.workerBaseUrl,
      proxyToken
    );
    // Prioritize FFmpeg H.264 fMP4 remux FIRST for all HEVC-only feeds when WebView2 lacks HEVC — while preserving full fallback chain!
    if (!supportsHevc && HEVC_ONLY_CHANNEL_IDS.has(channel.id)) {
      const remux = raw.filter((s) => s.isRemux);
      const rest = raw.filter((s) => !s.isRemux);
      return [...remux, ...rest];
    }
    return raw;
  }, [channel, settings.proxyShieldMode, proxyPort, proxyToken, settings.workerBaseUrl, supportsHevc]);

  const showFeedback = React.useCallback((text: string, ms = 1200) => {
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    setFeedbackPill(text);
    feedbackTimerRef.current = window.setTimeout(() => setFeedbackPill(null), ms);
  }, []);

  // Sync external DSP mode updates cleanly
  useEffect(() => {
    if (settings.audioDspMode) {
      setLocalDspMode(settings.audioDspMode);
    }
  }, [settings.audioDspMode]);

  // Shared AudioContext factory — WeakMap guarantees createMediaElementSource is called AT MOST ONCE per <video> even in StrictMode.
  // Keeping <video> at volume=1, muted=false and applying mute/volume via masterGain ensures pre-gain AI captions work while muted!
  const ensureAudioGraph = React.useCallback((): {
    ctx: AudioContext;
    source: MediaElementAudioSourceNode;
    masterGain: GainNode;
  } | null => {
    const video = videoRef.current;
    if (!video) return null;
    let cached = mediaAudioGraphCache.get(video);
    if (!cached || cached.ctx.state === "closed") {
      const ctx = new window.AudioContext();
      const source = ctx.createMediaElementSource(video);
      const masterGain = ctx.createGain();
      masterGain.gain.value = mutedRef.current ? 0 : Math.max(0, Math.min(1, volumeRef.current));
      masterGain.connect(ctx.destination);
      video.volume = 1;
      video.muted = false;
      cached = { ctx, source, masterGain };
      mediaAudioGraphCache.set(video, cached);
    }
    audioCtxRef.current = cached.ctx;
    mediaSourceRef.current = cached.source;
    if (cached.ctx.state === "suspended") {
      cached.ctx.resume().catch(() => {});
    }
    return cached;
  }, []);

  const resumeAudioIfSuspended = React.useCallback(() => {
    if (audioCtxRef.current?.state === "suspended") {
      audioCtxRef.current.resume().catch(() => {});
    }
  }, []);

  const syncOutputGain = React.useCallback((vol: number, isMuted: boolean) => {
    const video = videoRef.current;
    if (!video) return;
    const clamped = Math.max(0, Math.min(1, vol));
    const cached = mediaAudioGraphCache.get(video);
    if (cached && cached.ctx.state !== "closed") {
      video.volume = 1;
      video.muted = false;
      const target = isMuted ? 0 : clamped;
      try {
        cached.masterGain.gain.setTargetAtTime(target, cached.ctx.currentTime, 0.015);
      } catch {
        cached.masterGain.gain.value = target;
      }
    } else {
      video.volume = clamped;
      video.muted = isMuted;
    }
  }, []);

  // Re-apply Web Audio DSP chain when mode changes without disturbing the AI captions tap
  useEffect(() => {
    const hasCachedGraph = Boolean(videoRef.current && mediaAudioGraphCache.has(videoRef.current));
    if (dspMode === "off" && !audioCtxRef.current && !hasCachedGraph) return;
    try {
      const graph = ensureAudioGraph();
      if (!graph) return;
      const { ctx, source, masterGain } = graph;
      dspHandleRef.current?.disconnect();
      dspHandleRef.current = null;
      dspHandleRef.current = applyDspMode(ctx, source, masterGain, dspMode);
      syncOutputGain(volumeRef.current, mutedRef.current);
    } catch {
      // Ignore if video element is tearing down
    }
  }, [dspMode, ensureAudioGraph, syncOutputGain]);

  // Re-apply HLS quality cap whenever Data Saver setting or Audio-Only mode changes
  useEffect(() => {
    applyHlsQualityCap(hlsRef.current, dataSaverHeight, audioOnly);
  }, [dataSaverHeight, audioOnly]);

  // Sync external volume updates cleanly without snapping back own debounced wheel echoes
  useEffect(() => {
    if (Math.abs(settings.volume - lastSavedVolRef.current) > 0.001) {
      lastSavedVolRef.current = settings.volume;
      setVolume(settings.volume);
    }
  }, [settings.volume]);

  // Apply volume & mute through masterGain (when graph active) or <video> directly
  useEffect(() => {
    syncOutputGain(volume, muted);
  }, [volume, muted, syncOutputGain]);

  const applyVolume = React.useCallback(
    (next: number, showToast = false) => {
      const clamped = Math.max(0, Math.min(1, next));
      setVolume(clamped);
      if (clamped > 0 && muted) setMuted(false);
      if (showToast) showFeedback(`Volume ${Math.round(clamped * 100)}%`);
      if (volSaveTimerRef.current) window.clearTimeout(volSaveTimerRef.current);
      volSaveTimerRef.current = window.setTimeout(() => {
        lastSavedVolRef.current = clamped;
        onVolumeChange(clamped);
      }, 300);
    },
    [muted, onVolumeChange, showFeedback]
  );

  // Listen to local faster-whisper LocalAgreement-2 caption events emitted from Rust
  useEffect(() => {
    const unCaption = listen<string | { confirmed?: string; live?: string; text?: string }>(
      "vibetv://caption",
      (ev) => {
        if (!aiCaptionsOnRef.current || videoRef.current?.paused) return;
        const p = ev.payload;
        if (typeof p === "string") {
          setCaptionConfirmed(p);
          setCaptionLive("");
        } else if (p) {
          setCaptionConfirmed(p.confirmed || "");
          setCaptionLive(p.live || "");
        }
        setCaptionStatus("ready");
        setCaptionError(null);
      }
    );
    const unClear = listen<boolean>("vibetv://caption-clear", () => {
      setCaptionConfirmed("");
      setCaptionLive("");
    });
    const unStatus = listen<{ state?: string; device?: string; message?: string }>("vibetv://caption-status", (ev) => {
      const p = ev.payload || {};
      if (p.device === "cuda" || p.device === "cpu") setCaptionDevice(p.device);
      if (p.state === "loading") {
        setCaptionStatus("loading");
        setCaptionError(null);
      } else if (p.state === "ready") {
        setCaptionStatus("ready");
        setCaptionError(null);
      } else if (p.message) {
        setCaptionStatus("error");
        setCaptionError(p.message);
      }
    });
    return () => {
      unCaption.then((f) => f());
      unClear.then((f) => f());
      unStatus.then((f) => f());
    };
  }, []);

  // Manage local AI caption sidecar + anti-aliased 16kHz PCM streaming tap (200ms flush, 0% CPU when off!)
  useEffect(() => {
    if (!aiCaptionsOn) {
      setCaptionConfirmed("");
      setCaptionLive("");
      setCaptionStatus("off");
      setCaptionError(null);
      if (aaFilterRef.current) {
        try { mediaSourceRef.current?.disconnect(aaFilterRef.current); } catch {}
        try { aaFilterRef.current.disconnect(); } catch {}
        aaFilterRef.current = null;
      }
      if (procNodeRef.current) {
        try { mediaSourceRef.current?.disconnect(procNodeRef.current); } catch {}
        try { procNodeRef.current.disconnect(); } catch {}
        procNodeRef.current.onaudioprocess = null;
        procNodeRef.current = null;
      }
      if (sinkNodeRef.current) {
        try { sinkNodeRef.current.disconnect(); } catch {}
        sinkNodeRef.current = null;
      }
      pcmAccumRef.current = [];
      resamplePhaseRef.current = 0;
      prevSampleRef.current = 0;
      api.stopCaptions().catch(() => {});
      return;
    }

    let cancelled = false;
    setCaptionStatus("loading");
    setCaptionError(null);
    setCaptionConfirmed("");
    setCaptionLive("");
    resamplePhaseRef.current = 0;
    prevSampleRef.current = 0;

    api.startCaptions(captionModel).catch((e: any) => {
      if (!cancelled) {
        setCaptionStatus("error");
        setCaptionError(e?.message || String(e));
        onBanner(`AI Captions unavailable: ${e?.message || e}`);
      }
    });

    const video = videoRef.current;
    if (video) {
      try {
        const graph = ensureAudioGraph();
        if (!graph) return;
        const { ctx, source, masterGain } = graph;
        // Ensure main playback path exists through DSP chain + masterGain if captions created the AudioContext first
        if (!dspHandleRef.current) {
          dspHandleRef.current = applyDspMode(ctx, source, masterGain, dspModeRef.current);
        }
        syncOutputGain(volumeRef.current, mutedRef.current);
        if (aaFilterRef.current) {
          try { source.disconnect(aaFilterRef.current); } catch {}
          try { aaFilterRef.current.disconnect(); } catch {}
          aaFilterRef.current = null;
        }
        if (procNodeRef.current) {
          try { procNodeRef.current.disconnect(); } catch {}
          procNodeRef.current.onaudioprocess = null;
        }
        if (sinkNodeRef.current) {
          try { sinkNodeRef.current.disconnect(); } catch {}
          sinkNodeRef.current = null;
        }
        // Pre-downsample Butterworth low-pass anti-aliasing filter (7.2 kHz for 16 kHz Whisper input)
        const aaFilter = ctx.createBiquadFilter();
        aaFilter.type = "lowpass";
        aaFilter.frequency.value = 7200;
        aaFilter.Q.value = 0.707;
        // 2048 buffer = ~42ms callback @ 48kHz; fractional linear resampler = zero drift & zero aliasing!
        const proc = ctx.createScriptProcessor(2048, 1, 1);
        const step = ctx.sampleRate / 16000;
        const sink = ctx.createGain();
        sink.gain.value = 0;
        proc.onaudioprocess = (ev) => {
          if (cancelled || video.paused) return;
          const inp = ev.inputBuffer.getChannelData(0);
          const acc = pcmAccumRef.current;
          let phase = resamplePhaseRef.current;
          const prev = prevSampleRef.current;
          while (phase < inp.length) {
            const idx = Math.floor(phase);
            const frac = phase - idx;
            const s0 = idx === 0 ? prev : inp[idx - 1];
            const s1 = inp[idx];
            const sample = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
            acc.push(sample < 0 ? sample * 0x8000 : sample * 0x7fff);
            phase += step;
          }
          resamplePhaseRef.current = phase - inp.length;
          prevSampleRef.current = inp[inp.length - 1] ?? 0;

          // Flush every ~200ms (3200 samples = 6.4 KB) for crisp real-time sync!
          if (acc.length >= 3200) {
            const pBase = getProxyBase(proxyPort, proxyToken);
            const i16 = new Int16Array(acc.splice(0, acc.length));
            if (pBase) {
              fetch(`${pBase}/captions/pcm`, {
                method: "POST",
                headers: { "Content-Type": "application/octet-stream" },
                body: i16.buffer,
              }).catch(() => {});
            }
          }
        };
        source.connect(aaFilter);
        aaFilter.connect(proc);
        proc.connect(sink);
        sink.connect(ctx.destination);
        aaFilterRef.current = aaFilter;
        procNodeRef.current = proc;
        sinkNodeRef.current = sink;
      } catch (e: any) {
        if (!cancelled) {
          setCaptionStatus("error");
          setCaptionError(e?.message || "Audio capture failed");
        }
      }
    }

    return () => {
      cancelled = true;
      if (aaFilterRef.current) {
        try { mediaSourceRef.current?.disconnect(aaFilterRef.current); } catch {}
        try { aaFilterRef.current.disconnect(); } catch {}
        aaFilterRef.current = null;
      }
      if (procNodeRef.current) {
        try { mediaSourceRef.current?.disconnect(procNodeRef.current); } catch {}
        try { procNodeRef.current.disconnect(); } catch {}
        procNodeRef.current.onaudioprocess = null;
        procNodeRef.current = null;
      }
      if (sinkNodeRef.current) {
        try { sinkNodeRef.current.disconnect(); } catch {}
        sinkNodeRef.current = null;
      }
      pcmAccumRef.current = [];
    };
  }, [aiCaptionsOn, captionModel, proxyPort, proxyToken, onBanner, ensureAudioGraph, syncOutputGain]);

  // Clear stale caption text immediately on zap/stop and signal Python worker reset
  useEffect(() => {
    setCaptionConfirmed("");
    setCaptionLive("");
    pcmAccumRef.current = [];
    resamplePhaseRef.current = 0;
    prevSampleRef.current = 0;
    if (aiCaptionsOnRef.current) {
      api.resetCaptions().catch(() => {});
    }
  }, [channel.id, recording?.id]);

  useEffect(() => {
    return () => {
      if (aaFilterRef.current) {
        try { mediaSourceRef.current?.disconnect(aaFilterRef.current); } catch {}
        try { aaFilterRef.current.disconnect(); } catch {}
        aaFilterRef.current = null;
      }
      if (procNodeRef.current) {
        try { procNodeRef.current.disconnect(); } catch {}
        procNodeRef.current = null;
      }
      if (sinkNodeRef.current) {
        try { sinkNodeRef.current.disconnect(); } catch {}
        sinkNodeRef.current = null;
      }
      if (dspHandleRef.current) {
        try { dspHandleRef.current.disconnect(); } catch {}
        dspHandleRef.current = null;
      }
      if (volSaveTimerRef.current) {
        window.clearTimeout(volSaveTimerRef.current);
        volSaveTimerRef.current = null;
        if (Math.abs(volumeRef.current - lastSavedVolRef.current) > 0.001) {
          lastSavedVolRef.current = volumeRef.current;
          onVolumeChange(volumeRef.current);
        }
      }
      api.stopCaptions().catch(() => {});
      // Suspend (do NOT close!) WeakMap-cached AudioContext to save CPU while avoiding StrictMode silence
      if (audioCtxRef.current?.state === "running") {
        audioCtxRef.current.suspend().catch(() => {});
      }
      audioCtxRef.current = null;
      mediaSourceRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (mediaRetryTimerRef.current) window.clearTimeout(mediaRetryTimerRef.current);
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
      if (volSaveTimerRef.current) window.clearTimeout(volSaveTimerRef.current);
      if (cueClearTimerRef.current) window.clearTimeout(cueClearTimerRef.current);
      if (subSyncTimerRef.current) window.clearTimeout(subSyncTimerRef.current);
      if (boundCueTrackRef.current) {
        try {
          boundCueTrackRef.current.track.removeEventListener("cuechange", boundCueTrackRef.current.handler);
        } catch {}
        boundCueTrackRef.current = null;
      }
    };
  }, []);

  // Prevent stuck HUD hover state and orphan popovers when entering Mini PiP
  useEffect(() => {
    hoveringHudRef.current = false;
    if (isPip) {
      setShowAudioMenu(false);
      setShowSubMenu(false);
      setShowSleepMenu(false);
      setShowMomentsMenu(false);
    }
  }, [isPip]);

  // Sync fullscreen state with OS window events
  useEffect(() => {
    const win = getCurrentWindow();
    const sync = () => {
      win.isFullscreen().then(setIsFullscreen).catch(() => {});
    };
    window.addEventListener("resize", sync);
    sync();
    return () => window.removeEventListener("resize", sync);
  }, []);

  useEffect(() => {
    onWatchActiveChange(!pausedByUser);
    return () => onWatchActiveChange(false);
  }, [pausedByUser, onWatchActiveChange]);

  // Live Sleep Timer countdown (supports 15/30/45/60/90m + "end" of current show)
  useEffect(() => {
    if (sleepEndsAt === null) {
      setSleepRemainingSec(0);
      return;
    }
    const tick = () => {
      const remMs = sleepEndsAt - Date.now();
      if (remMs <= 0) {
        videoRef.current?.pause();
        setPausedByUser(true);
        setSleepPreset(0);
        setSleepEndsAt(null);
        setSleepRemainingSec(0);
        onBanner("Sleep timer ended — goodnight");
        onBack();
        return;
      }
      setSleepRemainingSec(Math.ceil(remMs / 1000));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepEndsAt, onBanner, onBack]);

  // Load DVR moment bookmarks whenever playing a recording
  useEffect(() => {
    setShowMomentsMenu(false);
    if (!recording) {
      setBookmarks([]);
      return;
    }
    let cancelled = false;
    api
      .getDvrBookmarks(recording.id)
      .then((list) => {
        if (cancelled) return;
        const sorted = [...(list || [])].sort((a, b) => a.positionMs - b.positionMs);
        setBookmarks(sorted);
        onBookmarksChangedRef.current?.(recording.id, sorted);
      })
      .catch(() => {
        if (!cancelled) setBookmarks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [recording?.id]);

  const anyMenuOpen = showAudioMenu || showSubMenu || showSleepMenu || showMomentsMenu;

  const scheduleHudHide = React.useCallback(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (!hoveringHudRef.current && !anyMenuOpen && !pausedByUser) {
        setHudVisible(false);
      }
    }, 3200);
  }, [anyMenuOpen, pausedByUser]);

  const showHud = React.useCallback(() => {
    setHudVisible(true);
    scheduleHudHide();
  }, [scheduleHudHide]);

  // Restart hide timer when popovers close
  useEffect(() => {
    if (!anyMenuOpen && !pausedByUser) {
      scheduleHudHide();
    }
  }, [anyMenuOpen, pausedByUser, scheduleHudHide]);

  const advanceFailover = React.useCallback(() => {
    const nextIdx = stages.findIndex((_, i) => !triedIndicesRef.current.has(i));
    if (nextIdx >= 0) {
      triedIndicesRef.current.add(nextIdx);
      setStageIndex(nextIdx);
    } else {
      setFailed(true);
      setIsBuffering(false);
    }
  }, [stages]);

  const clearEmbeddedCue = React.useCallback(() => {
    if (cueClearTimerRef.current) {
      window.clearTimeout(cueClearTimerRef.current);
      cueClearTimerRef.current = null;
    }
    setEmbeddedCueText("");
  }, []);

  const unbindCueListener = React.useCallback(() => {
    const bound = boundCueTrackRef.current;
    if (bound) {
      try {
        bound.track.removeEventListener("cuechange", bound.handler);
      } catch {}
      boundCueTrackRef.current = null;
    }
  }, []);

  const updateCueFromTrack = React.useCallback((track: TextTrack) => {
    const text = extractActiveCueText(track);
    if (cueClearTimerRef.current) {
      window.clearTimeout(cueClearTimerRef.current);
      cueClearTimerRef.current = null;
    }
    setEmbeddedCueText(text);
    if (text && !videoRef.current?.paused) {
      // Watchdog ensures a live cue with a missing/bogus endTime can NEVER stay stuck on screen
      cueClearTimerRef.current = window.setTimeout(() => {
        setEmbeddedCueText("");
        cueClearTimerRef.current = null;
      }, EMBEDDED_CUE_MAX_HOLD_MS);
    }
  }, []);

  const bindCueListener = React.useCallback(
    (track: TextTrack) => {
      if (boundCueTrackRef.current?.track !== track) {
        unbindCueListener();
        const handler = () => updateCueFromTrack(track);
        track.addEventListener("cuechange", handler);
        boundCueTrackRef.current = { track, handler };
      }
      updateCueFromTrack(track);
    },
    [unbindCueListener, updateCueFromTrack]
  );

  const syncNativeTextTracks = React.useCallback(() => {
    const video = videoRef.current;
    const hls = hlsRef.current;
    if (hls) {
      hls.subtitleDisplay = false;
    }
    if (!video || !video.textTracks) return;
    const sel = selectedSubRef.current;
    const tt = video.textTracks;

    if (sel.source === "none") {
      if (hls && hls.subtitleTrack !== -1) {
        hls.subtitleTrack = -1;
      }
      for (let i = 0; i < tt.length; i++) {
        const track = tt[i];
        if (isSubOrCaptionTrack(track) && track.mode !== "disabled") {
          track.mode = "disabled";
        }
      }
      unbindCueListener();
      clearEmbeddedCue();
      return;
    }

    let target: TextTrack | null = null;
    if (sel.source === "native") {
      const candidate = tt[sel.id];
      if (candidate && isSubOrCaptionTrack(candidate)) {
        target = candidate;
      }
    } else if (sel.source === "hls" && hls) {
      const meta = hls.subtitleTracks?.[sel.id];
      const wantName = (meta?.name || "").trim().toLowerCase();
      const wantLang = (meta?.lang || "").trim().toLowerCase();
      for (let i = 0; i < tt.length; i++) {
        const track = tt[i];
        if (!isSubOrCaptionTrack(track)) continue;
        const tLabel = (track.label || "").trim().toLowerCase();
        const tLang = (track.language || "").trim().toLowerCase();
        if (wantName && tLabel === wantName && (!wantLang || tLang === wantLang)) {
          target = track;
          break;
        }
        if (!target && wantName && tLabel === wantName) {
          target = track;
        }
        if (!target && !wantName && wantLang && tLang === wantLang) {
          target = track;
        }
      }
    }

    for (let i = 0; i < tt.length; i++) {
      const track = tt[i];
      if (!isSubOrCaptionTrack(track)) continue;
      // Keep selected track "hidden" (never "showing") so native black-box cues never render while cuechange fires!
      const desired: TextTrackMode = track === target ? "hidden" : "disabled";
      if (track.mode !== desired) {
        track.mode = desired;
      }
    }

    if (target) {
      bindCueListener(target);
    } else {
      unbindCueListener();
      clearEmbeddedCue();
    }
  }, [bindCueListener, unbindCueListener, clearEmbeddedCue]);

  const refreshTracks = React.useCallback(
    (sourceUrl?: string) => {
      const hls = hlsRef.current;
      const video = videoRef.current;
      if (!hls && !video) {
        setAudioTracks([]);
        setSubTracks([]);
        return;
      }
      const refUrl = sourceUrl || activeStreamUrlRef.current;
      const aTracks = (hls?.audioTracks || []).map((t, idx) => ({
        id: idx,
        name: normalizeAudioTrackLabel(channel.id, t.lang, t.name, refUrl),
        selected: idx === hls?.audioTrack,
      }));
      setAudioTracks(aTracks);

      const sel = selectedSubRef.current;
      const hlsSubs = hls?.subtitleTracks || [];
      const hlsLabels = new Set(
        hlsSubs.map((t) => (t.name || "").trim().toLowerCase()).filter(Boolean)
      );
      const hlsLangs = new Set(
        hlsSubs.map((t) => (t.lang || "").trim().toLowerCase()).filter(Boolean)
      );
      const list: { id: number; source: "none" | "hls" | "native"; name: string; selected: boolean }[] = [];
      hlsSubs.forEach((t, idx) => {
        list.push({
          id: idx,
          source: "hls",
          name: t.name || t.lang?.toUpperCase() || `Subtitle ${idx + 1}`,
          selected: sel.source === "hls" && sel.id === idx,
        });
      });
      if (video?.textTracks) {
        for (let i = 0; i < video.textTracks.length; i++) {
          const track = video.textTracks[i];
          if (!isSubOrCaptionTrack(track)) continue;
          const lbl = (track.label || "").trim().toLowerCase();
          const lang = (track.language || "").trim().toLowerCase();
          if ((lbl && hlsLabels.has(lbl)) || (!lbl && lang && hlsLangs.has(lang))) continue;
          list.push({
            id: i,
            source: "native",
            name: formatNativeTrackLabel(track, i),
            selected: sel.source === "native" && sel.id === i,
          });
        }
      }
      setSubTracks(
        list.length > 0
          ? [{ id: -1, source: "none", name: "Off", selected: sel.source === "none" }, ...list]
          : []
      );
    },
    [channel.id]
  );

  const selectSubtitleTrack = React.useCallback(
    (sel: SubtitleSelection) => {
      selectedSubRef.current = sel;
      if (subSyncTimerRef.current) {
        window.clearTimeout(subSyncTimerRef.current);
        subSyncTimerRef.current = null;
      }
      const hls = hlsRef.current;
      if (hls) {
        hls.subtitleDisplay = false;
        hls.subtitleTrack = sel.source === "hls" ? sel.id : -1;
      }
      syncNativeTextTracks();
      refreshTracks();
      if (sel.source === "hls") {
        // hls.js attaches the DOM <track> node asynchronously after subtitleTrack assignment
        subSyncTimerRef.current = window.setTimeout(() => {
          subSyncTimerRef.current = null;
          syncNativeTextTracks();
        }, 100);
      }
    },
    [syncNativeTextTracks, refreshTracks]
  );

  // Guard video.textTracks continuously against hls.js/CEA-608 auto-enabling native black-box cues
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !video.textTracks) return;
    const tt = video.textTracks;
    const handleAdd = () => {
      syncNativeTextTracks();
      refreshTracks();
      setSubtitleTracksRev((n) => n + 1);
    };
    const handleChange = () => {
      syncNativeTextTracks();
    };
    tt.addEventListener("addtrack", handleAdd);
    tt.addEventListener("change", handleChange);
    return () => {
      tt.removeEventListener("addtrack", handleAdd);
      tt.removeEventListener("change", handleChange);
    };
  }, [syncNativeTextTracks, refreshTracks]);

  // Auto-CC on Mute: keep transient mute-triggered AI captions OUT of settings.json, respect manual override, wait for HLS/native tracks
  useEffect(() => {
    if (!settings.autoCcOnMute) {
      if (autoCcFromMuteRef.current) {
        if (autoCcKindRef.current === "embedded") {
          selectSubtitleTrack(SUBTITLE_NONE);
        }
        setAutoAiCaptionsActive(false);
        autoCcFromMuteRef.current = false;
        autoCcKindRef.current = null;
      }
      userOverrodeMuteCcRef.current = false;
      return;
    }
    const isEffectivelyMuted = muted || volume <= 0.001;
    let cancelled = false;

    if (isEffectivelyMuted) {
      if (userOverrodeMuteCcRef.current) return;
      const hls = hlsRef.current;
      const video = videoRef.current;
      const hasEmbeddedActive = selectedSubRef.current.source !== "none";
      if (hasEmbeddedActive || aiCaptionsOnRef.current || autoCcFromMuteRef.current) {
        return;
      }
      if (hls && (hls.subtitleTracks?.length ?? 0) > 0) {
        selectSubtitleTrack({ source: "hls", id: 0 });
        autoCcFromMuteRef.current = true;
        autoCcKindRef.current = "embedded";
        showFeedback("Auto-CC on (muted)");
      } else {
        let nativeIdx = -1;
        if (video?.textTracks) {
          for (let i = 0; i < video.textTracks.length; i++) {
            if (isSubOrCaptionTrack(video.textTracks[i])) {
              nativeIdx = i;
              break;
            }
          }
        }
        if (nativeIdx >= 0 && subtitleTracksRev > 0) {
          selectSubtitleTrack({ source: "native", id: nativeIdx });
          autoCcFromMuteRef.current = true;
          autoCcKindRef.current = "embedded";
          showFeedback("Auto-CC on (muted)");
        } else if (!hls || subtitleTracksRev > 0) {
          api
            .isCaptionsAvailable()
            .then((avail) => {
              if (cancelled || !avail) return;
              if (userOverrodeMuteCcRef.current) return;
              if (!(mutedRef.current || volumeRef.current <= 0.001)) return;
              if (aiCaptionsOnRef.current || autoCcFromMuteRef.current) return;
              if (selectedSubRef.current.source !== "none") return;
              autoCcFromMuteRef.current = true;
              autoCcKindRef.current = "ai";
              setAutoAiCaptionsActive(true);
              showFeedback("Auto AI Captions on (muted)");
            })
            .catch(() => {});
        }
      }
    } else {
      userOverrodeMuteCcRef.current = false;
      if (autoCcFromMuteRef.current) {
        if (autoCcKindRef.current === "embedded") {
          selectSubtitleTrack(SUBTITLE_NONE);
        } else if (autoCcKindRef.current === "ai") {
          setAutoAiCaptionsActive(false);
        }
        autoCcFromMuteRef.current = false;
        autoCcKindRef.current = null;
      }
    }

    return () => {
      cancelled = true;
    };
  }, [
    settings.autoCcOnMute,
    muted,
    volume,
    subtitleTracksRev,
    channel.id,
    recording?.id,
    selectSubtitleTrack,
    showFeedback,
  ]);

  const applySleepPreset = React.useCallback(
    (preset: SleepPreset) => {
      if (preset === 0) {
        setSleepPreset(0);
        setSleepEndsAt(null);
        setSleepRemainingSec(0);
        onBanner("Sleep timer off");
        showFeedback("Sleep timer off");
        return;
      }
      if (preset === "end") {
        const endEpoch = !recording ? schedule?.current?.endEpoch ?? 0 : 0;
        const remMs = endEpoch - Date.now();
        if (remMs <= 5_000) {
          onBanner("No active show end time available");
          showFeedback("End of show unavailable");
          return;
        }
        setSleepPreset("end");
        setSleepEndsAt(endEpoch);
        setSleepRemainingSec(Math.ceil(remMs / 1000));
        onBanner(`Sleep timer: End of show (${formatDurationShort(remMs / 1000)})`);
        showFeedback(`Sleep: End of show`);
        return;
      }
      const endEpoch = Date.now() + preset * 60_000;
      setSleepPreset(preset);
      setSleepEndsAt(endEpoch);
      setSleepRemainingSec(preset * 60);
      onBanner(`Sleep timer set: ${preset}m`);
      showFeedback(`Sleep: ${preset}m`);
    },
    [recording, schedule, onBanner, showFeedback]
  );

  const cycleSleepPreset = React.useCallback(() => {
    const idx = SLEEP_PRESETS.indexOf(sleepPreset);
    let next = SLEEP_PRESETS[(idx + 1) % SLEEP_PRESETS.length];
    if (next === "end") {
      const endEpoch = !recording ? schedule?.current?.endEpoch ?? 0 : 0;
      if (endEpoch - Date.now() <= 5_000) {
        next = 0;
      }
    }
    applySleepPreset(next);
    showHud();
  }, [sleepPreset, recording, schedule, applySleepPreset, showHud]);

  const cycleDspMode = React.useCallback(() => {
    const idx = DSP_CYCLE_ORDER.indexOf(dspMode);
    const next = DSP_CYCLE_ORDER[(idx + 1) % DSP_CYCLE_ORDER.length];
    setLocalDspMode(next);
    onDspModeChange?.(next);
    resumeAudioIfSuspended();
    showFeedback(`Audio: ${getDspLabel(next)}`);
    showHud();
  }, [dspMode, onDspModeChange, resumeAudioIfSuspended, showFeedback, showHud]);

  const toggleAudioOnly = React.useCallback(() => {
    setAudioOnly((prev) => {
      const next = !prev;
      showFeedback(next ? "Audio-Only Mode (lowest bandwidth)" : "Picture restored");
      return next;
    });
    showHud();
  }, [showFeedback, showHud]);

  const addMomentBookmark = React.useCallback(async () => {
    if (!recording || !videoRef.current) return;
    const posSec = Math.max(0, videoRef.current.currentTime || 0);
    const posMs = Math.round(posSec * 1000);
    const label = `Moment @ ${formatDurationShort(posSec)}`;
    try {
      const updated = await api.addDvrBookmark(recording.id, posMs, label);
      const sorted = [...(updated || [])].sort((a, b) => a.positionMs - b.positionMs);
      setBookmarks(sorted);
      onBookmarksChangedRef.current?.(recording.id, sorted);
      showFeedback(`Saved: ${label}`);
      showHud();
    } catch (e: any) {
      onBanner(`Could not save bookmark: ${e?.message || e}`);
    }
  }, [recording, showFeedback, showHud, onBanner]);

  const removeMomentBookmark = React.useCallback(
    async (bookmarkId: string) => {
      if (!recording) return;
      try {
        const updated = await api.removeDvrBookmark(recording.id, bookmarkId);
        const sorted = [...(updated || [])].sort((a, b) => a.positionMs - b.positionMs);
        setBookmarks(sorted);
        onBookmarksChangedRef.current?.(recording.id, sorted);
        showFeedback("Bookmark removed");
      } catch (e: any) {
        onBanner(`Could not remove bookmark: ${e?.message || e}`);
      }
    },
    [recording, showFeedback, onBanner]
  );

  const loadSource = React.useCallback(
    (srcUrl: string, label: string, isLocalDvr = false, seekToEnd = false) => {
      const video = videoRef.current;
      if (!video) return;

      if (mediaRetryTimerRef.current) {
        window.clearTimeout(mediaRetryTimerRef.current);
        mediaRetryTimerRef.current = null;
      }
      if (subSyncTimerRef.current) {
        window.clearTimeout(subSyncTimerRef.current);
        subSyncTimerRef.current = null;
      }
      mediaRecoverAttemptsRef.current = 0;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      unbindCueListener();
      clearEmbeddedCue();
      if (video.textTracks) {
        for (let i = 0; i < video.textTracks.length; i++) {
          const track = video.textTracks[i];
          if (isSubOrCaptionTrack(track) && track.mode !== "disabled") {
            track.mode = "disabled";
          }
        }
      }

      const myToken = ++sessionTokenRef.current;
      activeStreamUrlRef.current = srcUrl;
      setActiveStreamUrl(srcUrl);
      setStageLabel(label);
      setIsBuffering(true);
      setFailed(false);
      setCurrentTime(0);
      setDuration(0);
      setAudioTracks([]);
      setSubTracks([]);

      if (isLocalDvr || srcUrl.includes("/remux?")) {
        video.src = srcUrl;
        video.load();
        video.play().catch(() => {});
        return;
      }

      // Close any prior direct/remux HTTP stream immediately so FFmpeg exits and frees its permit
      if (video.getAttribute("src")) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }

      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          maxBufferLength: 18,
          maxMaxBufferLength: 36,
          backBufferLength: 60,
          startLevel: -1,
          startPosition: seekToEnd ? 0 : -1,
          abrEwmaDefaultEstimate: 600_000,
          startFragPrefetch: true,
          liveSyncDurationCount: 2,
          liveMaxLatencyDurationCount: 6,
          manifestLoadingTimeOut: 5000,
          manifestLoadingMaxRetry: 1,
          levelLoadingTimeOut: 5000,
          fragLoadingTimeOut: 7000,
          capLevelToPlayerSize: false,
        });
        hlsRef.current = hls;
        // Disable native Chromium black-box subtitle display — we render unified Cinema pills in React
        hls.subtitleDisplay = false;
        if (selectedSubRef.current.source === "none") {
          hls.subtitleTrack = -1;
        }
        hls.loadSource(srcUrl);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (myToken !== sessionTokenRef.current) return;
          setIsBuffering(false);
          applyHlsQualityCap(hls, dataSaverHeightRef.current, audioOnlyRef.current);
          hls.subtitleDisplay = false;
          syncNativeTextTracks();
          refreshTracks(srcUrl);
          setSubtitleTracksRev((n) => n + 1);
          // Rank Hindi > English explicitly after Broadpeak PID normalization
          const ranked = hls.audioTracks
            .map((t, idx) => {
              const name = normalizeAudioTrackLabel(channel.id, t.lang, t.name, srcUrl).toLowerCase();
              const score = name.startsWith("hindi") ? 2 : name.startsWith("english") ? 1 : 0;
              return { idx, score };
            })
            .sort((a, b) => b.score - a.score);
          if (ranked[0] && ranked[0].score > 0 && hls.audioTrack !== ranked[0].idx) {
            hls.audioTrack = ranked[0].idx;
          }
          if (seekToEnd && Number.isFinite(video.duration)) {
            video.currentTime = 0;
          }
          video.play().catch(() => {});
        });
        hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => {
          if (myToken !== sessionTokenRef.current) return;
          refreshTracks(srcUrl);
        });
        hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => {
          if (myToken !== sessionTokenRef.current) return;
          hls.subtitleDisplay = false;
          syncNativeTextTracks();
          refreshTracks(srcUrl);
          setSubtitleTracksRev((n) => n + 1);
        });
        hls.on(Hls.Events.SUBTITLE_TRACK_SWITCH, () => {
          if (myToken !== sessionTokenRef.current) return;
          hls.subtitleDisplay = false;
          syncNativeTextTracks();
          refreshTracks(srcUrl);
        });
        hls.on(Hls.Events.SUBTITLE_TRACKS_CLEARED, () => {
          if (myToken !== sessionTokenRef.current) return;
          unbindCueListener();
          clearEmbeddedCue();
          refreshTracks(srcUrl);
        });
        hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, () => {
          if (myToken !== sessionTokenRef.current) return;
          refreshTracks(srcUrl);
        });
        hls.on(Hls.Events.LEVEL_SWITCHED, (_, data) => {
          if (myToken !== sessionTokenRef.current) return;
          const lvl = hls.levels[data.level];
          if (lvl?.height) {
            setStageLabel(lvl.height >= 2000 ? "4K UHD" : `${lvl.height}p HD`);
          }
        });
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (myToken !== sessionTokenRef.current || !data.fatal) return;
          // Timeshift buffer may need ~2s for FFmpeg to emit the first 4s HLS segment
          if (srcUrl.includes("/timeshift/")) {
            if (timeshiftRetriesRef.current < 3) {
              timeshiftRetriesRef.current += 1;
              mediaRetryTimerRef.current = window.setTimeout(() => {
                if (myToken === sessionTokenRef.current) {
                  hls.loadSource(srcUrl);
                }
              }, 1200);
              return;
            }
            timeshiftRetriesRef.current = 0;
            setIsTimeshifting(false);
            api.stopTimeshift().catch(() => {});
            onBanner("Live Pause buffer unavailable — resuming live");
            triedIndicesRef.current = new Set([0]);
            setStageIndex(0);
            if (stages[0]) loadSource(stages[0].url, stages[0].label, false);
            return;
          }
          const isCodecErr =
            data.details === "manifestIncompatibleCodecsError" ||
            data.details === "bufferAddCodecError";
          if (isCodecErr) {
            const remuxIdx = stages.findIndex((s) => s.isRemux);
            if (remuxIdx >= 0 && !triedIndicesRef.current.has(remuxIdx)) {
              triedIndicesRef.current.add(remuxIdx);
              setStageIndex(remuxIdx);
              return;
            }
          }
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            mediaRecoverAttemptsRef.current += 1;
            if (mediaRecoverAttemptsRef.current > 2) {
              advanceFailover();
              return;
            }
            hls.recoverMediaError();
            if (mediaRetryTimerRef.current) window.clearTimeout(mediaRetryTimerRef.current);
            mediaRetryTimerRef.current = window.setTimeout(() => {
              mediaRetryTimerRef.current = null;
              if (myToken === sessionTokenRef.current && video.readyState === 0) {
                advanceFailover();
              }
            }, 1500);
          } else {
            advanceFailover();
          }
        });
      } else {
        video.src = srcUrl;
        video.load();
        video.play().catch(() => {});
      }
    },
    [channel.id, refreshTracks, syncNativeTextTracks, unbindCueListener, clearEmbeddedCue, stages, advanceFailover]
  );

  // Reset cleanly on channel / recording change (show transient zap pill!)
  useEffect(() => {
    stageChannelIdRef.current = channel.id;
    triedIndicesRef.current = new Set([0]);
    pauseEpochRef.current = 0;
    timeshiftRetriesRef.current = 0;
    setStageIndex(0);
    setPausedByUser(false);
    setIsTimeshifting(false);
    setPausedSec(0);
    setShowAudioMenu(false);
    setShowSubMenu(false);
    setShowSleepMenu(false);
    setShowMomentsMenu(false);
    setSubtitleTracksRev(0);
    selectedSubRef.current = SUBTITLE_NONE;
    unbindCueListener();
    clearEmbeddedCue();
    userOverrodeMuteCcRef.current = false;
    autoCcFromMuteRef.current = false;
    autoCcKindRef.current = null;
    setAutoAiCaptionsActive(false);
    if (sleepPreset === "end") {
      setSleepPreset(0);
      setSleepEndsAt(null);
      setSleepRemainingSec(0);
    }
    api.stopTimeshift().catch(() => {});

    if (recording) {
      lastLoadedStageKeyRef.current = `rec:${recording.id}`;
      const pBase = getProxyBase(proxyPort, proxyToken);
      loadSource(
        `${pBase}/dvr/${encodeURIComponent(recording.id)}`,
        "Saved Recording",
        true
      );
    } else if (stages[0]) {
      lastLoadedStageKeyRef.current = `${channel.id}:0`;
      const idxNum = channels.findIndex((c) => c.id === channel.id) + 1;
      showFeedback(`#${idxNum || channel.id} · ${channel.name}`, 1600);
      loadSource(stages[0].url, stages[0].label, false);
    }
    showHud();
    return () => {
      sessionTokenRef.current++;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      unbindCueListener();
      clearEmbeddedCue();
      if (subSyncTimerRef.current) {
        window.clearTimeout(subSyncTimerRef.current);
        subSyncTimerRef.current = null;
      }
      const v = videoRef.current;
      if (v?.textTracks) {
        for (let i = 0; i < v.textTracks.length; i++) {
          const track = v.textTracks[i];
          if (isSubOrCaptionTrack(track) && track.mode !== "disabled") {
            track.mode = "disabled";
          }
        }
      }
      if (v && v.getAttribute("src")) {
        v.pause();
        v.removeAttribute("src");
        v.load();
      }
      api.stopTimeshift().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel.id, recording?.id]);

  // Run subsequent failover stage ONLY ONCE per (channel, stageIndex) — never clobbers timeshift!
  useEffect(() => {
    if (recording || stageIndex === 0 || stageChannelIdRef.current !== channel.id) return;
    const key = `${channel.id}:${stageIndex}`;
    if (lastLoadedStageKeyRef.current === key) return;
    lastLoadedStageKeyRef.current = key;
    const next = stages[stageIndex];
    if (!next) {
      setFailed(true);
      setIsBuffering(false);
      return;
    }
    selectedSubRef.current = SUBTITLE_NONE;
    loadSource(next.url, next.label, false);
  }, [stageIndex, stages, recording, channel.id, loadSource]);

  useEffect(() => {
    if (!pausedByUser || recording) return;
    const id = window.setInterval(() => {
      setPausedSec(Math.floor((Date.now() - pauseEpochRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [pausedByUser, recording]);

  const getActiveUpstreamUrl = React.useCallback(() => {
    try {
      if (activeStreamUrl.startsWith(`http://127.0.0.1:${proxyPort}/`)) {
        const parsed = new URL(activeStreamUrl);
        const raw = parsed.searchParams.get("url");
        if (raw && raw.startsWith("http")) return raw;
      } else if (activeStreamUrl.startsWith("http")) {
        return activeStreamUrl;
      }
    } catch {}
    return channel.streamUrl;
  }, [activeStreamUrl, proxyPort, channel.streamUrl]);

  const togglePlayPause = React.useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    resumeAudioIfSuspended();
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
      video.pause();
      setPausedByUser(true);
      setHudVisible(true);
      // Do NOT wipe existing timeshift buffer if user pauses while already watching timeshift!
      if (!isTimeshifting) {
        pauseEpochRef.current = Date.now();
        setPausedSec(0);
        api.startTimeshift(getActiveUpstreamUrl()).catch(() => {});
      }
    } else {
      const hasValidPause = pausedByUser && pauseEpochRef.current > 0;
      const elapsedMs = hasValidPause ? Date.now() - pauseEpochRef.current : 0;
      setPausedByUser(false);
      if (isTimeshifting) {
        video.play().catch(() => {});
      } else if (!hasValidPause || elapsedMs <= 15_000) {
        pauseEpochRef.current = 0;
        api.stopTimeshift().catch(() => {});
        video.play().catch(() => {});
      } else {
        timeshiftRetriesRef.current = 0;
        setIsTimeshifting(true);
        const pBase = getProxyBase(proxyPort, proxyToken);
        loadSource(`${pBase}/timeshift/live.m3u8`, "Timeshift 30m", false, true);
        onBanner("Resumed from pause (30m Live Pause buffer)");
      }
      showHud();
    }
  }, [recording, pausedByUser, isTimeshifting, getActiveUpstreamUrl, proxyPort, proxyToken, loadSource, onBanner, showHud, resumeAudioIfSuspended]);

  const jumpToLive = React.useCallback(() => {
    pauseEpochRef.current = 0;
    timeshiftRetriesRef.current = 0;
    setPausedByUser(false);
    setIsTimeshifting(false);
    setPausedSec(0);
    api.stopTimeshift().catch(() => {});
    if (recording) {
      onBack();
      return;
    }
    triedIndicesRef.current = new Set([0]);
    setStageIndex(0);
    if (stages[0]) loadSource(stages[0].url, stages[0].label, false);
    onBanner("Synced to Live");
    showHud();
  }, [recording, stages, loadSource, onBack, onBanner, showHud]);

  const toggleFullscreen = React.useCallback(async () => {
    try {
      const win = getCurrentWindow();
      const cur = await win.isFullscreen();
      await win.setFullscreen(!cur);
      setIsFullscreen(!cur);
    } catch {}
  }, []);

  // Full PC Keyboard Controls inside Player (strictly respects modals, modifiers & text inputs!)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (modalOpen) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) {
        return;
      }
      const key = e.key.toLowerCase();
      resumeAudioIfSuspended();
      if (e.key === " " || key === "k") {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === "ArrowUp" && !recording) {
        e.preventDefault();
        onZap(-1);
      } else if (e.key === "ArrowDown" && !recording) {
        e.preventDefault();
        onZap(1);
      } else if (e.key === "ArrowLeft" && videoRef.current) {
        if (Number.isFinite(duration) && duration > 0 && (recording || isTimeshifting)) {
          videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 10);
          showFeedback("−10s");
        }
        showHud();
      } else if (e.key === "ArrowRight" && videoRef.current) {
        if (Number.isFinite(duration) && duration > 0 && (recording || isTimeshifting)) {
          videoRef.current.currentTime = Math.min(duration, videoRef.current.currentTime + 10);
          showFeedback("+10s");
        }
        showHud();
      } else if (key === "f") {
        if (!isPip) toggleFullscreen();
      } else if (key === "m") {
        const nextMuted = !muted;
        setMuted(nextMuted);
        if (!nextMuted && volume <= 0.001) {
          applyVolume(0.2, false);
          showFeedback("Volume 20%");
        } else {
          showFeedback(nextMuted ? "Muted" : `Volume ${Math.round(volume * 100)}%`);
        }
        showHud();
      } else if (key === "d") {
        cycleDspMode();
      } else if (key === "z") {
        cycleSleepPreset();
      } else if (key === "a") {
        toggleAudioOnly();
      } else if (key === "b" && recording) {
        addMomentBookmark();
      } else if (key === "r" && !recording) {
        const curTitle = schedule?.current?.title;
        onToggleRecord(
          curTitle && !isGenericShowTitle(curTitle, channel.name) ? curTitle : channel.name,
          getActiveUpstreamUrl()
        );
      } else if (key === "g") {
        onOpenGuide();
      } else if (key === "c") {
        onOpenChannels();
      } else if (key === "p") {
        onTogglePip();
      } else if (key === "v") {
        userOverrodeMuteCcRef.current = true;
        autoCcFromMuteRef.current = false;
        autoCcKindRef.current = null;
        setAutoAiCaptionsActive(false);
        const next = !aiCaptionsOn;
        onCaptionPrefsChange(next);
        showFeedback(next ? `AI Captions On (${captionModel})` : "AI Captions Off");
        showHud();
      } else if (e.key === "Escape") {
        if (anyMenuOpen) {
          setShowAudioMenu(false);
          setShowSubMenu(false);
          setShowSleepMenu(false);
          setShowMomentsMenu(false);
        } else if (isPip) {
          onTogglePip();
        } else if (isFullscreen) {
          toggleFullscreen();
        } else {
          onBack();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    modalOpen,
    resumeAudioIfSuspended,
    togglePlayPause,
    toggleFullscreen,
    onZap,
    cycleDspMode,
    cycleSleepPreset,
    toggleAudioOnly,
    addMomentBookmark,
    onToggleRecord,
    getActiveUpstreamUrl,
    onOpenGuide,
    onOpenChannels,
    onOpenShortcuts,
    onTogglePip,
    aiCaptionsOn,
    captionModel,
    onCaptionPrefsChange,
    onBack,
    isPip,
    isFullscreen,
    anyMenuOpen,
    duration,
    isTimeshifting,
    recording,
    schedule,
    channel.name,
    volume,
    muted,
    applyVolume,
    showFeedback,
    showHud,
  ]);

  const curShow = schedule?.current || null;
  const hasRealShow = curShow && !isGenericShowTitle(curShow.title, channel.name);
  const isFav = settings.favoriteChannelIds.includes(channel.id);
  const hasShowEndTime = Boolean(!recording && curShow?.endEpoch && curShow.endEpoch - Date.now() > 5_000);

  return (
    <div
      className="dark-hud-scope fixed inset-0 bg-black z-40 overflow-hidden select-none text-white"
      onMouseMove={showHud}
      onWheel={(e) => {
        if (modalOpen) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest("button, [role='menu'], .player-popover")) return;
        resumeAudioIfSuspended();
        const delta = e.deltaY < 0 ? 0.05 : -0.05;
        applyVolume(volume + delta, true);
        showHud();
      }}
    >
      {/* Video surface with CORS-clean Web Audio capture & native error failover */}
      <video
        ref={videoRef}
        crossOrigin="anonymous"
        className={`w-full h-full bg-black transition-opacity duration-300 ${ASPECT_MODES[aspectIdx]} ${
          audioOnly ? "opacity-0 pointer-events-none" : "opacity-100"
        }`}
        autoPlay
        playsInline
        onDoubleClick={() => {
          if (!isPip) toggleFullscreen();
        }}
        onClick={() => {
          resumeAudioIfSuspended();
          if (anyMenuOpen) {
            setShowAudioMenu(false);
            setShowSubMenu(false);
            setShowSleepMenu(false);
            setShowMomentsMenu(false);
          } else {
            togglePlayPause();
          }
        }}
        onPlaying={() => {
          resumeAudioIfSuspended();
          setIsPlaying(true);
          setIsBuffering(false);
          setFailed(false);
        }}
        onPause={() => {
          setIsPlaying(false);
          pcmAccumRef.current = [];
          if (cueClearTimerRef.current) {
            window.clearTimeout(cueClearTimerRef.current);
            cueClearTimerRef.current = null;
          }
        }}
        onWaiting={() => setIsBuffering(true)}
        onError={(e) => {
          // When hls.js is active, defer to Hls.Events.ERROR so retries/codec-remux run properly!
          if (hlsRef.current) return;
          if (!e.currentTarget.getAttribute("src")) return;
          if (recording) {
            setFailed(true);
            setIsBuffering(false);
          } else {
            advanceFailover();
          }
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          setCurrentTime(v.currentTime || 0);
          if (Number.isFinite(v.duration) && v.duration > 0) {
            setDuration(v.duration);
          } else if (isTimeshifting && v.seekable && v.seekable.length > 0) {
            const end = v.seekable.end(v.seekable.length - 1);
            const start = v.seekable.start(0);
            setDuration(Math.max(0, end - start));
          } else {
            setDuration(0);
          }
        }}
        onEnded={() => {
          if (recording) onRecordingEnded(recording);
        }}
      />

      {/* Calm Dark Ambient Audio-Only Mode Overlay */}
      {audioOnly && (
        <div
          className="fixed inset-0 z-10 flex flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_42%,rgba(45,45,62,0.72)_0%,rgba(12,12,16,0.96)_58%,#060608_100%)] text-white px-6 text-center"
          onClick={() => {
            resumeAudioIfSuspended();
            if (anyMenuOpen) {
              setShowAudioMenu(false);
              setShowSubMenu(false);
              setShowSleepMenu(false);
              setShowMomentsMenu(false);
            } else {
              togglePlayPause();
            }
          }}
        >
          {/* Ambient glow ring */}
          <div className="relative flex items-center justify-center mb-5">
            <div
              className={`absolute w-40 h-40 rounded-full bg-white/[0.06] blur-2xl transition-opacity duration-500 ${
                isPlaying && !pausedByUser ? "opacity-100 animate-pulse" : "opacity-30"
              }`}
            />
            <div className="relative p-3 rounded-3xl bg-white/[0.06] border border-white/[0.12] shadow-2xl">
              <ChannelLogo channel={channel} size={isPip ? 48 : 84} />
            </div>
          </div>

          <h2 className={`${isPip ? "text-[14px]" : "text-[24px]"} font-bold text-white max-w-lg truncate`}>
            {recording ? recording.showTitle : channel.name}
          </h2>
          {!isPip && (
            <p className="mt-1 text-[14px] text-white/70 max-w-md truncate">
              {recording
                ? `${recording.channelName} · ${formatDurationShort(recording.durationSec)}`
                : hasRealShow
                  ? curShow!.title
                  : channel.category}
            </p>
          )}

          {/* Subtle animated audio level bars */}
          <div className={`flex items-end justify-center gap-1 ${isPip ? "h-4 mt-2.5" : "h-6 mt-5"}`} aria-hidden="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                style={{
                  animationDelay: `${i * 140}ms`,
                  height: isPlaying && !pausedByUser && !muted ? `${[45, 90, 65, 100, 55][i]}%` : "22%",
                }}
                className={`w-1 rounded-full bg-white/75 transition-all duration-300 ${
                  isPlaying && !pausedByUser && !muted ? "animate-pulse" : "opacity-40"
                }`}
              />
            ))}
          </div>

          {!isPip && (
            <div
              className="mt-6 flex flex-wrap items-center justify-center gap-2.5"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={cycleDspMode}
                title="Cycle Audio DSP (D)"
                className={`h-8 px-3.5 rounded-full text-[12px] font-semibold transition-all hover:bg-white/20 ${HUD_PILL} ${
                  dspMode !== "off" ? "ring-1 ring-white/40" : "text-white/80"
                }`}
              >
                {getDspLabel(dspMode)}
              </button>
              {sleepEndsAt !== null && (
                <button
                  type="button"
                  onClick={() => {
                    showHud();
                    setShowSleepMenu((v) => !v);
                    setShowAudioMenu(false);
                    setShowSubMenu(false);
                    setShowMomentsMenu(false);
                  }}
                  className={`h-8 px-3.5 rounded-full text-[12px] font-semibold text-accent-amber tabular-nums ring-1 ring-accent-amber/50 hover:bg-white/15 transition-all ${HUD_PILL}`}
                >
                  Sleep {formatDurationShort(sleepRemainingSec)}
                </button>
              )}
              <button
                type="button"
                onClick={toggleAudioOnly}
                className="h-8 px-4 rounded-full bg-white text-black text-[12.5px] font-bold hover:bg-white/90 active:scale-95 transition-all shadow-lg"
              >
                Restore Picture (A)
              </button>
            </div>
          )}
        </div>
      )}

      {/* Unified Apple TV+ Cinema Subtitle Overlay (AI English + Embedded Broadcast, zero ugly black boxes!) */}
      {((aiCaptionsOn && (captionConfirmed || captionLive || captionStatus === "loading")) ||
        Boolean(embeddedCueText)) && (
        <div
          className={`pointer-events-none fixed left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2 transition-all duration-150 max-w-[min(82vw,860px)] ${
            isPip ? "bottom-12" : hudVisible ? "bottom-28" : "bottom-9"
          }`}
        >
          {aiCaptionsOn && (captionConfirmed || captionLive || captionStatus === "loading") && (
            <div className="px-4 py-2 rounded-2xl bg-black/[0.74] backdrop-blur-md border border-white/[0.1] shadow-2xl text-center">
              {captionConfirmed || captionLive ? (
                <p
                  className={`font-semibold leading-snug tracking-[0.01em] ${
                    isPip ? "text-[12px]" : "text-[19px]"
                  }`}
                >
                  {captionConfirmed && <span className="text-white">{captionConfirmed}</span>}
                  {captionConfirmed && captionLive && " "}
                  {captionLive && <span className="text-white/75">{captionLive}</span>}
                </p>
              ) : (
                <p className="text-[12.5px] font-medium text-white/75">
                  Warming up {captionModel}{captionDevice === "cuda" ? " · RTX GPU" : ""}…
                </p>
              )}
            </div>
          )}
          {embeddedCueText && (
            <div className="px-4 py-2 rounded-2xl bg-black/[0.74] backdrop-blur-md border border-white/[0.1] shadow-2xl text-center">
              <p
                className={`font-semibold leading-snug tracking-[0.01em] text-white whitespace-pre-line ${
                  isPip ? "text-[12px]" : "text-[19px]"
                }`}
              >
                {embeddedCueText}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Buffering indicator */}
      {isBuffering && !failed && !audioOnly && (
        <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
          <div className="w-11 h-11 rounded-full border-2 border-white/20 border-t-white animate-spin" />
        </div>
      )}

      {/* Transient Zap / Volume / Seek Feedback Pill */}
      {feedbackPill && !isPip && (
        <div
          className={`pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 z-50 rounded-full px-4 py-1.5 text-[13px] font-semibold shadow-xl animate-sheet ${HUD_PILL}`}
        >
          {feedbackPill}
        </div>
      )}

      {/* Offline / Error Overlay */}
      {failed && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 backdrop-blur-md">
          <div className={`rounded-sheet p-7 max-w-sm text-center space-y-4 ${HUD_PANEL}`}>
            <h3 className="text-lg font-bold text-white">
              {recording ? "Recording Unavailable" : `${channel.name} Offline`}
            </h3>
            <p className="text-[13px] text-white/70">
              {recording
                ? "The file may have been moved or uses an unsupported codec. You can still open it in VLC."
                : "Broadcast unreachable across direct mirrors, Cloudflare Edge & FFmpeg fallback."}
            </p>
            <div className="flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (recording) {
                    api.openDvrFolder(recording.filePath);
                  } else {
                    triedIndicesRef.current = new Set([0]);
                    setStageIndex(0);
                    setFailed(false);
                    if (stages[0]) loadSource(stages[0].url, stages[0].label, false);
                  }
                }}
                className="h-9 px-5 rounded-full bg-white text-black text-[13px] font-bold hover:bg-white/90 active:scale-95 transition-all"
              >
                {recording ? "Open Folder" : "Retry"}
              </button>
              <button
                type="button"
                onClick={() => (recording ? onBack() : onZap(1))}
                className={`h-9 px-5 rounded-full text-[13px] font-semibold hover:bg-white/15 transition-colors ${HUD_PILL}`}
              >
                {recording ? "Back" : "Next Channel"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mini PiP Minimal Chrome (dedicated top drag bar so clicks reach video!) */}
      {isPip ? (
        <>
          <div
            className={`fixed top-0 left-0 right-0 z-30 h-11 px-2.5 flex items-center justify-between gap-2 bg-gradient-to-b from-black/75 to-transparent transition-opacity duration-200 ${
              hudVisible ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
            data-tauri-drag-region
          >
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold truncate max-w-[70%] pointer-events-none ${HUD_PILL}`}>
              {recording ? recording.showTitle : channel.name}
            </span>
            <button
              type="button"
              onClick={onTogglePip}
              title="Exit Mini PiP (P)"
              aria-label="Exit Mini PiP"
              className={`w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/25 transition-colors ${HUD_PILL}`}
            >
              <Icon name="ic_pip" size={14} />
            </button>
          </div>
          <div
            className={`fixed bottom-2.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 rounded-full px-2.5 py-1 transition-opacity duration-200 ${HUD_PILL} ${
              hudVisible ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
          >
            <button
              type="button"
              onClick={togglePlayPause}
              title="Play / Pause"
              aria-label="Play or Pause"
              className="w-7 h-7 rounded-full hover:bg-white/20 flex items-center justify-center transition-colors"
            >
              <Icon name={pausedByUser || !isPlaying ? "ic_play_arrow" : "ic_pause"} size={15} />
            </button>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              title="Mute / Unmute"
              aria-label="Mute or Unmute"
              className="w-7 h-7 rounded-full hover:bg-white/20 flex items-center justify-center transition-colors"
            >
              <Icon name="ic_volume" size={15} className={muted ? "opacity-40" : ""} />
            </button>
          </div>
        </>
      ) : (
        <>
          {/* Full Top HUD */}
          <div
            onMouseEnter={() => {
              hoveringHudRef.current = true;
              if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
            }}
            onMouseLeave={() => {
              hoveringHudRef.current = false;
              scheduleHudHide();
            }}
            className={`fixed top-0 left-0 right-0 z-[35] px-6 pt-5 pb-12 bg-gradient-to-b from-black/85 via-black/45 to-transparent flex items-center gap-3.5 transition-opacity duration-200 ${
              hudVisible ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
            data-tauri-drag-region
          >
            <button
              type="button"
              onClick={onBack}
              title="Back (Esc)"
              aria-label="Back to Home"
              className={`w-10 h-10 rounded-full hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all shrink-0 ${HUD_PILL}`}
            >
              <Icon name="ic_arrow_back" size={18} />
            </button>

            <ChannelLogo channel={channel} size={42} />

            <div className="min-w-0 flex-1 max-w-xl pointer-events-none">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-[18px] font-bold text-white truncate">
                  {recording ? recording.showTitle : channel.name}
                </h2>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/12 text-white/85 shrink-0">
                  {recording ? "SAVED" : audioOnly ? "AUDIO" : stageLabel}
                </span>
                {(aiCaptionsOn || subTracks.some((t) => t.selected && t.source !== "none")) && (
                  <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-white/15 border border-white/25 text-white shrink-0">
                    {aiCaptionsOn ? (autoAiCaptionsActive ? "AUTO AI CC" : "AI CC") : "CC"}
                  </span>
                )}
                {dvrStatus.isRecording && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-accent-live/25 border border-accent-live/45 text-[11px] font-semibold text-accent-live shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-accent-live animate-pulse" />
                    REC {formatDurationShort(dvrStatus.elapsedSec)}
                  </span>
                )}
                {sleepEndsAt !== null && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-accent-amber/20 border border-accent-amber/45 text-[11px] font-semibold text-accent-amber tabular-nums shrink-0">
                    Sleep {formatDurationShort(sleepRemainingSec)}
                  </span>
                )}
              </div>
              {!recording && hasRealShow ? (
                <div className="space-y-1">
                  <p className="text-[12.5px] text-white/85 truncate">
                    {curShow!.title}
                    {minsLeft(curShow) > 0 ? ` (${minsLeft(curShow)}m left)` : ""}
                    {schedule?.next?.title
                      ? ` · Up next: ${schedule.next.title} @ ${formatIstTime(schedule.next.startEpoch)}`
                      : ""}
                  </p>
                  <div className="h-[2.5px] w-72 max-w-full rounded-full bg-white/20 overflow-hidden">
                    <div className="h-full bg-accent-live" style={{ width: `${showProgress(curShow)}%` }} />
                  </div>
                </div>
              ) : (
                <p className="text-[12.5px] text-white/70 truncate">
                  {recording
                    ? `${recording.channelName} · ${formatDurationShort(recording.durationSec)}`
                    : channel.category}
                </p>
              )}
            </div>

            <div className="relative flex items-center gap-1.5 shrink-0">
              {!recording && (
                <button
                  type="button"
                  onClick={() => onToggleFavorite(channel.id)}
                  title="Favorite"
                  aria-label="Toggle favorite"
                  className={`w-9 h-9 rounded-full hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all ${HUD_PILL}`}
                >
                  <Icon name={isFav ? "ic_star_filled" : "ic_star_outline"} size={17} />
                </button>
              )}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    showHud();
                    setShowSleepMenu((v) => !v);
                    setShowAudioMenu(false);
                    setShowSubMenu(false);
                    setShowMomentsMenu(false);
                  }}
                  title="Sleep Timer (Z)"
                  aria-label="Sleep Timer"
                  className={`h-9 rounded-full hover:bg-white/20 active:scale-95 flex items-center justify-center gap-1.5 transition-all ${HUD_PILL} ${
                    sleepEndsAt !== null ? "px-3 ring-1 ring-accent-amber/70 text-accent-amber" : "w-9"
                  }`}
                >
                  <Icon name="ic_sleep_timer" size={16} />
                  {sleepEndsAt !== null && (
                    <span className="text-[11px] font-semibold tabular-nums">
                      {formatDurationShort(sleepRemainingSec)}
                    </span>
                  )}
                </button>

                {showSleepMenu && (
                  <div className={`player-popover absolute top-11 right-0 w-48 rounded-2xl p-2 space-y-1 animate-sheet z-50 ${HUD_PANEL}`}>
                    <p className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-white/60">
                      Sleep Timer (Z)
                    </p>
                    {SLEEP_PRESETS.map((preset) => {
                      const isEnd = preset === "end";
                      const disabled = isEnd && !hasShowEndTime;
                      const active = sleepPreset === preset && (preset === 0 ? sleepEndsAt === null : sleepEndsAt !== null);
                      const label =
                        preset === 0
                          ? "Off"
                          : isEnd
                            ? "End of Show"
                            : `${preset} min`;
                      return (
                        <button
                          key={String(preset)}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            applySleepPreset(preset);
                            setShowSleepMenu(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-[12.5px] font-medium transition-colors ${
                            active
                              ? "bg-white text-black font-semibold"
                              : disabled
                                ? "text-white/30 cursor-not-allowed"
                                : "text-white hover:bg-white/10"
                          }`}
                        >
                          <span>{label}</span>
                          {isEnd && hasShowEndTime && curShow && (
                            <span className={`text-[10.5px] ${active ? "text-black/70" : "text-white/55"}`}>
                              {formatIstTime(curShow.endEpoch)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={onOpenShortcuts}
                title="Shortcuts (?)"
                aria-label="Keyboard Shortcuts"
                className={`w-9 h-9 rounded-full hover:bg-white/20 active:scale-95 flex items-center justify-center text-[13px] font-bold text-white/85 transition-all ${HUD_PILL}`}
              >
                ?
              </button>
              <button
                type="button"
                onClick={onTogglePip}
                title="Mini PiP Always-on-Top (P)"
                aria-label="Toggle Mini PiP"
                className={`w-9 h-9 rounded-full hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all ${HUD_PILL}`}
              >
                <Icon name="ic_pip" size={17} />
              </button>
              <button
                type="button"
                onClick={onOpenGuide}
                title="24h TV Guide (G)"
                aria-label="24h TV Guide"
                className={`w-9 h-9 rounded-full hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all ${HUD_PILL}`}
              >
                <Icon name="ic_calendar_guide" size={17} />
              </button>
              <button
                type="button"
                onClick={onOpenChannels}
                title="Channel Drawer (C)"
                aria-label="Channel Drawer"
                className={`w-9 h-9 rounded-full hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all ${HUD_PILL}`}
              >
                <Icon name="ic_channels" size={17} />
              </button>
            </div>
          </div>

          {/* Full Bottom HUD */}
          <div
            onMouseEnter={() => {
              hoveringHudRef.current = true;
              if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
            }}
            onMouseLeave={() => {
              hoveringHudRef.current = false;
              scheduleHudHide();
            }}
            className={`fixed bottom-0 left-0 right-0 z-30 px-6 pb-5 pt-14 bg-gradient-to-t from-black/90 via-black/50 to-transparent flex flex-col gap-3 transition-opacity duration-200 ${
              hudVisible ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
          >
            {/* Timeshift / DVR Scrubber Row */}
            {(pausedByUser || isTimeshifting || recording) && (
              <div className="flex items-center gap-3">
                <span className={`rounded-full px-3 py-1 text-[12px] font-semibold tabular-nums shrink-0 ${HUD_PILL}`}>
                  {recording
                    ? `${formatDurationShort(currentTime)} / ${formatDurationShort(duration)}`
                    : pausedByUser
                      ? `PAUSED ${formatDurationShort(pausedSec)}`
                      : `-${formatDurationShort(Math.max(0, duration - currentTime))}`}
                </span>
                {(recording || isTimeshifting) && duration > 0 && (
                  <div className="relative flex-1 flex items-center">
                    <input
                      type="range"
                      aria-label="Playback position"
                      min={0}
                      max={Math.max(1, duration)}
                      step={0.5}
                      value={Math.min(currentTime, duration)}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (videoRef.current) videoRef.current.currentTime = val;
                        setCurrentTime(val);
                      }}
                      className="vibe-range w-full"
                    />
                    {recording &&
                      bookmarks.map((bm) => {
                        const pct = Math.max(0, Math.min(100, (bm.positionMs / 1000 / duration) * 100));
                        return (
                          <button
                            key={bm.id}
                            type="button"
                            title={`${bm.label} (${formatDurationShort(bm.positionMs / 1000)})`}
                            aria-label={`Jump to ${bm.label}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              const rawSec = bm.positionMs / 1000;
                              const sec = Math.max(0, Math.min(duration || rawSec, rawSec));
                              if (videoRef.current) videoRef.current.currentTime = sec;
                              setCurrentTime(sec);
                              showFeedback(`Jumped to ${bm.label}`);
                            }}
                            style={{ left: `${pct}%` }}
                            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-accent-amber ring-2 ring-black/75 hover:scale-125 transition-transform z-10 cursor-pointer"
                          />
                        );
                      })}
                  </div>
                )}
                {recording && (
                  <div className="relative flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={addMomentBookmark}
                      title="Bookmark Moment (B)"
                      aria-label="Bookmark current moment"
                      className={`h-7 px-2.5 rounded-full hover:bg-white/20 active:scale-95 flex items-center gap-1 text-[11.5px] font-semibold transition-all ${HUD_PILL}`}
                    >
                      <Icon name="ic_bookmark" size={13} className="[&>svg>path]:stroke-accent-amber" />
                      <span>Mark</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMomentsMenu((v) => !v);
                        setShowAudioMenu(false);
                        setShowSubMenu(false);
                        setShowSleepMenu(false);
                      }}
                      title="Saved Moments"
                      aria-label="View saved moments"
                      className={`h-7 px-2.5 rounded-full hover:bg-white/20 active:scale-95 flex items-center gap-1 text-[11.5px] font-semibold transition-all ${HUD_PILL} ${
                        bookmarks.length > 0 ? "text-accent-amber" : "text-white/80"
                      }`}
                    >
                      <span>Moments</span>
                      {bookmarks.length > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full bg-accent-amber/20 text-[10.5px] tabular-nums">
                          {bookmarks.length}
                        </span>
                      )}
                    </button>

                    {showMomentsMenu && (
                      <div className={`player-popover absolute bottom-9 right-0 w-64 max-h-64 overflow-y-auto rounded-2xl p-2 space-y-1 animate-sheet z-50 ${HUD_PANEL}`}>
                        <p className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-white/60">
                          Saved Moments (B)
                        </p>
                        {bookmarks.length === 0 ? (
                          <p className="px-2.5 py-2 text-[12px] text-white/55">
                            No bookmarks yet. Press B to save a moment.
                          </p>
                        ) : (
                          bookmarks.map((bm) => (
                            <div
                              key={bm.id}
                              className="flex items-center gap-1.5 px-1.5 py-1 rounded-xl hover:bg-white/10 transition-colors"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  const rawSec = bm.positionMs / 1000;
                                  const sec = Math.max(0, Math.min(duration || rawSec, rawSec));
                                  if (videoRef.current) videoRef.current.currentTime = sec;
                                  setCurrentTime(sec);
                                  setShowMomentsMenu(false);
                                  showFeedback(`Jumped to ${bm.label}`);
                                }}
                                className="flex-1 min-w-0 flex items-center gap-2 text-left px-1.5 py-1"
                              >
                                <span className="w-2 h-2 rounded-full bg-accent-amber shrink-0" />
                                <span className="text-[12.5px] font-medium text-white truncate">
                                  {bm.label}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => removeMomentBookmark(bm.id)}
                                title="Delete bookmark"
                                aria-label={`Delete ${bm.label}`}
                                className="w-6 h-6 rounded-full hover:bg-white/15 flex items-center justify-center text-white/60 hover:text-white shrink-0"
                              >
                                <Icon name="ic_close" size={12} className="[&>svg>path]:stroke-current" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={jumpToLive}
                  className="h-7 px-3.5 rounded-full bg-accent-live hover:bg-accent-live/90 active:scale-95 text-[11.5px] font-bold text-white tracking-wide shrink-0 transition-all"
                >
                  {recording ? "BACK" : "LIVE"}
                </button>
              </div>
            )}

            {/* Main Controls Row */}
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
              {/* Left tools */}
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    const next = (aspectIdx + 1) % ASPECT_MODES.length;
                    setAspectIdx(next);
                    showFeedback(`Aspect: ${ASPECT_LABELS[next]}`);
                  }}
                  title="Aspect Ratio"
                  aria-label="Cycle Aspect Ratio"
                  className={`w-9 h-9 rounded-full hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all shrink-0 ${HUD_PILL}`}
                >
                  <Icon name="ic_aspect_ratio" size={17} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resumeAudioIfSuspended();
                    if (muted && volume <= 0.001) {
                      applyVolume(0.2, false);
                    } else {
                      setMuted((m) => !m);
                    }
                  }}
                  title="Mute (M)"
                  aria-label="Mute or Unmute"
                  className={`w-9 h-9 rounded-full hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all shrink-0 ${HUD_PILL}`}
                >
                  <Icon name="ic_volume" size={17} className={muted ? "opacity-40" : ""} />
                </button>
                <input
                  type="range"
                  aria-label="Volume"
                  min={0}
                  max={1}
                  step={0.02}
                  value={muted ? 0 : volume}
                  onChange={(e) => {
                    resumeAudioIfSuspended();
                    applyVolume(Number(e.target.value), false);
                  }}
                  className="vibe-range w-20 lg:w-24"
                />
              </div>

              {/* Center transport */}
              <div className="flex items-center gap-3">
                {!recording && (
                  <button
                    type="button"
                    onClick={() => onZap(-1)}
                    title="Previous Channel (↑)"
                    aria-label="Previous Channel"
                    className="w-10 h-10 rounded-full hover:bg-white/15 active:scale-95 flex items-center justify-center transition-all"
                  >
                    <Icon name="ic_skip_previous" size={22} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={togglePlayPause}
                  title="Play / Pause (Space)"
                  aria-label="Play or Pause"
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
                    type="button"
                    onClick={() => onZap(1)}
                    title="Next Channel (↓)"
                    aria-label="Next Channel"
                    className="w-10 h-10 rounded-full hover:bg-white/15 active:scale-95 flex items-center justify-center transition-all"
                  >
                    <Icon name="ic_skip_next" size={22} />
                  </button>
                )}
              </div>

              {/* Right tools */}
              <div className="relative flex items-center justify-end gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={cycleDspMode}
                  title={`Audio DSP: ${getDspLabel(dspMode)} (D)`}
                  aria-label={`Cycle Audio DSP (current: ${getDspLabel(dspMode)})`}
                  className={`h-9 px-2.5 rounded-full hover:bg-white/20 active:scale-95 text-[11px] font-semibold transition-all shrink-0 ${HUD_PILL} ${
                    dspMode !== "off" ? "ring-1 ring-white/40 text-white" : "text-white/75"
                  }`}
                >
                  {getDspShortLabel(dspMode)}
                </button>
                <button
                  type="button"
                  onClick={toggleAudioOnly}
                  title={audioOnly ? "Restore Picture (A)" : "Audio-Only Mode (A)"}
                  aria-label="Toggle Audio-Only Mode"
                  className={`w-9 h-9 rounded-full hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all shrink-0 ${HUD_PILL} ${
                    audioOnly ? "ring-1 ring-white/45 bg-white/20" : ""
                  }`}
                >
                  <Icon name="ic_audio_track" size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    refreshTracks();
                    setShowSubMenu((v) => !v);
                    setShowAudioMenu(false);
                    setShowSleepMenu(false);
                    setShowMomentsMenu(false);
                  }}
                  title={
                    aiCaptionsOn
                      ? "Subtitles (AI Captions ON)"
                      : subTracks.some((t) => t.selected && t.source !== "none")
                        ? "Subtitles (ON)"
                        : "Subtitles"
                  }
                  aria-label="Subtitles"
                  className={`relative w-9 h-9 rounded-full hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all shrink-0 ${HUD_PILL} ${
                    aiCaptionsOn || subTracks.some((t) => t.selected && t.source !== "none")
                      ? "ring-1 ring-white/45 bg-white/20"
                      : ""
                  }`}
                >
                  <Icon name="ic_subtitles" size={17} />
                  {(aiCaptionsOn || subTracks.some((t) => t.selected && t.source !== "none")) && (
                    <span
                      className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-accent-green ring-1 ring-black/60"
                      aria-hidden="true"
                    />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    refreshTracks();
                    setShowAudioMenu((v) => !v);
                    setShowSubMenu(false);
                    setShowSleepMenu(false);
                    setShowMomentsMenu(false);
                  }}
                  title="Audio Language"
                  aria-label="Audio Language"
                  className={`w-9 h-9 rounded-full hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all shrink-0 ${HUD_PILL}`}
                >
                  <Icon name="ic_audio_language" size={17} />
                </button>
                {!recording && (
                  <button
                    type="button"
                    onClick={() =>
                      onToggleRecord(
                        hasRealShow ? curShow!.title : channel.name,
                        getActiveUpstreamUrl()
                      )
                    }
                    title={dvrStatus.isRecording ? "Stop & Save Recording (R)" : "Record Live TV (R)"}
                    aria-label={dvrStatus.isRecording ? "Stop Recording" : "Record Live TV"}
                    className={`w-9 h-9 rounded-full hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all shrink-0 ${HUD_PILL}`}
                  >
                    <Icon name={dvrStatus.isRecording ? "ic_stop" : "ic_record"} size={17} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  title="Fullscreen (F)"
                  aria-label="Toggle Fullscreen"
                  className={`h-9 px-3 rounded-full hover:bg-white/20 active:scale-95 text-[11.5px] font-semibold transition-all shrink-0 ${HUD_PILL}`}
                >
                  {isFullscreen ? "Exit" : "Full"}
                </button>

                {/* Audio Language Popover */}
                {showAudioMenu && (
                  <div className={`player-popover absolute bottom-12 right-0 w-56 max-h-64 overflow-y-auto rounded-2xl p-2 space-y-1 animate-sheet z-50 ${HUD_PANEL}`}>
                    <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-white/60">
                      Audio Language
                    </p>
                    {audioTracks.length === 0 ? (
                      <p className="px-2.5 py-2 text-[12.5px] text-white/60">Default stream audio</p>
                    ) : (
                      audioTracks.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            if (hlsRef.current) hlsRef.current.audioTrack = t.id;
                            refreshTracks();
                            setShowAudioMenu(false);
                            onBanner(`Audio: ${t.name}`);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-xl text-[13px] font-medium transition-colors ${
                            t.selected ? "bg-white text-black font-semibold" : "text-white hover:bg-white/10"
                          }`}
                        >
                          {t.name}
                        </button>
                      ))
                    )}
                  </div>
                )}

                {/* Subtitles Popover (Embedded + Local AI English Captions) */}
                {showSubMenu && (
                  <div className={`player-popover absolute bottom-12 right-0 w-64 max-h-72 overflow-y-auto rounded-2xl p-2.5 space-y-2 animate-sheet z-50 ${HUD_PANEL}`}>
                    <div className="space-y-1.5 pb-2 border-b border-white/[0.1]">
                      <p className="px-2 pt-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-white/60">
                        AI English Captions{captionDevice === "cuda" ? " · GPU" : " · Local"}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          userOverrodeMuteCcRef.current = true;
                          autoCcFromMuteRef.current = false;
                          autoCcKindRef.current = null;
                          setAutoAiCaptionsActive(false);
                          const next = !aiCaptionsOn;
                          onCaptionPrefsChange(next);
                          showFeedback(next ? `AI Captions On (${captionModel})` : "AI Captions Off");
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-[13px] font-semibold transition-colors ${
                          aiCaptionsOn ? "bg-white text-black" : "bg-white/[0.06] text-white hover:bg-white/[0.12]"
                        }`}
                      >
                        <span>Auto English (V)</span>
                        <span className="text-[11px] font-bold">
                          {aiCaptionsOn ? (captionStatus === "loading" ? "Loading…" : "ON") : "OFF"}
                        </span>
                      </button>
                      <div className="grid grid-cols-3 gap-1 px-0.5">
                        {(
                          [
                            ["distil-medium.en", "Accents"],
                            ["small.en", "Balanced"],
                            ["base.en", "Fastest"],
                          ] as const
                        ).map(([m, label]) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              autoCcFromMuteRef.current = false;
                              autoCcKindRef.current = null;
                              setAutoAiCaptionsActive(false);
                              onCaptionPrefsChange(true, m);
                              showFeedback(`Caption model: ${m}`);
                            }}
                            className={`py-1.5 px-1.5 rounded-lg text-[10.5px] font-semibold border transition-colors ${
                              captionModel === m
                                ? "bg-white/20 text-white border-white/35"
                                : "bg-white/[0.04] text-white/65 border-white/[0.08] hover:bg-white/[0.1]"
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      {captionError && (
                        <p className="px-2 text-[11px] text-accent-live leading-tight">{captionError}</p>
                      )}
                    </div>

                    <p className="px-2 text-[10.5px] font-semibold uppercase tracking-wider text-white/60">
                      Embedded Broadcast
                    </p>
                    {subTracks.length === 0 ? (
                      <p className="px-2.5 py-1.5 text-[12px] text-white/55">No embedded subtitles</p>
                    ) : (
                      subTracks.map((t) => (
                        <button
                          key={`${t.source}-${t.id}`}
                          type="button"
                          onClick={() => {
                            userOverrodeMuteCcRef.current = true;
                            autoCcFromMuteRef.current = false;
                            autoCcKindRef.current = null;
                            if (t.source === "none") {
                              selectSubtitleTrack(SUBTITLE_NONE);
                            } else {
                              selectSubtitleTrack({ source: t.source, id: t.id });
                            }
                            setShowSubMenu(false);
                            onBanner(`Subtitles: ${t.name}`);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-xl text-[13px] font-medium transition-colors ${
                            t.selected ? "bg-white text-black font-semibold" : "text-white hover:bg-white/10"
                          }`}
                        >
                          {t.name}
                        </button>
                      ))
                    )}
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
