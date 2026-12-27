import backtest from '../../../reports/backtest.json';
import policy from '../data/policy.json';
import type { CallDay, Day, History, Month } from '../data/record.ts';

export const pauseHours = policy.window_hours;
export const peakValue = backtest.peak_value_per_mw;
export const windowHitRate = policy.window_hit_rate;

// Oncor counts these months today, so four peaks share the year's charge that twelve will.
const countedToday = [6, 7, 8, 9];
export const countsToday = (month: string) => countedToday.includes(Number(month.slice(5, 7)));
export const peakValueToday = (peakValue * 12) / countedToday.length;

export const kindNames = ['site', 'water', 'cold', 'miner', 'steel'] as const;
export type Kind = (typeof kindNames)[number];
// Starting guesses, not measurements.
export const kinds: { [kind in Kind]: { name: string } & Omit<Site, 'kind'> } = {
  site: { name: 'site', megawatts: 10, share: 100, costPerMwh: 100 },
  water: { name: 'water pumping station', megawatts: 8, share: 70, costPerMwh: 40 },
  cold: { name: 'cold storage', megawatts: 3, share: 60, costPerMwh: 60 },
  miner: { name: 'Bitcoin mine', megawatts: 50, share: 100, costPerMwh: 60 },
  steel: { name: 'steel mill', megawatts: 60, share: 80, costPerMwh: 250 },
};

// `share` is the percentage of the site that can be off for the two hours.
export type Site = { kind: Kind; megawatts: number; share: number; costPerMwh: number };
export const canSwitchOff = ({ megawatts, share }: Pick<Site, 'megawatts' | 'share'>) =>
  (megawatts * share) / 100;
export const siteLimits = {
  megawatts: { min: 1, max: 75, step: 1 },
  share: { min: 10, max: 100, step: 10 },
  costPerMwh: { min: 10, max: 1000, step: 10 },
};

export type Outcome = 'caught' | 'ran' | 'wrongHours';
export const outcomeWords: { [outcome in Outcome]: string } = {
  caught: 'Caught',
  ran: 'Missed, said run',
  wrongHours: 'Missed, wrong hours',
};
export type Result = { caught: number; hoursAYear: number; dollarsAYear: number };

export const pauseCost = ({
  costPerMwh,
  ...size
}: Pick<Site, 'megawatts' | 'share' | 'costPerMwh'>) =>
  pauseHours * costPerMwh * canSwitchOff(size);

export const likelySaving = (
  day: Pick<CallDay, 'chance'>,
  size: Pick<Site, 'megawatts' | 'share'>,
  worth = peakValue,
) => day.chance * windowHitRate * worth * canSwitchOff(size);

const oneMegawatt = { megawatts: 1, share: 100 };

export const shouldPause = (day: Pick<CallDay, 'chance'>, costPerMwh: number, worth = peakValue) =>
  likelySaving(day, oneMegawatt, worth) > pauseCost({ ...oneMegawatt, costPerMwh });

export const breakEvenCost = (day: Pick<CallDay, 'chance'>) =>
  likelySaving(day, oneMegawatt) / pauseHours;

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
  const saved = outcome === 'caught' ? peakValue * canSwitchOff(site) : 0;
  return { month, outcome, pauses, dollars: saved - pauses * pauseCost(site) };
}

export function outcomeOf(peak: Judged, costPerMwh: number, worth = peakValue): Outcome {
  if (!shouldPause(peak, costPerMwh, worth)) return 'ran';
  return windowHeldPeak(peak) ? 'caught' : 'wrongHours';
}
