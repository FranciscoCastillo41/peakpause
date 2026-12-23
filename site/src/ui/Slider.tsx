import css from './Slider.module.css';
import { useDrag } from './useDrag.ts';

type Props = {
  label: string;
  text: string;
  value: number;
  min: number;
  max: number;
  step: number;
  mark?: number | undefined;
  onChange: (value: number) => void;
};

export function Slider({ label, text, mark, onChange, ...range }: Props) {
  const { min, max, step, value } = range;
  const along = (at: number) => `${((at - min) / (max - min)) * 100}%`;
  const drag = useDrag((part) => onChange(min + Math.round((part * (max - min)) / step) * step));
  return (
    <div className={css.rail} {...drag}>
      <svg className={css.track} aria-hidden="true">
        <line x1="0" x2="100%" y1="50%" y2="50%" />
        <line className={css.filled} x1="0" x2={along(value)} y1="50%" y2="50%" />
        {mark !== undefined && mark > min && mark < max && (
          <svg className={css.mark} x={along(mark)} y="50%">
            <line y1="-6" y2="6" />
          </svg>
        )}
        <circle className={css.thumb} cx={along(value)} cy="50%" />
      </svg>
      <input
        className={css.input}
        type="range"
        aria-label={label}
        {...range}
        aria-valuetext={text}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}
