import type { ReactNode } from 'react';
import css from './Headline.module.css';

export function Headline({ children, then }: { children: ReactNode; then: ReactNode }) {
  return (
    <div>
      <h1 className={css.headline}>{children}</h1>
      <p className={css.then}>{then}</p>
    </div>
  );
}
