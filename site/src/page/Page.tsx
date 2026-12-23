import { useState } from 'react';
import type { MonthHours } from '../data/hours.ts';
import type { History } from '../data/record.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { monthAndYear } from '../ui/words.ts';
import { About } from './About.tsx';
import { Bar } from './Bar.tsx';
import { Commands, type Command } from './Commands.tsx';
import css from './Page.module.css';
import { Tomorrow } from './Tomorrow.tsx';
import { TrackRecord } from './TrackRecord.tsx';
import type { Place } from './link.ts';
import { useKeys } from './useKeys.ts';
import { useScreen, type Screen } from './useScreen.ts';
import { useTheme, type Theme } from './useTheme.ts';

type Props = { history: History; start: Place; startHours: MonthHours };

export function Page({ history, start, startHours }: Props) {
  const screen = useScreen(history, start, startHours);
  const { evening, shown, site, see, show, step, changeSite } = screen;
  const theme = useTheme();
  const [sheet, setSheet] = useState<'about' | 'commands' | null>(null);
  const actions = listActions(screen, theme, () => setSheet('about'));
  useKeys({
    ...Object.fromEntries(actions.map(({ key, run }) => [key?.toLowerCase(), run])),
    ArrowLeft: () => step(-1),
    ArrowRight: () => step(1),
    'mod+k': () => setSheet('commands'),
  });

  return (
    <div className={css.page}>
      <Bar view={screen.view} theme={theme} onView={see} onSheet={setSheet} />
      <main key={shown} className={css.surface} data-evidence="backtest">
        <output className={css.failed}>
          {evening.failed && 'That month didn’t load. Check your connection and try again.'}
        </output>
        {shown === 'record' ? (
          <TrackRecord
            history={history}
            site={site}
            onSite={changeSite}
            onOpen={(day) => void screen.open(day)}
          />
        ) : (
          <Tomorrow
            {...screen}
            onReplay={screen.replay}
            onSite={changeSite}
            onDay={show}
            onStep={step}
          />
        )}
      </main>
      {sheet === 'about' && (
        <Sheet title="About" onClose={() => setSheet(null)}>
          <About months={history.months.length} />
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

function listActions(
  { evening, replay, reveal, see }: Screen,
  theme: Theme,
  openAbout: () => void,
): Command[] {
  return [
    { name: `Replay ${monthAndYear(evening.month.key)}`, key: 'R', run: replay },
    { name: 'Show or hide what happened', key: 'W', run: reveal },
    { name: 'Tomorrow', key: '1', run: () => see('tomorrow') },
    { name: 'Track record', key: '2', run: () => see('record') },
    { name: `Switch to ${theme.other}`, run: theme.change },
    { name: 'About', run: openAbout },
  ];
}
