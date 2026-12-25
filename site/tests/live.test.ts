import { expect, test } from 'vitest';
import { readLog } from '../src/data/calls.ts';
import { openLive } from '../src/page/evenings.ts';
import { missingDay, momentOf, standingOf } from '../src/page/standing.ts';
import { liveLog } from './liveLog.ts';

const call = { date: '2027-01-05', start: 7 };

test.each([
  ['2027-01-04T18:40', 'tomorrow'],
  ['2027-01-04T23:59', 'tomorrow'],
  ['2027-01-05T00:00', 'today'],
  ['2027-01-05T08:59', 'today'],
  ['2027-01-05T09:00', 'over'],
  ['2027-01-05T21:59', 'over'],
  ['2027-01-05T22:00', 'missing'],
  ['2027-01-06T07:00', 'missing'],
])('at %s in Texas, the call for January 5 is: %s', (time, standing) => {
  expect(standingOf(call, momentOf(new Date(`${time}-06:00`)))).toBe(standing);
});

test('hours that end after the last try still count until they are over', () => {
  const late = { date: '2027-01-05', start: 21 };
  expect(standingOf(late, { date: '2027-01-05', hour: 22 })).toBe('today');
  expect(standingOf(late, { date: '2027-01-05', hour: 23 })).toBe('missing');
});

test('names the day that has no call, before and after the evening runs', () => {
  expect(missingDay(momentOf(new Date('2027-01-06T21:59-06:00')))).toBe('2027-01-06');
  expect(missingDay(momentOf(new Date('2027-01-31T22:00-06:00')))).toBe('2027-02-01');
});

test('Texas summer time is used in summer', () => {
  expect(momentOf(new Date('2027-07-01T04:30Z'))).toEqual({ date: '2027-06-30', hour: 23 });
});

test('counts missed evenings, and keeps the count when older calls are left out', () => {
  const file = readLog(liveLog([4, 5, 8]));
  expect(file).toMatchObject({ first: '2027-01-04', made: 3, missed: 2 });
  expect(readLog('')).toEqual({ first: null, made: 0, missed: 0, calls: [], months: [] });
});

test('a live evening holds what was known then, and nothing after', () => {
  const { calls } = readLog(liveLog([4, 5]));
  const opened = openLive(calls, '2027-01-05');
  expect(opened?.month.days).toHaveLength(31);
  expect(opened?.month.days.filter(({ peak }) => peak !== null)).toHaveLength(4);
  expect(opened?.day.monthHigh).toBe(Math.max(...(calls[1]?.peaksSoFar ?? []).map(Number)));
  expect(opened?.ending).toBeNull();
});

test('a day with missing demand stays empty and never counts as the high', () => {
  const [evening] = readLog(liveLog([5])).calls;
  if (!evening) throw new Error('no call');
  const opened = openLive([{ ...evening, peaksSoFar: [null, 60, null, 58] }], evening.date);
  expect(opened?.month.days.slice(0, 5).map(({ peak }) => peak)).toEqual([
    null,
    60,
    null,
    58,
    null,
  ]);
  expect(opened?.month.days.slice(0, 5).map(({ monthHigh }) => monthHigh)).toEqual([
    null,
    null,
    60,
    60,
    60,
  ]);
});

test('the first day of a month starts without a high to beat', () => {
  const opened = openLive(readLog(liveLog([1])).calls, '2027-01-01');
  expect(opened?.day.monthHigh).toBeNull();
  expect(opened?.month.days.every(({ peak }) => peak === null)).toBe(true);
});

test('past days have their measured hours once the log does', () => {
  const { calls } = readLog(liveLog([4, 5], { hourly: true }));
  const drawn = (date: string) =>
    openLive(calls, date)?.month.days.flatMap(({ dayOfMonth, hours }) =>
      hours ? [[dayOfMonth, hours.length]] : [],
    );
  expect(drawn('2027-01-05')).toEqual([
    [1, 24],
    [2, 24],
    [3, 24],
    [4, 18],
  ]);
  expect(drawn('2027-01-04')).toEqual([
    [1, 24],
    [2, 24],
    [3, 18],
  ]);
});

test('calls logged without past hours still open', () => {
  const opened = openLive(readLog(liveLog([4, 5])).calls, '2027-01-05');
  expect(opened?.month.days.every(({ hours }) => !hours)).toBe(true);
});
