import { ViewTransition } from 'react';
import type { Day } from '../data/record.ts';
import { clock, monthName, shortDay } from '../ui/words.ts';
import css from './MonthTile.module.css';
import { OutcomeShape } from './OutcomeMark.tsx';
import { outcomeWords, shouldPause, type MonthResult, type Outcome } from './policy.ts';

type Props = { result: MonthResult; costPerMwh: number; onOpen: (day: Day) => void };

export function MonthTile({ result: { month, outcome }, costPerMwh, onOpen }: Props) {
  const { peak, key } = month;
  const name = monthName(key).slice(0, 3);
  return (
    <button
      type="button"
      className={css.tile}
      onClick={() => onOpen(peak)}
      aria-label={`${name} ${key.slice(0, 4)}. ${outcomeWords[outcome]}. Peak ${shortDay(peak.date)} at ${clock(peak.highest)}.`}
    >
      <span className={css.name}>{name}</span>
      <ViewTransition name={key} default="none" share="small">
        <span className={css.frame}>
          <Spark days={month.days} peak={peak} outcome={outcome} costPerMwh={costPerMwh} />
        </span>
      </ViewTransition>
    </button>
  );
}

type SparkProps = { days: Day[]; peak: Day; outcome: Outcome; costPerMwh: number };

function Spark({ days, peak, outcome, costPerMwh }: SparkProps) {
  const low = Math.min(...days.map((day) => day.peak));
  const x = (index: number) => ((index + 0.5) / days.length) * 100;
  const y = (value: number) => 10 + ((peak.peak - value) / (peak.peak - low)) * 66;
  const path = days.map((day, index) => `${index ? 'L' : 'M'}${x(index)} ${y(day.peak)}`).join('');
  const off = days
    .map((day, index) =>
      shouldPause(day, costPerMwh) ? `M${x(index - 0.5)} 97H${x(index + 0.5)}` : '',
    )
    .join('');
  return (
    <svg className={css.spark} aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%">
        <path className={css.off} d={off} />
        <path className={css.path} d={path} />
      </svg>
      <svg x={`${x(days.indexOf(peak))}%`} y={`${y(peak.peak)}%`} overflow="visible">
        <OutcomeShape outcome={outcome} />
      </svg>
    </svg>
  );
}
