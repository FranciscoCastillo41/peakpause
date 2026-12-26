import { Keycap } from './Keycap.tsx';
import css from './Switch.module.css';

type Props = { children: string; on: boolean; shortcut: string; onPress: () => void };

export function Switch({ children, on, shortcut, onPress }: Props) {
  return (
    <button type="button" role="switch" aria-checked={on} className={css.switch} onClick={onPress}>
      <span className={css.track} />
      {children}
      <Keycap>{shortcut}</Keycap>
    </button>
  );
}
