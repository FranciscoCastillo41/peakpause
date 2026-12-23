import type { ReactNode } from 'react';
import css from './Rows.module.css';

export function Rows({ children }: { children: ReactNode }) {
  return <dl className={css.rows}>{children}</dl>;
}

type RowProps = { name: string; note?: ReactNode; value: string; children: ReactNode };

export function Row({ name, note, value, children }: RowProps) {
  return (
    <div className={css.row}>
      <dt>{name}</dt>
      <dd className={css.drawing}>{children}</dd>
      <dd className={css.value}>{value}</dd>
      {note && <dd className={css.note}>{note}</dd>}
    </div>
  );
}
