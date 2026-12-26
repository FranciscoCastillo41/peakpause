import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { pricesUrl } from '../src/now/pricesUrl.ts';

const headline = (page: Page) => page.getByRole('heading', { level: 1 });
const twoPm = 14 * 3600;

// One price for the south every five minutes from 1 PM, and 20 dollars everywhere else.
const runsOf = (south: number[]) =>
  south.map((price, index) => [twoPm - 3600 + index * 300, 20, 20, price, 20]);
const quietHour = Array<number>(12).fill(20);

async function openAt(page: Page, time: string, south: number[]) {
  let runs = runsOf(south);
  let asked = 0;
  await page.clock.install({ time: new Date(`2026-12-29T${time}-06:00`) });
  await page.route(pricesUrl, (route) => {
    asked += 1;
    return route.fulfill({
      json: { date: '2026-12-29', runs },
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  await page.goto('/?view=now', { waitUntil: 'networkidle' });
  return {
    asked: () => asked,
    add: (price: number) => {
      runs = runsOf([...south, price]);
    },
  };
}

test('opens on the price of this minute, labelled Live', async ({ page }) => {
  await openAt(page, '14:03', [...quietHour, 22]);
  await expect(page.locator('main').getByText('Live', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Replay', { exact: true })).toBeHidden();
  await expect(page.getByText(/Dec 29, 2:03/)).toBeVisible();
  await expect(headline(page)).toContainText('Keep running');
  await expect(page.locator('[data-evidence="live"]')).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id }) => id)).toEqual([]);
});

test('takes the next price by itself, and asks about once for each', async ({ page }) => {
  const reader = await openAt(page, '14:03', [...quietHour, 400]);
  expect(reader.asked()).toBe(1);
  await page.clock.runFor('03:00');
  expect(reader.asked()).toBe(1);
  reader.add(400);
  // Jumps there at once. Playing the time would also run out the request's own time limit.
  await page.clock.fastForward('01:30');
  await expect(headline(page)).toContainText('Switch off');
  expect(reader.asked()).toBe(2);
});

test('says there is no fresh price instead of trusting an old one', async ({ page }) => {
  await openAt(page, '14:19', [...quietHour, 400, 400]);
  await expect(headline(page)).toContainText('Switch off');
  await page.clock.runFor('01:30');
  await expect(headline(page)).toContainText('No fresh price');
  await expect(page.getByRole('button', { name: 'Switch off 10 MW' })).toBeDisabled();
});

test('going back says Replay, and one key returns to live', async ({ page }) => {
  await openAt(page, '14:03', [...quietHour, 22]);
  await page.getByRole('button', { name: 'Day before' }).click();
  await expect(page.getByText('Replay', { exact: true })).toBeVisible();
  await expect(page.getByText(/Dec 25, 2:03/)).toBeVisible();
  await page.keyboard.press('n');
  await expect(page.getByText(/Dec 29, 2:03/)).toBeVisible();
  await page.getByRole('slider', { name: 'Time of day' }).fill(String(twoPm - 1800));
  await expect(page.getByText('Replay', { exact: true })).toBeVisible();
});

test('fits a 320 pixel screen without scrolling sideways', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openAt(page, '14:03', [...quietHour, 400]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
