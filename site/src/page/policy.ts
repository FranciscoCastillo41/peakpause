import backtest from '../../../reports/backtest.json';
import policy from '../data/policy.json';
import type { CallDay, Day, History, Month } from '../data/record.ts';

export const pauseHours = policy.window_hours;
export const peakValue = backtest.peak_value_per_mw;
export const windowHitRate = policy.window_hit_rate;

export type Site = { megawatts: number; costPerMwh: number };
export const siteLimits = {
  megawatts: { min: 1, max: 75, step: 1 },
  costPerMwh: { min: 10, max: 1000, step: 10 },
};

export type Outcome = 'caught' | 'ran' | 'wrongHours';
export const outcomeWords: { [outcome in Outcome]: string } = {
  caught: 'Caught',
  ran: 'Missed, said run',
  wrongHours: 'Missed, wrong hours',
};
export type Result = { caught: number; hoursAYear: number; dollarsAYear: number };

export const pauseCost = ({ megawatts, costPerMwh }: Site) => pauseHours * costPerMwh * megawatts;

export const likelySaving = (
  day: Pick<CallDay, 'chance'>,
  { megawatts }: Pick<Site, 'megawatts'>,
) => day.chance * windowHitRate * peakValue * megawatts;

export const shouldPause = (day: Pick<CallDay, 'chance'>, costPerMwh: number) =>
  likelySaving(day, { megawatts: 1 }) > pauseCost({ megawatts: 1, costPerMwh });

export const breakEvenCost = (day: Pick<CallDay, 'chance'>) =>
  likelySaving(day, { megawatts: 1 }) / pauseHours;

type Judged = Pick<Day, 'chance' | 'start' | 'highest'>;

const windowHeldPeak = ({ start, highest }: Judged) =>
  highest >= start && highest < start + pauseHours;

export function ourResult({ days, months }: History, costPerMwh: number): Result {
  const pauses = days.filter((day) => shouldPause(day, costPerMwh));
  const caught = pauses.filter((day) => day.isPeak && windowHeldPeak(day));
  return score(pauses.length, caught.length, months.length, costPerMwh);
}

// The same settings `peakcall backtest` tries, so the opponent gets its best one here too.
const closenesses = Array.from({ length: 19 }, (_, step) => (92 + step) / 100);
const firstDays = [1, 2, 3, 4, 5];

export function ercotRuleResult({ days, months }: History, costPerMwh: number): Result {
  const results = closenesses.flatMap((closeness) => {
    const close = days.filter((day) => comesClose(day, closeness));
    return firstDays.map((firstDay) => {
      const pauses = close.filter(({ dayOfMonth }) => dayOfMonth >= firstDay);
      const caught = pauses.filter((day) => day.ercotWindowHeldPeak);
      return score(pauses.length, caught.length, months.length, costPerMwh);
    });
  });
  return results.reduce((best, next) => (next.dollarsAYear > best.dollarsAYear ? next : best));
}

const comesClose = ({ ercotForecast, monthHigh }: Day, closeness: number) =>
  ercotForecast !== null && ercotForecast >= closeness * (monthHigh ?? 0);

function score(pauses: number, caught: number, months: number, costPerMwh: number): Result {
  const years = months / 12;
  return {
    caught,
    hoursAYear: (pauses * pauseHours) / years,
    dollarsAYear: (caught * peakValue - pauses * pauseHours * costPerMwh) / years,
  };
}

const provenLeads = backtest.lead_over_ercot_rule.filter(({ range_90: [low = 0] }) => low > 0);
export const leadMayBeLuckBelow = Math.min(
  ...provenLeads.map(({ pause_cost_per_mwh }) => pause_cost_per_mwh),
);

export type MonthResult = { month: Month; outcome: Outcome; pauses: number; dollars: number };

export function monthResult(month: Month, site: Site): MonthResult {
  const pauses = month.days.filter((day) => shouldPause(day, site.costPerMwh)).length;
  const outcome = outcomeOf(month.peak, site.costPerMwh);
  const saved = outcome === 'caught' ? peakValue * site.megawatts : 0;
  return { month, outcome, pauses, dollars: saved - pauses * pauseCost(site) };
}

export function outcomeOf(peak: Judged, costPerMwh: number): Outcome {
  if (!shouldPause(peak, costPerMwh)) return 'ran';
  return windowHeldPeak(peak) ? 'caught' : 'wrongHours';
}
