import css from './Badge.module.css';

export function Badge({ children }: { children: string }) {
  return <span className={css.badge}>{children}</span>;
}
