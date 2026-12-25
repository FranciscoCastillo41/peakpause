import type { LiveDay, LiveMonth } from '../data/liveMonths.ts';
import { clock, monthName, shortDay } from '../ui/words.ts';
import { outcomeOf, pauseHours, shouldPause, type Outcome } from './policy.ts';

export type Verdict = { words: string; outcome?: Outcome };

const settled: { [outcome in Outcome]: string } = {
  caught: 'Peak caught',
  ran: 'Peak missed, the call was to run',
  wrongHours: 'Peak missed, off at the wrong hours',
};

const leading: { [outcome in Outcome]: string } = {
  caught: 'Highest day so far, and the site was off',
  ran: 'Highest day so far, but the call was to run',
  wrongHours: 'Highest day so far, but off at the wrong hours',
};

export function judgeDay(day: LiveDay, state: LiveMonth['state'], costPerMwh: number): Verdict {
  if (day.place === 'waiting') return { words: 'Not known yet' };
  if (day.place === 'beaten') return { words: judgeBeaten(day, costPerMwh) };
  const isSettled = state === 'settled';
  if (!day.call || day.highest === null)
    return isSettled
      ? { words: 'Peak missed, there was no call', outcome: 'ran' }
      : { words: 'Highest day so far, but there was no call' };
  const outcome = outcomeOf({ ...day.call, highest: day.highest }, costPerMwh);
  return isSettled ? { words: settled[outcome], outcome } : { words: leading[outcome] };
}

function judgeBeaten({ call }: LiveDay, costPerMwh: number) {
  if (!call) return 'Not the peak, so nothing was lost';
  return shouldPause(call, costPerMwh)
    ? `Not the peak, so ${pauseHours} hours off for nothing`
    : 'Right, it wasn’t the peak';
}

export function judgeMonth(month: LiveMonth, costPerMwh: number): Verdict {
  const { key, state, top, days } = month;
  const name = monthName(key);
  if (state === 'unclear')
    return { words: `${name} can’t be settled, because some of its demand is missing.` };
  if (!top) return { words: `${name} has no finished day yet.` };
  const when = `${shortDay(top.date)} at ${clock(top.highest)}`;
  const peakDay = days.find(({ date }) => date === top.date);
  const before = peakDay ? '' : ', before the calls began';
  if (state === 'open')
    return {
      words: `${name} is still open. Its highest hour so far was ${when}${before}. A call is only settled as caught or missed once the month is over.`,
    };
  if (!peakDay) return { words: `${name} doesn’t count. It peaked ${when}${before}.` };
  const { words, outcome } = judgeDay(peakDay, state, costPerMwh);
  const off = days.filter(({ call }) => call && shouldPause(call, costPerMwh)).length;
  return {
    words: `${name}: ${words.toLowerCase()}. It peaked ${when}, with ${off} ${off === 1 ? 'day' : 'days'} off.`,
    ...(outcome && { outcome }),
  };
}
