export type Result =
  'paused' | 'late' | 'missed' | 'kept_running' | 'mac_off' | 'no_call' | 'no_report';

export type MachineDay = {
  date: string;
  result: Result;
  isTest: boolean;
  opens: string | null;
  closes: string | null;
  asked: string | null;
  gone: string | null;
  back: string | null;
  killed: boolean;
  stoppedAt: number | null;
  resumedAt: number | null;
  fingerprint: string | null;
  resumedFingerprint: string | null;
  stepsRepeated: number;
  ranMinutes: number;
  // Null in a minute without a reading, so a sleeping Mac never looks like a pause.
  power: { from: string; watts: (number | null)[] } | null;
};
export type MachineFile = { paused: number; asked: number; off: number; days: MachineDay[] };

type ReportedDay = {
  day: string;
  result: Exclude<Result, 'no_report'>;
  test: boolean;
  opens: string | null;
  closes: string | null;
  asked: string | null;
  gone: string | null;
  back: string | null;
  killed: boolean;
  stopped_at_step: number | null;
  resumed_at_step: number | null;
  fingerprint: string | null;
  resumed_fingerprint: string | null;
  steps_repeated: number;
  ran_minutes: number;
  gpu_watts: { from: string; each_minute: (number | null)[] } | null;
};

const kept = 62;

export function readReports(text: string): MachineFile {
  const days = text
    .split('\n')
    .filter(Boolean)
    .map((line): MachineDay => {
      const report: ReportedDay = JSON.parse(line);
      return toDay(report);
    });
  const count = (...results: Result[]) =>
    days.filter(({ result, isTest }) => !isTest && results.includes(result)).length;
  return {
    paused: count('paused'),
    asked: count('paused', 'late', 'missed'),
    off: count('mac_off'),
    days: days.slice(-kept),
  };
}

const toDay = (report: ReportedDay): MachineDay => ({
  date: report.day,
  result: report.result,
  isTest: report.test,
  opens: report.opens,
  closes: report.closes,
  asked: report.asked,
  gone: report.gone,
  back: report.back,
  killed: report.killed,
  stoppedAt: report.stopped_at_step,
  resumedAt: report.resumed_at_step,
  fingerprint: report.fingerprint,
  resumedFingerprint: report.resumed_fingerprint,
  stepsRepeated: report.steps_repeated,
  ranMinutes: report.ran_minutes,
  power: report.gpu_watts && { from: report.gpu_watts.from, watts: report.gpu_watts.each_minute },
});

const unreported = (date: string): MachineDay => ({
  date,
  result: 'no_report',
  isTest: false,
  opens: null,
  closes: null,
  asked: null,
  gone: null,
  back: null,
  killed: false,
  stoppedAt: null,
  resumedAt: null,
  fingerprint: null,
  resumedFingerprint: null,
  stepsRepeated: 0,
  ranMinutes: 0,
  power: null,
});

// A day that had a call but sent no report is shown as a gap, not left out.
export function withGaps(days: MachineDay[], called: string[], today: string): MachineDay[] {
  const first = days[0]?.date;
  if (!first) return [];
  const reported = new Set(days.map(({ date }) => date));
  const gaps = called.filter((date) => date > first && date < today && !reported.has(date));
  return [...days, ...gaps.map(unreported)].toSorted((a, b) => a.date.localeCompare(b.date));
}
