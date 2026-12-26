import { use, useState } from 'react';
import { loadNow } from '../data/load.ts';
import type { NowData } from '../data/now.ts';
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
import css from './Replay.module.css';
import { SiteSheet } from './SiteSheet.tsx';
import { endingsOf } from './endings.ts';
import { useReplayedDay, type ReplayedDay } from './useReplayedDay.ts';
import {
  barOf,
  causeOf,
  clockTime,
  entriesOf,
  siteWords,
  statusOf,
  verdictOn,
  type Verdict,
} from './words.ts';

export function Replay() {
  const data = use(loadNow());
  if (!data) return <p>The recorded prices didn&rsquo;t load. Reload to try again.</p>;
  return <Screen data={data} />;
}

function Screen({ data }: { data: NowData }) {
  const day = useReplayedDay(data);
  const [wide, setWide] = useState(false);
  const [editing, setEditing] = useState(false);
  const { moment } = day;
  const cause = causeOf(moment, data.fullLine);
  useKeys({
    s: day.press,
    a: day.switchAutomatic,
    z: () => setWide(!wide),
    e: () => setEditing(true),
    ' ': day.play,
    ArrowLeft: () => day.step(-1),
    ArrowRight: () => day.step(1),
  });
  return (
    <div className={css.screen}>
      <Decision day={day} onEdit={() => setEditing(true)} />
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
      <section className={css.cause}>
        <h2>{cause.title}</h2>
        <p>{cause.text}</p>
        {cause.source && <p className={css.small}>{cause.source}</p>}
      </section>
      <Log day={day} />
      <p className={`${css.small} ${css.limits}`}>
        The site is simulated: nothing is switched off. Prices are ERCOT&rsquo;s five-minute prices,
        recorded December 22 to 25, 2026. This project has no tie to ERCOT.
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

function Decision({ day, onEdit }: { day: ReplayedDay; onEdit: () => void }) {
  const { moment, automatic, isFirst, isLast, step } = day;
  const verdict = verdictOn(moment);
  const bar = barOf(moment, verdict);
  return (
    <section className={css.decision} aria-label="What to do now">
      <div className={css.when}>
        <Badge>Replay</Badge>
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
      <div className={css.site}>
        {siteWords(moment.site)}
        <Button look="quiet" shortcut="E" onPress={onEdit}>
          Edit
        </Button>
      </div>
    </section>
  );
}

function headlineOf({ off }: Verdict, isOff: boolean) {
  if (isOff) return 'Stay off';
  return off ? 'Switch off' : 'Keep running';
}

function Act({ day, verdict }: { day: ReplayedDay; verdict: Verdict }) {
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

function Player({ moment: { time }, end, playing, play, go }: ReplayedDay) {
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
        value={time}
        min={0}
        max={Math.floor(end / 60) * 60}
        step={60}
        onChange={go}
      />
      <Keycap>Space</Keycap>
    </div>
  );
}

function Log({ day: { moment, nextCall, go } }: { day: ReplayedDay }) {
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
