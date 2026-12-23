import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const address = '/sample.html';

for (const colorScheme of ['light', 'dark'] as const) {
  test(`has no accessibility violations in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(address);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze();
    expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.html)])).toEqual([]);
  });
}

test('fits a 320 pixel screen without scrolling sideways', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(address);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('says the same thing without JavaScript', async ({ page, browser }) => {
  await page.goto(address);
  const plain = await browser.newPage({ javaScriptEnabled: false });
  await plain.goto(address);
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
  await page.goto(address, { waitUntil: 'networkidle' });
  expect(problems).toEqual([]);
});

test('every control is big enough for a thumb', async ({ page }) => {
  await page.goto(address);
  const small = await page.locator('button, input, select, summary').evaluateAll((controls) =>
    controls
      .filter((control) => {
        const { width, height } = control.getBoundingClientRect();
        return Math.min(width, height) < 44;
      })
      .map((control) => control.outerHTML),
  );
  expect(small).toEqual([]);
});

test('every control can be reached by keyboard and shows it', async ({ page }) => {
  await page.goto(address);
  const controls = await page.locator('a[href], button, input, select, summary').count();
  for (let index = 0; index < controls; index += 1) {
    await page.keyboard.press('Tab');
    const outline = await page.evaluate(() => {
      const focused = document.activeElement;
      if (!focused || focused === document.body) return 'nothing focused';
      return getComputedStyle(focused).outlineStyle;
    });
    expect(outline).toBe('solid');
  }
});

test('every dollar figure says what kind of evidence it is', async ({ page }) => {
  await page.goto(address);
  const loose = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const found: string[] = [];
    while (walker.nextNode()) {
      const { textContent, parentElement } = walker.currentNode;
      if (/\$\d/.test(textContent ?? '') && !parentElement?.closest('[data-evidence]'))
        found.push(textContent ?? '');
    }
    return found;
  });
  expect(loose).toEqual([]);
  await expect(page.locator('[data-evidence="backtest"]').first()).toContainText('Backtest');
});

test('credits the data and claims no tie to ERCOT', async ({ page }) => {
  await page.goto(address);
  await expect(page.getByRole('link', { name: 'Open-Meteo.com' })).toBeVisible();
  await expect(page.getByText(/not affiliated with or endorsed by ERCOT/i)).toBeVisible();
});

test('reads like a person wrote it', async ({ page }) => {
  await page.goto(address);
  const words = await page.locator('body').innerText();
  expect(words).not.toMatch(
    /—|\p{Extended_Pictographic}|\b(seamless|leverag|unlock|empower|revolutioni|cutting-edge|supercharge|game-chang|effortless)/iu,
  );
});

test('nothing moves for people who ask for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(address);
  const moving = await page
    .locator('*')
    .evaluateAll(
      (parts) => parts.filter((part) => getComputedStyle(part).transitionDuration !== '0s').length,
    );
  expect(moving).toBe(0);
});

test('is fast on a mid-range phone with a slow connection', async ({ page }, { project }) => {
  test.skip(project.name !== 'phone');
  await slowDown(page);
  await page.addInitScript(watchVitals);
  await page.goto(address, { waitUntil: 'networkidle' });
  await page.getByLabel('Site size').pressSequentially('5');
  await page.getByRole('button', { name: 'Main action' }).click();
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
