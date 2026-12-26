import { expect, test } from 'vitest';
import type { LoggedCall } from '../src/data/calls.ts';
import { judgeMonths, type LiveDay } from '../src/data/liveMonths.ts';
import { judgeDay, judgeMonth } from '../src/page/liveVerdict.ts';

const quiet = 50_000;
const flat = (peak: number, at: number) =>
  Array.from({ length: 24 }, (_, hour) => (hour === at ? peak : 40_000));

type Entry = Partial<LoggedCall> & { day: string; peaks: number[]; at?: number };

// The demand of every day so far peaks at one hour, and the evening's last 5 hours are estimates.
function entry({ day, peaks, at = 7, ...rest }: Entry): LoggedCall {
  return {
    day,
    chance: 0.5,
    made_at: `${day}T00:00:00-06:00`,
    window_start: 7,
    hourly_forecast_mw: flat(60_000, 7),
    ahead_mw: [],
    later_mw: null,
    peaks_so_far_mw: peaks,
    highest_hours_so_far: peaks.map(() => at),
    hourly_so_far_mw: peaks.map((peak) => flat(peak, at)),
    hours_of_today_estimated: 5,
    ...rest,
  };
}

const placesOf = (calls: LoggedCall[]) =>
  judgeMonths(calls).map(({ days }) => days.map(({ place }) => place));

test('a call waits until its day is measured, and is then beaten or the highest so far', () => {
  const calls = [
    entry({ day: '2027-01-03', peaks: [60_000, quiet] }),
    entry({ day: '2027-01-04', peaks: [60_000, quiet, 65_000] }),
    entry({ day: '2027-01-05', peaks: [60_000, quiet, 65_000, quiet] }),
  ];
  expect(placesOf(calls)).toEqual([['top', 'beaten', 'waiting']]);
  expect(judgeMonths(calls)[0]).toMatchObject({
    state: 'open',
    top: { date: '2027-01-03', highest: 7 },
  });
});

test('a day waits one evening more when its estimated hours come close to the high', () => {
  const first = entry({ day: '2027-01-03', peaks: [60_000, quiet] });
  const close = entry({ day: '2027-01-04', peaks: [60_000, quiet, 58_000], at: 20 });
  expect(placesOf([first, close])).toEqual([['waiting', 'waiting']]);
  const measured = entry({ day: '2027-01-05', peaks: [60_000, quiet, 58_000, quiet] });
  expect(placesOf([first, close, measured])).toEqual([['beaten', 'beaten', 'waiting']]);
});

test('a day without logged hours waits, because its estimates are unknown', () => {
  const { hourly_so_far_mw: _, ...older } = entry({ day: '2027-01-03', peaks: [60_000, quiet] });
  expect(placesOf([entry({ day: '2027-01-02', peaks: [60_000] }), older])).toEqual([
    ['waiting', 'waiting'],
  ]);
});

const january = Array.from({ length: 31 }, () => quiet).with(20, 65_000);
const lastEvening = entry({ day: '2027-02-01', peaks: january });
const nextEvening = entry({
  day: '2027-02-02',
  peaks: [quiet],
  last_month_end_hourly_mw: flat(quiet, 7),
});
const calls = [entry({ day: '2027-01-21', peaks: january.slice(0, 20) }), lastEvening];

test('a month settles once its last day is measured, and never on estimates', () => {
  const busyEnd = { ...lastEvening, hourly_so_far_mw: january.map(() => flat(64_000, 20)) };
  const [estimated] = judgeMonths([entry({ day: '2027-01-21', peaks: [] }), busyEnd]);
  expect(estimated?.state).toBe('open');
  const higher = { ...nextEvening, last_month_end_hourly_mw: flat(66_000, 20) };
  const [measured] = judgeMonths([entry({ day: '2027-01-21', peaks: [] }), busyEnd, higher]);
  expect(measured).toMatchObject({ state: 'settled', top: { date: '2027-01-31', highest: 20 } });
});

test('a month with missing demand is never settled', () => {
  const gap = {
    ...lastEvening,
    peaks_so_far_mw: [...january].map((peak, day) => (day === 4 ? null : peak)),
  };
  const [month] = judgeMonths([entry({ day: '2027-01-21', peaks: [] }), gap, nextEvening]);
  expect(month?.state).toBe('unclear');
  expect(month && judgeMonth(month, 100).words).toContain('can’t be settled');
});

test('evenings without a call are listed, and a peak on one is missed', () => {
  const [month] = judgeMonths([
    entry({ day: '2027-01-20', peaks: january.slice(0, 19) }),
    lastEvening,
    nextEvening,
  ]);
  const missed = month?.days.find(({ date }) => date === '2027-01-21');
  expect(missed).toMatchObject({ call: null, place: 'top' });
  expect(month && judgeMonth(month, 100)).toMatchObject({ outcome: 'ran' });
  expect(month && judgeMonth(month, 100).words).toContain('there was no call');
});

test('a peak from before the first call counts neither way', () => {
  const [month] = judgeMonths([entry({ day: '2027-01-25', peaks: [] }), lastEvening, nextEvening]);
  const verdict = month && judgeMonth(month, 100);
  expect(verdict?.words).toContain('before the calls began');
  expect(verdict?.outcome).toBeUndefined();
});

test('a settled month says whether its peak was caught', () => {
  const [month] = judgeMonths([...calls, nextEvening]);
  expect(month && judgeMonth(month, 100)).toEqual({
    words: 'Peak caught. It was Thu, Jan 21 at 7\u00a0AM, with 1 day off.',
    outcome: 'caught',
  });
});

const day: LiveDay = {
  date: '2027-01-21',
  call: { chance: 0.5, start: 7, expected: 60 },
  highest: 7,
  place: 'top',
};

test.each([
  [day, 'Peak caught', 'Highest day so far, and the site was off'],
  [{ ...day, highest: 9 }, 'off at the wrong hours', 'but off at the wrong hours'],
  [
    { ...day, call: { chance: 0.001, start: 7, expected: 60 } },
    'the call was to run',
    'but the call was to run',
  ],
])('the highest day is only caught or missed once the month is settled', (each, done, open) => {
  expect(judgeDay(each, 'settled', 100).words).toContain(done);
  const waiting = judgeDay(each, 'open', 100);
  expect(waiting.words).toContain(open);
  expect(waiting.outcome).toBeUndefined();
});

test('a beaten day is final whatever the month still does', () => {
  const beaten: LiveDay = { ...day, place: 'beaten' };
  expect(judgeDay(beaten, 'open', 100).words).toBe('Not the peak, so 2 hours off for nothing');
  const run = { ...beaten, call: { chance: 0.001, start: 7, expected: 60 } };
  expect(judgeDay(run, 'open', 100).words).toBe('Right, it wasn’t the peak');
});
