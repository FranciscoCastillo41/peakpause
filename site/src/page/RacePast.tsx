import type { Day } from '../data/record.ts';
import css from './RacePast.module.css';
import { share, slotCenter, type Scale } from './scale.ts';

type Props = { days: Day[]; count: number; y: Scale; final: boolean };

const highAfter = ({ peak, monthHigh }: Day) => Math.max(peak, monthHigh ?? 0);

export function RacePast({ days, count, y, final }: Props) {
  const steps = days.map((day, index) => {
    const x = ((index + 0.5) / count) * 100;
    return `${index ? 'H' : 'M'}${x}${index ? 'V' : ' '}${y(highAfter(day)) * 100}`;
  });
  return (
    <>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%">
        <path className={css.beaten} d={steps.join('')} />
      </svg>
      {days.map((day, index) => (
        <line
          key={day.date}
          className={css.stem}
          x1={slotCenter(index, count)}
          x2={slotCenter(index, count)}
          y1={share(y(highAfter(day)))}
          y2={share(y(day.peak))}
        />
      ))}
      {days.map((day, index) => (
        <circle
          key={day.date}
          {...dot(day, final)}
          cx={slotCenter(index, count)}
          cy={share(y(day.peak))}
        />
      ))}
    </>
  );
}

function dot({ peak, monthHigh, isPeak }: Day, final: boolean) {
  if (final && isPeak) return { className: css.final, r: 5 };
  if (peak > (monthHigh ?? 0)) return { className: css.record, r: 3 };
  return { className: css.dot, r: 2 };
}
