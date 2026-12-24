import type { LiveFile } from './calls.ts';
import type { MonthHours } from './hours.ts';
import type { MachineFile } from './machine.ts';
import type { RecordFile } from './record.ts';

async function load<File>(path: string, options?: RequestInit): Promise<File> {
  const response = await fetch(`data/${path}.json`, options);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  const file: File = await response.json();
  return file;
}

export const loadRecord = () => load<RecordFile>('record');

// A cached copy would hide that a newer call is out.
export const loadCalls = () => load<LiveFile>('live', { cache: 'no-cache' });

let reports: Promise<MachineFile | null> | undefined;

// Fetched when its tab first opens. Null when it didn't load.
export const loadReports = () =>
  (reports ??= load<MachineFile>('machine', { cache: 'no-cache' }).catch(() => null));

const months = new Map<string, Promise<MonthHours>>();

export function loadMonth(key: string): Promise<MonthHours> {
  const loading = months.get(key) ?? load<MonthHours>(`months/${key}`);
  months.set(key, loading);
  loading.catch(() => months.delete(key));
  return loading;
}
