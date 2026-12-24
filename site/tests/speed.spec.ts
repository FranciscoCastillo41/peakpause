import { devices, expect, test, type Locator, type Page } from '@playwright/test';

const visits = [1, 2, 3, 4, 5];

test('is fast on a mid-range phone with a slow connection', async ({ browser, baseURL }) => {
  test.setTimeout(60_000);
  const seen: Vitals[] = [];
  for (const _ of visits) {
    const page = await browser.newPage({ ...devices['Pixel 7'], baseURL: baseURL ?? '' });
    seen.push(await visit(page));
    await page.close();
  }
  test.info().annotations.push({ type: 'vitals', description: JSON.stringify(seen) });
  expect(Math.max(...seen.map(({ largestPaint }) => largestPaint))).toBeLessThan(2000);
  expect(Math.max(...seen.map(({ shift }) => shift))).toBeLessThan(0.02);
  // The same visit takes up to half as long again when the computer is busy, so the middle one counts.
  const slowest = seen.map(({ slowestInput }) => slowestInput).toSorted((a, b) => a - b);
  expect(slowest[2]).toBeLessThan(100);
});

async function visit(page: Page) {
  await slowDown(page);
  await page.addInitScript(watchVitals);
  await page.goto('/', { waitUntil: 'networkidle' });
  await tap(page, page.getByRole('button', { name: 'Evening before' }));
  await page.keyboard.press('ArrowLeft');
  await tap(page, page.getByRole('button', { name: /^Downtime cost/ }));
  const cost = page.getByRole('slider', { name: 'Downtime cost' });
  await tap(page, cost);
  await cost.press('ArrowRight');
  await tap(page, page.getByRole('button', { name: 'Track record' }));
  await tap(page, page.getByRole('button', { name: 'Tomorrow', exact: true }));
  await page.waitForTimeout(500);
  return page.evaluate(() => window.vitals);
}

// `locator.tap` first checks the page for a while, on the same slowed processor that is being timed.
async function tap(page: Page, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error('nothing to tap');
  await page.waitForTimeout(300);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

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
