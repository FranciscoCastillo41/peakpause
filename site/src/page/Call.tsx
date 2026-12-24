import type { CallDay } from '../data/record.ts';
import { Headline } from '../ui/Headline.tsx';
import { hours, monthName, percent } from '../ui/words.ts';
import css from './Call.module.css';
import { pauseHours } from './policy.ts';

type Props = { day: CallDay; when: 'today' | 'tomorrow'; paused: boolean };

export function Call({ day, when, paused }: Props) {
  const chance = day.chance < 0.01 ? 'less than a 1%' : `a ${percent(day.chance)}`;
  return (
    <header className={css.call}>
      <Headline
        then={
          <>
            There is {chance} chance it’s the Texas grid&rsquo;s busiest day of{' '}
            {monthName(day.date)}. Texas will bill large power users for what they use in each
            month&rsquo;s busiest half-hour. Be off then, and you pay less.
          </>
        }
      >
        {paused ? (
          <>
            Switch off {when}, <span className={css.hours}>{hours(day.start, pauseHours)}</span>
          </>
        ) : (
          `Keep running ${when}`
        )}
      </Headline>
    </header>
  );
}
