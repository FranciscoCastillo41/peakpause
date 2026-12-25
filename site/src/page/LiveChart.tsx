import type { LiveDay, LiveMonth } from '../data/liveMonths.ts';
import { Grid } from './Grid.tsx';
import css from './LiveChart.module.css';
import { OutcomeShape } from './OutcomeMark.tsx';
import { shouldPause, type Outcome } from './policy.ts';
import { padded, scaleBetween, share, slotCenter } from './scale.ts';

type Props = {
  month: LiveMonth;
  chosen: number;
  costPerMwh: number;
  outcome: Outcome | undefined;
};

type Look = 'none' | 'on' | 'off';
type Mark = { index: number; demand: number; look: Look; measured: boolean };

// Every day as high as its demand. The question is whether the highest one is amber.
export function LiveChart({ month, chosen, costPerMwh, outcome }: Props) {
  const count = month.peaks.length;
  const marks = marksOf(month, costPerMwh);
  const [low, high] = padded(
    marks.map(({ demand }) => demand),
    0.16,
  );
  const y = scaleBetween(low, high);
  const top = month.top && Number(month.top.date.slice(8)) - 1;
  const line = top === null ? undefined : (month.peaks[top] ?? undefined);
  return (
    <svg className={css.canvas} aria-hidden="true">
      <rect
        className={css.chosen}
        x={share(chosen / count)}
        width={share(1 / count)}
        height="100%"
        rx="6"
      />
      <Grid low={low} high={high} line={line} />
      {line !== undefined && (
        <line className={css.line} x1="0" x2="100%" y1={share(y(line))} y2={share(y(line))} />
      )}
      {marks.map(({ index, demand, look, measured }) => (
        <rect
          key={index}
          className={`${css[look]} ${measured ? '' : css.waiting}`}
          x={share((index + 0.14) / count)}
          width={share(0.72 / count)}
          y={share(y(demand))}
        />
      ))}
      {outcome && top !== null && line !== undefined && (
        <svg x={slotCenter(top, count)} y={share(y(line))} overflow="visible">
          <g className={css.outcome}>
            <OutcomeShape outcome={outcome} />
          </g>
        </svg>
      )}
    </svg>
  );
}

function marksOf({ peaks, days }: LiveMonth, costPerMwh: number): Mark[] {
  const byIndex = new Map(days.map((day) => [Number(day.date.slice(8)) - 1, day]));
  return peaks.flatMap((peak, index) => {
    const day = byIndex.get(index);
    const demand = peak ?? day?.call?.expected;
    if (demand === undefined) return [];
    return [{ index, demand, look: lookOf(day, costPerMwh), measured: peak !== null }];
  });
}

function lookOf(day: LiveDay | undefined, costPerMwh: number): Look {
  if (!day?.call) return 'none';
  return shouldPause(day.call, costPerMwh) ? 'off' : 'on';
}
