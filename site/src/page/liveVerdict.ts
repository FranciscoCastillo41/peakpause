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
    return { words: `${name} can’t be settled: some of its demand is missing.` };
  if (!top) return { words: `${name} has no finished day yet.` };
  const when = `${shortDay(top.date)} at ${clock(top.highest)}`;
  const peakDay = days.find(({ date }) => date === top.date);
  if (!peakDay)
    return {
      words:
        state === 'open'
          ? `Highest so far: ${when}, before the calls began. If no later day beats it, ${name} counts neither way.`
          : `It peaked ${when}, before the calls began, so ${name} counts neither way.`,
    };
  if (state === 'open')
    return {
      words: `Highest so far: ${when}. It only counts as caught or missed once ${name} is over.`,
    };
  const { words, outcome } = judgeDay(peakDay, state, costPerMwh);
  const off = days.filter(({ call }) => call && shouldPause(call, costPerMwh)).length;
  return {
    words: `${words}. It was ${when}, with ${off} ${off === 1 ? 'day' : 'days'} off.`,
    ...(outcome && { outcome }),
  };
}
