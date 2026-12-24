import { hoursOn, type MonthHours } from '../data/hours.ts';
import type { CallDay, RaceDay } from '../data/record.ts';
import { Button } from '../ui/Button.tsx';
import { useDrag } from '../ui/useDrag.ts';
import { monthDay, monthName, shortDay } from '../ui/words.ts';
import css from './Race.module.css';
import { RaceChart } from './RaceChart.tsx';
import type { RaceMonth } from './evenings.ts';
import { gigawatts, slotCenter } from './scale.ts';

type Props = {
  month: RaceMonth;
  day: CallDay;
  hours: MonthHours;
  revealed: boolean;
  pointed: RaceDay | null;
  playing: boolean;
  onReplay: (() => void) | null;
  onPoint: (day: RaceDay | null) => void;
  onDay: (day: RaceDay) => void;
};

export function Race({ playing, onReplay, onPoint, onDay, ...race }: Props) {
  const { month, day, pointed } = race;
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
        <span className={css.name}>{name}, day by day</span>
        <span className={css.read}>
          {when} <span className={css.value}>{value}</span>
        </span>
        <div className={css.replay}>
          {onReplay && (
            <Button shortcut="R" icon={playing ? stopIcon : playIcon} onPress={onReplay}>
              {playing ? 'Stop' : 'Replay'}
            </Button>
          )}
        </div>
      </figcaption>
      <div className={css.body}>
        <div className={css.plot} {...drag}>
          <RaceChart key={key} {...race} playing={playing} />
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
        <Dates days={days} chosen={day} />
        <p className={css.rest}>{nameRest(race)}</p>
      </div>
    </figure>
  );
}

const playIcon = <path d="M5 3.5v9l7.5-4.5z" />;
const stopIcon = <path d="M4.5 4.5h7v7h-7z" />;

function Dates({ days, chosen }: { days: RaceDay[]; chosen: RaceDay }) {
  const look = (day: RaceDay) => {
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

function nameRest({ month: { days }, day, hours, revealed }: Known & Pick<Props, 'month'>) {
  const { ahead, later } = hoursOn(hours, day.date);
  const first = days[day.dayOfMonth - 1 + ahead.length];
  if (!first || !later || revealed) return '';
  const more = days.length - first.dayOfMonth;
  const last = more ? ` ${more > 1 ? 'to' : 'and'} ${days.length}` : '';
  return `Likely high for ${monthDay(first.date)}${last}`;
}

type Known = Pick<Props, 'day' | 'hours' | 'revealed'>;

function describe(day: RaceDay, { day: tomorrow, hours, revealed }: Known) {
  const when = shortDay(day.date);
  if (day.peak !== null && (revealed || day.date < tomorrow.date))
    return { when, value: `${gigawatts(day.peak)} GW` };
  const { ahead, later } = hoursOn(hours, tomorrow.date);
  const range = ahead[day.dayOfMonth - tomorrow.dayOfMonth];
  const likely = range ?? later;
  if (!likely) return { when, value: '' };
  return {
    when: range ? when : 'Highest of the rest',
    value: `${gigawatts(likely[0])} to ${gigawatts(likely[2])} GW`,
  };
}
