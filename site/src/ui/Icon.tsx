import type { ReactNode } from 'react';
import css from './Icon.module.css';

export function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 16 16" className={css.icon} aria-hidden="true">
      {children}
    </svg>
  );
}
