import type { MachineDay } from '../data/machine.ts';
import { dollars } from '../ui/words.ts';
import css from './Meaning.module.css';
import { peakValue } from './policy.ts';

const test =
  'https://github.com/FranciscoCastillo41/peakpause/blob/main/train/tests/test_resume.py';
const largeSite = 10;

export function Meaning({ day }: { day: MachineDay | null }) {
  const watts = day && wattsWhileTraining(day);
  return (
    <section className={css.meaning}>
      <div>
        <h2>What it’s worth</h2>
        <p>
          On this Mac, nothing. Homes aren’t charged this way.
          {watts !== null &&
            ` Billed like a large site, the ${Math.round(watts)} watts its GPU draws would save about ${cents(watts)} at one monthly peak.`}{' '}
          The same call is worth about {dollars(Math.round((peakValue * largeSite) / 100) * 100)} to
          a {largeSite} MW site.
        </p>
      </div>
      <div>
        <h2>How we know nothing is lost</h2>
        <p>
          <a href={test}>An automatic test</a> trains the same model twice, once with pauses and
          once without, and both must end up identical.
        </p>
      </div>
    </section>
  );
}

function wattsWhileTraining({ power, asked, opens }: MachineDay) {
  const until = asked ?? opens;
  if (!power || !until) return null;
  const minutes = Math.floor((Date.parse(until) - Date.parse(power.from)) / 60_000);
  const measured = power.watts.slice(0, Math.max(0, minutes)).filter((value) => value !== null);
  return measured.length ? measured.reduce((sum, value) => sum + value, 0) / measured.length : null;
}

function cents(watts: number) {
  const value = Math.round((watts / 1_000_000) * peakValue * 100);
  return value === 1 ? '1 cent' : `${value} cents`;
}
