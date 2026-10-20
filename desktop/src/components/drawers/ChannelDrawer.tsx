import React, { useState, useMemo } from 'react';
import { X, Search, Radio, Volume2 } from 'lucide-react';
import { Channel } from '../../types/channel';
import { ChannelSchedule } from '../../types/epg';
import { Badge } from '../common/Badge';

interface ChannelDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  channels: Channel[];
  schedules: Record<number, ChannelSchedule>;
  activeChannelId: number;
  onSelectChannel: (channel: Channel) => void;
}

export const ChannelDrawer: React.FC<ChannelDrawerProps> = ({
  isOpen,
  onClose,
  channels,
  schedules,
  activeChannelId,
  onSelectChannel
}) => {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  const categories = useMemo(() => {
    const set = new Set<string>();
    channels.forEach(c => {
      if (c.category) set.add(c.category);
    });
    return ['All', ...Array.from(set)];
  }, [channels]);

  if (!isOpen) return null;

  const filtered = channels.filter(c => {
    if (selectedCategory !== 'All' && c.category !== selectedCategory) {
      return false;
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      const matchName = c.name.toLowerCase().includes(q);
      const matchCat = c.category.toLowerCase().includes(q);
      const matchShow = schedules[c.id]?.current?.title.toLowerCase().includes(q);
      return matchName || matchCat || matchShow;
    }
    return true;
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex justify-end animate-in fade-in duration-200">
      <div className="w-full max-w-md h-full bg-white border-l border-vibe-hairline flex flex-col p-5 shadow-2xl">
        {/* Drag handle / top visual */}
        <div className="w-9 h-1 bg-vibe-hairline rounded-full mx-auto mb-3" />

        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-vibe-hairline mb-3">
          <div className="flex items-center gap-2">
            <Radio className="w-5 h-5 text-vibe-indigo" />
            <h2 className="text-lg font-bold text-vibe-textPrimary">Live Channels</h2>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-vibe-muted text-vibe-textSecondary">
              {filtered.length} Channels
            </span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-vibe-textSecondary hover:text-vibe-textPrimary hover:bg-vibe-muted transition-colors cursor-pointer"
            title="Close Drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search Bar matching bg_search_light */}
        <div className="relative mb-3">
          <Search className="w-4 h-4 absolute left-3 top-3 text-vibe-textTertiary" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search channels or categories..."
            className="w-full pl-9 pr-3 py-2 bg-vibe-muted text-xs text-vibe-textPrimary placeholder-vibe-textTertiary border border-vibe-hairline rounded-xl outline-none focus:border-vibe-indigo focus:bg-white transition-all"
          />
        </div>

        {/* Horizontal Category Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-3 mb-2 scrollbar-none">
          {categories.map((cat) => {
            const isSelected = selectedCategory === cat;
            return (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-vibe-indigo text-white shadow-xs'
                    : 'bg-vibe-muted text-vibe-textSecondary hover:bg-vibe-hairline hover:text-vibe-textPrimary'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Channel List */}
        <div className="flex-1 overflow-y-auto space-y-2 pr-1 scrollbar-thin">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-vibe-textSecondary">
              No channels found matching "{search}"
            </div>
          ) : (
            filtered.map((c) => {
              const isActive = c.id === activeChannelId;
              const currentShow = schedules[c.id]?.current;

              return (
                <div
                  key={c.id}
                  onClick={() => {
                    onSelectChannel(c);
                    onClose();
                  }}
                  className={`h-14 px-3 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition-all ${
                    isActive
                      ? 'bg-indigo-50/70 border-vibe-indigo shadow-xs'
                      : 'bg-white hover:bg-vibe-muted/50 border-vibe-hairline hover:border-vibe-hairline/80'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Channel Number Badge */}
                    <div className="w-8 h-7 rounded-lg bg-vibe-muted flex items-center justify-center text-xs font-bold text-vibe-textSecondary shrink-0 border border-vibe-hairline">
                      {c.id}
                    </div>

                    {/* Logo */}
                    <div className="w-8 h-8 rounded-lg bg-vibe-muted p-1 flex items-center justify-center shrink-0 border border-vibe-hairline">
                      {c.logo ? (
                        <img src={c.logo} alt={c.name} className="max-w-full max-h-full object-contain" />
                      ) : (
                        <span className="text-xs font-bold text-vibe-textSecondary">{c.name.charAt(0)}</span>
                      )}
                    </div>

                    {/* Name & Subtitle */}
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-vibe-textPrimary truncate">{c.name}</h4>
                      <span className="text-[11px] text-vibe-textSecondary truncate block">
                        {currentShow ? currentShow.title : c.category}
                      </span>
                    </div>
                  </div>

                  {/* Active / Badges */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isActive ? (
                      <span className="bg-vibe-live text-white text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1 animate-pulse">
                        <Volume2 className="w-3 h-3" />
                        PLAYING
                      </span>
                    ) : (
                      <>
                        {c.isSubtitled && <Badge type="sub" />}
                        <Badge type="quality" text={c.quality || '1080p'} />
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
