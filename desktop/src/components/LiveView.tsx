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
  const [filter, setFilter] = useState<"all" | "fav">("all");
  const gridRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return channels.filter((ch) => {
      if (filter === "fav" && !favoriteIds.includes(ch.id)) return false;
      if (!q) return true;
      const liveTitle = schedules[ch.id]?.current?.title?.toLowerCase() || "";
      return (
        ch.name.toLowerCase().includes(q) ||
        ch.category.toLowerCase().includes(q) ||
        liveTitle.includes(q)
      );
    });
  }, [channels, favoriteIds, filter, searchQuery, schedules]);

  const spotlight = useMemo(() => {
    return (
      channels.find((c) => c.id === lastChannelId) ||
      channels.find((c) => favoriteIds.includes(c.id)) ||
      channels.find((c) => c.id === 506) ||
      channels[0]
    );
  }, [channels, lastChannelId, favoriteIds]);

  const spotSched = spotlight ? schedules[spotlight.id] : undefined;
  const spotShow = spotSched?.current || null;
  const spotHasRealTitle =
    spotShow && spotlight && !isGenericShowTitle(spotShow.title, spotlight.name);

  // Full arrow-key navigation across responsive grid columns!
  const handleCardKeyDown = (e: React.KeyboardEvent, idx: number, ch: Channel) => {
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

  return (
    <div className="h-full overflow-y-auto scroll-stable px-7 py-6 space-y-6">
      {/* Apple TV+ Widescreen Spotlight Hero */}
      {!searchQuery.trim() && spotlight && (
        <section className="relative overflow-hidden rounded-[26px] border border-white/[0.11] bg-gradient-to-br from-surface-elevated/75 via-surface-raised/85 to-black/85 p-7 lg:p-8 flex items-center justify-between gap-6 shadow-2xl">
          <div
            className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full opacity-20 blur-3xl"
            style={{ background: "radial-gradient(circle, #FF375F 0%, transparent 70%)" }}
          />
          <div className="relative flex items-center gap-6 min-w-0">
            <ChannelLogo channel={spotlight} size={84} className="rounded-[22px] shadow-xl" />
            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.08em] uppercase text-white/65">
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-accent-live/20 text-accent-live border border-accent-live/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-accent-live animate-pulse" />
                  Live Now
                </span>
                <span>{spotlight.category}</span>
                <span>·</span>
                <span>{spotlight.quality || "HD"}</span>
              </div>
              <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-white truncate">
                {spotHasRealTitle ? spotShow!.title : spotlight.name}
              </h1>
              <p className="text-[14px] text-text-secondary truncate">
                {spotHasRealTitle
                  ? `${spotlight.name}${minsLeft(spotShow) > 0 ? ` · ${minsLeft(spotShow)}m left` : ""}${
                      spotSched?.next?.title ? ` · Next: ${spotSched.next.title}` : ""
                    }`
                  : spotlight.description || "Curated ad-free live broadcast"}
              </p>
              {spotShow && spotHasRealTitle && (
                <div className="pt-1.5 w-72 max-w-full">
                  <div className="h-[3px] rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full bg-accent-live rounded-full transition-all duration-500"
                      style={{ width: `${showProgress(spotShow)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="relative flex items-center gap-3 shrink-0 select-none">
            <button
              type="button"
              onClick={() => onOpenGuide(spotlight)}
              className="h-11 px-5 rounded-full glass-pill text-[14px] font-semibold text-white hover:bg-white/[0.15] active:scale-95 transition-all flex items-center gap-2"
            >
              <Icon name="ic_calendar_guide" size={16} />
              24h Guide
            </button>
            <button
              type="button"
              onClick={() => onPlay(spotlight)}
              className="h-11 px-6 rounded-full bg-white text-black text-[14px] font-bold hover:bg-white/90 active:scale-95 transition-all flex items-center gap-2 shadow-lg"
            >
              <Icon name="ic_play_arrow" size={17} className="[&>svg>path]:fill-black" />
              Watch Live
            </button>
          </div>
        </section>
      )}

      {/* Filter Bar */}
      <div className="flex items-center justify-between gap-4 select-none">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilter("fav")}
            className={`px-4 py-1.5 rounded-full text-[13px] font-semibold transition-all border ${
              filter === "fav"
                ? "bg-white text-black border-white"
                : "bg-white/[0.06] text-white/80 border-white/[0.09] hover:bg-white/[0.12]"
            }`}
          >
            Favorites ({favoriteIds.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`px-4 py-1.5 rounded-full text-[13px] font-semibold transition-all border ${
              filter === "all"
                ? "bg-white text-black border-white"
                : "bg-white/[0.06] text-white/80 border-white/[0.09] hover:bg-white/[0.12]"
            }`}
          >
            All ({channels.length})
          </button>
        </div>
        <span className="text-[12px] text-white/60">
          Arrow keys + Enter to watch · Right-click for 24h Guide
        </span>
      </div>

      {/* Empty Favorites / Search State */}
      {filtered.length === 0 ? (
        <div className="rounded-card border border-white/[0.08] bg-surface-raised/60 p-12 text-center space-y-2">
          <p className="text-[16px] font-semibold text-white">
            {filter === "fav" ? "No favorite channels yet" : "No matching channels"}
          </p>
          <p className="text-[13px] text-white/60">
            {filter === "fav"
              ? "Click the star (or press F on a focused card) to curate 4–6 quick picks."
              : "Try clearing your search filter."}
          </p>
          {filter === "fav" && (
            <button
              type="button"
              onClick={() => setFilter("all")}
              className="mt-3 px-5 py-2 rounded-full bg-white text-black text-[13px] font-bold hover:bg-white/90 active:scale-95 transition-all"
            >
              Browse All {channels.length}
            </button>
          )}
        </div>
      ) : (
        <div
          ref={gridRef}
          className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 pb-8"
        >
          {filtered.map((ch, idx) => {
            const sched = schedules[ch.id];
            const cur = sched?.current || null;
            const hasReal = cur && !isGenericShowTitle(cur.title, ch.name);
            const nextTitle = sched?.next?.title?.trim() || "";
            const hasRealNext = nextTitle && !isGenericShowTitle(nextTitle, ch.name) && nextTitle !== cur?.title;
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
                className="glass-card rounded-card p-4 cursor-pointer flex flex-col gap-3 group"
              >
                <div className="flex items-start justify-between gap-2">
                  <ChannelLogo channel={ch} size={50} />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(ch.id);
                    }}
                    title={isFav ? "Remove favorite (F)" : "Add to favorites (F)"}
                    aria-label={isFav ? `Remove ${ch.name} from favorites` : `Add ${ch.name} to favorites`}
                    className="w-8 h-8 rounded-full hover:bg-white/[0.12] flex items-center justify-center transition-colors"
                  >
                    <Icon name={isFav ? "ic_star_filled" : "ic_star_outline"} size={18} />
                  </button>
                </div>

                <div className="space-y-0.5 min-w-0">
                  <h3 className="text-[15px] font-semibold text-white truncate">{ch.name}</h3>
                  <p className="text-[12.5px] text-text-secondary truncate">
                    {hasReal ? cur!.title : `Live Now · ${ch.quality || "HD"}`}
                  </p>
                </div>

                <div className="mt-auto space-y-2">
                  <div className="h-[3px] rounded-full bg-white/[0.1] overflow-hidden">
                    {hasReal && (
                      <div
                        className="h-full bg-accent-live rounded-full"
                        style={{ width: `${showProgress(cur)}%` }}
                      />
                    )}
                  </div>
                  <p className="text-[11.5px] text-white/60 truncate">
                    {hasReal
                      ? hasRealNext
                        ? `${left > 0 ? `${left}m left · ` : ""}Next: ${nextTitle}`
                        : `${left > 0 ? `${left}m left · ` : ""}${ch.category}`
                      : ch.category}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
