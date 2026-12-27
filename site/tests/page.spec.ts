import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { pricesUrl } from '../src/now/pricesUrl.ts';

const headlines = {
  Tomorrow: 'tomorrow',
  Now: 'for now',
  'Your bill': '$751K a year',
  'Track record': 'monthly peaks',
  Rates: '$6.26',
};
type View = keyof typeof headlines;
const views: View[] = ['Tomorrow', 'Now', 'Your bill', 'Track record', 'Rates'];
const evidence = {
  Tomorrow: 'Backtest',
  Now: 'Replay',
  'Your bill': 'Estimate',
  'Track record': 'Backtest',
  Rates: 'Test',
};

// Without live prices the Now screen replays recorded days, which never change.
test.beforeEach(({ page }) => page.route(pricesUrl, (route) => route.abort()));

async function open(page: Page, view: View = 'Tomorrow') {
  await page.goto('/', { waitUntil: 'networkidle' });
  await page
    .getByRole('button', { name: view === 'Rates' ? 'Your bill' : view, exact: true })
    .click();
  if (view === 'Rates') await page.getByRole('button', { name: /^See how well AI reads/ }).click();
  await expect(headline(page)).toContainText(headlines[view]);
}

const headline = (page: Page) => page.getByRole('heading', { level: 1 });
const month = (page: Page, name: string) => page.getByText(`busiest day of ${name}`);

