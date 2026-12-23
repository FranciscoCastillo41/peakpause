import css from './Grid.module.css';
import { roundValues, share, type Scale } from './scale.ts';

type Props = { low: number; high: number; y: Scale };

export function Grid({ low, high, y }: Props) {
  return roundValues(low, high).map((value) => (
    <g key={value} className={css.grid}>
      <line x1="0" x2="100%" y1={share(y(value))} y2={share(y(value))} />
      <text x="0" y={share(y(value))}>
        {value}
      </text>
    </g>
  ));
}
