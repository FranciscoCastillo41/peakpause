import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const views = ['Tomorrow', 'Track record'];

async function open(page: Page, view = 'Tomorrow') {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: view, exact: true }).click();
  await expect(headline(page)).toContainText(view === 'Tomorrow' ? 'tomorrow' : 'monthly peaks');
}

const headline = (page: Page) => page.getByRole('heading', { level: 1 });

async function violations(page: Page) {
  const found = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return found.violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)]);
}

for (const view of views) {
  test(`${view}: has no accessibility violations in dark or light`, async ({ page }) => {
    await open(page, view);
    expect(await violations(page)).toEqual([]);
    await page.getByRole('button', { name: 'Switch to light' }).click();
    expect(await violations(page)).toEqual([]);
  });

  test(`${view}: fits a 320 pixel screen without scrolling sideways`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await open(page, view);
    const widths = await page.evaluate(() =>
      [document.documentElement, document.querySelector('main')].map(
        (part) => (part?.scrollWidth ?? 0) - (part?.clientWidth ?? 0),
      ),
    );
    expect(widths).toEqual([0, 0]);
  });

  test(`${view}: every control is big enough to hit`, async ({ page }, { project }) => {
    await open(page, view);
    const minimum = project.name === 'phone' ? 44 : 24;
    const small = await page.locator('button, input').evaluateAll(
      (controls, least) =>
        controls
          .filter((control) => {
            const { width, height } = control.getBoundingClientRect();
            return Math.min(width, height) < least;
          })
          .map((control) => control.outerHTML),
      minimum,
    );
    expect(small).toEqual([]);
  });

  test(`${view}: every control can be reached by keyboard and shows it`, async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    if (view === 'Track record') {
      await page.keyboard.press('2');
      await expect(headline(page)).toContainText('monthly peaks');
    }
    const controls = await page.locator('button:enabled, input').count();
    const reached = new Set<string>();
    for (let index = 0; index < controls; index += 1) {
      await page.keyboard.press('Tab');
      const [name, outline] = await page.evaluate(() => {
        const focused = document.activeElement;
        if (!focused || focused === document.body) return ['', 'nothing focused'];
        return [focused.outerHTML, getComputedStyle(focused).outlineStyle];
      });
      reached.add(name ?? '');
      expect(outline).toBe('solid');
    }
    expect(reached.size).toBe(controls);
  });

  test(`${view}: every dollar figure says it is a backtest`, async ({ page }) => {
    await open(page, view);
    const outside = await page.evaluate(() => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const found: string[] = [];
      while (walker.nextNode()) {
        const { textContent, parentElement } = walker.currentNode;
        const labelled = parentElement?.closest('[data-evidence="backtest"]');
        if (/\$\d/.test(textContent ?? '') && !labelled) found.push(textContent ?? '');
      }
      return found;
    });
    expect(outside).toEqual([]);
    await expect(page.locator('main').getByText('Backtest', { exact: true })).toBeInViewport();
  });

  test(`${view}: reads like a person wrote it`, async ({ page }) => {
    await open(page, view);
    expect(await page.locator('body').innerText()).not.toMatch(machineWords);
  });

  test(`${view}: nothing moves for people who ask for less motion`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, view);
    const moving = await page.locator('*').evaluateAll(
      (parts) =>
        parts.filter((part) => {
          const { transitionDuration, animationDuration } = getComputedStyle(part);
          return /[1-9]/.test(transitionDuration + animationDuration);
        }).length,
    );
    expect(moving).toBe(0);
  });
}

const machineWords =
  /—|\p{Extended_Pictographic}|\b(seamless|leverag|unlock|empower|revolutioni|cutting-edge|supercharge|game-chang|effortless)/iu;

test('says the same thing without JavaScript', async ({ page, browser }) => {
  await open(page);
  const plain = await browser.newPage({ javaScriptEnabled: false });
  await plain.goto('/');
  expect(await plain.locator('main').innerText()).toBe(await page.locator('main').innerText());
  await plain.close();
});

test('talks to nobody else and logs nothing', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => problems.push(message.text()));
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('request', (request) => {
    if (new URL(request.url()).hostname !== 'localhost') problems.push(request.url());
  });
  await open(page, 'Track record');
  await page.getByRole('button', { name: /^Feb.*2026/ }).click();
  await expect(headline(page)).toContainText('February');
  expect(problems).toEqual([]);
});

