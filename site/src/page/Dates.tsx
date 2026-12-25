import css from './Dates.module.css';
import { slotCenter } from './scale.ts';

export function Dates({ count, chosen }: { count: number; chosen: number }) {
  const look = (index: number) => {
    if (index === chosen) return css.chosen;
    const crowded = Math.abs(index - chosen) < 3;
    return index % 7 === 0 && !crowded ? undefined : css.minor;
  };
  return (
    <svg className={css.dates} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <text key={index} x={slotCenter(index, count)} y="16" className={look(index)}>
          {index + 1}
        </text>
      ))}
    </svg>
  );
}
