import React from 'react';
import { Star, Play } from 'lucide-react';
import { Channel } from '../../types/channel';
import { ChannelSchedule } from '../../types/epg';
import { Badge } from '../common/Badge';

interface ChannelCardProps {
  channel: Channel;
  schedule?: ChannelSchedule;
  progress: number;
  isFavorite: boolean;
  onToggleFavorite: (e: React.MouseEvent, id: number) => void;
  onSelectChannel: (channel: Channel) => void;
}

export const ChannelCard: React.FC<ChannelCardProps> = ({
  channel,
  schedule,
  progress,
  isFavorite,
  onToggleFavorite,
  onSelectChannel
}) => {
  const currentShow = schedule?.current;
  const nextShow = schedule?.next;

  return (
    <div
      onClick={() => onSelectChannel(channel)}
      className="group relative bg-white hover:bg-slate-50 border border-vibe-hairline hover:border-vibe-indigo/30 rounded-2xl p-4 flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:shadow-md shadow-sm cursor-pointer overflow-hidden"
    >
      {/* Top Header Row matching item_home_channel.xml: Channel ID, Badges & Favorite */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-extrabold bg-vibe-muted text-vibe-textSecondary border border-vibe-hairline">
            #{channel.id}
          </span>
          {channel.country && <Badge type="country" text={channel.country} />}
          {channel.isSubtitled && <Badge type="sub" />}
          <Badge type="live" />
        </div>

        <button
          onClick={(e) => onToggleFavorite(e, channel.id)}
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            isFavorite
              ? 'text-amber-500 bg-amber-50'
              : 'text-gray-400 hover:text-amber-500 hover:bg-vibe-muted'
          }`}
          title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
        >
          <Star className={`w-4 h-4 ${isFavorite ? 'fill-amber-500' : ''}`} />
        </button>
      </div>

      {/* Middle Row: Logo and Channel Name */}
      <div className="flex items-center gap-3 mb-3">
        <div className="w-12 h-12 rounded-xl bg-vibe-muted p-2 flex items-center justify-center border border-vibe-hairline shrink-0 group-hover:scale-105 transition-transform">
          {channel.logo ? (
            <img
              src={channel.logo}
              alt={channel.name}
              className="max-w-full max-h-full object-contain"
              loading="lazy"
              onError={(e) => {
                (e.target as HTMLElement).style.display = 'none';
              }}
            />
          ) : (
            <span className="text-base font-extrabold text-vibe-textSecondary">{channel.name.charAt(0)}</span>
          )}
        </div>

        <div className="min-w-0">
          <h4 className="text-sm font-bold text-vibe-textPrimary truncate group-hover:text-vibe-indigo transition-colors">
            {channel.name}
          </h4>
          <span className="text-xs text-vibe-textSecondary truncate block">
            {channel.category}
          </span>
        </div>
      </div>

      {/* EPG Progress Block */}
      <div className="mt-auto pt-2 border-t border-vibe-hairline">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="text-vibe-textPrimary font-semibold truncate max-w-[75%]">
            {currentShow ? currentShow.title : 'Live Broadcast Feed'}
          </span>
          <span className="text-vibe-live text-[11px] font-mono font-bold shrink-0">
            {progress}%
          </span>
        </div>

        {/* Dynamic Progress Bar (Crimson #E11D48 Fill matching Android progress_bar_live_light.xml) */}
        <div className="w-full h-1.5 bg-vibe-muted rounded-full overflow-hidden mb-2">
          <div
            className="h-full bg-vibe-live rounded-full transition-all duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* Next Show Teaser */}
        {nextShow && (
          <div className="text-[11px] text-vibe-textTertiary truncate">
            <span className="text-vibe-textSecondary font-semibold">Next:</span> {nextShow.title}
          </div>
        )}
      </div>

      {/* Hover Quick-Play Icon Overlay */}
      <div className="absolute top-3 right-10 opacity-0 group-hover:opacity-100 transition-opacity">
        <div className="w-6 h-6 rounded-full bg-vibe-indigo flex items-center justify-center shadow-md">
          <Play className="w-3 h-3 fill-white text-white ml-0.5" />
        </div>
      </div>
    </div>
  );
};
