import { useMemo, type ReactNode } from 'react';
import { hoursOn, type MonthHours, type Range } from '../data/hours.ts';
import type { CallDay, RaceDay } from '../data/record.ts';
import { useGlide } from '../ui/useGlide.ts';
import { monthName } from '../ui/words.ts';
import { Grid } from './Grid.tsx';
import css from './RaceChart.module.css';
import { RaceDays } from './RaceDays.tsx';
import { fromNumbers, raceFrame, raceSpan, toNumbers } from './raceFrame.ts';
import type { RaceMonth } from './evenings.ts';
import { gigawatts, scaleBetween, share, slotCenter } from './scale.ts';
import { pace } from './useReplay.ts';

type Props = {
  month: RaceMonth;
  day: CallDay;
  pointed: RaceDay | null;
  hours: MonthHours;
  revealed: boolean;
  playing: boolean;
};

export function RaceChart({ month, day, pointed, hours, revealed, playing }: Props) {
  const { days, key } = month;
  const count = days.length;
  const tomorrow = days.indexOf(day);
  // A replay keeps one scale for the whole month, so the line climbs instead of the chart sliding.
  const steady = useMemo(() => raceSpan(days, Object.values(hours)), [days, hours]);
  const moment = { days, tomorrow, hours: hoursOn(hours, day.date), revealed };
  const target = raceFrame(moment, playing ? steady : undefined);
  const drawn = useGlide(toNumbers(target), playing ? pace : undefined);
  const frame = useMemo(() => fromNumbers(drawn), [drawn]);
  const y = scaleBetween(frame.low, frame.high);
  const hasLine = day.monthHigh !== null && !revealed;
  return (
    <svg className={css.canvas} role="img" aria-label={summarize(day, monthName(key))}>
      <Slot className={css.tomorrow} index={frame.tomorrow} count={count} />
      <Grid low={frame.low} high={frame.high} line={hasLine ? frame.line : undefined} />
      {pointed && <Slot className={css.pointed} index={days.indexOf(pointed)} count={count} />}
      <RaceDays frame={frame} />
      {hasLine && (
        <ToBeat y={y(frame.line)} from={frame.settled / count}>
          {!playing && (
            <Reach range={target.days[tomorrow]} line={target.line} slot={tomorrow} count={count} />
          )}
        </ToBeat>
      )}
    </svg>
  );
}

const summarize = ({ monthHigh }: CallDay, name: string) =>
  monthHigh === null
    ? `First day of ${name}, so there is no high to beat yet.`
    : `${name}'s high so far is ${gigawatts(monthHigh)} gigawatts.`;

// The month's high, carried on over the days that could still pass it.
function ToBeat({ y, from, children }: { y: number; from: number; children: ReactNode }) {
  return (
    <>
      <line className={css.line} x1={share(from)} x2="100%" y1={share(y)} y2={share(y)} />
      {children}
    </>
  );
}

type ReachProps = { range: Range | undefined; line: number; slot: number; count: number };

// Says in words what a sliver of amber can't: how far over the month's high the day could go.
function Reach({ range, line, slot, count }: ReachProps) {
  if (!range) return null;
  const over = range[2] - line;
  const [x, anchor] = placeOver(slot, count);
  const canBeat = over >= 0.05;
  return (
    <text className={canBeat ? css.beats : css.short} x={x} y="0" dy="-8" textAnchor={anchor}>
      {canBeat
        ? `Could top ${gigawatts(line)} by ${gigawatts(over)} GW`
        : `Likely ${gigawatts(-over)} GW short`}
    </text>
  );
}

// Near either end of the month the words start or stop with the day's own column.
function placeOver(slot: number, count: number) {
  if (slot < count * 0.2) return [share(slot / count), 'start'] as const;
  if (slot > count * 0.8) return [share((slot + 1) / count), 'end'] as const;
  return [slotCenter(slot, count), 'middle'] as const;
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
