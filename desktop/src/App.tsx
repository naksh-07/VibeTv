import React, { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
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
  ScheduledRecording,
} from "./types";
import {
  api,
  fetchNowNextEpg,
  formatBytes,
  getIstDateString,
  loadBundledChannels,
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

  // AI curator
  const [curation, setCuration] = useState<DailyAiCuration | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Undo delete queue (3.5s Apple-style undo!)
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
        // Sync live EPG silently (rich dist/epg_live.json + JioTV #506 + Worker fallback)
        const epg = await fetchNowNextEpg(s.workerBaseUrl, port).catch(() => ({}));
        setSchedules(epg);
      } catch (e: any) {
        showBanner(`Startup error: ${e?.message || e}`);
      }
    })();
  }, [showBanner]);

  // Listen to Rust tray/scheduler DVR updates
  useEffect(() => {
    const unsubPromise = listen<boolean>("vibetv://dvr-changed", async () => {
      const [ds, recs, sched] = await Promise.all([
        api.getDvrStatus(),
        api.getRecordings(),
        api.getScheduled(),
      ]);
      setDvrStatus(ds);
      setRecordings(recs);
      setScheduled(sched);
    });
    return () => {
      unsubPromise.then((f) => f());
    };
  }, []);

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
    if (!settings.workerBaseUrl) return;
    const id = window.setInterval(async () => {
      if (document.hidden) return;
      const epg = await fetchNowNextEpg(settings.workerBaseUrl, proxyPort).catch(() => null);
      if (epg) setSchedules(epg);
    }, 60_000);
    return () => window.clearInterval(id);
  }, [settings.workerBaseUrl, proxyPort]);

  // Global Ctrl+K search focus & Escape modal dismissal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (playingChannel) setPlayingChannel(null);
        searchRef.current?.focus();
      } else if (e.key === "Escape") {
        if (showSettings) setShowSettings(false);
        else if (showNotifyModal) setShowNotifyModal(false);
        else if (showChannelsDrawer) setShowChannelsDrawer(false);
        else if (guideChannelId !== null) setGuideChannelId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playingChannel, showSettings, showNotifyModal, showChannelsDrawer, guideChannelId]);

  // Mindful accumulated session budget timer (only ticks while watching!)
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
            setPlayingChannel(null);
            setPlayingRecording(null);
          },
          8000
        );
      }
    }, 5000);
    return () => window.clearInterval(id);
  }, [isWatchingActive, settings.sessionBudgetMin, showBanner]);

  const updateSettings = useCallback(async (next: AppSettings) => {
    setSettings(next);
    await api.saveSettings(next);
  }, []);

  // Auto-arm scheduled recordings for Followed Shows with Auto-Rec ON
  const syncFollowAutoRecords = useCallback(
    async (epgMap: Record<number, ChannelSchedule>, chs: Channel[], curSettings: AppSettings) => {
      if (!curSettings.autoRecordShows.length) return;
      const now = Date.now();
      const existing = await api.getScheduled();
      const existingIds = new Set(existing.map((s) => s.id));
      for (const ch of chs) {
        const slots = epgMap[ch.id]?.slots || [];
        for (const s of slots) {
          if (s.startEpoch <= now + 60_000) continue;
          const titleLow = s.title.toLowerCase();
          const matched = curSettings.autoRecordShows.some((r) => {
            const k = r.trim().toLowerCase();
            return k.length >= 2 && (titleLow === k || titleLow.includes(k));
          });
          if (!matched) continue;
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
    },
    []
  );

  const handleSync = useCallback(async () => {
    setSyncing(true);
    try {
      const epg = await fetchNowNextEpg(settings.workerBaseUrl, proxyPort);
      setSchedules(epg);
      await syncFollowAutoRecords(epg, channels, settings);
      const recs = await api.getRecordings();
      setRecordings(recs);
      showBanner("Synced live EPG & library");
    } catch {
      showBanner("EPG sync failed — using cached guide");
    } finally {
      setSyncing(false);
    }
  }, [settings, channels, proxyPort, syncFollowAutoRecords, showBanner]);

  const handleRunAi = useCallback(async () => {
    if (!channels.length) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const { curation: fresh, modelUsed } = await runDailyGeminiCuration(channels, settings, proxyPort);
      setCuration(fresh);
      await api.saveAiCache(JSON.stringify(fresh));
      await updateSettings({
        ...settings,
        geminiModel: modelUsed,
        lastAiSyncDate: getIstDateString(),
        lastAiSyncStatus: `${fresh.topPicks.length} picks (${modelUsed})`,
      });
      showBanner(`Curated ${fresh.topPicks.length} calm picks (${modelUsed})`);
    } catch (e: any) {
      setAiError(e?.message || String(e));
    } finally {
      setAiLoading(false);
    }
  }, [channels, settings, updateSettings, showBanner]);

  // Auto-run once per day when user opens Today tab (never unsolicited background ping!)
  useEffect(() => {
    if (
      activeTab === "today" &&
      settings.geminiApiKey.trim() &&
      channels.length > 0 &&
      !aiLoading &&
      curation?.istDate !== getIstDateString()
    ) {
      handleRunAi();
    }
  }, [activeTab, settings.geminiApiKey, channels.length, curation?.istDate, aiLoading, handleRunAi]);

  const handleToggleFavorite = useCallback(
    async (channelId: number) => {
      const exists = settings.favoriteChannelIds.includes(channelId);
      const nextIds = exists
        ? settings.favoriteChannelIds.filter((id) => id !== channelId)
        : [...settings.favoriteChannelIds, channelId];
      await updateSettings({ ...settings, favoriteChannelIds: nextIds });
      const ch = channels.find((c) => c.id === channelId);
      showBanner(exists ? `Removed ${ch?.name || "channel"} from Favorites` : `Added ${ch?.name || "channel"} to Favorites`);
    },
    [settings, channels, updateSettings, showBanner]
  );

  const handlePlayChannel = useCallback(
    (ch: Channel) => {
      setPlayingRecording(null);
      setPlayingChannel(ch);
      updateSettings({ ...settings, lastChannelId: ch.id }).catch(() => {});
    },
    [settings, updateSettings]
  );

  const handleToggleRecord = useCallback(
    async (showTitle?: string) => {
      if (dvrStatus.isRecording) {
        const saved = await api.stopDvrRecording();
        setDvrStatus(await api.getDvrStatus());
        setRecordings(await api.getRecordings());
        if (saved) {
          showBanner(
            `Saved to Videos\\VibeTV (${formatBytes(saved.sizeBytes)})`,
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
          streamUrl: playingChannel.streamUrl,
          showTitle: title,
          retentionMode: "WATCH_LATER",
        });
        setDvrStatus(st);
        showBanner(`Recording "${title}" in background (stays alive in tray)`);
      }
    },
    [dvrStatus.isRecording, playingChannel, channels, showBanner]
  );

  const handleSaveLaterPick = useCallback(
    async (pick: AiPick) => {
      const ch = channels.find((c) => c.id === pick.channelId);
      if (!ch) return;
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
      showBanner(`Saving "${pick.title}" to Videos\\VibeTV`);
    },
    [channels, showBanner]
  );

  const handleScheduleShow = useCallback(
    async (ch: Channel, show: EpgShow, source: ScheduledRecording["source"] = "MANUAL") => {
      const item: ScheduledRecording = {
        id: `${ch.id}_${show.startEpoch}`,
        channelId: ch.id,
        channelName: ch.name,
        showTitle: show.title,
        startEpoch: show.startEpoch,
        endEpoch: show.endEpoch,
        source,
        status: "PENDING",
        recordingId: null,
      };
      const updated = await api.scheduleRecording(item);
      setScheduled(updated);
      showBanner(`Auto-Record armed: ${show.title}`);
    },
    [showBanner]
  );

  const handleRemindShow = useCallback(
    async (ch: Channel, show: EpgShow) => {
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
    },
    [showBanner]
  );

  const handleToggleFollow = useCallback(
    async (title: string) => {
      const exists = settings.followedShows.some((s) => s.toLowerCase() === title.toLowerCase());
      const followedShows = exists
        ? settings.followedShows.filter((s) => s.toLowerCase() !== title.toLowerCase())
        : [...settings.followedShows, title];
      const autoRecordShows = exists
        ? settings.autoRecordShows.filter((s) => s.toLowerCase() !== title.toLowerCase())
        : settings.autoRecordShows;
      await updateSettings({ ...settings, followedShows, autoRecordShows });
      showBanner(exists ? `Unfollowed "${title}"` : `Following "${title}"`);
    },
    [settings, updateSettings, showBanner]
  );

  const handleDeleteWithUndo = useCallback(
    (rec: DvrRecording) => {
      setPendingDeleteIds((prev) => [...prev, rec.id]);
      const t = window.setTimeout(async () => {
        deleteTimersRef.current.delete(rec.id);
        setPendingDeleteIds((prev) => prev.filter((id) => id !== rec.id));
        await api.deleteDvrRecording(rec.id);
        setRecordings(await api.getRecordings());
      }, 3600);
      deleteTimersRef.current.set(rec.id, t);
      showBanner(
        "Deleted recording",
        "Undo",
        () => {
          const timer = deleteTimersRef.current.get(rec.id);
          if (timer) window.clearTimeout(timer);
          deleteTimersRef.current.delete(rec.id);
          setPendingDeleteIds((prev) => prev.filter((id) => id !== rec.id));
          setBanner(null);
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
    <div className="w-screen h-screen flex flex-col overflow-hidden bg-black/90 text-white">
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
              const next = {
                ...settings,
                dismissedShows: {
                  ...settings.dismissedShows,
                  [key]: Date.now() + 7 * 24 * 3600 * 1000,
                },
              };
              await updateSettings(next);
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
              const updated = await api.updateRecordingMeta(rec.id, nextMode, undefined);
              setRecordings(updated);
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
              const exists = settings.autoRecordShows.some((a) => a.toLowerCase() === show.toLowerCase());
              const autoRecordShows = exists
                ? settings.autoRecordShows.filter((a) => a.toLowerCase() !== show.toLowerCase())
                : [...settings.autoRecordShows, show];
              await updateSettings({ ...settings, autoRecordShows });
              showBanner(exists ? `Auto-Rec off for "${show}"` : `Auto-Rec enabled for "${show}"`);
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
          modalOpen={guideChannelId !== null || showChannelsDrawer || showSettings || showNotifyModal}
          onTogglePip={handleTogglePip}
          onBack={() => {
            if (isPip) handleTogglePip();
            setPlayingChannel(null);
            setPlayingRecording(null);
          }}
          onZap={handleZap}
          onSelectChannel={handlePlayChannel}
          onToggleFavorite={handleToggleFavorite}
          onToggleRecord={handleToggleRecord}
          onOpenGuide={() => setGuideChannelId(playingChannel.id)}
          onOpenChannels={() => setShowChannelsDrawer(true)}
          onVolumeChange={(v) => updateSettings({ ...settings, volume: v })}
          onBanner={showBanner}
          onRecordingEnded={async (rec) => {
            const updated = await api.updateRecordingMeta(rec.id, undefined, true);
            setRecordings(updated);
            showBanner(`Finished "${rec.showTitle}"`, "Library", () => {
              setPlayingChannel(null);
              setPlayingRecording(null);
              setActiveTab("library");
            }, 6000);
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
          onSave={(next) => {
            updateSettings(next);
            showBanner("Alerts & follows saved");
          }}
          onClose={() => setShowNotifyModal(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          onSave={(next) => {
            updateSettings(next);
            showBanner("Settings saved");
          }}
          onClose={() => setShowSettings(false)}
          onBanner={showBanner}
        />
      )}

      {banner && (
        <GlassBanner
          message={banner.message}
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
