import React, { useEffect, useState } from "react";
import type { AppSettings, Channel, EpgShow } from "../types";
import { api, fetchChannelCatalogue, formatIstTime, showProgress } from "../services/api";
import { ChannelLogo } from "./ChannelLogo";
import { Icon } from "./Icon";

/* ---- Shared Frosted Modal Frame ---- */
const ModalFrame: React.FC<{
  title: string;
  subtitle?: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}> = ({ title, subtitle, onClose, wide, children }) => (
  <div
    className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-md flex items-center justify-center p-6"
    onClick={onClose}
  >
    <div
      className={`glass-panel rounded-sheet w-full ${
        wide ? "max-w-3xl" : "max-w-xl"
      } max-h-[85vh] flex flex-col overflow-hidden animate-sheet`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="px-6 py-4 flex items-center justify-between gap-4 border-b border-white/[0.08]">
        <div>
          <h2 className="text-[19px] font-bold text-white">{title}</h2>
          {subtitle && <p className="text-[12.5px] text-text-muted">{subtitle}</p>}
        </div>
        <button
          onClick={onClose}
          className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center"
        >
          <Icon name="ic_close" size={14} />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto p-6">{children}</div>
    </div>
  </div>
);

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
  const [loading, setLoading] = useState(false);

  const selectedChannel = channels.find((c) => c.id === selectedId) || channels[0];

  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetchChannelCatalogue(workerBaseUrl, selectedId, proxyPort)
      .then((list) => alive && setShows(list))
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
      <div className="flex gap-2 overflow-x-auto pb-3 border-b border-white/[0.1] mb-4">
        {channels.map((ch) => (
          <button
            key={ch.id}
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
      ) : shows.length === 0 ? (
        <p className="text-[13.5px] text-text-muted py-8 text-center">
          No 24h schedule available for this feed right now.
        </p>
      ) : (
        <div className="space-y-2.5">
          {shows.map((s, i) => {
            const live = s.startEpoch <= Date.now() && Date.now() < s.endEpoch;
            return (
              <div
                key={`${s.startEpoch}_${i}`}
                className={`rounded-2xl border p-4 flex items-center justify-between gap-4 ${
                  live ? "border-white/20 bg-white/[0.06]" : "border-white/[0.07] bg-white/[0.02]"
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 text-[12px]">
                    <span className={live ? "text-accent-live font-semibold" : "text-text-muted"}>
                      {live ? "LIVE" : `${formatIstTime(s.startEpoch)} – ${formatIstTime(s.endEpoch)}`}
                    </span>
                  </div>
                  <p className="text-[14.5px] font-semibold text-white truncate">{s.title}</p>
                  {s.description && (
                    <p className="text-[12px] text-text-muted line-clamp-2">{s.description}</p>
                  )}
                  {live && (
                    <div className="h-[3px] w-48 rounded-full bg-white/15 overflow-hidden pt-0">
                      <div className="h-full bg-accent-live" style={{ width: `${showProgress(s)}%` }} />
                    </div>
                  )}
                </div>
                {live ? (
                  <button
                    onClick={() => {
                      onTune(selectedChannel);
                      onClose();
                    }}
                    className="h-8 px-4 rounded-full bg-white text-black text-[12.5px] font-bold shrink-0"
                  >
                    Watch
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => onRemind(selectedChannel, s)}
                      className="h-8 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-[12px] font-semibold text-white"
                    >
                      Remind
                    </button>
                    <button
                      onClick={() => onSchedule(selectedChannel, s)}
                      className="h-8 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-[12px] font-semibold text-white"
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
            onClick={() => {
              onSelect(ch);
              onClose();
            }}
            className={`rounded-2xl p-3 flex items-center gap-3 text-left border transition-colors ${
              active
                ? "bg-white text-black border-white"
                : "bg-white/[0.04] text-white border-white/[0.07] hover:bg-white/[0.1]"
            }`}
          >
            <ChannelLogo channel={ch} size={36} />
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold truncate">{ch.name}</p>
              <p className={`text-[11.5px] truncate ${active ? "text-black/60" : "text-text-muted"}`}>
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
  onSave: (next: AppSettings) => void;
  onClose: () => void;
}> = ({ channels, settings, onSave, onClose }) => {
  const [draft, setDraft] = useState(settings);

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
      subtitle="Windows Toast alerts fire 5m before selected channels or followed shows."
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
                  onClick={() =>
                    setDraft({
                      ...draft,
                      followedShows: draft.followedShows.filter((s) => s !== show),
                      autoRecordShows: draft.autoRecordShows.filter((s) => s !== show),
                    })
                  }
                  className="px-3 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[12.5px] text-white"
                >
                  {show} ×
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold tracking-wider uppercase text-text-muted">
            Per-Channel Alerts
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setDraft({ ...draft, notifiedChannelIds: [...draft.favoriteChannelIds] })}
              className="px-3 py-1 rounded-full bg-white/[0.08] text-[11.5px] font-semibold text-white"
            >
              Favorites Only
            </button>
            <button
              onClick={() => setDraft({ ...draft, notifiedChannelIds: [] })}
              className="px-3 py-1 rounded-full bg-white/[0.08] text-[11.5px] font-semibold text-white"
            >
              Off All
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          {channels.map((ch) => {
            const on = draft.notifiedChannelIds.includes(ch.id);
            return (
              <div
                key={ch.id}
                onClick={() => toggleChannel(ch.id)}
                className="cursor-pointer rounded-2xl px-4 py-3 bg-white/[0.04] hover:bg-white/[0.08] flex items-center justify-between"
              >
                <div>
                  <p className="text-[14px] font-semibold text-white">{ch.name}</p>
                  <p className="text-[11.5px] text-text-muted">{ch.category}</p>
                </div>
                <span
                  className={`w-10 h-6 rounded-full p-0.5 transition-colors flex ${
                    on ? "bg-accent-green justify-end" : "bg-white/20 justify-start"
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow" />
                </span>
              </div>
            );
          })}
        </div>

        <button
          onClick={() => {
            onSave(draft);
            onClose();
          }}
          className="w-full h-11 rounded-full bg-white text-black text-[14px] font-bold hover:bg-white/90"
        >
          Done & Save Alerts
        </button>
      </div>
    </ModalFrame>
  );
};

/* ---- Settings Modal (Mindful Viewing, DVR, AI, Autostart, JSON Export/Import) ---- */
export const SettingsModal: React.FC<{
  settings: AppSettings;
  onSave: (next: AppSettings) => void;
  onClose: () => void;
  onBanner: (msg: string) => void;
}> = ({ settings, onSave, onClose, onBanner }) => {
  const [draft, setDraft] = useState(settings);
  const [showKey, setShowKey] = useState(false);

  const chip = (active: boolean) =>
    `px-3.5 py-2 rounded-full text-[12.5px] font-semibold border transition-colors ${
      active
        ? "bg-white text-black border-white"
        : "bg-white/[0.06] text-white/80 border-white/[0.08] hover:bg-white/[0.12]"
    }`;

  const handleExport = async () => {
    try {
      const json = await api.exportSettingsJson();
      await navigator.clipboard.writeText(json);
      onBanner("Backup JSON copied to clipboard (API keys excluded)");
    } catch (e: any) {
      onBanner(`Export failed: ${e?.message || e}`);
    }
  };

  const handleImport = async () => {
    const raw = window.prompt("Paste VibeTV settings backup JSON:");
    if (!raw) return;
    try {
      const updated = await api.importSettingsJson(raw);
      setDraft(updated);
      onSave(updated);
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
          <p className="text-[11px] font-semibold tracking-wider uppercase text-text-muted">
            Mindful Viewing
          </p>
          <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-4 space-y-4">
            <div className="space-y-2">
              <p className="text-[14px] font-semibold text-white">Free-time session reminder</p>
              <div className="flex flex-wrap gap-2">
                {[0, 30, 45, 60, 90].map((m) => (
                  <button
                    key={m}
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

        {/* DVR & Desktop */}
        <section className="space-y-3">
          <p className="text-[11px] font-semibold tracking-wider uppercase text-text-muted">
            DVR & Windows
          </p>
          <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-4 space-y-4">
            <div className="space-y-2">
              <p className="text-[14px] font-semibold text-white">Recording storage cap (Videos\VibeTV)</p>
              <div className="flex flex-wrap gap-2">
                {[
                  [5, "5 GB"],
                  [10, "10 GB"],
                  [20, "20 GB"],
                  [0, "Unlimited"],
                ].map(([gb, label]) => (
                  <button
                    key={label}
                    onClick={() => setDraft({ ...draft, dvrBudgetGb: Number(gb) })}
                    className={chip(draft.dvrBudgetGb === Number(gb))}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center justify-between cursor-pointer">
              <div>
                <p className="text-[14px] font-semibold text-white">Start silently with Windows</p>
                <p className="text-[12px] text-text-muted">Launch into System Tray for Auto-Records & 5m alerts</p>
              </div>
              <input
                type="checkbox"
                checked={draft.startWithWindows}
                onChange={(e) => setDraft({ ...draft, startWithWindows: e.target.checked })}
                className="w-5 h-5 accent-accent-green"
              />
            </label>
          </div>
        </section>

        {/* AI Curator */}
        <section className="space-y-3">
          <p className="text-[11px] font-semibold tracking-wider uppercase text-text-muted">
            Today's AI Curator (Local Key Only)
          </p>
          <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[13.5px] font-semibold text-white">Gemini API Key</span>
              <button
                onClick={() => setShowKey((s) => !s)}
                className="text-[12px] font-semibold text-text-secondary hover:text-white"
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
            <p className="text-[11.5px] text-text-muted">
              Model: {draft.geminiModel || "gemini-3.5-flash-lite"} · Stored strictly in %APPDATA%\VibeTV\settings.json
            </p>
          </div>
        </section>

        {/* Stream Proxy Mode */}
        <section className="space-y-2">
          <p className="text-[11px] font-semibold tracking-wider uppercase text-text-muted">
            Stream Routing
          </p>
          <div className="flex flex-wrap gap-2">
            {(["AUTO", "FORCE_PROXY", "DIRECT_ONLY"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setDraft({ ...draft, proxyShieldMode: m })}
                className={chip(draft.proxyShieldMode === m)}
              >
                {m === "AUTO" ? "Auto Failover" : m === "FORCE_PROXY" ? "Edge Proxy" : "Direct Only"}
              </button>
            ))}
          </div>
        </section>

        {/* Backup Export/Import */}
        <section className="flex items-center gap-2 pt-1">
          <button
            onClick={handleExport}
            className="h-9 px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[12.5px] font-semibold text-white"
          >
            Export JSON Backup
          </button>
          <button
            onClick={handleImport}
            className="h-9 px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[12.5px] font-semibold text-white"
          >
            Import JSON
          </button>
        </section>

        <button
          onClick={() => {
            onSave(draft);
            onClose();
          }}
          className="w-full h-11 rounded-full bg-white text-black text-[14px] font-bold hover:bg-white/90"
        >
          Save Settings
        </button>
      </div>
    </ModalFrame>
  );
};
