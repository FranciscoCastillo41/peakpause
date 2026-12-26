import type { ReactNode } from 'react';
import css from './Button.module.css';
import { Icon } from './Icon.tsx';
import { Keycap } from './Keycap.tsx';

type Props = {
  children: ReactNode;
  onPress?: () => void;
  submits?: boolean;
  look?: 'quiet' | 'strong';
  disabled?: boolean;
  icon?: ReactNode;
  shortcut?: string;
};

export function Button({
  children,
  onPress,
  submits = false,
  look,
  disabled = false,
  icon,
  shortcut,
}: Props) {
  return (
    <button
      type={submits ? 'submit' : 'button'}
      className={look ? `${css.button} ${css[look]}` : css.button}
      disabled={disabled}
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
