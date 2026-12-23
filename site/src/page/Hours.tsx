import type { DayHours } from '../data/hours.ts';
import type { Day } from '../data/record.ts';
import { Section } from '../ui/Section.tsx';
import { clock, hours as fromTo, shortDay } from '../ui/words.ts';
import css from './Hours.module.css';
import { pauseHours } from './policy.ts';
import { share } from './scale.ts';

type PastDay = { day: Day; actual: number[] };
type Props = {
  start: number;
  forecast: DayHours['forecast'];
  paused: boolean;
  past: PastDay | null;
};

export function Hours({ start, forecast, paused, past }: Props) {
  const window = fromTo(start, pauseHours);
  const call = paused
    ? `Demand should be highest from ${window}.`
    : `If you had to pick, ${window}.`;
  const drawn = [...forecast, ...(past?.actual ?? [])];
  const [low, high] = [Math.min(...drawn), Math.max(...drawn)];
  const path = (values: number[]) =>
    values
      .map((value, hour) => `${hour ? 'L' : 'M'}${hour + 0.5} ${(high - value) / (high - low)}`)
      .join('');
  return (
    <Section
      title="Which hours"
      lead={past ? `${shortDay(past.day.date)} was highest at ${clock(past.day.highest)}.` : call}
    >
      <svg
        className={css.canvas}
        role="img"
        aria-label={`Tomorrow's demand by hour, highest around ${window}.`}
      >
        <rect
          className={paused ? css.window : css.quiet}
          x={share(start / 24)}
          width={share(pauseHours / 24)}
          height="100%"
          rx="4"
        />
        <svg
          y="8%"
          viewBox="0 0 24 1"
          preserveAspectRatio="none"
          width="100%"
          height="84%"
          overflow="visible"
        >
          <path className={css.forecast} d={path(forecast)} />
          {past && <path className={css.actual} d={path(past.actual)} />}
        </svg>
      </svg>
      <div className={css.times} aria-hidden="true">
        <span>Midnight</span>
        <span>Noon</span>
        <span>Midnight</span>
      </div>
      <p className={css.key}>
        <span className={css.forecastKey}>Tomorrow&rsquo;s forecast</span>
        {past && <span className={css.actualKey}>{shortDay(past.day.date)}</span>}
      </p>
    </Section>
  );
}
