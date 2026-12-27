import type { Run, Zone } from './data.ts';

export const hour = 3600;
const freshFor = 900;
// Past jumps and past years are only counted for these, so another site gets the nearest.
const counted = [40, 100, 250];
export const nearestCounted = (earns: number) => {
  const apart = (each: number) => Math.abs(Math.log(each / earns));
  return counted.reduce((best, each) => (apart(each) < apart(best) ? each : best));
};

export type Limits = {
  zone: Zone;
  // Dollars one stop and restart loses for each MW.
  restart: number;
  longestHours: number;
  stopsADay: number;
};
export type Site = Limits & {
  megawatts: number;
  // Dollars from each MWh.
  earns: number;
};

// `lost` is in dollars for each MW, since the price went up.
export type Step = { phase: 'running' | 'off' | 'resting'; lost: number };
type Phase =
  | { name: 'running'; lost: number }
  | { name: 'off'; lost: number; since: number }
  | { name: 'resting'; lost: number };

// The same rule as agent/src/price.rs: stop once running has lost what a stop costs, and start
// again at the first low price.
export function followRule(runs: Run[], site: Site): Step[] {
  let phase: Phase = { name: 'running', lost: 0 };
  let last: { at: number; loses: number } | null = null;
  let stops = 0;
  return runs.map((run) => {
    const loses = run[site.zone] - site.earns;
    const lately = last ? (last.loses * Math.min(run.at - last.at, freshFor)) / hour : 0;
    const next = advance(phase, { at: run.at, loses, lately }, site, stops);
    if (next.name === 'off' && phase.name !== 'off') stops += 1;
    last = { at: run.at, loses };
    phase = next;
    return { phase: next.name, lost: next.lost };
  });
}

type Look = { at: number; loses: number; lately: number };

function advance(phase: Phase, { at, loses, lately }: Look, site: Site, stops: number): Phase {
  if (phase.name !== 'running') {
    if (loses <= 0) return { name: 'running', lost: 0 };
    const tooLong = phase.name === 'off' && at - phase.since >= site.longestHours * hour;
    return tooLong ? { name: 'resting', lost: phase.lost } : phase;
  }
  const lost = Math.max(0, phase.lost + lately);
  if (loses <= 0 || lost < site.restart) return { name: 'running', lost };
  return stops < site.stopsADay ? { name: 'off', lost, since: at } : { name: 'resting', lost };
}
