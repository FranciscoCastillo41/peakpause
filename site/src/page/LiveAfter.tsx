import type { LiveFile } from '../data/calls.ts';
import { monthKey } from '../data/record.ts';
import { monthName, shortDay } from '../ui/words.ts';
import css from './After.module.css';
import { OutcomeMark } from './OutcomeMark.tsx';
import { judgeDay } from './liveVerdict.ts';

type Props = { date: string; live: LiveFile; costPerMwh: number };

export function LiveAfter({ date, live, costPerMwh }: Props) {
  const known = live.months.flatMap(({ days, state }) =>
    days
      .filter(({ place }) => place !== 'waiting')
      .map((day) => ({
        ...judgeDay(day, state, costPerMwh),
        date: day.date,
        isFinal: day.place === 'beaten' || state === 'settled',
      })),
  );
  const shown = known.find((day) => day.date === date);
  const before = shown ? undefined : known.findLast((day) => day.date < date);
  const month = monthName(monthKey(date));
  return (
    <section className={css.after}>
      <h2 className={css.title}>What happened</h2>
      <p className={css.story}>
        {shown?.outcome && <OutcomeMark outcome={shown.outcome} />}
        <span>
          {shown ? `${shown.words}.` : 'Nobody knows yet.'}
          {!shown?.isFinal && ` The peak of ${month} is only certain once the month is over.`}
          {before && ` ${shortDay(before.date)}: ${lowerFirst(before.words)}.`}
        </span>
      </p>
    </section>
  );
}

const lowerFirst = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);
