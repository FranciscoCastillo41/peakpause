import type { LiveFile } from '../data/calls.ts';
import type { Site } from './policy.ts';

const firstReplay = '2026-08-24';
export const startSite: Site = { kind: 'site', megawatts: 10, share: 100, costPerMwh: 100 };
export const noCalls: LiveFile = { first: null, made: 0, missed: 0, calls: [], months: [] };

export const homeOf = ({ calls }: LiveFile) => calls.at(-1)?.date ?? firstReplay;
