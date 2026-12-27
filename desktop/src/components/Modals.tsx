import React, { useEffect, useId, useRef, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import type {
  AppSettings,
  AudioDspMode,
  Channel,
  DataSaverHeight,
  EpgShow,
  ThemeMode,
} from "../types";
import { api, fetchChannelCatalogue, formatIstTime, showProgress } from "../services/api";
import {
  generateSyncCode,
  normalizeSyncCode,
  pullPersonalSync,
  pushPersonalSync,
} from "../services/sync";
import { ChannelLogo } from "./ChannelLogo";
import { Icon } from "./Icon";

/* ---- Shared Accessible Frosted Modal Frame (ARIA + Focus Trap + Restore Focus) ---- */
const ModalFrame: React.FC<{
  title: string;
  subtitle?: string;
  onClose: () => void;
  wide?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, subtitle, onClose, wide, footer, children }) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const container = dialogRef.current;
    const focusable = () =>
      Array.from(
        container?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]'
        ) || []
      );
    const first = focusable()[0];
    first?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const items = focusable();
      if (items.length === 0) return;
      const firstEl = items[0];
      const lastEl = items[items.length - 1];
      if (e.shiftKey && document.activeElement === firstEl) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault();
        firstEl.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (container?.contains(document.activeElement) || document.activeElement === document.body) {
        prev?.focus?.();
      }
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-[70] backdrop-blur-sm flex items-center justify-center p-6"
      style={{ background: "var(--modal-backdrop)" }}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`glass-panel rounded-[26px] w-full ${
          wide ? "max-w-3xl" : "max-w-xl"
        } max-h-[85vh] flex flex-col overflow-hidden animate-sheet`}
        style={{ color: "var(--text-primary)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-6 py-4 flex items-center justify-between gap-4 border-b select-none shrink-0"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div>
            <h2 id={titleId} className="text-[19px] font-bold tracking-tight" style={{ color: "var(--text-primary)" }}>
              {title}
            </h2>
            {subtitle && (
              <p className="text-[12.5px]" style={{ color: "var(--text-secondary)" }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="vibe-circle-btn w-8 h-8 rounded-full active:scale-95 flex items-center justify-center transition-all"
          >
            <Icon name="ic_close" size={14} className="[&>svg>path]:stroke-current" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto scroll-stable p-6">{children}</div>
        {footer && (
          <div
            className="px-6 py-4 border-t shrink-0 flex items-center gap-2.5"
            style={{
              borderColor: "var(--border-hairline)",
              background: "var(--header-bg)",
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

/* ---- Keyboard Shortcuts Cheat Sheet Modal (?) ---- */
export const ShortcutsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const groups = [
    {
      heading: "Navigation",
      items: [
        [["1", "2", "3"], "Switch Live / Today / Library"],
        [["Ctrl", "K"], "Focus instant search"],
        [["G"], "Open 24h TV Guide"],
        [["S"], "Open Settings"],
        [["R"], "Sync EPG, Channels & Picks"],
        [["?"], "Toggle this shortcuts guide"],
        [["Esc"], "Close menu / modal / exit player"],
      ],
    },
    {
      heading: "Channel Grid (Live Tab)",
      items: [
        [["↑", "↓", "←", "→"], "Move across channel cards"],
        [["Enter", "Space"], "Watch focused channel"],
        [["F"], "Toggle Favorite on focused card"],
      ],
    },
    {
      heading: "Live Player & DVR",
      items: [
        [["Space", "K"], "Play / Pause (30m Live Pause)"],
        [["↑", "↓"], "Zap Previous / Next channel"],
        [["←", "→"], "Seek −10s / +10s (Timeshift / DVR)"],
        [["Wheel"], "Volume up / down"],
        [["M"], "Mute / Unmute (+ Auto-CC if on)"],
        [["R"], "Start / Stop & Save recording"],
        [["B"], "Bookmark DVR Moment (in DVR)"],
        [["D"], "Cycle Audio DSP (Off/Dialogue/Night)"],
        [["A"], "Toggle Audio-Only mode"],
        [["Z"], "Cycle Sleep Timer"],
        [["P"], "Toggle Always-on-Top Mini PiP"],
        [["F"], "Toggle Fullscreen (or double-click)"],
        [["V"], "Toggle AI English Captions (RTX)"],
        [["G"], "Open 24h TV Guide"],
        [["C"], "Open Channel Drawer"],
      ],
    },
  ];

  return (
    <ModalFrame title="Keyboard Shortcuts" subtitle="Full PC control — zero mouse needed" onClose={onClose} wide>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {groups.map((g) => (
          <section key={g.heading} className="space-y-2.5">
            <h3
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-tertiary)" }}
            >
              {g.heading}
            </h3>
            <div className="space-y-1.5">
              {g.items.map(([keys, desc]) => (
                <div
                  key={desc as string}
                  className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-[12.5px] border"
                  style={{
                    background: "var(--surface-grouped)",
                    borderColor: "var(--border-hairline)",
                  }}
                >
                  <span style={{ color: "var(--text-primary)" }}>{desc as string}</span>
                  <span className="flex items-center gap-1 shrink-0">
                    {(keys as string[]).map((k) => (
                      <kbd key={k} className="vibe-kbd">
                        {k}
                      </kbd>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </ModalFrame>
  );
};

/* ---- 24h TV Guide Modal ---- */
export const EpgGuideModal: React.FC<{
  channels: Channel[];
  initialChannelId: number;
  workerBaseUrl: string;
  proxyPort: number;
  proxyToken?: string;
  onClose: () => void;
  onTune: (ch: Channel) => void;
  onSchedule: (ch: Channel, show: EpgShow) => void;
  onRemind: (ch: Channel, show: EpgShow) => void;
}> = ({
  channels,
  initialChannelId,
  workerBaseUrl,
  proxyPort,
  proxyToken = "",
  onClose,
  onTune,
  onSchedule,
  onRemind,
}) => {
  const [selectedId, setSelectedId] = useState(initialChannelId);
  const [shows, setShows] = useState<EpgShow[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [retryRev, setRetryRev] = useState(0);

  const selectedChannel = channels.find((c) => c.id === selectedId) || channels[0];

  useEffect(() => {
    let alive = true;
    setShows([]);
    setLoadError(false);
    setLoading(true);
    fetchChannelCatalogue(workerBaseUrl, selectedId, proxyPort, proxyToken)
      .then((list) => alive && setShows(list))
      .catch(() => {
        if (alive) {
          setShows([]);
          setLoadError(true);
        }
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [selectedId, workerBaseUrl, proxyPort, proxyToken, retryRev]);

  return (
    <ModalFrame
      title="24h TV Guide"
      subtitle={`${selectedChannel?.name} · IST (UTC+5:30)`}
      onClose={onClose}
      wide
    >
      <div
        className="scroll-fade-x flex gap-2 overflow-x-auto pb-3 pr-8 border-b mb-4 select-none"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        {channels.map((ch) => {
          const active = ch.id === selectedId;
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => setSelectedId(ch.id)}
              className={`vibe-chip px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold whitespace-nowrap ${
                active ? "is-active" : ""
              }`}
            >
              {ch.name}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="py-12 flex justify-center">
          <div
            className="w-7 h-7 rounded-full border-2 animate-spin"
            style={{
              borderColor: "var(--border-hairline)",
              borderTopColor: "var(--text-primary)",
            }}
          />
        </div>
      ) : loadError ? (
        <div className="py-8 text-center space-y-3">
          <p className="text-[13.5px]" style={{ color: "var(--accent-live)" }}>
            Could not load guide right now — check your connection and try again.
          </p>
          <button
            type="button"
            onClick={() => setRetryRev((n) => n + 1)}
            className="vibe-chip h-8 px-4 rounded-full text-[12.5px] font-semibold active:scale-95 transition-all"
          >
            Retry
          </button>
        </div>
      ) : shows.length === 0 ? (
        <p className="text-[13.5px] py-8 text-center" style={{ color: "var(--text-secondary)" }}>
          No 24h schedule available for this feed right now.
        </p>
      ) : (
        <div className="space-y-2.5">
          {shows.map((s, i) => {
            const now = Date.now();
            const live = s.startEpoch <= now && now < s.endEpoch;
            const ended = s.endEpoch <= now;
            return (
              <div
                key={`${s.startEpoch}_${i}`}
                className={`rounded-[18px] p-4 flex items-center justify-between gap-4 ${
                  live ? "live-highlight-card" : ended ? "opacity-55 border" : "glass-card"
                }`}
                style={
                  live
                    ? undefined
                    : ended
                      ? {
                          background: "var(--surface-grouped)",
                          borderColor: "var(--border-subtle)",
                        }
                      : undefined
                }
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 text-[12px]">
                    <span
                      className={live ? "font-semibold" : ""}
                      style={{ color: live ? "var(--accent-live)" : "var(--text-secondary)" }}
                    >
                      {live ? "LIVE" : `${formatIstTime(s.startEpoch)} – ${formatIstTime(s.endEpoch)}`}
                    </span>
                  </div>
                  <p className="text-[14.5px] font-semibold truncate" style={{ color: "var(--text-primary)" }}>
                    {s.title}
                  </p>
                  {s.description && (
                    <p className="text-[12px] line-clamp-2" style={{ color: "var(--text-secondary)" }}>
                      {s.description}
                    </p>
                  )}
                  {live && (
                    <div
                      className="h-[3px] w-48 rounded-full overflow-hidden"
                      style={{ background: "var(--track-bg)" }}
                    >
                      <div
                        className="h-full"
                        style={{ width: `${showProgress(s)}%`, background: "var(--accent-live)" }}
                      />
                    </div>
                  )}
                </div>
                {live ? (
                  <button
                    type="button"
                    onClick={() => {
                      onTune(selectedChannel);
                      onClose();
                    }}
                    className="vibe-cta h-8 px-4 rounded-full text-[12.5px] font-bold active:scale-95 transition-all shrink-0"
                  >
                    Watch
                  </button>
                ) : ended ? (
                  <span
                    className="text-[11.5px] font-medium shrink-0 px-2"
                    style={{ color: "var(--text-tertiary)" }}
                  >
                    Ended
                  </span>
                ) : (
                  <div className="flex items-center gap-1.5 shrink-0 select-none">
                    <button
                      type="button"
                      onClick={() => onRemind(selectedChannel, s)}
                      className="vibe-chip h-8 px-3 rounded-full text-[12px] font-semibold active:scale-95 transition-all"
                    >
                      Remind
                    </button>
                    <button
                      type="button"
                      onClick={() => onSchedule(selectedChannel, s)}
                      className="vibe-chip h-8 px-3 rounded-full text-[12px] font-semibold active:scale-95 transition-all"
                    >
                      Auto-Rec
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </ModalFrame>
  );
};

/* ---- Quick Channel Drawer ---- */
export const ChannelDrawerModal: React.FC<{
  channels: Channel[];
  currentChannelId: number;
  onSelect: (ch: Channel) => void;
  onClose: () => void;
}> = ({ channels, currentChannelId, onSelect, onClose }) => (
  <ModalFrame title="Channels" subtitle={`${channels.length} curated live feeds`} onClose={onClose}>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {channels.map((ch) => {
        const active = ch.id === currentChannelId;
        return (
          <button
            key={ch.id}
            type="button"
            onClick={() => {
              onSelect(ch);
              onClose();
            }}
            className={`rounded-2xl p-3 flex items-center gap-3 text-left border transition-all active:scale-95 ${
              active ? "vibe-cta" : "vibe-chip"
            }`}
          >
            <ChannelLogo channel={ch} size={36} />
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold truncate">{ch.name}</p>
              <p
                className="text-[11.5px] truncate opacity-75"
              >
                {ch.category}
              </p>
            </div>
          </button>
        );
      })}
    </div>
  </ModalFrame>
);

/* ---- Notifications & Followed Shows Modal ---- */
export const NotifyFollowsModal: React.FC<{
  channels: Channel[];
  settings: AppSettings;
  onSave: (patch: Partial<AppSettings>) => void;
  onClose: () => void;
}> = ({ channels, settings, onSave, onClose }) => {
  const [draft, setDraft] = useState({
    followedShows: settings.followedShows,
    autoRecordShows: settings.autoRecordShows,
    notifiedChannelIds: settings.notifiedChannelIds,
    favoriteChannelIds: settings.favoriteChannelIds,
  });

  const toggleChannel = (id: number) => {
    const exists = draft.notifiedChannelIds.includes(id);
    setDraft({
      ...draft,
      notifiedChannelIds: exists
        ? draft.notifiedChannelIds.filter((x) => x !== id)
        : [...draft.notifiedChannelIds, id],
    });
  };

  return (
    <ModalFrame
      title="Channel Alerts & Followed Shows"
      subtitle="Windows Toast alerts fire 5m before selected channels' next shows or followed shows."
      onClose={onClose}
    >
      <div className="space-y-5">
        {draft.followedShows.length > 0 && (
          <div className="space-y-2">
            <p
              className="text-[11px] font-semibold tracking-wider uppercase"
              style={{ color: "var(--accent-amber)" }}
            >
              Followed Shows
            </p>
            <div className="flex flex-wrap gap-2">
              {draft.followedShows.map((show) => (
                <button
                  key={show}
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      followedShows: draft.followedShows.filter((s) => s !== show),
                      autoRecordShows: draft.autoRecordShows.filter((s) => s !== show),
                    })
                  }
                  className="vibe-chip px-3 py-1.5 rounded-full text-[12.5px] transition-colors"
                >
                  {show} ×
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between">
          <p
            className="text-[11px] font-semibold tracking-wider uppercase"
            style={{ color: "var(--text-tertiary)" }}
          >
            Per-Channel Alerts
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setDraft({ ...draft, notifiedChannelIds: [...draft.favoriteChannelIds] })}
              className="vibe-chip px-3 py-1 rounded-full text-[11.5px] font-semibold transition-colors"
            >
              Favorites Only
            </button>
            <button
              type="button"
              onClick={() => setDraft({ ...draft, notifiedChannelIds: [] })}
              className="vibe-chip px-3 py-1 rounded-full text-[11.5px] font-semibold transition-colors"
            >
              Off All
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          {channels.map((ch) => {
            const on = draft.notifiedChannelIds.includes(ch.id);
            return (
              <button
                key={ch.id}
                type="button"
                role="switch"
                aria-checked={on}
                onClick={() => toggleChannel(ch.id)}
                className="w-full text-left rounded-2xl px-4 py-3 flex items-center justify-between transition-colors border"
                style={{
                  background: "var(--surface-grouped)",
                  borderColor: "var(--border-hairline)",
                }}
              >
                <div>
                  <p className="text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
                    {ch.name}
                  </p>
                  <p className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
                    {ch.category}
                  </p>
                </div>
                <span
                  className={`w-10 h-6 rounded-full p-0.5 transition-colors flex ${
                    on ? "justify-end" : "justify-start"
                  }`}
                  style={{ background: on ? "var(--accent-green)" : "var(--surface-elevated)" }}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow" />
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            onSave({
              followedShows: draft.followedShows,
              autoRecordShows: draft.autoRecordShows,
              notifiedChannelIds: draft.notifiedChannelIds,
            });
            onClose();
          }}
          className="vibe-cta w-full h-11 rounded-full text-[14px] font-bold active:scale-[0.99] transition-all"
        >
          Done & Save Alerts
        </button>
      </div>
    </ModalFrame>
  );
};

/* ---- Settings Modal (Appearance, Personal Sync, Playback/DSP, Mindful, DVR, Cloudflare Picks) ---- */
export const SettingsModal: React.FC<{
  settings: AppSettings;
  onSave: (patch: Partial<AppSettings>, silent?: boolean) => Promise<boolean> | void;
  onImported: (updated: AppSettings) => void;
  onRefreshPicks?: () => void;
  onClose: () => void;
  onBanner: (msg: string) => void;
}> = ({ settings, onSave, onImported, onRefreshPicks, onClose, onBanner }) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [syncInput, setSyncInput] = useState(settings.syncCode || "");
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [showImportBox, setShowImportBox] = useState(false);
  const [importText, setImportText] = useState("");
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const chip = (active: boolean) =>
    `vibe-chip px-3.5 py-2 rounded-full text-[12.5px] font-semibold transition-all active:scale-95 ${
      active ? "is-active" : ""
    }`;

  const sectionCardStyle: React.CSSProperties = {
    background: "var(--glass-card-bg)",
    borderColor: "var(--border-hairline)",
    boxShadow: "var(--glass-card-shadow)",
  };

  const formatSyncTime = (ms: number) => {
    if (!ms || ms <= 0) return "Never synced";
    return `Last synced ${new Date(ms).toLocaleString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
      day: "numeric",
      month: "short",
    })}`;
  };

  const handleGenerateCode = () => {
    const code = generateSyncCode();
    setSyncInput(code);
    setSyncNote(`Generated code ${code} — click Push to save your profile.`);
  };

  const handlePushSync = async () => {
    const normalized = normalizeSyncCode(syncInput);
    if (!normalized) {
      setSyncNote("Enter a valid 6-character code (A–Z, 0–9).");
      return;
    }
    setSyncBusy(true);
    setSyncNote(null);
    try {
      // Push committed settings (never leak unsaved draft edits that user might Cancel!)
      const res = await pushPersonalSync(settings, normalized);
      if (!mountedRef.current) return;
      setSyncNote(res.message);
      if (res.ok && res.code) {
        const updatedAt = res.updatedAt || Date.now();
        setDraft((d) => ({ ...d, syncCode: res.code!, lastSyncAt: updatedAt }));
        await onSave({ syncCode: res.code, lastSyncAt: updatedAt }, true);
        onBanner(res.message);
      }
    } finally {
      if (mountedRef.current) setSyncBusy(false);
    }
  };

  const handlePullSync = async () => {
    const normalized = normalizeSyncCode(syncInput);
    if (!normalized) {
      setSyncNote("Enter a valid 6-character code (A–Z, 0–9).");
      return;
    }
    setSyncBusy(true);
    setSyncNote(null);
    try {
      // Merge pulled profile into committed settings so unsaved local draft edits aren't persisted silently
      const res = await pullPersonalSync(settings, normalized);
      if (!mountedRef.current) return;
      if (res.ok && res.updated) {
        try {
          await api.saveSettings(res.updated);
        } catch (e: any) {
          if (!mountedRef.current) return;
          const msg = `Pulled profile, but failed to save locally: ${e?.message || e}`;
          setSyncNote(msg);
          onBanner(msg);
          return;
        }
        if (!mountedRef.current) return;
        setDraft(res.updated);
        setSyncInput(res.updated.syncCode);
        onImported(res.updated);
        setSyncNote(res.message);
        onBanner(res.message);
      } else {
        setSyncNote(res.message);
      }
    } finally {
      if (mountedRef.current) setSyncBusy(false);
    }
  };

  const handleUnlinkSync = () => {
    setSyncInput("");
    setDraft((d) => ({ ...d, syncCode: "", lastSyncAt: 0 }));
    setSyncNote("Will unlink when you click Save Settings (cloud copy stays for 90 days).");
  };

  const handleBrowseFolder = async () => {
    try {
      const selected = await openDialog({ directory: true, multiple: false, title: "Choose DVR Recording Folder" });
      if (typeof selected === "string" && selected.trim()) {
        setDraft((d) => ({ ...d, dvrDir: selected }));
      }
    } catch (e: any) {
      onBanner(`Folder picker unavailable: ${e?.message || e}`);
    }
  };

  const handleExport = async () => {
    try {
      const json = await api.exportSettingsJson();
      await navigator.clipboard.writeText(json);
      onBanner("Backup JSON copied to clipboard (keys & sync code excluded)");
    } catch (e: any) {
      onBanner(`Export failed: ${e?.message || e}`);
    }
  };

  const handleImportSubmit = async () => {
    if (!importText.trim()) return;
    try {
      const updated = await api.importSettingsJson(importText);
      setDraft(updated);
      setSyncInput(updated.syncCode || "");
      onImported(updated);
      setShowImportBox(false);
      setImportText("");
      onBanner("Settings imported cleanly");
    } catch (e: any) {
      onBanner(`Import failed: ${e?.message || e}`);
    }
  };

  return (
    <ModalFrame
      title="Settings"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="vibe-chip flex-1 h-10 rounded-full text-[13.5px] font-semibold transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave({
                themeMode: draft.themeMode,
                audioDspMode: draft.audioDspMode,
                dataSaverHeight: draft.dataSaverHeight,
                autoCcOnMute: draft.autoCcOnMute,
                syncCode: draft.syncCode,
                lastSyncAt: draft.lastSyncAt,
                sessionBudgetMin: draft.sessionBudgetMin,
                windDownHour: draft.windDownHour,
                dvrBudgetGb: draft.dvrBudgetGb,
                dvrDir: draft.dvrDir,
                startWithWindows: draft.startWithWindows,
                proxyShieldMode: draft.proxyShieldMode,
                workerBaseUrl: draft.workerBaseUrl,
                workerApiKey: draft.workerApiKey,
              });
              onClose();
            }}
            className="vibe-cta flex-1 h-10 rounded-full text-[13.5px] font-bold active:scale-[0.99] transition-all"
          >
            Save Settings
          </button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Appearance (Light / Dark / System only — NO AMOLED on PC) */}
        <section className="space-y-3">
          <p
            className="text-[11px] font-semibold tracking-wider uppercase"
            style={{ color: "var(--text-tertiary)" }}
          >
            Appearance
          </p>
          <div className="rounded-2xl border p-4 space-y-2.5" style={sectionCardStyle}>
            <p className="text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
              Theme
            </p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["system", "System"],
                  ["light", "Warm Light"],
                  ["dark", "Dark"],
                ] as [ThemeMode, string][]
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setDraft({ ...draft, themeMode: mode })}
                  className={chip(draft.themeMode === mode)}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
              Warm Light uses calm paper tones with dark logo tiles so white-ink logos stay crisp.
            </p>
          </div>
        </section>

        {/* Personal Sync (Phone <-> PC via Cloudflare KV) */}
        <section className="space-y-3">
          <p
            className="text-[11px] font-semibold tracking-wider uppercase"
            style={{ color: "var(--text-tertiary)" }}
          >
            Personal Sync (Phone ↔ PC)
          </p>
          <div className="rounded-2xl border p-4 space-y-3" style={sectionCardStyle}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
                6-Character Sync Code
              </p>
              <span className="text-[11.5px]" style={{ color: "var(--text-tertiary)" }}>
                {formatSyncTime(draft.lastSyncAt)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                aria-label="6-character sync code"
                maxLength={6}
                value={syncInput}
                onChange={(e) =>
                  setSyncInput(
                    e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, "")
                      .slice(0, 6)
                  )
                }
                placeholder="e.g. K7M4P9"
                className="vibe-input flex-1 h-9 px-3 rounded-[12px] text-[13.5px] font-mono tracking-[0.18em] uppercase outline-none"
              />
              <button
                type="button"
                onClick={handleGenerateCode}
                disabled={syncBusy}
                className="vibe-chip h-9 px-3.5 rounded-xl text-[12.5px] font-semibold shrink-0 disabled:opacity-50"
              >
                Generate
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handlePushSync}
                disabled={syncBusy}
                className="vibe-cta h-8 px-4 rounded-full text-[12.5px] font-bold disabled:opacity-50"
              >
                {syncBusy ? "Working…" : "Push to Cloud"}
              </button>
              <button
                type="button"
                onClick={handlePullSync}
                disabled={syncBusy}
                className="vibe-chip h-8 px-4 rounded-full text-[12.5px] font-semibold disabled:opacity-50"
              >
                Pull from Cloud
              </button>
              {(draft.syncCode || syncInput) && (
                <button
                  type="button"
                  onClick={handleUnlinkSync}
                  disabled={syncBusy}
                  className="vibe-chip h-8 px-3.5 rounded-full text-[12px] font-semibold opacity-80 hover:opacity-100"
                >
                  Unlink
                </button>
              )}
            </div>
            <p className="text-[11.5px]" style={{ color: "var(--text-secondary)" }}>
              {syncNote ||
                "Syncs favorites, follows, dismissed picks, theme, and audio prefs (<16 KB). Video always streams directly."}
            </p>
          </div>
        </section>

        {/* Playback & Audio */}
        <section className="space-y-3">
          <p
            className="text-[11px] font-semibold tracking-wider uppercase"
            style={{ color: "var(--text-tertiary)" }}
          >
            Playback & Audio
          </p>
          <div className="rounded-2xl border p-4 space-y-4" style={sectionCardStyle}>
            <div className="space-y-2">
              <p className="text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
                Audio DSP Mastering
              </p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["off", "Off"],
                    ["dialogue", "Enhance Dialogue"],
                    ["night", "Night Level"],
                  ] as [AudioDspMode, string][]
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDraft({ ...draft, audioDspMode: m })}
                    className={chip(draft.audioDspMode === m)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
                Max Streaming Quality Cap
              </p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    [0, "Auto HD"],
                    [1080, "1080p"],
                    [720, "720p"],
                    [480, "480p"],
                  ] as [DataSaverHeight, string][]
                ).map(([cap, label]) => (
                  <button
                    key={cap}
                    type="button"
                    onClick={() => setDraft({ ...draft, dataSaverHeight: cap })}
                    className={chip(draft.dataSaverHeight === cap)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.autoCcOnMute}
              onClick={() => setDraft({ ...draft, autoCcOnMute: !draft.autoCcOnMute })}
              className="w-full text-left flex items-center justify-between gap-4"
            >
              <div>
                <p className="text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
                  Auto-CC on Mute
                </p>
                <p className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                  Automatically enable subtitles or AI captions whenever audio is muted
                </p>
              </div>
              <span
                className={`w-10 h-6 rounded-full p-0.5 transition-colors flex shrink-0 ${
                  draft.autoCcOnMute ? "justify-end" : "justify-start"
                }`}
                style={{
                  background: draft.autoCcOnMute ? "var(--accent-green)" : "var(--surface-elevated)",
                }}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow" />
              </span>
            </button>
          </div>
        </section>

        {/* Daily Picks (Cloudflare Edge — Zero Client API Keys) */}
        <section className="space-y-3">
          <p
            className="text-[11px] font-semibold tracking-wider uppercase"
            style={{ color: "var(--text-tertiary)" }}
          >
            Daily Picks (Cloudflare Edge)
          </p>
          <div className="rounded-2xl border p-4 flex items-center justify-between gap-4" style={sectionCardStyle}>
            <div className="min-w-0">
              <p className="text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
                Zero-Key Edge Curation
              </p>
              <p className="text-[12px] truncate" style={{ color: "var(--text-secondary)" }}>
                {settings.lastAiSyncStatus || "Curated automatically on Cloudflare Edge — no API key needed"}
              </p>
            </div>
            {onRefreshPicks && (
              <button
                type="button"
                onClick={onRefreshPicks}
                className="vibe-chip h-8 px-3.5 rounded-full text-[12px] font-semibold shrink-0"
              >
                Refresh
              </button>
            )}
          </div>
        </section>

        {/* Mindful Viewing */}
        <section className="space-y-3">
          <p
            className="text-[11px] font-semibold tracking-wider uppercase"
            style={{ color: "var(--text-tertiary)" }}
          >
            Mindful Viewing
          </p>
          <div className="rounded-2xl border p-4 space-y-4" style={sectionCardStyle}>
            <div className="space-y-2">
              <p className="text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
                Free-time session reminder
              </p>
              <div className="flex flex-wrap gap-2">
                {[0, 30, 45, 60, 90].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setDraft({ ...draft, sessionBudgetMin: m })}
                    className={chip(draft.sessionBudgetMin === m)}
                  >
                    {m === 0 ? "Off" : `${m}m`}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
                Evening wind-down cue
              </p>
              <div className="flex flex-wrap gap-2">
                {[
                  [-1, "Off"],
                  [22, "10 PM"],
                  [23, "11 PM"],
                ].map(([h, label]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setDraft({ ...draft, windDownHour: Number(h) })}
                    className={chip(draft.windDownHour === Number(h))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* DVR & Windows */}
        <section className="space-y-3">
          <p
            className="text-[11px] font-semibold tracking-wider uppercase"
            style={{ color: "var(--text-tertiary)" }}
          >
            DVR & Windows
          </p>
          <div className="rounded-2xl border p-4 space-y-4" style={sectionCardStyle}>
            <div className="space-y-2">
              <p className="text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
                Recording folder
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  aria-label="DVR recording folder"
                  value={draft.dvrDir}
                  onChange={(e) => setDraft({ ...draft, dvrDir: e.target.value })}
                  className="vibe-input flex-1 h-9 px-3 rounded-[12px] text-[12.5px] outline-none"
                />
                <button
                  type="button"
                  onClick={handleBrowseFolder}
                  className="vibe-chip h-9 px-3.5 rounded-xl text-[12.5px] font-semibold shrink-0"
                >
                  Browse
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
                Recording storage cap
              </p>
              <div className="flex flex-wrap gap-2">
                {[
                  [5, "5 GB"],
                  [10, "10 GB"],
                  [20, "20 GB"],
                  [0, "Unlimited"],
                ].map(([gb, label]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setDraft({ ...draft, dvrBudgetGb: Number(gb) })}
                    className={chip(draft.dvrBudgetGb === Number(gb))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.startWithWindows}
              onClick={() => setDraft({ ...draft, startWithWindows: !draft.startWithWindows })}
              className="w-full text-left flex items-center justify-between gap-4"
            >
              <div>
                <p className="text-[14px] font-semibold" style={{ color: "var(--text-primary)" }}>
                  Start silently with Windows
                </p>
                <p className="text-[12px]" style={{ color: "var(--text-secondary)" }}>
                  Launch into System Tray for Auto-Records & 5m alerts
                </p>
              </div>
              <span
                className={`w-10 h-6 rounded-full p-0.5 transition-colors flex shrink-0 ${
                  draft.startWithWindows ? "justify-end" : "justify-start"
                }`}
                style={{
                  background: draft.startWithWindows ? "var(--accent-green)" : "var(--surface-elevated)",
                }}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow" />
              </span>
            </button>
          </div>
        </section>

        {/* Stream Proxy Mode */}
        <section className="space-y-2">
          <p
            className="text-[11px] font-semibold tracking-wider uppercase"
            style={{ color: "var(--text-tertiary)" }}
          >
            Stream Routing
          </p>
          <div className="flex flex-wrap gap-2">
            {(["AUTO", "FORCE_PROXY", "DIRECT_ONLY"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setDraft({ ...draft, proxyShieldMode: m })}
                className={chip(draft.proxyShieldMode === m)}
              >
                {m === "AUTO" ? "Auto Failover" : m === "FORCE_PROXY" ? "Edge Proxy" : "Direct Only"}
              </button>
            ))}
          </div>
        </section>

        {/* Backup Export / In-Modal Import */}
        <section className="space-y-3 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="vibe-chip h-9 px-4 rounded-full text-[12.5px] font-semibold transition-colors"
            >
              Copy Backup JSON
            </button>
            <button
              type="button"
              onClick={() => setShowImportBox((v) => !v)}
              className="vibe-chip h-9 px-4 rounded-full text-[12.5px] font-semibold transition-colors"
            >
              {showImportBox ? "Cancel Import" : "Import JSON"}
            </button>
          </div>
          {showImportBox && (
            <div className="space-y-2">
              <textarea
                rows={4}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="Paste VibeTV settings backup JSON here..."
                className="vibe-input w-full p-3 rounded-[12px] text-[12px] font-mono outline-none"
              />
              <button
                type="button"
                onClick={handleImportSubmit}
                className="vibe-cta h-8 px-4 rounded-full text-[12.5px] font-bold"
              >
                Apply Backup
              </button>
            </div>
          )}
        </section>
      </div>
    </ModalFrame>
  );
};
