import type { CallDay } from '../data/record.ts';
import { Meter } from '../ui/Meter.tsx';
import { Row, Rows } from '../ui/Rows.tsx';
import { dollars, percent } from '../ui/words.ts';
import { SiteSentence } from './SiteSentence.tsx';
import css from './Worth.module.css';
import {
  breakEvenCost,
  likelySaving,
  pauseCost,
  pauseHours,
  peakValue,
  siteLimits,
  windowHitRate,
  type Site,
} from './policy.ts';

type Props = { day: CallDay; site: Site; onChange: (site: Partial<Site>) => void };

export function Worth({ day, site, onChange }: Props) {
  const saving = likelySaving(day, site);
  const cost = pauseCost(site);
  const flipsAt = breakEvenCost(day);
  const most = Math.max(saving, cost);
  const chance = day.chance < 0.01 ? 'under 1%' : percent(day.chance);
  return (
    <section aria-label="Is it worth it">
      <SiteSentence
        site={site}
        flipsAt={flipsAt}
        onChange={onChange}
        notes={{
          megawatts: `A caught peak saves ${dollars(peakValue * site.megawatts)}`,
          costPerMwh:
            flipsAt < siteLimits.costPerMwh.min
              ? 'Never cheap enough to switch off'
              : `Worth switching off below ${dollars(flipsAt)}/MWh`,
        }}
      />
      <Rows>
        <Row
          name="Likely saving"
          value={dollars(saving)}
          note={`Chance of the peak ${chance}, of the right hours ${percent(windowHitRate)}`}
        >
          <Meter part={saving / most} strong={saving > cost} />
        </Row>
        <Row name={`${pauseHours} hours off`} value={dollars(cost)}>
          <Meter part={cost / most} strong={cost >= saving} />
        </Row>
      </Rows>
      <p className={css.rule}>Assumes all 12 months count. Oncor still counts June to Sept.</p>
    </section>
  );
}
