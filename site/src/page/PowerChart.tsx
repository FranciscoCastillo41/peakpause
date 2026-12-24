import type { MachineDay } from '../data/machine.ts';
import { fromTo, timeOf } from '../ui/words.ts';
import css from './DayChart.module.css';
import { Grid } from './Grid.tsx';
import { share } from './scale.ts';

const minute = 60_000;
const hour = 60 * minute;

export function PowerChart({ day }: { day: MachineDay }) {
  const { power, opens, closes, result } = day;
  if (!power || !opens || !closes)
    return (
      <figure className={`${css.field} ${css.empty}`}>
        {result === 'no_report'
          ? 'Nothing to draw until the report arrives.'
          : 'Power is only published around a pause.'}
      </figure>
    );
  const { from, watts } = power;
  const high = Math.max(1, ...watts.map((value) => value ?? 0)) * 1.12;
  const begun = Date.parse(from);
  const at = (time: number) => (time - begun) / (watts.length * minute);
  const [left, right] = [at(Date.parse(opens)), at(Date.parse(closes))];
  const pause = fromTo(opens, closes);
  return (
    <figure className={css.field}>
      <svg
        className={css.canvas}
        role="img"
        aria-label={`The Mac’s GPU power by minute, with the pause from ${pause}.`}
      >
        <Grid low={0} high={high} />
        <rect className={css.above} x={share(left)} width={share(right - left)} height="100%" />
        <svg
          viewBox={`0 ${-high} ${watts.length} ${high}`}
          preserveAspectRatio="none"
          width="100%"
          height="100%"
          className={`${css.lines} ${css.whole}`}
        >
          <path className={css.power} d={powerLine(watts)} />
        </svg>
        <text className={css.answer} x={share((left + right) / 2)} y="0" textAnchor="middle">
          <tspan className={css.off} dy="-10">
            Pause, {pause}
          </tspan>
        </text>
        <text className={css.unit} y="0" dy="-10">
          GPU watts
        </text>
      </svg>
      <svg className={css.times} aria-hidden="true">
        {ticksOf(begun, watts.length, [opens, closes]).map((time) => (
          <text key={time} x={share(at(time))} y="18" textAnchor="middle">
            {timeOf(new Date(time).toISOString())}
          </text>
        ))}
      </svg>
    </figure>
  );
}

// A minute without a reading breaks the line.
function powerLine(watts: (number | null)[]) {
  return watts
    .map((value, index) => {
      if (value === null) return '';
      const isStart = (watts[index - 1] ?? null) === null;
      return `${isStart ? 'M' : 'L'}${index + 0.5} ${-value}${isStart ? 'h0' : ''}`;
    })
    .join('');
}

function ticksOf(begun: number, minutes: number, window: [string, string]) {
  if (minutes < 120) return window.map((time) => Date.parse(time));
  const first = Math.ceil((begun + 1) / hour) * hour;
  const count = Math.ceil((begun + minutes * minute - first) / hour);
  return Array.from({ length: count }, (_, index) => first + index * hour);
}
