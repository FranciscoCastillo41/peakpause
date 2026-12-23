import type { ReactNode } from 'react';
import css from './Section.module.css';

type Props = { title: string; lead?: ReactNode; children?: ReactNode };

export function Section({ title, lead, children }: Props) {
  return (
    <section className={css.section}>
      <header className={css.header}>
        <h2 className={css.title}>{title}</h2>
        {lead && <p className={css.lead}>{lead}</p>}
      </header>
      {children}
    </section>
  );
}
