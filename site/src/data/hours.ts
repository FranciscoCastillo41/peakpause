export type Range = readonly [low: number, middle: number, high: number];

export type DayHours = {
  forecast: number[];
  // Live calls are logged the evening before, so they have none.
  actual?: number[];
  ahead: Range[];
  later: Range | null;
};

export type MonthHours = { [date: string]: DayHours };

export function hoursOn(month: MonthHours, date: string): DayHours {
  const hours = month[date];
  if (!hours) throw new Error(`no hours for ${date}`);
  return hours;
}
