import { kindNames, siteLimits, type Site } from './policy.ts';
import { startSite } from './start.ts';

export const views = ['tomorrow', 'now', 'bill', 'record', 'rates'] as const;
export type View = (typeof views)[number];
export type Place = { view: View; date: string; site: Site };

// `home` is the evening a plain link opens: the newest live call, once there is one.
export function toQuery({ view, date, site }: Place, home: string): string {
  const query = new URLSearchParams();
  if (view !== 'tomorrow') query.set('view', view);
  if (date !== home) query.set('day', date);
  if (site.megawatts !== startSite.megawatts) query.set('mw', String(site.megawatts));
  if (site.kind !== startSite.kind) query.set('type', site.kind);
  if (site.share !== startSite.share) query.set('share', String(site.share));
  if (site.costPerMwh !== startSite.costPerMwh) query.set('cost', String(site.costPerMwh));
  return query.toString();
}

export function fromQuery(text: string, dates: string[], home: string): Place {
  const query = new URLSearchParams(text);
  const date = query.get('day') ?? home;
  const view = query.get('view');
  return {
    view: views.find((each) => each === view) ?? 'tomorrow',
    date: dates.includes(date) ? date : home,
    site: {
      kind: kindNames.find((each) => each === query.get('type')) ?? startSite.kind,
      share: within(query.get('share'), siteLimits.share, startSite.share),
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
