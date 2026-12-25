import { hoursOn, type MonthHours } from '../data/hours.ts';
import type { CallDay, RaceDay } from '../data/record.ts';
import { Button } from '../ui/Button.tsx';
import { Plot } from '../ui/Plot.tsx';
import { monthDay, monthName, shortDay } from '../ui/words.ts';
import css from './Race.module.css';
import { Dates } from './Dates.tsx';
import { RaceChart } from './RaceChart.tsx';
import type { RaceMonth } from './evenings.ts';
import { gigawatts } from './scale.ts';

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
  const choose = (index: number) => {
    const next = days[index];
    if (next && next !== day) onDay(next);
  };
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
        <Plot
          label={`Day of ${name}`}
          text={`${when} ${value}`}
          count={days.length}
          chosen={days.indexOf(day)}
          first={1}
          onChoose={choose}
          onPoint={(index) => onPoint(index === null ? null : (days[index] ?? null))}
        >
          <RaceChart key={key} {...race} playing={playing} />
        </Plot>
        <Dates count={days.length} chosen={days.indexOf(day)} />
        <p className={css.rest}>{nameRest(race)}</p>
      </div>
    </figure>
  );
}

const playIcon = <path d="M5 3.5v9l7.5-4.5z" />;
const stopIcon = <path d="M4.5 4.5h7v7h-7z" />;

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
