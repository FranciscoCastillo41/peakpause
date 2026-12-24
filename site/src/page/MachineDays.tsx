import { monthKey } from '../data/record.ts';
import type { MachineDay, MachineFile, Result } from '../data/machine.ts';
import { useDrag } from '../ui/useDrag.ts';
import { monthName, shortDay } from '../ui/words.ts';
import css from './MachineDays.module.css';
import { OutcomeShape } from './OutcomeMark.tsx';
import { Dates } from './Race.tsx';
import race from './Race.module.css';
import { daysIn } from './evenings.ts';
import { resultWords } from './machineWords.ts';
import { share } from './scale.ts';

type Props = {
  file: MachineFile;
  days: MachineDay[];
  day: MachineDay;
  onDay: (date: string) => void;
};

const looks: { [result in Result]: string | undefined } = {
  paused: css.asked,
  late: css.asked,
  missed: css.asked,
  kept_running: css.ran,
  mac_off: css.off,
  no_call: css.none,
  no_report: css.none,
};
const marks = { paused: 'caught', late: 'wrongHours', missed: 'ran' } as const;
const markOf = (result: Result) =>
  result === 'paused' || result === 'late' || result === 'missed' ? marks[result] : null;

const dayOfMonth = ({ date }: MachineDay) => Number(date.slice(8));

// The same squares as Track record: amber when the call said switch off, and a mark for how it went.
export function MachineDays({ file, days, day, onDay }: Props) {
  const key = monthKey(day.date);
  const count = daysIn(key);
  const inMonth = days.filter(({ date }) => monthKey(date) === key);
  const drag = useDrag((part) => {
    const wanted = Math.min(count, Math.floor(part * count) + 1);
    const found = inMonth.find((each) => dayOfMonth(each) === wanted);
    if (found) onDay(found.date);
  });
  const calendar = Array.from({ length: count }, (_, index) => ({
    date: `${key}-${index + 1}`,
    dayOfMonth: index + 1,
  }));
  return (
    <figure className={race.race}>
      <figcaption className={race.caption}>
        <span className={race.name}>{monthName(key)}, day by day</span>
        <span className={race.read}>{countUp(file)}</span>
      </figcaption>
      <div className={race.plot} {...drag}>
        <svg className={css.canvas} aria-hidden="true">
          <rect
            className={css.chosen}
            x={share((dayOfMonth(day) - 1) / count)}
            width={share(1 / count)}
            height="100%"
            rx="6"
          />
          {inMonth.map((each) => (
            <Square key={each.date} day={each} count={count} />
          ))}
        </svg>
        <input
          type="range"
          className={race.picker}
          aria-label="Day of our machine"
          aria-valuetext={`${shortDay(day.date)}, ${resultWords[day.result]}`}
          min={0}
          max={days.length - 1}
          value={days.indexOf(day)}
          onChange={(event) => onDay(days[Number(event.target.value)]?.date ?? day.date)}
        />
      </div>
      <Dates days={calendar} chosen={{ date: day.date, dayOfMonth: dayOfMonth(day) }} />
    </figure>
  );
}

function Square({ day, count }: { day: MachineDay; count: number }) {
  const { result } = day;
  const index = dayOfMonth(day) - 1;
  const mark = markOf(result);
  return (
    <>
      <rect
        className={looks[result]}
        x={share((index + 0.14) / count)}
        width={share(0.72 / count)}
        y="25%"
        height="50%"
        rx="3"
      />
      {mark && (
        <svg x={share((index + 0.5) / count)} y="50%" overflow="visible" className={css.mark}>
          <OutcomeShape outcome={mark} />
        </svg>
      )}
    </>
  );
}

function countUp({ paused, asked, off }: MachineFile) {
  const away = off ? `, and the Mac was off on ${off}` : '';
  return asked
    ? `Paused on ${paused} of ${asked} days it was asked${away}`
    : 'No pause asked for yet';
}
