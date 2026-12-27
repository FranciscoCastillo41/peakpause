import type { LiveFile } from '../data/calls.ts';
import type { Day, History } from '../data/record.ts';
import { useState } from 'react';
import { Badge } from '../ui/Badge.tsx';
import { Button } from '../ui/Button.tsx';
import { Headline } from '../ui/Headline.tsx';
import { clock, dollars, monthAndYear, shortDay, signedDollars } from '../ui/words.ts';
import { Field } from './Field.tsx';
import { LiveCalls } from './LiveCalls.tsx';
import { OutcomeMark } from './OutcomeMark.tsx';
import { SiteSentence } from './SiteSentence.tsx';
import css from './TrackRecord.module.css';
import {
  canSwitchOff,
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
  const yearly = dollars(ours.dollarsAYear * canSwitchOff(site));
  const results = history.months.map((month) => monthResult(month, site));
  const [chosen, setChosen] = useState(results.length - 1);
  const result = results[chosen];
  const words = result ? describeMonth(result) : '';
  return (
    <div className={css.record}>
      <div className={css.top}>
        <div className={css.label}>
          <Badge>Backtest</Badge>
        </div>
        <Headline
          then={`Worth ${yearly} a\u00a0year, for ${Math.round(ours.hoursAYear)} hours off.`}
        >
          {ours.caught} of {history.months.length} monthly peaks caught.
        </Headline>
        <SiteSentence
          site={site}
          onChange={onSite}
          notes={{
            megawatts: `${dollars(ours.dollarsAYear)} a year for each MW`,
            costPerMwh: `Below $${leadMayBeLuckBelow}/MWh, our lead over a simple rule could be luck`,
          }}
        />
        <Legend results={results} />
      </div>
      <figure className={css.days}>
        <Field
          results={results}
          chosen={chosen}
          words={words}
          costPerMwh={site.costPerMwh}
          onChoose={setChosen}
        />
        <figcaption className={css.month}>
          {result && (
            <>
              <OutcomeMark outcome={result.outcome} />
              <span className={css.words}>{words}</span>
              <Button onPress={() => onOpen(result.month.peak)}>Open that evening</Button>
            </>
          )}
        </figcaption>
      </figure>
      {live.months.length > 0 && <LiveCalls months={live.months} costPerMwh={site.costPerMwh} />}
      <Comparison history={history} live={live} site={site} ours={ours} />
    </div>
  );
}

function describeMonth({ month: { key, peak }, outcome, pauses }: MonthResult) {
  const off = `${pauses} ${pauses === 1 ? 'day' : 'days'} off`;
  return `${monthAndYear(key)}: ${outcomeWords[outcome].toLowerCase()}. Peak ${shortDay(peak.date)} at ${clock(peak.highest)}, ${off}.`;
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
        <span className={css.square} /> Day switched off
      </li>
    </ul>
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
              <td>{signedDollars(dollarsAYear * canSwitchOff(site))}</td>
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
