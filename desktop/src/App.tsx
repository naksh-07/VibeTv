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
  DvrRecording,
  EpgShow,
  ScheduledAlert,
  ScheduledRecording,
} from "./types";
import {
  api,
  fetchNowNextEpg,
  formatBytes,
  getIstDateString,
  loadBundledChannels,
  matchesFollowRule,
} from "./services/api";
import { runDailyGeminiCuration } from "./services/gemini";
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
  aiEnabled: false,
  geminiApiKey: "",
  geminiModel: "gemini-3.5-flash-lite",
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
  const [channels, setChannels] = useState<Channel[]>([]);
  const [schedules, setSchedules] = useState<Record<number, ChannelSchedule>>({});
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const settingsRef = useRef<AppSettings>(DEFAULT_SETTINGS);
  const [recordings, setRecordings] = useState<DvrRecording[]>([]);
  const [scheduled, setScheduled] = useState<ScheduledRecording[]>([]);
  const [dvrStatus, setDvrStatus] = useState<ActiveDvrStatus>({
    isRecording: false,
    id: null,
    channelId: null,
    channelName: null,
    showTitle: null,
    elapsedSec: 0,
    filePath: null,
  });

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

  // AI curator (attemptedDateRef prevents infinite retry loop on error!)
  const [curation, setCuration] = useState<DailyAiCuration | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const attemptedAiDateRef = useRef<string | null>(null);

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

  // Cleanup all pending timers on unmount
  useEffect(() => {
    return () => {
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      deleteTimersRef.current.forEach((t) => window.clearTimeout(t));
      deleteTimersRef.current.clear();
    };
  }, []);

  // Functional updateSettings backed by settingsRef with rollback on IPC error!
  const updateSettings = useCallback(
    async (updater: AppSettings | Partial<AppSettings> | ((prev: AppSettings) => AppSettings)): Promise<boolean> => {
      const prev = settingsRef.current;
      const next =
        typeof updater === "function"
          ? updater(prev)
          : { ...prev, ...updater };
      settingsRef.current = next;
      setSettings(next);
      try {
        await api.saveSettings(next);
        return true;
      } catch (e: any) {
        settingsRef.current = prev;
        setSettings(prev);
        showBanner(`Could not save setting: ${e?.message || e}`);
        return false;
      }
    },
    [showBanner]
  );

  // Auto-arm both Followed Auto-Record slots AND notifiedChannelIds 5m alerts
  const syncAutomationsFromEpg = useCallback(
    async (epgMap: Record<number, ChannelSchedule>, chs: Channel[], curSettings: AppSettings) => {
      const now = Date.now();

      // 1. Auto-Record rules for Followed Shows
      if (curSettings.autoRecordShows.length > 0) {
        const existing = await api.getScheduled();
        const existingIds = new Set(existing.map((s) => s.id));
        for (const ch of chs) {
          for (const s of epgMap[ch.id]?.slots || []) {
            if (s.startEpoch <= now + 60_000) continue;
            if (!matchesFollowRule(s.title, curSettings.autoRecordShows)) continue;
            const sid = `${ch.id}_${s.startEpoch}`;
            if (existingIds.has(sid)) continue;
            existingIds.add(sid);
            const updated = await api.scheduleRecording({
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
            setScheduled(updated);
          }
        }
      }

      // 2. 5m pre-show Toast alerts for notifiedChannelIds & followed shows (skip already-passed trigger window!)
      if (curSettings.notifiedChannelIds.length > 0 || curSettings.followedShows.length > 0) {
        const existingAlerts = await api.getAlerts();
        const alertMap = new Map(existingAlerts.map((a) => [a.id, a]));
        let changed = false;
        for (const ch of chs) {
          const chNotif = curSettings.notifiedChannelIds.includes(ch.id);
          const nextSlots = (epgMap[ch.id]?.slots || []).filter((s) => s.startEpoch - 5 * 60_000 > now).slice(0, 3);
          for (const s of nextSlots) {
            const followHit = matchesFollowRule(s.title, curSettings.followedShows);
            if (!chNotif && !followHit) continue;
            const aid = `auto_${ch.id}_${s.startEpoch}`;
            if (alertMap.has(aid)) continue;
            alertMap.set(aid, {
              id: aid,
              channelId: ch.id,
              channelName: ch.name,
              showTitle: s.title,
              startEpoch: s.startEpoch,
              endEpoch: s.endEpoch,
              triggerEpoch: s.startEpoch - 5 * 60_000,
              reason: followHit ? "Followed show" : "Channel alert",
            });
            changed = true;
          }
        }
        if (changed) {
          const sorted = Array.from(alertMap.values())
            .sort((a, b) => a.triggerEpoch - b.triggerEpoch)
            .slice(0, 80);
          await api.saveAlerts(sorted);
        }
      }
    },
    []
  );

  // Initial bootstrap
  useEffect(() => {
    (async () => {
      try {
        const [port, s, chs, recs, sched, rawAi, ds] = await Promise.all([
          api.getProxyPort(),
          api.getSettings(),
          loadBundledChannels(),
          api.getRecordings(),
          api.getScheduled(),
          api.getAiCache(),
          api.getDvrStatus(),
        ]);
        settingsRef.current = s;
        setProxyPort(port);
        setSettings(s);
        setChannels(chs);
        setRecordings(recs);
        setScheduled(sched);
        setDvrStatus(ds);
        if (rawAi) {
          try {
            setCuration(JSON.parse(rawAi) as DailyAiCuration);
          } catch {}
        }
        const epg = await fetchNowNextEpg(s.workerBaseUrl, port).catch(() => ({}));
        setSchedules(epg);
        if (Object.keys(epg).length > 0) {
          syncAutomationsFromEpg(epg, chs, s).catch(() => {});
        }
      } catch (e: any) {
        showBanner(`Startup error: ${e?.message || e}`);
      }
    })();
  }, [showBanner, syncAutomationsFromEpg]);

  // Listen to Rust tray / scheduler DVR updates & fired 5m alerts
  useEffect(() => {
    const unsubDvr = listen<boolean>("vibetv://dvr-changed", async () => {
      const [ds, recs, sched] = await Promise.all([
        api.getDvrStatus(),
        api.getRecordings(),
        api.getScheduled(),
      ]);
      setDvrStatus(ds);
      setRecordings(recs);
      setScheduled(sched);
    });
    const unsubAlert = listen<ScheduledAlert>("vibetv://alert-fired", (ev) => {
      const a = ev.payload;
      showBanner(
        `Starting in 5m: ${a.showTitle} (${a.channelName})`,
        "Watch",
        () => {
          const ch = channels.find((c) => c.id === a.channelId);
          if (ch) {
            setPlayingRecording(null);
            setPlayingChannel(ch);
          }
        },
        7000
      );
    });
    return () => {
      unsubDvr.then((f) => f());
      unsubAlert.then((f) => f());
    };
  }, [channels, showBanner]);

  // Poll DVR elapsed ONLY while actively recording (0% CPU when idle!)
  useEffect(() => {
    if (!dvrStatus.isRecording) return;
    const id = window.setInterval(async () => {
      const ds = await api.getDvrStatus();
      setDvrStatus(ds);
    }, 1000);
    return () => window.clearInterval(id);
  }, [dvrStatus.isRecording]);

  // Refresh EPG every 60s when window is visible
  useEffect(() => {
    if (!settings.workerBaseUrl || !channels.length) return;
    const id = window.setInterval(async () => {
      if (document.hidden) return;
      const epg = await fetchNowNextEpg(settingsRef.current.workerBaseUrl, proxyPort).catch(() => null);
      if (epg) {
        setSchedules(epg);
        syncAutomationsFromEpg(epg, channels, settingsRef.current).catch(() => {});
      }
    }, 60_000);
    return () => window.clearInterval(id);
  }, [settings.workerBaseUrl, proxyPort, channels, syncAutomationsFromEpg]);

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
      const epg = await fetchNowNextEpg(settingsRef.current.workerBaseUrl, proxyPort, true);
      setSchedules(epg);
      await syncAutomationsFromEpg(epg, channels, settingsRef.current);
      const recs = await api.getRecordings();
      setRecordings(recs);
      showBanner("Synced live EPG & library");
    } catch {
      showBanner("EPG sync failed — using cached guide");
    } finally {
      setSyncing(false);
    }
  }, [channels, proxyPort, syncAutomationsFromEpg, showBanner]);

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

      // Skip single-key shortcuts when modifiers held, typing inside inputs/modals, or inside active Player
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)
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

  const handleRunAi = useCallback(async () => {
    if (!channels.length) return;
    const today = getIstDateString();
    attemptedAiDateRef.current = today;
    setAiLoading(true);
    setAiError(null);
    try {
      const { curation: fresh, modelUsed } = await runDailyGeminiCuration(
        channels,
        settingsRef.current,
        proxyPort
      );
      setCuration(fresh);
      await api.saveAiCache(JSON.stringify(fresh));
      await updateSettings((prev) => ({
        ...prev,
        geminiModel: modelUsed,
        lastAiSyncDate: today,
        lastAiSyncStatus: `${fresh.topPicks.length} picks (${modelUsed})`,
      }));
      showBanner(`Curated ${fresh.topPicks.length} calm picks (${modelUsed})`);
    } catch (e: any) {
      setAiError(e?.message || String(e));
    } finally {
      setAiLoading(false);
    }
  }, [channels, proxyPort, updateSettings, showBanner]);

  // Reset AI attempt guard whenever the API key changes so fixed keys auto-retry cleanly
  useEffect(() => {
    attemptedAiDateRef.current = null;
  }, [settings.geminiApiKey]);

  // Auto-run ONCE per IST date (prevents infinite error retry loop!)
  useEffect(() => {
    const today = getIstDateString();
    if (
      activeTab === "today" &&
      settings.geminiApiKey.trim() &&
      channels.length > 0 &&
      !aiLoading &&
      curation?.istDate !== today &&
      attemptedAiDateRef.current !== today
    ) {
      handleRunAi();
    }
  }, [activeTab, settings.geminiApiKey, channels.length, curation?.istDate, aiLoading, handleRunAi]);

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
      showBanner(added ? `Added ${ch?.name || "channel"} to Favorites` : `Removed ${ch?.name || "channel"} from Favorites`);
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
                const ch = channels.find((c) => c.id === saved.channelId) || channels[0];
                if (ch) {
                  setPlayingChannel(ch);
                  setPlayingRecording(saved);
                }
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
    },
    [updateSettings, showBanner]
  );

  const handleDeleteWithUndo = useCallback(
    (rec: DvrRecording) => {
      setPendingDeleteIds((prev) => (prev.includes(rec.id) ? prev : [...prev, rec.id]));
      const t = window.setTimeout(async () => {
        deleteTimersRef.current.delete(rec.id);
        try {
          await api.deleteDvrRecording(rec.id);
          setRecordings(await api.getRecordings());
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
    const next = await api.togglePip();
    setIsPip(next);
  }, []);

  const handleZap = useCallback(
    (delta: number) => {
      if (!channels.length) return;
      const curIdx = channels.findIndex((c) => c.id === playingChannel?.id);
      const nextIdx = (Math.max(0, curIdx) + delta + channels.length) % channels.length;
      handlePlayChannel(channels[nextIdx]);
    },
    [channels, playingChannel, handlePlayChannel]
  );

  return (
    <div className="w-screen h-screen flex flex-col overflow-hidden text-white">
      {!isPip && (
        <TitleBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchRef={searchRef}
          syncing={syncing}
          isRecording={dvrStatus.isRecording}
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
            onRefresh={handleRunAi}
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
              await updateSettings((prev) => ({
                ...prev,
                dismissedShows: {
                  ...prev.dismissedShows,
                  [key]: Date.now() + 7 * 24 * 3600 * 1000,
                },
              }));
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
            onStopActiveRecording={() => handleToggleRecord()}
            onPlayRecording={(rec) => {
              const ch = channels.find((c) => c.id === rec.channelId) || channels[0];
              if (ch) {
                setPlayingChannel(ch);
                setPlayingRecording(rec);
              }
            }}
            onTogglePin={async (rec) => {
              const nextMode = rec.retentionMode === "PINNED" ? "WATCH_LATER" : "PINNED";
              setRecordings(await api.updateRecordingMeta(rec.id, nextMode, undefined));
            }}
            onDeleteRecording={handleDeleteWithUndo}
            onOpenFolder={(fp) => api.openDvrFolder(fp)}
            onCleanNow={async () => {
              const freed = await api.cleanDvrStorage();
              setRecordings(await api.getRecordings());
              showBanner(freed > 0 ? `Cleaned ${formatBytes(freed)}` : "Vault already clean");
            }}
            onCancelScheduled={async (id) => {
              setScheduled(await api.cancelScheduled(id));
              showBanner("Auto-Record cancelled");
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

      {playingChannel && proxyPort > 0 && (
        <PlayerView
          channel={playingChannel}
          recording={playingRecording}
          channels={channels}
          schedule={schedules[playingChannel.id]}
          settings={settings}
          proxyPort={proxyPort}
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
          onCaptionPrefsChange={(enabled, model) =>
            updateSettings((prev) => ({
              ...prev,
              aiCaptionsEnabled: enabled,
              captionModel: model ?? prev.captionModel ?? "distil-medium.en",
            }))
          }
          onBanner={showBanner}
          onRecordingEnded={async (rec) => {
            setRecordings(await api.updateRecordingMeta(rec.id, undefined, true));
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
          onSave={async (patch) => {
            const ok = await updateSettings(patch);
            if (ok) showBanner("Settings saved");
          }}
          onImported={(updated) => {
            settingsRef.current = updated;
            setSettings(updated);
          }}
          onClose={() => setShowSettings(false)}
          onBanner={showBanner}
        />
      )}

      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}

      {banner && (
        <GlassBanner
          message={banner.message}
          isPip={isPip}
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
