import React from 'react';
import { Play } from 'lucide-react';
import { Channel } from '../../types/channel';
import { ChannelSchedule } from '../../types/epg';
import { Badge } from '../common/Badge';

interface ResumeCardProps {
  channel: Channel;
  schedule?: ChannelSchedule;
  onPlay: (channel: Channel) => void;
}

export const ResumeCard: React.FC<ResumeCardProps> = ({ channel, schedule, onPlay }) => {
  const currentShow = schedule?.current;

  return (
    <div
      onClick={() => onPlay(channel)}
      className="w-full bg-white border border-vibe-indigoLight hover:border-vibe-indigo/40 rounded-2xl p-4 flex items-center justify-between gap-4 cursor-pointer transition-all duration-200 hover:shadow-md shadow-sm group"
    >
      <div className="flex items-center gap-4 min-w-0">
        <div className="relative w-14 h-14 rounded-xl bg-vibe-muted p-2 flex items-center justify-center border border-vibe-hairline shrink-0">
          {channel.logo ? (
            <img src={channel.logo} alt={channel.name} className="max-w-full max-h-full object-contain" />
          ) : (
            <span className="text-xl font-extrabold text-vibe-textSecondary">{channel.name.charAt(0)}</span>
          )}
          <span className="absolute -top-1.5 -right-1.5">
            <Badge type="live" />
          </span>
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <span className="text-[11px] uppercase tracking-wider font-extrabold text-vibe-indigo">
              LAST WATCHED
            </span>
            <span className="text-xs text-vibe-textTertiary">• {channel.category}</span>
          </div>

          <h3 className="text-base font-bold text-vibe-textPrimary truncate group-hover:text-vibe-indigo transition-colors">
            {channel.name}
          </h3>

          {currentShow && (
            <p className="text-xs text-vibe-textSecondary truncate mt-0.5">
              Now: <span className="font-semibold text-vibe-textPrimary">{currentShow.title}</span>
            </p>
          )}
        </div>
      </div>

      <button
        onClick={(e) => {
          e.stopPropagation();
          onPlay(channel);
        }}
        className="px-4 py-2 rounded-xl bg-vibe-indigo hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-2 shadow-sm transition-all shrink-0 cursor-pointer"
      >
        <Play className="w-3.5 h-3.5 fill-white" />
        <span>RESUME</span>
      </button>
    </div>
  );
};
