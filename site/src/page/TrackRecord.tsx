import type { Day, History } from '../data/record.ts';
import { Badge } from '../ui/Badge.tsx';
import { Headline } from '../ui/Headline.tsx';
import { Section } from '../ui/Section.tsx';
import { dollars } from '../ui/words.ts';
import { MonthTile } from './MonthTile.tsx';
import { SiteSliders } from './SiteSliders.tsx';
import css from './TrackRecord.module.css';
import {
  ercotRuleResult,
  leadMayBeLuckBelow,
  monthResult,
  ourResult,
  type Site,
} from './policy.ts';

type Props = {
  history: History;
  site: Site;
  onSite: (site: Partial<Site>) => void;
  onOpen: (day: Day) => void;
};

export function TrackRecord({ history, site, onSite, onOpen }: Props) {
  const ours = ourResult(history, site.costPerMwh);
  const yearly = dollars(ours.dollarsAYear * site.megawatts);
  return (
    <div className={css.record}>
      <div className={css.top}>
        <Badge>Backtest</Badge>
        <Headline then={`Worth ${yearly} a year, for ${Math.round(ours.hoursAYear)} hours off.`}>
          {ours.caught} of {history.months.length} monthly peaks caught.
        </Headline>
        <p className={css.legend}>
          Each line is a month of daily demand, shaded days were switched off, and the mark is the
          month&rsquo;s peak. Pick a month to see the call.
        </p>
      </div>
      <Years history={history} site={site} onOpen={onOpen} />
      <div className={css.foot}>
        <Section title="For your site">
          <SiteSliders site={site} onChange={onSite} />
        </Section>
        <SimpleRule history={history} site={site} />
        <Section
          title="Not a fair test yet"
          lead="This is a backtest, and the method was chosen while looking at these same months. Only live calls will settle it."
        />
      </div>
    </div>
  );
}

const monthNumbers = Array.from({ length: 12 }, (_, index) => index + 1);

function Years({ history, site, onOpen }: Omit<Props, 'onSite'>) {
  const years = [...Map.groupBy(history.months, ({ key }) => key.slice(0, 4))].toReversed();
  return (
    <div className={css.years}>
      {years.map(([year, months]) => (
        <section key={year} className={css.year}>
          <h2 className={css.name}>{year}</h2>
          <ul className={css.months}>
            {monthNumbers.map((number) => {
              const month = months.find(({ key }) => Number(key.slice(5)) === number);
              return month ? (
                <li key={number}>
                  <MonthTile
                    result={monthResult(month, site)}
                    costPerMwh={site.costPerMwh}
                    onOpen={onOpen}
                  />
                </li>
              ) : (
                <li key={number} className={css.empty} />
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function SimpleRule({ history, site }: Pick<Props, 'history' | 'site'>) {
  const rule = ercotRuleResult(history, site.costPerMwh);
  const yearly = rule.dollarsAYear * site.megawatts;
  const outcome = yearly < 0 ? `loses ${dollars(yearly)}` : `saves ${dollars(yearly)}`;
  return (
    <Section
      title="Against a simple rule"
      lead={
        <>
          Switching off whenever ERCOT&rsquo;s own forecast nears the month&rsquo;s high, tuned in
          hindsight, {outcome} a year with {rule.caught} caught.
          {site.costPerMwh < leadMayBeLuckBelow && ' At this cost, our lead could be luck.'}
        </>
      }
    />
  );
}
