import { useState } from 'react';
import type { LiveCall, LiveFile } from '../data/calls.ts';
import type { History } from '../data/record.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { monthAndYear } from '../ui/words.ts';
import { About } from './About.tsx';
import { Bar } from './Bar.tsx';
import { Commands, type Command } from './Commands.tsx';
import css from './Page.module.css';
import { Rates } from './Rates.tsx';
import { Tomorrow } from './Tomorrow.tsx';
import { TrackRecord } from './TrackRecord.tsx';
import type { Opened } from './evenings.ts';
import type { Place } from './link.ts';
import { noCalls } from './start.ts';
import { useKeys } from './useKeys.ts';
import { useScreen, type Screen } from './useScreen.ts';
import { useTheme, type Theme } from './useTheme.ts';

type Props = {
  history: History;
  // Null when there are live calls but they didn't load.
  live: LiveFile | null;
  place: Place;
  opened: Opened;
};

export function Page({ history, live, place, opened }: Props) {
  const { calls } = live ?? noCalls;
  const screen = useScreen(history, live ?? noCalls, place, opened);
  const { site, see, step } = screen;
  const theme = useTheme();
  const [sheet, setSheet] = useState<'about' | 'commands' | null>(null);
  const actions = listActions(screen, theme, calls.at(-1), () => setSheet('about'));
  useKeys({
    ...Object.fromEntries(actions.map(({ key, run }) => [key?.toLowerCase(), run])),
    ArrowLeft: () => step(-1),
    ArrowRight: () => step(1),
    'mod+k': () => setSheet('commands'),
  });

  return (
    <div className={css.page}>
      <Bar view={screen.view} theme={theme} onView={see} onSheet={setSheet} />
      {screen.shown === 'rates' ? (
        <main className={css.surface} data-evidence="test">
          <Rates />
        </main>
      ) : (
        <Main history={history} live={live} screen={screen} />
      )}
      <footer className={css.footer}>
        <button type="button" className={css.about} onClick={() => setSheet('about')}>
          About peakpause and its data
        </button>
      </footer>
      {sheet === 'about' && (
        <Sheet title="About" onClose={() => setSheet(null)}>
          <About months={history.months.length} firstCall={live?.first ?? null} />
        </Sheet>
      )}
      {sheet === 'commands' && (
        <Commands
          actions={actions}
          history={history}
          site={site}
          onOpen={(day) => void screen.open(day)}
          // Choosing About swaps the sheet before this one has finished closing.
          onClose={() => setSheet((now) => (now === 'commands' ? null : now))}
        />
      )}
    </div>
  );
}

type MainProps = Pick<Props, 'history' | 'live'> & { screen: Screen };

function Main({ history, live, screen }: MainProps) {
  const { evening, shown, site, show, step, changeSite } = screen;
  const evidence = shown === 'record' || evening.ending ? 'backtest' : 'live';
  return (
    <main key={shown} className={css.surface} data-evidence={evidence}>
      <output className={css.failed}>
        {live === null && 'The live call didn’t load, so this is a backtest. Reload to try again.'}
        {evening.failed && 'That month didn’t load. Check your connection and try again.'}
      </output>
      {shown === 'record' ? (
        <TrackRecord
          history={history}
          live={live ?? noCalls}
          site={site}
          onSite={changeSite}
          onOpen={(day) => void screen.open(day)}
        />
      ) : (
        <Tomorrow
          {...screen}
          live={live ?? noCalls}
          onReplay={screen.replay}
          onSite={changeSite}
          onDay={show}
          onStep={step}
        />
      )}
    </main>
  );
}

function listActions(
  { evening, open, replay, reveal, see }: Screen,
  theme: Theme,
  latest: LiveCall | undefined,
  openAbout: () => void,
): Command[] {
  return [
    ...(latest ? [{ name: 'Latest live call', key: 'L', run: () => void open(latest) }] : []),
    { name: `Replay ${monthAndYear(evening.month.key)}`, key: 'R', run: replay },
    { name: 'Show or hide what happened', key: 'W', run: reveal },
    { name: 'Tomorrow', key: '1', run: () => see('tomorrow') },
    { name: 'Track record', key: '2', run: () => see('record') },
    { name: 'Rates', key: '3', run: () => see('rates') },
    { name: `Switch to ${theme.other}`, run: theme.change },
    { name: 'About', run: openAbout },
  ];
}
