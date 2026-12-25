import type { ReactNode } from 'react';
import css from './Plot.module.css';
import { useDrag } from './useDrag.ts';

type Props = {
  label: string;
  text: string;
  count: number;
  chosen: number;
  // What the first column is called, for people who hear the number instead of seeing the chart.
  first?: number;
  onChoose: (index: number) => void;
  onPoint?: (index: number | null) => void;
  children: ReactNode;
};

// A chart of equal columns that is also a slider: a click, a finger or an arrow key picks a column.
export function Plot(props: Props) {
  const { label, text, count, chosen, first = 0, onChoose, onPoint, children } = props;
  const at = (part: number) => Math.min(count - 1, Math.max(0, Math.floor(part * count)));
  const drag = useDrag(
    (part) => onChoose(at(part)),
    (part) => onPoint?.(part === null ? null : at(part)),
  );
  return (
    <div className={css.plot} {...drag}>
      {children}
      <input
        type="range"
        className={css.picker}
        aria-label={label}
        aria-valuetext={text}
        min={first}
        max={first + count - 1}
        value={first + chosen}
        onChange={(event) => onChoose(Number(event.target.value) - first)}
      />
    </div>
  );
}
