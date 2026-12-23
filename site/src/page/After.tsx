import type { Day } from '../data/record.ts';
import { Button } from '../ui/Button.tsx';
import { Section } from '../ui/Section.tsx';
import { clock, monthName, shortDay, signedDollars } from '../ui/words.ts';
import css from './After.module.css';
import { pauseCost, peakValue, type MonthResult, type Site } from './policy.ts';

type Props = {
  day: Day;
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
  const { peak, key } = result.month;
  const name = monthName(key);
  const when = day === peak ? 'that day' : shortDay(peak.date);
  const lead = revealed
    ? `${name} peaked ${when} at ${clock(peak.highest)}. ${endings[result.outcome]}`
    : 'This is a past evening. See how the call turned out.';
  return (
    <div aria-live="polite">
      <Section title="What happened" lead={lead}>
        {revealed && <Sums result={result} site={site} name={name} />}
        <div className={css.action}>
          <Button onPress={() => onReveal(!revealed)}>
            {revealed ? 'Hide' : `Show ${name}’s peak`}
          </Button>
        </div>
      </Section>
    </div>
  );
}

function Sums({ result, site, name }: { result: MonthResult; site: Site; name: string }) {
  const { outcome, pauses, dollars } = result;
  const caught = outcome === 'caught';
  const sums = [
    [caught ? 'Peak caught' : 'Peak missed', caught ? peakValue * site.megawatts : 0],
    [`${pauses} ${pauses === 1 ? 'day' : 'days'} switched off`, -pauses * pauseCost(site)],
    [name, dollars],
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
