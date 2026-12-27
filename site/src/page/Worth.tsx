import type { CallDay } from '../data/record.ts';
import { Button } from '../ui/Button.tsx';
import { Meter } from '../ui/Meter.tsx';
import { Row, Rows } from '../ui/Rows.tsx';
import { dollars, monthName, percent } from '../ui/words.ts';
import { SiteSentence } from './SiteSentence.tsx';
import css from './Worth.module.css';
import {
  breakEvenCost,
  canSwitchOff,
  countsToday,
  likelySaving,
  pauseCost,
  pauseHours,
  peakValue,
  peakValueToday,
  siteLimits,
  windowHitRate,
  type Site,
} from './policy.ts';

type Props = {
  day: CallDay;
  site: Site;
  onChange: (site: Partial<Site>) => void;
  onBill: () => void;
};

export function Worth({ day, site, onChange, onBill }: Props) {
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
          megawatts: `A caught peak saves ${dollars(peakValue * canSwitchOff(site))}`,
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
      <p className={css.rule}>Assumes all 12 months count. {onTodaysRules(day, site)}</p>
      <div className={css.bill}>
        <Button onPress={onBill}>See what this means for your bill</Button>
      </div>
    </section>
  );
}

function onTodaysRules({ date }: CallDay, site: Site) {
  const month = monthName(date);
  const saves = countsToday(date) ? peakValueToday * canSwitchOff(site) : 0;
  return `On Oncor’s rules today, a caught ${month} peak saves ${dollars(saves)}.`;
}
