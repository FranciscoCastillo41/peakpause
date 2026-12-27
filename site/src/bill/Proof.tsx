import type { ReactNode } from 'react';
import { peakValue } from '../page/policy.ts';
import { percent } from '../ui/words.ts';
import css from './Proof.module.css';
import { rateInAugust, type Caught } from './bill.ts';

const filing = (name: string, page: number) =>
  `https://interchange.puc.texas.gov/Documents/${name}.PDF#page=${page}`;

type Fact = { name: string; text: string; source: string; link?: string };

const dates: Fact[] = [
  {
    name: 'Today',
    text: 'June to September peaks set next year’s charge',
    source: 'Oncor’s rules, 2023 copy',
    link: filing('54817_28_1322201', 82),
  },
  {
    name: 'By June 1, 2027',
    text: 'Oncor asks the state for rates on twelve peaks',
    source: 'The state’s order, page 198',
    link: filing('58000_89_1711276', 99),
  },
  {
    name: 'By Dec 1, 2027',
    text: 'ERCOT reports the first twelve peaks, October 2026 to September 2027',
    source: 'The state’s order, page 191',
    link: filing('58000_89_1711276', 92),
  },
  {
    name: 'No date yet',
    text: 'Your own bill switches to twelve peaks',
    source: 'Not in any document we read',
  },
];

const eachKilowatt = (rate: number) => `$${rate.toFixed(2)}`;

type Props = { rise: number; caught: Caught; children: ReactNode };

const numbersOf = ({ rise, caught }: Omit<Props, 'children'>): Fact[] => [
  {
    name: eachKilowatt(peakValue / 1000),
    text: `Rate per kW each month, held for a year, for sites on lines of 60 kV or more. It was ${eachKilowatt(rateInAugust)} in August and can change twice a year`,
    source: 'Oncor’s sheet, October 2026',
    link: filing('59249_105_1676040', 8),
  },
  {
    name: 'Low end',
    text: 'Under the new rules, the rate stays the same',
    source: 'Our assumption',
  },
  {
    name: 'High end',
    text: `A rate ${percent(rise - 1)} higher: the same total cost spread over twelve peaks, which are lower than summer’s four. The real rate can land outside both ends`,
    source: 'Our estimate, from ERCOT’s demand',
  },
  {
    name: `${caught.counted} of ${caught.countedMonths}`,
    text: `Summer peaks our calls caught since 2023, and ${caught.all} of ${caught.allMonths} of all monthly peaks. The method was chosen on these same months`,
    source: 'Backtest',
  },
];

export function Proof({ children, ...numbers }: Props) {
  return (
    <div className={css.proof}>
      <section>
        <h2 className={css.title}>When it changes</h2>
        <Facts facts={dates} />
      </section>
      <section>
        <h2 className={css.title}>Where the numbers come from</h2>
        <Facts facts={numbersOf(numbers)} />
        <div className={css.more}>{children}</div>
      </section>
      <p className={css.limits}>
        Only the charge for the high-voltage grid. Energy, local delivery and fixed fees are left
        out. Assumes the site draws its full size at every peak. New sites of 75 MW or more pay for
        at least 85% of what they contracted, so pausing saves them little. Not billing advice.
      </p>
    </div>
  );
}

const Facts = ({ facts }: { facts: Fact[] }) => (
  <dl>
    {facts.map(({ name, text, source, link }) => (
      <div key={name} className={css.fact}>
        <dt>{name}</dt>
        <dd className={css.text}>{text}</dd>
        <dd className={css.source}>{link ? <a href={link}>{source}</a> : source}</dd>
      </div>
    ))}
  </dl>
);
