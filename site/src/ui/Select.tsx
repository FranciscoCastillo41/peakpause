import { Icon } from './Icon.tsx';
import css from './Select.module.css';

type Value = string | number;
type Props<Choice extends Value> = {
  label: string;
  value: Choice;
  options: readonly (readonly [Choice, string])[];
  onChange: (value: Choice) => void;
};

export function Select<Choice extends Value>({ label, value, options, onChange }: Props<Choice>) {
  return (
    <label className={css.field}>
      <span className={css.label}>{label}</span>
      <select
        className={css.select}
        value={value}
        onChange={({ target }) => {
          const chosen = options[target.selectedIndex];
          if (chosen) onChange(chosen[0]);
        }}
      >
        {options.map(([option, name]) => (
          <option key={option} value={option}>
            {name}
          </option>
        ))}
      </select>
      <Icon>
        <path d="M4.5 6.5L8 10l3.5-3.5" />
      </Icon>
    </label>
  );
}
