import { useEffect, useEffectEvent, useState } from 'react';
import type { NowData, PriceDay } from './data.ts';
import { lookAt, press, switchAutomatic, type Hands } from './moment.ts';
import { hour, type Limits, type Site } from './rule.ts';
import { useLivePrices, type Clock } from './useLivePrices.ts';

const firstReplay = { date: '2026-12-22', time: 14 * hour + 11 * 60 };
const startLimits: Limits = {
  zone: 'south',
  restart: 10,
  longestHours: 4,
  stopsADay: 3,
};
const untouched: Pick<Hands, 'stopped' | 'kept'> = { stopped: [], kept: [] };

// Five minutes of the day pass in a second.
const tick = 200;
const minute = 60;

export type ShownDay = ReturnType<typeof useShownDay>;

export function useShownDay(
  data: NowData,
  first: PriceDay | null,
  size: Pick<Site, 'megawatts' | 'earns'>,
) {
  const { day: today, clock } = useLivePrices(first);
  const days = withToday(data.days, today);
  // Null follows the clock.
  const [place, setPlace] = useState(today ? null : firstReplay);
  const [limits, setLimits] = useState(startLimits);
  const site = { ...limits, ...size };

  const index = days.findIndex(({ date }) => date === (place ?? today)?.date);
  const day = days[index];
  if (!day) throw new Error('no prices for this day');
  const end = endOf(day, clock);
  const lastMinute = Math.floor(end / minute) * minute;
  const time = place ? Math.min(place.time, end) : end;
  const { hands, hold, letGo } = useHands(day.date);
  const moment = lookAt(data, day, time, site, hands);

  const go = (to: number) => {
    const next = { date: day.date, time: Math.max(minute, Math.min(lastMinute, to)) };
    setPlace(day.live && to >= lastMinute ? null : next);
  };
  const { playing, setPlaying, play } = usePlayer(time, lastMinute, go);
  const step = (by: 1 | -1) => {
    const next = days[index + by];
    if (!next) return;
    setPlaying(false);
    setPlace(next.live ? null : { date: next.date, time });
  };
  return {
    moment,
    end: lastMinute,
    playing,
    automatic: hands.automatic,
    isFollowing: !place,
    hasLive: today !== null,
    isFirst: index === 0,
    isLast: index === days.length - 1,
    step,
    play,
    go: (to: number) => {
      setPlaying(false);
      go(to);
    },
    follow: () => {
      if (!today) return;
      setPlaying(false);
      setPlace(null);
    },
    press: () => hold(press(moment, hands)),
    switchAutomatic: () => hold(switchAutomatic(moment, hands)),
    // A stop made for another site says nothing about this one.
    letGo,
    change: (part: Partial<Limits>) => {
      setLimits({ ...limits, ...part });
      letGo();
    },
  };
}

// What was switched by hand counts for that day only.
function useHands(date: string) {
  const [held, setHeld] = useState({ date: '', automatic: false, ...untouched });
  const hands: Hands = held.date === date ? held : { ...held, ...untouched };
  const hold = (next: Hands) => setHeld({ ...next, date });
  return { hands, hold, letGo: () => hold({ ...hands, ...untouched }) };
}

const withToday = (days: PriceDay[], today: PriceDay | null) =>
  today ? [...days.filter(({ date }) => date !== today.date), today] : days;

const endOf = ({ date, runs, live }: PriceDay, clock: Clock) =>
  live && clock.date === date ? clock.time : (runs.at(-1)?.at ?? 0);

function usePlayer(time: number, end: number, go: (to: number) => void) {
  const [playing, setPlaying] = useState(false);
  const pass = useEffectEvent(() => {
    if (time + minute > end) setPlaying(false);
    go(time + minute);
  });
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setInterval(pass, tick);
    return () => clearInterval(timer);
  }, [playing]);
  const play = () => {
    if (!playing && time + minute > end) go(0);
    setPlaying(!playing);
  };
  return { playing, setPlaying, play };
}
