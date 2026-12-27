import type { ReactNode } from 'react';
import { share } from '../page/scale.ts';
import css from './PriceChart.module.css';
import type { Endings as Ends } from './endings.ts';
import type { Span } from './spans.ts';
import { duration } from './words.ts';

type Props = {
  endings: Ends | 'too few';
  view: Span;
  x: (time: number) => number;
};

const spacing = 10;
// The last dots stand for everything later, so the ones before them need room of their own.
const room = 600;

export function Endings({ endings, view, x }: Props) {
  if (endings === 'too few')
    return <Words row={1}>Too few past jumps lasted this long to compare</Words>;
  const { above, ends, half, total } = endings;
  const placed = ends.map((end) => (end > view.to - room ? view.to : end));
  const later = placed.filter((end) => end === view.to).length;
  const dots = placed.map((end, index) => ({ end, height: index - placed.indexOf(end) }));
  return (
    <>
      <Words row={1} strong>
        <tspan className={css.roomy}>Of past jumps this long, half</tspan>
        <tspan className={css.tight}>Half</tspan> ended within
        <tspan className={css.roomy}> another</tspan> {duration(half)}
      </Words>
      <Words row={2}>
        Each dot is 1 in 20
        <tspan className={css.roomy}>
          {' '}
          of {total.toLocaleString('en-US')} jumps above ${above} since 2025
        </tspan>
      </Words>
      {dots.map(({ end, height }) => (
        <circle
          key={`${end} ${height}`}
          className={css.ending}
          cx={share(x(end))}
          cy="100%"
          transform={`translate(${end === view.to ? -spacing / 2 : 0} ${-8 - spacing * height})`}
        />
      ))}
      {later > 0 && (
        <text className={css.halo} x="100%" y="100%" dy={-12 - spacing * later} textAnchor="end">
          3 h or more
        </text>
      )}
    </>
  );
}

type WordsProps = { row: number; strong?: boolean; children: ReactNode };

const Words = ({ row, strong = false, children }: WordsProps) => (
  <text
    className={strong ? `${css.halo} ${css.strong}` : css.halo}
    x="100%"
    y={row * 17}
    textAnchor="end"
  >
    {children}
  </text>
);
