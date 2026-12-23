import { dollars, percent } from '../ui/words.ts';
import { SiteSliders } from './SiteSliders.tsx';
import { Section } from '../ui/Section.tsx';
import css from './Worth.module.css';
import type { Day } from '../data/record.ts';
import {
  breakEvenCost,
  likelySaving,
  siteLimits,
  pauseCost,
  peakValue,
  windowHitRate,
  type Site,
} from './policy.ts';

type Props = { day: Day; site: Site; onChange: (site: Partial<Site>) => void };

export function Worth({ day, site, onChange }: Props) {
  const saving = likelySaving(day, site);
  const cost = pauseCost(site);
  const flipsAt = breakEvenCost(day);
  const most = Math.max(saving, cost);
  return (
    <Section
      title="Is it worth it"
      lead={
        <>
          {day.chance < 0.01 ? 'Under 1%' : percent(day.chance)} chance to save{' '}
          {dollars(peakValue * site.megawatts)}, if the hours are right ({percent(windowHitRate)}).
        </>
      }
    >
      <dl className={css.sides}>
        <Side name="Likely saving" value={saving} most={most} wins={saving > cost} />
        <Side name="Cost of two hours off" value={cost} most={most} wins={cost >= saving} />
      </dl>
      <SiteSliders site={site} flipsAt={flipsAt} onChange={onChange} />
      <p className={css.flips}>
        {flipsAt < siteLimits.costPerMwh.min
          ? 'No downtime is cheap enough to switch off tomorrow.'
          : `Worth switching off until downtime costs ${dollars(flipsAt)}/MWh.`}
      </p>
    </Section>
  );
}

type SideProps = { name: string; value: number; most: number; wins: boolean };

function Side({ name, value, most, wins }: SideProps) {
  return (
    <div className={wins ? css.wins : css.side}>
      <dt>{name}</dt>
      <dd>{dollars(value)}</dd>
      <svg className={css.bar} aria-hidden="true">
        <rect width={`${Math.max(0.6, (value / most) * 100)}%`} height="100%" rx="2" />
      </svg>
    </div>
  );
}
