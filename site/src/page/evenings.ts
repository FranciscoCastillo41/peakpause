import type { LiveCall } from '../data/calls.ts';
import type { MonthHours } from '../data/hours.ts';
import { loadMonth } from '../data/load.ts';
import {
  monthKey,
  type CallDay,
  type Day,
  type History,
  type Month,
  type RaceDay,
} from '../data/record.ts';

export type RaceMonth = { key: string; days: RaceDay[]; peak?: Day };
export type Opened = {
  day: CallDay;
  month: RaceMonth;
  hours: MonthHours;
  // Only a replayed month has an ending to show.
  ending: Month | null;
};

export const listEvenings = (history: History, calls: LiveCall[]) => [
  ...history.days.map(({ date }) => date),
  ...calls.map(({ date }) => date),
];

export async function openEvening(history: History, calls: LiveCall[], date: string) {
  return openLive(calls, date) ?? openReplayed(history, await loadMonth(monthKey(date)), date);
}

export function openReplayed(history: History, hours: MonthHours, date: string): Opened {
  const month = history.months.find(({ key }) => key === monthKey(date));
  const day = month?.days.find((each) => each.date === date);
  if (!month || !day) throw new Error(`no evening before ${date}`);
  return { day, month, hours, ending: month };
}

export function openLive(calls: LiveCall[], date: string): Opened | null {
  const call = calls.find((each) => each.date === date);
  if (!call) return null;
  const key = monthKey(date);
  const dayOfMonth = Number(date.slice(8));
  const inMonth = calls.filter((each) => monthKey(each.date) === key);
  const drawn = inMonth.at(-1)?.hoursSoFar?.slice(0, dayOfMonth - 1);
  const evening = dayOfMonth - 2;
  const measured = (hours?: number[] | null) => hours?.slice(0, hours.length - call.estimated);
  const known = dayOfMonth === 1 ? [] : call.peaksSoFar;
  const days: RaceDay[] = Array.from({ length: daysIn(key) }, (_, index) => ({
    date: `${key}-${String(index + 1).padStart(2, '0')}`,
    dayOfMonth: index + 1,
    peak: known[index] ?? null,
    highest: known.length ? (call.highestSoFar[index] ?? null) : null,
    hours: (index === evening ? measured(drawn?.[index]) : drawn?.[index]) ?? null,
    monthHigh: highestOf(known.slice(0, index)),
  }));
  const { chance, start } = call;
  const monthHigh = highestOf(known);
  const day = { date, dayOfMonth, peak: null, monthHigh, chance, start };
  const hours = Object.fromEntries(inMonth.map((each) => [each.date, each]));
  return { day, month: { key, days: days.with(dayOfMonth - 1, day) }, hours, ending: null };
}

function highestOf(peaks: (number | null)[]) {
  const measured = peaks.filter((peak) => peak !== null);
  return measured.length ? Math.max(...measured) : null;
}

export function daysIn(key: string) {
  const [year = 0, month = 0] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}
