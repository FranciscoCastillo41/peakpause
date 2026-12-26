import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { loadToday } from './load.ts';
import type { PriceDay } from './data.ts';
import { hour } from './rule.ts';

const lookEvery = 10_000;
const askAgainAfter = 60_000;
// ERCOT runs every five minutes, and our reader has the new price about two minutes later.
const nextPriceAfter = 430;

const inTexas = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Chicago',
  dateStyle: 'short',
  timeStyle: 'medium',
  hourCycle: 'h23',
});

export type Clock = { date: string; time: number };

export function clockAt(now: Date): Clock {
  const [date = '', time = ''] = inTexas.format(now).split(', ');
  const [hours = 0, minutes = 0, seconds = 0] = time.split(':').map(Number);
  return { date, time: hours * hour + minutes * 60 + seconds };
}

const isNextPriceDue = ({ date, runs }: PriceDay, clock: Clock) =>
  clock.date !== date || clock.time > (runs.at(-1)?.at ?? 0) + nextPriceAfter;

export function useLivePrices(first: PriceDay | null) {
  const [day, setDay] = useState(first);
  const [clock, setClock] = useState(() => clockAt(new Date()));
  const askedAt = useRef(0);
  const ask = async () => {
    askedAt.current = Date.now();
    const next = await loadToday();
    if (next) setDay(next);
  };
  const look = useEffectEvent(() => {
    if (!day || document.hidden) return;
    const now = clockAt(new Date());
    setClock(now);
    if (isNextPriceDue(day, now) && Date.now() - askedAt.current > askAgainAfter) void ask();
  });
  useEffect(() => {
    const timer = setInterval(look, lookEvery);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  return { day, clock };
}
