import { use, useState, type ReactNode } from 'react';
import type { LiveCall } from '../data/calls.ts';
import { loadFirstToday, loadRecorded } from './load.ts';
import type { NowCall, NowData, PriceDay } from './data.ts';
import { SiteSentence } from '../page/SiteSentence.tsx';
import { canSwitchOff, type Site } from '../page/policy.ts';
import { useKeys } from '../page/useKeys.ts';
import { Badge } from '../ui/Badge.tsx';
import { Button } from '../ui/Button.tsx';
import { Headline } from '../ui/Headline.tsx';
import { IconButton } from '../ui/IconButton.tsx';
import { Keycap } from '../ui/Keycap.tsx';
import { Meter } from '../ui/Meter.tsx';
import { Slider } from '../ui/Slider.tsx';
import { Switch } from '../ui/Switch.tsx';
import { monthDay } from '../ui/words.ts';
import { PriceChart } from './PriceChart.tsx';
import css from './Screen.module.css';
import { SiteSheet } from './SiteSheet.tsx';
import { dayAfter, withCalls } from './calls.ts';
import { endingsOf } from './endings.ts';
import { useShownDay, type ShownDay } from './useShownDay.ts';
import {
  barOf,
  causeOf,
  type Cause,
  clockTime,
  entriesOf,
  statusOf,
  verdictOn,
  type Verdict,
} from './words.ts';

type Props = { calls: LiveCall[]; site: Site; onSite: (site: Partial<Site>) => void };

export function Screen({ calls, ...rest }: Props) {
  const recorded = use(loadRecorded());
  const today = use(loadFirstToday());
  if (!recorded) return <p>The recorded prices didn&rsquo;t load. Reload to try again.</p>;
  return <Loaded data={withCalls(recorded, calls)} today={today} {...rest} />;
}

type LoadedProps = Omit<Props, 'calls'> & { data: NowData; today: PriceDay | null };

