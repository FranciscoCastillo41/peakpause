import { readFile } from 'node:fs/promises';
import { text } from 'node:stream/consumers';
import { prerenderToNodeStream } from 'react-dom/static';
import { readLog } from '../data/calls.ts';
import type { MonthHours } from '../data/hours.ts';
import { readReports } from '../data/machine.ts';
import { monthKey, readRecord, type RecordFile } from '../data/record.ts';
import { Page } from './Page.tsx';
import { openReplayed } from './evenings.ts';
import { fromQuery } from './link.ts';
import { homeOf, noCalls } from './start.ts';

export { readLog, readReports };

async function read<File>(path: string) {
  const file: File = JSON.parse(await readFile(`public/data/${path}.json`, 'utf8'));
  return file;
}

// Always a replayed evening. A live call in plain HTML would keep saying "tomorrow" for days.
export async function render() {
  const history = readRecord(await read<RecordFile>('record'));
  const home = homeOf(noCalls);
  const hours = await read<MonthHours>(`months/${monthKey(home)}`);
  const page = (
    <Page
      history={history}
      live={noCalls}
      place={fromQuery('', [], home)}
      opened={openReplayed(history, hours, home)}
    />
  );
  const { prelude } = await prerenderToNodeStream(page);
  return text(prelude);
}
