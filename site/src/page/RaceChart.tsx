import { useMemo } from 'react';
import { hoursOn, type MonthHours } from '../data/hours.ts';
import type { CallDay, RaceDay } from '../data/record.ts';
import { useGlide } from '../ui/useGlide.ts';
import { monthName } from '../ui/words.ts';
import { Grid } from './Grid.tsx';
import css from './RaceChart.module.css';
import { RaceDays } from './RaceDays.tsx';
import { RaceLabels } from './RaceLabels.tsx';
import { fromNumbers, raceFrame, raceSpan, toNumbers } from './raceFrame.ts';
import type { RaceMonth } from './evenings.ts';
import { gigawatts, scaleBetween, share } from './scale.ts';
import { pace } from './useReplay.ts';

type Props = {
  month: RaceMonth;
  day: CallDay;
  dayName: string;
  pointed: RaceDay | null;
  hours: MonthHours;
  revealed: boolean;
  playing: boolean;
};

export function RaceChart({ month, day, dayName, pointed, hours, revealed, playing }: Props) {
  const { days, key } = month;
  const count = days.length;
  const tomorrow = days.indexOf(day);
  // A replay keeps one scale for the whole month, so the line climbs instead of the chart sliding.
  const steady = useMemo(() => raceSpan(days, Object.values(hours)), [days, hours]);
  const moment = { days, tomorrow, hours: hoursOn(hours, day.date), revealed };
  const target = toNumbers(raceFrame(moment, playing ? steady : undefined));
  const drawn = useGlide(target, playing ? pace : undefined);
  const frame = useMemo(() => fromNumbers(drawn), [drawn]);
  const y = scaleBetween(frame.low, frame.high);
  const name = monthName(key);
  const summary =
    day.monthHigh === null
      ? `First day of ${name}, so there is no high to beat yet.`
      : `${name}'s high so far is ${gigawatts(day.monthHigh)} gigawatts.`;
  return (
    <svg className={css.canvas} role="img" aria-label={summary}>
      <Grid low={frame.low} high={frame.high} />
      <Slot className={css.tomorrow} index={frame.tomorrow} count={count} />
      {pointed && <Slot className={css.pointed} index={days.indexOf(pointed)} count={count} />}
      <RaceDays frame={frame} />
      {day.monthHigh !== null && !revealed && (
        <line
          className={css.line}
          x1={share(Math.max(0, frame.settled - 0.5) / count)}
          x2="100%"
          y1={share(y(frame.line))}
          y2={share(y(frame.line))}
        />
      )}
      <RaceLabels
        frame={frame}
        y={y}
        month={month}
        day={day}
        dayName={dayName}
        revealed={revealed}
      />
    </svg>
  );
}

type SlotProps = { className: string | undefined; index: number; count: number };

function Slot({ index, count, className }: SlotProps) {
  return (
    <rect
      className={className}
      x={share(index / count)}
      width={share(1 / count)}
      height="100%"
      rx="6"
    />
  );
}
