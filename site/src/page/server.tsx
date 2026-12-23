import { readFile } from 'node:fs/promises';
import { text } from 'node:stream/consumers';
import { prerenderToNodeStream } from 'react-dom/static';
import type { MonthHours } from '../data/hours.ts';
import { monthKey, readRecord, type RecordFile } from '../data/record.ts';
import { Page } from './Page.tsx';
import { startPlace } from './link.ts';

async function read<File>(path: string) {
  const file: File = JSON.parse(await readFile(`public/data/${path}.json`, 'utf8'));
  return file;
}

export async function render() {
  const history = readRecord(await read<RecordFile>('record'));
  const startHours = await read<MonthHours>(`months/${monthKey(startPlace.date)}`);
  const page = <Page history={history} start={startPlace} startHours={startHours} />;
  const { prelude } = await prerenderToNodeStream(page);
  return text(prelude);
}
