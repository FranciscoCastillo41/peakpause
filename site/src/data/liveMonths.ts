import type { LoggedCall } from './calls.ts';
import { daysIn, monthKey } from './record.ts';

// A beaten day can't become the month's peak any more. The top day can still lose that place.
export type LiveDay = {
  date: string;
  // `expected` is the forecast's highest hour, in gigawatts like every other demand here.
  call: { chance: number; start: number; expected: number } | null;
  highest: number | null;
  place: 'waiting' | 'beaten' | 'top';
};

export type LiveMonth = {
  key: string;
  state: 'open' | 'settled' | 'unclear';
  top: { date: string; highest: number } | null;
  // Every day of the month, null until it is measured.
  peaks: (number | null)[];
  // From the first call on, evenings without a call included.
  days: LiveDay[];
};

// ERCOT's forecast for the next day misses by 2.4% on average, so a closer evening waits to be measured.
const closeToHigh = 0.95;
const oneDay = 86_400_000;

export function judgeMonths(calls: LoggedCall[]): LiveMonth[] {
  const byDay = new Map(calls.map((call) => [call.day, call]));
  const [first, last] = [calls[0]?.day, calls.at(-1)?.day];
  if (!first || !last) return [];
  const dates: string[] = [];
  for (let date = first; date <= last; date = addDays(date, 1)) dates.push(date);
  return [...Map.groupBy(dates, monthKey)].map(([key, inMonth]) => {
    const { days, over } = measuredDays(calls, key);
    const top = highestOf(key, days);
    const settled = days.every((day) => day !== null);
    return {
      key,
      state: settled ? 'settled' : over ? 'unclear' : 'open',
      top: top && { date: top.date, highest: top.highest },
      peaks: days.map((day) => day && day.peak / 1000),
      days: inMonth.map((date) => {
        const call = byDay.get(date);
        const measured = days[Number(date.slice(8)) - 1];
        return {
          date,
          call: call ? describeCall(call) : null,
          highest: measured?.highest ?? null,
          place: !measured ? 'waiting' : date === top?.date ? 'top' : 'beaten',
        };
      }),
    };
  });
}

const describeCall = ({ chance, window_start: start, hourly_forecast_mw: hours }: LoggedCall) => ({
  chance,
  start,
  expected: Math.max(...hours) / 1000,
});

type Measured = { peak: number; highest: number };

function measuredDays(calls: LoggedCall[], key: string) {
  const newest = calls.findLast(({ day }) => monthKey(addDays(day, -1)) === key);
  const known = newest ? daysSoFar(newest) : [];
  const next = monthKey(addDays(`${key}-${daysIn(key)}`, 1));
  const ending = calls.find(
    ({ day, last_month_end_hourly_mw: hours }) =>
      hours !== undefined && monthKey(addDays(day, -1)) === next,
  )?.last_month_end_hourly_mw;
  const days = Array.from({ length: daysIn(key) }, (_, index) => known[index] ?? null);
  return {
    days: ending ? [...days.slice(0, -1), dayOf(ending)] : days,
    over: ending !== undefined,
  };
}

function daysSoFar(call: LoggedCall): (Measured | null)[] {
  const days = call.peaks_so_far_mw.map((peak, index) => {
    const highest = call.highest_hours_so_far[index] ?? null;
    return peak === null || highest === null ? null : { peak, highest };
  });
  return estimateCouldMatter(call) ? days.slice(0, -1) : days;
}

function estimateCouldMatter(call: LoggedCall) {
  if (call.hours_of_today_estimated === 0) return false;
  const evening = call.hourly_so_far_mw?.at(-1);
  if (!evening) return true;
  const measured = evening.slice(0, -call.hours_of_today_estimated);
  const earlier = call.peaks_so_far_mw.slice(0, -1).map((peak) => peak ?? 0);
  const high = Math.max(...earlier, ...measured);
  return Math.max(...evening.slice(measured.length)) >= closeToHigh * high;
}

function dayOf(hours: number[]): Measured {
  const peak = Math.max(...hours);
  return { peak, highest: hours.indexOf(peak) };
}

function highestOf(key: string, days: (Measured | null)[]) {
  return days.reduce<(Measured & { date: string }) | null>((top, day, index) => {
    if (!day || day.peak <= (top?.peak ?? 0)) return top;
    return { ...day, date: `${key}-${String(index + 1).padStart(2, '0')}` };
  }, null);
}

const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * oneDay).toISOString().slice(0, 10);
