import React, { useMemo, useRef, useState } from "react";
import type { Channel, ChannelSchedule } from "../types";
import { isGenericShowTitle, minsLeft, showProgress } from "../services/api";
import { ChannelLogo } from "./ChannelLogo";
import { Icon } from "./Icon";

interface LiveViewProps {
  channels: Channel[];
  schedules: Record<number, ChannelSchedule>;
  favoriteIds: number[];
  lastChannelId: number | null;
  searchQuery: string;
  onPlay: (channel: Channel) => void;
  onToggleFavorite: (channelId: number) => void;
  onOpenGuide: (channel: Channel) => void;
}

type ChannelFilter = "all" | "hin" | "eng" | "sub" | "fav";

function isHindiChannel(ch: Channel): boolean {
  const lang = (ch.language || "").toLowerCase();
  const target = (ch.target_lang || "").toLowerCase();
  return lang === "hin" || lang === "hi" || target.includes("hindi");
}

function isEnglishChannel(ch: Channel): boolean {
  const lang = (ch.language || "").toLowerCase();
  const target = (ch.target_lang || "").toLowerCase();
  return lang === "eng" || lang === "en" || target === "english";
}

function isSubtitledChannel(ch: Channel): boolean {
  return Boolean(ch.isSubtitled || ch.is_subtitled_or_dual);
}

function formatQualityBadge(q?: string): string {
  const raw = (q || "HD").trim();
  const low = raw.toLowerCase();
  if (low.includes("2160") || low.includes("4k")) return "4K UHD";
  if (low.includes("1080")) return "1080p HD";
  if (low.includes("720")) return "720p HD";
  return raw;
}

