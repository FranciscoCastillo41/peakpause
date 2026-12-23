import type { ReactNode } from 'react';
import css from './Button.module.css';
import { Icon } from './Icon.tsx';
import { Keycap } from './Keycap.tsx';

type Props = {
  children: ReactNode;
  onPress?: () => void;
  submits?: boolean;
  quiet?: boolean;
  icon?: ReactNode;
  shortcut?: string;
};

export function Button({
  children,
  onPress,
  submits = false,
  quiet = false,
  icon,
  shortcut,
}: Props) {
  return (
    <button
      type={submits ? 'submit' : 'button'}
      className={quiet ? `${css.button} ${css.quiet}` : css.button}
      onClick={onPress}
    >
      <span className={css.face}>
        {icon && <Icon>{icon}</Icon>}
        {children}
        {shortcut && <Keycap>{shortcut}</Keycap>}
      </span>
    </button>
  );
}
