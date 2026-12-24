import { memo } from 'react';
import css from './RaceDays.module.css';
import type { RaceFrame } from './raceFrame.ts';
import { scaleBetween, share, type Scale } from './scale.ts';

// One mark for every day: a tick for the demand, in a bar as tall as what isn't known yet.
export const RaceDays = memo(function RaceDays({ frame }: { frame: RaceFrame }) {
  const y = scaleBetween(frame.low, frame.high);
  const { days, line, settled } = frame;
  const top = Math.min(1, Math.max(0, y(line)));
  const highs = highsAfter(frame);
  const x = (index: number) => (index / days.length) * 100;
  const tick = (index: number, value: number) =>
    `M${x(index + 0.26)} ${y(value) * 100}H${x(index + 0.74)}`;
  const whole = Math.floor(settled);
  const coming = days.slice(whole, Math.ceil(frame.restFrom));
  const past = days.slice(0, whole).map(([, peak], index) => ({
    index,
    peak,
    isHigh: peak >= (highs[index] ?? 0) && peak > (highs[index - 1] ?? 0),
  }));
  const ticks = (wanted: boolean) =>
    past
      .filter(({ isHigh }) => isHigh === wanted)
      .map(({ index, peak }) => tick(index, peak))
      .join('');
  const short = past
    .map(
      ({ index, peak }) => `M${x(index + 0.5)} ${y(highs[index] ?? peak) * 100}V${y(peak) * 100}`,
    )
    .join('');
  return (
    <>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={css.lines}>
        <path className={css.short} d={short} />
        <path className={css.high} d={highLine(highs, settled, x, (value) => y(value) * 100)} />
      </svg>
      <Bars frame={frame} y={y} />
      <svg height={share(top)} className={css.above}>
        <Bars frame={frame} y={(value) => y(value) / (top || 1)} />
      </svg>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={css.lines}>
        <path className={css.missed} d={ticks(false)} />
        <path className={css.beat} d={ticks(true)} />
        <path
          className={css.middle}
          d={coming.map(([, middle], at) => tick(whole + at, middle)).join('')}
        />
      </svg>
    </>
  );
});

function highsAfter({ days }: RaceFrame) {
  let high = 0;
  return days.map(([, peak]) => (high = Math.max(high, peak)));
}

function highLine(highs: number[], settled: number, x: Scale, y: Scale) {
  const whole = Math.floor(settled);
  const steps = highs
    .slice(0, whole)
    .map((high, index) => `${index ? 'H' : 'M'}${x(index + 0.5)}${index ? 'V' : ' '}${y(high)}`);
  const [from, to] = [highs[whole - 1], highs[whole]];
  if (from !== undefined && to !== undefined && settled > whole)
    steps.push(`H${x(settled - 0.5)}V${y(from + (to - from) * (settled - whole))}`);
  return steps.join('');
}

type BarsProps = { frame: RaceFrame; y: Scale };

function Bars({ frame, y }: BarsProps) {
  const { days, settled, restFrom, rest, tomorrow } = frame;
  const slot = 1 / days.length;
  const from = Math.max(0, Math.floor(settled) - 1);
  return (
    <>
      {days.slice(from, Math.ceil(restFrom)).map(([low, , high], at) => {
        const index = from + at;
        const near = Math.max(0, 1 - Math.abs(index - tomorrow));
        const width = 0.26 + near * 0.22;
        return (
          <rect
            key={index}
            className={css.bar}
            opacity={0.55 + near * 0.45}
            x={share((index + 0.5 - width / 2) * slot)}
            width={share(width * slot)}
            y={share(y(high))}
            height={share(Math.max(0, y(low) - y(high)))}
            rx="3"
          />
        );
      })}
      {restFrom < days.length && (
        <rect
          className={css.rest}
          x={share((restFrom + 0.26) * slot)}
          width={share(Math.max(0, days.length - restFrom - 0.52) * slot)}
          y={share(y(rest[2]))}
          height={share(y(rest[0]) - y(rest[2]))}
          rx="3"
        />
      )}
    </>
  );
}
