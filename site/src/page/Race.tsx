import { ViewTransition, type PointerEvent } from 'react';
import { hoursOn, type MonthHours } from '../data/hours.ts';
import type { Day, Month } from '../data/record.ts';
import { Button } from '../ui/Button.tsx';
import { clock, monthName, shortDay } from '../ui/words.ts';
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
  const point = (event: PointerEvent<HTMLElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    onPoint(at(((event.clientX - left) / width) * days.length) ?? null);
  };

  return (
    <figure className={css.race}>
      <figcaption className={css.caption}>
        <span className={css.name}>
          {name}&rsquo;s race{' '}
          <span className={css.how}>
            Each day&rsquo;s highest demand in Texas. The bright part of a bar would set a new high.
          </span>
        </span>
        <span className={css.read}>{describe(pointed ?? day, race)}</span>
        <Button onPress={onReplay}>{playing ? 'Stop' : `Replay ${name}`}</Button>
      </figcaption>
      <ViewTransition name={key} default="none" share="big">
        <div className={css.plot}>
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
            aria-valuetext={describe(day, race)}
            min={0}
            max={days.length}
            step="any"
            value={days.indexOf(day) + 0.5}
            onChange={(event) => onDay(at(Number(event.target.value)) ?? day)}
            onPointerMove={point}
            onPointerLeave={() => onPoint(null)}
          />
        </div>
      </ViewTransition>
      <Dates days={days} chosen={day} />
    </figure>
  );
}

function Dates({ days, chosen }: { days: Day[]; chosen: Day }) {
  const look = (day: Day) => {
    if (day === chosen) return css.chosen;
    return day.dayOfMonth % 7 === 1 ? undefined : css.minor;
  };
  return (
    <svg className={css.dates} aria-hidden="true">
      {days.map((day, index) => (
        <text key={day.date} x={slotCenter(index, days.length)} y="18" className={look(day)}>
          {day.dayOfMonth}
        </text>
      ))}
    </svg>
  );
}

type Known = Pick<Props, 'day' | 'hours' | 'revealed'>;

function describe(day: Day, { day: tomorrow, hours, revealed }: Known) {
  const when = shortDay(day.date);
  if (revealed || day.date < tomorrow.date) {
    const peak = day.isPeak && revealed ? `, the month’s peak at ${clock(day.highest)}` : '';
    return `${when}: ${gigawatts(day.peak)} GW${peak}`;
  }
  const { ahead, later } = hoursOn(hours, tomorrow.date);
  const range = ahead[day.dayOfMonth - tomorrow.dayOfMonth];
  if (range) return `${when}: likely ${gigawatts(range[0])} to ${gigawatts(range[2])} GW`;
  if (!later) return when;
  const [low, , high] = later;
  return `Rest of the month: highest likely ${gigawatts(low)} to ${gigawatts(high)} GW`;
}
