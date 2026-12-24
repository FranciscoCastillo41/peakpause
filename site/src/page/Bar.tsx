import { Icon } from '../ui/Icon.tsx';
import { IconButton } from '../ui/IconButton.tsx';
import { Keycap } from '../ui/Keycap.tsx';
import css from './Bar.module.css';
import type { View } from './link.ts';
import type { Theme } from './useTheme.ts';

const tabs = [
  ['tomorrow', 'Tomorrow', 'Tomorrow'],
  ['record', 'Track record', 'Record'],
  ['machine', 'Our machine', 'Machine'],
] as const;

type Props = {
  view: View;
  onView: (view: View) => void;
  onSheet: (sheet: 'about' | 'commands') => void;
  theme: Theme;
};

export function Bar({ view, theme, onView, onSheet }: Props) {
  return (
    <header className={css.bar}>
      <span className={css.name}>
        <svg viewBox="0 0 16 16" className={css.logo} aria-hidden="true">
          <path d="M1.5 12.5C4.5 12.5 4.8 4 8 4s3.5 8.5 6.5 8.5" />
          <path d="M6.2 8.5v4M9.8 8.5v4" />
        </svg>
        <span className={css.word}>peakpause</span>
      </span>
      <nav className={css.tabs} aria-label="Views">
        {tabs.map(([id, name, short]) => (
          <button
            key={id}
            type="button"
            className={css.tab}
            aria-label={name}
            aria-current={view === id ? 'page' : undefined}
            onClick={() => onView(id)}
          >
            <span className={`${css.face} ${css.long}`}>{name}</span>
            <span className={`${css.face} ${css.short}`}>{short}</span>
          </button>
        ))}
      </nav>
      <button
        type="button"
        className={`${css.tab} ${css.jump}`}
        aria-label="Jump to ⌘K or Ctrl K"
        onClick={() => onSheet('commands')}
      >
        <span className={css.face}>
          <Icon>
            <circle cx="7" cy="7" r="4.25" />
            <path d="M10.2 10.2L13.5 13.5" />
          </Icon>
          <span className={css.word}>Jump to</span>
          <Keycap>⌘K</Keycap>
        </span>
      </button>
      <div className={css.wide}>
        <IconButton label={`Switch to ${theme.other}`} onPress={theme.change}>
          <circle cx="8" cy="8" r="5.25" />
          <path d="M8 2.75a5.25 5.25 0 0 1 0 10.5z" fill="currentcolor" />
        </IconButton>
        <button type="button" className={css.tab} onClick={() => onSheet('about')}>
          <span className={css.face}>About</span>
        </button>
      </div>
    </header>
  );
}
