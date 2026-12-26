import type { LiveCall } from '../data/calls.ts';
import type { NowCall, NowData } from './data.ts';
import { pauseHours, peakValue, shouldPause } from '../page/policy.ts';
import { earnings } from './rule.ts';

export const dayAfter = (date: string) =>
  new Date(Date.parse(`${date}T00:00Z`) + 86_400_000).toISOString().slice(0, 10);

const nowCall = (call: LiveCall): NowCall => ({
  chance: call.chance,
  madeAt: call.madeAt,
  start: call.start,
  hours: pauseHours,
  peakValue,
  pausesAt: earnings.filter((earns) => shouldPause(call, earns)),
});

// The recorded days keep the calls they were recorded with.
export const withCalls = (data: NowData, calls: LiveCall[]): NowData => ({
  ...data,
  calls: { ...Object.fromEntries(calls.map((call) => [call.date, nowCall(call)])), ...data.calls },
});
