import type { CallDay } from '../data/record.ts';
import { Button } from '../ui/Button.tsx';
import { clock, monthName, shortDay, signedDollars } from '../ui/words.ts';
import css from './After.module.css';
import { OutcomeMark } from './OutcomeMark.tsx';
import { pauseCost, peakValue, type MonthResult, type Site } from './policy.ts';

type Props = {
  day: CallDay;
  result: MonthResult;
  site: Site;
  revealed: boolean;
  onReveal: (revealed: boolean) => void;
};

const endings = {
  caught: 'The site was off.',
  ran: 'The call was to keep running.',
  wrongHours: 'The site was off that day, but at the wrong hours.',
};

export function After({ day, result, site, revealed, onReveal }: Props) {
  const { month, outcome } = result;
  const { peak, key } = month;
  const name = monthName(key);
  const when = day.date === peak.date ? 'that day' : shortDay(peak.date);
  return (
    <section className={css.after} aria-live="polite">
      <h2 className={css.title}>What happened</h2>
      <p className={css.story}>
        {revealed ? (
          <>
            <OutcomeMark outcome={outcome} />
            {name} peaked {when} at {clock(peak.highest)}. {endings[outcome]}
          </>
        ) : (
          'This is a past evening, so the answer is known.'
        )}
      </p>
      {revealed && <Sums result={result} site={site} name={name} />}
      <Button shortcut="W" onPress={() => onReveal(!revealed)}>
        {revealed ? 'Hide' : `Show ${name}’s peak`}
      </Button>
    </section>
  );
}

export function NotYet({ month }: { month: string }) {
  return (
    <section className={css.after}>
      <h2 className={css.title}>What happened</h2>
      <p className={css.story}>
        Nobody knows yet. The peak of {monthName(month)} is only certain once the month is over.
      </p>
    </section>
  );
}

function Sums({ result, site, name }: { result: MonthResult; site: Site; name: string }) {
  const { outcome, pauses, dollars } = result;
  const caught = outcome === 'caught';
  const sums = [
    [caught ? 'Peak caught' : 'Peak missed', caught ? peakValue * site.megawatts : 0],
    [`${pauses} ${pauses === 1 ? 'day' : 'days'} off`, -pauses * pauseCost(site)],
    [`${name} total`, dollars],
  ] as const;
  return (
    <dl className={css.sums}>
      {sums.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{signedDollars(value)}</dd>
        </div>
      ))}
    </dl>
  );
}
