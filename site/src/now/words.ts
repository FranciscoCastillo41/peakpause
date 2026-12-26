import { zones, type FullLine, type NowCall, type Zone } from './data.ts';
import { clock, dollars, monthName, percent } from '../ui/words.ts';
import { keptBy, lostByRunning, stopCost, type Moment } from './moment.ts';
import { hour, type Site } from './rule.ts';
import { lengthOf, overlap, spanAt, upTo, within, without, type Span } from './spans.ts';

export const zoneNames: { [zone in Zone]: string } = {
  west: 'West',
  north: 'North',
  south: 'South',
  houston: 'Houston',
};

export const price = (value: number) => `${value < 0 ? '−' : ''}$${Math.abs(value).toFixed(2)}`;

export function clockTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const [hours, suffix] = clock(Math.floor(minutes / 60)).split('\u00a0');
  return `${hours}:${String(minutes % 60).padStart(2, '0')}\u00a0${suffix}`;
}

export function duration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ''}`;
}

const keptOrLost = (value: number) => `${value < 0 ? 'Lost' : 'Kept'} ${dollars(value)}`;

export type Verdict = {
  off: boolean;
  waiting?: boolean;
  late?: boolean;
  until?: string;
  why: string;
};

export function verdictOn(moment: Moment): Verdict {
  const { run, step, site, loses, call, window, time } = moment;
  if (call && within(time, window)) return callVerdict(moment, call);
  if (moment.isLate)
    return {
      off: false,
      late: true,
      why: `The last one is from ${clockTime(run.at)}, too old to act on. ERCOT usually sends one every five minutes.`,
    };
  const costs = `Power in the ${zoneNames[site.zone]} zone costs ${price(run[site.zone])} per MWh`;
  const eachHour = `${costs}. Your site earns $${site.earns} from it, so each hour you run loses ${dollars(loses)}.`;
  if (step.phase === 'off') return { off: true, until: 'until the price drops', why: eachHour };
  if (loses <= 0)
    return { off: false, why: `${costs}, and your site earns $${site.earns} from it.` };
  if (step.phase === 'resting')
    return {
      off: false,
      why: `${costs}, more than your site earns. But it has reached your limit of ${site.stopsADay} stops a day or ${site.longestHours} hours at a time, so it runs until the price has been low once.`,
    };
  return {
    off: false,
    waiting: true,
    until: 'for now',
    why: `${eachHour} That isn’t worth a stop yet.`,
  };
}

function callVerdict({ run, site, step }: Moment, { start, hours, chance }: NowCall): Verdict {
  const also =
    step.phase === 'off'
      ? ` Power also costs more than your site earns from it, ${price(run[site.zone])} per MWh.`
      : '';
  return {
    off: true,
    until: `until ${clock(start + hours)}`,
    why: `The call made the evening before says so. There is a ${percent(chance)} chance that today sets the month’s busiest half-hour, and being off then lowers the bill.${also}`,
  };
}

// The bar fills twice: running loses money until a stop is worth it, then being off wins it back.
export function barOf(moment: Moment, { off, waiting }: Verdict): number | null {
  const { site, step, time, window } = moment;
  const cost = stopCost(site);
  if (!cost || within(time, window)) return null;
  const stop = spanAt(moment.off, time);
  if (stop) return clamp(lostByRunning(moment, { from: stop.from, to: time }) / cost);
  if (off) return 1;
  return waiting ? clamp(step.lost / site.restart) : null;
}

const clamp = (part: number) => Math.min(1, Math.max(0, part));

export function statusOf(moment: Moment, { waiting, off }: Verdict, automatic: boolean): string {
  const { time, window, site } = moment;
  const stop = spanAt(moment.off, time);
  if (stop) return offStatus(moment, stop);
  if (within(time, window)) return 'Still running.';
  if (waiting) return waitingStatus(moment, automatic);
  if (off && moment.jump) {
    const lost = lostByRunning(moment, { from: moment.jump.from, to: time });
    return `Still running. That has cost ${dollars(lost)}. A stop costs ${dollars(stopCost(site))}.`;
  }
  return backOnStatus(moment);
}

function offStatus(moment: Moment, { from }: Span) {
  const { time, window, call, site } = moment;
  const since = `Off since ${clockTime(from)}.`;
  if (call && within(time, window))
    return `${since} If the month’s peak falls in this window, it saves ${dollars(call.peakValue * site.megawatts)}.`;
  const [won, cost] = [lostByRunning(moment, { from, to: time }), stopCost(site)];
  if (won < cost)
    return `${since} Won back ${dollars(Math.max(0, won))} of the ${dollars(cost)} this stop costs.`;
  const after = cost ? ', after the cost of the stop' : '';
  return `${since} ${keptOrLost(won - cost)} so far${after}. It comes back on by itself.`;
}

const betweenRuns = 300;

function waitingStatus({ step, site, run }: Moment, automatic: boolean) {
  const eachRun = ((run[site.zone] - site.earns) * betweenRuns) / hour;
  // ERCOT's runs start a few seconds early or late, which would otherwise add a whole run.
  const runs = Math.max(1, Math.ceil((site.restart - step.lost) / eachRun - 0.01));
  const then = `${automatic ? 'Switches off' : 'Worth stopping'} at ${clockTime(run.at + runs * betweenRuns)}`;
  return `Lost ${dollars(step.lost * site.megawatts)} so far. A stop costs ${dollars(stopCost(site))}. ${then} if the price stays here.`;
}

function backOnStatus(moment: Moment) {
  const last = moment.off.findLast(({ to }) => to <= moment.time);
  if (!last) return 'Running.';
  const result = within(last.from, moment.window)
    ? 'That stop was for the evening call'
    : keptOrLost(keptBy(moment, last));
  return `Running. Back on at ${clockTime(last.to)} after ${duration(last.to - last.from)} off. ${result}.`;
}

export type Cause = { title: string; text: string; source?: string };
// How far above the other zones a price has to be before one power line is the likely reason.
const apart = 20;

export function causeOf(moment: Moment, line: FullLine): Cause {
  const { date, time, site } = moment;
  if (moment.isLate)
    return { title: 'No fresh price', text: 'There is nothing to explain until the next one.' };
  const isLineJump = date === line.day && site.zone === 'south' && time >= line.from;
  return isLineJump ? lineCause(line, time) : compareZones(moment);
}

function compareZones({ run, site, live }: Moment): Cause {
  const ours = run[site.zone];
  const others = zones.filter((zone) => zone !== site.zone).map((zone) => run[zone]);
  if (ours <= site.earns)
    return {
      title: 'Nothing unusual',
      text: `Power costs less than your site earns. The other zones are between ${price(Math.min(...others))} and ${price(Math.max(...others))}.`,
    };
  const [, middle = 0] = others.toSorted((a, b) => a - b);
  if (ours - middle > apart)
    return {
      title: 'Not sure',
      text: `Only the ${zoneNames[site.zone]} zone is high, so a power line is likely. ${live ? 'ERCOT names the full lines later, and this page doesn’t read that list live yet.' : 'Several were full at once, and the data doesn’t say which one did it.'}`,
    };
  return {
    title: 'Not one power line',
    text: 'Other zones rose too, so no single line explains it. We haven’t worked out more than that.',
  };
}

function lineCause({ from, to, listedAt, limit, over }: FullLine, time: number): Cause {
  if (time < listedAt)
    return {
      title: 'Not confirmed yet',
      text: `Only the South zone jumped${time < to ? '' : ` at ${clockTime(from)}`}, so a power line is the likely cause. ERCOT names the full lines once an hour. The next list comes at ${clockTime(listedAt)}.`,
    };
  return {
    title: 'Confirmed: one power line',
    text: `The line from Palo Alto to Titan was full from ${clockTime(from)} to ${clockTime(to)}. Had one other line failed, it would have carried up to ${over} MW more than its limit of about ${limit} MW.`,
    source: `ERCOT’s line list, published at ${clockTime(listedAt)}. The line was full in the same price runs as the jump.`,
  };
}

export type Entry = { at: number; when: string; name: string; did: string; result?: string };

// One row for every time there was a reason to stop, and what the site did about it.
export function entriesOf(moment: Moment, tomorrow: NowCall | undefined): Entry[] {
  const jumps = upTo(moment.jumps, moment.time).flatMap((jump) => jumpEntry(moment, jump) ?? []);
  const next = tomorrow && tomorrowEntry(moment, tomorrow);
  return [callEntry(moment), ...jumps, ...(next ? [next] : [])].toSorted((a, b) => a.at - b.at);
}

function jumpEntry(moment: Moment, jump: Span): Entry | null {
  const { time, site, window } = moment;
  const stops = overlap(upTo(moment.off, time), jump);
  const lost = lostByRunning(moment, jump);
  if (!stops.length && lost < stopCost(site)) return null;
  const entry = {
    at: jump.from,
    when: `${clockTime(jump.from)} to ${jump.to >= time ? 'now' : clockTime(jump.to)}`,
    name: 'Price too high',
  };
  if (!stops.length)
    return { ...entry, did: 'The site kept running', result: `Cost ${dollars(lost)}` };
  const inCall = window !== null && !without([jump], [window]).length;
  const kept = stops.reduce((sum, stop) => sum + keptBy(moment, stop), 0);
  return {
    ...entry,
    did: `Off for ${duration(lengthOf(stops))}`,
    result: inCall ? 'Part of the call' : keptOrLost(kept),
  };
}

function callEntry({ date, call, window, off, time, site }: Moment): Entry {
  const name = 'Evening call';
  if (!call) return { at: 0, when: 'All day', name, did: 'No call for this day' };
  if (!window) {
    const chance = call.chance < 0.01 ? 'under 1%' : percent(call.chance);
    return {
      at: 0,
      when: 'All day',
      name,
      did: `Keep running. The chance of the month’s peak is ${chance}`,
    };
  }
  const stopped = lengthOf(overlap(upTo(off, time), window));
  const ran = time < window.from ? 'Coming up' : 'The site kept running';
  const worth = `${dollars(call.peakValue * site.megawatts)} if it’s the peak`;
  return {
    at: window.from,
    when: `${clock(call.start)} to ${clock(call.start + call.hours)}`,
    name,
    did: stopped ? `Off for ${duration(stopped)}` : ran,
    result: stopped || time < window.to ? worth : `Known after ${monthName(date)}`,
  };
}

function tomorrowEntry({ date, time, site }: Moment, call: NowCall): Entry | null {
  const [hours = 0, minutes = 0] = call.madeAt.slice(11, 16).split(':').map(Number);
  const at = hours * hour + minutes * 60;
  if (call.madeAt.slice(0, 10) !== date || time < at) return null;
  const pause = `Switch off ${clock(call.start)} to ${clock(call.start + call.hours)}`;
  return {
    at,
    when: 'Tomorrow',
    name: 'Evening call',
    did: call.pausesAt.includes(site.earns) ? pause : 'Keep running',
    result: `Made at ${clockTime(at)}`,
  };
}

export const siteWords = ({ megawatts, zone, earns }: Site) =>
  `${megawatts} MW in ${zoneNames[zone]}, earns $${earns} per MWh`;
