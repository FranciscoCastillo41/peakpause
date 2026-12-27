import { useState } from 'react';
import { Slider } from '../ui/Slider.tsx';
import css from './SiteSentence.module.css';
import { kindNames, kinds, siteLimits, type Site } from './policy.ts';

type Part = keyof Site;
type Props = {
  site: Site;
  flipsAt?: number;
  notes?: { [part in Part]?: string };
  onChange: (site: Partial<Site>) => void;
};

const labels: { [part in Part]: string } = {
  megawatts: 'Your site',
  kind: 'Type of site',
  share: 'Can switch off',
  costPerMwh: 'Downtime cost',
};

const usualNotes: { [part in Part]: string } = {
  megawatts: 'What it draws when everything runs',
  kind: 'Fills in our guess for the other three. Change any of them.',
  share: 'The part that is off for the two hours',
  costPerMwh: 'What an hour off loses for each MW, such as sales or overtime',
};

const wordsFor = ({ megawatts, kind, share, costPerMwh }: Site): { [part in Part]: string } => ({
  megawatts: `${megawatts} MW`,
  kind: kinds[kind].name,
  share: share === 100 ? 'all of it' : `${share}% of it`,
  costPerMwh: `$${costPerMwh}`,
});

export function SiteSentence(props: Props) {
  const [open, setOpen] = useState<Part | null>(null);
  const words = wordsFor(props.site);
  const word = (part: Part) => (
    <button
      type="button"
      className={css.word}
      aria-expanded={open === part}
      aria-label={`${labels[part]}, ${words[part]}`}
      onClick={() => setOpen(open === part ? null : part)}
    >
      {words[part]}
    </button>
  );
  return (
    <div className={css.site}>
      <p className={css.words}>
        For a {word('megawatts')} {word('kind')} that can switch off {word('share')} and loses{' '}
        {word('costPerMwh')} for each MWh off.
      </p>
      {open && <Change {...props} part={open} text={words[open]} />}
    </div>
  );
}

function Change({
  site,
  flipsAt,
  notes,
  onChange,
  part,
  text,
}: Props & { part: Part; text: string }) {
  return (
    <div className={css.change}>
      {part === 'kind' ? (
        <Kinds chosen={site.kind} onChange={onChange} />
      ) : (
        <Slider
          label={labels[part]}
          text={text}
          value={site[part]}
          {...siteLimits[part]}
          mark={part === 'costPerMwh' ? flipsAt : undefined}
          onChange={(value) => onChange({ [part]: value })}
        />
      )}
      <p className={css.note}>{notes?.[part] ?? usualNotes[part]}</p>
    </div>
  );
}

function Kinds({ chosen, onChange }: { chosen: Site['kind'] } & Pick<Props, 'onChange'>) {
  return (
    <ul className={css.kinds} aria-label={labels.kind}>
      {kindNames.map((kind) => {
        const { name, ...guess } = kinds[kind];
        return (
          <li key={kind}>
            <button
              type="button"
              className={css.kind}
              aria-pressed={kind === chosen}
              onClick={() => onChange({ kind, ...guess })}
            >
              <span className={css.face}>{name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
