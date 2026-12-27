import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
  billNew,
  billToday,
  caughtOf,
  rateInAugust,
  rateRise,
  yearsOf,
  type YearBill,
} from '../src/bill/bill.ts';
import { short, span } from '../src/bill/words.ts';
import { readRecord } from '../src/data/record.ts';
import { ourResult, peakValue, type Site } from '../src/page/policy.ts';
import { startSite } from '../src/page/start.ts';

const history = readRecord(JSON.parse(readFileSync('public/data/record.json', 'utf8')));
const [calendar = [], newest = []] = yearsOf(history);
const kept = ({ charge, paid, off }: YearBill) => charge.low - paid.low - off;

test('Oncor’s rates are the ones checked by hand for the rate reader', () => {
  const questions = readFileSync('../reader/questions/open.jsonl', 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
  const answerTo = (id: string) => questions.find((question) => question.id === id).answer;
  expect(peakValue / 1000).toBeCloseTo(answerTo('open-01'), 4);
  expect(rateInAugust).toBe(answerTo('open-06'));
});

test('shows whole years only, the newest last', () => {
  const ends = yearsOf(history).map((year) => [year[0]?.key, year.at(-1)?.key, year.length]);
  expect(ends).toEqual([
    ['2025-01', '2025-12', 12],
    ['2025-12', '2026-11', 12],
  ]);
});

test('without pausing, four peaks today cost what twelve do at the same rate', () => {
  const [today, next] = [billToday(newest, startSite), billNew(newest, startSite)];
  expect(today.charge.low).toBeCloseTo(peakValue * 12 * startSite.megawatts);
  expect(next.charge.low).toBeCloseTo(today.charge.low);
  expect(next.charge.high).toBeCloseTo(today.charge.low * rateRise(newest));
  expect(today.charge.high).toBe(today.charge.low);
});

test('today only June to September cost anything or are worth a pause', () => {
  const counted = billToday(newest, startSite).months.filter(({ charge }) => charge.low > 0);
  expect(counted.map(({ month }) => month.key)).toEqual([
    '2026-06',
    '2026-07',
    '2026-08',
    '2026-09',
  ]);
  const others = billToday(newest, startSite).months.filter(({ charge }) => charge.low === 0);
  expect(others.every(({ daysOff }) => daysOff === 0)).toBe(true);
});

test.each([40, 100, 250, 500])('agrees with the backtest at $%i for each MWh', (costPerMwh) => {
  const site: Site = { ...startSite, costPerMwh };
  const { caught, dollarsAYear } = ourResult(history, costPerMwh);
  const years = history.months.length / 12;
  expect(kept(billNew(history.months, site))).toBeCloseTo(dollarsAYear * years * site.megawatts, 4);
  expect(caughtOf(history, site)).toMatchObject({ all: caught, allMonths: 45, countedMonths: 16 });
});

test('a site still pays for the part it can’t switch off', () => {
  const bill = billToday(newest, { ...startSite, share: 80 });
  const caught = bill.months.find(({ month, outcome }) => month.key === '2026-08' && outcome);
  expect(caught?.outcome).toBe('caught');
  expect(caught?.paid.low).toBeCloseTo((caught?.charge.low ?? 0) * 0.2);
});

test('the months missed in 2025 are still paid for', () => {
  const missed = billToday(calendar, startSite).months.filter(({ paid }) => paid.low > 0);
  expect(missed.map(({ month }) => month.key)).toEqual(['2025-07', '2025-08']);
});

test('amounts are short, and a span with equal ends is one amount', () => {
  expect([400, 62_608, 999_600, 4_507_805, -12_400].map(short)).toEqual([
    '$0',
    '$63K',
    '$1.00M',
    '$4.51M',
    '−$12K',
  ]);
  expect(span({ low: 751_301, high: 855_000 })).toBe('$751K to $855K');
  expect(span({ low: 10_000, high: 10_100 })).toBe('$10K');
});
