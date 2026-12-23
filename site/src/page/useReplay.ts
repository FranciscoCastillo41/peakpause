import { useEffect, useEffectEvent, useState } from 'react';
import type { Evening } from './useEvening.ts';

export const pace = 320;

export function useReplay({ day, inMonth, ending, show, reveal }: Evening) {
  const [playing, setPlaying] = useState(false);

  const step = useEffectEvent(() => {
    const next = inMonth[inMonth.indexOf(day.date) + 1];
    if (next) {
      void show({ date: next });
    } else {
      setPlaying(false);
      reveal(true);
      if (ending) void show(ending.peak);
    }
  });
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(step, pace);
    return () => clearInterval(timer);
  }, [playing]);

  const play = () => {
    const [first] = inMonth;
    if (!first || inMonth.length < 2) return;
    reveal(false);
    setPlaying(true);
    void show({ date: first });
  };
  return { playing, play, stop: () => setPlaying(false) };
}
