import React, { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type {
  ActiveDvrStatus,
  ActiveTab,
  AiPick,
  AppSettings,
  Channel,
  ChannelSchedule,
  DailyAiCuration,
  DvrBookmark,
  DvrRecording,
  EpgShow,
  ResolvedTheme,
  ScheduledAlert,
  ScheduledRecording,
} from "./types";
import {
  api,
  fetchNowNextEpg,
  formatBytes,
  formatIstTime,
  getIstDateString,
  loadChannels,
  matchesFollowRule,
  PC_EXCLUDED_CHANNEL_IDS,
} from "./services/api";
import { fetchCloudflareHighlights, parseCloudflareHighlights } from "./services/highlights";
import { TitleBar } from "./components/TitleBar";
import { LiveView } from "./components/LiveView";
import { TodayView } from "./components/TodayView";
import { LibraryView } from "./components/LibraryView";
import { PlayerView } from "./components/PlayerView";
import { GlassBanner } from "./components/GlassBanner";
import {
  ChannelDrawerModal,
  EpgGuideModal,
  NotifyFollowsModal,
  SettingsModal,
  ShortcutsModal,
} from "./components/Modals";

const DEFAULT_SETTINGS: AppSettings = {
  workerBaseUrl: "https://vibetv-backend.riyasaksena502.workers.dev",
  proxyShieldMode: "AUTO",
  workerApiKey: "",
  themeMode: "system",
  audioDspMode: "dialogue",
  dataSaverHeight: 0,
  autoCcOnMute: false,
  syncCode: "",
  lastSyncAt: 0,
  lastAiSyncDate: "",
  lastAiSyncStatus: "",
  sessionBudgetMin: 45,
  windDownHour: 23,
  dvrBudgetGb: 10,
  dvrDir: "",
  startWithWindows: false,
  favoriteChannelIds: [],
  notifiedChannelIds: [],
  followedShows: [],
  autoRecordShows: [],
  dismissedShows: {},
  lastChannelId: null,
  volume: 1.0,
};

export default function App() {
  const [proxyPort, setProxyPort] = useState(0);
  const [proxyToken, setProxyToken] = useState("");
  const [channels, setChannels] = useState<Channel[]>([]);
  const channelsRef = useRef<Channel[]>([]);
  channelsRef.current = channels;
  const highlightsReqRef = useRef(0);
  const settingsRevRef = useRef(0);
  const [schedules, setSchedules] = useState<Record<number, ChannelSchedule>>({});
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const settingsRef = useRef<AppSettings>(DEFAULT_SETTINGS);
  const [recordings, setRecordings] = useState<DvrRecording[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledRecording[]>([]);
  const [bookmarkCounts, setBookmarkCounts] = useState<Record<string, number>>({});
  const [dvrStatus, setDvrStatus] = useState<ActiveDvrStatus>({
    isRecording: false,
    id: null,
    channelId: null,
    channelName: null,
    showTitle: null,
    elapsedSec: 0,
    filePath: null,
  });

  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : true
  );

  const [activeTab, setActiveTab] = useState<ActiveTab>("live");
  const [searchQuery, setSearchQuery] = useState("");
  const [syncing, setSyncing] = useState(false);

  // Player state
  const [playingChannel, setPlayingChannel] = useState<Channel | null>(null);
  const [playingRecording, setPlayingRecording] = useState<DvrRecording | null>(null);
  const [isPip, setIsPip] = useState(false);
  const [isWatchingActive, setIsWatchingActive] = useState(false);

  // Modals
  const [guideChannelId, setGuideChannelId] = useState<number | null>(null);
  const [showChannelsDrawer, setShowChannelsDrawer] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showNotifyModal, setShowNotifyModal] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);

  // Cloudflare Edge Daily Picks (zero client API keys!)
  const [curation, setCuration] = useState<DailyAiCuration | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Multi-item Undo delete queue
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[]>([]);
  const deleteTimersRef = useRef<Map<string, number>>(new Map());

  // Floating glass banner
  const [banner, setBanner] = useState<{
    message: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const watchedSecRef = useRef(0);

  const showBanner = useCallback(
    (message: string, actionLabel?: string, onAction?: () => void, ms = 3600) => {
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      setBanner({ message, actionLabel, onAction });
      bannerTimerRef.current = window.setTimeout(() => setBanner(null), ms);
    },
    []
  );

  // Track OS dark/light preference for "system" mode
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Resolve and apply Light/Dark theme to DOM + Windows DWM acrylic tint (no AMOLED on PC)
  const resolvedTheme: ResolvedTheme =
    settings.themeMode === "system" ? (systemDark ? "dark" : "light") : settings.themeMode;

  useEffect(() => {
    if (!settingsLoaded) return;
    document.documentElement.dataset.theme = resolvedTheme;
    try {
      localStorage.setItem("vibetv_theme", resolvedTheme);
    } catch {}
    api.setWindowTheme(resolvedTheme).catch(() => {});
  }, [resolvedTheme, settingsLoaded]);

  // Cleanup all pending timers on unmount
  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      deleteTimersRef.current.forEach((t) => window.clearTimeout(t));
      deleteTimersRef.current.clear();
    };
  }, []);

  // Functional updateSettings backed by settingsRef with revision-guarded rollback on IPC error!
  const updateSettings = useCallback(
    async (
      updater: AppSettings | Partial<AppSettings> | ((prev: AppSettings) => AppSettings)
    ): Promise<boolean> => {
      const myRev = ++settingsRevRef.current;
      const prev = settingsRef.current;
      const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
      settingsRef.current = next;
      setSettings(next);
      try {
        await api.saveSettings(next);
        return true;
      } catch (e: any) {
        if (settingsRevRef.current === myRev) {
          settingsRef.current = prev;
          setSettings(prev);
        }
        showBanner(`Could not save setting: ${e?.message || e}`);
        return false;
      }
    },
    [showBanner]
  );

  const handleCaptionPrefsChange = useCallback(
    (enabled: boolean, model?: AppSettings["captionModel"]) => {
      updateSettings((prev) => ({
        ...prev,
        aiCaptionsEnabled: enabled,
        captionModel: model ?? prev.captionModel ?? "distil-medium.en",
      }));
    },
    [updateSettings]
  );

  // Auto-arm & prune Followed Auto-Record slots AND notifiedChannelIds 5m alerts
  const syncAutomationsFromEpg = useCallback(
    async (epgMap: Record<number, ChannelSchedule>, chs: Channel[], curSettings: AppSettings) => {
      const now = Date.now();
      const chMap = new Map(chs.map((c) => [c.id, c]));

      const existing = await api.getScheduled();
      const existingIds = new Set(existing.map((s) => s.id));
      let latestScheduled = existing;

      // Cancel pending FOLLOW_RULE schedules if user turned off auto-record / unfollowed the show
      for (const s of existing) {
        if (s.source === "FOLLOW_RULE" && s.status === "PENDING" && s.endEpoch > now) {
          if (!matchesFollowRule(s.showTitle, curSettings.autoRecordShows)) {
            latestScheduled = await api.cancelScheduled(s.id);
          }
        }
      }

      if (curSettings.autoRecordShows.length > 0) {
        for (const ch of chs) {
          for (const s of epgMap[ch.id]?.slots || []) {
            if (s.startEpoch <= now + 60_000) continue;
            if (!matchesFollowRule(s.title, curSettings.autoRecordShows)) continue;
            const sid = `${ch.id}_${s.startEpoch}`;
            if (existingIds.has(sid)) continue;
            existingIds.add(sid);
            latestScheduled = await api.scheduleRecording({
              id: sid,
              channelId: ch.id,
              channelName: ch.name,
              showTitle: s.title,
              startEpoch: s.startEpoch,
              endEpoch: s.endEpoch,
              source: "FOLLOW_RULE",
              status: "PENDING",
              recordingId: null,
            });
          }
        }
      }
      if (latestScheduled !== existing) {
        setScheduled(latestScheduled);
      }

      const existingAlerts = await api.getAlerts();
      const alertMap = new Map<string, ScheduledAlert>();
      let changed = false;

      // Keep all manual reminders; prune stale auto_* alerts whose channel/show is no longer subscribed
      for (const a of existingAlerts) {
        if (!a.id.startsWith("auto_")) {
          alertMap.set(a.id, a);
          continue;
        }
        const stillChannel = curSettings.notifiedChannelIds.includes(a.channelId);
        const stillFollow = matchesFollowRule(a.showTitle, curSettings.followedShows);
        if ((stillChannel || stillFollow) && a.endEpoch > now) {
          alertMap.set(a.id, a);
        } else {
          changed = true;
        }
      }

      if (curSettings.notifiedChannelIds.length > 0 || curSettings.followedShows.length > 0) {
        for (const ch of chs) {
          const chNotif = curSettings.notifiedChannelIds.includes(ch.id);
          const nextSlots = (epgMap[ch.id]?.slots || [])
            .filter((s) => s.startEpoch - 5 * 60_000 > now)
            .slice(0, 3);
          for (const s of nextSlots) {
            const followHit = matchesFollowRule(s.title, curSettings.followedShows);
            if (!chNotif && !followHit) continue;
            const aid = `auto_${ch.id}_${s.startEpoch}`;
            if (alertMap.has(aid)) continue;
            alertMap.set(aid, {
              id: aid,
              channelId: ch.id,
              channelName: chMap.get(ch.id)?.name || ch.name,
              showTitle: s.title,
              startEpoch: s.startEpoch,
              endEpoch: s.endEpoch,
              triggerEpoch: s.startEpoch - 5 * 60_000,
              reason: followHit ? "Followed show" : "Channel alert",
            });
            changed = true;
          }
        }
      }

      if (changed) {
        // Prioritize manual Reminder (rem_*) alerts before capping auto_* alerts to 80
        const all = Array.from(alertMap.values());
        const manual = all.filter((a) => !a.id.startsWith("auto_")).sort((a, b) => a.triggerEpoch - b.triggerEpoch);
        const auto = all.filter((a) => a.id.startsWith("auto_")).sort((a, b) => a.triggerEpoch - b.triggerEpoch);
        const kept = [...manual, ...auto].slice(0, 80).sort((a, b) => a.triggerEpoch - b.triggerEpoch);
        await api.saveAlerts(kept);
      }
    },
    []
  );

  // Fetch Cloudflare Edge Daily Top 5 Picks (zero client API keys, stale-request guarded)
  const refreshHighlights = useCallback(
    async (notify = false): Promise<boolean> => {
      const reqId = ++highlightsReqRef.current;
      setAiLoading(true);
      setAiError(null);
      try {
        const fresh = await fetchCloudflareHighlights(settingsRef.current.workerBaseUrl);
        if (reqId !== highlightsReqRef.current) return false;
        if (!fresh) {
          setAiError("Could not reach Cloudflare Edge highlights right now.");
          if (notify) showBanner("Highlights refresh failed — using cached picks");
          return false;
        }
        setCuration(fresh);
        await api.saveAiCache(JSON.stringify(fresh)).catch(() => {});
        const count = fresh.topPicks.length;
        const timeStr = formatIstTime(fresh.updatedAtMs);
        const status =
          count > 0
            ? `Cloudflare Edge · ${count} pick${count === 1 ? "" : "s"} · ${timeStr}`
            : `Cloudflare Edge · synced ${timeStr}`;
        await updateSettings((prev) => ({
          ...prev,
          lastAiSyncDate: fresh.istDate || getIstDateString(),
          lastAiSyncStatus: status,
        }));
        if (notify) showBanner(`Synced ${count} Daily Pick${count === 1 ? "" : "s"} from Cloudflare Edge`);
        return true;
      } catch (e: any) {
        if (reqId !== highlightsReqRef.current) return false;
        setAiError(e?.message || "Highlights sync failed");
        if (notify) showBanner("Highlights sync failed — using cached picks");
        return false;
      } finally {
        if (reqId === highlightsReqRef.current) setAiLoading(false);
      }
    },
    [updateSettings, showBanner]
  );

  // Initial bootstrap (35ch remote sync + proxy token + bookmarks + cached/live Cloudflare picks)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [port, token, s, recs, sched, rawAi, ds, allBm] = await Promise.all([
          api.getProxyPort(),
          api.getProxyToken(),
          api.getSettings(),
          api.getRecordings(),
          api.getScheduled(),
          api.getAiCache(),
          api.getDvrStatus(),
          api.getAllDvrBookmarks().catch(() => ({} as Record<string, DvrBookmark[]>)),
        ]);
        if (cancelled) return;
        const cleanedSettings =
          s.lastChannelId && PC_EXCLUDED_CHANNEL_IDS.has(s.lastChannelId)
            ? { ...s, lastChannelId: null }
            : s;
        settingsRef.current = cleanedSettings;
        setProxyPort(port);
        setProxyToken(token);
        setSettings(cleanedSettings);
        setSettingsLoaded(true);
        setRecordings(recs);
        setScheduled(sched);
        setDvrStatus(ds);

        const counts: Record<string, number> = {};
        for (const [recId, list] of Object.entries(allBm)) {
          if (Array.isArray(list) && list.length > 0) counts[recId] = list.length;
        }
        setBookmarkCounts(counts);

        if (rawAi) {
          const parsedCache = parseCloudflareHighlights(rawAi);
          if (parsedCache) {
            const todayIst = getIstDateString();
            const liveOrFuture = parsedCache.topPicks.filter((p) => p.endEpoch > Date.now());
            if (parsedCache.istDate === todayIst && liveOrFuture.length > 0) {
              setCuration({ ...parsedCache, topPicks: liveOrFuture });
            }
          } else {
            try {
              const legacy = JSON.parse(rawAi) as DailyAiCuration;
              const now = Date.now();
              const valid = (legacy.topPicks || []).filter(
                (p) => p.endEpoch > now && !PC_EXCLUDED_CHANNEL_IDS.has(p.channelId)
              );
              if (legacy.istDate === getIstDateString() && valid.length > 0) {
                setCuration({ ...legacy, topPicks: valid });
              }
            } catch {}
          }
        }

        const chs = await loadChannels(cleanedSettings.workerBaseUrl);
        if (cancelled) return;
        setChannels(chs);

        const epg = await fetchNowNextEpg(cleanedSettings.workerBaseUrl, port, false, token).catch(() => ({}));
        if (cancelled) return;
        if (Object.keys(epg).length > 0) {
          setSchedules(epg);
          syncAutomationsFromEpg(epg, chs, cleanedSettings).catch(() => {});
        }

        if (!cancelled) {
          refreshHighlights(false).catch(() => {});
        }
      } catch (e: any) {
        if (!cancelled) showBanner(`Startup error: ${e?.message || e}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [showBanner, syncAutomationsFromEpg, refreshHighlights]);

  // Listen to Rust tray / scheduler DVR updates & fired 5m alerts (stable subscription, zero churn!)
  useEffect(() => {
    let disposed = false;
    let dvrOff: (() => void) | null = null;
    let alertOff: (() => void) | null = null;

    listen<boolean>("vibetv://dvr-changed", async () => {
      try {
        const [ds, recs, sched] = await Promise.all([
          api.getDvrStatus(),
          api.getRecordings(),
          api.getScheduled(),
        ]);
        if (!disposed) {
          setDvrStatus(ds);
          setRecordings(recs);
          setScheduled(sched);
        }
      } catch {}
    })
      .then((fn) => {
        if (disposed) fn();
        else dvrOff = fn;
      })
      .catch(() => {});

    listen<ScheduledAlert>("vibetv://alert-fired", (ev) => {
      const a = ev.payload;
      showBanner(
        `Starting in 5m: ${a.showTitle} (${a.channelName})`,
        "Watch",
        () => {
          const ch = channelsRef.current.find((c) => c.id === a.channelId);
          if (ch) {
            setPlayingRecording(null);
            setPlayingChannel(ch);
          }
        },
        7000
      );
    })
      .then((fn) => {
        if (disposed) fn();
        else alertOff = fn;
      })
      .catch(() => {});

    return () => {
      disposed = true;
      dvrOff?.();
      alertOff?.();
    };
  }, [showBanner]);

  // Poll DVR elapsed ONLY while actively recording (0% CPU when idle!)
  useEffect(() => {
    if (!dvrStatus.isRecording) return;
    const id = window.setInterval(() => {
      api.getDvrStatus().then(setDvrStatus).catch(() => {});
    }, 1000);
    return () => window.clearInterval(id);
  }, [dvrStatus.isRecording]);

  // Refresh EPG every 60s when window is visible (never wipe cached EPG on offline empty result!)
  useEffect(() => {
    if (!settings.workerBaseUrl || !channels.length) return;
    const id = window.setInterval(async () => {
      if (document.hidden) return;
      const epg = await fetchNowNextEpg(settingsRef.current.workerBaseUrl, proxyPort, false, proxyToken).catch(
        () => null
      );
      if (epg && Object.keys(epg).length > 0) {
        setSchedules(epg);
        syncAutomationsFromEpg(epg, channels, settingsRef.current).catch(() => {});
      }
    }, 60_000);
    return () => window.clearInterval(id);
  }, [settings.workerBaseUrl, proxyPort, proxyToken, channels, syncAutomationsFromEpg]);

  const exitPlayerCleanly = useCallback(async () => {
    if (isPip) {
      await api.togglePip().catch(() => {});
      setIsPip(false);
    }
    const win = getCurrentWindow();
    if (await win.isFullscreen().catch(() => false)) {
      await win.setFullscreen(false).catch(() => {});
    }
    setPlayingChannel(null);
    setPlayingRecording(null);
  }, [isPip]);

  const handleSync = useCallback(async () => {
    setSyncing(true);
    try {
      const [chs, epg] = await Promise.all([
        loadChannels(settingsRef.current.workerBaseUrl).catch(() => channels),
        fetchNowNextEpg(settingsRef.current.workerBaseUrl, proxyPort, true, proxyToken),
      ]);
      setChannels(chs);
      const hasEpg = Object.keys(epg).length > 0;
      if (hasEpg) {
        setSchedules(epg);
        await syncAutomationsFromEpg(epg, chs, settingsRef.current);
      }
      const recs = await api.getRecordings();
      setRecordings(recs);
      const picksOk = await refreshHighlights(false);
      if (hasEpg && picksOk) {
        showBanner(`Synced ${chs.length} channels, live EPG & Daily Picks`);
      } else if (hasEpg) {
        showBanner(`Synced ${chs.length} channels & EPG (using cached Daily Picks)`);
      } else {
        showBanner("Offline or EPG unavailable — keeping cached guide");
      }
    } catch {
      showBanner("Sync failed — using cached guide");
    } finally {
      setSyncing(false);
    }
  }, [channels, proxyPort, proxyToken, syncAutomationsFromEpg, refreshHighlights, showBanner]);

  const modalOpen =
    guideChannelId !== null || showChannelsDrawer || showSettings || showNotifyModal || showShortcuts;

  // Global PC Keyboard Shortcuts (1/2/3, Ctrl+K, G, S, R, ?, Esc)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowSettings(false);
        setShowNotifyModal(false);
        setShowChannelsDrawer(false);
        setGuideChannelId(null);
        setShowShortcuts(false);
        Promise.resolve(playingChannel ? exitPlayerCleanly() : undefined).finally(() => {
          requestAnimationFrame(() => requestAnimationFrame(() => searchRef.current?.focus()));
        });
        return;
      }

      if (e.key === "Escape") {
        if (showShortcuts) setShowShortcuts(false);
        else if (showSettings) setShowSettings(false);
        else if (showNotifyModal) setShowNotifyModal(false);
        else if (showChannelsDrawer) setShowChannelsDrawer(false);
        else if (guideChannelId !== null) setGuideChannelId(null);
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === "?" && (!modalOpen || showShortcuts)) {
        e.preventDefault();
        setShowShortcuts((v) => !v);
        return;
      }

      if (modalOpen || playingChannel) return;

      const low = e.key.toLowerCase();
      if (e.key === "1") setActiveTab("live");
      else if (e.key === "2") setActiveTab("today");
      else if (e.key === "3") setActiveTab("library");
      else if (low === "g") setGuideChannelId(channels[0]?.id || 127);
      else if (low === "s") setShowSettings(true);
      else if (low === "r") handleSync();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    playingChannel,
    modalOpen,
    showShortcuts,
    showSettings,
    showNotifyModal,
    showChannelsDrawer,
    guideChannelId,
    channels,
    handleSync,
    exitPlayerCleanly,
  ]);

  // Mindful accumulated session budget timer (ticks ONLY while actively watching!)
  useEffect(() => {
    if (!isWatchingActive || settings.sessionBudgetMin <= 0) return;
    const id = window.setInterval(() => {
      watchedSecRef.current += 5;
      if (watchedSecRef.current >= settings.sessionBudgetMin * 60) {
        watchedSecRef.current = 0;
        showBanner(
          `${settings.sessionBudgetMin}m complete — good time to step away`,
          "Close Player",
          () => {
            exitPlayerCleanly();
          },
          8000
        );
      }
    }, 5000);
    return () => window.clearInterval(id);
  }, [isWatchingActive, settings.sessionBudgetMin, showBanner, exitPlayerCleanly]);

  const handleToggleFavorite = useCallback(
    async (channelId: number) => {
      let added = false;
      await updateSettings((prev) => {
        const exists = prev.favoriteChannelIds.includes(channelId);
        added = !exists;
        return {
          ...prev,
          favoriteChannelIds: exists
            ? prev.favoriteChannelIds.filter((id) => id !== channelId)
            : [...prev.favoriteChannelIds, channelId],
        };
      });
      const ch = channels.find((c) => c.id === channelId);
      showBanner(
        added ? `Added ${ch?.name || "channel"} to Favorites` : `Removed ${ch?.name || "channel"} from Favorites`
      );
    },
    [channels, updateSettings, showBanner]
  );

  const handlePlayChannel = useCallback(
    (ch: Channel) => {
      setPlayingRecording(null);
      setPlayingChannel(ch);
      updateSettings((prev) => ({ ...prev, lastChannelId: ch.id })).catch(() => {});
    },
    [updateSettings]
  );

  const handleToggleRecord = useCallback(
    async (showTitle?: string, activeUrl?: string) => {
      try {
        if (dvrStatus.isRecording) {
          const saved = await api.stopDvrRecording();
          setDvrStatus(await api.getDvrStatus());
          setRecordings(await api.getRecordings());
          if (saved) {
            showBanner(
              `Saved (${formatBytes(saved.sizeBytes)})`,
              "Play",
              () => {
                const ch =
                  channels.find((c) => c.id === saved.channelId) ||
                  ({
                    id: saved.channelId,
                    name: saved.channelName,
                    category: "Saved Recording",
                    streamUrl: "",
                  } as Channel);
                setPlayingChannel(ch);
                setPlayingRecording(saved);
              },
              6000
            );
          }
        } else if (playingChannel) {
          const title = showTitle || playingChannel.name;
          const st = await api.startDvrRecording({
            channelId: playingChannel.id,
            channelName: playingChannel.name,
            streamUrl: activeUrl || playingChannel.streamUrl,
            showTitle: title,
            retentionMode: "WATCH_LATER",
          });
          setDvrStatus(st);
          showBanner(`Recording "${title}" in background (stays alive in tray)`);
        }
      } catch (e: any) {
        showBanner(`Recording failed: ${e?.message || e}`);
      }
    },
    [dvrStatus.isRecording, playingChannel, channels, showBanner]
  );

  const handleSaveLaterPick = useCallback(
    async (pick: AiPick) => {
      const ch = channels.find((c) => c.id === pick.channelId);
      if (!ch) return;
      if (pick.endEpoch <= Date.now()) {
        showBanner("This show has already ended");
        return;
      }
      try {
        const dur = Math.max(60, Math.floor((pick.endEpoch - Date.now()) / 1000));
        const st = await api.startDvrRecording({
          channelId: ch.id,
          channelName: ch.name,
          streamUrl: ch.streamUrl,
          showTitle: pick.title,
          retentionMode: "WATCH_LATER",
          maxDurationSec: dur,
        });
        setDvrStatus(st);
        showBanner(`Saving "${pick.title}" to DVR folder`);
      } catch (e: any) {
        showBanner(`Could not start recording: ${e?.message || e}`);
      }
    },
    [channels, showBanner]
  );

  const handleScheduleShow = useCallback(
    async (ch: Channel, show: EpgShow, source: ScheduledRecording["source"] = "MANUAL") => {
      if (show.endEpoch <= Date.now()) {
        showBanner("Cannot auto-record a show that already ended");
        return;
      }
      try {
        const updated = await api.scheduleRecording({
          id: `${ch.id}_${show.startEpoch}`,
          channelId: ch.id,
          channelName: ch.name,
          showTitle: show.title,
          startEpoch: show.startEpoch,
          endEpoch: show.endEpoch,
          source,
          status: "PENDING",
          recordingId: null,
        });
        setScheduled(updated);
        showBanner(`Auto-Record armed: ${show.title}`);
      } catch (e: any) {
        showBanner(`Schedule failed: ${e?.message || e}`);
      }
    },
    [showBanner]
  );

  const handleRemindShow = useCallback(
    async (ch: Channel, show: EpgShow) => {
      if (show.endEpoch <= Date.now()) {
        showBanner("This show has already ended");
        return;
      }
      try {
        const existing = await api.getAlerts();
        const id = `rem_${ch.id}_${show.startEpoch}`;
        const triggerEpoch = Math.max(Date.now() + 5000, show.startEpoch - 5 * 60_000);
        await api.saveAlerts([
          ...existing.filter((a) => a.id !== id),
          {
            id,
            channelId: ch.id,
            channelName: ch.name,
            showTitle: show.title,
            startEpoch: show.startEpoch,
            endEpoch: show.endEpoch,
            triggerEpoch,
            reason: "Reminder",
          },
        ]);
        showBanner(`Toast alert set 5m before "${show.title}"`);
      } catch (e: any) {
        showBanner(`Reminder failed: ${e?.message || e}`);
      }
    },
    [showBanner]
  );

  const handleToggleFollow = useCallback(
    async (title: string) => {
      let nowFollowing = false;
      await updateSettings((prev) => {
        const exists = prev.followedShows.some((s) => s.toLowerCase() === title.toLowerCase());
        nowFollowing = !exists;
        return {
          ...prev,
          followedShows: exists
            ? prev.followedShows.filter((s) => s.toLowerCase() !== title.toLowerCase())
            : [...prev.followedShows, title],
          autoRecordShows: exists
            ? prev.autoRecordShows.filter((s) => s.toLowerCase() !== title.toLowerCase())
            : prev.autoRecordShows,
        };
      });
      showBanner(nowFollowing ? `Following "${title}"` : `Unfollowed "${title}"`);
      syncAutomationsFromEpg(schedules, channels, settingsRef.current).catch(() => {});
    },
    [updateSettings, showBanner, syncAutomationsFromEpg, schedules, channels]
  );

  const handleDeleteWithUndo = useCallback(
    (rec: DvrRecording) => {
      if (deleteTimersRef.current.has(rec.id)) return;
      setPendingDeleteIds((prev) => (prev.includes(rec.id) ? prev : [...prev, rec.id]));
      const t = window.setTimeout(async () => {
        deleteTimersRef.current.delete(rec.id);
        try {
          await api.deleteDvrRecording(rec.id);
          setRecordings(await api.getRecordings());
          setBookmarkCounts((prev) => {
            const copy = { ...prev };
            delete copy[rec.id];
            return copy;
          });
        } catch (e: any) {
          showBanner(`Delete failed: ${e?.message || e}`);
        } finally {
          setPendingDeleteIds((prev) => prev.filter((id) => id !== rec.id));
        }
      }, 3600);
      deleteTimersRef.current.set(rec.id, t);
      showBanner(
        `Deleted "${rec.showTitle}"`,
        "Undo",
        () => {
          const timer = deleteTimersRef.current.get(rec.id);
          if (timer) window.clearTimeout(timer);
          deleteTimersRef.current.delete(rec.id);
          setPendingDeleteIds((prev) => prev.filter((id) => id !== rec.id));
        },
        3500
      );
    },
    [showBanner]
  );

  const handleTogglePip = useCallback(async () => {
    try {
      const next = await api.togglePip();
      setIsPip(next);
    } catch (e: any) {
      showBanner(`PiP unavailable: ${e?.message || e}`);
    }
  }, [showBanner]);

  const handleZap = useCallback(
    (delta: number) => {
      if (!channels.length) return;
      const curIdx = channels.findIndex((c) => c.id === playingChannel?.id);
      const nextIdx = (Math.max(0, curIdx) + delta + channels.length) % channels.length;
      handlePlayChannel(channels[nextIdx]);
    },
    [channels, playingChannel, handlePlayChannel]
  );

  const handleBookmarksChanged = useCallback((recordingId: string, list: DvrBookmark[]) => {
    setBookmarkCounts((prev) => ({
      ...prev,
      [recordingId]: list.length,
    }));
  }, []);

  return (
    <div
      className="w-screen h-screen flex flex-col overflow-hidden"
      style={{ color: "var(--text-primary)" }}
    >
      {!isPip && (
        <TitleBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchRef={searchRef}
          syncing={syncing}
          isRecording={dvrStatus.isRecording}
          syncCode={settings.syncCode}
          onSync={handleSync}
          onOpenGuide={() => setGuideChannelId(playingChannel?.id || channels[0]?.id || 127)}
          onOpenSettings={() => setShowSettings(true)}
          onOpenShortcuts={() => setShowShortcuts(true)}
        />
      )}

      <main className="flex-1 min-h-0 relative">
        {activeTab === "live" && (
          <LiveView
            channels={channels}
            schedules={schedules}
            favoriteIds={settings.favoriteChannelIds}
            lastChannelId={settings.lastChannelId}
            searchQuery={searchQuery}
            onPlay={handlePlayChannel}
            onToggleFavorite={handleToggleFavorite}
            onOpenGuide={(ch) => setGuideChannelId(ch.id)}
          />
        )}

        {activeTab === "today" && (
          <TodayView
            channels={channels}
            curation={curation}
            settings={settings}
            loading={aiLoading}
            error={aiError}
            onRefresh={() => refreshHighlights(true)}
            onOpenSettings={() => setShowSettings(true)}
            onPlayChannel={handlePlayChannel}
            onSaveLater={handleSaveLaterPick}
            onRemind5m={(pick) => {
              const ch = channels.find((c) => c.id === pick.channelId);
              if (ch) handleRemindShow(ch, pick);
            }}
            onAutoRecord={(pick) => {
              const ch = channels.find((c) => c.id === pick.channelId);
              if (ch) handleScheduleShow(ch, pick, "AI_PICK");
            }}
            onToggleFollow={handleToggleFollow}
            onSkip={async (title) => {
              const key = title.trim().toLowerCase();
              const now = Date.now();
              await updateSettings((prev) => {
                const pruned: Record<string, number> = {};
                for (const [k, exp] of Object.entries(prev.dismissedShows || {})) {
                  if (typeof exp === "number" && exp > now) pruned[k] = exp;
                }
                pruned[key] = now + 7 * 24 * 3600 * 1000;
                return { ...prev, dismissedShows: pruned };
              });
              showBanner(`Skipped "${title}" for 7 days`);
            }}
          />
        )}

        {activeTab === "library" && (
          <LibraryView
            settings={settings}
            dvrStatus={dvrStatus}
            recordings={recordings}
            scheduled={scheduled}
            pendingDeleteIds={pendingDeleteIds}
            bookmarkCounts={bookmarkCounts}
            onStopActiveRecording={() => handleToggleRecord()}
            onPlayRecording={(rec) => {
              const ch =
                channels.find((c) => c.id === rec.channelId) ||
                ({
                  id: rec.channelId,
                  name: rec.channelName,
                  category: "Saved Recording",
                  streamUrl: "",
                } as Channel);
              setPlayingChannel(ch);
              setPlayingRecording(rec);
            }}
            onTogglePin={async (rec) => {
              try {
                const nextMode = rec.retentionMode === "PINNED" ? "WATCH_LATER" : "PINNED";
                setRecordings(await api.updateRecordingMeta(rec.id, nextMode, undefined));
              } catch (e: any) {
                showBanner(`Update failed: ${e?.message || e}`);
              }
            }}
            onDeleteRecording={handleDeleteWithUndo}
            onOpenFolder={(fp) =>
              api.openDvrFolder(fp).catch((e: any) => showBanner(`Cannot open folder: ${e?.message || e}`))
            }
            onCleanNow={async () => {
              try {
                const freed = await api.cleanDvrStorage();
                setRecordings(await api.getRecordings());
                showBanner(freed > 0 ? `Cleaned ${formatBytes(freed)}` : "Vault already clean");
              } catch (e: any) {
                showBanner(`Cleanup failed: ${e?.message || e}`);
              }
            }}
            onCancelScheduled={async (id) => {
              try {
                setScheduled(await api.cancelScheduled(id));
                showBanner("Auto-Record cancelled");
              } catch (e: any) {
                showBanner(`Cancel failed: ${e?.message || e}`);
              }
            }}
            onToggleFollowAutoRec={async (show) => {
              let enabled = false;
              await updateSettings((prev) => {
                const exists = prev.autoRecordShows.some((a) => a.toLowerCase() === show.toLowerCase());
                enabled = !exists;
                return {
                  ...prev,
                  autoRecordShows: exists
                    ? prev.autoRecordShows.filter((a) => a.toLowerCase() !== show.toLowerCase())
                    : [...prev.autoRecordShows, show],
                };
              });
              syncAutomationsFromEpg(schedules, channels, settingsRef.current).catch(() => {});
              showBanner(enabled ? `Auto-Rec enabled for "${show}"` : `Auto-Rec off for "${show}"`);
            }}
            onRemoveFollow={handleToggleFollow}
            onOpenNotifyChannels={() => setShowNotifyModal(true)}
          />
        )}
      </main>

      {playingChannel && proxyPort > 0 && proxyToken && (
        <PlayerView
          channel={playingChannel}
          recording={playingRecording}
          channels={channels}
          schedule={schedules[playingChannel.id]}
          settings={settings}
          proxyPort={proxyPort}
          proxyToken={proxyToken}
          dvrStatus={dvrStatus}
          isPip={isPip}
          modalOpen={modalOpen}
          onTogglePip={handleTogglePip}
          onBack={exitPlayerCleanly}
          onZap={handleZap}
          onSelectChannel={handlePlayChannel}
          onToggleFavorite={handleToggleFavorite}
          onToggleRecord={handleToggleRecord}
          onOpenGuide={() => setGuideChannelId(playingChannel.id)}
          onOpenChannels={() => setShowChannelsDrawer(true)}
          onOpenShortcuts={() => setShowShortcuts(true)}
          onVolumeChange={(v) => updateSettings((prev) => ({ ...prev, volume: v }))}
          onDspModeChange={(mode) => updateSettings((prev) => ({ ...prev, audioDspMode: mode }))}
          onBookmarksChanged={handleBookmarksChanged}
          onCaptionPrefsChange={handleCaptionPrefsChange}
          onBanner={showBanner}
          onRecordingEnded={async (rec) => {
            try {
              setRecordings(await api.updateRecordingMeta(rec.id, undefined, true));
            } catch {}
            showBanner(
              `Finished "${rec.showTitle}"`,
              "Library",
              () => {
                exitPlayerCleanly();
                setActiveTab("library");
              },
              6000
            );
          }}
          onWatchActiveChange={setIsWatchingActive}
        />
      )}

      {guideChannelId !== null && (
        <EpgGuideModal
          channels={channels}
          initialChannelId={guideChannelId}
          workerBaseUrl={settings.workerBaseUrl}
          proxyPort={proxyPort}
          proxyToken={proxyToken}
          onClose={() => setGuideChannelId(null)}
          onTune={handlePlayChannel}
          onSchedule={(ch, s) => handleScheduleShow(ch, s)}
          onRemind={handleRemindShow}
        />
      )}

      {showChannelsDrawer && playingChannel && (
        <ChannelDrawerModal
          channels={channels}
          currentChannelId={playingChannel.id}
          onSelect={handlePlayChannel}
          onClose={() => setShowChannelsDrawer(false)}
        />
      )}

      {showNotifyModal && (
        <NotifyFollowsModal
          channels={channels}
          settings={settings}
          onSave={async (patch) => {
            const ok = await updateSettings(patch);
            if (ok) {
              syncAutomationsFromEpg(schedules, channels, settingsRef.current).catch(() => {});
              showBanner("Alerts & follows saved");
            }
          }}
          onClose={() => setShowNotifyModal(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          onSave={async (patch, silent) => {
            const ok = await updateSettings(patch);
            if (ok && !silent) showBanner("Settings saved");
            return ok;
          }}
          onImported={(updated) => {
            settingsRef.current = updated;
            setSettings(updated);
          }}
          onRefreshPicks={() => refreshHighlights(true)}
          onClose={() => setShowSettings(false)}
          onBanner={showBanner}
        />
      )}

      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}

      {banner && (
        <GlassBanner
          message={banner.message}
          isPip={isPip}
          darkOverlay={Boolean(playingChannel) || isPip}
          actionLabel={banner.actionLabel}
          onAction={() => {
            banner.onAction?.();
            setBanner(null);
          }}
          onClose={() => setBanner(null)}
        />
      )}
    </div>
  );
}
