import { readFileSync } from 'node:fs';

type Evening = {
  actual: number[];
  forecast: number[];
  ahead: number[][];
  later: number[] | null;
};

const read = (path: string) => JSON.parse(readFileSync(`public/data/${path}.json`, 'utf8'));
const megawatts = (values: number[]) => values.map((value) => Math.round(value * 1000));

// Real January 2025 evenings, dated January 2027 and written the way the evening job logs them.
export function liveLog(days: number[], { hourly = false } = {}): string {
  const evenings: { [date: string]: Evening } = read('months/2025-01');
  const record = read('record');
  const first = record.date.indexOf('2025-01-01');
  return days
    .map((day) => {
      const evening = evenings[`2025-01-${String(day).padStart(2, '0')}`];
      if (!evening) throw new Error(`no January ${day}`);
      const row = first + day - 1;
      const call = {
        day: `2027-01-${String(day).padStart(2, '0')}`,
        chance: record.chance[row],
        made_at: `2027-01-${String(day - 1).padStart(2, '0')}T20:05:00-06:00`,
        window_start: record.window_start[row],
        hourly_forecast_mw: megawatts(evening.forecast),
        ahead_mw: evening.ahead.map(megawatts),
        later_mw: evening.later && megawatts(evening.later),
        hours_of_today_estimated: 6,
        highest_hours_so_far: record.highest_hour.slice(first, row),
        ...(hourly && { hourly_so_far_mw: demandBefore(evenings, day) }),
        peaks_so_far_mw: day === 1 ? Array(31).fill(60_000) : record.peak_mw.slice(first, row),
      };
      return `${JSON.stringify({ number: 1, call })}\n`;
    })
    .join('');
}

const demandBefore = (evenings: { [date: string]: Evening }, day: number) =>
  Object.values(evenings)
    .slice(0, day - 1)
    .map(({ actual }) => megawatts(actual));
