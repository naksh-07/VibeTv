import React, { useState, useEffect } from 'react';
import { X, Calendar, Clock, Tv } from 'lucide-react';
import { Channel } from '../../types/channel';
import { EpgChannelCatalogue } from '../../types/epg';
import { EpgService } from '../../services/epgService';
import { Badge } from '../common/Badge';

interface EpgGuideDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  channels: Channel[];
  selectedChannelId: number;
  onSelectChannel: (channel: Channel) => void;
}

export const EpgGuideDrawer: React.FC<EpgGuideDrawerProps> = ({
  isOpen,
  onClose,
  channels,
  selectedChannelId,
  onSelectChannel
}) => {
  const [activeChannelId, setActiveChannelId] = useState(selectedChannelId);
  const [catalogue, setCatalogue] = useState<EpgChannelCatalogue | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setActiveChannelId(selectedChannelId);
  }, [selectedChannelId]);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    const channel = channels.find(c => c.id === activeChannelId);
    EpgService.fetchCatalogue(activeChannelId, channel?.name, channel?.category).then(data => {
      setCatalogue(data);
      setLoading(false);
    });
  }, [isOpen, activeChannelId, channels]);

  if (!isOpen) return null;

  const activeChannel = channels.find(c => c.id === activeChannelId);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex justify-end animate-in fade-in duration-200">
      <div className="w-full max-w-xl h-full bg-white border-l border-vibe-hairline flex flex-col p-6 shadow-2xl text-vibe-textPrimary">
        {/* Header matching dialog_epg_catalogue.xml */}
        <div className="flex items-center justify-between pb-4 border-b border-vibe-hairline mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-vibe-indigoLight flex items-center justify-center text-vibe-indigo">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-vibe-textPrimary">24h TV Guide</h2>
              <span className="text-xs text-vibe-textSecondary">Today's Timetable • IST (UTC+5:30)</span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-vibe-muted hover:bg-slate-200 text-vibe-textSecondary transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Channel Selector Horizontal Pills matching Android */}
        <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-4 scrollbar-none">
          {channels.map((c) => {
            const isTabActive = c.id === activeChannelId;
            return (
              <button
                key={c.id}
                onClick={() => setActiveChannelId(c.id)}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${
                  isTabActive
                    ? 'bg-vibe-indigo text-white shadow-sm'
                    : 'bg-vibe-muted text-vibe-textSecondary hover:text-vibe-textPrimary border border-vibe-hairline hover:bg-slate-200'
                }`}
              >
                {c.logo ? (
                  <img src={c.logo} alt={c.name} className="w-4 h-4 object-contain" />
                ) : (
                  <Tv className="w-4 h-4" />
                )}
                <span>{c.name}</span>
              </button>
            );
          })}
        </div>

        {/* Active Channel Banner */}
        {activeChannel && (
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-vibe-muted border border-vibe-hairline mb-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-white p-1 flex items-center justify-center border border-vibe-hairline shadow-2xs">
                {activeChannel.logo && (
                  <img src={activeChannel.logo} alt="" className="max-w-full max-h-full object-contain" />
                )}
              </div>
              <div>
                <h4 className="text-xs font-extrabold text-vibe-textPrimary">{activeChannel.name}</h4>
                <span className="text-[11px] text-vibe-textSecondary">{activeChannel.category}</span>
              </div>
            </div>

            {activeChannel.id !== selectedChannelId && (
              <button
                onClick={() => {
                  onSelectChannel(activeChannel);
                  onClose();
                }}
                className="px-3.5 py-1.5 rounded-lg bg-vibe-indigo text-white text-xs font-bold hover:bg-indigo-700 transition-colors cursor-pointer shadow-2xs"
              >
                Tune Channel
              </button>
            )}
          </div>
        )}

        {/* Shows Timeline List matching item_catalogue_show.xml */}
        <div className="flex-1 overflow-y-auto space-y-3 pr-1 scrollbar-thin">
          {loading ? (
            <div className="flex items-center justify-center py-20 text-vibe-textSecondary text-sm font-medium">
              Loading 24-hour programme guide...
            </div>
          ) : !catalogue || !catalogue.shows || catalogue.shows.length === 0 ? (
            <div className="text-center py-20 text-vibe-textSecondary text-sm font-medium">
              No detailed schedule available for this channel right now.
            </div>
          ) : (
            catalogue.shows.map((show, idx) => (
              <div
                key={idx}
                className={`p-4 rounded-2xl border transition-all ${
                  show.isLive
                    ? 'bg-vibe-indigoLight border-vibe-indigo shadow-sm'
                    : 'bg-white border-vibe-hairline hover:border-gray-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2">
                    <Clock className={`w-3.5 h-3.5 ${show.isLive ? 'text-vibe-indigo' : 'text-vibe-textTertiary'}`} />
                    <span className={`text-xs font-mono font-bold ${show.isLive ? 'text-vibe-indigo' : 'text-vibe-textSecondary'}`}>
                      {show.startTimeStr} - {show.endTimeStr}
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-vibe-muted text-vibe-textSecondary border border-vibe-hairline">
                      {show.durationMinutes}m
                    </span>
                  </div>
                  {show.isLive ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-vibe-live text-white">
                      ● LIVE NOW
                    </span>
                  ) : show.progress === 100 ? (
                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-vibe-muted text-vibe-textTertiary">
                      ENDED
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-vibe-indigoLight text-vibe-indigo">
                      UPCOMING
                    </span>
                  )}
                </div>

                <h4 className="text-sm font-extrabold text-vibe-textPrimary mb-1">
                  {show.title}
                </h4>

                {show.description && (
                  <p className="text-xs text-vibe-textSecondary line-clamp-2 mt-0.5">
                    {show.description}
                  </p>
                )}

                {show.isLive && (
                  <div className="w-full h-1.5 bg-vibe-muted rounded-full mt-2.5 overflow-hidden">
                    <div
                      className="h-full bg-vibe-live rounded-full transition-all"
                      style={{ width: `${show.progress}%` }}
                    />
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
