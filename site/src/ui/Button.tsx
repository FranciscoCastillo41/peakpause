import type { ReactNode } from 'react';
import css from './Button.module.css';

type Props = {
  children: ReactNode;
  onPress?: () => void;
  submits?: boolean;
  quiet?: boolean;
};

export function Button({ children, onPress, submits = false, quiet = false }: Props) {
  return (
    <button
      type={submits ? 'submit' : 'button'}
      className={quiet ? `${css.button} ${css.quiet}` : css.button}
      onClick={onPress}
    >
      {children}
    </button>
  );
}
