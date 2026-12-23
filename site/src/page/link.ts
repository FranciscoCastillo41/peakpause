import { siteLimits, type Site } from './policy.ts';
import { startDate, startSite } from './start.ts';

export type View = 'tomorrow' | 'record';
export type Place = { view: View; date: string; site: Site };

export const startPlace: Place = { view: 'tomorrow', date: startDate, site: startSite };

export function toQuery({ view, date, site }: Place): string {
  const query = new URLSearchParams();
  if (view === 'record') query.set('view', view);
  if (date !== startDate) query.set('day', date);
  if (site.megawatts !== startSite.megawatts) query.set('mw', String(site.megawatts));
  if (site.costPerMwh !== startSite.costPerMwh) query.set('cost', String(site.costPerMwh));
  return query.toString();
}

export function fromQuery(text: string, dates: string[]): Place {
  const query = new URLSearchParams(text);
  const date = query.get('day') ?? startDate;
  return {
    view: query.get('view') === 'record' ? 'record' : 'tomorrow',
    date: dates.includes(date) ? date : startDate,
    site: {
      megawatts: within(query.get('mw'), siteLimits.megawatts, startSite.megawatts),
      costPerMwh: within(query.get('cost'), siteLimits.costPerMwh, startSite.costPerMwh),
    },
  };
}

type Limits = { min: number; max: number; step: number };

function within(text: string | null, { min, max, step }: Limits, otherwise: number) {
  const value = Number(text);
  return value >= min && value <= max && value % step === 0 ? value : otherwise;
}
