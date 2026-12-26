import backtest from '../../../reports/backtest.json';
import policy from '../data/policy.json';
import { monthAndYear, shortDay } from '../ui/words.ts';
import css from './About.module.css';
import { leadMayBeLuckBelow } from './policy.ts';

const percent = (share: number) => `${(share * 100).toFixed(1)}%`;

export function About({ months, firstCall }: { months: number; firstCall: string | null }) {
  return (
    <div className={css.about}>
      <p>
        Texas will bill large sites by what they draw in each month&rsquo;s busiest half-hour. Every
        evening, peakpause forecasts tomorrow&rsquo;s demand, works out the chance that it holds the
        month&rsquo;s peak, and says switch off when the likely saving beats two hours of downtime.
      </p>
      <h3>What to be careful about</h3>
      <ul>
        <BillingRule />
        <li>
          The method was chosen while looking at these same {months} months. Only live calls will be
          a fair test, and they{' '}
          {firstCall ? `started with the one for ${shortDay(firstCall)}` : 'haven’t started'}.
        </li>
        <li>
          Scored on the public hourly number. The official peak is a half-hour that leaves out
          exports and battery charging.
        </li>
        <li>
          ERCOT is still better at tomorrow&rsquo;s peak: it misses by{' '}
          {percent(backtest.ercot_day_ahead_peak_error)} on average, this misses by{' '}
          {percent(backtest.day_ahead_peak_error)}.
        </li>
        <li>
          The simple rule pauses whenever ERCOT&rsquo;s forecast comes close to the month&rsquo;s
          high. Its settings are the best ones in hindsight. Below ${leadMayBeLuckBelow} per MWh,
          our lead over it could be luck.
        </li>
        <li>
          The likely range holds the middle {policy.range_percent}% of the model&rsquo;s outcomes.
          Real demand landed inside tomorrow&rsquo;s range on{' '}
          {Math.round(policy.share_inside_range * 100)}% of these days. The chance is corrected
          afterwards for past overconfidence, so the amber part of a range isn&rsquo;t the chance
          itself.
        </li>
        <li>
          {backtest.skipped_months.map(monthAndYear).join(' and ')} are missing from the data.
        </li>
        <li>Advice only, for sites under 75 MW. It controls nothing.</li>
      </ul>
      <h3>Sources</h3>
      <p>
        Demand from the public reports of ERCOT, the Texas grid operator. Not affiliated with or
        endorsed by ERCOT. Its past forecasts from the U.S. Energy Information Administration.
        Weather by <a href="https://open-meteo.com/">Open-Meteo.com</a>, CC BY 4.0.
      </p>
      <Keys />
    </div>
  );
}

function BillingRule() {
  return (
    <li>
      Every saving here, and in the track record, assumes the rule Texas adopted in December 2026,
      where all 12 months count. Utilities have until June 2027 to apply for rates that use it.
      Until then,{' '}
      <a href="https://interchange.puc.texas.gov/Documents/54817_28_1322201.PDF">
        Oncor&rsquo;s rules
      </a>{' '}
      count only June to September: a pause in any other month saves nothing on this charge, and a
      summer peak is worth three times as much.
    </li>
  );
}

const keys = [
  ['← →', 'Evening before, next evening'],
  ['W', 'Show or hide what happened'],
  ['R', 'Replay the month, or stop'],
  ['L', 'Latest live call, once there is one'],
  ['1 2 3 4', 'Tomorrow, now, track record, rates'],
  ['S A Z E', 'On Now: switch off, automatic, whole day, your site'],
  ['Space N', 'On Now: play the day, or go back to live'],
  ['⌘K or Ctrl K', 'Jump to a month, a miss or a setting'],
] as const;

function Keys() {
  return (
    <>
      <h3 className={css.keysTitle}>Keys</h3>
      <dl className={css.keys}>
        {keys.map(([key, does]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{does}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
