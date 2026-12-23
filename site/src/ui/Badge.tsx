import css from './Badge.module.css';

export function Badge({ children, strong = false }: { children: string; strong?: boolean }) {
  return <span className={strong ? `${css.badge} ${css.strong}` : css.badge}>{children}</span>;
}
