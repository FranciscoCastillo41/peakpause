import type { ReactNode } from 'react';
import css from './Evidence.module.css';

const kinds = { backtest: 'Backtest', live: 'Live record', example: 'Made-up example' };

type Props = { kind: keyof typeof kinds; note: string; children: ReactNode };

export function Evidence({ kind, note, children }: Props) {
  return (
    <figure className={css.evidence} data-evidence={kind}>
      <figcaption className={css.label}>
        <span className={css.kind}>{kinds[kind]}</span> · {note}
      </figcaption>
      {children}
    </figure>
  );
}
