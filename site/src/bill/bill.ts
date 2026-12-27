import type { History, Month } from '../data/record.ts';
import {
  countsToday,
  outcomeOf,
  pauseCost,
  pauseHours,
  peakValue,
  peakValueToday,
  shouldPause,
  type Outcome,
  type Site,
} from '../page/policy.ts';

// Oncor's rate for the same customers before October 2026, to show how much it moves.
export const rateInAugust = 3.491759;

const isCounted = ({ key }: Month) => countsToday(key);

export type MonthBill = {
  month: Month;
  outcome: Outcome;
  daysOff: number;
  charge: Span;
  paid: Span;
};
// The new rate isn't known, so every new amount is a span. Today's has two equal ends.
export type Span = { low: number; high: number };
export type YearBill = {
  months: MonthBill[];
  charge: Span;
  paid: Span;
  hours: number;
  off: number;
};

const average = (values: number[]) => values.reduce((sum, each) => sum + each, 0) / values.length;

const averagePeak = (months: Month[]) => average(months.map(({ peak }) => peak.peak));

// The same yearly cost spread over twelve peaks, which are lower on average than the summer four.
export const rateRise = (months: Month[]) =>
  averagePeak(months.filter(isCounted)) / averagePeak(months);

export const billToday = (months: Month[], site: Site) =>
  billYear(months, site, (month) => (isCounted(month) ? peakValueToday : 0), 1);

export const billNew = (months: Month[], site: Site) =>
  billYear(months, site, () => peakValue, rateRise(months));

function billYear(
  months: Month[],
  site: Site,
  worth: (month: Month) => number,
  rise: number,
): YearBill {
  const bills = months.map((month) => billMonth(month, site, worth(month), rise));
  const total = (part: 'charge' | 'paid') => ({
    low: bills.reduce((sum, bill) => sum + bill[part].low, 0),
    high: bills.reduce((sum, bill) => sum + bill[part].high, 0),
  });
  const daysOff = bills.reduce((sum, bill) => sum + bill.daysOff, 0);
  return {
    months: bills,
    charge: total('charge'),
    paid: total('paid'),
    hours: daysOff * pauseHours,
    off: daysOff * pauseCost(site),
  };
}

function billMonth(month: Month, site: Site, worth: number, rise: number): MonthBill {
  const { costPerMwh, megawatts, share } = site;
  const low = worth * megawatts;
  const charge = { low, high: low * rise };
  const outcome = worth ? outcomeOf(month.peak, costPerMwh, worth) : 'ran';
  const left = outcome === 'caught' ? 1 - share / 100 : 1;
  return {
    month,
    outcome,
    daysOff: worth ? month.days.filter((day) => shouldPause(day, costPerMwh, worth)).length : 0,
    charge,
    paid: { low: charge.low * left, high: charge.high * left },
  };
}

// Whole years only: every full calendar year, then the newest twelve months.
export function yearsOf({ months }: History): Month[][] {
  const newest = months.slice(-12);
  const calendar = [...Map.groupBy(months, ({ key }) => key.slice(0, 4)).values()];
  const past = calendar.filter((year) => year.length === 12 && year.at(-1) !== newest.at(-1));
  return [...past, newest];
}

const countCaught = (bills: MonthBill[]) =>
  bills.filter(({ outcome }) => outcome === 'caught').length;

export type Caught = ReturnType<typeof caughtOf>;

export function caughtOf({ months }: History, site: Site) {
  const counted = billToday(months.filter(isCounted), site).months;
  const all = billNew(months, site).months;
  return {
    counted: countCaught(counted),
    countedMonths: counted.length,
    all: countCaught(all),
    allMonths: all.length,
  };
}
