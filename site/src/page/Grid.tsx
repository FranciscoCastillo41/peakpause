import { memo } from 'react';
import css from './Grid.module.css';
import { gigawatts, roundValues, scaleBetween, share } from './scale.ts';

type Props = { low: number; high: number; line?: number | undefined };

// How close to the line's own label, as a share of the height, a round number would touch it.
const labelRoom = 0.1;

export const Grid = memo(function Grid({ low, high, line }: Props) {
  const y = scaleBetween(low, high);
  const touches = (value: number) => line !== undefined && Math.abs(y(value) - y(line)) < labelRoom;
  return (
    <g className={css.grid}>
      {roundValues(low, high).map((value) => (
        <g key={value}>
          <line x1="0" x2="100%" y1={share(y(value))} y2={share(y(value))} />
          {!touches(value) && (
            <text x="0" y={share(y(value))}>
              {value}
            </text>
          )}
        </g>
      ))}
      {line !== undefined && (
        <text className={css.line} x="0" y={share(y(line))}>
          {gigawatts(line)}
        </text>
      )}
    </g>
  );
});
