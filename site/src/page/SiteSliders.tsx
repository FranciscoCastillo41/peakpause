import { Slider } from '../ui/Slider.tsx';
import css from './SiteSliders.module.css';
import { siteLimits, type Site } from './policy.ts';

type Props = { site: Site; flipsAt?: number; onChange: (site: Partial<Site>) => void };

export function SiteSliders({ site, flipsAt, onChange }: Props) {
  return (
    <div className={css.sliders}>
      <Slider
        label="Your site"
        text={`${site.megawatts} MW`}
        value={site.megawatts}
        {...siteLimits.megawatts}
        onChange={(megawatts) => onChange({ megawatts })}
      />
      <Slider
        label="Downtime cost"
        text={`$${site.costPerMwh}/MWh`}
        value={site.costPerMwh}
        {...siteLimits.costPerMwh}
        mark={flipsAt}
        onChange={(costPerMwh) => onChange({ costPerMwh })}
      />
    </div>
  );
}
