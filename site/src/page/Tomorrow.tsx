import { useState } from 'react';
import type { LiveCall } from '../data/calls.ts';
import type { RaceDay } from '../data/record.ts';
import { eveningBefore, shortDay } from '../ui/words.ts';
import { After, NotYet } from './After.tsx';
import { Call } from './Call.tsx';
import { DayChart } from './DayChart.tsx';
import { Notice } from './Notice.tsx';
import { Race } from './Race.tsx';
import css from './Tomorrow.module.css';
import { When } from './When.tsx';
import { Worth } from './Worth.tsx';
import { monthResult, shouldPause, type Site } from './policy.ts';
import { standingOf, useNow, type Moment, type Standing } from './standing.ts';
import type { Evening as OpenEvening } from './useEvening.ts';

type Props = {
  evening: OpenEvening;
  latest: LiveCall | undefined;
  site: Site;
  playing: boolean;
  onReplay: () => void;
  onSite: (site: Partial<Site>) => void;
  onDay: (day: RaceDay) => void;
  onStep: (by: 1 | -1) => void;
};

const dayNames: { [standing in Standing]?: string } = { tomorrow: 'Tomorrow', today: 'Today' };

export function Tomorrow(props: Props) {
  const { evening, latest, site, playing, onReplay, onDay, onSite } = props;
  const { day, month, hours, revealed, inMonth } = evening;
  const [touched, setPointed] = useState<RaceDay | null>(null);
  const pointed = findPointed(month.days, playing ? null : touched, day);
  const now = useNow();
  const standing = findStanding(latest, day, now);
  const open = standing in dayNames;
  const dayName = dayNames[standing] ?? shortDay(day.date);
  const paused = open && shouldPause(day, site.costPerMwh);
  const chart = { month, day, hours, revealed, pointed, playing };
  return (
    <div className={css.screen}>
      <div className={css.answer}>
        <Evening {...props} standing={standing} />
        <Verdict {...props} standing={standing} now={now} />
      </div>
      <DayChart {...chart} dayName={dayName} paused={paused} />
      {open && (
        <div className={css.worth}>
          <Worth day={day} site={site} onChange={onSite} />
        </div>
      )}
      <Race
        {...chart}
        onReplay={inMonth.length > 1 ? onReplay : null}
        onPoint={setPointed}
        onDay={onDay}
      />
      {open && <Ending evening={evening} site={site} />}
    </div>
  );
}

const findStanding = (latest: LiveCall | undefined, day: RaceDay, now: Moment) =>
  latest?.date === day.date ? standingOf(latest, now) : 'tomorrow';

const findPointed = (days: RaceDay[], touched: RaceDay | null, shown: RaceDay) =>
  days.find((each) => each === touched && each !== shown) ?? null;

type VerdictProps = Props & { standing: Standing; now: Moment };

function Verdict({ evening: { day }, site, standing, now }: VerdictProps) {
  if (standing === 'over' || standing === 'missing')
    return <Notice lastDate={day.date} standing={standing} now={now} />;
  return <Call day={day} when={standing} paused={shouldPause(day, site.costPerMwh)} />;
}

const warnings: { [standing in Standing]?: string } = { over: 'Out of date', missing: 'No call' };

function Evening({ evening, standing, onStep }: Props & { standing: Standing }) {
  const { day, ending, isFirst, isLast } = evening;
  const warning = warnings[standing];
  return (
    <When
      label={warning ?? (ending ? 'Backtest' : 'Live')}
      strong={warning !== undefined}
      steps={['Evening before', 'Next evening']}
      isFirst={isFirst}
      isLast={isLast}
      onStep={onStep}
    >
      Evening of {eveningBefore(day.date)}
    </When>
  );
}

function Ending({ evening, site }: Pick<Props, 'evening' | 'site'>) {
  const { day, ending, revealed, reveal } = evening;
  if (!ending) return <NotYet month={evening.month.key} />;
  return (
    <After
      day={day}
      result={monthResult(ending, site)}
      site={site}
      revealed={revealed}
      onReveal={reveal}
    />
  );
}
