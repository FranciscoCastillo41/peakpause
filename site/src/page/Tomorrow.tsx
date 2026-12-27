import { useState } from 'react';
import type { LiveFile } from '../data/calls.ts';
import type { RaceDay } from '../data/record.ts';
import { Badge } from '../ui/Badge.tsx';
import { IconButton } from '../ui/IconButton.tsx';
import { eveningBefore, shortDay } from '../ui/words.ts';
import { After } from './After.tsx';
import { Call } from './Call.tsx';
import { DayChart } from './DayChart.tsx';
import { LiveAfter } from './LiveAfter.tsx';
import { Notice } from './Notice.tsx';
import { Race } from './Race.tsx';
import css from './Tomorrow.module.css';
import { Worth } from './Worth.tsx';
import { monthResult, shouldPause, type Site } from './policy.ts';
import { standingOf, useNow, type Moment, type Standing } from './standing.ts';
import type { Evening } from './useEvening.ts';

type Props = {
  evening: Evening;
  live: LiveFile;
  site: Site;
  playing: boolean;
  onReplay: () => void;
  onSite: (site: Partial<Site>) => void;
  onDay: (day: RaceDay) => void;
  onStep: (by: 1 | -1) => void;
  onBill: () => void;
};

const dayNames: { [standing in Standing]?: string } = { tomorrow: 'Tomorrow', today: 'Today' };

export function Tomorrow(props: Props) {
  const { evening, live, site, playing, onReplay, onDay, onSite } = props;
  const { day, month, hours, revealed, inMonth } = evening;
  const [touched, setPointed] = useState<RaceDay | null>(null);
  const pointed = findPointed(month.days, playing ? null : touched, day);
  const now = useNow();
  const standing = findStanding(live, day, now);
  const open = standing in dayNames;
  const dayName = dayNames[standing] ?? shortDay(day.date);
  const paused = open && shouldPause(day, site.costPerMwh);
  const chart = { month, day, hours, revealed, pointed, playing };
  return (
    <div className={css.screen}>
      <div className={css.answer}>
        <When {...props} standing={standing} />
        <Verdict {...props} standing={standing} now={now} />
      </div>
      <DayChart {...chart} dayName={dayName} paused={paused} />
      {open && (
        <div className={css.worth}>
          <Worth day={day} site={site} onChange={onSite} onBill={props.onBill} />
        </div>
      )}
      <Race
        {...chart}
        onReplay={inMonth.length > 1 ? onReplay : null}
        onPoint={setPointed}
        onDay={onDay}
      />
      <Ending evening={evening} live={live} site={site} />
    </div>
  );
}

function findStanding({ calls }: LiveFile, day: RaceDay, now: Moment) {
  const latest = calls.at(-1);
  return latest?.date === day.date ? standingOf(latest, now) : 'tomorrow';
}

const findPointed = (days: RaceDay[], touched: RaceDay | null, shown: RaceDay) =>
  days.find((each) => each === touched && each !== shown) ?? null;

type VerdictProps = Props & { standing: Standing; now: Moment };

function Verdict({ evening: { day }, site, standing, now }: VerdictProps) {
  if (standing === 'over' || standing === 'missing')
    return <Notice lastDate={day.date} standing={standing} now={now} />;
  return <Call day={day} when={standing} paused={shouldPause(day, site.costPerMwh)} />;
}

const warnings: { [standing in Standing]?: string } = { over: 'Out of date', missing: 'No call' };

function When({ evening, standing, onStep }: Props & { standing: Standing }) {
  const { day, ending, isFirst, isLast } = evening;
  const warning = warnings[standing];
  return (
    <div className={css.when}>
      <Badge strong={warning !== undefined}>{warning ?? (ending ? 'Backtest' : 'Live')}</Badge>
      <span className={css.evening}>Evening of {eveningBefore(day.date)}</span>
      <span className={css.steps}>
        <IconButton label="Evening before" disabled={isFirst} onPress={() => onStep(-1)}>
          <path d="M10 3.5L5.5 8l4.5 4.5" />
        </IconButton>
        <IconButton label="Next evening" disabled={isLast} onPress={() => onStep(1)}>
          <path d="M6 3.5L10.5 8L6 12.5" />
        </IconButton>
      </span>
    </div>
  );
}

function Ending({ evening, live, site }: Pick<Props, 'evening' | 'live' | 'site'>) {
  const { day, ending, revealed, reveal } = evening;
  if (!ending) return <LiveAfter date={day.date} live={live} costPerMwh={site.costPerMwh} />;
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
