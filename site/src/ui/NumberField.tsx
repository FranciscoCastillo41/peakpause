import { useId, useState } from 'react';
import css from './NumberField.module.css';

type Props = { label: string; unit: string; min: number; max: number; initial: number };

export function NumberField({ label, unit, min, max, initial }: Props) {
  const id = useId();
  const [text, setText] = useState(String(initial));
  const value = Number(text);
  const valid = text.trim() !== '' && value >= min && value <= max;

  return (
    <div className={css.field}>
      <label className={css.label} htmlFor={id}>
        {label}
      </label>
      <div className={css.box}>
        <input
          id={id}
          className={css.input}
          inputMode="decimal"
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-invalid={!valid}
          aria-describedby={`${id}-unit ${id}-problem`}
        />
        <span className={css.unit} id={`${id}-unit`}>
          {unit}
        </span>
      </div>
      <output className={css.problem} id={`${id}-problem`} htmlFor={id}>
        {valid ? '' : `Enter a number from ${min} to ${max}.`}
      </output>
    </div>
  );
}
