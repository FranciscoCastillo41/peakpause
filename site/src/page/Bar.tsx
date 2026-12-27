import { Icon } from '../ui/Icon.tsx';
import { IconButton } from '../ui/IconButton.tsx';
import { Keycap } from '../ui/Keycap.tsx';
import css from './Bar.module.css';
import { views, type View } from './link.ts';
import type { Theme } from './useTheme.ts';

export const viewNames: { [view in View]: string } = {
  tomorrow: 'Tomorrow',
  now: 'Now',
  bill: 'Your bill',
  record: 'Track record',
  rates: 'Rates',
};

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
        {views
          .filter((id) => id !== 'rates')
          .map((id) => (
            <button
              key={id}
              type="button"
              className={css.tab}
              aria-label={viewNames[id]}
              aria-current={(view === 'rates' ? 'bill' : view) === id ? 'page' : undefined}
              onClick={() => onView(id)}
            >
              <span className={css.face}>
                {shortNames[id] ? <Names view={id} /> : viewNames[id]}
              </span>
            </button>
          ))}
      </nav>
      <button
        type="button"
        className={css.tab}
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
      <IconButton label={`Switch to ${theme.other}`} onPress={theme.change}>
        <circle cx="8" cy="8" r="5.25" />
        <path d="M8 2.75a5.25 5.25 0 0 1 0 10.5z" fill="currentcolor" />
      </IconButton>
      <button type="button" className={`${css.tab} ${css.about}`} onClick={() => onSheet('about')}>
        <span className={css.face}>About</span>
      </button>
    </header>
  );
}

// A phone's bar has room for one word.
const shortNames: { [view in View]?: string } = { bill: 'Bill', record: 'Record' };

const Names = ({ view }: { view: View }) => (
  <>
    <span className={css.word}>{viewNames[view]}</span>
    <span className={css.short}>{shortNames[view]}</span>
  </>
);
