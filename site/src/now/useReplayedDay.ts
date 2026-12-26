import { useEffect, useEffectEvent, useState } from 'react';
import type { NowData } from '../data/now.ts';
import { lookAt, press, switchAutomatic, type Hands } from './moment.ts';
import { hour, type Site } from './rule.ts';

const start = { date: '2026-12-22', time: 14 * hour + 11 * 60 };
const startSite: Site = {
  megawatts: 10,
  zone: 'south',
  earns: 40,
  restart: 10,
  longestHours: 4,
  stopsADay: 3,
};
const untouched = { stopped: [], kept: [] };

// Five minutes of the day pass in a second.
const tick = 200;
const minute = 60;

const dayAfter = (date: string) =>
  new Date(Date.parse(`${date}T00:00Z`) + 86_400_000).toISOString().slice(0, 10);

export type ReplayedDay = ReturnType<typeof useReplayedDay>;

export function useReplayedDay(data: NowData) {
  const [{ date, time }, setPlace] = useState(start);
  const [site, setSite] = useState(startSite);
  const [hands, setHands] = useState<Hands>({ automatic: false, ...untouched });
  const [playing, setPlaying] = useState(false);
  const index = data.days.findIndex((each) => each.date === date);
  const day = data.days[index];
  if (!day) throw new Error(`no recorded prices for ${date}`);
  const moment = lookAt(data, day, time, site, hands);
  const end = day.runs.at(-1)?.at ?? 0;
  const go = (to: number) =>
    setPlace({ date, time: Math.min(Math.floor(end / minute) * minute, Math.max(minute, to)) });
  const pass = useEffectEvent(() => {
    if (time + minute > end) setPlaying(false);
    else go(time + minute);
  });
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(pass, tick);
    return () => clearInterval(timer);
  }, [playing]);

  const step = (by: 1 | -1) => {
    const next = data.days[index + by];
    if (!next) return;
    setPlace({ date: next.date, time });
    setHands({ ...hands, ...untouched });
  };
  const play = () => {
    if (!playing && time + minute > end) go(0);
    setPlaying(!playing);
  };
  return {
    moment,
    end,
    playing,
    automatic: hands.automatic,
    isFirst: index === 0,
    isLast: index === data.days.length - 1,
    nextCall: data.calls[dayAfter(date)],
    step,
    play,
    go: (to: number) => {
      setPlaying(false);
      go(to);
    },
    press: () => setHands(press(moment, hands)),
    switchAutomatic: () => setHands(switchAutomatic(moment, hands)),
    change: (part: Partial<Site>) => {
      setSite({ ...site, ...part });
      setHands({ ...hands, ...untouched });
    },
  };
}
