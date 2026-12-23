import { useDeferredValue, useState } from 'react';
import type { LiveFile } from '../data/calls.ts';
import type { History, RaceDay } from '../data/record.ts';
import type { Opened } from './evenings.ts';
import type { Place, View } from './link.ts';
import type { Site } from './policy.ts';
import { homeOf } from './start.ts';
import { useEvening } from './useEvening.ts';
import { useLink } from './useLink.ts';
import { useReplay } from './useReplay.ts';

export type Screen = ReturnType<typeof useScreen>;

export function useScreen(history: History, live: LiveFile, start: Place, opened: Opened) {
  const evening = useEvening(history, live.calls, opened);
  const { playing, play, stop } = useReplay(evening);
  const [view, setView] = useState(start.view);
  const [site, setSite] = useState(start.site);
  // The tab answers first and the screen follows, so a slow phone never feels stuck.
  const shown = useDeferredValue(view);
  useLink({ view, date: evening.day.date, site }, homeOf(live));

  const see = (to: View) => {
    stop();
    setView(to);
  };
  const show = (day: Pick<RaceDay, 'date'>) => {
    stop();
    void evening.show(day);
  };
  const step = (by: 1 | -1) => {
    stop();
    evening.step(by);
  };
  const open = async (day: Pick<RaceDay, 'date'>) => {
    stop();
    if (await evening.show(day)) setView('tomorrow');
  };
  const replay = () => {
    if (playing || evening.inMonth.length < 2) return stop();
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
