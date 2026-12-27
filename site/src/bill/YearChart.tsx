import type { ReactNode } from 'react';
import { OutcomeMark } from '../page/OutcomeMark.tsx';
import { pauseHours } from '../page/policy.ts';
import { share } from '../page/scale.ts';
import { Plot } from '../ui/Plot.tsx';
import { useGlide } from '../ui/useGlide.ts';
import { clock, hours, monthAndYear, monthDay } from '../ui/words.ts';
import css from './YearChart.module.css';
import type { MonthBill, YearBill } from './bill.ts';
import { span } from './words.ts';

type Props = {
  name: string;
  note: string;
  bill: YearBill;
  top: number;
  chosen: number;
  pausing: boolean;
  onChoose: (month: number) => void;
  children?: ReactNode;
};

const letters = 'JFMAMJJASOND';

export function YearChart(props: Props) {
  const { name, note, bill, top, chosen, pausing, onChoose, children } = props;
  const { months } = bill;
  const shown = months[chosen];
  const paid = pausing ? 'paid' : 'charge';
  if (!shown) return null;
  const words = describe(shown, pausing);
  return (
    <figure className={css.chart}>
      <div className={css.head}>
        <h2>{name}</h2>
        <span className={css.note}>{note}</span>
        <span className={css.total}>{span(bill[paid])} a year</span>
      </div>
      <Plot
        label={`${name}, month`}
        text={`${monthAndYear(shown.month.key)}: ${words}`}
        count={months.length}
        chosen={chosen}
        onChoose={onChoose}
      >
        <Bars months={months} top={top} chosen={chosen} paid={paid} />
        <div className={css.months} aria-hidden="true">
          {months.map(({ month: { key } }, index) => (
            <span key={key} className={index === chosen ? css.on : undefined}>
              {letters[Number(key.slice(5)) - 1]}
            </span>
          ))}
        </div>
      </Plot>
      <figcaption className={css.reading}>
        {shown.charge.low > 0 && pausing && <OutcomeMark outcome={shown.outcome} />}
        <span className={css.words}>
          <span className={css.month}>{monthAndYear(shown.month.key)}</span> {words}
        </span>
        {children}
      </figcaption>
    </figure>
  );
}

type BarsProps = { months: MonthBill[]; top: number; chosen: number; paid: 'paid' | 'charge' };

function Bars({ months, top, chosen, paid }: BarsProps) {
  const count = months.length;
  const heights = useGlide(
    months.flatMap((each) => [each.charge.high / top, each[paid].high / top, each[paid].low / top]),
  );
  return (
    <svg className={css.canvas} aria-hidden="true">
      <rect
        className={css.chosen}
        x={share(chosen / count)}
        width={share(1 / count)}
        height="100%"
        rx="4"
      />
      <line className={css.base} x1="0" x2="100%" y1="100%" y2="100%" />
      {months.map(({ month }, index) => {
        const [charge = 0, high = 0, low = 0] = heights.slice(index * 3, index * 3 + 3);
        const box = { x: share((index + 0.16) / count), width: share(0.68 / count) };
        const bar = (from: number, to: number) => ({
          ...box,
          y: share(1 - to),
          height: share(Math.max(0, to - from)),
        });
        return (
          <g key={month.key}>
            {charge - high > 0.002 && <rect className={css.saved} {...bar(high, charge)} rx="2" />}
            <rect className={css.maybe} {...bar(low, high)} />
            <rect className={css.pay} {...bar(0, low)} />
          </g>
        );
      })}
    </svg>
  );
}

function describe({ month: { peak }, outcome, charge, paid }: MonthBill, pausing: boolean) {
  if (charge.low === 0) return 'doesn’t count.';
  const when = `Peak ${monthDay(peak.date)} at ${clock(peak.highest)}.`;
  if (!pausing) return `${when} You pay ${span(charge)}.`;
  const off = hours(peak.start, pauseHours);
  const did = {
    caught: `Off ${off}, so you pay ${span(paid)} instead of ${span(charge)}.`,
    ran: `Missed, the call was to run. You pay ${span(charge)}.`,
    wrongHours: `Missed, off ${off}. You pay ${span(charge)}.`,
  };
  return `${when} ${did[outcome]}`;
}
