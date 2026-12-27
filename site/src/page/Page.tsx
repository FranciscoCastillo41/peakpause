import { Suspense, useState } from 'react';
import type { LiveCall, LiveFile } from '../data/calls.ts';
import type { History } from '../data/record.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { monthAndYear } from '../ui/words.ts';
import { About } from './About.tsx';
import { Bar, viewNames } from './Bar.tsx';
import { Commands, type Command } from './Commands.tsx';
import css from './Page.module.css';
import { Tomorrow } from './Tomorrow.tsx';
import { TrackRecord } from './TrackRecord.tsx';
import type { Opened } from './evenings.ts';
import { views, type Place } from './link.ts';
import { Bill, Now, Rates } from './screens.tsx';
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
    // The Now screen steps through its own days.
    ...(screen.view !== 'now' && { ArrowLeft: () => step(-1), ArrowRight: () => step(1) }),
    'mod+k': () => setSheet('commands'),
  });

  return (
    <div className={css.page}>
      <Bar view={screen.view} theme={theme} onView={see} onSheet={setSheet} />
      <Main history={history} live={live} screen={screen} />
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

function Main(props: MainProps) {
  const { shown } = props.screen;
  if (shown === 'tomorrow' || shown === 'record') return <Evenings {...props} />;
  return (
    <Suspense key={shown} fallback={<main className={css.surface} />}>
      <OpenedLater {...props} />
    </Suspense>
  );
}

function OpenedLater({ screen, live, history }: MainProps) {
  const { shown, site, see } = screen;
  const shared = { site, onSite: screen.changeSite };
  if (shown === 'now')
    return (
      <main className={css.surface}>
        <Now calls={(live ?? noCalls).calls} {...shared} />
      </main>
    );
  if (shown === 'bill')
    return (
      <main className={css.surface} data-evidence="estimate">
        <Bill
          history={history}
          {...shared}
          onOpen={(day) => void screen.open(day)}
          onRates={() => see('rates')}
        />
      </main>
    );
  return (
    <main className={css.surface} data-evidence="test">
      <Rates onBack={() => see('bill')} />
    </main>
  );
}

function Evenings({ history, live, screen }: MainProps) {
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
          onBill={() => screen.see('bill')}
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
    ...views.map((view, index) => ({
      name: viewNames[view],
      key: String(index + 1),
      run: () => see(view),
    })),
    { name: `Switch to ${theme.other}`, run: theme.change },
    { name: 'About', run: openAbout },
  ];
}
