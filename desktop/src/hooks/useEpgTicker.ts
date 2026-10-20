import { useState, useEffect } from 'react';
import { ChannelSchedule } from '../types/epg';
import { EpgService } from '../services/epgService';

export function useEpgTicker(schedules: Record<number, ChannelSchedule>) {
  const [ticker, setTicker] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setTicker(t => t + 1);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const getProgress = (channelId: number): number => {
    const sched = schedules[channelId];
    if (!sched || !sched.current) return 0;
    return EpgService.calculateProgress(sched.current);
  };

  return { ticker, getProgress };
}
