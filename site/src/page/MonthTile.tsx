import { ViewTransition } from 'react';
import type { Day } from '../data/record.ts';
import { clock, monthName, shortDay } from '../ui/words.ts';
import css from './MonthTile.module.css';
import { shouldPause, type MonthResult, type Outcome } from './policy.ts';

type Props = { result: MonthResult; costPerMwh: number; onOpen: (day: Day) => void };

const misses: { [outcome in Outcome]: string } = {
  caught: '',
  ran: 'said run',
  wrongHours: 'wrong hours',
};

export function MonthTile({ result: { month, outcome }, costPerMwh, onOpen }: Props) {
  const { peak, key } = month;
  const name = monthName(key).slice(0, 3);
  const miss = misses[outcome];
  const verdict = miss ? 'Missed' : 'Caught';
  return (
    <button
      type="button"
      className={css.tile}
      onClick={() => onOpen(peak)}
      aria-label={`${name} ${miss} ${key.slice(0, 4)}. ${verdict}. Peak ${shortDay(peak.date)} at ${clock(peak.highest)}.`}
    >
      <span className={css.name}>{name}</span>{' '}
      <ViewTransition name={key} default="none" share="small">
        <span className={css.frame}>
          <Spark days={month.days} peak={peak} outcome={outcome} costPerMwh={costPerMwh} />
        </span>
      </ViewTransition>
      <span className={css.outcome}>{miss}</span>
    </button>
  );
}

type SparkProps = { days: Day[]; peak: Day; outcome: Outcome; costPerMwh: number };

function Spark({ days, peak, outcome, costPerMwh }: SparkProps) {
  const low = Math.min(...days.map((day) => day.peak));
  const x = (index: number) => ((index + 0.5) / days.length) * 100;
  const y = (value: number) => 12 + ((peak.peak - value) / (peak.peak - low)) * 80;
  const path = days.map((day, index) => `${index ? 'L' : 'M'}${x(index)} ${y(day.peak)}`).join('');
  const width = 100 / days.length;
  const off = days
    .map((day, index) =>
      shouldPause(day, costPerMwh) ? `M${index * width} 0h${width}v100h${-width}z` : '',
    )
    .join('');
  return (
    <svg className={css.spark} aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%">
        <path className={css.off} d={off} />
        <path className={css.path} d={path} />
      </svg>
      <svg x={`${x(days.indexOf(peak))}%`} y={`${y(peak.peak)}%`} overflow="visible">
        <Mark outcome={outcome} />
      </svg>
    </svg>
  );
}

function Mark({ outcome }: { outcome: Outcome }) {
  if (outcome === 'caught') return <circle className={css.caught} r="3" />;
  if (outcome === 'ran') return <path className={css.ran} d="M-3.5-3.5l7 7M3.5-3.5l-7 7" />;
  return <path className={css.wrong} d="M0-5L5.2 4H-5.2z" />;
}
