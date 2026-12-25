import { readFile } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readLog } from '../src/data/calls.ts';
import { eveningBefore } from '../src/ui/words.ts';
import { liveLog } from './liveLog.ts';

const headline = (page: Page) => page.getByRole('heading', { level: 1 });

// The build marks the page once the log has a call, and `time` is the clock in Texas.
async function openAt(
  page: Page,
  time: string,
  { days = [19, 21, 22], query = '', hourly = false } = {},
) {
  await openLog(page, `${time}-06:00`, days.length ? liveLog(days, { hourly }) : null, query);
}

async function openLog(page: Page, time: string | number, log: string | null, query = '') {
  await page.clock.install({ time: new Date(time) });
  await page.route(/\/(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.text())
      .replace('<div id="root">', '<div id="root" data-live><noscript>')
      .replace(/<\/div>(?=\s*<\/body>)/, '</noscript></div>');
    await route.fulfill({ response, body });
  });
  await page.route('**/data/live.json', (route) =>
    log ? route.fulfill({ json: readLog(log) }) : route.abort(),
  );
  await page.goto(`/${query}`, { waitUntil: 'networkidle' });
}

async function hasNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id }) => id)).toEqual([]);
}

test('opens on the newest call, labelled Live and never Backtest', async ({ page }) => {
  await openAt(page, '2027-01-21T19:00');
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
  await expect(page.getByText('Backtest', { exact: true })).toBeHidden();
  await expect(page.getByText('Evening of Thu, Jan 21, 2027')).toBeVisible();
  await expect(headline(page)).toContainText('tomorrow');
  await expect(page.getByText('Nobody knows yet')).toBeVisible();
  await expect(page.locator('main')).toHaveAttribute('data-evidence', 'live');
  await hasNoViolations(page);
});

test('opens on the newest call of the real log', async ({ page }) => {
  const log = await readFile('../ledger/calls.jsonl', 'utf8');
  const newest = readLog(log).calls.at(-1);
  if (!newest) throw new Error('the log has no calls');
  const evening = Date.parse(`${newest.date}T00:00-06:00`) - 4 * 3_600_000;
  await openLog(page, evening, log);
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
  await expect(page.getByText(`Evening of ${eveningBefore(newest.date)}`)).toBeVisible();
  await expect(headline(page)).toContainText('tomorrow');
  await hasNoViolations(page);
});

test('an open page goes from tomorrow to today, then out of date, then no call', async ({
  page,
}) => {
  await openAt(page, '2027-01-21T23:58');
  await expect(headline(page)).toContainText('tomorrow');
  await page.clock.fastForward('05:00');
  await expect(headline(page)).toContainText('today');
  await page.clock.fastForward('21:00:00');
  await expect(page.getByText('Out of date', { exact: true })).toBeVisible();
  await expect(headline(page)).toContainText('The hours of this call are over');
  await expect(page.getByText(/\$\d/)).toHaveCount(0);
  await hasNoViolations(page);
  await page.clock.fastForward('02:00:00');
  await expect(page.getByText('No call', { exact: true })).toBeVisible();
  await expect(headline(page)).toContainText('There is no call for Sat, Jan 23');
  await expect(page.getByText(/Switch off|Keep running/)).toHaveCount(0);
});

test('a page left open finds the next call by itself', async ({ page }) => {
  await openAt(page, '2027-01-21T20:00', { days: [21] });
  await expect(page.getByText('Out of date', { exact: true })).toBeVisible();
  await page.route('**/data/live.json', (route) =>
    route.fulfill({ json: readLog(liveLog([21, 22])) }),
  );
  await page.clock.fastForward('01:05:00');
  await expect(page.getByText('Evening of Thu, Jan 21, 2027')).toBeVisible();
  await expect(headline(page)).toContainText('tomorrow');
});

test('only the newest call goes out of date, and earlier evenings stay as they were', async ({
  page,
}) => {
  await openAt(page, '2027-01-26T12:00');
  await expect(headline(page)).toContainText('There is no call for Tue, Jan 26');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('Evening of Wed, Jan 20, 2027')).toBeVisible();
  await expect(headline(page)).toContainText('tomorrow');
  await expect(page.getByText('No call', { exact: true })).toBeHidden();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('Evening of Mon, Jan 18, 2027')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('Backtest', { exact: true })).toBeVisible();
  await page.keyboard.press('l');
  await expect(headline(page)).toContainText('There is no call');
});

test('live calls stay out of the backtest', async ({ page }) => {
  await openAt(page, '2027-01-21T19:00', { query: '?view=record' });
  await expect(headline(page)).toContainText('of 45 monthly peaks');
  await expect(page.getByText('Backtest', { exact: true })).toBeVisible();
  await expect(page.getByText(/3 have been made since Tue, Jan 19, and 1 evening/)).toBeVisible();
});

test('says how past evenings went, and keeps the open month open', async ({ page }) => {
  await openAt(page, '2027-01-23T19:00', { days: [19, 20, 21, 22, 24], hourly: true });
  await expect(page.getByText('Nobody knows yet')).toContainText('Sat, Jan 23: ');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('Evening of Thu, Jan 21, 2027')).toBeVisible();
  await expect(page.getByText('Nobody knows yet')).toBeHidden();
  await page.keyboard.press('2');
  const section = page.locator('section[data-evidence="live"]');
  await expect(section).toContainText('It only counts as caught or missed once January is over');
  const day = section.getByRole('slider', { name: 'Live day of January' });
  await expect(day).toHaveValue('23');
  await expect(section).toContainText('No call.');
  await day.press('ArrowLeft');
  await expect(section).toContainText('Highest day so far');
  await day.fill('2');
  await expect(section).toContainText('Before the calls began');
  await day.fill('31');
  await expect(section).toContainText('Not measured yet.');
  await expect(page.locator('body')).not.toContainText('undefined');
  await hasNoViolations(page);
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    const spare = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(spare).toBe(0);
  }
});

test('the keys that need an ending do nothing on a live evening', async ({ page }) => {
  await openAt(page, '2027-01-21T19:00', { days: [22] });
  await page.keyboard.press('w');
  await page.keyboard.press('r');
  await expect(page.getByText('Evening of Thu, Jan 21, 2027')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Replay' })).toBeHidden();
  await expect(page.getByText('Nobody knows yet')).toBeVisible();
});

test('says so when the live call does not load, instead of passing off a backtest', async ({
  page,
}) => {
  await openAt(page, '2027-01-21T19:00', { days: [] });
  await expect(page.getByText('The live call didn’t load')).toBeVisible();
  await expect(page.getByText('Backtest', { exact: true })).toBeVisible();
});

test('never shows the built evening before the live one', async ({ page }) => {
  const seen: string[] = [];
  await page.exposeFunction('saw', (text: string) => seen.push(text));
  await page.addInitScript(() => {
    const look = () => {
      const root = document.getElementById('root');
      if (root && !root.hidden && root.innerText) window.saw(root.innerText.slice(0, 200));
      requestAnimationFrame(look);
    };
    look();
  });
  await openAt(page, '2027-01-21T19:00');
  await expect(page.getByText('Live', { exact: true })).toBeVisible();
  expect(seen.filter((text) => text.includes('Backtest'))).toEqual([]);
});

declare global {
  interface Window {
    saw: (text: string) => void;
  }
}
