import { ViewTransition } from 'react';
import { hoursOn, type MonthHours } from '../data/hours.ts';
import type { Day, Month } from '../data/record.ts';
import { Button } from '../ui/Button.tsx';
import { Key } from '../ui/Key.tsx';
import { useDrag } from '../ui/useDrag.ts';
import { monthName, shortDay } from '../ui/words.ts';
import css from './Race.module.css';
import { RaceChart } from './RaceChart.tsx';
import { gigawatts, slotCenter } from './scale.ts';

type Props = {
  month: Month;
  day: Day;
  hours: MonthHours;
  revealed: boolean;
  pointed: Day | null;
  playing: boolean;
  onReplay: () => void;
  onPoint: (day: Day | null) => void;
  onDay: (day: Day) => void;
};

export function Race({ playing, onReplay, onPoint, onDay, ...race }: Props) {
  const { month, day, hours, revealed, pointed } = race;
  const { days, key } = month;
  const name = monthName(key);
  const at = (part: number) => days[Math.min(days.length - 1, Math.max(0, Math.floor(part)))];
  const chooseAt = (part: number) => {
    const next = at(part * days.length);
    if (next && next !== day) onDay(next);
  };
  const drag = useDrag(chooseAt, (part) =>
    onPoint(part === null ? null : (at(part * days.length) ?? null)),
  );
  const { when, value } = describe(pointed ?? day, race);

  return (
    <figure className={css.race}>
      <figcaption className={css.caption}>
        <span className={css.name}>{name}&rsquo;s race</span>
        <span className={css.key}>
          <Key entries={marks} />
        </span>
        <span className={css.read}>
          {when} <span className={css.value}>{value}</span>
        </span>
        <div className={css.replay}>
          <Button shortcut="R" icon={playing ? stopIcon : playIcon} onPress={onReplay}>
            {playing ? 'Stop' : 'Replay'}
          </Button>
        </div>
      </figcaption>
      <div className={css.field}>
        <ViewTransition name={key} default="none" share="big">
          <div className={css.plot} {...drag}>
            <RaceChart
              key={key}
              month={month}
              day={day}
              pointed={pointed}
              hours={hours}
              revealed={revealed}
              playing={playing}
            />
            <input
              type="range"
              className={css.picker}
              aria-label={`Day of ${name}`}
              aria-valuetext={`${when} ${value}`}
              min={1}
              max={days.length}
              value={day.dayOfMonth}
              onChange={(event) => onDay(at(Number(event.target.value) - 1) ?? day)}
            />
          </div>
        </ViewTransition>
        <Dates days={days} chosen={day} />
      </div>
    </figure>
  );
}

const marks = [
  ['day', 'Day’s high, GW'],
  ['range', 'Likely range'],
  ['above', 'New high'],
] as const;
const playIcon = <path d="M5 3.5v9l7.5-4.5z" />;
const stopIcon = <path d="M4.5 4.5h7v7h-7z" />;

function Dates({ days, chosen }: { days: Day[]; chosen: Day }) {
  const look = (day: Day) => {
    if (day === chosen) return css.chosen;
    const crowded = Math.abs(day.dayOfMonth - chosen.dayOfMonth) < 3;
    return day.dayOfMonth % 7 === 1 && !crowded ? undefined : css.minor;
  };
  return (
    <svg className={css.dates} aria-hidden="true">
      {days.map((day, index) => (
        <text key={day.date} x={slotCenter(index, days.length)} y="16" className={look(day)}>
          {day.dayOfMonth}
        </text>
      ))}
    </svg>
  );
}

type Known = Pick<Props, 'day' | 'hours' | 'revealed'>;

function describe(day: Day, { day: tomorrow, hours, revealed }: Known) {
  const when = shortDay(day.date);
  if (revealed || day.date < tomorrow.date) return { when, value: `${gigawatts(day.peak)} GW` };
  const { ahead, later } = hoursOn(hours, tomorrow.date);
  const range = ahead[day.dayOfMonth - tomorrow.dayOfMonth];
  const likely = range ?? later;
  if (!likely) return { when, value: '' };
  return {
    when: range ? when : 'Highest of the rest',
    value: `${gigawatts(likely[0])} to ${gigawatts(likely[2])} GW`,
  };
}
