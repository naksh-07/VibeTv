import React from "react";
import type { AiPick, AppSettings, Channel, DailyAiCuration } from "../types";
import { formatIstTime, getIstHour } from "../services/api";
import { ChannelLogo } from "./ChannelLogo";
import { Icon } from "./Icon";

interface TodayViewProps {
  channels: Channel[];
  curation: DailyAiCuration | null;
  settings: AppSettings;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onPlayChannel: (channel: Channel) => void;
  onSaveLater: (pick: AiPick) => void;
  onRemind5m: (pick: AiPick) => void;
  onAutoRecord: (pick: AiPick) => void;
  onToggleFollow: (title: string) => void;
  onSkip: (title: string) => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  channels,
  curation,
  settings,
  loading,
  error,
  onRefresh,
  onOpenSettings,
  onPlayChannel,
  onSaveLater,
  onRemind5m,
  onAutoRecord,
  onToggleFollow,
  onSkip,
}) => {
  const now = Date.now();
  const istHour = getIstHour();
  const isWindDown = settings.windDownHour >= 18 && istHour >= settings.windDownHour;
  const picks = (curation?.topPicks || [])
    .filter((p) => {
      const key = p.title.trim().toLowerCase();
      return !(settings.dismissedShows[key] && settings.dismissedShows[key] > now);
    })
    .sort((a, b) => {
      const af = settings.followedShows.some((f) => a.title.toLowerCase().includes(f.toLowerCase())) ? 1 : 0;
      const bf = settings.followedShows.some((f) => b.title.toLowerCase().includes(f.toLowerCase())) ? 1 : 0;
      return bf - af;
    });
  const livePick = picks.find((p) => p.startEpoch <= now && now < p.endEpoch) || picks[0];
  const findCh = (id: number) => channels.find((c) => c.id === id);

  if (!settings.geminiApiKey.trim()) {
    return (
      <div className="h-full flex items-center justify-center p-8">
        <div className="glass-panel rounded-sheet max-w-md w-full p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-white/10 mx-auto flex items-center justify-center">
            <Icon name="ic_sparkle" size={24} />
          </div>
          <h2 className="text-xl font-bold text-white">Today's Calm Edition</h2>
          <p className="text-[13.5px] text-text-secondary leading-relaxed">
            Paste your Google AI Studio Gemini key in Settings once. VibeTV makes a single daily request and picks 5 genuinely worthwhile shows — no infinite feeds.
          </p>
          <button
            onClick={onOpenSettings}
            className="h-10 px-6 rounded-full bg-white text-black text-[13.5px] font-bold hover:bg-white/90"
          >
            Add Gemini Key
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto px-7 py-6 space-y-6">
      {/* Live Hero Pick */}
      {livePick && (() => {
        const ch = findCh(livePick.channelId);
        const isLive = livePick.startEpoch <= now && now < livePick.endEpoch;
        return (
          <section className="glass-panel rounded-[26px] p-6 flex items-center justify-between gap-6">
            <div className="flex items-center gap-5 min-w-0">
              {ch && <ChannelLogo channel={ch} size={64} />}
              <div className="min-w-0 space-y-1">
                <p className="text-[11px] font-semibold tracking-[0.08em] uppercase text-text-secondary">
                  {isLive ? "Live Now · Curated" : `Up Next · ${livePick.startTimeStr} IST`}
                </p>
                <h2 className="text-2xl font-bold text-white truncate">{livePick.title}</h2>
                <p className="text-[13.5px] text-text-secondary truncate">
                  {livePick.channelName} · {livePick.reason}
                </p>
              </div>
            </div>
            {ch && (
              <button
                onClick={() => onPlayChannel(ch)}
                className="h-11 px-6 rounded-full bg-white text-black text-[14px] font-bold hover:bg-white/90 shrink-0"
              >
                {isLive ? "Play" : "Tune In"}
              </button>
            )}
          </section>
        );
      })()}

      {/* Header row */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white">Today's Edition</h1>
          <p className="text-[13px] text-text-muted">
            {isWindDown
              ? "Wind-down hours · save shows for tomorrow"
              : curation
                ? `Updated ${formatIstTime(curation.updatedAtMs)} IST · ${picks.length} picks (${curation.model})`
                : "Finite daily briefing — 5 intentional picks"}
          </p>
        </div>
        <button
          onClick={onRefresh}
          disabled={loading}
          className="h-9 px-4 rounded-full glass-pill text-[13px] font-semibold text-white hover:bg-white/[0.14] disabled:opacity-50 flex items-center gap-2"
        >
          <Icon name="ic_sync" size={14} className={loading ? "animate-spin" : ""} />
          {loading ? "Curating..." : "Refresh"}
        </button>
      </div>

      {error && (
        <div className="rounded-2xl border border-accent-live/30 bg-accent-live/10 px-4 py-3 text-[13px] text-accent-live">
          {error}
        </div>
      )}

      {picks.length === 0 && !loading ? (
        <div className="rounded-card border border-white/[0.08] bg-surface-raised/60 p-12 text-center space-y-3">
          <p className="text-[15px] font-semibold text-white">No briefing cached yet for today</p>
          <button
            onClick={onRefresh}
            className="h-10 px-5 rounded-full bg-white text-black text-[13px] font-bold"
          >
            Generate Today's 5 Picks
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pb-8">
          {picks.map((pick) => {
            const ch = findCh(pick.channelId);
            const isLive = pick.startEpoch <= now && now < pick.endEpoch;
            const isFollowed = settings.followedShows.some(
              (f) => f.toLowerCase() === pick.title.toLowerCase()
            );
            return (
              <article
                key={`${pick.channelId}_${pick.startEpoch}`}
                className="glass-card rounded-card p-5 flex flex-col gap-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {ch && <ChannelLogo channel={ch} size={42} />}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[12px] font-semibold">
                        <span className={isLive ? "text-accent-live" : "text-accent-amber"}>
                          {isLive ? "LIVE" : pick.startTimeStr}
                        </span>
                        <span className="text-white/30">·</span>
                        <span className="text-text-secondary truncate">{pick.channelName}</span>
                      </div>
                      <h3 className="text-[16px] font-bold text-white truncate">{pick.title}</h3>
                    </div>
                  </div>
                  <button
                    onClick={() => onSkip(pick.title)}
                    className="text-[12px] text-text-muted hover:text-white px-2 py-1"
                  >
                    Skip
                  </button>
                </div>

                <p className="text-[13px] text-text-secondary leading-relaxed">{pick.reason}</p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {isLive ? (
                    <>
                      <button
                        onClick={() => ch && onPlayChannel(ch)}
                        className="h-8 px-4 rounded-full bg-white text-black text-[12.5px] font-bold"
                      >
                        Watch Now
                      </button>
                      <button
                        onClick={() => onSaveLater(pick)}
                        className="h-8 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[12.5px] font-semibold text-white"
                      >
                        Save Later
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => onRemind5m(pick)}
                        className="h-8 px-4 rounded-full bg-white text-black text-[12.5px] font-bold"
                      >
                        Remind 5m
                      </button>
                      <button
                        onClick={() => onAutoRecord(pick)}
                        className="h-8 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-[12.5px] font-semibold text-white"
                      >
                        Auto-Rec
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => onToggleFollow(pick.title)}
                    className={`h-8 px-3.5 rounded-full text-[12.5px] font-semibold border transition-colors ${
                      isFollowed
                        ? "bg-accent-amber/15 text-accent-amber border-accent-amber/40"
                        : "bg-white/[0.06] text-white/80 border-white/[0.08] hover:bg-white/[0.12]"
                    }`}
                  >
                    {isFollowed ? "Following" : "Follow"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
