import { useState } from 'react';
import type { Day, History, Month } from '../data/record.ts';
import { SiteSentence } from '../page/SiteSentence.tsx';
import type { Site } from '../page/policy.ts';
import { useKeys } from '../page/useKeys.ts';
import { Badge } from '../ui/Badge.tsx';
import { Button } from '../ui/Button.tsx';
import { Headline } from '../ui/Headline.tsx';
import { IconButton } from '../ui/IconButton.tsx';
import { Switch } from '../ui/Switch.tsx';
import { shortMonth } from '../ui/words.ts';
import css from './Bill.module.css';
import { Proof } from './Proof.tsx';
import { Sums } from './Sums.tsx';
import { YearChart } from './YearChart.tsx';
import { billNew, billToday, caughtOf, rateRise, yearsOf, type YearBill } from './bill.ts';
import { short, span } from './words.ts';

type Props = {
  history: History;
  site: Site;
  onSite: (site: Partial<Site>) => void;
  onOpen: (day: Pick<Day, 'date'>) => void;
  onRates: () => void;
};

export function Bill({ history, site, onSite, onOpen, onRates }: Props) {
  const years = yearsOf(history);
  const [at, setAt] = useState(years.length - 1);
  const months = years[at] ?? [];
  const today = billToday(months, site);
  const next = billNew(months, site);
  return (
    <div className={css.bill}>
      <div className={css.answer}>
        <div className={css.label}>
          <Badge>Estimate</Badge>
          <span>Oncor&rsquo;s grid charge</span>
        </div>
        <Headline
          then={
            <>
              That&rsquo;s if you never pause. Today the four summer peaks set it. Texas is moving
              to all twelve monthly peaks, and the same site could then pay{' '}
              <strong className={css.strong}>{span(next.charge)}</strong>.
            </>
          }
        >
          The grid costs you {short(today.charge.low)} a year
        </Headline>
        <SiteSentence site={site} onChange={onSite} />
        <Sums today={today} next={next} />
      </div>
      <Charts
        key={at}
        months={months}
        today={today}
        next={next}
        onOpen={onOpen}
        onYear={(by) => setAt(at + by)}
        isFirst={at === 0}
        isLast={at === years.length - 1}
      />
      <Proof rise={rateRise(months)} caught={caughtOf(history, site)}>
        <Button look="quiet" onPress={onRates}>
          See how well AI reads rate sheets
        </Button>
      </Proof>
    </div>
  );
}

type ChartsProps = Pick<Props, 'onOpen'> & {
  months: Month[];
  today: YearBill;
  next: YearBill;
  onYear: (by: 1 | -1) => void;
  isFirst: boolean;
  isLast: boolean;
};

function Charts({ months, today, next, onOpen, ...year }: ChartsProps) {
  const [chosen, setChosen] = useState(() => busiest(months));
  const [pausing, setPausing] = useState(true);
  const change = () => setPausing(!pausing);
  useKeys({ p: change });
  const top = Math.max(...[...today.months, ...next.months].map(({ charge }) => charge.high));
  const shared = { top, chosen, pausing, onChoose: setChosen };
  const peak = months[chosen]?.peak;
  return (
    <section className={css.charts} aria-label="Which months you pay for">
      <div className={css.controls}>
        <Year months={months} {...year} />
        <Switch on={pausing} shortcut="P" onPress={change}>
          Pause on our calls
        </Switch>
      </div>
      <YearChart name="Today" note="four peaks" bill={today} {...shared} />
      <YearChart name="New rules" note="twelve peaks" bill={next} {...shared}>
        {peak && <Button onPress={() => onOpen(peak)}>Open that evening</Button>}
      </YearChart>
      <Legend />
    </section>
  );
}

const busiest = (months: Month[]) => {
  const peaks = months.map(({ peak }) => peak.peak);
  return peaks.indexOf(Math.max(...peaks));
};

type YearProps = Pick<ChartsProps, 'months' | 'onYear' | 'isFirst' | 'isLast'>;

function Year({ months, onYear, isFirst, isLast }: YearProps) {
  const [from, to] = [months[0], months.at(-1)].map((month) => month && shortMonth(month.key));
  return (
    <>
      <span className={css.year}>
        {from} to {to}
      </span>
      <span className={css.steps}>
        <IconButton label="Year before" disabled={isFirst} onPress={() => onYear(-1)}>
          <path d="M10 3.5L5.5 8l4.5 4.5" />
        </IconButton>
        <IconButton label="Next year" disabled={isLast} onPress={() => onYear(1)}>
          <path d="M6 3.5L10.5 8L6 12.5" />
        </IconButton>
      </span>
    </>
  );
}

const Legend = () => (
  <ul className={css.legend}>
    <li>
      <span className={`${css.square} ${css.pay}`} /> You pay
    </li>
    <li>
      <span className={`${css.square} ${css.maybe}`} /> You might pay, the new rate isn&rsquo;t set
    </li>
    <li>
      <span className={`${css.square} ${css.saved}`} /> Off at the peak, so you don&rsquo;t pay
    </li>
  </ul>
);
