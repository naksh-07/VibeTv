import React from "react";
import type { AiPick, AppSettings, Channel, DailyAiCuration } from "../types";
import { formatIstTime, getIstHour, matchesFollowRule } from "../services/api";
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

function formatCurationSource(raw?: string): string {
  const s = (raw || "").toLowerCase();
  if (s.includes("gemini")) return "Edge Curated";
  if (s.includes("heuristic")) return "Schedule Picks";
  return "Edge Curated";
}

export const TodayView: React.FC<TodayViewProps> = ({
  channels,
  curation,
  settings,
  loading,
  error,
  onRefresh,
  onOpenSettings: _onOpenSettings,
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

  const dismissedLower = new Map<string, number>();
  for (const [k, exp] of Object.entries(settings.dismissedShows || {})) {
    if (typeof exp === "number" && exp > now) {
      dismissedLower.set(k.trim().toLowerCase(), exp);
    }
  }

  const picks = (curation?.topPicks || [])
    .filter((p) => {
      if (p.endEpoch <= now) return false;
      const key = p.title.trim().toLowerCase();
      return !dismissedLower.has(key);
    })
    .sort((a, b) => {
      const af = matchesFollowRule(a.title, settings.followedShows) ? 1 : 0;
      const bf = matchesFollowRule(b.title, settings.followedShows) ? 1 : 0;
      return bf - af;
    });

  const livePick =
    picks.find((p) => p.startEpoch <= now && now < p.endEpoch) ||
    picks.find((p) => p.endEpoch > now) ||
    null;
  const gridPicks = livePick
    ? picks.filter((p) => !(p.channelId === livePick.channelId && p.startEpoch === livePick.startEpoch))
    : picks;

  const findCh = (id: number) => channels.find((c) => c.id === id);
  const sourceBadge = formatCurationSource(curation?.source);

  return (
    <div className="h-full overflow-y-auto scroll-stable">
      <div className="max-w-[1440px] mx-auto px-6 lg:px-8 py-6 space-y-6 pb-10">
        {/* Live / Featured Hero Pick */}
        {livePick && (() => {
          const ch = findCh(livePick.channelId);
          const isLive = livePick.startEpoch <= now && now < livePick.endEpoch;
          const isFollowed = matchesFollowRule(livePick.title, settings.followedShows);
          return (
            <section className="hero-surface rounded-[24px] p-6 lg:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div className="relative z-10 flex items-center gap-5 min-w-0">
                {ch && <ChannelLogo channel={ch} size={68} className="shadow-md" />}
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-[0.06em]"
                      style={
                        isLive
                          ? {
                              background: "var(--accent-live-bg)",
                              border: "1px solid var(--accent-live-border)",
                              color: "var(--accent-live)",
                            }
                          : {
                              background: "var(--accent-amber-bg)",
                              border: "1px solid var(--accent-amber-border)",
                              color: "var(--accent-amber)",
                            }
                      }
                    >
                      {isLive && (
                        <span
                          className="w-1.5 h-1.5 rounded-full animate-pulse"
                          style={{ background: "var(--accent-live)" }}
                        />
                      )}
                      {isLive ? "Live Now" : `Up Next · ${livePick.startTimeStr}`}
                    </span>
                    <span className="text-[12px] font-medium text-vibe-secondary">
                      {livePick.channelName}
                    </span>
                    {isFollowed && (
                      <span
                        className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full"
                        style={{
                          background: "var(--accent-amber-bg)",
                          color: "var(--accent-amber)",
                          border: "1px solid var(--accent-amber-border)",
                        }}
                      >
                        Followed
                      </span>
                    )}
                  </div>
                  <h2 className="text-[22px] lg:text-[26px] font-bold tracking-tight text-vibe-primary truncate">
                    {livePick.title}
                  </h2>
                  <p className="text-[13.5px] text-vibe-secondary max-w-2xl leading-relaxed">
                    {livePick.reason}
                  </p>
                </div>
              </div>
              <div className="relative z-10 flex items-center gap-2 shrink-0 select-none">
                {ch &&
                  (isLive ? (
                    <button
                      type="button"
                      onClick={() => onSaveLater(livePick)}
                      className="glass-pill h-10 px-4 rounded-full text-[13px] font-semibold text-vibe-primary active:scale-95"
                    >
                      Save Later
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRemind5m(livePick)}
                      className="glass-pill h-10 px-4 rounded-full text-[13px] font-semibold text-vibe-primary active:scale-95"
                    >
                      Remind 5m
                    </button>
                  ))}
                {ch && (
                  <button
                    type="button"
                    onClick={() => onPlayChannel(ch)}
                    className="vibe-cta h-10 px-5 rounded-full text-[13.5px] font-bold active:scale-95 transition-all flex items-center gap-2"
                  >
                    <Icon name="ic_play_arrow" size={14} className="vibe-icon-cta" />
                    {isLive ? "Watch Live" : "Tune In"}
                  </button>
                )}
              </div>
            </section>
          );
        })()}

        {/* Clean Section Header (human-readable source badge, zero duplicate slug!) */}
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-[19px] font-bold text-vibe-primary tracking-tight">
                {livePick && gridPicks.length > 0 ? "Later Today" : "Today's Edition"}
              </h1>
              <span
                className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
                style={{
                  background: "var(--accent-amber-bg)",
                  color: "var(--accent-amber)",
                  border: "1px solid var(--accent-amber-border)",
                }}
              >
                {sourceBadge}
              </span>
            </div>
            <p className="text-[12.5px] text-vibe-tertiary mt-0.5 truncate tabular-nums">
              {isWindDown
                ? "Wind-down hours · save shows for tomorrow"
                : curation
                  ? `Updated ${formatIstTime(curation.updatedAtMs)} IST · ${picks.length} calm ${
                      picks.length === 1 ? "pick" : "picks"
                    }`
                  : "Automatic Daily Top 5 from VibeTV Edge — zero setup"}
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="glass-pill h-9 px-4 rounded-full text-[13px] font-semibold text-vibe-primary active:scale-95 disabled:opacity-50 flex items-center gap-2 shrink-0"
          >
            <Icon name="ic_sync" size={14} className={`vibe-icon-primary ${loading ? "animate-spin" : ""}`} />
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {error && (
          <div
            className="rounded-[18px] px-4 py-3 text-[13px] flex items-center justify-between gap-3"
            style={{
              background: "var(--accent-live-bg)",
              border: "1px solid var(--accent-live-border)",
              color: "var(--accent-live)",
            }}
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={onRefresh}
              className="h-7 px-3 rounded-full text-[12px] font-semibold shrink-0 transition-opacity hover:opacity-85"
              style={{
                background: "var(--accent-live-bg)",
                border: "1px solid var(--accent-live-border)",
              }}
            >
              Retry
            </button>
          </div>
        )}

        {loading && picks.length === 0 ? (
          <div className="glass-card rounded-[20px] p-12 text-center space-y-3">
            <div className="w-10 h-10 rounded-2xl mx-auto flex items-center justify-center vibe-chip">
              <Icon name="ic_sync" size={18} className="vibe-icon-primary animate-spin" />
            </div>
            <p className="text-[15px] font-semibold text-vibe-primary">
              Checking VibeTV Edge for today's picks...
            </p>
            <p className="text-[13px] text-vibe-secondary">
              Fetching the curated Top 5 schedule.
            </p>
          </div>
        ) : picks.length === 0 ? (
          <div className="glass-card rounded-[20px] p-12 text-center space-y-3">
            <div className="w-11 h-11 rounded-2xl mx-auto flex items-center justify-center vibe-chip">
              <Icon name="ic_sparkle" size={20} className="vibe-icon-primary" />
            </div>
            <p className="text-[15px] font-semibold text-vibe-primary">
              No picks right now — Refresh to check VibeTV Edge
            </p>
            <p className="text-[13px] text-vibe-secondary">
              Today's Top 5 arrives automatically with no API key setup.
            </p>
            <button
              type="button"
              onClick={onRefresh}
              className="vibe-cta h-10 px-5 rounded-full text-[13px] font-bold active:scale-95 transition-all"
            >
              Refresh Picks
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {gridPicks.map((pick) => {
              const ch = findCh(pick.channelId);
              const isLive = pick.startEpoch <= now && now < pick.endEpoch;
              const isEnded = pick.endEpoch <= now;
              const isFollowed = matchesFollowRule(pick.title, settings.followedShows);

              return (
                <article
                  key={`${pick.channelId}_${pick.startEpoch}`}
                  className={`${isLive ? "live-highlight-card" : "glass-card"} rounded-[20px] p-5 flex flex-col gap-3`}
                >
                  <div className="relative z-10 flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      {ch && <ChannelLogo channel={ch} size={42} />}
                      <div className="min-w-0">
                        <div className="flex items-center flex-wrap gap-1.5 text-[11.5px] font-semibold tabular-nums">
                          <span
                            style={{
                              color: isLive ? "var(--accent-live)" : "var(--accent-amber)",
                            }}
                          >
                            {isLive ? "LIVE" : pick.startTimeStr}
                          </span>
                          <span className="text-vibe-tertiary">·</span>
                          <span className="text-vibe-secondary truncate">{pick.channelName}</span>
                          {isFollowed && (
                            <span
                              className="text-[10px] px-1.5 py-[1px] rounded-full"
                              style={{
                                background: "var(--accent-amber-bg)",
                                color: "var(--accent-amber)",
                                border: "1px solid var(--accent-amber-border)",
                              }}
                            >
                              Followed
                            </span>
                          )}
                        </div>
                        <h3 className="text-[15.5px] font-bold text-vibe-primary truncate leading-snug">
                          {pick.title}
                        </h3>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSkip(pick.title)}
                      title="Dismiss for 7 days"
                      aria-label={`Dismiss ${pick.title}`}
                      className="w-7 h-7 -mt-1 -mr-1 rounded-full flex items-center justify-center text-vibe-tertiary hover:text-vibe-primary hover:bg-[var(--chip-hover)] transition-colors shrink-0"
                    >
                      <Icon name="ic_close" size={13} className="[&>svg>path]:stroke-current" />
                    </button>
                  </div>

                  <p className="relative z-10 text-[13px] text-vibe-secondary leading-relaxed">
                    {pick.reason}
                  </p>

                  <div className="relative z-10 mt-auto flex flex-wrap items-center gap-2 pt-2 select-none">
                    {isLive ? (
                      ch && (
                        <>
                          <button
                            type="button"
                            onClick={() => onPlayChannel(ch)}
                            className="vibe-cta h-8 px-4 rounded-full text-[12.5px] font-bold active:scale-95 transition-all"
                          >
                            Tune
                          </button>
                          <button
                            type="button"
                            onClick={() => onSaveLater(pick)}
                            className="vibe-chip h-8 px-3.5 rounded-full text-[12.5px] font-semibold active:scale-95"
                          >
                            Save Later
                          </button>
                        </>
                      )
                    ) : isEnded ? (
                      <span
                        className="h-8 px-3 rounded-full text-[12px] font-medium text-vibe-tertiary flex items-center"
                        style={{ background: "var(--chip-bg)" }}
                      >
                        Ended
                      </span>
                    ) : (
                      ch && (
                        <>
                          <button
                            type="button"
                            onClick={() => onRemind5m(pick)}
                            className="vibe-cta h-8 px-4 rounded-full text-[12.5px] font-bold active:scale-95 transition-all"
                          >
                            Remind 5m
                          </button>
                          <button
                            type="button"
                            onClick={() => onAutoRecord(pick)}
                            className="vibe-chip h-8 px-3.5 rounded-full text-[12.5px] font-semibold active:scale-95"
                          >
                            Auto-Record
                          </button>
                        </>
                      )
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleFollow(pick.title)}
                      className="h-8 px-3.5 rounded-full text-[12.5px] font-semibold border transition-all active:scale-95"
                      style={
                        isFollowed
                          ? {
                              background: "var(--accent-amber-bg)",
                              color: "var(--accent-amber)",
                              borderColor: "var(--accent-amber-border)",
                            }
                          : {
                              background: "var(--chip-bg)",
                              color: "var(--text-primary)",
                              borderColor: "var(--chip-border)",
                            }
                      }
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
    </div>
  );
};