export const LiveView: React.FC<LiveViewProps> = ({
  channels,
  schedules,
  favoriteIds,
  lastChannelId,
  searchQuery,
  onPlay,
  onToggleFavorite,
  onOpenGuide,
}) => {
  const [filter, setFilter] = useState<ChannelFilter>("all");
  const gridRef = useRef<HTMLDivElement>(null);

  const counts = useMemo(
    () => ({
      all: channels.length,
      hin: channels.filter(isHindiChannel).length,
      eng: channels.filter(isEnglishChannel).length,
      sub: channels.filter(isSubtitledChannel).length,
      fav: channels.filter((c) => favoriteIds.includes(c.id)).length,
    }),
    [channels, favoriteIds]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return channels.filter((ch) => {
      if (filter === "fav" && !favoriteIds.includes(ch.id)) return false;
      if (filter === "hin" && !isHindiChannel(ch)) return false;
      if (filter === "eng" && !isEnglishChannel(ch)) return false;
      if (filter === "sub" && !isSubtitledChannel(ch)) return false;
      if (!q) return true;
      const liveTitle = schedules[ch.id]?.current?.title?.toLowerCase() || "";
      return (
        ch.name.toLowerCase().includes(q) ||
        ch.category.toLowerCase().includes(q) ||
        (ch.target_lang || "").toLowerCase().includes(q) ||
        liveTitle.includes(q)
      );
    });
  }, [channels, favoriteIds, filter, searchQuery, schedules]);

  const lastChannel = useMemo(
    () => (lastChannelId ? channels.find((c) => c.id === lastChannelId) || null : null),
    [channels, lastChannelId]
  );

  const spotlight = useMemo(() => {
    return (
      lastChannel ||
      channels.find((c) => favoriteIds.includes(c.id)) ||
      channels.find((c) => c.id === 506) ||
      channels[0]
    );
  }, [channels, lastChannel, favoriteIds]);

  const showHero = !searchQuery.trim() && Boolean(spotlight);
  const spotSched = spotlight ? schedules[spotlight.id] : undefined;
  const spotShow = spotSched?.current || null;
  const spotHasRealTitle =
    spotShow && spotlight && !isGenericShowTitle(spotShow.title, spotlight.name);

  // Show compact Resume pill ONLY when hero isn't already presenting that exact channel
  const showCompactResume =
    Boolean(lastChannel) && (!showHero || spotlight?.id !== lastChannel?.id);

  // Full arrow-key navigation across responsive grid columns!
  const handleCardKeyDown = (e: React.KeyboardEvent, idx: number, ch: Channel) => {
    // Ignore bubbled key events from nested buttons (e.g. Favorite star)
    if (e.target !== e.currentTarget) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onPlay(ch);
      return;
    }
    if (e.key.toLowerCase() === "f") {
      e.preventDefault();
      onToggleFavorite(ch.id);
      return;
    }
    if (!gridRef.current) return;
    const cols = Math.max(
      1,
      getComputedStyle(gridRef.current).gridTemplateColumns.split(" ").filter(Boolean).length
    );
    let target = idx;
    if (e.key === "ArrowRight") target = idx + 1;
    else if (e.key === "ArrowLeft") target = idx - 1;
    else if (e.key === "ArrowDown") target = idx + cols;
    else if (e.key === "ArrowUp") target = idx - cols;
    else return;
    e.preventDefault();
    if (target >= 0 && target < filtered.length) {
      const el = gridRef.current.querySelector<HTMLElement>(`[data-card-idx="${target}"]`);
      el?.focus();
    }
  };

  const filterChips: { id: ChannelFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.all },
    { id: "hin", label: "Hindi", count: counts.hin },
    { id: "eng", label: "English", count: counts.eng },
    { id: "sub", label: "Subtitled", count: counts.sub },
    { id: "fav", label: "Favorites", count: counts.fav },
  ];

  return (
    <div className="h-full overflow-y-auto scroll-stable">
      <div className="max-w-[1440px] mx-auto px-6 lg:px-8 py-6 space-y-6 pb-10">
        {/* Warm Golden-Amber Spotlight Hero (exact VibeTV Mobile v2.5.1 calm aesthetic) */}
        {showHero && spotlight && (
          <section className="hero-surface rounded-[24px] p-6 lg:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="relative z-10 flex items-center gap-5 min-w-0">
              <ChannelLogo channel={spotlight} size={78} className="shadow-md" />
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-center flex-wrap gap-2 text-[11px] font-semibold tracking-[0.06em] text-vibe-secondary">
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full uppercase"
                    style={{
                      background: "var(--accent-live-bg)",
                      border: "1px solid var(--accent-live-border)",
                      color: "var(--accent-live)",
                    }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full animate-pulse"
                      style={{ background: "var(--accent-live)" }}
                    />
                    Live Now
                  </span>
                  <span className="uppercase">{spotlight.category}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums normal-case tracking-normal font-medium">
                    {formatQualityBadge(spotlight.quality)}
                  </span>
                </div>
                <h1 className="text-[24px] lg:text-[28px] leading-tight font-bold tracking-tight text-vibe-primary truncate">
                  {spotHasRealTitle ? spotShow!.title : spotlight.name}
                </h1>
                <p className="text-[13.5px] text-vibe-secondary truncate tabular-nums">
                  {spotHasRealTitle
                    ? `${spotlight.name}${minsLeft(spotShow) > 0 ? ` · ${minsLeft(spotShow)}m left` : ""}${
                        spotSched?.next?.title ? ` · Next: ${spotSched.next.title}` : ""
                      }`
                    : spotlight.description || "Curated ad-free live broadcast"}
                </p>
                {spotShow && spotHasRealTitle && (
                  <div className="pt-1.5 w-64 max-w-full">
                    <div
                      className="h-[3px] rounded-full overflow-hidden"
                      style={{ background: "var(--track-bg)" }}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${showProgress(spotShow)}%`,
                          background: "var(--accent-live)",
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="relative z-10 flex items-center gap-2.5 shrink-0 select-none">
              <button
                type="button"
                onClick={() => onOpenGuide(spotlight)}
                className="glass-pill h-10 px-4 rounded-full text-[13.5px] font-semibold text-vibe-primary active:scale-95 transition-all flex items-center gap-2"
              >
                <Icon name="ic_calendar_guide" size={15} className="vibe-icon-primary" />
                24h Guide
              </button>
              <button
                type="button"
                onClick={() => onPlay(spotlight)}
                className="vibe-cta h-10 px-5 rounded-full text-[13.5px] font-bold active:scale-95 transition-all flex items-center gap-2 shadow-sm"
              >
                <Icon name="ic_play_arrow" size={15} className="vibe-icon-cta" />
                {lastChannel && lastChannel.id === spotlight.id ? "Resume Last" : "Watch Live"}
              </button>
            </div>
          </section>
        )}

        {/* Clean Single-Purpose Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 select-none">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Channel filters">
            {filterChips.map((chip) => {
              const active = filter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(chip.id)}
                  className={`vibe-chip h-9 px-4 rounded-full text-[13px] font-semibold tabular-nums ${
                    active ? "is-active" : ""
                  }`}
                >
                  {chip.label} <span className="opacity-70 font-medium">{chip.count}</span>
                </button>
              );
            })}
          </div>

          {showCompactResume && lastChannel && (
            <button
              type="button"
              onClick={() => onPlay(lastChannel)}
              className="vibe-chip h-9 px-3.5 rounded-full text-[12.5px] font-semibold text-vibe-primary flex items-center gap-1.5 active:scale-95"
              title={`Resume ${lastChannel.name}`}
            >
              <Icon name="ic_play_arrow" size={12} className="vibe-icon-primary" />
              <span className="truncate max-w-[160px]">Resume {lastChannel.name}</span>
            </button>
          )}
        </div>

        {/* Empty Favorites / Search / Filter State */}
        {filtered.length === 0 ? (
          <div className="glass-card rounded-[20px] p-12 text-center space-y-2">
            <p className="text-[16px] font-semibold text-vibe-primary">
              {filter === "fav" ? "No favorite channels yet" : "No matching channels"}
            </p>
            <p className="text-[13px] text-vibe-secondary">
              {filter === "fav"
                ? "Click the star (or press F on a focused card) to pin 4–6 quick picks."
                : "Try switching filters or clearing your search."}
            </p>
            {filter !== "all" && (
              <button
                type="button"
                onClick={() => setFilter("all")}
                className="vibe-cta mt-3 px-5 py-2 rounded-full text-[13px] font-bold active:scale-95 transition-all"
              >
                Browse All {channels.length}
              </button>
            )}
          </div>
        ) : (
          <div
            ref={gridRef}
            className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4"
          >
            {filtered.map((ch, idx) => {
              const sched = schedules[ch.id];
              const cur = sched?.current || null;
              const hasReal = cur && !isGenericShowTitle(cur.title, ch.name);
              const nextTitle = sched?.next?.title?.trim() || "";
              const hasRealNext =
                nextTitle && !isGenericShowTitle(nextTitle, ch.name) && nextTitle !== cur?.title;
              const isFav = favoriteIds.includes(ch.id);
              const left = hasReal ? minsLeft(cur) : 0;

              return (
                <div
                  key={ch.id}
                  role="button"
                  tabIndex={0}
                  data-card-idx={idx}
                  aria-label={`${ch.name}${hasReal ? `, now playing ${cur!.title}` : ""}`}
                  onClick={() => onPlay(ch)}
                  onKeyDown={(e) => handleCardKeyDown(e, idx, ch)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    onOpenGuide(ch);
                  }}
                  className="glass-card rounded-[20px] p-4 min-h-[158px] cursor-pointer flex flex-col gap-2.5 group"
                >
                  <div className="relative z-10 flex items-start justify-between gap-2">
                    <ChannelLogo channel={ch} size={46} />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavorite(ch.id);
                      }}
                      title={isFav ? "Remove favorite (F)" : "Add to favorites (F)"}
                      aria-label={
                        isFav ? `Remove ${ch.name} from favorites` : `Add ${ch.name} to favorites`
                      }
                      className="w-8 h-8 -mt-1 -mr-1 rounded-full hover:bg-[var(--chip-hover)] flex items-center justify-center transition-colors"
                    >
                      <Icon
                        name={isFav ? "ic_star_filled" : "ic_star_outline"}
                        size={17}
                        className={isFav ? "vibe-icon-amber" : "vibe-icon-muted"}
                      />
                    </button>
                  </div>

                  <div className="relative z-10 space-y-0.5 min-w-0">
                    <h3 className="text-[14.5px] font-semibold text-vibe-primary truncate leading-snug">
                      {ch.name}
                    </h3>
                    <p className="text-[12.5px] text-vibe-secondary truncate">
                      {hasReal ? cur!.title : `Live Now · ${formatQualityBadge(ch.quality)}`}
                    </p>
                  </div>

                  <div className="relative z-10 mt-auto pt-1 space-y-2">
                    <div
                      className="h-[3px] rounded-full overflow-hidden"
                      style={{ background: "var(--track-bg)" }}
                    >
                      {hasReal && (
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${showProgress(cur)}%`,
                            background: "var(--accent-live)",
                          }}
                        />
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <p className="text-[11.5px] text-vibe-tertiary truncate tabular-nums">
                        {hasReal
                          ? hasRealNext
                            ? `${left > 0 ? `${left}m left · ` : ""}Next: ${nextTitle}`
                            : `${left > 0 ? `${left}m left · ` : ""}${ch.category}`
                          : ch.category}
                      </p>
                      {isSubtitledChannel(ch) && (
                        <span
                          className="shrink-0 text-[10px] font-semibold px-1.5 py-[1px] rounded-[6px] tracking-wide"
                          style={{
                            background: "var(--chip-hover)",
                            color: "var(--text-secondary)",
                            border: "1px solid var(--border-subtle)",
                          }}
                        >
                          CC
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
