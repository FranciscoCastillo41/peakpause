import backtest from '../../../reports/backtest.json';
import { Button } from '../ui/Button.tsx';
import { Chance } from '../ui/Chance.tsx';
import { Credits } from '../ui/Credits.tsx';
import { Evidence } from '../ui/Evidence.tsx';
import { NumberField } from '../ui/NumberField.tsx';
import { Verdict } from '../ui/Verdict.tsx';
import { useState } from 'react';
import css from './Sample.module.css';

const swatches = [
  ['Canvas', css.canvas],
  ['Surface', css.surface],
  ['Ink', css.ink],
  ['Muted ink', css.inkMuted],
  ['Accent', css.accent],
  ['Problem', css.problem],
] as const;

const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

export function Sample() {
  return (
    <main className={css.page}>
      <header className={css.section}>
        <h1 className={css.display}>Sample sheet</h1>
        <p className={css.prose}>
          Every part the public page may use, drawn with the real rules. The checks run on this
          sheet until the page exists.
        </p>
      </header>
      <Type />
      <Color />
      <Calls />
      <Controls />
      <Numbers />
      <footer className={css.prose}>
        <Credits />
      </footer>
    </main>
  );
}

function Type() {
  return (
    <section className={css.section}>
      <h2 className={css.heading}>Heading, one per section</h2>
      <h3 className={css.title}>Title, for a panel</h3>
      <p className={css.prose}>
        Body text stays at a comfortable reading size on a phone and never runs wider than about
        sixty-six characters, so the eye finds the next line without effort.
      </p>
    </section>
  );
}

function Color() {
  return (
    <section className={css.section}>
      <h2 className={css.heading}>Color</h2>
      <ul className={css.swatches}>
        {swatches.map(([name, fill]) => (
          <li key={name} className={css.swatch}>
            <svg className={css.chip} aria-hidden="true">
              <rect className={fill} width="100%" height="100%" rx={6} />
            </svg>
            {name}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Calls() {
  return (
    <section className={css.section}>
      <h2 className={css.heading}>A call, in every state</h2>
      <div className={css.row}>
        <Verdict state="pause" />
        <Verdict state="run" />
        <Verdict state="missing" />
        <Verdict state="expired" />
      </div>
      <div className={css.panel}>
        <Evidence kind="example" note="chance that tomorrow holds the month's peak">
          <Chance chance={0.32} />
        </Evidence>
      </div>
    </section>
  );
}

function Controls() {
  const [presses, setPresses] = useState(0);
  return (
    <section className={css.section}>
      <h2 className={css.heading}>Controls</h2>
      <NumberField label="Site size" unit="MW" min={1} max={75} initial={10} />
      <div className={css.row}>
        <Button primary onClick={() => setPresses(presses + 1)}>
          Main action
        </Button>
        <Button onClick={() => setPresses(0)}>Other action</Button>
      </div>
      <output className={css.prose}>Presses: {presses}</output>
    </section>
  );
}

function Numbers() {
  return (
    <section className={css.section}>
      <h2 className={css.heading}>Numbers</h2>
      <Evidence kind="backtest" note={`${backtest.months} months, not live results`}>
        <table className={css.table}>
          <thead>
            <tr>
              <th scope="col">Cost of pausing</th>
              <th scope="col">Method</th>
              <th scope="col" className={css.number}>
                Per MW a year
              </th>
            </tr>
          </thead>
          <tbody>
            {backtest.policies.map((policy) => (
              <tr key={`${policy.pause_cost_per_mwh} ${policy.method}`}>
                <td>{dollars.format(policy.pause_cost_per_mwh)} per MWh</td>
                <td>{policy.method}</td>
                <td className={css.number}>{dollars.format(policy.net_dollars_per_mw_year)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Evidence>
    </section>
  );
}
