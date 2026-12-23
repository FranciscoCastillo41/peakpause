import type { Day } from '../data/record.ts';
import { Meter } from '../ui/Meter.tsx';
import { Row, Rows } from '../ui/Rows.tsx';
import { Section } from '../ui/Section.tsx';
import { dollars, percent } from '../ui/words.ts';
import { SiteSliders } from './SiteSliders.tsx';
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

type Props = { day: Day; site: Site; onChange: (site: Partial<Site>) => void };

export function Worth({ day, site, onChange }: Props) {
  const saving = likelySaving(day, site);
  const cost = pauseCost(site);
  const flipsAt = breakEvenCost(day);
  const most = Math.max(saving, cost);
  const chance = day.chance < 0.01 ? 'under 1%' : percent(day.chance);
  return (
    <Section title="Is it worth it">
      <Rows>
        <SiteSliders
          site={site}
          flipsAt={flipsAt}
          onChange={onChange}
          notes={{
            megawatts: `A caught peak saves ${dollars(peakValue * site.megawatts)}`,
            costPerMwh:
              flipsAt < siteLimits.costPerMwh.min
                ? 'Never cheap enough to switch off tomorrow'
                : `Worth switching off below ${dollars(flipsAt)}/MWh`,
          }}
        />
        <Row
          name="Likely saving"
          value={dollars(saving)}
          note={`Chance of the peak ${chance}, of the right hours ${percent(windowHitRate)}`}
        >
          <Meter part={saving / most} strong={saving > cost} />
        </Row>
        <Row
          name="Cost of stopping"
          value={dollars(cost)}
          note={`${pauseHours} hours off at ${site.megawatts} MW`}
        >
          <Meter part={cost / most} strong={cost >= saving} />
        </Row>
      </Rows>
    </Section>
  );
}
