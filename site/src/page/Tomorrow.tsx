import { useState } from 'react';
import { hoursOn } from '../data/hours.ts';
import type { LiveCall } from '../data/calls.ts';
import type { RaceDay } from '../data/record.ts';
import { Badge } from '../ui/Badge.tsx';
import { IconButton } from '../ui/IconButton.tsx';
import { eveningBefore, shortDay } from '../ui/words.ts';
import { After, NotYet } from './After.tsx';
import { Call } from './Call.tsx';
import { Hours, type PastDay } from './Hours.tsx';
import { Notice } from './Notice.tsx';
import { Race } from './Race.tsx';
import css from './Tomorrow.module.css';
import { Worth } from './Worth.tsx';
import { monthResult, shouldPause, type Site } from './policy.ts';
import { standingOf, useNow, type Moment, type Standing } from './standing.ts';
import type { Evening } from './useEvening.ts';

type Props = {
  evening: Evening;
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
  const { evening, latest, playing, onReplay, onDay } = props;
  const { day, month, hours, revealed, inMonth } = evening;
  const [touched, setPointed] = useState<RaceDay | null>(null);
  const pointed = month.days.find((each) => each === touched && each !== day && !playing) ?? null;
  const now = useNow();
  const standing = latest?.date === day.date ? standingOf(latest, now) : 'tomorrow';
  const dayName = dayNames[standing] ?? shortDay(day.date);
  return (
    <div className={css.screen}>
      <When {...props} standing={standing} />
      <Verdict {...props} standing={standing} now={now} />
      <Race
        month={month}
        day={day}
        dayName={dayName}
        hours={hours}
        revealed={revealed}
        pointed={pointed}
        playing={playing}
        onReplay={inMonth.length > 1 ? onReplay : null}
        onPoint={setPointed}
        onDay={onDay}
      />
      {standing in dayNames && <Reasons {...props} dayName={dayName} seen={pointed ?? day} />}
    </div>
  );
}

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
      <IconButton label="Evening before" disabled={isFirst} onPress={() => onStep(-1)}>
        <path d="M10 3.5L5.5 8l4.5 4.5" />
      </IconButton>
      <IconButton label="Next evening" disabled={isLast} onPress={() => onStep(1)}>
        <path d="M6 3.5L10.5 8L6 12.5" />
      </IconButton>
    </div>
  );
}

type ReasonsProps = Props & { dayName: string; seen: RaceDay };

function Reasons({ evening, site, playing, onSite, dayName, seen }: ReasonsProps) {
  const { day, hours, ending, revealed, reveal } = evening;
  return (
    <>
      <div className={css.worth}>
        <Worth day={day} site={site} onChange={onSite} />
      </div>
      <div className={css.hours}>
        <Hours
          start={day.start}
          dayName={dayName}
          forecast={hoursOn(hours, day.date).forecast}
          paused={shouldPause(day, site.costPerMwh)}
          past={measured(evening, seen)}
          playing={playing}
        />
      </div>
      {ending ? (
        <After
          day={day}
          result={monthResult(ending, site)}
          site={site}
          revealed={revealed}
          onReveal={reveal}
        />
      ) : (
        <NotYet month={evening.month.key} />
      )}
    </>
  );
}

function measured({ day, hours, ending, revealed }: Evening, seen: RaceDay): PastDay | null {
  const past = ending?.days.find(({ date }) => date === seen.date);
  const actual = hours[seen.date]?.actual;
  return past && actual && (revealed || seen.date < day.date) ? { day: past, actual } : null;
}