function Loaded({ data, today, site, onSite }: LoadedProps) {
  const day = useShownDay(data, today, {
    megawatts: canSwitchOff(site),
    earns: site.costPerMwh,
  });
  const changeSite = (part: Partial<Site>) => {
    onSite(part);
    day.letGo();
  };
  const [wide, setWide] = useState(false);
  const [editing, setEditing] = useState(false);
  const { moment } = day;
  useKeys({
    s: day.press,
    a: day.switchAutomatic,
    z: () => setWide(!wide),
    e: () => setEditing(true),
    n: day.follow,
    ' ': day.play,
    ArrowLeft: () => day.step(-1),
    ArrowRight: () => day.step(1),
  });
  return (
    <div className={css.screen} data-evidence={day.isFollowing ? 'live' : 'replay'}>
      <Decision day={day}>
        <SiteSentence site={site} onChange={changeSite} />
        <Button look="quiet" shortcut="E" onPress={() => setEditing(true)}>
          Zone and stop limits
        </Button>
      </Decision>
      <section className={css.day} aria-label="The day’s price">
        <PriceChart
          moment={moment}
          endings={endingsOf(data.jumps, moment)}
          wide={wide}
          onWide={() => setWide(!wide)}
          onGo={day.go}
        />
        <Player {...day} />
      </section>
      <Why {...causeOf(moment, data.fullLine)} />
      <Log day={day} nextCall={data.calls[dayAfter(moment.date)]} />
      <p className={`${css.small} ${css.limits}`}>
        The site is simulated: nothing is switched off. Prices are ERCOT&rsquo;s five-minute prices,{' '}
        {moment.live ? 'shown a few minutes after each one starts' : 'recorded'}. This project has
        no tie to ERCOT.
      </p>
      {editing && (
        <SiteSheet
          site={moment.site}
          past={data.past}
          onChange={day.change}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}

const Why = ({ title, text, source }: Cause) => (
  <section className={css.cause}>
    <h2>{title}</h2>
    <p>{text}</p>
    {source && <p className={css.small}>{source}</p>}
  </section>
);

function Decision({ day, children }: { day: ShownDay; children: ReactNode }) {
  const { moment, automatic } = day;
  const verdict = verdictOn(moment);
  const bar = barOf(moment, verdict);
  return (
    <section className={css.decision} aria-label="What to do now">
      <When {...day} />
      <Headline then={<span className={css.why}>{verdict.why}</span>}>
        {headlineOf(verdict, moment.isOff)}
        <span className={verdict.off ? css.off : css.waiting}>{verdict.until ?? '\u00a0'}</span>
      </Headline>
      <div className={css.act}>
        <Act day={day} verdict={verdict} />
        <Switch on={automatic} shortcut="A" onPress={day.switchAutomatic}>
          Automatic
        </Switch>
      </div>
      <div className={css.bar}>{bar !== null && <Meter part={bar} strong />}</div>
      <p className={css.status}>{statusOf(moment, verdict, automatic)}</p>
      <div className={css.site}>{children}</div>
    </section>
  );
}

function When({ moment, isFollowing, hasLive, isFirst, isLast, step }: ShownDay) {
  return (
    <>
      <div className={css.when}>
        <Badge strong={isFollowing}>{isFollowing ? 'Live' : 'Replay'}</Badge>
        <span className={css.clock}>
          {monthDay(moment.date)}, {clockTime(moment.time)}
        </span>
        <span className={css.steps}>
          <IconButton label="Day before" disabled={isFirst} onPress={() => step(-1)}>
            <path d="M10 3.5L5.5 8l4.5 4.5" />
          </IconButton>
          <IconButton label="Next day" disabled={isLast} onPress={() => step(1)}>
            <path d="M6 3.5L10.5 8L6 12.5" />
          </IconButton>
        </span>
      </div>
      {!hasLive && (
        <p className={css.small}>Live prices didn&rsquo;t load, so this is a recorded day.</p>
      )}
    </>
  );
}

function headlineOf({ off, late }: Verdict, isOff: boolean) {
  if (late) return 'No fresh price';
  if (isOff) return 'Stay off';
  return off ? 'Switch off' : 'Keep running';
}

function Act({ day, verdict }: { day: ShownDay; verdict: Verdict }) {
  const { moment, automatic, press } = day;
  const { isOff, jump, site } = moment;
  if (isOff)
    return (
      <Button shortcut="S" onPress={press}>
        {automatic ? 'Keep running' : `Turn ${site.megawatts} MW back on`}
      </Button>
    );
  const canStop = verdict.off || (!automatic && jump !== null);
  return (
    <Button
      {...(verdict.off && !automatic && { look: 'strong' })}
      disabled={!canStop}
      shortcut="S"
      onPress={press}
    >
      {`Switch off ${site.megawatts} MW`}
    </Button>
  );
}

function Player({ moment, end, playing, play, go, hasLive, isFollowing, follow }: ShownDay) {
  const { time } = moment;
  return (
    <div className={css.player}>
      <IconButton label={playing ? 'Pause the replay' : 'Play the day'} onPress={play}>
        {playing ? (
          <path d="M5.5 3.5v9M10.5 3.5v9" />
        ) : (
          <path d="M5 3.2v9.6L12.5 8z" fill="currentcolor" />
        )}
      </IconButton>
      <Slider
        label="Time of day"
        text={clockTime(time)}
        value={Math.min(time, end)}
        min={0}
        max={end}
        step={60}
        onChange={go}
      />
      <Keycap>Space</Keycap>
      {hasLive && (
        <Button look="quiet" shortcut="N" disabled={isFollowing} onPress={follow}>
          Live
        </Button>
      )}
    </div>
  );
}

type LogProps = { day: ShownDay; nextCall: NowCall | undefined };

function Log({ day: { moment, go }, nextCall }: LogProps) {
  return (
    <section className={css.log}>
      <h2>Today</h2>
      <ol>
        {entriesOf(moment, nextCall).map(({ at, when, name, did, result }) => (
          <li key={`${name} ${at}`}>
            <button type="button" className={css.entry} onClick={() => go(at + 60)}>
              <span className={css.time}>{when}</span>
              <span>{name}</span>
              <span className={css.did}>{did}</span>
              <span className={css.result}>{result}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
