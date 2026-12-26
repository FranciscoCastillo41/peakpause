import type { LiveFile } from './calls.ts';
import type { MonthHours } from './hours.ts';
import type { ReaderSet } from './reader.ts';
import type { RecordFile } from './record.ts';

export async function loadFrom<File>(url: string, options?: RequestInit): Promise<File> {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const file: File = await response.json();
  return file;
}

const load = <File>(name: string, options?: RequestInit) =>
  loadFrom<File>(`data/${name}.json`, options);

export const loadRecord = () => load<RecordFile>('record');

// A cached copy would hide that a newer call is out.
export const loadCalls = () => load<LiveFile>('live', { cache: 'no-cache' });

const months = new Map<string, Promise<MonthHours>>();

export function loadMonth(key: string): Promise<MonthHours> {
  const loading = months.get(key) ?? load<MonthHours>(`months/${key}`);
  months.set(key, loading);
  loading.catch(() => months.delete(key));
  return loading;
}

let reader: Promise<ReaderSet[] | null> | undefined;

export function loadReader() {
  reader ??= load<ReaderSet[]>('reader').catch(() => null);
  return reader;
}
