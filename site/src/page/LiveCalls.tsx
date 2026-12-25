import { useState } from 'react';
import type { LiveFile } from '../data/calls.ts';
import type { LiveDay } from '../data/liveMonths.ts';
import { Badge } from '../ui/Badge.tsx';
import { Button } from '../ui/Button.tsx';
import { hours, shortDay } from '../ui/words.ts';
import css from './LiveCalls.module.css';
import { OutcomeMark } from './OutcomeMark.tsx';
import { judgeDay, judgeMonth, type Verdict } from './liveVerdict.ts';
import { pauseHours, shouldPause } from './policy.ts';

type Props = { live: LiveFile; costPerMwh: number };

const shownAtFirst = 7;

export function LiveCalls({ live, costPerMwh }: Props) {
  const [all, setAll] = useState(false);
  const newest = live.months.toReversed();
  const days = newest
    .slice(0, 2)
    .flatMap(({ days: inMonth, state }) => inMonth.map((day) => ({ day, state })).toReversed());
  return (
    <section className={css.live} data-evidence="live">
      <h2 className={css.title}>
        Every evening’s call <Badge>Live</Badge>
      </h2>
      <ul className={css.months}>
        {newest.map((month) => (
          <li key={month.key}>
            <Words {...judgeMonth(month, costPerMwh)} />
          </li>
        ))}
      </ul>
      <table className={css.table}>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Call at ${costPerMwh}/MWh</th>
            <th scope="col">What happened</th>
          </tr>
        </thead>
        <tbody>
          {days.slice(0, all ? undefined : shownAtFirst).map(({ day, state }) => (
            <tr key={day.date}>
              <th scope="row">{shortDay(day.date)}</th>
              <td>{describeCall(day, costPerMwh)}</td>
              <td>
                <Words {...judgeDay(day, state, costPerMwh)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {days.length > shownAtFirst && (
        <Button onPress={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show ${days.length - shownAtFirst} more`}
        </Button>
      )}
    </section>
  );
}

function describeCall({ call }: LiveDay, costPerMwh: number) {
  if (!call) return 'No call';
  return shouldPause(call, costPerMwh) ? `Off ${hours(call.start, pauseHours)}` : 'Run';
}

function Words({ words, outcome }: Verdict) {
  return (
    <span className={css.words}>
      {outcome && <OutcomeMark outcome={outcome} />}
      <span>{words}</span>
    </span>
  );
}
