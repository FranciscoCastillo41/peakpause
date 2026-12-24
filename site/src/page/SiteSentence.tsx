import { useState } from 'react';
import { Slider } from '../ui/Slider.tsx';
import css from './SiteSentence.module.css';
import { siteLimits, type Site } from './policy.ts';

type Props = {
  site: Site;
  flipsAt?: number;
  notes: { [part in keyof Site]: string };
  onChange: (site: Partial<Site>) => void;
};

const labels = { megawatts: 'Your site', costPerMwh: 'Downtime cost' };

export function SiteSentence({ site, flipsAt, notes, onChange }: Props) {
  const [open, setOpen] = useState<keyof Site | null>(null);
  const words = { megawatts: `${site.megawatts} MW`, costPerMwh: `$${site.costPerMwh}` };
  const number = (part: keyof Site) => (
    <button
      type="button"
      className={css.number}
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
        For a {number('megawatts')} site that loses {number('costPerMwh')} for each MWh off.
      </p>
      {open && (
        <div className={css.change}>
          <Slider
            label={labels[open]}
            text={words[open]}
            value={site[open]}
            {...siteLimits[open]}
            mark={open === 'costPerMwh' ? flipsAt : undefined}
            onChange={(value) => onChange({ [open]: value })}
          />
          <p className={css.note}>{notes[open]}</p>
        </div>
      )}
    </div>
  );
}