async function openMonth(page: Page, monthsSinceJanuary2023: number) {
  await page.getByRole('slider', { name: 'Month' }).fill(String(monthsSinceJanuary2023));
  await page.getByRole('button', { name: 'Open that evening' }).click();
}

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

  test(`${view}: the top bar and the page share their edges on every phone`, async ({ page }, {
    project,
  }) => {
    test.skip(project.name !== 'phone');
    await open(page, view);
    for (const width of [320, 360, 375, 393, 440]) {
      await page.setViewportSize({ width, height: 800 });
      const { edges, narrowest } = await page.evaluate(() => {
        const box = (part: Element | undefined) => part?.getBoundingClientRect();
        const marks = [...document.querySelectorAll('header svg > :first-child')].filter(
          (mark) => mark.getBoundingClientRect().width,
        );
        const arrows = [...document.querySelectorAll('main [class*="steps"] svg > *')];
        const controls = [...document.querySelectorAll('header button')]
          .map((control) => control.getBoundingClientRect().width)
          .filter(Boolean);
        return {
          edges: [
            box(marks[0])?.left,
            innerWidth - (box(marks.at(-1))?.right ?? 0),
            ...arrows.slice(-1).map((arrow) => innerWidth - arrow.getBoundingClientRect().right),
          ],
          narrowest: Math.min(...controls),
        };
      });
      for (const edge of edges) expect(Math.abs((edge ?? 0) - 20)).toBeLessThan(2);
      expect(narrowest).toBeGreaterThanOrEqual(44);
    }
  });

  test(`${view}: every control is big enough to hit`, async ({ page }, { project }) => {
    await open(page, view);
    const minimum = project.name === 'phone' ? 44 : 24;
    const small = await page.locator('button:visible, input:visible').evaluateAll(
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
    await page.keyboard.press(String(views.indexOf(view) + 1));
    await expect(headline(page)).toContainText(headlines[view]);
    const controls = await page.locator('button:enabled:visible, input:visible').count();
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

  test(`${view}: every dollar figure says what stands behind it`, async ({ page }) => {
    await open(page, view);
    const outside = await page.evaluate((label) => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const found: string[] = [];
      while (walker.nextNode()) {
        const { textContent, parentElement } = walker.currentNode;
        const labelled = parentElement?.closest(`[data-evidence="${label}"]`);
        if (/\$\d/.test(textContent ?? '') && !labelled) found.push(textContent ?? '');
      }
      return found;
    }, evidence[view].toLowerCase());
    expect(outside).toEqual([]);
    await expect(page.locator('main').getByText(evidence[view], { exact: true })).toBeInViewport();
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
  await openMonth(page, 1);
  await expect(month(page, 'February')).toBeVisible();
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
  await expect(month(page, 'September')).toBeVisible();
  await page.getByRole('button', { name: 'Evening before' }).click();
  await expect(month(page, 'August')).toBeVisible();
});

test('keeps the last evening and says so when a month does not load', async ({ page }) => {
  await open(page, 'Track record');
  await page.route('**/months/2023-02.json', (route) => route.abort());
  await openMonth(page, 1);
  await expect(page.getByText('That month didn’t load')).toBeVisible();
  await expect(headline(page)).toContainText('monthly peaks caught');
  await page.unroute('**/months/2023-02.json');
  await openMonth(page, 1);
  await expect(month(page, 'February')).toBeVisible();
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

test('nothing scrolls over the bar on a phone', async ({ page }, { project }) => {
  test.skip(project.name !== 'phone');
  await open(page, 'Your bill');
  const parts = {
    'greyed-out button': page.getByRole('button', { name: 'Next year' }),
    chart: page.getByRole('figure').getByRole('slider').first(),
  };
  for (const [name, part] of Object.entries(parts)) {
    const onTop = await part.evaluate((element: HTMLElement) => {
      // A greyed-out button lets touches through, so without this it would never be found.
      element.style.pointerEvents = 'auto';
      const bar = document.querySelector('header');
      const middle = (bar?.offsetHeight ?? 0) / 2;
      window.scrollBy(0, element.getBoundingClientRect().top + 5 - middle);
      const { left, width } = element.getBoundingClientRect();
      const found = document.elementFromPoint(left + width / 2, middle);
      return bar?.contains(found) ? 'bar' : found?.outerHTML;
    });
    expect(onTop, name).toBe('bar');
  }
});

test('a finger drags through the days, and scrolling past the chart picks none', async ({ page }, {
  project,
}) => {
  test.skip(project.name !== 'phone');
  await open(page);
  const days = page.getByLabel('Day of August');
  const session = await page.context().newCDPSession(page);
  const swipe = async (daysAcross: number, toY: number) => {
    await days.scrollIntoViewIfNeeded();
    const { x, y, width, height } = (await days.boundingBox()) ?? {
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    };
    const toX = (daysAcross * width) / 31;
    const from = { x: x + width / 2, y: y + height / 2 };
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
  await swipe(-8, 0);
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
  await page.getByRole('button', { name: /^Downtime cost/ }).click();
  const words = await page.getByText('Worth switching off below').innerText();
  const flipsAt = Number(/\$([\d,]+)/.exec(words)?.[1]?.replace(',', ''));
  const cost = page.getByRole('slider', { name: 'Downtime cost' });
  await cost.fill(String(Math.floor(flipsAt / 10) * 10));
  await expect(headline(page)).toContainText('Switch off tomorrow');
  await cost.press('ArrowRight');
  await expect(headline(page)).toContainText('Keep running tomorrow');
});

test('pointing at a past day shows its peak, and at a coming day gives nothing away', async ({
  page,
}) => {
  await open(page);
  const race = page.getByRole('img', { name: /^August's high so far/ });
  const { width } = (await race.boundingBox()) ?? { width: 0 };
  await race.hover({ position: { x: (width * 7.5) / 31, y: 28 } });
  await expect(page.getByText(/^Sat, Aug 8 [\d.]+ GW$/)).toBeVisible();
  await race.hover({ position: { x: (width * 25.5) / 31, y: 28 } });
  await expect(page.getByText(/Wed, Aug 26 [\d.]+ to [\d.]+ GW/)).toBeVisible();
});

test('jumps to a miss from the menu, by keyboard alone', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('missed 2023 october');
  expect(await violations(page)).toEqual([]);
  await page.keyboard.press('Enter');
  await expect(month(page, 'October')).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.keyboard.type('about');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'About' })).toBeVisible();
});

test('a link brings back the day, the site and the screen', async ({ page }) => {
  await open(page);
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('button', { name: /^Your site/ }).click();
  await page.getByRole('slider', { name: 'Your site' }).fill('42');
  await page.getByRole('button', { name: 'Track record' }).click();
  await expect(page).toHaveURL('/?view=record&day=2026-08-23&mw=42');
  await page.reload();
  await expect(headline(page)).toContainText('monthly peaks caught');
  await expect(page.getByRole('button', { name: 'Your site, 42 MW' })).toBeVisible();
  await page.keyboard.press('1');
  await expect(page.getByText('Evening of Sat, Aug 22, 2026')).toBeVisible();
});

test('a broken link opens the first evening', async ({ page }) => {
  await page.goto('/?day=2031-02-30&mw=-4&cost=abc', { waitUntil: 'networkidle' });
  await expect(page.getByText('Evening of Sun, Aug 23, 2026')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Your site, 10 MW' })).toBeVisible();
});

test('the month says how far the day could go, and what its wide band is', async ({ page }) => {
  await page.goto('/?day=2023-09-08', { waitUntil: 'networkidle' });
  await expect(page.getByText('Could top 84.1 by 1.3 GW')).toBeVisible();
  await expect(page.getByText('Likely high for Sep 14 to 30')).toBeVisible();
  await page.goto('/?day=2023-09-28', { waitUntil: 'networkidle' });
  await expect(page.getByText('Likely 9.5 GW short')).toBeVisible();
  await expect(page.getByText(/^Likely high for/)).toBeHidden();
});

test('a miss of the rate reader shows its line and the right answer', async ({ page }) => {
  await open(page, 'Rates');
  await page.getByRole('slider', { name: 'Question to AEP Texas' }).fill('10');
  await expect(headline(page)).toHaveText('4.032%');
  await expect(page.getByText('Wrong. The sheet says 9.307%.')).toBeVisible();
  await expect(page.locator('mark')).toHaveText('4.032');
  await expect(page).toHaveURL('/?view=rates');
});

test('Your bill: pausing changes what each month costs, today and under the new rules', async ({
  page,
}) => {
  await open(page, 'Your bill');
  const today = page.getByRole('figure').filter({ hasText: 'four peaks' });
  const next = page.getByRole('figure').filter({ hasText: 'twelve peaks' });
  await expect(today).toContainText('$0 a year');
  await today.getByRole('slider').fill('2');
  await expect(today).toContainText('February 2026 doesn’t count.');
  await expect(next).toContainText('Missed');
  await page.keyboard.press('p');
  await expect(today).toContainText('$751K a year');
  await page.getByRole('button', { name: 'Year before' }).click();
  await expect(page.getByText('Jan 2025 to Dec 2025')).toBeVisible();
});

test('one site is used on every screen, and a type fills in the rest', async ({ page }) => {
  await open(page, 'Your bill');
  await page.getByRole('button', { name: /^Type of site/ }).click();
  await page.getByRole('button', { name: 'steel mill', exact: true }).click();
  await expect(headline(page)).toContainText('$4.51M a year');
  await page.keyboard.press('2');
  await expect(page.getByRole('button', { name: 'Switch off 48 MW' })).toBeVisible();
  for (const key of ['1', '4']) {
    await page.keyboard.press(key);
    await expect(page.getByRole('button', { name: 'Type of site, steel mill' })).toBeVisible();
  }
  await expect(page).toHaveURL('/?view=record&mw=60&type=steel&share=80&cost=250');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Can switch off, 80% of it' })).toBeVisible();
});

test('the bill opens from a call, and an evening from the bill', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'See what this means for your bill' }).click();
  await expect(headline(page)).toContainText(headlines['Your bill']);
  await page.getByRole('figure').getByRole('slider').last().fill('0');
  await page.getByRole('button', { name: 'Open that evening' }).click();
  await expect(month(page, 'December')).toBeVisible();
});

test('says so when the rate reader’s answers do not load', async ({ page }) => {
  await page.route('**/data/reader.json', (route) => route.abort());
  await page.goto('/?view=rates');
  await expect(page.getByText('The answers didn’t load')).toBeVisible();
});

async function openNow(page: Page) {
  await page.goto('/?view=now&cost=40', { waitUntil: 'networkidle' });
  await expect(headline(page)).toContainText('Switch off');
}

test('Now: a stop made by hand ends when the price drops', async ({ page }) => {
  await openNow(page);
  await page.getByRole('button', { name: 'Switch off 10 MW' }).click();
  await expect(headline(page)).toContainText('Stay off');
  await page.getByRole('slider', { name: 'Time of day' }).fill(String(14 * 3600 + 40 * 60));
  await expect(headline(page)).toContainText('Keep running');
  await expect(page.getByText(/^Running\. Back on at 2:35/)).toBeVisible();
});

test('Now: plays by itself and works from the keyboard alone', async ({ page }) => {
  await openNow(page);
  await page.keyboard.press('a');
  await expect(page.getByRole('switch', { name: 'Automatic' })).toBeChecked();
  await expect(headline(page)).toContainText('Stay off');
  await page.keyboard.press('Space');
  await expect(headline(page)).toContainText('Keep running', { timeout: 10_000 });
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText(/Dec 23, 2:/)).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.getByRole('slider', { name: 'Time of day' }).fill(String(8 * 3600));
  await expect(headline(page)).toContainText('until 9');
});

