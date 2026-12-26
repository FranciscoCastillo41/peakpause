import type { Row, Run } from './ercot.ts';

export type Day = { date: string; runs: Row[] };

const inTexas = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' });
export const dateInTexas = (now: Date) => inTexas.format(now);

// The shortest a store lets a copy live. The two reads of a run are two minutes apart.
const copyLives = { cacheTtl: 30 };

export const readDay = (store: KVNamespace, date: string) => store.get(date, copyLives);

export async function addRun(store: KVNamespace, { date, row }: Run): Promise<boolean> {
  const day = (await store.get<Day>(date, { type: 'json', ...copyLives })) ?? { date, runs: [] };
  const last = day.runs.at(-1);
  if (last && row[0] <= last[0]) return false;
  await store.put(date, JSON.stringify({ date, runs: [...day.runs, row] } satisfies Day));
  return true;
}