test('About credits the data and claims no tie to ERCOT', async ({ page }) => {
  await open(page);
  const about = page.getByRole('button', { name: 'About' });
  await about.click();
  await expect(page.getByRole('link', { name: 'Open-Meteo.com' })).toBeVisible();
  await expect(page.getByText('Energy Information Administration')).toBeVisible();
  await expect(page.getByText(/not affiliated with or endorsed by ERCOT/i)).toBeVisible();
  expect(await violations(page)).toEqual([]);
  expect(await page.locator('dialog').innerText()).not.toMatch(machineWords);
  await page.keyboard.press('Escape');
  await expect(about).toBeFocused();
});

test('steps through evenings and into the next month', async ({ page }) => {
  await open(page);
  await expect(page.getByText('Evening of Sun, Aug 23, 2026')).toBeVisible();
  for (let step = 0; step < 8; step += 1) await page.keyboard.press('ArrowRight');
  await expect(headline(page)).toContainText('September');
  await page.getByRole('button', { name: 'Evening before' }).click();
  await expect(headline(page)).toContainText('August');
});

test('keeps the last evening and says so when a month does not load', async ({ page }) => {
  await open(page, 'Track record');
  await page.route('**/months/2023-02.json', (route) => route.abort());
  await page.getByRole('button', { name: /^Feb.*2023/ }).click();
  await expect(page.getByText('That month didn’t load')).toBeVisible();
  await expect(headline(page)).toContainText('monthly peaks caught');
  await page.unroute('**/months/2023-02.json');
  await page.getByRole('button', { name: /^Feb.*2023/ }).click();
  await expect(headline(page)).toContainText('February');
});

test('what happened stays hidden until asked', async ({ page }) => {
  await open(page);
  await expect(page.getByText('August peaked')).toBeHidden();
  await page.getByRole('button', { name: 'Show August’s peak' }).click();
  await expect(page.getByText('August peaked that day at 5 PM')).toBeVisible();
});

test('replays a month and ends on the day it peaked', async ({ page }) => {
  test.setTimeout(30_000);
  await page.goto('/?day=2025-02-10', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Replay' }).click();
  await expect(page.getByText('Evening of Fri, Jan 31, 2025')).toBeVisible();
  await expect(page.getByText('February peaked')).toBeHidden();
  await expect(page.getByText('February peaked that day')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Replay' })).toBeVisible();
});

test('nothing around the chart moves while a month replays', async ({ page }) => {
  await page.goto('/?day=2025-02-10', { waitUntil: 'networkidle' });
  const chart = page.getByRole('img', { name: /high/ }).first();
  const place = async () => (await chart.boundingBox())?.y;
  const before = await place();
  await page.keyboard.press('r');
  for (let look = 0; look < 12; look += 1) {
    await page.waitForTimeout(250);
    expect(await place()).toBe(before);
  }
});

test('lines and bars move together, or not at all for people who ask for less motion', async ({
  page,
}) => {
  await open(page);
  const stops = () =>
    page.evaluate(async () => {
      const seen = new Set<string>();
      const [line, column] = ['path[class*="high"]', 'rect[class*="tomorrow"]'].map((part) =>
        document.querySelector(part),
      );
      document.querySelector<HTMLElement>('[aria-label="Evening before"]')?.click();
      for (let frame = 0; frame < 20; frame += 1) {
        await new Promise(requestAnimationFrame);
        seen.add(`${column?.getAttribute('x')} ${line?.getAttribute('d')}`);
      }
      return seen.size;
    });
  expect(await stops()).toBeGreaterThan(5);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await stops()).toBeLessThanOrEqual(2);
});

test('a finger drags through the days, and scrolling past the chart picks none', async ({ page }, {
  project,
}) => {
  test.skip(project.name !== 'phone');
  await open(page);
  const { x, y, width } = (await page.getByLabel('Day of August').boundingBox()) ?? {
    x: 0,
    y: 0,
    width: 0,
  };
  const session = await page.context().newCDPSession(page);
  const swipe = async (toX: number, toY: number) => {
    const from = { x: x + width / 2, y: y + 60 };
    const touch = (type: 'touchStart' | 'touchMove', part: number) =>
      session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: [{ x: from.x + toX * part, y: from.y + toY * part }],
      });
    await touch('touchStart', 0);
    for (let part = 0.1; part <= 1; part += 0.1) await touch('touchMove', part);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await swipe(0, -200);
  await expect(page.getByText('Evening of Sun, Aug 23, 2026')).toBeAttached();
  await page.evaluate(() => window.scrollTo(0, 0));
  await swipe(-width / 4, 0);
  await expect(page).toHaveURL(/day=2026-08-0[78]/);
});

