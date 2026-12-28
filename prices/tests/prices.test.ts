import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';
import { addRun, dateInTexas, type Day } from '../src/days.ts';
import { parsePrices, type Row } from '../src/ercot.ts';
import worker from '../src/index.ts';

const html = readFileSync('tests/prices.html', 'utf8');
const texasNight = new Date('2026-12-26T03:52:00Z');

const westAt = (text: string) =>
  parsePrices(html.replace('<td class="tdLeft">9.45</td>', `<td class="tdLeft">${text}</td>`))
    .row[1];

function storeOf(days: { [date: string]: Day } = {}) {
  const kept = new Map(Object.entries(days).map(([date, day]) => [date, JSON.stringify(day)]));
  const store = {
    get: async (date: string, options?: { type?: string }) => {
      const text = kept.get(date) ?? null;
      return text !== null && options?.type === 'json' ? JSON.parse(text) : text;
    },
    put: async (date: string, text: string) => void kept.set(date, text),
  };
  return store as unknown as KVNamespace;
}

function bindingsOf(store: KVNamespace) {
  const callItself = (url: string, init: RequestInit): Promise<Response> =>
    worker.fetch(new Request(url, init), bindings);
  const bindings = { DAYS: store, SELF: { fetch: callItself } as unknown as Fetcher };
  return bindings;
}

// The worker doesn't use the timer's event.
const noEvent = {} as never;
const tick = (store: KVNamespace) => worker.scheduled(noEvent, bindingsOf(store));
const ask = (store: KVNamespace, path = '/today', method = 'GET') =>
  worker.fetch(new Request(`https://prices.test${path}`, { method }), bindingsOf(store));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('reads the time and the four zones off ERCOT’s page', () => {
  expect(parsePrices(html)).toEqual({
    date: '2026-12-25',
    row: [21 * 3600 + 50 * 60 + 16, 9.45, 11.93, 11.3, 11.93],
  });
});

test('takes the price with the adder, and prices below zero', () => {
  expect(westAt('5001.20')).toBe(5001.2);
  expect(westAt('-.73')).toBe(-0.73);
});

test('takes a comma between thousands and nowhere else', () => {
  expect(westAt('1,234.56')).toBe(1234.56);
  expect(westAt('-1,234.56')).toBe(-1234.56);
  for (const text of ['12,34.56', '1234,567.00', ',123.00', '1,234,5.00', '9,45'])
    expect(() => westAt(text)).toThrow('no price for LZ_WEST');
});

test.each([
  ['no time', 'Last Updated', 'Refreshed'],
  ['no zone', 'LZ_SOUTH', 'LZ_SUR'],
  ['no number', '<td class="tdLeft">9.45</td>', '<td class="tdLeft">N/A</td>'],
  ['another column', 'RTRDPA&nbsp;+&nbsp;LMP', 'Total'],
])('stops at a page with %s', (_, from, to) => {
  expect(() => parsePrices(html.replaceAll(from, to))).toThrow();
});

test('keeps each run once, and ignores an older copy of the page', async () => {
  const store = storeOf();
  const add = (at: number) => {
    const row: Row = [at, 1, 2, 3, 4];
    return addRun(store, { date: '2026-12-25', row });
  };
  expect([await add(300), await add(600), await add(300), await add(600)]).toEqual([
    true,
    true,
    false,
    false,
  ]);
  expect(await store.get('2026-12-25')).toBe(
    '{"date":"2026-12-25","runs":[[300,1,2,3,4],[600,1,2,3,4]]}',
  );
});

test('the timer stores what the page shows, and nothing when ERCOT is down', async () => {
  const store = storeOf();
  vi.stubGlobal('fetch', async () => new Response('down', { status: 503 }));
  await expect(tick(store)).rejects.toThrow('503');
  expect(await store.get('2026-12-25')).toBeNull();
  vi.stubGlobal('fetch', async () => new Response(html));
  await tick(store);
  expect(await store.get('2026-12-25')).toContain('9.45');
});

test('only the timer can make it read ERCOT', async () => {
  const readErcot = vi.fn();
  vi.stubGlobal('fetch', readErcot);
  expect((await ask(storeOf(), '/read', 'POST')).status).toBe(404);
  expect(readErcot).not.toHaveBeenCalled();
});

test('answers with today in Texas, not today in London', async () => {
  vi.useFakeTimers({ now: texasNight });
  const day: Day = { date: '2026-12-25', runs: [[300, 1, 2, 3, 4]] };
  const response = await ask(storeOf({ '2026-12-25': day }));
  expect(await response.json()).toEqual(day);
  expect(response.headers.get('access-control-allow-origin')).toBe('*');
});

test('says the day is empty before its first run, and answers nothing else', async () => {
  vi.useFakeTimers({ now: texasNight });
  expect(await (await ask(storeOf())).json()).toEqual({ date: '2026-12-25', runs: [] });
  expect((await ask(storeOf(), '/')).status).toBe(404);
  expect((await ask(storeOf(), '/today', 'POST')).status).toBe(404);
});

test('knows the date in Texas in summer and winter', () => {
  expect(dateInTexas(new Date('2026-07-02T04:59:00Z'))).toBe('2026-07-01');
  expect(dateInTexas(new Date('2026-12-02T05:59:00Z'))).toBe('2026-12-01');
});
