import { globSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const themes = ['light', 'dark'] as const;
type Theme = (typeof themes)[number];

const tokens = readFileSync('src/tokens.css', 'utf8');
const styles = globSync('src/**/*.css').map((path) => readFileSync(path, 'utf8'));
const defined = [...tokens.matchAll(/^\s*(--[\w-]+):/gm)].map((match) => match[1]);
const used = new Set(styles.join('\n').match(/(?<=var\()--[\w-]+/g));

const colour = String.raw`oklch\(([\d.]+)% ([\d.]+) ([\d.]+)deg\)`;

function luminance(token: string, theme: Theme): number {
  const pair = new RegExp(`--${token}: light-dark\\(${colour}, ${colour}\\)`).exec(tokens);
  if (!pair) throw new Error(`--${token} is not a light-dark() pair of oklch colours`);
  const [l, chroma, hue] = pair.slice(theme === 'light' ? 1 : 4).map(Number) as [
    number,
    number,
    number,
  ];
  return fromOklch(l / 100, chroma, (hue * Math.PI) / 180);
}

function fromOklch(lightness: number, chroma: number, hue: number): number {
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const red = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const green = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const blue = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  const [r, g, bl] = [red, green, blue].map((part) => Math.min(1, Math.max(0, part))) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
}

function contrast(front: string, back: string, theme: Theme): number {
  const [low, high] = [luminance(front, theme), luminance(back, theme)].toSorted(
    (one, other) => one - other,
  ) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

const backgrounds = ['canvas', 'surface', 'raised', 'hover'];
const text = ['ink', 'ink-muted', 'ink-faint', 'miss'].flatMap((front) =>
  backgrounds.map((back) => [front, back, 4.5] as const),
);
const edges = backgrounds.map((back) => ['control', back, 3] as const);

// The accent only colors large text and chart marks, which WCAG asks 3:1 of.
const graphics = [
  ['accent', 'surface', 3],
  ['mark', 'surface', 3],
] as const;

test.each(themes)('%s colours meet WCAG AA contrast', (theme) => {
  const misses = [...text, ...edges, ...graphics]
    .filter(([front, back, minimum]) => contrast(front, back, theme) < minimum)
    .map(([front, back]) => `${front} on ${back}: ${contrast(front, back, theme).toFixed(2)}`);
  expect(misses).toEqual([]);
});

test('the contrast maths agrees with a known pair', () => {
  expect(fromOklch(1, 0, 0)).toBeCloseTo(1, 3);
  expect(fromOklch(0.5999, 0, 0)).toBeCloseTo(0.2159, 3);
});

test('every token is used and every used token exists', () => {
  expect(defined.filter((name) => !used.has(name as string))).toEqual([]);
  expect([...used].filter((name) => !defined.includes(name))).toEqual([]);
});

test('no motion lasts longer than 200 ms', () => {
  const durations = [...tokens.matchAll(/: (\d+)ms;/g)].map((match) => Number(match[1]));
  expect(durations.length).toBeGreaterThan(0);
  expect(Math.max(...durations)).toBeLessThanOrEqual(200);
});