test('any step stops the replay', async ({ page }) => {
  await open(page);
  await page.keyboard.press('r');
  await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('button', { name: 'Replay' })).toBeVisible();
  await page.waitForTimeout(400);
  const evening = page.getByText('Evening of');
  const stopped = await evening.innerText();
  await page.waitForTimeout(800);
  expect(await evening.innerText()).toBe(stopped);
});

test('the call flips where the page says it does', async ({ page }) => {
  await page.goto('/?day=2025-08-18', { waitUntil: 'networkidle' });
  const words = await page.getByText('Worth switching off below').innerText();
  const flipsAt = Number(/\$([\d,]+)/.exec(words)?.[1]?.replace(',', ''));
  const cost = page.getByLabel('Downtime cost');
  await cost.fill(String(Math.floor(flipsAt / 10) * 10));
  await expect(headline(page)).toContainText('Switch off tomorrow');
  await cost.press('ArrowRight');
  await expect(headline(page)).toContainText('Keep running tomorrow');
});

test('pointing at a past day shows its hours, and at a coming day gives nothing away', async ({
  page,
}) => {
  await open(page);
  const race = page.getByRole('img', { name: /high so far/ });
  const { width } = (await race.boundingBox()) ?? { width: 0 };
  await race.hover({ position: { x: (width * 7.5) / 31, y: 50 } });
  await expect(page.getByText('Sat, Aug 8 was highest at')).toBeVisible();
  await race.hover({ position: { x: (width * 25.5) / 31, y: 50 } });
  await expect(page.getByText(/Wed, Aug 26 [\d.]+ to [\d.]+ GW/)).toBeVisible();
  await expect(page.getByText('was highest at')).toBeHidden();
});

test('jumps to a miss from the menu, by keyboard alone', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('missed 2023 october');
  expect(await violations(page)).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(headline(page)).toContainText('October');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('about');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'About' })).toBeVisible();
});

test('a link brings back the day, the site and the screen', async ({ page }) => {
  await open(page);
  await page.keyboard.press('ArrowLeft');
  await page.getByLabel('Your site').fill('42');
  await page.getByRole('button', { name: 'Track record' }).click();
  await expect(page).toHaveURL('/?view=record&day=2026-08-23&mw=42');
  await page.reload();
  await expect(headline(page)).toContainText('monthly peaks caught');
  await expect(page.getByLabel('Your site')).toHaveValue('42');
  await page.keyboard.press('1');
  await expect(page.getByText('Evening of Sat, Aug 22, 2026')).toBeVisible();
});

test('a broken link opens the first evening', async ({ page }) => {
  await page.goto('/?day=2031-02-30&mw=-4&cost=abc', { waitUntil: 'networkidle' });
  await expect(page.getByText('Evening of Sun, Aug 23, 2026')).toBeVisible();
  await expect(page.getByLabel('Your site')).toHaveValue('10');
});

test('is fast on a mid-range phone with a slow connection', async ({ page }, { project }) => {
  test.skip(project.name !== 'phone');
  await slowDown(page);
  await page.addInitScript(watchVitals);
  await page.goto('/', { waitUntil: 'networkidle' });
  await page.keyboard.press('ArrowLeft');
  await page.getByLabel('Downtime cost').press('ArrowRight');
  await page.getByRole('button', { name: 'Track record' }).click();
  await page.waitForTimeout(500);
  const vitals = await page.evaluate(() => window.vitals);
  test.info().annotations.push({ type: 'vitals', description: JSON.stringify(vitals) });
  expect(vitals.largestPaint).toBeLessThan(2000);
  expect(vitals.shift).toBeLessThan(0.02);
  expect(vitals.slowestInput).toBeLessThan(100);
});

type Vitals = { largestPaint: number; shift: number; slowestInput: number };
declare global {
  interface Window {
    vitals: Vitals;
  }
}

async function slowDown(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await session.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
}

function watchVitals() {
  const vitals: Vitals = { largestPaint: 0, shift: 0, slowestInput: 0 };
  window.vitals = vitals;
  const watch = (type: string, see: (entry: PerformanceEntry) => void) =>
    new PerformanceObserver((list) => list.getEntries().forEach(see)).observe({
      type,
      buffered: true,
      durationThreshold: 16,
    } as PerformanceObserverInit);
  watch('largest-contentful-paint', (entry) => {
    vitals.largestPaint = entry.startTime;
  });
  watch('layout-shift', (entry) => {
    vitals.shift += (entry as PerformanceEntry & { value: number }).value;
  });
  watch('event', (entry) => {
    const { interactionId, duration } = entry as PerformanceEventTiming;
    if (interactionId) vitals.slowestInput = Math.max(vitals.slowestInput, duration);
  });
}
