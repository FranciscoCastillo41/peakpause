import { useState } from 'react';
import type { LiveDay, LiveMonth } from '../data/liveMonths.ts';
import { Badge } from '../ui/Badge.tsx';
import { IconButton } from '../ui/IconButton.tsx';
import { Plot } from '../ui/Plot.tsx';
import { hours, monthAndYear, monthName, shortDay } from '../ui/words.ts';
import { Dates } from './Dates.tsx';
import css from './LiveCalls.module.css';
import { LiveChart } from './LiveChart.tsx';
import { OutcomeMark } from './OutcomeMark.tsx';
import { judgeDay, judgeMonth } from './liveVerdict.ts';
import { pauseHours, shouldPause } from './policy.ts';
import { gigawatts } from './scale.ts';

type Props = { months: LiveMonth[]; costPerMwh: number };

export function LiveCalls({ months, costPerMwh }: Props) {
  const [at, setAt] = useState(months.length - 1);
  const [picked, setPicked] = useState<number | null>(null);
  const month = months[at];
  if (!month) return null;
  const step = (by: 1 | -1) => {
    setAt(at + by);
    setPicked(null);
  };
  const chosen = picked ?? firstShown(month);
  const { words, outcome } = judgeMonth(month, costPerMwh);
  const reading = readDay(month, chosen, costPerMwh);
  return (
    <section className={css.live} data-evidence="live">
      <div className={css.side}>
        <div className={css.head}>
          <Badge>Live</Badge>
          <h2 className={css.title}>{monthAndYear(month.key)}</h2>
          {months.length > 1 && (
            <span className={css.steps}>
              <IconButton label="Month before" disabled={at === 0} onPress={() => step(-1)}>
                <path d="M10 3.5L5.5 8l4.5 4.5" />
              </IconButton>
              <IconButton
                label="Next month"
                disabled={at === months.length - 1}
                onPress={() => step(1)}
              >
                <path d="M6 3.5L10.5 8L6 12.5" />
              </IconButton>
            </span>
          )}
        </div>
        <p className={css.words}>
          {outcome && <OutcomeMark outcome={outcome} />}
          <span>{words}</span>
        </p>
        <Legend />
      </div>
      <figure className={css.chart}>
        <Plot
          label={`Live day of ${monthName(month.key)}`}
          text={`${reading.when} ${reading.words}`}
          count={month.peaks.length}
          chosen={chosen}
          first={1}
          onChoose={setPicked}
        >
          <LiveChart month={month} chosen={chosen} costPerMwh={costPerMwh} outcome={outcome} />
        </Plot>
        <Dates count={month.peaks.length} chosen={chosen} />
        <figcaption className={css.reading}>
          <span className={css.when}>{reading.when}</span> {reading.words}
        </figcaption>
      </figure>
    </section>
  );
}

const indexOf = ({ date }: Pick<LiveDay, 'date'>) => Number(date.slice(8)) - 1;

// A finished month opens on its peak, a running one on the newest day that is known.
function firstShown({ state, days }: LiveMonth) {
  const peak = state === 'settled' ? days.find(({ place }) => place === 'top') : undefined;
  const day = peak ?? days.findLast(({ place }) => place !== 'waiting') ?? days.at(-1);
  return day ? indexOf(day) : 0;
}

function readDay({ key, days, peaks, state }: LiveMonth, index: number, costPerMwh: number) {
  const when = shortDay(`${key}-${String(index + 1).padStart(2, '0')}`);
  const peak = peaks[index];
  const demand = peak ? `${gigawatts(peak)} GW. ` : '';
  const day = days.find((each) => indexOf(each) === index);
  if (!day) return { when, words: peak ? `${demand}Before the calls began.` : 'Not measured yet.' };
  return {
    when,
    words: `${demand}${nameCall(day, costPerMwh)}. ${judgeDay(day, state, costPerMwh).words}.`,
  };
}

function nameCall({ call }: LiveDay, costPerMwh: number) {
  if (!call) return 'No call';
  return shouldPause(call, costPerMwh) ? `Off ${hours(call.start, pauseHours)}` : 'Kept running';
}

const looks = [
  [css.off, 'Switched off'],
  [css.on, 'Kept running'],
  [css.none, 'No call'],
  [css.waiting, 'Not measured yet, at its forecast'],
] as const;

function Legend() {
  return (
    <ul className={css.legend}>
      {looks.map(([look, name]) => (
        <li key={name}>
          <span className={`${css.square} ${look}`} /> {name}
        </li>
      ))}
    </ul>
  );
}
