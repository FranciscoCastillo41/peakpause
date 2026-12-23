import type { DayHours, Range } from '../data/hours.ts';
import type { Day } from '../data/record.ts';
import css from './RaceRanges.module.css';
import { share, type Scale } from './scale.ts';

type Props = { days: Day[]; hours: DayHours; tomorrow: number; line: number | null; y: Scale };

const sides = { settled: 0.28, tomorrow: 0.28, ahead: 0.36, later: 0 };

export function RaceRanges({ days, hours: { ahead, later }, tomorrow, line, y }: Props) {
  const end = tomorrow + ahead.length;
  const yesterday = days[tomorrow - 1]?.peak;
  const bars: BarShape[] = [
    ...(later ? [{ range: later, from: end, to: days.length, kind: 'later' as const }] : []),
    // Yesterday's bar stays for a moment, shrinking onto what happened.
    ...(yesterday === undefined
      ? []
      : [
          {
            range: [yesterday, yesterday, yesterday] as const,
            from: tomorrow - 1,
            to: tomorrow,
            kind: 'settled' as const,
          },
        ]),
    ...ahead.map((range, index) => ({
      range,
      from: tomorrow + index,
      to: tomorrow + index + 1,
      kind: index ? ('ahead' as const) : ('tomorrow' as const),
    })),
  ];
  return bars.map((bar) => (
    <Bar
      key={bar.kind === 'later' ? 'later' : bar.from}
      {...bar}
      line={line}
      y={y}
      slot={1 / days.length}
    />
  ));
}

type BarShape = { range: Range; from: number; to: number; kind: keyof typeof sides };
type BarProps = BarShape & { line: number | null; y: Scale; slot: number };

function Bar({ range: [low, middle, high], from, to, kind, line, y, slot }: BarProps) {
  const side = sides[kind];
  const across = { x: share((from + side) * slot), width: share((to - from - side * 2) * slot) };
  const top = y(high);
  const beats = line === null ? high : Math.min(high, Math.max(line, low));
  return (
    <g className={css[kind]}>
      <rect className={css.range} {...across} y={share(top)} height={share(y(low) - top)} rx="4" />
      <rect className={css.over} {...across} y={share(top)} height={share(y(beats) - top)} rx="4" />
      {kind !== 'later' && (
        <rect className={css.middle} {...across} y={share(y(middle))} height="2" />
      )}
    </g>
  );
}
