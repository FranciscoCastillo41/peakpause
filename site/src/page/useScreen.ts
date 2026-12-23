import { useDeferredValue, useState } from 'react';
import type { MonthHours } from '../data/hours.ts';
import type { Day, History } from '../data/record.ts';
import type { Place, View } from './link.ts';
import type { Site } from './policy.ts';
import { useEvening } from './useEvening.ts';
import { useLink } from './useLink.ts';
import { useReplay } from './useReplay.ts';

export type Screen = ReturnType<typeof useScreen>;

export function useScreen(history: History, start: Place, startHours: MonthHours) {
  const evening = useEvening(history, start.date, startHours);
  const { playing, play, stop } = useReplay(evening);
  const [view, setView] = useState(start.view);
  const [site, setSite] = useState(start.site);
  // The tab answers first and the screen follows, so a slow phone never feels stuck.
  const shown = useDeferredValue(view);
  useLink({ view, date: evening.day.date, site });

  const see = (to: View) => {
    stop();
    setView(to);
  };
  const show = (day: Day) => {
    stop();
    void evening.show(day);
  };
  const step = (by: 1 | -1) => {
    stop();
    evening.step(by);
  };
  const open = async (day: Day) => {
    stop();
    if (await evening.show(day)) setView('tomorrow');
  };
  const replay = () => {
    if (playing) return stop();
    setView('tomorrow');
    play();
  };
  const reveal = () => {
    see('tomorrow');
    evening.reveal(!evening.revealed);
  };
  const changeSite = (part: Partial<Site>) => setSite((now) => ({ ...now, ...part }));

  return { evening, playing, view, shown, site, see, show, step, open, replay, reveal, changeSite };
}
