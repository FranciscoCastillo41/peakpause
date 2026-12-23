import type { ReactNode } from 'react';
import { Row } from '../ui/Rows.tsx';
import { Slider } from '../ui/Slider.tsx';
import { siteLimits, type Site } from './policy.ts';

type Props = {
  site: Site;
  flipsAt?: number;
  notes?: { megawatts: ReactNode; costPerMwh: ReactNode };
  onChange: (site: Partial<Site>) => void;
};

export function SiteSliders({ site, flipsAt, notes, onChange }: Props) {
  const size = `${site.megawatts} MW`;
  const cost = `$${site.costPerMwh}/MWh`;
  return (
    <>
      <Row name="Your site" value={size} note={notes?.megawatts}>
        <Slider
          label="Your site"
          text={size}
          value={site.megawatts}
          {...siteLimits.megawatts}
          onChange={(megawatts) => onChange({ megawatts })}
        />
      </Row>
      <Row name="Downtime cost" value={cost} note={notes?.costPerMwh}>
        <Slider
          label="Downtime cost"
          text={cost}
          value={site.costPerMwh}
          {...siteLimits.costPerMwh}
          mark={flipsAt}
          onChange={(costPerMwh) => onChange({ costPerMwh })}
        />
      </Row>
    </>
  );
}
