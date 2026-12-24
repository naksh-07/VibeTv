import React, { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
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
  onToggleRecord: (showTitle?: string, activeUrl?: string) => void;
  onOpenGuide: () => void;
  onOpenChannels: () => void;
  onOpenShortcuts: () => void;
  onVolumeChange: (v: number) => void;
  onCaptionPrefsChange: (enabled: boolean, model?: "distil-medium.en" | "small.en" | "base.en") => void;
  onBanner: (msg: string, actionLabel?: string, onAction?: () => void) => void;
  onRecordingEnded: (rec: DvrRecording) => void;
  onWatchActiveChange: (watching: boolean) => void;
}

const ASPECT_MODES = ["object-contain", "object-cover", "object-fill"] as const;
const ASPECT_LABELS = ["Fit (16:9)", "Zoom (Crop)", "Stretch (Fill)"];

export const PlayerView: React.FC<PlayerViewProps> = ({
  channel,
  recording,
  channels,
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
  onOpenShortcuts,
  onVolumeChange,
  onCaptionPrefsChange,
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
  const [sleepMin, setSleepMin] = useState(0);
  const [stageLabel, setStageLabel] = useState("Connecting...");
  const [failed, setFailed] = useState(false);
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [showSubMenu, setShowSubMenu] = useState(false);
  const [audioTracks, setAudioTracks] = useState<{ id: number; name: string; selected: boolean }[]>([]);
  const [subTracks, setSubTracks] = useState<{ id: number; name: string; selected: boolean }[]>([]);
  const [stageIndex, setStageIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activeStreamUrl, setActiveStreamUrl] = useState(channel.streamUrl);
  const [feedbackPill, setFeedbackPill] = useState<string | null>(null);
  const [captionConfirmed, setCaptionConfirmed] = useState("");
  const [captionLive, setCaptionLive] = useState("");
  const [captionDevice, setCaptionDevice] = useState<"cuda" | "cpu" | null>(null);
  const [captionStatus, setCaptionStatus] = useState<"off" | "loading" | "ready" | "error">("off");
  const [captionError, setCaptionError] = useState<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const procNodeRef = useRef<ScriptProcessorNode | null>(null);
  const pcmAccumRef = useRef<number[]>([]);
  const resamplePhaseRef = useRef<number>(0);
  const prevSampleRef = useRef<number>(0);
  const aiCaptionsOn = Boolean(settings.aiCaptionsEnabled);
  const captionModel: "distil-medium.en" | "small.en" | "base.en" =
    settings.captionModel === "base.en" || settings.captionModel === "small.en"
      ? settings.captionModel
      : "distil-medium.en";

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

  const stages = React.useMemo(() => {
    const raw = buildFailoverUrls(channel, settings.proxyShieldMode, proxyPort, settings.workerBaseUrl);
    // Prioritize FFmpeg H.264 fMP4 remux FIRST for known HEVC-only feeds when WebView2 lacks HEVC — while preserving full fallback chain!
    if (!supportsHevc && (channel.id === 506 || channel.id === 3532)) {
      const remux = raw.filter((s) => s.isRemux);
      const rest = raw.filter((s) => !s.isRemux);
      return [...remux, ...rest];
    }
    return raw;
  }, [channel, settings.proxyShieldMode, proxyPort, settings.workerBaseUrl, supportsHevc]);

  const showFeedback = React.useCallback((text: string, ms = 1200) => {
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    setFeedbackPill(text);
    feedbackTimerRef.current = window.setTimeout(() => setFeedbackPill(null), ms);
  }, []);

  // Sync external volume updates cleanly without snapping back own debounced wheel echoes
  useEffect(() => {
    if (Math.abs(settings.volume - lastSavedVolRef.current) > 0.001) {
      lastSavedVolRef.current = settings.volume;
      setVolume(settings.volume);
    }
  }, [settings.volume]);

  // Apply volume directly to <video>
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = Math.max(0, Math.min(1, volume));
      videoRef.current.muted = muted;
    }
  }, [volume, muted]);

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
        const p = ev.payload;
        if (typeof p === "string") {
          setCaptionConfirmed(p);
          setCaptionLive("");
        } else if (p) {
          setCaptionConfirmed(p.confirmed || "");
          setCaptionLive(p.live || "");
        }
        setCaptionStatus("ready");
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
      if (procNodeRef.current) {
        try { procNodeRef.current.disconnect(); } catch {}
        procNodeRef.current.onaudioprocess = null;
        procNodeRef.current = null;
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
        if (!audioCtxRef.current) {
          audioCtxRef.current = new window.AudioContext();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") ctx.resume().catch(() => {});
        if (!mediaSourceRef.current) {
          mediaSourceRef.current = ctx.createMediaElementSource(video);
          mediaSourceRef.current.connect(ctx.destination);
        }
        if (procNodeRef.current) {
          try { procNodeRef.current.disconnect(); } catch {}
          procNodeRef.current.onaudioprocess = null;
        }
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
            const i16 = new Int16Array(acc.splice(0, acc.length));
            fetch(`http://127.0.0.1:${proxyPort}/captions/pcm`, {
              method: "POST",
              headers: { "Content-Type": "application/octet-stream" },
              body: i16.buffer,
            }).catch(() => {});
          }
        };
        mediaSourceRef.current.connect(proc);
        proc.connect(sink);
        sink.connect(ctx.destination);
        procNodeRef.current = proc;
      } catch (e: any) {
        if (!cancelled) {
          setCaptionStatus("error");
          setCaptionError(e?.message || "Audio capture failed");
        }
      }
    }

    return () => {
      cancelled = true;
      if (procNodeRef.current) {
        try { procNodeRef.current.disconnect(); } catch {}
        procNodeRef.current.onaudioprocess = null;
        procNodeRef.current = null;
      }
      pcmAccumRef.current = [];
    };
  }, [aiCaptionsOn, captionModel, proxyPort, onBanner]);

  // Clear stale caption text immediately on zap/stop and stop worker on player unmount
  useEffect(() => {
    setCaptionConfirmed("");
    setCaptionLive("");
    pcmAccumRef.current = [];
    resamplePhaseRef.current = 0;
  }, [channel.id, recording?.id]);

  useEffect(() => {
    return () => {
      if (procNodeRef.current) {
        try { procNodeRef.current.disconnect(); } catch {}
        procNodeRef.current = null;
      }
      api.stopCaptions().catch(() => {});
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
        mediaSourceRef.current = null;
      }
    };
  }, []);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      if (mediaRetryTimerRef.current) window.clearTimeout(mediaRetryTimerRef.current);
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
      if (volSaveTimerRef.current) window.clearTimeout(volSaveTimerRef.current);
    };
  }, []);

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

  useEffect(() => {
    if (sleepMin <= 0) return;
    const t = window.setTimeout(() => {
      videoRef.current?.pause();
      setPausedByUser(true);
      onBanner("Sleep timer finished · Goodnight");
    }, sleepMin * 60_000);
    return () => window.clearTimeout(t);
  }, [sleepMin, onBanner]);

  const scheduleHudHide = React.useCallback(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (!hoveringHudRef.current && !showAudioMenu && !showSubMenu && !pausedByUser) {
        setHudVisible(false);
      }
    }, 3200);
  }, [showAudioMenu, showSubMenu, pausedByUser]);

  const showHud = React.useCallback(() => {
    setHudVisible(true);
    scheduleHudHide();
  }, [scheduleHudHide]);

  // Restart hide timer when audio/sub popovers close
  useEffect(() => {
    if (!showAudioMenu && !showSubMenu && !pausedByUser) {
      scheduleHudHide();
    }
  }, [showAudioMenu, showSubMenu, pausedByUser, scheduleHudHide]);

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

  const refreshTracks = React.useCallback(
    (sourceUrl?: string) => {
      const hls = hlsRef.current;
      if (!hls) {
        setAudioTracks([]);
        setSubTracks([]);
        return;
      }
      const refUrl = sourceUrl || activeStreamUrl;
      const aTracks = (hls.audioTracks || []).map((t, idx) => ({
        id: idx,
        name: normalizeAudioTrackLabel(channel.id, t.lang, t.name, refUrl),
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
    },
    [channel.id, activeStreamUrl]
  );

  const loadSource = React.useCallback(
    (srcUrl: string, label: string, isLocalDvr = false, seekToEnd = false) => {
      const video = videoRef.current;
      if (!video) return;

      if (mediaRetryTimerRef.current) {
        window.clearTimeout(mediaRetryTimerRef.current);
        mediaRetryTimerRef.current = null;
      }
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }

      const myToken = ++sessionTokenRef.current;
      setActiveStreamUrl(srcUrl);
      setStageLabel(label);
      setIsBuffering(true);
      setFailed(false);

      if (isLocalDvr || srcUrl.includes("/remux?")) {
        video.src = srcUrl;
        video.load();
        video.play().catch(() => {});
        return;
      }

      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          maxBufferLength: 30,
          maxMaxBufferLength: 60,
          backBufferLength: 120,
          startLevel: -1,
          capLevelToPlayerSize: false,
        });
        hlsRef.current = hls;
        hls.loadSource(srcUrl);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (myToken !== sessionTokenRef.current) return;
          setIsBuffering(false);
          refreshTracks(srcUrl);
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
        hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => refreshTracks(srcUrl));
        hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => refreshTracks(srcUrl));
        hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, () => refreshTracks(srcUrl));
        hls.on(Hls.Events.LEVEL_SWITCHED, (_, data) => {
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
            hls.recoverMediaError();
            mediaRetryTimerRef.current = window.setTimeout(() => {
              if (myToken === sessionTokenRef.current && video.readyState === 0) {
                advanceFailover();
              }
            }, 2200);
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
    [channel.id, refreshTracks, stages, advanceFailover]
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
    api.stopTimeshift().catch(() => {});

    if (recording) {
      loadSource(`http://127.0.0.1:${proxyPort}/dvr/${recording.id}`, "Saved Recording", true);
    } else if (stages[0]) {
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
      api.stopTimeshift().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channel.id, recording?.id]);

  // Run subsequent failover stage ONLY for the active channel (prevents skipping stages[0] on zap!)
  useEffect(() => {
    if (recording || stageIndex === 0 || stageChannelIdRef.current !== channel.id) return;
    const next = stages[stageIndex];
    if (!next) {
      setFailed(true);
      setIsBuffering(false);
      return;
    }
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
      pauseEpochRef.current = Date.now();
      setPausedSec(0);
      setHudVisible(true);
      api.startTimeshift(getActiveUpstreamUrl()).catch(() => {});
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
        loadSource(`http://127.0.0.1:${proxyPort}/timeshift/live.m3u8`, "Timeshift 30m", false, true);
        onBanner("Resumed from pause (30m Live Pause buffer)");
      }
      showHud();
    }
  }, [recording, pausedByUser, isTimeshifting, getActiveUpstreamUrl, proxyPort, loadSource, onBanner, showHud]);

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
    const win = getCurrentWindow();
    const cur = await win.isFullscreen();
    await win.setFullscreen(!cur);
    setIsFullscreen(!cur);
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
        toggleFullscreen();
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
        const next = !aiCaptionsOn;
        onCaptionPrefsChange(next);
        showFeedback(next ? `AI Captions On (${captionModel})` : "AI Captions Off");
        showHud();
      } else if (e.key === "?") {
        onOpenShortcuts();
      } else if (e.key === "Escape") {
        if (showAudioMenu || showSubMenu) {
          setShowAudioMenu(false);
          setShowSubMenu(false);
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
    togglePlayPause,
    toggleFullscreen,
    onZap,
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
    showAudioMenu,
    showSubMenu,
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

  return (
    <div
      className="fixed inset-0 bg-black z-40 overflow-hidden select-none"
      onMouseMove={showHud}
      onWheel={(e) => {
        if (modalOpen) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest("button, [role='menu'], .glass-panel")) return;
        const delta = e.deltaY < 0 ? 0.05 : -0.05;
        applyVolume(volume + delta, true);
        showHud();
      }}
    >
      {/* Video surface with CORS-clean Web Audio capture & native error failover */}
      <video
        ref={videoRef}
        crossOrigin="anonymous"
        className={`w-full h-full bg-black ${ASPECT_MODES[aspectIdx]}`}
        autoPlay
        playsInline
        onDoubleClick={() => {
          if (!isPip) toggleFullscreen();
        }}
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
        onError={() => {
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
          setDuration(Number.isFinite(v.duration) ? v.duration : 0);
        }}
        onEnded={() => {
          if (recording) onRecordingEnded(recording);
        }}
      />

      {/* Apple TV+ Cinema Live AI English Subtitle Overlay (Confirmed white + Live tail) */}
      {aiCaptionsOn && (captionConfirmed || captionLive || captionStatus === "loading") && (
        <div
          className={`pointer-events-none fixed left-1/2 -translate-x-1/2 z-40 transition-all duration-150 max-w-[82vw] ${
            isPip ? "bottom-12" : hudVisible ? "bottom-28" : "bottom-9"
          }`}
        >
          <div className="px-4 py-2 rounded-2xl bg-black/74 backdrop-blur-md border border-white/[0.1] shadow-2xl text-center">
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
        </div>
      )}

      {/* Buffering indicator */}
      {isBuffering && !failed && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          <div className="w-11 h-11 rounded-full border-2 border-white/20 border-t-white animate-spin" />
        </div>
      )}

      {/* Transient Zap / Volume / Seek Feedback Pill */}
      {feedbackPill && !isPip && (
        <div className="pointer-events-none fixed top-20 left-1/2 -translate-x-1/2 z-50 glass-pill rounded-full px-4 py-1.5 text-[13px] font-semibold text-white shadow-xl animate-sheet">
          {feedbackPill}
        </div>
      )}

      {/* Offline / Error Overlay */}
      {failed && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/75 backdrop-blur-md">
          <div className="glass-panel rounded-sheet p-7 max-w-sm text-center space-y-4">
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
                className="h-9 px-5 rounded-full glass-pill text-[13px] font-semibold text-white hover:bg-white/15 transition-colors"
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
            className={`fixed top-0 left-0 right-0 h-11 px-2.5 flex items-center justify-between gap-2 bg-gradient-to-b from-black/75 to-transparent transition-opacity duration-200 ${
              hudVisible ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
            data-tauri-drag-region
          >
            <span className="glass-pill rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white truncate max-w-[70%] pointer-events-none">
              {recording ? recording.showTitle : channel.name}
            </span>
            <button
              type="button"
              onClick={onTogglePip}
              title="Exit Mini PiP (P)"
              aria-label="Exit Mini PiP"
              className="w-7 h-7 rounded-full glass-pill flex items-center justify-center hover:bg-white/25 transition-colors"
            >
              <Icon name="ic_pip" size={14} />
            </button>
          </div>
          <div
            className={`fixed bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 glass-pill rounded-full px-2.5 py-1 transition-opacity duration-200 ${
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
            className={`fixed top-0 left-0 right-0 px-6 pt-5 pb-12 bg-gradient-to-b from-black/85 via-black/45 to-transparent flex items-center gap-3.5 transition-opacity duration-200 ${
              hudVisible ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
            data-tauri-drag-region
          >
            <button
              type="button"
              onClick={onBack}
              title="Back (Esc)"
              aria-label="Back to Home"
              className="w-10 h-10 rounded-full glass-pill hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all shrink-0"
            >
              <Icon name="ic_arrow_back" size={18} />
            </button>

            <ChannelLogo channel={channel} size={42} />

            <div className="min-w-0 flex-1 max-w-xl pointer-events-none">
              <div className="flex items-center gap-2">
                <h2 className="text-[18px] font-bold text-white truncate">
                  {recording ? recording.showTitle : channel.name}
                </h2>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/12 text-white/85 shrink-0">
                  {recording ? "SAVED" : stageLabel}
                </span>
                {dvrStatus.isRecording && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-accent-live/25 border border-accent-live/45 text-[11px] font-semibold text-accent-live shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-accent-live animate-pulse" />
                    REC {formatDurationShort(dvrStatus.elapsedSec)}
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
                <p className="text-[12.5px] text-text-secondary truncate">
                  {recording
                    ? `${recording.channelName} · ${formatDurationShort(recording.durationSec)}`
                    : channel.category}
                </p>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!recording && (
                <button
                  type="button"
                  onClick={() => onToggleFavorite(channel.id)}
                  title="Favorite"
                  aria-label="Toggle favorite"
                  className="w-9 h-9 rounded-full glass-pill hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all"
                >
                  <Icon name={isFav ? "ic_star_filled" : "ic_star_outline"} size={17} />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const next = sleepMin === 0 ? 15 : sleepMin === 15 ? 30 : sleepMin === 30 ? 60 : sleepMin === 60 ? 90 : 0;
                  setSleepMin(next);
                  onBanner(next > 0 ? `Sleep timer set: ${next}m` : "Sleep timer off");
                }}
                title="Sleep Timer"
                aria-label="Sleep Timer"
                className={`w-9 h-9 rounded-full glass-pill hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all ${
                  sleepMin > 0 ? "ring-1 ring-accent-amber" : ""
                }`}
              >
                <Icon name="ic_sleep_timer" size={17} />
              </button>
              <button
                type="button"
                onClick={onOpenShortcuts}
                title="Shortcuts (?)"
                aria-label="Keyboard Shortcuts"
                className="w-9 h-9 rounded-full glass-pill hover:bg-white/20 active:scale-95 flex items-center justify-center text-[13px] font-bold text-white/85 transition-all"
              >
                ?
              </button>
              <button
                type="button"
                onClick={onTogglePip}
                title="Mini PiP Always-on-Top (P)"
                aria-label="Toggle Mini PiP"
                className="w-9 h-9 rounded-full glass-pill hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all"
              >
                <Icon name="ic_pip" size={17} />
              </button>
              <button
                type="button"
                onClick={onOpenGuide}
                title="24h TV Guide (G)"
                aria-label="24h TV Guide"
                className="w-9 h-9 rounded-full glass-pill hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all"
              >
                <Icon name="ic_calendar_guide" size={17} />
              </button>
              <button
                type="button"
                onClick={onOpenChannels}
                title="Channel Drawer (C)"
                aria-label="Channel Drawer"
                className="w-9 h-9 rounded-full glass-pill hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all"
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
                    className="vibe-range flex-1"
                  />
                )}
                <button
                  type="button"
                  onClick={jumpToLive}
                  className="h-7 px-3.5 rounded-full bg-accent-live hover:bg-accent-live/90 active:scale-95 text-[11.5px] font-bold text-white tracking-wide shrink-0 transition-all"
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
                  type="button"
                  onClick={() => {
                    const next = (aspectIdx + 1) % ASPECT_MODES.length;
                    setAspectIdx(next);
                    showFeedback(`Aspect: ${ASPECT_LABELS[next]}`);
                  }}
                  title="Aspect Ratio"
                  aria-label="Cycle Aspect Ratio"
                  className="w-9 h-9 rounded-full glass-pill hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all"
                >
                  <Icon name="ic_aspect_ratio" size={17} />
                </button>
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  title="Mute (M)"
                  aria-label="Mute or Unmute"
                  className="w-9 h-9 rounded-full glass-pill hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all"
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
                  onChange={(e) => applyVolume(Number(e.target.value), false)}
                  className="vibe-range w-24"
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
              <div className="relative flex items-center justify-end gap-2 w-60">
                <button
                  type="button"
                  onClick={() => {
                    refreshTracks();
                    setShowSubMenu((v) => !v);
                    setShowAudioMenu(false);
                  }}
                  title="Subtitles"
                  aria-label="Subtitles"
                  className="w-9 h-9 rounded-full glass-pill hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all"
                >
                  <Icon name="ic_subtitles" size={17} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    refreshTracks();
                    setShowAudioMenu((v) => !v);
                    setShowSubMenu(false);
                  }}
                  title="Audio Language"
                  aria-label="Audio Language"
                  className="w-9 h-9 rounded-full glass-pill hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all"
                >
                  <Icon name="ic_audio_language" size={17} />
                </button>
                {!recording && (
                  <button
                    type="button"
                    onClick={() => onToggleRecord(hasRealShow ? curShow!.title : channel.name)}
                    title={dvrStatus.isRecording ? "Stop & Save Recording (R)" : "Record Live TV (R)"}
                    aria-label={dvrStatus.isRecording ? "Stop Recording" : "Record Live TV"}
                    className="w-9 h-9 rounded-full glass-pill hover:bg-white/20 active:scale-95 flex items-center justify-center transition-all"
                  >
                    <Icon name={dvrStatus.isRecording ? "ic_stop" : "ic_record"} size={17} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  title="Fullscreen (F)"
                  aria-label="Toggle Fullscreen"
                  className="h-9 px-3 rounded-full glass-pill hover:bg-white/20 active:scale-95 text-[11.5px] font-semibold text-white transition-all"
                >
                  {isFullscreen ? "Exit" : "Full"}
                </button>

                {/* Audio Language Popover */}
                {showAudioMenu && (
                  <div className="absolute bottom-12 right-0 w-56 glass-panel rounded-2xl p-2 space-y-1 animate-sheet">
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
                  <div className="absolute bottom-12 right-0 w-64 glass-panel rounded-2xl p-2.5 space-y-2 animate-sheet">
                    <div className="space-y-1.5 pb-2 border-b border-white/[0.1]">
                      <p className="px-2 pt-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-white/60">
                        AI English Captions{captionDevice === "cuda" ? " · GPU" : " · Local"}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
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
                          key={t.id}
                          type="button"
                          onClick={() => {
                            if (hlsRef.current) hlsRef.current.subtitleTrack = t.id;
                            refreshTracks();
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
