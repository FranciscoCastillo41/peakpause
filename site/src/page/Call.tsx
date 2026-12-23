import type { CallDay } from '../data/record.ts';
import { Headline } from '../ui/Headline.tsx';
import { hours, monthName } from '../ui/words.ts';
import css from './Call.module.css';
import { pauseHours } from './policy.ts';

type Props = { day: CallDay; when: 'today' | 'tomorrow'; paused: boolean };

export function Call({ day, when, paused }: Props) {
  const chances = paused ? 'It could be' : 'It’s unlikely to be';
  return (
    <header className={css.call}>
      <Headline then={`${chances} the Texas grid’s busiest day of ${monthName(day.date)}.`}>
        {paused ? (
          <>
            Switch off {when}, <span className={css.hours}>{hours(day.start, pauseHours)}</span>.
          </>
        ) : (
          `Keep running ${when}.`
        )}
      </Headline>
      <p className={css.stake}>
        Texas will bill large power users for what they use in each month&rsquo;s busiest half-hour.
        Be off then, and you pay less.
      </p>
    </header>
  );
}
