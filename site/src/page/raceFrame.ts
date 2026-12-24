import type { DayHours, Range } from '../data/hours.ts';
import type { RaceDay } from '../data/record.ts';
import { padded } from './scale.ts';

export type RaceFrame = {
  low: number;
  high: number;
  // Which slot is tomorrow, and how many days are settled. Both pass through fractions while moving.
  tomorrow: number;
  settled: number;
  line: number;
  restFrom: number;
  rest: Range;
  days: Range[];
};

type Moment = { days: RaceDay[]; tomorrow: number; hours: DayHours; revealed: boolean };

const exactly = (value: number): Range => [value, value, value];

export function raceFrame(moment: Moment, steady?: [number, number]): RaceFrame {
  const { days, tomorrow, hours, revealed } = moment;
  const { ahead, later } = hours;
  const [low, high] = steady ?? raceSpan(days, [hours]);
  const rest = later ?? exactly(low);
  const range = ({ peak }: RaceDay, index: number) =>
    revealed || index < tomorrow ? exactly(peak ?? low) : (ahead[index - tomorrow] ?? rest);
  return {
    low,
    high,
    tomorrow,
    settled: revealed ? days.length : tomorrow,
    line: days[tomorrow]?.monthHigh ?? high,
    restFrom: later && !revealed ? tomorrow + ahead.length : days.length,
    rest,
    days: days.map(range),
  };
}

export function raceSpan(days: RaceDay[], evenings: DayHours[]): [number, number] {
  const ranges = evenings.flatMap(({ ahead, later }) => (later ? [...ahead, later] : ahead));
  return padded([...days.flatMap(({ peak }) => peak ?? []), ...ranges.flat()]);
}

export const toNumbers = ({ rest, days, ...frame }: RaceFrame): number[] => [
  frame.low,
  frame.high,
  frame.tomorrow,
  frame.settled,
  frame.line,
  frame.restFrom,
  ...rest,
  ...days.flat(),
];

export function fromNumbers(numbers: number[]): RaceFrame {
  const at = (index: number) => numbers[index] ?? 0;
  const range = (index: number): Range => [at(index), at(index + 1), at(index + 2)];
  return {
    low: at(0),
    high: at(1),
    tomorrow: at(2),
    settled: at(3),
    line: at(4),
    restFrom: at(5),
    rest: range(6),
    days: Array.from({ length: (numbers.length - 9) / 3 }, (_, day) => range(9 + day * 3)),
  };
}
