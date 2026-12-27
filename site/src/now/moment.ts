import { shouldPause } from '../page/policy.ts';
import type { NowCall, NowData, PriceDay, Run } from './data.ts';
import { followRule, hour, type Site, type Step } from './rule.ts';
import { join, overlap, spanAt, within, without, type Span } from './spans.ts';

// What the owner did. By hand, a stop lasts until its reason is gone or the site is turned back
// on. In automatic, `kept` are the stretches where the owner overruled the rule. One that goes on
// for as long as its reason ends at Infinity, because a live jump has no known end.
export type Hands = { automatic: boolean; stopped: Span[]; kept: Span[] };

export type Moment = {
  date: string;
  time: number;
  live: boolean;
  // No price from the last 15 minutes.
  isLate: boolean;
  site: Site;
  runs: Run[];
  run: Run;
  step: Step;
  // Dollars an hour the whole site loses by running. Below zero, it earns.
  loses: number;
  call: NowCall | null;
  // The hours the evening call says to be off, if it does.
  window: Span | null;
  jumps: Span[];
  jump: Span | null;
  ruleOff: Span[];
  // When the call or the rule wants the site off, and when it really is.
  wanted: Span[];
  off: Span[];
  isOff: boolean;
};

const spansOf = (runs: Run[]) => join(runs.map(({ at, until }) => ({ from: at, to: until })));

export function lookAt(
  { calls }: NowData,
  { date, runs, live }: PriceDay,
  time: number,
  site: Site,
  hands: Hands,
): Moment {
  const steps = followRule(runs, site);
  const index = Math.max(
    0,
    runs.findLastIndex(({ at }) => at <= time),
  );
  const [run, step] = [runs[index], steps[index]];
  if (!run || !step) throw new Error(`no prices on ${date}`);
  const call = calls[date] ?? null;
  const window = windowOf(call, site);
  const jumps = spansOf(runs.filter((each) => each[site.zone] > site.earns));
  const ruleOff = spansOf(runs.filter((_, at) => steps[at]?.phase === 'off'));
  const wanted = join(window ? [...ruleOff, window] : ruleOff);
  const reasons = [...wanted, ...jumps];
  const off = hands.automatic
    ? without(wanted, endWithReason(hands.kept, reasons))
    : endWithReason(hands.stopped, reasons);
  return {
    date,
    time,
    live,
    isLate: time >= run.until && live,
    site,
    runs,
    run,
    step,
    loses: (run[site.zone] - site.earns) * site.megawatts,
    call,
    window,
    jumps,
    jump: spanAt(jumps, time) ?? null,
    ruleOff,
    wanted,
    off,
    isOff: spanAt(off, time) !== undefined,
  };
}

const endWithReason = (spans: Span[], reasons: Span[]) =>
  spans.map((span) =>
    span.to === Infinity ? { ...span, to: spanAt(reasons, span.from)?.to ?? span.from } : span,
  );

function windowOf(call: NowCall | null, { earns }: Site): Span | null {
  if (!call || !shouldPause(call, earns, call.peakValue)) return null;
  return { from: call.start * hour, to: (call.start + call.hours) * hour };
}

export const stopCost = ({ restart, megawatts }: Site) => restart * megawatts;

// Dollars that running through these hours loses. Below zero, running earns.
export const lostByRunning = ({ runs, site }: Moment, span: Span) =>
  runs.reduce((sum, run) => {
    const [part] = overlap([{ from: run.at, to: run.until }], span);
    if (!part) return sum;
    return sum + ((run[site.zone] - site.earns) * site.megawatts * (part.to - part.from)) / hour;
  }, 0);

// What a stop for the price kept, after its own cost. The call's hours have their own reason.
export const keptBy = (moment: Moment, stop: Span) =>
  without([stop], moment.window ? [moment.window] : []).reduce(
    (sum, part) => sum + lostByRunning(moment, part) - stopCost(moment.site),
    0,
  );

export function press(moment: Moment, hands: Hands): Hands {
  const { time, wanted, jumps, jump } = moment;
  const list = hands.automatic ? 'kept' : 'stopped';
  const done = endWithReason(hands[list], [...wanted, ...jumps]).filter(({ from }) => from <= time);
  if (spanAt(done, time))
    return {
      ...hands,
      [list]: done.map((span) => (within(time, span) ? { ...span, to: time } : span)),
    };
  const hasReason = spanAt(wanted, time) !== undefined || jump !== null;
  return hasReason ? { ...hands, [list]: [...done, { from: time, to: Infinity }] } : hands;
}

// What the site already did stays as it was. The switch only changes what happens from now on.
export function switchAutomatic({ off, time }: Moment, { automatic }: Hands): Hands {
  if (automatic)
    return {
      automatic: false,
      stopped: off
        .filter(({ from }) => from <= time)
        .map((span) => (within(time, span) ? { ...span, to: Infinity } : span)),
      kept: [],
    };
  return { automatic: true, stopped: [], kept: without([{ from: 0, to: time }], off) };
}
