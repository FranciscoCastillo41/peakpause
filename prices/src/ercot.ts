const page = 'https://www.ercot.com/content/cdr/html/hb_lz.html';
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

// Seconds since midnight in Texas, then dollars per MWh in the west, north, south and Houston.
export type Row = [at: number, west: number, north: number, south: number, houston: number];
export type Run = { date: string; row: Row };

export async function readPrices(): Promise<Run> {
  const response = await fetch(page, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`ERCOT answered ${response.status}`);
  return parsePrices(await response.text());
}

// A page that changed shape fails here, because no price is better than a wrong one.
export function parsePrices(html: string): Run {
  if (!/RTRDPA(?:&nbsp;|\s)*\+(?:&nbsp;|\s)*LMP/.test(html))
    throw new Error('the price columns changed');
  const { date, at } = timeOf(html);
  const price = (zone: string) => priceOf(html, zone);
  return {
    date,
    row: [at, price('LZ_WEST'), price('LZ_NORTH'), price('LZ_SOUTH'), price('LZ_HOUSTON')],
  };
}

function timeOf(html: string): { date: string; at: number } {
  const stamp = /Last Updated:(?:&nbsp;|\s)*(\w{3}) (\d+), (\d{4}) (\d+):(\d+):(\d+)/.exec(html);
  const [, name = '', day = '', year, hours, minutes, seconds] = stamp ?? [];
  const month = months.indexOf(name) + 1;
  if (!month) throw new Error('no time on ERCOT’s page');
  return {
    date: `${year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`,
    at: Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds),
  };
}

// The third number of a zone's row is what its power is billed at: the price plus ERCOT's adder.
function priceOf(html: string, zone: string): number {
  const [, row = ''] = new RegExp(`>${zone}</td>(.*?)</tr>`, 's').exec(html) ?? [];
  const cells = [...row.matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map(([, text = '']) => text.trim());
  const text = cells[2] ?? '';
  // No saved page has a price of $1,000 or more, so whether ERCOT writes a comma isn't known.
  const isPrice = /^-?(\d*|\d{1,3}(,\d{3})+)\.\d+$/.test(text);
  if (cells.length !== 4 || !isPrice) throw new Error(`no price for ${zone}`);
  return Number(text.replaceAll(',', ''));
}
