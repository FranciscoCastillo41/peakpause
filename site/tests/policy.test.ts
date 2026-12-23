import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import backtest from '../../reports/backtest.json';
import policy from '../src/data/policy.json';
import { readRecord, type RecordFile } from '../src/data/record.ts';
import { ercotRuleResult, leadMayBeLuckBelow, ourResult } from '../src/page/policy.ts';

const file: RecordFile = JSON.parse(readFileSync('public/data/record.json', 'utf8'));
const history = readRecord(file);

const methods = backtest.policies.flatMap((each) => {
  if (each.method === 'forecast') return [{ ...each, result: ourResult }];
  return each.method.startsWith('ERCOT') ? [{ ...each, result: ercotRuleResult }] : [];
});

test.each(methods)(
  'the page works out what the backtest did: $method at $pause_cost_per_mwh',
  ({ result, ...expected }) => {
    const { caught, hoursAYear, dollarsAYear } = result(history, expected.pause_cost_per_mwh);
    expect(caught).toBe(expected.peaks_caught);
    expect(Math.round(hoursAYear)).toBe(expected.hours_paused_per_year);
    expect(Math.round(dollarsAYear)).toBe(expected.net_dollars_per_mw_year);
  },
);

test('both methods are checked at every cost', () => {
  expect(methods).toHaveLength(8);
});

test('the record covers exactly the months in the backtest', () => {
  expect(history.months).toHaveLength(backtest.months);
  expect(history.days[0]?.date).toBe(backtest.first_day);
  expect(history.days.at(-1)?.date).toBe(backtest.last_day);
});

test('the hit rate behind the call is the measured one, rounded', () => {
  expect(policy.window_hit_rate).toBeCloseTo(backtest.window_hit_rate_on_peak_days, 2);
});

test('the lead is only claimed where luck would not explain it', () => {
  expect(leadMayBeLuckBelow).toBe(250);
});
