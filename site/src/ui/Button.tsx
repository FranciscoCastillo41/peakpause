import type { ReactNode } from 'react';
import css from './Button.module.css';

type Props = { children: ReactNode; onClick: () => void; primary?: boolean };

export function Button({ children, onClick, primary = false }: Props) {
  return (
    <button
      type="button"
      className={primary ? `${css.button} ${css.primary}` : css.button}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
