import { addRun, dateInTexas, readDay, type Day } from './days.ts';
import { readPrices } from './ercot.ts';

const page = 'https://franciscocastillo41.github.io';

export default {
  async scheduled(_event, { DAYS }) {
    await addRun(DAYS, await readPrices());
  },

  async fetch(request, { DAYS }) {
    if (request.method !== 'GET' || new URL(request.url).pathname !== '/today')
      return new Response('Only GET /today is here.\n', { status: 404 });
    const date = dateInTexas(new Date());
    const day = await readDay(DAYS, date);
    return new Response(day ?? JSON.stringify({ date, runs: [] } satisfies Day), {
      headers: {
        'content-type': 'application/json',
        'cache-control': 'max-age=30',
        'access-control-allow-origin': page,
      },
    });
  },
} satisfies ExportedHandler<Env>;
