import type { CallDay, Day } from '../data/record.ts';
import { monthName, shortDay } from '../ui/words.ts';
import css from './RaceLabels.module.css';
import type { RaceFrame } from './raceFrame.ts';
import type { RaceMonth } from './evenings.ts';
import { gigawatts, share, slotCenter, type Scale } from './scale.ts';

type Props = {
  frame: RaceFrame;
  y: Scale;
  month: RaceMonth;
  day: CallDay;
  dayName: string;
  revealed: boolean;
};

export function RaceLabels({ frame, y, month, day, dayName, revealed }: Props) {
  const { days, peak, key } = month;
  const count = days.length;
  const { tomorrow, restFrom, rest } = frame;
  const left = count - restFrom;
  return (
    <>
      <text
        className={css.marker}
        x={slotCenter(tomorrow, count)}
        y="-8"
        textAnchor={anchorAt(tomorrow, count)}
      >
        {dayName}
      </text>
      {revealed && peak ? (
        <Peak peak={peak} index={days.indexOf(peak)} count={count} y={y} />
      ) : (
        day.monthHigh !== null && (
          <ToBeat high={day.monthHigh} at={y(frame.line)} tomorrow={tomorrow} count={count} />
        )
      )}
      {left > 1 && (
        <text
          className={left < 8 ? `${css.rest} ${css.minor}` : css.rest}
          x="100%"
          y={share(y(rest[2]))}
          dy="-8"
          textAnchor="end"
        >
          Rest of {monthName(key)}
        </text>
      )}
    </>
  );
}

function anchorAt(index: number, count: number) {
  if (index < count * 0.06) return 'start';
  return index > count * 0.94 ? 'end' : 'middle';
}

type ToBeatProps = { high: number; at: number; tomorrow: number; count: number };

function ToBeat({ high, at, tomorrow, count }: ToBeatProps) {
  const early = tomorrow / count < 0.3;
  return (
    <text
      className={css.value}
      x={early ? 0 : share(tomorrow / count)}
      y={share(at)}
      dx={early ? 0 : -10}
      dy="-9"
      textAnchor={early ? 'start' : 'end'}
    >
      {gigawatts(high)} GW to beat
    </text>
  );
}

type PeakProps = { peak: Day; index: number; count: number; y: Scale };

function Peak({ peak, index, count, y }: PeakProps) {
  const after = index / count < 0.5;
  return (
    <text
      className={css.value}
      x={share((index + (after ? 1 : 0)) / count)}
      y={share(y(peak.peak))}
      dx={after ? 8 : -8}
      dy={after ? 4 : -9}
      textAnchor={after ? 'start' : 'end'}
    >
      {shortDay(peak.date)}: {gigawatts(peak.peak)} GW
    </text>
  );
}
