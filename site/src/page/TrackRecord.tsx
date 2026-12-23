import type { LiveFile } from '../data/calls.ts';
import type { Day, History } from '../data/record.ts';
import { Badge } from '../ui/Badge.tsx';
import { Headline } from '../ui/Headline.tsx';
import { Key } from '../ui/Key.tsx';
import { Rows } from '../ui/Rows.tsx';
import { Section } from '../ui/Section.tsx';
import { dollars, shortDay, signedDollars } from '../ui/words.ts';
import { MonthTile } from './MonthTile.tsx';
import { OutcomeMark } from './OutcomeMark.tsx';
import { SiteSliders } from './SiteSliders.tsx';
import css from './TrackRecord.module.css';
import {
  ercotRuleResult,
  leadMayBeLuckBelow,
  monthResult,
  ourResult,
  outcomeWords,
  type MonthResult,
  type Result,
  type Site,
} from './policy.ts';

type Props = {
  history: History;
  live: LiveFile;
  site: Site;
  onSite: (site: Partial<Site>) => void;
  onOpen: (day: Day) => void;
};

export function TrackRecord({ history, live, site, onSite, onOpen }: Props) {
  const ours = ourResult(history, site.costPerMwh);
  const yearly = dollars(ours.dollarsAYear * site.megawatts);
  const results = history.months.map((month) => monthResult(month, site));
  return (
    <div className={css.record}>
      <div className={css.top}>
        <Badge>Backtest</Badge>
        <Headline
          then={`Worth ${yearly} a\u00a0year, for ${Math.round(ours.hoursAYear)} hours off.`}
        >
          {ours.caught} of {history.months.length} monthly peaks caught.
        </Headline>
        <Legend results={results} />
      </div>
      <Years results={results} site={site} onOpen={onOpen} />
      <div className={css.foot}>
        <div className={css.site}>
          <Section title="For your site">
            <Rows>
              <SiteSliders
                site={site}
                onChange={onSite}
                notes={{
                  megawatts: `${dollars(ours.dollarsAYear)} a year for each MW`,
                  costPerMwh: `Below $${leadMayBeLuckBelow}/MWh, our lead over a simple rule could be luck`,
                }}
              />
            </Rows>
          </Section>
        </div>
        <Comparison history={history} live={live} site={site} ours={ours} />
      </div>
    </div>
  );
}

const outcomes = ['caught', 'ran', 'wrongHours'] as const;

function Legend({ results }: { results: MonthResult[] }) {
  return (
    <ul className={css.legend}>
      {outcomes.map((outcome) => (
        <li key={outcome}>
          <OutcomeMark outcome={outcome} />
          {outcomeWords[outcome]}{' '}
          <span className={css.count}>
            {results.filter((result) => result.outcome === outcome).length}
          </span>
        </li>
      ))}
      <li>
        <Key
          entries={[
            ['line', 'Daily demand'],
            ['off', 'Days switched off'],
          ]}
        />
      </li>
    </ul>
  );
}

const monthNumbers = Array.from({ length: 12 }, (_, index) => index + 1);

type YearsProps = Pick<Props, 'site' | 'onOpen'> & { results: MonthResult[] };

function Years({ results, site, onOpen }: YearsProps) {
  const years = [...Map.groupBy(results, ({ month }) => month.key.slice(0, 4))].toReversed();
  return (
    <div className={css.years}>
      {years.map(([year, inYear]) => (
        <section key={year} className={css.year}>
          <h2 className={css.name}>
            {year}{' '}
            <span className={css.count}>
              {inYear.filter(({ outcome }) => outcome === 'caught').length} of {inYear.length}
            </span>
          </h2>
          <ul className={css.months}>
            {monthNumbers.map((number) => {
              const result = inYear.find(({ month }) => Number(month.key.slice(5)) === number);
              return result ? (
                <li key={number}>
                  <MonthTile result={result} costPerMwh={site.costPerMwh} onOpen={onOpen} />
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

type ComparisonProps = Pick<Props, 'history' | 'live' | 'site'> & { ours: Result };

function Comparison({ history, live, site, ours }: ComparisonProps) {
  const rule = ercotRuleResult(history, site.costPerMwh);
  const rows = [
    ['peakpause', 'Backtest, not live calls yet', ours],
    ['A simple rule', 'Off when ERCOT’s forecast nears the month’s high', rule],
  ] as const;
  return (
    <section className={css.against}>
      <table className={css.table}>
        <caption>Against a simple rule</caption>
        <thead>
          <tr>
            <th scope="col">Method</th>
            <th scope="col">Caught</th>
            <th scope="col">Hours off</th>
            <th scope="col">A year</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, note, { caught, hoursAYear, dollarsAYear }]) => (
            <tr key={name}>
              <th scope="row">
                {name}
                <span className={css.note}>{note}</span>
              </th>
              <td>{caught}</td>
              <td>{Math.round(hoursAYear)}</td>
              <td>{signedDollars(dollarsAYear * site.megawatts)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={css.caution}>
        The rule is tuned in hindsight, and our method was chosen while looking at these same
        months. Only live calls will settle it. {describeCalls(live)}
      </p>
    </section>
  );
}

function describeCalls({ first, made, missed }: LiveFile) {
  if (!first) return 'None have been made yet.';
  const calls = made === 1 ? 'One has been made' : `${made} have been made`;
  const gaps = missed === 1 ? '1 evening was missed' : `${missed} evenings were missed`;
  return `${calls} since ${shortDay(first)}, and ${missed ? gaps : 'no evening was missed'}.`;
}
