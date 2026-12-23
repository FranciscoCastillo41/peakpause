import type { DayHours } from '../data/hours.ts';
import type { Day } from '../data/record.ts';
import css from './RaceLabels.module.css';
import { gigawatts, share, slotCenter, type Scale } from './scale.ts';

type Props = {
  days: Day[];
  tomorrow: number;
  hours: DayHours;
  line: number | null;
  y: Scale;
  name: string;
};

export function RaceLabels({ days, tomorrow, hours, line, y, name }: Props) {
  const count = days.length;
  const left = count - tomorrow - hours.ahead.length;
  return (
    <>
      {line !== null && <ToBeat line={line} tomorrow={tomorrow} count={count} y={y} />}
      <Hints days={days.slice(0, tomorrow)} count={count} y={y} />
      <text
        className={css.marker}
        x={slotCenter(tomorrow, count)}
        y="-10"
        textAnchor={anchorAt(tomorrow, count)}
      >
        Tomorrow
      </text>
      {hours.later && left > 1 && (
        <text
          className={left < 8 ? `${css.rest} ${css.minor}` : css.rest}
          x="100%"
          y={share(y(hours.later[2]))}
          dy="-8"
          textAnchor="end"
        >
          Rest of {name}
        </text>
      )}
    </>
  );
}

function anchorAt(index: number, count: number) {
  if (index === 0) return 'start';
  return index === count - 1 ? 'end' : 'middle';
}

type ToBeatProps = { line: number; tomorrow: number; count: number; y: Scale };

function ToBeat({ line, tomorrow, count, y }: ToBeatProps) {
  const early = tomorrow / count < 0.25;
  return (
    <text
      className={css.beat}
      x={early ? 0 : share(tomorrow / count)}
      y={share(y(line))}
      dx={early ? 0 : -12}
      dy="-10"
      textAnchor={early ? 'start' : 'end'}
    >
      {gigawatts(line)} GW to beat
    </text>
  );
}

function Hints({ days, count, y }: { days: Day[]; count: number; y: Scale }) {
  const high = longestHeldHigh(days);
  const low = deepestDrop(days, y);
  return (
    <>
      {high && high.held / count > 0.12 && (
        <text
          className={css.hint}
          x={slotCenter(high.index, count)}
          y={share(y(high.peak))}
          dy="-10"
        >
          New high
        </text>
      )}
      {low && low.drop > 0.08 && (
        <text
          className={css.hint}
          x={slotCenter(low.index, count)}
          y={share(y(low.peak))}
          dy="18"
          textAnchor={low.index / count < 0.1 ? 'start' : 'middle'}
        >
          Fell short
        </text>
      )}
    </>
  );
}

// The first high needs no label, and the current one already says what there is to beat.
function longestHeldHigh(days: Day[]) {
  const highs = days.flatMap(({ peak, monthHigh }, index) =>
    peak > (monthHigh ?? 0) ? [{ index, peak }] : [],
  );
  return highs
    .slice(1, -1)
    .map((high, at) => ({ ...high, held: (highs[at + 2]?.index ?? high.index) - high.index }))
    .toSorted((a, b) => b.held - a.held)[0];
}

const deepestDrop = (days: Day[], y: Scale) =>
  days
    .map(({ peak, monthHigh }, index) => ({ index, peak, drop: y(peak) - y(monthHigh ?? peak) }))
    .toSorted((a, b) => b.drop - a.drop)[0];
