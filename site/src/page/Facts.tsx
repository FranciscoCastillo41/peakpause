import type { MachineDay } from '../data/machine.ts';
import { lasting, secondOf } from '../ui/words.ts';
import css from './Facts.module.css';
import { isIntact } from './machineWords.ts';

type Fact = readonly [name: string, note: string, value: string];
const whole = new Intl.NumberFormat('en-US');

const secondsBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 1000);

function apart(from: string | null, to: string | null, words: string) {
  if (!from || !to) return '';
  const seconds = secondsBetween(from, to);
  return seconds > 0 ? `${lasting(seconds)} ${words}` : '';
}

function listFacts(day: MachineDay): Fact[] {
  const { opens, closes, asked, gone, back, stoppedAt, resumedAt, fingerprint } = day;
  const intact = isIntact(day);
  return [
    asked && (['Asked to stop', apart(asked, opens, 'before'), secondOf(asked)] as const),
    gone && (['Stopped', apart(asked, gone, 'later'), secondOf(gone)] as const),
    back && (['Running again', apart(closes, back, 'after the pause'), secondOf(back)] as const),
    stoppedAt !== null &&
      ([
        'Training step',
        resumedAt === stoppedAt ? 'saved and resumed' : 'saved',
        whole.format(stoppedAt),
      ] as const),
    fingerprint &&
      (['Saved file', intact ? 'same one loaded again' : '', fingerprint.slice(0, 8)] as const),
  ].filter((fact): fact is Fact => Boolean(fact));
}

export function Facts({ day }: { day: MachineDay }) {
  const facts = listFacts(day);
  if (!facts.length) return null;
  return (
    <dl className={css.facts}>
      {facts.map(([name, note, value]) => (
        <div key={name}>
          <dt>
            {name} <span className={css.note}>{note}</span>
          </dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
