import { useMemo } from 'react';
import { hoursOn, type MonthHours } from '../data/hours.ts';
import type { Day, Month } from '../data/record.ts';
import { monthName } from '../ui/words.ts';
import css from './RaceChart.module.css';
import { RaceLabels } from './RaceLabels.tsx';
import { RacePast } from './RacePast.tsx';
import { RaceRanges } from './RaceRanges.tsx';
import { gigawatts, raceScale, share, slotCenter } from './scale.ts';

type Props = {
  month: Month;
  day: Day;
  pointed: Day | null;
  hours: MonthHours;
  revealed: boolean;
  playing: boolean;
};

export function RaceChart({ month, day, pointed, hours, revealed, playing }: Props) {
  const { days, key } = month;
  const count = days.length;
  const tomorrow = days.indexOf(day);
  const ranges = hoursOn(hours, day.date);
  // A replay keeps one scale for the whole month, so the line climbs instead of the chart sliding.
  const steady = useMemo(() => raceScale(days, Object.values(hours)), [days, hours]);
  const y = playing ? steady : raceScale(days, [ranges]);
  const line = day.monthHigh;
  const name = monthName(key);
  const summary =
    line === null
      ? `First day of ${name}, so there is no high to beat yet.`
      : `${name}'s high so far is ${gigawatts(line)} gigawatts.`;
  return (
    <svg className={css.canvas} role="img" aria-label={summary}>
      <Slot className={css.tomorrow} index={tomorrow} count={count} />
      {pointed && pointed !== day && (
        <Slot className={css.pointed} index={days.indexOf(pointed)} count={count} />
      )}
      {line !== null && (
        <line
          className={css.line}
          x1={slotCenter(tomorrow - 1, count)}
          x2="100%"
          y1={share(y(line))}
          y2={share(y(line))}
        />
      )}
      <RaceRanges days={days} hours={ranges} tomorrow={tomorrow} line={line} y={y} />
      <RacePast
        days={revealed ? days : days.slice(0, tomorrow)}
        count={count}
        y={y}
        final={revealed}
      />
      <RaceLabels days={days} hours={ranges} tomorrow={tomorrow} line={line} y={y} name={name} />
    </svg>
  );
}

function Slot({
  index,
  count,
  ...look
}: {
  className: string | undefined;
  index: number;
  count: number;
}) {
  return <rect {...look} x={share(index / count)} width={share(1 / count)} height="100%" rx="6" />;
}
