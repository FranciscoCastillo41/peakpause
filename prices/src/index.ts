import { addRun, dateInTexas, readDay, type Day } from './days.ts';
import { readPrices } from './ercot.ts';

// ERCOT refuses visitors from outside the United States, and Cloudflare starts timers on idle
// machines anywhere. Only a request follows the placement in wrangler.jsonc, so the timer sends one.
// The public can't use this host: it only exists between the worker and itself.
const timerUrl = 'https://timer.internal/read';

type Bindings = { DAYS: KVNamespace; SELF: Fetcher };

export default {
  async scheduled(_event: ScheduledController, { SELF }: Bindings): Promise<void> {
    const response = await SELF.fetch(timerUrl, { method: 'POST' });
    if (!response.ok) throw new Error(await response.text());
  },

  async fetch(request: Request, { DAYS }: Bindings): Promise<Response> {
    if (request.url === timerUrl) return storePrices(DAYS);
    if (request.method !== 'GET' || new URL(request.url).pathname !== '/today')
      return new Response('Only GET /today is here.\n', { status: 404 });
    const date = dateInTexas(new Date());
    const day = await readDay(DAYS, date);
    return new Response(day ?? JSON.stringify({ date, runs: [] } satisfies Day), {
      headers: {
        'content-type': 'application/json',
        'cache-control': 'max-age=30',
        'access-control-allow-origin': '*',
      },
    });
  },
} satisfies ExportedHandler<Bindings>;

async function storePrices(days: KVNamespace): Promise<Response> {
  try {
    await addRun(days, await readPrices());
    return new Response();
  } catch (error) {
    return new Response(String(error), { status: 502 });
  }
}
