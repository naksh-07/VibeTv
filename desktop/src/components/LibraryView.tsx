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
  const capLabel = settings.dvrBudgetGb === 0 ? "Unlimited" : `${settings.dvrBudgetGb} GB`;
  const folderLabel = settings.dvrDir || "Videos\\VibeTV";
  const activeSched = scheduled.filter(
    (s) => (s.status === "PENDING" || s.status === "RECORDING") && s.endEpoch > Date.now()
  );

  return (
    <div className="h-full overflow-y-auto scroll-stable px-7 py-6 space-y-7 pb-10">
      {/* Storage Header Card */}
      <section className="glass-panel rounded-[22px] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-white/[0.08] border border-white/[0.1] flex items-center justify-center shrink-0">
            <Icon name="ic_vault" size={22} />
          </div>
          <div className="min-w-0">
            <h2 className="text-[16px] font-bold text-white truncate">{folderLabel}</h2>
            <p className="text-[13px] text-white/60">
              {formatBytes(usedBytes)} used of {capLabel} · plain .mp4 (VLC-ready)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 select-none">
          <button
            type="button"
            onClick={() => onOpenFolder()}
            className="h-9 px-4 rounded-full bg-white/[0.09] hover:bg-white/[0.16] active:scale-95 text-[13px] font-semibold text-white transition-all"
          >
            Open Folder
          </button>
          <button
            type="button"
            onClick={onCleanNow}
            className="h-9 px-4 rounded-full bg-white/[0.09] hover:bg-white/[0.16] active:scale-95 text-[13px] font-semibold text-white transition-all"
          >
            Clean
          </button>
        </div>
      </section>

      {/* Active Recording Live Banner */}
      {dvrStatus.isRecording && (
        <section className="rounded-[22px] border border-accent-live/40 bg-accent-live/12 p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-accent-live animate-pulse shrink-0" />
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-white truncate">
                Recording · {dvrStatus.showTitle || dvrStatus.channelName}
              </p>
              <p className="text-[12px] text-white/75 truncate">
                {dvrStatus.channelName} · {formatDurationShort(dvrStatus.elapsedSec)} elapsed · saving to {folderLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onStopActiveRecording}
            className="h-9 px-4 rounded-full bg-accent-live text-white text-[13px] font-bold hover:bg-accent-live/90 active:scale-95 transition-all shrink-0"
          >
            Stop & Save
          </button>
        </section>
      )}

      {/* Saved Recordings */}
      <section className="space-y-3">
        <h3 className="text-[17px] font-bold text-white">Saved to Watch Later</h3>
        {visibleRecs.length === 0 ? (
          <div className="rounded-card border border-white/[0.07] bg-surface-raised/60 p-6 text-[13.5px] text-white/60">
            Nothing saved yet. Press <kbd className="vibe-kbd mx-0.5">R</kbd> during live TV or click Save Later on Today's picks.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {visibleRecs.map((rec) => {
              const pinned = rec.retentionMode === "PINNED";
              return (
                <div key={rec.id} className="glass-card rounded-card p-4 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h4 className="text-[15px] font-semibold text-white truncate">
                        {rec.showTitle || rec.channelName}
                      </h4>
                      <p className="text-[12px] text-white/60 truncate">
                        {rec.channelName} · {formatDurationShort(rec.durationSec)} · {formatBytes(rec.sizeBytes)}
                      </p>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                        pinned
                          ? "bg-accent-green/15 text-accent-green"
                          : "bg-accent-amber/15 text-accent-amber"
                      }`}
                    >
                      {pinned ? "Pinned" : rec.retentionMode === "TEMP_2H" ? "2h" : "7d"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 select-none">
                    <button
                      type="button"
                      onClick={() => onPlayRecording(rec)}
                      className="h-8 px-4 rounded-full bg-white text-black text-[12.5px] font-bold hover:bg-white/90 active:scale-95 transition-all"
                    >
                      Play
                    </button>
                    <button
                      type="button"
                      onClick={() => onTogglePin(rec)}
                      className="h-8 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] active:scale-95 text-[12.5px] font-semibold text-white transition-all"
                    >
                      {pinned ? "Unpin" : "Keep"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenFolder(rec.filePath)}
                      className="h-8 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] active:scale-95 text-[12.5px] font-semibold text-white transition-all"
                    >
                      Explorer
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteRecording(rec)}
                      className="ml-auto h-8 px-3.5 rounded-full bg-accent-live/15 hover:bg-accent-live/25 active:scale-95 text-[12.5px] font-semibold text-accent-live transition-all"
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

      {/* Scheduled Auto-Records */}
      <section className="space-y-3">
        <h3 className="text-[17px] font-bold text-white">Scheduled Auto-Records</h3>
        {activeSched.length === 0 ? (
          <div className="rounded-card border border-white/[0.07] bg-surface-raised/60 p-5 text-[13.5px] text-white/60">
            No upcoming auto-records scheduled.
          </div>
        ) : (
          <div className="space-y-2">
            {activeSched.map((s) => (
              <div
                key={s.id}
                className="rounded-2xl border border-white/[0.08] bg-surface-raised/80 px-4 py-3 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-white truncate">{s.showTitle}</p>
                  <p className="text-[12px] text-white/60">
                    {s.channelName} · {formatIstTime(s.startEpoch)} – {formatIstTime(s.endEpoch)} IST
                    {s.status === "RECORDING" ? " · Recording now" : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onCancelScheduled(s.id)}
                  className="h-8 px-3.5 rounded-full bg-white/[0.08] hover:bg-accent-live/20 active:scale-95 text-[12px] font-semibold text-white hover:text-accent-live shrink-0 transition-all"
                >
                  Cancel
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Followed Shows */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[17px] font-bold text-white">Followed Shows</h3>
          <button
            type="button"
            onClick={onOpenNotifyChannels}
            className="h-8 px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.15] active:scale-95 text-[12.5px] font-semibold text-white transition-all"
          >
            Channels
          </button>
        </div>
        {settings.followedShows.length === 0 ? (
          <div className="rounded-card border border-white/[0.07] bg-surface-raised/60 p-5 text-[13.5px] text-white/60">
            Follow a show from Today or the 24h Guide to get 5m reminders or auto-recording.
          </div>
        ) : (
          <div className="space-y-2">
            {settings.followedShows.map((show) => {
              const auto = settings.autoRecordShows.some(
                (a) => a.toLowerCase() === show.toLowerCase()
              );
              return (
                <div
                  key={show}
                  className="rounded-2xl border border-white/[0.08] bg-surface-raised/80 px-4 py-3 flex items-center justify-between gap-4"
                >
                  <span className="text-[14px] font-semibold text-white truncate">{show}</span>
                  <div className="flex items-center gap-2 shrink-0 select-none">
                    <button
                      type="button"
                      onClick={() => onToggleFollowAutoRec(show)}
                      className={`h-8 px-3.5 rounded-full text-[12px] font-semibold border transition-all active:scale-95 ${
                        auto
                          ? "bg-accent-live/20 text-accent-live border-accent-live/40"
                          : "bg-white/[0.07] text-white/85 border-white/[0.09] hover:bg-white/[0.14]"
                      }`}
                    >
                      {auto ? "Auto-Rec ON" : "Auto-Rec"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveFollow(show)}
                      className="h-8 px-3.5 rounded-full bg-white/[0.07] hover:bg-white/[0.14] active:scale-95 text-[12px] font-semibold text-white/85 transition-all"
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
  );
};
