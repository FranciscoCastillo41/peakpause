import type { MachineDay, Result } from '../data/machine.ts';
import { fromTo, timeOf } from '../ui/words.ts';

export const resultWords: { [result in Result]: string } = {
  paused: 'Paused',
  late: 'Paused late',
  missed: 'Missed the pause',
  kept_running: 'Kept running',
  mac_off: 'Mac was off',
  no_call: 'No call',
  no_report: 'No report yet',
};

export const isIntact = ({ fingerprint, resumedFingerprint, stoppedAt, resumedAt }: MachineDay) =>
  fingerprint !== null && fingerprint === resumedFingerprint && stoppedAt === resumedAt;

const minutes = (count: number) => `${count} minute${count === 1 ? '' : 's'}`;

const headlines: { [result in Result]: (day: MachineDay) => string } = {
  paused: ({ gone, back }) => {
    if (!gone) return 'Training paused.';
    return back ? `Training paused ${fromTo(gone, back)}.` : `Training paused at ${timeOf(gone)}.`;
  },
  late: ({ ranMinutes }) => `Training paused ${minutes(ranMinutes)} late.`,
  missed: () => 'Training missed the pause.',
  kept_running: () => 'Training kept running.',
  mac_off: () => 'The Mac was off.',
  no_call: () => 'Training kept running.',
  no_report: () => 'No report yet.',
};

function afterPause(day: MachineDay) {
  if (day.killed) return `Stopped by force, ${day.stepsRepeated} steps repeated.`;
  return isIntact(day) ? 'Nothing lost.' : '';
}

const seconds: { [result in Result]: (day: MachineDay) => string } = {
  paused: afterPause,
  late: afterPause,
  missed: () => 'It ran right through.',
  kept_running: () => 'No pause was asked for.',
  mac_off: () => 'Not counted.',
  no_call: () => 'There was no call.',
  no_report: () => 'Not counted.',
};

const stories: { [result in Result]: string } = {
  paused: 'Only the training job stopped, and it came back by itself. The Mac stayed on.',
  late: 'Only the training job stops for a pause. The Mac stays on.',
  missed: 'The training job should have stopped for those hours, and it didn’t.',
  kept_running: 'So a small AI training job went on as usual on our Mac.',
  mac_off: 'It was off or asleep for some of those hours, so the day proves nothing.',
  no_call: 'Without a call it can trust, the job on our Mac is left alone.',
  no_report: 'The evening had a call, but our Mac hasn’t sent what it did.',
};

function asked({ result, opens, closes, isTest }: MachineDay) {
  if (isTest) return 'A test with made-up hours, not a real call.';
  if (result === 'kept_running') return 'The evening call said keep running.';
  return opens && closes ? `The evening call said switch off, ${fromTo(opens, closes)}.` : '';
}

export const describeDay = (day: MachineDay) => ({
  headline: headlines[day.result](day),
  second: seconds[day.result](day),
  story: [asked(day), stories[day.result]].filter(Boolean).join(' '),
});
