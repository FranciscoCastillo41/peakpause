import type { LiveFile } from '../data/calls.ts';

const firstReplay = '2026-08-24';
export const startSite = { megawatts: 10, costPerMwh: 100 };
export const noCalls: LiveFile = { first: null, made: 0, missed: 0, calls: [], months: [] };

export const homeOf = ({ calls }: LiveFile) => calls.at(-1)?.date ?? firstReplay;
