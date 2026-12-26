export const zones = ['west', 'north', 'south', 'houston'] as const;
export type Zone = (typeof zones)[number];

// `at` and `until` are seconds since midnight in Texas. A price holds until ERCOT's next run.
export type Run = { [zone in Zone]: number } & { at: number; until: number };
export type PriceDay = { date: string; runs: Run[]; live: boolean };

export type NowCall = {
  chance: number;
  madeAt: string;
  start: number;
  hours: number;
  peakValue: number;
  // The reference sites the call told to switch off, by what they earn from a MWh.
  pausesAt: number[];
};

// The one line whose limit explains a recorded jump.
export type FullLine = {
  day: string;
  from: number;
  to: number;
  listedAt: number;
  limit: number;
  over: number;
};

export type PastYear = {
  zone: string;
  earns: number;
  restart: number;
  year: number;
  call: number;
  rule: number;
  both: number;
};

type Shared = {
  calls: { [date: string]: NowCall };
  fullLine: FullLine;
  jumps: { [zoneAndPrice: string]: number[] };
  past: PastYear[];
};
export type NowFile = Shared & { days: { [date: string]: number[][] } };
export type NowData = Shared & { days: PriceDay[] };
export type TodayFile = { date: string; runs: number[][] };

const usualGap = 300;
// The price rule never uses a price older than this, so neither does the page.
const freshFor = 900;

const runsOf = (rows: number[][], lastHolds: number): Run[] =>
  rows.map(([at = 0, west = 0, north = 0, south = 0, houston = 0], index) => ({
    at,
    until: rows[index + 1]?.[0] ?? at + lastHolds,
    west,
    north,
    south,
    houston,
  }));

export const readNow = ({ days, ...shared }: NowFile): NowData => ({
  ...shared,
  days: Object.entries(days).map(([date, rows]) => ({
    date,
    runs: runsOf(rows, usualGap),
    live: false,
  })),
});

// Null until the day has its first price.
export const readToday = ({ date, runs }: TodayFile): PriceDay | null =>
  runs.length ? { date, runs: runsOf(runs, freshFor), live: true } : null;
