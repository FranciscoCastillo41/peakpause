import { loadFrom } from '../data/load.ts';
import {
  readNow,
  readToday,
  type NowData,
  type NowFile,
  type PriceDay,
  type TodayFile,
} from './data.ts';
import { pricesUrl } from './pricesUrl.ts';

let recorded: Promise<NowData | null> | undefined;
let firstToday: Promise<PriceDay | null> | undefined;

export function loadRecorded() {
  recorded ??= loadFrom<NowFile>('data/now.json')
    .then(readNow)
    .catch(() => null);
  return recorded;
}

export const loadToday = (): Promise<PriceDay | null> =>
  loadFrom<TodayFile>(pricesUrl, { signal: AbortSignal.timeout(4000) })
    .then(readToday)
    .catch(() => null);

export function loadFirstToday() {
  firstToday ??= loadToday();
  return firstToday;
}
