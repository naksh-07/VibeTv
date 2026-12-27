import React from "react";
import type { ActiveDvrStatus, AppSettings, DvrRecording, ScheduledRecording } from "../types";
import { formatBytes, formatDurationShort, formatIstTime } from "../services/api";
import { Icon } from "./Icon";

interface LibraryViewProps {
  settings: AppSettings;
  dvrStatus: ActiveDvrStatus;
  recordings: DvrRecording[];
  scheduled: ScheduledRecording[];
  pendingDeleteIds: string[];
  bookmarkCounts?: Record<string, number>;
  onStopActiveRecording: () => void;
  onPlayRecording: (rec: DvrRecording) => void;
  onTogglePin: (rec: DvrRecording) => void;
  onDeleteRecording: (rec: DvrRecording) => void;
  onOpenFolder: (filePath?: string) => void;
  onCleanNow: () => void;
  onCancelScheduled: (id: string) => void;
  onToggleFollowAutoRec: (show: string) => void;
  onRemoveFollow: (show: string) => void;
  onOpenNotifyChannels: () => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  settings,
  dvrStatus,
  recordings,
  scheduled,
  pendingDeleteIds,
  bookmarkCounts,
  onStopActiveRecording,
  onPlayRecording,
  onTogglePin,
  onDeleteRecording,
  onOpenFolder,
  onCleanNow,
  onCancelScheduled,
  onToggleFollowAutoRec,
  onRemoveFollow,
  onOpenNotifyChannels,
}) => {
  const visibleRecs = recordings.filter((r) => !pendingDeleteIds.includes(r.id));
  const usedBytes = visibleRecs.reduce((sum, r) => sum + r.sizeBytes, 0);
  const capBytes = settings.dvrBudgetGb > 0 ? settings.dvrBudgetGb * 1024 * 1024 * 1024 : 0;
  const usedPct = capBytes > 0 ? Math.min(100, Math.round((usedBytes / capBytes) * 100)) : 0;
  const capLabel = settings.dvrBudgetGb === 0 ? "Unlimited" : `${settings.dvrBudgetGb} GB`;
  const folderLabel = settings.dvrDir || "Videos\\VibeTV";
  const activeSched = scheduled.filter(
    (s) => (s.status === "PENDING" || s.status === "RECORDING") && s.endEpoch > Date.now()
  );

  return (
    <div className="h-full overflow-y-auto scroll-stable">
      <div className="max-w-[1160px] mx-auto px-6 lg:px-8 py-6 space-y-7 pb-10">
        {/* Storage Header Card with Visual Quota Bar */}
        <section className="glass-panel rounded-[22px] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0 flex-1">
            <div className="vibe-circle-btn w-11 h-11 rounded-[14px] flex items-center justify-center shrink-0">
              <Icon name="ic_vault" size={20} className="vibe-icon-primary" />
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <h2 className="text-[15.5px] font-bold text-vibe-primary truncate">{folderLabel}</h2>
              <p className="text-[12.5px] text-vibe-secondary tabular-nums">
                {formatBytes(usedBytes)} used of {capLabel} · plain .mp4 (VLC-ready)
              </p>
              {capBytes > 0 && (
                <div
                  className="h-[4px] w-64 max-w-full rounded-full overflow-hidden"
                  style={{ background: "var(--track-bg)" }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.max(usedBytes > 0 ? 3 : 0, usedPct)}%`,
                      background: usedPct >= 85 ? "var(--accent-live)" : "var(--cta-bg)",
                    }}
                  />
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 select-none">
            <button
              type="button"
              onClick={() => onOpenFolder()}
              className="glass-pill h-9 px-4 rounded-full text-[13px] font-semibold text-vibe-primary active:scale-95"
            >
              Open Folder
            </button>
            <button
              type="button"
              onClick={onCleanNow}
              className="glass-pill h-9 px-4 rounded-full text-[13px] font-semibold text-vibe-primary active:scale-95"
            >
              Clean
            </button>
          </div>
        </section>

        {/* Active Recording Live Banner */}
        {dvrStatus.isRecording && (
          <section
            className="rounded-[20px] p-4 flex items-center justify-between gap-4"
            style={{
              background: "var(--accent-live-bg)",
              border: "1px solid var(--accent-live-border)",
            }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full animate-pulse shrink-0"
                style={{ background: "var(--accent-live)" }}
              />
              <div className="min-w-0">
                <p className="text-[14px] font-bold text-vibe-primary truncate">
                  Recording · {dvrStatus.showTitle || dvrStatus.channelName}
                </p>
                <p className="text-[12px] text-vibe-secondary truncate tabular-nums">
                  {dvrStatus.channelName} · {formatDurationShort(dvrStatus.elapsedSec)} elapsed · saving to {folderLabel}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onStopActiveRecording}
              className="h-9 px-4 rounded-full text-white text-[13px] font-bold hover:opacity-90 active:scale-95 transition-all shrink-0"
              style={{ background: "var(--accent-live)" }}
            >
              Stop & Save
            </button>
          </section>
        )}

        {/* Saved Recordings */}
        <section className="space-y-3">
          <h3 className="text-[16px] font-bold text-vibe-primary tracking-tight">
            Saved to Watch Later
          </h3>
          {visibleRecs.length === 0 ? (
            <div className="glass-card rounded-[20px] p-6 text-[13.5px] text-vibe-secondary">
              Nothing saved yet. Press <kbd className="vibe-kbd mx-0.5">R</kbd> during live TV or click Save Later on Today's picks.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleRecs.map((rec) => {
                const pinned = rec.retentionMode === "PINNED";
                const momentCount = bookmarkCounts?.[rec.id] || 0;
                return (
                  <div key={rec.id} className="glass-card rounded-[20px] p-4 flex flex-col gap-3">
                    <div className="relative z-10 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h4 className="text-[15px] font-semibold text-vibe-primary truncate">
                          {rec.showTitle || rec.channelName}
                        </h4>
                        <p className="text-[12px] text-vibe-secondary truncate tabular-nums mt-0.5">
                          {rec.channelName} · {formatDurationShort(rec.durationSec)} · {formatBytes(rec.sizeBytes)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {momentCount > 0 && (
                          <span
                            className="text-[11px] font-semibold px-2 py-0.5 rounded-full inline-flex items-center gap-1 tabular-nums"
                            style={{
                              background: "var(--chip-hover)",
                              color: "var(--text-secondary)",
                              border: "1px solid var(--border-subtle)",
                            }}
                          >
                            <Icon name="ic_bookmark" size={11} className="vibe-icon-primary" />
                            {momentCount} {momentCount === 1 ? "moment" : "moments"}
                          </span>
                        )}
                        <span
                          className="text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums"
                          style={
                            pinned
                              ? {
                                  background: "var(--accent-green-bg)",
                                  color: "var(--accent-green)",
                                  border: "1px solid var(--accent-green-border)",
                                }
                              : {
                                  background: "var(--accent-amber-bg)",
                                  color: "var(--accent-amber)",
                                  border: "1px solid var(--accent-amber-border)",
                                }
                          }
                        >
                          {pinned ? "Pinned" : rec.retentionMode === "TEMP_2H" ? "2h" : "7d"}
                        </span>
                      </div>
                    </div>
                    <div className="relative z-10 mt-auto flex items-center gap-2 select-none pt-1">
                      <button
                        type="button"
                        onClick={() => onPlayRecording(rec)}
                        className="vibe-cta h-8 px-4 rounded-full text-[12.5px] font-bold active:scale-95 transition-all"
                      >
                        Play
                      </button>
                      <button
                        type="button"
                        onClick={() => onTogglePin(rec)}
                        className="vibe-chip h-8 px-3.5 rounded-full text-[12.5px] font-semibold active:scale-95"
                      >
                        {pinned ? "Unpin" : "Keep"}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenFolder(rec.filePath)}
                        className="vibe-chip h-8 px-3.5 rounded-full text-[12.5px] font-semibold active:scale-95"
                      >
                        Explorer
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteRecording(rec)}
                        className="ml-auto h-8 px-3.5 rounded-full active:scale-95 text-[12.5px] font-semibold transition-all hover:opacity-85"
                        style={{
                          background: "var(--accent-live-bg)",
                          color: "var(--accent-live)",
                          border: "1px solid var(--accent-live-border)",
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Bottom 2-Column Balanced Grid: Scheduled Auto-Records + Followed Shows */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="space-y-3">
            <h3 className="text-[16px] font-bold text-vibe-primary tracking-tight">
              Scheduled Auto-Records
            </h3>
            {activeSched.length === 0 ? (
              <div className="glass-card rounded-[20px] p-5 text-[13.5px] text-vibe-secondary">
                No upcoming auto-records scheduled.
              </div>
            ) : (
              <div className="space-y-2.5">
                {activeSched.map((s) => (
                  <div
                    key={s.id}
                    className="glass-card rounded-[18px] px-4 py-3.5 flex items-center justify-between gap-4"
                  >
                    <div className="relative z-10 min-w-0">
                      <p className="text-[14px] font-semibold text-vibe-primary truncate">
                        {s.showTitle}
                      </p>
                      <p className="text-[12px] text-vibe-secondary tabular-nums mt-0.5">
                        {s.channelName} · {formatIstTime(s.startEpoch)} – {formatIstTime(s.endEpoch)} IST
                        {s.status === "RECORDING" ? " · Recording now" : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onCancelScheduled(s.id)}
                      className="relative z-10 vibe-chip h-8 px-3.5 rounded-full text-[12px] font-semibold hover:text-[var(--accent-live)] shrink-0 active:scale-95"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-bold text-vibe-primary tracking-tight">
                Followed Shows
              </h3>
              <button
                type="button"
                onClick={onOpenNotifyChannels}
                className="vibe-chip h-8 px-3.5 rounded-full text-[12px] font-semibold active:scale-95"
              >
                Channels
              </button>
            </div>
            {settings.followedShows.length === 0 ? (
              <div className="glass-card rounded-[20px] p-5 text-[13.5px] text-vibe-secondary">
                Follow a show from Today or the 24h Guide for 5m reminders or auto-recording.
              </div>
            ) : (
              <div className="space-y-2.5">
                {settings.followedShows.map((show) => {
                  const auto = settings.autoRecordShows.some(
                    (a) => a.toLowerCase() === show.toLowerCase()
                  );
                  return (
                    <div
                      key={show}
                      className="glass-card rounded-[18px] px-4 py-3.5 flex items-center justify-between gap-4"
                    >
                      <span className="relative z-10 text-[14px] font-semibold text-vibe-primary truncate">
                        {show}
                      </span>
                      <div className="relative z-10 flex items-center gap-2 shrink-0 select-none">
                        <button
                          type="button"
                          onClick={() => onToggleFollowAutoRec(show)}
                          className="h-8 px-3 rounded-full text-[12px] font-semibold border transition-all active:scale-95"
                          style={
                            auto
                              ? {
                                  background: "var(--accent-live-bg)",
                                  color: "var(--accent-live)",
                                  borderColor: "var(--accent-live-border)",
                                }
                              : {
                                  background: "var(--chip-bg)",
                                  color: "var(--text-primary)",
                                  borderColor: "var(--chip-border)",
                                }
                          }
                        >
                          {auto ? "Auto-Rec ON" : "Auto-Rec"}
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveFollow(show)}
                          className="vibe-chip h-8 px-3 rounded-full text-[12px] font-semibold active:scale-95"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
