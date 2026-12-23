import { useId } from 'react';
import css from './Slider.module.css';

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
  const id = useId();
  const along = (value: number) => `${((value - range.min) / (range.max - range.min)) * 100}%`;
  return (
    <div className={css.control}>
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{text}</output>
      <div className={css.rail}>
        <svg className={css.track} aria-hidden="true">
          <line x1="0" x2="100%" y1="50%" y2="50%" />
          <line className={css.filled} x1="0" x2={along(range.value)} y1="50%" y2="50%" />
          {mark !== undefined && mark > range.min && mark < range.max && (
            <line className={css.mark} x1={along(mark)} x2={along(mark)} y1="20%" y2="80%" />
          )}
        </svg>
        <input
          id={id}
          className={css.slider}
          type="range"
          {...range}
          aria-valuetext={text}
          onChange={(event) => onChange(Number(event.target.value))}
        />
      </div>
    </div>
  );
}
