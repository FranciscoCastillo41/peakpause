import { useState } from 'react';
import { hoursOn } from '../data/hours.ts';
import type { Day } from '../data/record.ts';
import { Badge } from '../ui/Badge.tsx';
import { IconButton } from '../ui/IconButton.tsx';
import { eveningBefore } from '../ui/words.ts';
import { After } from './After.tsx';
import { Call } from './Call.tsx';
import { Hours } from './Hours.tsx';
import { Race } from './Race.tsx';
import css from './Tomorrow.module.css';
import { Worth } from './Worth.tsx';
import { monthResult, shouldPause, type Site } from './policy.ts';
import type { Evening } from './useEvening.ts';

type Props = {
  evening: Evening;
  site: Site;
  playing: boolean;
  onReplay: () => void;
  onSite: (site: Partial<Site>) => void;
  onDay: (day: Day) => void;
  onStep: (by: 1 | -1) => void;
};

export function Tomorrow({ evening, site, playing, onReplay, onSite, onDay, onStep }: Props) {
  const { day, month, hours, revealed, isFirst, isLast, reveal } = evening;
  const [touched, setPointed] = useState<Day | null>(null);
  const pointed = touched && month.days.includes(touched) ? touched : null;
  const paused = shouldPause(day, site.costPerMwh);
  const seen = (!playing && pointed) || day;
  const over = revealed || seen.date < day.date;
  return (
    <div className={css.screen}>
      <div className={css.when}>
        <Badge>Backtest</Badge>
        <span className={css.evening}>Evening of {eveningBefore(day.date)}</span>
        <IconButton label="Evening before" disabled={isFirst} onPress={() => onStep(-1)}>
          <path d="M10 3.5L5.5 8l4.5 4.5" />
        </IconButton>
        <IconButton label="Next evening" disabled={isLast} onPress={() => onStep(1)}>
          <path d="M6 3.5L10.5 8L6 12.5" />
        </IconButton>
      </div>
      <Call day={day} month={month} paused={paused} />
      <Race
        month={month}
        day={day}
        hours={hours}
        revealed={revealed}
        pointed={seen === day ? null : seen}
        playing={playing}
        onReplay={onReplay}
        onPoint={setPointed}
        onDay={onDay}
      />
      <div className={css.worth}>
        <Worth day={day} site={site} onChange={onSite} />
      </div>
      <div className={css.hours}>
        <Hours
          start={day.start}
          forecast={hoursOn(hours, day.date).forecast}
          paused={paused}
          past={over ? { day: seen, actual: hoursOn(hours, seen.date).actual } : null}
          playing={playing}
        />
      </div>
      <After
        day={day}
        result={monthResult(month, site)}
        site={site}
        revealed={revealed}
        onReveal={reveal}
      />
    </div>
  );
}
