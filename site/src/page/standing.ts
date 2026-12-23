import { useEffect, useState } from 'react';
import { pauseHours } from './policy.ts';

// What the newest live call is worth by now. `infra/main.bicep` tries until 9:30 PM in summer.
export type Standing = 'tomorrow' | 'today' | 'over' | 'missing';
const lastTryOver = 22;

export type Moment = { date: string; hour: number };

export function standingOf(call: { date: string; start: number }, now: Moment): Standing {
  if (call.date > now.date) return 'tomorrow';
  if (call.date === now.date && now.hour < call.start + pauseHours) return 'today';
  return call.date === now.date && now.hour < lastTryOver ? 'over' : 'missing';
}

export const missingDay = ({ date, hour }: Moment) =>
  hour < lastTryOver ? date : new Date(Date.parse(date) + 86_400_000).toISOString().slice(0, 10);

const inTexas = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Chicago',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});

export function momentOf(time: Date): Moment {
  const parts = Object.fromEntries(
    inTexas.formatToParts(time).map(({ type, value }) => [type, value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

export function useNow(): Moment {
  const [time, setTime] = useState(() => new Date());
  useEffect(() => {
    const look = () => setTime(new Date());
    const timer = setInterval(look, 30_000);
    // A phone stops timers while the page is in the background.
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  return momentOf(time);
}
