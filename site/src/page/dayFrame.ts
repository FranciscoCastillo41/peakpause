import { hoursOn, type MonthHours, type Range } from '../data/hours.ts';
import type { CallDay, RaceDay } from '../data/record.ts';

export type DayFrame = {
  low: number;
  high: number;
  // The month's high so far, or the bottom of the chart when there is none yet.
  line: number;
  start: number;
  range: Range;
  forecast: number[];
};

// Deep nights are cut off when they would squash the top, which is the part that decides the bill.
const depth = 3.2;
const room = 0.06;

export function dayFrame(days: RaceDay[], day: CallDay, hours: MonthHours): DayFrame {
  const { ahead, forecast } = hoursOn(hours, day.date);
  const range = ahead[0];
  if (!range) throw new Error(`no range for ${day.date}`);
  const peaks = days.flatMap(({ peak }) => peak ?? []);
  const top = Math.max(...peaks, range[2], ...forecast);
  const bottom = Math.min(...peaks, range[0]);
  const lowestHour = Math.min(...forecast);
  const low = Math.max(top - (top - bottom) * depth, Math.min(bottom, lowestHour) - 1);
  return {
    low,
    high: top + (top - low) * room,
    line: day.monthHigh ?? range[2],
    start: day.start,
    range,
    forecast,
  };
}

export const toNumbers = ({ low, high, line, start, range, forecast }: DayFrame) => [
  low,
  high,
  line,
  start,
  ...range,
  ...forecast,
];

export function fromNumbers(numbers: number[]): DayFrame {
  const [low = 0, high = 1, line = 0, start = 0, from = 0, middle = 0, to = 0, ...forecast] =
    numbers;
  return { low, high, line, start, range: [from, middle, to], forecast };
}
