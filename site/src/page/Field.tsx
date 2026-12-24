import { memo } from 'react';
import type { Month } from '../data/record.ts';
import { useDrag } from '../ui/useDrag.ts';
import css from './Field.module.css';
import { OutcomeShape } from './OutcomeMark.tsx';
import { shouldPause, type MonthResult } from './policy.ts';
import { share } from './scale.ts';

const mostDays = 31;
const row = 10;
const height = mostDays * row;

type Props = {
  results: MonthResult[];
  chosen: number;
  words: string;
  costPerMwh: number;
  onChoose: (index: number) => void;
};

// One square for every day. Time runs left to right by month and down by day.
export function Field({ results, chosen, words, costPerMwh, onChoose }: Props) {
  const count = results.length;
  const at = (part: number) => Math.min(count - 1, Math.max(0, Math.floor(part * count)));
  const drag = useDrag(
    (part) => onChoose(at(part)),
    (part) => part !== null && onChoose(at(part)),
  );
  return (
    <div className={css.field}>
      <Years results={results} />
      <div className={css.plot} {...drag}>
        <svg className={css.canvas} aria-hidden="true">
          <rect
            className={css.chosen}
            x={share(chosen / count)}
            width={share(1 / count)}
            height="100%"
            rx="4"
          />
          <svg
            viewBox={`0 0 ${count} ${height}`}
            preserveAspectRatio="none"
            width="100%"
            height="100%"
          >
            {results.map(({ month }, index) => (
              <Column key={month.key} index={index} month={month} costPerMwh={costPerMwh} />
            ))}
          </svg>
          {results.map(({ month, outcome }, index) => (
            <svg
              key={month.key}
              x={share((index + 0.5) / count)}
              y={(month.peak.dayOfMonth - 0.5) * row}
              overflow="visible"
              className={css.peak}
            >
              <OutcomeShape outcome={outcome} />
            </svg>
          ))}
        </svg>
        <input
          type="range"
          className={css.picker}
          aria-label="Month"
          aria-valuetext={words}
          min={0}
          max={count - 1}
          value={chosen}
          onChange={(event) => onChoose(Number(event.target.value))}
        />
      </div>
      <Days />
    </div>
  );
}

type ColumnProps = { index: number; month: Month; costPerMwh: number };

const Column = memo(function Column({ index, month: { days }, costPerMwh }: ColumnProps) {
  const squares = (off: boolean) =>
    days
      .filter((day) => shouldPause(day, costPerMwh) === off)
      .map(({ dayOfMonth }) => `M${index + 0.1} ${(dayOfMonth - 0.5) * row}h0.8`)
      .join('');
  return (
    <>
      <path className={css.on} d={squares(false)} />
      <path className={css.off} d={squares(true)} />
    </>
  );
});

function Years({ results }: { results: MonthResult[] }) {
  const firsts = results.flatMap(({ month }, index) => {
    const year = month.key.slice(0, 4);
    return results[index - 1]?.month.key.startsWith(year) ? [] : [[year, index] as const];
  });
  return (
    <svg className={css.years} aria-hidden="true">
      {firsts.map(([year, index]) => (
        <text key={year} x={share(index / results.length)} y="12">
          {year}
        </text>
      ))}
    </svg>
  );
}

function Days() {
  return (
    <svg className={css.days} aria-hidden="true">
      {[1, 10, 20, 31].map((day) => (
        <text key={day} y={(day - 0.5) * row}>
          {day}
        </text>
      ))}
    </svg>
  );
}
