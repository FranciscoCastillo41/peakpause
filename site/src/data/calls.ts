import type { DayHours, Range } from './hours.ts';
import { judgeMonths, type LiveMonth } from './liveMonths.ts';
import { monthKey } from './record.ts';

export type LiveCall = Omit<DayHours, 'actual'> & {
  date: string;
  chance: number;
  madeAt: string;
  start: number;
  // Every day of the month the call was made in, up to that evening. Null where demand is missing.
  peaksSoFar: (number | null)[];
  highestSoFar: (number | null)[];
  // Midnight to midnight for each of those days. Only on a month's newest call, which has them all.
  hoursSoFar?: (number[] | null)[];
  // The last hours of the evening it was made, which weren't measured yet.
  estimated: number;
};
export type LiveFile = {
  first: string | null;
  made: number;
  missed: number;
  calls: LiveCall[];
  months: LiveMonth[];
};

export type LoggedCall = {
  day: string;
  chance: number;
  made_at: string;
  window_start: number;
  hourly_forecast_mw: number[];
  ahead_mw: Range[];
  later_mw: Range | null;
  peaks_so_far_mw: (number | null)[];
  highest_hours_so_far: (number | null)[];
  // Missing from the first calls.
  hourly_so_far_mw?: (number[] | null)[];
  last_month_end_hourly_mw?: number[] | null;
  hours_of_today_estimated: number;
};

// Two months of evenings to step through. The whole log would outgrow the rest of the page.
const kept = 62;

export function readLog(log: string): LiveFile {
  const calls = log
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const entry: { call: LoggedCall } = JSON.parse(line);
      return entry.call;
    });
  const [first, last] = [calls[0]?.day ?? null, calls.at(-1)?.day ?? null];
  return {
    first,
    made: calls.length,
    missed: first && last ? daysBetween(first, last) + 1 - calls.length : 0,
    calls: calls.slice(-kept).map((call, index, all) => {
      const next = all[index + 1];
      return next && monthKey(next.day) === monthKey(call.day)
        ? trim(call)
        : { ...trim(call), ...hoursOf(call) };
    }),
    months: judgeMonths(calls),
  };
}

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

const gigawatts = (megawatts: number) => Math.round(megawatts / 100) / 10;
const rangeOf = ([low, middle, high]: Range): Range => [
  gigawatts(low),
  gigawatts(middle),
  gigawatts(high),
];

const hoursOf = ({ hourly_so_far_mw: days }: LoggedCall) =>
  days ? { hoursSoFar: days.map((hours) => hours && hours.map(gigawatts)) } : {};

const trim = (call: LoggedCall): LiveCall => ({
  date: call.day,
  chance: call.chance,
  madeAt: call.made_at,
  start: call.window_start,
  forecast: call.hourly_forecast_mw.map(gigawatts),
  ahead: call.ahead_mw.map(rangeOf),
  later: call.later_mw && rangeOf(call.later_mw),
  peaksSoFar: call.peaks_so_far_mw.map((peak) => peak && gigawatts(peak)),
  highestSoFar: call.highest_hours_so_far,
  estimated: call.hours_of_today_estimated,
});
