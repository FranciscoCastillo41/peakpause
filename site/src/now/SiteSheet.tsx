import { zones, type PastYear } from './data.ts';
import { Badge } from '../ui/Badge.tsx';
import { Select } from '../ui/Select.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { dollars } from '../ui/words.ts';
import css from './SiteSheet.module.css';
import { stopCost } from './moment.ts';
import { nearestCounted, type Limits, type Site } from './rule.ts';
import { zoneNames } from './words.ts';

type Props = {
  site: Site;
  past: PastYear[];
  onChange: (part: Partial<Limits>) => void;
  onClose: () => void;
};

const plain = (values: number[]) => values.map((value) => [value, String(value)] as const);
const restarts = [0, 10, 25, 50, 100].map(
  (value) => [value, value ? `$${value} a MW` : 'Nothing'] as const,
);
const longest = [1, 2, 4, 8].map((count) => [count, `${count} h`] as const);

export function SiteSheet({ site, past, onChange, onClose }: Props) {
  return (
    <Sheet title="Zone and stop limits" onClose={onClose}>
      <div className={css.body}>
        <Select
          label="Texas zone"
          value={site.zone}
          options={zones.map((zone) => [zone, zoneNames[zone]] as const)}
          onChange={(zone) => onChange({ zone })}
        />
        <Select
          label="One stop and restart loses"
          value={site.restart}
          options={restarts}
          onChange={(restart) => onChange({ restart })}
        />
        <Select
          label="Longest stop for a price"
          value={site.longestHours}
          options={longest}
          onChange={(longestHours) => onChange({ longestHours })}
        />
        <Select
          label="Most stops a day for a price"
          value={site.stopsADay}
          options={plain([1, 2, 3, 5, 10])}
          onChange={(stopsADay) => onChange({ stopsADay })}
        />
        <Past site={site} past={past} />
      </div>
    </Sheet>
  );
}

function Past({ site, past }: Pick<Props, 'site' | 'past'>) {
  const earns = nearestCounted(site.earns);
  const years = past.filter(
    (each) => each.zone === site.zone && each.earns === earns && each.restart === site.restart,
  );
  const amount = (perMegawatt: number) =>
    `${perMegawatt < 0 ? '−' : ''}${dollars(perMegawatt * site.megawatts)}`;
  const assumes = site.restart
    ? `${dollars(stopCost(site))} is taken off for every stop.`
    : 'A stop is assumed to cost nothing.';
  return (
    <section className={css.past} data-evidence="backtest">
      <h3>
        What {site.megawatts} MW in {zoneNames[site.zone]} would have saved, at ${earns} for each
        MWh <Badge>Backtest</Badge>
      </h3>
      <table>
        <thead>
          <tr>
            <th scope="col">Year</th>
            <th scope="col">Evening call</th>
            <th scope="col">Price rule</th>
            <th scope="col">Both</th>
          </tr>
        </thead>
        <tbody>
          {years.map(({ year, call, rule, both }) => (
            <tr key={year}>
              <th scope="row">{year}</th>
              <td>{amount(call)}</td>
              <td>{amount(rule)}</td>
              <td>{amount(both)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        {assumes} Your two limits aren&rsquo;t applied. The call and the rule sometimes want the
        same hours, so the last column isn&rsquo;t their sum. 2023 had unusually high prices.
        December 2023, January 2024 and December 2026 aren&rsquo;t in it. Peaks are valued as if
        billing on 12 monthly peaks already applied.
      </p>
    </section>
  );
}
