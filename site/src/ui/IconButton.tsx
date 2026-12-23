import type { ReactNode } from 'react';
import css from './IconButton.module.css';

type Props = { label: string; onPress: () => void; disabled?: boolean; children: ReactNode };

export function IconButton({ label, onPress, disabled = false, children }: Props) {
  return (
    <button
      type="button"
      className={css.button}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onPress}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        {children}
      </svg>
    </button>
  );
}