test('Now: a site’s own numbers change the advice, and the past years say Backtest', async ({
  page,
}) => {
  await openNow(page);
  await page.keyboard.press('e');
  const sheet = page.getByRole('dialog', { name: 'Zone and stop limits' });
  await expect(sheet.getByText('Backtest', { exact: true })).toBeVisible();
  expect(await violations(page)).toEqual([]);
  await sheet.getByLabel('One stop and restart loses').selectOption('$50 a MW');
  await page.keyboard.press('Escape');
  await expect(headline(page)).toContainText('Keep running');
});

test('Now: nothing around the chart moves while the day plays', async ({ page }) => {
  await openNow(page);
  await page.keyboard.press('a');
  const slider = page.getByRole('slider', { name: 'Time of day' });
  const place = () =>
    slider.evaluate((input) => input.getBoundingClientRect().top + window.scrollY);
  const before = await place();
  for (const minutes of [-60, 1, 7, 12, 34, 40, 70]) {
    await slider.fill(String(14 * 3600 + minutes * 60));
    expect(await place()).toBe(before);
  }
});

test('Now: says it is a recorded day when live prices do not load', async ({ page }) => {
  await openNow(page);
  await expect(page.getByText('Live prices didn’t load, so this is a recorded day')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Live', exact: true })).toBeHidden();
});

test('Now: says so when the recorded prices do not load', async ({ page }) => {
  await page.route('**/data/now.json', (route) => route.abort());
  await page.goto('/?view=now');
  await expect(page.getByText('The recorded prices didn’t load')).toBeVisible();
});
