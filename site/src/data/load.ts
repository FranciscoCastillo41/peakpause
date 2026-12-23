import type { MonthHours } from './hours.ts';
import type { RecordFile } from './record.ts';

async function load<File>(path: string): Promise<File> {
  const response = await fetch(`data/${path}.json`);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  const file: File = await response.json();
  return file;
}

export const loadRecord = () => load<RecordFile>('record');

const months = new Map<string, Promise<MonthHours>>();

export function loadMonth(key: string): Promise<MonthHours> {
  const loading = months.get(key) ?? load<MonthHours>(`months/${key}`);
  months.set(key, loading);
  loading.catch(() => months.delete(key));
  return loading;
}
