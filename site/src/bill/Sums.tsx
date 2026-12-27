import { pauseHours } from '../page/policy.ts';
import css from './Sums.module.css';
import type { Span, YearBill } from './bill.ts';
import { short, span } from './words.ts';

const rows: [name: string, value: (bill: YearBill) => string][] = [
  ['Never pause', ({ charge }) => span(charge)],
  ['Pause on our calls', ({ paid }) => span(paid)],
  [`Pauses, ${pauseHours} hours each`, ({ hours }) => String(hours / pauseHours)],
  ['What pausing costs', ({ off }) => short(off)],
];

const ahead = ({ charge, paid, off }: YearBill): Span => ({
  low: charge.low - paid.low - off,
  high: charge.high - paid.high - off,
});

export function Sums({ today, next }: { today: YearBill; next: YearBill }) {
  return (
    <table className={css.sums}>
      <thead className={css.head}>
        <tr>
          <th scope="col">A year</th>
          <th scope="col">Today</th>
          <th scope="col">New rules</th>
        </tr>
      </thead>
      <tbody className={css.rows}>
        {rows.map(([name, value]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td>{value(today)}</td>
            <td>{value(next)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot className={css.total}>
        <tr>
          <th scope="row">You come out ahead</th>
          <td>{span(ahead(today))}</td>
          <td>{span(ahead(next))}</td>
        </tr>
      </tfoot>
    </table>
  );
}
