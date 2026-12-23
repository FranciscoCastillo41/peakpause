import { useEffect, useEffectEvent, useState } from 'react';
import type { Evening } from './useEvening.ts';

export const pace = 320;

export function useReplay({ day, month, show, reveal }: Evening) {
  const [playing, setPlaying] = useState(false);

  const step = useEffectEvent(() => {
    const next = month.days[month.days.indexOf(day) + 1];
    if (next) {
      void show(next);
    } else {
      setPlaying(false);
      reveal(true);
      void show(month.peak);
    }
  });
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(step, pace);
    return () => clearInterval(timer);
  }, [playing]);

  const play = () => {
    const [first] = month.days;
    if (!first) return;
    reveal(false);
    setPlaying(true);
    void show(first);
  };
  return { playing, play, stop: () => setPlaying(false) };
}
