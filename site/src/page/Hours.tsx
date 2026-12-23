import type { DayHours } from '../data/hours.ts';
import type { Day } from '../data/record.ts';
import { Key } from '../ui/Key.tsx';
import { Section } from '../ui/Section.tsx';
import { useGlide } from '../ui/useGlide.ts';
import { clock, hours as fromTo, shortDay } from '../ui/words.ts';
import { Grid } from './Grid.tsx';
import css from './Hours.module.css';
import { pauseHours } from './policy.ts';
import { padded, scaleBetween, share } from './scale.ts';
import { pace } from './useReplay.ts';

export type PastDay = { day: Day; actual: number[] };
type Props = {
  start: number;
  dayName: string;
  forecast: DayHours['forecast'];
  paused: boolean;
  past: PastDay | null;
  playing: boolean;
};

export function Hours({ start, dayName, forecast, paused, past, playing }: Props) {
  const window = fromTo(start, pauseHours);
  const actualHours = past?.actual ?? forecast;
  const { low, high, from, line, actual } = useDrawnHours(start, forecast, actualHours, playing);
  const forecastKey = ['line', `${dayName}’s forecast, GW`] as const;
  const y = scaleBetween(low, high);
  const path = (values: number[]) =>
    values.map((value, hour) => `${hour ? 'L' : 'M'}${hour + 0.5} ${y(value)}`).join('');
  return (
    <Section
      title="Which hours"
      lead={past && `${shortDay(past.day.date)} was highest at ${clock(past.day.highest)}`}
    >
      <div className={css.field}>
        <svg
          className={css.canvas}
          role="img"
          aria-label={`${dayName}'s demand by hour, highest around ${window}.`}
        >
          <Grid low={low} high={high} y={y} />
          <rect
            className={css.window}
            x={share(from / 24)}
            width={share(pauseHours / 24)}
            height="100%"
            rx="6"
          />
          <text className={css.label} x={share((from + pauseHours / 2) / 24)} y="-8">
            {window}
          </text>
          <Line look={css.forecast} path={path(line)} from={0} to={24} />
          {past && <Line look={css.actual} path={path(actual)} from={0} to={24} />}
          {paused && <Line look={css.call} path={path(line)} from={from} to={from + pauseHours} />}
        </svg>
        <Times />
      </div>
      <Key entries={past ? [forecastKey, ['actual', shortDay(past.day.date)]] : [forecastKey]} />
    </Section>
  );
}

function useDrawnHours(start: number, forecast: number[], actual: number[], playing: boolean) {
  const span = padded([...forecast, ...actual], 0.12);
  const drawn = useGlide([...span, start, ...forecast, ...actual], playing ? pace : undefined);
  const [low = 0, high = 1, from = 0, ...lines] = drawn;
  const hours = lines.length / 2;
  return { low, high, from, line: lines.slice(0, hours), actual: lines.slice(hours) };
}

function Times() {
  return (
    <svg className={css.times} aria-hidden="true">
      {[0, 6, 12, 18].map((hour) => (
        <text key={hour} x={share(hour / 24)} y="16">
          {clock(hour)}
        </text>
      ))}
    </svg>
  );
}

type LineProps = { look: string | undefined; path: string; from: number; to: number };

function Line({ look, path, from, to }: LineProps) {
  return (
    <svg
      x={share(from / 24)}
      width={share((to - from) / 24)}
      height="100%"
      viewBox={`${from} 0 ${to - from} 1`}
      preserveAspectRatio="none"
    >
      <path className={look} d={path} />
    </svg>
  );
}
