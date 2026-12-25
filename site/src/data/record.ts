import type recordFile from '../../public/data/record.json';

export type RecordFile = typeof recordFile;

export type RaceDay = {
  date: string;
  dayOfMonth: number;
  peak: number | null;
  monthHigh: number | null;
  highest?: number | null;
  hours?: number[] | null;
};
export type CallDay = RaceDay & { chance: number; start: number };
export type Day = CallDay & {
  highest: number;
  peak: number;
  isPeak: boolean;
  ercotForecast: number | null;
  ercotWindowHeldPeak: boolean;
};

export type Month = { key: string; days: Day[]; peak: Day };
export type History = { days: Day[]; months: Month[] };

export const monthKey = (date: string) => date.slice(0, 7);

export function daysIn(key: string) {
  const [year = 0, month = 0] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function readRecord(file: RecordFile): History {
  const days = file.date.map((_, index) => readDay(file, index));
  const months = [...Map.groupBy(days, ({ date }) => monthKey(date))].map(([key, inMonth]) =>
    judgeMonth(key, inMonth),
  );
  return { days: months.flatMap((month) => month.days), months };
}

type Unjudged = Omit<Day, 'monthHigh' | 'isPeak'>;

function readDay(file: RecordFile, index: number): Unjudged {
  const at = <Value>(column: Value[]): Value => {
    const value = column[index];
    if (value === undefined) throw new Error(`record.json has no row ${index}`);
    return value;
  };
  const ercot = at(file.ercot_forecast_mw);
  return {
    date: at(file.date),
    dayOfMonth: Number(at(file.date).slice(8)),
    chance: at(file.chance),
    start: at(file.window_start),
    highest: at(file.highest_hour),
    peak: at(file.peak_mw) / 1000,
    ercotForecast: ercot === null ? null : ercot / 1000,
    ercotWindowHeldPeak: at(file.ercot_window_held_peak) === 1,
  };
}

function judgeMonth(key: string, unjudged: Unjudged[]): Month {
  const top = Math.max(...unjudged.map(({ peak }) => peak));
  const first = unjudged.findIndex(({ peak }) => peak === top);
  let high: number | null = null;
  const days = unjudged.map((day, index) => {
    const judged = { ...day, monthHigh: high, isPeak: index === first };
    high = Math.max(high ?? 0, day.peak);
    return judged;
  });
  const peak = days[first];
  if (!peak) throw new Error(`${key} has no days`);
  return { key, days, peak };
}
