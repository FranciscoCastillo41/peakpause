import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { readNow, type Run } from '../src/data/now.ts';
import { endingsOf } from '../src/now/endings.ts';
import { lookAt, press, switchAutomatic, type Hands } from '../src/now/moment.ts';
import { followRule, hour, type Site } from '../src/now/rule.ts';
import { causeOf, entriesOf, statusOf, verdictOn } from '../src/now/words.ts';

const data = readNow(JSON.parse(readFileSync('public/data/now.json', 'utf8')));
const site: Site = {
  megawatts: 10,
  zone: 'south',
  earns: 40,
  restart: 10,
  longestHours: 4,
  stopsADay: 3,
};
const alone: Hands = { automatic: false, stopped: [], kept: [] };
const automatic: Hands = { ...alone, automatic: true };

function at(time: number, hands = alone, part: Partial<Site> = {}, date = '2026-12-22') {
  const day = data.days.find((each) => each.date === date);
  if (!day) throw new Error(date);
  return lookAt(data, day, time, { ...site, ...part }, hands);
}
const afternoon = (minutes: number) => 14 * hour + minutes * 60;

const runsOf = (prices: number[]): Run[] =>
  prices.map((south, index) => ({
    at: index * 300,
    until: (index + 1) * 300,
    west: 0,
    north: 0,
    south,
    houston: 0,
  }));
const phases = (prices: number[], part: Partial<Site> = {}) =>
  followRule(runsOf(prices), { ...site, ...part }).map(({ phase }) => phase);

test('stops once running has lost what a stop costs, and starts at the first low price', () => {
  // $120 above the site's earnings loses $10 a MW in one five-minute run.
  expect(phases([20, 160, 160, 160, 40, 160])).toEqual([
    'running',
    'running',
    'off',
    'off',
    'running',
    'running',
  ]);
  expect(phases([160], { restart: 0 })).toEqual(['off']);
});

test('keeps to the owner’s limits until the price has been low once', () => {
  expect(phases([160, 20, 160, 20, 160], { restart: 0, stopsADay: 2 })).toEqual([
    'off',
    'running',
    'off',
    'running',
    'resting',
  ]);
  const long = phases([...Array.from({ length: 14 }, () => 160), 20], {
    restart: 0,
    longestHours: 1,
  });
  expect(long.indexOf('resting')).toBe(12);
  expect(long.at(-1)).toBe('running');
});

test('says keep running until the stop pays, then switch off', () => {
  const early = at(afternoon(7));
  expect(verdictOn(early)).toMatchObject({ off: false, waiting: true });
  expect(statusOf(early, verdictOn(early), false)).toMatch(
    /^Lost \$55 so far\. A stop costs \$100\. Worth stopping at 2:10\sPM if the price stays here\.$/,
  );
  expect(verdictOn(at(afternoon(11)))).toMatchObject({ off: true });
});

test('a stop by hand ends with the price, and one on automatic can be overruled', () => {
  const stopped = press(at(afternoon(11)), alone);
  expect(at(afternoon(30), stopped).isOff).toBe(true);
  expect(at(afternoon(40), stopped).isOff).toBe(false);
  expect(at(afternoon(30), automatic).isOff).toBe(true);
  const overruled = press(at(afternoon(20), automatic), automatic);
  expect(at(afternoon(30), overruled).isOff).toBe(false);
});

test('switching automatic on doesn’t rewrite what the site already did', () => {
  const later = switchAutomatic(at(afternoon(20)), alone);
  expect(at(afternoon(15), later).isOff).toBe(false);
  expect(at(afternoon(25), later).isOff).toBe(true);
});

test('names the full line only once ERCOT has listed it', () => {
  expect(causeOf(at(afternoon(64)), data.fullLine).title).toBe('Not confirmed yet');
  expect(causeOf(at(afternoon(65)), data.fullLine).title).toBe('Confirmed: one power line');
  expect(causeOf(at(afternoon(0) - 60), data.fullLine).title).toBe('Nothing unusual');
});

test('while a jump lasts, no words give its end away', () => {
  const moment = at(afternoon(20), press(at(afternoon(11)), alone));
  const said = JSON.stringify([
    verdictOn(moment),
    causeOf(moment, data.fullLine),
    statusOf(moment, verdictOn(moment), false),
    entriesOf(moment, undefined),
  ]);
  expect(said).not.toContain('2:35');
  expect(said).toContain('to now');
});

test('tomorrow’s call shows only once it was made', () => {
  const call = data.calls['2026-12-24'];
  const rows = (time: number) =>
    entriesOf(at(time, alone, {}, '2026-12-23'), call).map(({ when }) => when);
  expect(rows(20 * hour)).not.toContain('Tomorrow');
  expect(rows(20.2 * hour)).toContain('Tomorrow');
});

test('the dots are the ends of past jumps that lasted at least this long', () => {
  const found = endingsOf(data.jumps, at(afternoon(7)));
  if (!found || found === 'too few') throw new Error('expected dots');
  expect(found.ends).toHaveLength(20);
  expect(Math.min(...found.ends)).toBeGreaterThanOrEqual(afternoon(7));
  expect(endingsOf(data.jumps, at(afternoon(-30)))).toBeNull();
  expect(endingsOf({ south40: [0, 5] }, at(afternoon(7)))).toBe('too few');
});
