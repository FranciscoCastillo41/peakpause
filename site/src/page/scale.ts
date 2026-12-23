import type { DayHours } from '../data/hours.ts';
import type { Day } from '../data/record.ts';

export type Scale = (gigawatts: number) => number;

export const share = (part: number) => `${part * 100}%`;
export const gigawatts = (value: number) => value.toFixed(1);
export const slotCenter = (index: number, count: number) => share((index + 0.5) / count);

export function raceScale(days: Day[], evenings: DayHours[]): Scale {
  const ranges = evenings.flatMap(({ ahead, later }) => (later ? [...ahead, later] : ahead));
  const drawn = [...days.map(({ peak }) => peak), ...ranges.flat()];
  const [low, high] = [Math.min(...drawn), Math.max(...drawn)];
  const pad = (high - low) * 0.08;
  return (value) => (high + pad - value) / (high - low + pad * 2);
}
