import type { Moment } from './moment.ts';

const quarter = 900;
const dots = 20;
const fewest = 40;

// `ends` holds one time for each 1 in 20 past jumps that had lasted this long: when it was over.
export type Endings = { total: number; ends: number[]; half: number };

export function endingsOf(
  jumps: { [zoneAndPrice: string]: number[] },
  { jump, site, time }: Moment,
): Endings | 'too few' | null {
  if (!jump) return null;
  const passed = time - jump.from;
  const lasted = Math.floor(passed / quarter);
  const counts = jumps[`${site.zone}${site.earns}`] ?? [];
  const longer = counts.map((count, index) => (index >= lasted ? count : 0));
  const total = longer.reduce((sum, count) => sum + count, 0);
  if (total < fewest) return 'too few';
  const ends = Array.from({ length: dots }, (_, dot) => {
    let left = ((dot + 0.5) / dots) * total;
    const index = longer.findIndex((count) => (left -= count) <= 0);
    return jump.from + (index + 1) * quarter;
  });
  return { total, ends, half: (ends[dots / 2 - 1] ?? 0) - time };
}
