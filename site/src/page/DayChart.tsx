import { memo } from 'react';
import { hoursOn, type MonthHours } from '../data/hours.ts';
import type { CallDay, RaceDay } from '../data/record.ts';
import { useGlide } from '../ui/useGlide.ts';
import { clock, hours as fromTo, monthName, shortDay } from '../ui/words.ts';
import { Grid } from './Grid.tsx';
import css from './DayChart.module.css';
import { dayCurve } from './curve.ts';
import { dayFrame, fromNumbers, toNumbers, type DayFrame } from './dayFrame.ts';
import type { RaceMonth } from './evenings.ts';
import { pauseHours } from './policy.ts';
import { gigawatts, scaleBetween, share, type Scale } from './scale.ts';
import { pace } from './useReplay.ts';

type Props = {
  month: RaceMonth;
  day: CallDay;
  dayName: string;
  hours: MonthHours;
  pointed: RaceDay | null;
  revealed: boolean;
  paused: boolean;
  playing: boolean;
};

// Every day of the month on one scale, midnight to midnight, so a higher line is more demand.
export function DayChart(props: Props) {
  const { month, day, dayName, hours, pointed, revealed, paused, playing } = props;
  const target = toNumbers(dayFrame(month.days, day, hours));
  const frame = fromNumbers(useGlide(target, playing ? pace : undefined));
  const { low, high, start, range, forecast } = frame;
  const y = scaleBetween(low, high);
  const known = month.days.filter(({ date }) => revealed || date < day.date);
  const best = highestOf(known);
  const window = fromTo(day.start, pauseHours);
  return (
    <figure className={css.field}>
      <svg
        className={css.canvas}
        role="img"
        aria-label={`${dayName}'s demand by hour, highest around ${window}. ${describe(day, hours)}`}
      >
        <Grid low={low} high={high} />
        <svg
          viewBox={`0 ${-high} 24 ${high - low}`}
          preserveAspectRatio="none"
          width="100%"
          height="100%"
          className={css.lines}
        >
          {known.map((each) => (
            <Line
              key={each.date}
              day={each}
              actual={each.hours ?? hours[each.date]?.actual}
              look={lookOf(each, best, pointed)}
            />
          ))}
        </svg>
        <Range start={start} range={range} line={frame.line} y={y} />
        <Coming frame={frame} paused={paused} />
        {best && <Best day={best} y={y} early={day.start < 12} done={revealed} />}
        <Answer
          name={`${dayName}, ${window}`}
          note={`${gigawatts(range[0])} to ${gigawatts(range[2])} GW likely`}
          start={start}
          at={Math.min(y(range[2]), y(Math.max(...forecast)))}
          paused={paused}
        />
      </svg>
      <Times />
    </figure>
  );
}

function describe(day: CallDay, hours: MonthHours) {
  const [range] = hoursOn(hours, day.date).ahead;
  const likely = range ? `Likely ${gigawatts(range[0])} to ${gigawatts(range[2])} gigawatts. ` : '';
  const name = monthName(day.date);
  return day.monthHigh === null
    ? `${likely}First day of ${name}, so there is no high to beat yet.`
    : `${likely}${name}'s high so far is ${gigawatts(day.monthHigh)} gigawatts.`;
}

function lookOf(day: RaceDay, best: RaceDay | null, pointed: RaceDay | null) {
  if (day === pointed) return css.pointed;
  return day === best ? css.best : css.past;
}

function highestOf(days: RaceDay[]) {
  return days.reduce<RaceDay | null>(
    (best, day) => ((day.peak ?? 0) > (best?.peak ?? 0) ? day : best),
    null,
  );
}

type LineProps = { day: RaceDay; actual: number[] | undefined; look: string | undefined };

// The first live calls logged each past day's highest hour, not the whole day, so there it is a dot.
const Line = memo(function Line({ day: { highest, peak }, actual, look }: LineProps) {
  if (actual) return <path className={look} d={dayCurve(actual)} />;
  if (peak === null || highest === undefined || highest === null) return null;
  return <path className={`${look} ${css.dot}`} d={`M${highest + 0.5} ${-peak}h0`} />;
});

// Tomorrow's own line, amber over the hours to switch off.
function Coming({ frame, paused }: { frame: DayFrame; paused: boolean }) {
  const { low, high, start, forecast } = frame;
  const path = dayCurve(forecast);
  const part = (from: number, hours: number, look: string | undefined) => (
    <svg
      className={css.lines}
      x={share(from / 24)}
      width={share(hours / 24)}
      height="100%"
      viewBox={`${from} ${-high} ${hours} ${high - low}`}
      preserveAspectRatio="none"
    >
      <path className={look} d={path} />
    </svg>
  );
  return (
    <>
      {part(0, 24, css.coming)}
      {paused && part(start, pauseHours, css.call)}
    </>
  );
}

type RangeProps = { start: number; range: readonly number[]; line: number; y: Scale };

function Range({ start, range, line, y }: RangeProps) {
  const [low = 0, , high = 0] = range;
  const box = (from: number, to: number) => ({
    x: share(start / 24),
    width: share(pauseHours / 24),
    y: share(y(to)),
    height: share(Math.max(0, y(from) - y(to))),
  });
  const split = Math.min(high, Math.max(low, line));
  return (
    <>
      <rect className={css.likely} {...box(low, split)} />
      <rect className={css.above} {...box(split, high)} />
    </>
  );
}

type BestProps = { day: RaceDay; y: Scale; early: boolean; done: boolean };

function Best({ day, y, early, done }: BestProps) {
  if (day.peak === null) return null;
  const at = share(y(day.peak));
  return (
    <>
      <line className={css.line} x1="0" x2="100%" y1={at} y2={at} />
      <text
        className={css.record}
        x={early ? '100%' : 0}
        y={at}
        dy="-8"
        textAnchor={early ? 'end' : 'start'}
      >
        {done ? `${shortDay(day.date)}, the peak: ` : 'To beat: '}
        <tspan>{gigawatts(day.peak)} GW</tspan>
      </text>
    </>
  );
}

type AnswerProps = { name: string; note: string; start: number; at: number; paused: boolean };

function Answer({ name, note, start, at, paused }: AnswerProps) {
  const [x, anchor] = placeOf(start);
  return (
    <text className={css.answer} y={share(at)} textAnchor={anchor}>
      <tspan className={paused ? css.off : undefined} x={x} dy="-26">
        {name}
      </tspan>
      <tspan className={css.note} x={x} dy="17">
        {note}
      </tspan>
    </text>
  );
}

function placeOf(start: number) {
  if (start < 5) return [share(start / 24), 'start'] as const;
  if (start > 18) return [share((start + pauseHours) / 24), 'end'] as const;
  return [share((start + pauseHours / 2) / 24), 'middle'] as const;
}

function Times() {
  return (
    <svg className={css.times} aria-hidden="true">
      {[0, 6, 12, 18].map((hour) => (
        <text key={hour} x={share(hour / 24)} y="18">
          {clock(hour)}
        </text>
      ))}
    </svg>
  );
}
