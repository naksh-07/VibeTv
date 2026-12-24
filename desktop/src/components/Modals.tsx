import React, { useEffect, useId, useRef, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import type { AppSettings, Channel, EpgShow } from "../types";
import { api, fetchChannelCatalogue, formatIstTime, showProgress } from "../services/api";
import { ChannelLogo } from "./ChannelLogo";
import { Icon } from "./Icon";

/* ---- Shared Accessible Frosted Modal Frame (ARIA + Focus Trap + Restore Focus) ---- */
const ModalFrame: React.FC<{
  title: string;
  subtitle?: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}> = ({ title, subtitle, onClose, wide, children }) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const container = dialogRef.current;
    const focusable = () =>
      Array.from(
        container?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex="0"]'
        ) || []
      );
    // Move initial focus cleanly inside the modal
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
      // Only restore focus to previous trigger if focus wasn't intentionally moved elsewhere (e.g. Ctrl+K search!)
      if (container?.contains(document.activeElement) || document.activeElement === document.body) {
        prev?.focus?.();
      }
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`glass-panel rounded-sheet w-full ${
          wide ? "max-w-3xl" : "max-w-xl"
        } max-h-[85vh] flex flex-col overflow-hidden animate-sheet`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 flex items-center justify-between gap-4 border-b border-white/[0.08] select-none">
          <div>
            <h2 id={titleId} className="text-[19px] font-bold text-white">
              {title}
            </h2>
            {subtitle && <p className="text-[12.5px] text-white/60">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 flex items-center justify-center text-white/75 hover:text-white transition-all"
          >
            <Icon name="ic_close" size={14} className="[&>svg>path]:stroke-current" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto scroll-stable p-6">{children}</div>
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
        [["R"], "Sync EPG & Library (on Home)"],
        [["?"], "Toggle this shortcuts guide"],
        [["Esc"], "Close menu / modal / exit player"],
      ],
    },
    {
      heading: "Channel Grid (Live Tab)",
      items: [
        [["↑", "↓", "←", "→"], "Move across channel cards"],
        [["Enter"], "Watch focused channel"],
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
        [["M"], "Mute / Unmute"],
        [["R"], "Start / Stop & Save recording"],
        [["P"], "Toggle Always-on-Top Mini PiP"],
        [["F"], "Toggle Fullscreen (or double-click)"],
        [["V"], "Toggle AI English Captions (local)"],
        [["C"], "Open Channel Drawer"],
      ],
    },
  ];

  return (
    <ModalFrame title="Keyboard Shortcuts" subtitle="Full PC control — zero mouse needed" onClose={onClose} wide>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {groups.map((g) => (
          <section key={g.heading} className="space-y-2.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-white/60">
              {g.heading}
            </h3>
            <div className="space-y-1.5">
              {g.items.map(([keys, desc]) => (
                <div
                  key={desc as string}
                  className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.04] px-3 py-2 text-[12.5px]"
                >
                  <span className="text-white/85">{desc as string}</span>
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
  onClose: () => void;
  onTune: (ch: Channel) => void;
  onSchedule: (ch: Channel, show: EpgShow) => void;
  onRemind: (ch: Channel, show: EpgShow) => void;
}> = ({ channels, initialChannelId, workerBaseUrl, proxyPort, onClose, onTune, onSchedule, onRemind }) => {
  const [selectedId, setSelectedId] = useState(initialChannelId);
  const [shows, setShows] = useState<EpgShow[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(false);

  const selectedChannel = channels.find((c) => c.id === selectedId) || channels[0];

  useEffect(() => {
    let alive = true;
    setShows([]);
    setLoadError(false);
    setLoading(true);
    fetchChannelCatalogue(workerBaseUrl, selectedId, proxyPort)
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
  }, [selectedId, workerBaseUrl, proxyPort]);

  return (
    <ModalFrame
      title="24h TV Guide"
      subtitle={`${selectedChannel?.name} · IST (UTC+5:30)`}
      onClose={onClose}
      wide
    >
      <div className="flex gap-2 overflow-x-auto pb-3 border-b border-white/[0.1] mb-4 select-none">
        {channels.map((ch) => (
          <button
            key={ch.id}
            type="button"
            onClick={() => setSelectedId(ch.id)}
            className={`px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold whitespace-nowrap border transition-colors ${
              ch.id === selectedId
                ? "bg-white text-black border-white"
                : "bg-white/[0.06] text-white/80 border-white/[0.08] hover:bg-white/[0.12]"
            }`}
          >
            {ch.name}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 flex justify-center">
          <div className="w-7 h-7 rounded-full border-2 border-white/20 border-t-white animate-spin" />
        </div>
      ) : loadError ? (
        <p className="text-[13.5px] text-accent-live py-8 text-center">
          Could not load guide right now — check your connection and try again.
        </p>
      ) : shows.length === 0 ? (
        <p className="text-[13.5px] text-white/60 py-8 text-center">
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
                className={`rounded-2xl border p-4 flex items-center justify-between gap-4 ${
                  live ? "border-white/20 bg-white/[0.06]" : ended ? "border-white/[0.04] bg-white/[0.01] opacity-60" : "border-white/[0.07] bg-white/[0.02]"
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 text-[12px]">
                    <span className={live ? "text-accent-live font-semibold" : "text-white/60"}>
                      {live ? "LIVE" : `${formatIstTime(s.startEpoch)} – ${formatIstTime(s.endEpoch)}`}
                    </span>
                  </div>
                  <p className="text-[14.5px] font-semibold text-white truncate">{s.title}</p>
                  {s.description && (
                    <p className="text-[12px] text-white/65 line-clamp-2">{s.description}</p>
                  )}
                  {live && (
                    <div className="h-[3px] w-48 rounded-full bg-white/15 overflow-hidden">
                      <div className="h-full bg-accent-live" style={{ width: `${showProgress(s)}%` }} />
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
                    className="h-8 px-4 rounded-full bg-white text-black text-[12.5px] font-bold hover:bg-white/90 active:scale-95 transition-all shrink-0"
                  >
                    Watch
                  </button>
                ) : ended ? (
                  <span className="text-[11.5px] font-medium text-white/50 shrink-0 px-2">Ended</span>
                ) : (
                  <div className="flex items-center gap-1.5 shrink-0 select-none">
                    <button
                      type="button"
                      onClick={() => onRemind(selectedChannel, s)}
                      className="h-8 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 text-[12px] font-semibold text-white transition-all"
                    >
                      Remind
                    </button>
                    <button
                      type="button"
                      onClick={() => onSchedule(selectedChannel, s)}
                      className="h-8 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.16] active:scale-95 text-[12px] font-semibold text-white transition-all"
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
              active
                ? "bg-white text-black border-white"
                : "bg-white/[0.04] text-white border-white/[0.07] hover:bg-white/[0.1]"
            }`}
          >
            <ChannelLogo channel={ch} size={36} />
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold truncate">{ch.name}</p>
              <p className={`text-[11.5px] truncate ${active ? "text-black/65" : "text-white/60"}`}>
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
            <p className="text-[11px] font-semibold tracking-wider uppercase text-accent-amber">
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
                  className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[12.5px] text-white transition-colors"
                >
                  {show} ×
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold tracking-wider uppercase text-white/60">
            Per-Channel Alerts
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setDraft({ ...draft, notifiedChannelIds: [...draft.favoriteChannelIds] })}
              className="px-3 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[11.5px] font-semibold text-white transition-colors"
            >
              Favorites Only
            </button>
            <button
              type="button"
              onClick={() => setDraft({ ...draft, notifiedChannelIds: [] })}
              className="px-3 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[11.5px] font-semibold text-white transition-colors"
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
                className="w-full text-left rounded-2xl px-4 py-3 bg-white/[0.04] hover:bg-white/[0.08] flex items-center justify-between transition-colors"
              >
                <div>
                  <p className="text-[14px] font-semibold text-white">{ch.name}</p>
                  <p className="text-[11.5px] text-white/60">{ch.category}</p>
                </div>
                <span
                  className={`w-10 h-6 rounded-full p-0.5 transition-colors flex ${
                    on ? "bg-accent-green justify-end" : "bg-white/20 justify-start"
                  }`}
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
          className="w-full h-11 rounded-full bg-white text-black text-[14px] font-bold hover:bg-white/90 active:scale-[0.99] transition-all"
        >
          Done & Save Alerts
        </button>
      </div>
    </ModalFrame>
  );
};

/* ---- Settings Modal (Mindful, DVR + Folder Picker, AI, Autostart, In-Modal JSON Import) ---- */
export const SettingsModal: React.FC<{
  settings: AppSettings;
  onSave: (patch: Partial<AppSettings>) => void;
  onImported: (updated: AppSettings) => void;
  onClose: () => void;
  onBanner: (msg: string) => void;
}> = ({ settings, onSave, onImported, onClose, onBanner }) => {
  const [draft, setDraft] = useState(settings);
  const [showKey, setShowKey] = useState(false);
  const [showImportBox, setShowImportBox] = useState(false);
  const [importText, setImportText] = useState("");

  const chip = (active: boolean) =>
    `px-3.5 py-2 rounded-full text-[12.5px] font-semibold border transition-all active:scale-95 ${
      active
        ? "bg-white text-black border-white"
        : "bg-white/[0.06] text-white/85 border-white/[0.09] hover:bg-white/[0.13]"
    }`;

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
      onBanner("Backup JSON copied to clipboard (API keys excluded)");
    } catch (e: any) {
      onBanner(`Export failed: ${e?.message || e}`);
    }
  };

  const handleImportSubmit = async () => {
    if (!importText.trim()) return;
    try {
      const updated = await api.importSettingsJson(importText);
      setDraft(updated);
      onImported(updated);
      setShowImportBox(false);
      setImportText("");
      onBanner("Settings imported cleanly");
    } catch (e: any) {
      onBanner(`Import failed: ${e?.message || e}`);
    }
  };

  return (
    <ModalFrame title="Settings" onClose={onClose}>
      <div className="space-y-6">
        {/* Mindful Viewing */}
        <section className="space-y-3">
          <p className="text-[11px] font-semibold tracking-wider uppercase text-white/60">
            Mindful Viewing
          </p>
          <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-4 space-y-4">
            <div className="space-y-2">
              <p className="text-[14px] font-semibold text-white">Free-time session reminder</p>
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
              <p className="text-[14px] font-semibold text-white">Evening wind-down cue</p>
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
          <p className="text-[11px] font-semibold tracking-wider uppercase text-white/60">
            DVR & Windows
          </p>
          <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-4 space-y-4">
            <div className="space-y-2">
              <p className="text-[14px] font-semibold text-white">Recording folder</p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={draft.dvrDir}
                  onChange={(e) => setDraft({ ...draft, dvrDir: e.target.value })}
                  className="flex-1 h-9 px-3 rounded-xl bg-black/50 border border-white/[0.1] text-[12.5px] text-white outline-none focus:border-white/30"
                />
                <button
                  type="button"
                  onClick={handleBrowseFolder}
                  className="h-9 px-3.5 rounded-xl bg-white/[0.09] hover:bg-white/[0.16] text-[12.5px] font-semibold text-white shrink-0"
                >
                  Browse
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-[14px] font-semibold text-white">Recording storage cap</p>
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
                <p className="text-[14px] font-semibold text-white">Start silently with Windows</p>
                <p className="text-[12px] text-white/60">Launch into System Tray for Auto-Records & 5m alerts</p>
              </div>
              <span
                className={`w-10 h-6 rounded-full p-0.5 transition-colors flex shrink-0 ${
                  draft.startWithWindows ? "bg-accent-green justify-end" : "bg-white/20 justify-start"
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow" />
              </span>
            </button>
          </div>
        </section>

        {/* AI Curator */}
        <section className="space-y-3">
          <p className="text-[11px] font-semibold tracking-wider uppercase text-white/60">
            Today's AI Curator (Local Key Only)
          </p>
          <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[13.5px] font-semibold text-white">Gemini API Key</span>
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                className="text-[12px] font-semibold text-white/70 hover:text-white"
              >
                {showKey ? "Hide" : "Show"}
              </button>
            </div>
            <input
              type={showKey ? "text" : "password"}
              value={draft.geminiApiKey}
              onChange={(e) => setDraft({ ...draft, geminiApiKey: e.target.value })}
              placeholder="Paste Google AI Studio key..."
              className="w-full h-10 px-3.5 rounded-xl bg-black/50 border border-white/[0.1] text-[13px] text-white outline-none focus:border-white/30"
            />
            <p className="text-[11.5px] text-white/60">
              {draft.geminiApiKey ? `Saved (${draft.geminiApiKey.length} chars) · ` : ""}Model: {draft.geminiModel || "gemini-3.5-flash-lite"} · %APPDATA%\VibeTV\settings.json
            </p>
          </div>
        </section>

        {/* Stream Proxy Mode */}
        <section className="space-y-2">
          <p className="text-[11px] font-semibold tracking-wider uppercase text-white/60">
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

        {/* Backup Export / In-Modal Import (no window.prompt!) */}
        <section className="space-y-3 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="h-9 px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[12.5px] font-semibold text-white transition-colors"
            >
              Copy Backup JSON
            </button>
            <button
              type="button"
              onClick={() => setShowImportBox((v) => !v)}
              className="h-9 px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[12.5px] font-semibold text-white transition-colors"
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
                className="w-full p-3 rounded-xl bg-black/50 border border-white/[0.12] text-[12px] font-mono text-white outline-none focus:border-white/30"
              />
              <button
                type="button"
                onClick={handleImportSubmit}
                className="h-8 px-4 rounded-full bg-white text-black text-[12.5px] font-bold hover:bg-white/90"
              >
                Apply Backup
              </button>
            </div>
          )}
        </section>

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white text-[14px] font-semibold transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave({
                sessionBudgetMin: draft.sessionBudgetMin,
                windDownHour: draft.windDownHour,
                dvrBudgetGb: draft.dvrBudgetGb,
                dvrDir: draft.dvrDir,
                startWithWindows: draft.startWithWindows,
                geminiApiKey: draft.geminiApiKey,
                aiEnabled: Boolean(draft.geminiApiKey.trim()),
                proxyShieldMode: draft.proxyShieldMode,
                workerBaseUrl: draft.workerBaseUrl,
                workerApiKey: draft.workerApiKey,
              });
              onClose();
            }}
            className="flex-1 h-11 rounded-full bg-white text-black text-[14px] font-bold hover:bg-white/90 active:scale-[0.99] transition-all"
          >
            Save Settings
          </button>
        </div>
      </div>
    </ModalFrame>
  );
};
