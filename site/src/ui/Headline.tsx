import type { ReactNode } from 'react';
import css from './Headline.module.css';

export function Headline({ children, then }: { children: ReactNode; then: ReactNode }) {
  return (
    <h1 className={css.headline}>
      {children}
      <span className={css.then}>{then}</span>
    </h1>
  );
}
