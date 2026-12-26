import { useRef, useState, type PointerEvent } from 'react';
import { zones, type Run, type Zone } from '../data/now.ts';
import { scaleBetween, share, type Scale } from '../page/scale.ts';
import { Button } from '../ui/Button.tsx';
import { clock } from '../ui/words.ts';
import { Endings } from './Endings.tsx';
import css from './PriceChart.module.css';
import type { Endings as Ends } from './endings.ts';
import type { Moment } from './moment.ts';
import { hour } from './rule.ts';
import { overlap, upTo, type Span } from './spans.ts';
import { clockTime, price, zoneNames } from './words.ts';

type Props = {
  moment: Moment;
  endings: Ends | 'too few' | null;
  wide: boolean;
  onWide: () => void;
  onGo: (time: number) => void;
};

export function PriceChart({ moment, endings, wide, onWide, onGo }: Props) {
  const { site, time, runs, run, window } = moment;
  const view = viewOf(time, wide);
  const { pointed, ...pan } = usePan(time, view, wide, onGo);
  const shown = runs.filter(({ at, until }) => at <= time && until >= view.from);
  const x = (at: number) => (at - view.from) / (view.to - view.from);
  const [low, high] = boundsOf(shown, site.earns, endings !== null && !wide);
  const y = scaleBetween(low, high);
  const read = (pointed !== null && shown.findLast(({ at }) => at <= pointed)) || run;
  const seen = (spans: Span[]) => overlap(upTo(spans, time), view);
  return (
    <>
      <Read run={read} zone={site.zone} wide={wide} onWide={onWide} />
      <svg
        className={css.chart}
        role="img"
        aria-label={`${zoneNames[site.zone]} zone price up to ${clockTime(time)}, now ${price(run[site.zone])} per MWh. ${describe(endings)}`}
        {...pan}
      >
        <rect className={css.touch} width="100%" height="100%" />
        <Prices low={low} high={high} y={y} />
        <Hours view={view} x={x} wide={wide} />
        {window && <Band look={css.window} spans={overlap([window], view)} x={x} />}
        <Band look={css.rule} spans={seen(moment.ruleOff)} x={x} />
        {othersThan(site.zone).map((zone) => (
          <Line key={zone} look={css.other} {...{ zone, shown, view, time, low, high }} />
        ))}
        <line className={css.earns} x2="100%" y1={share(y(site.earns))} y2={share(y(site.earns))} />
        <Line look={css.ours} zone={site.zone} {...{ shown, view, time, low, high }} />
        <text className={css.halo} x="6" y={share(y(site.earns))} dy="-7">
          Your site earns ${site.earns}
        </text>
        <State x={x} ran={overlap([{ from: 0, to: time }], view)} off={seen(moment.off)} />
        {endings && !wide && <Endings endings={endings} view={view} x={x} />}
        {read !== run && <Dot run={read} zone={site.zone} x={share(x(read.at))} y={y} />}
        <Dot run={run} zone={site.zone} x={share(x(time))} y={y} />
      </svg>
    </>
  );
}

const othersThan = (zone: Zone) => zones.filter((each) => each !== zone);

type ReadProps = Pick<Props, 'wide' | 'onWide'> & { run: Run; zone: Zone };

function Read({ run, zone, wide, onWide }: ReadProps) {
  return (
    <div className={css.read}>
      <span>
        {zoneNames[zone]} <b>{price(run[zone])}</b>{' '}
        <span className={css.roomy}>per MWh at {clockTime(run.at)}</span>
      </span>
      <span className={css.others}>
        <span className={css.tight}>Others in gray</span>
        {othersThan(zone).map((each) => (
          <span key={each} className={css.roomy}>
            {zoneNames[each]} {price(run[each])}
          </span>
        ))}
      </span>
      <Button look="quiet" shortcut="Z" onPress={onWide}>
        {wide ? '6 hours' : 'Whole day'}
      </Button>
    </div>
  );
}

const sixHours = 6 * hour;
const viewOf = (time: number, wide: boolean): Span =>
  wide ? { from: 0, to: 24 * hour } : { from: time - sixHours / 2, to: time + sixHours / 2 };

const describe = (endings: Ends | 'too few' | null) =>
  endings && endings !== 'too few'
    ? `Of ${endings.total} past jumps that lasted this long, half ended within another ${Math.round(endings.half / 60)} minutes.`
    : '';

// Leaves room at the top for the words about past jumps.
function boundsOf(runs: Run[], earns: number, words: boolean): [low: number, high: number] {
  const prices = runs.flatMap((run) => zones.map((zone) => run[zone]));
  return [Math.min(0, ...prices), Math.max(earns * 1.5, ...prices) * (words ? 1.35 : 1.08)];
}

// Dragging pulls six hours along under the finger. On the whole day it goes to that time.
function usePan(time: number, view: Span, wide: boolean, onGo: (time: number) => void) {
  const held = useRef<{ x: number; time: number } | null>(null);
  const [pointed, setPointed] = useState<number | null>(null);
  const timeAt = ({ currentTarget, clientX }: PointerEvent<SVGSVGElement>) => {
    const { left, width } = currentTarget.getBoundingClientRect();
    const perPixel = (view.to - view.from) / width;
    if (held.current && !wide) return held.current.time - (clientX - held.current.x) * perPixel;
    return view.from + (clientX - left) * perPixel;
  };
  return {
    pointed,
    onPointerDown: (event: PointerEvent<SVGSVGElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      held.current = { x: event.clientX, time };
      setPointed(null);
      if (wide) onGo(timeAt(event));
    },
    onPointerMove: (event: PointerEvent<SVGSVGElement>) => {
      if (held.current) onGo(timeAt(event));
      else if (event.pointerType === 'mouse') setPointed(timeAt(event));
    },
    onPointerUp: () => {
      held.current = null;
    },
    onPointerCancel: () => {
      held.current = null;
    },
    onPointerLeave: () => setPointed(null),
  };
}

function Prices({ low, high, y }: { low: number; high: number; y: Scale }) {
  const step =
    [10, 20, 25, 50, 100, 250, 500, 1000].find((each) => (high - low) / each <= 6) ?? 2000;
  const first = Math.ceil(low / step);
  const values = Array.from(
    { length: Math.floor(high / step) - first + 1 },
    (_, at) => (first + at) * step,
  );
  return values.map((value) => (
    <g key={value} className={css.grid}>
      <line x2="100%" y1={share(y(value))} y2={share(y(value))} />
      <text x="-8" y={share(y(value))} dy="4" textAnchor="end">
        {value < 0 && '−'}${Math.abs(value)}
      </text>
    </g>
  ));
}

type Place = (time: number) => number;

function Hours({ view, x, wide }: { view: Span; x: Place; wide: boolean }) {
  const every = wide ? 3 : 1;
  const first = Math.ceil(view.from / hour / every) * every;
  const hours = Array.from({ length: 9 }, (_, at) => first + at * every);
  return hours
    .filter((at) => x(at * hour) <= 1 && (wide || Math.abs(x(at * hour) - 0.5) < 0.46))
    .map((at) => (
      <text
        key={at}
        className={at % (2 * every) ? `${css.hour} ${css.roomy}` : css.hour}
        x={share(x(at * hour))}
        y="100%"
        dy="26"
        textAnchor={anchorAt(x(at * hour))}
      >
        {hourName(at)}
      </text>
    ));
}

function anchorAt(part: number) {
  if (part === 0) return 'start';
  return part === 1 ? 'end' : 'middle';
}

function hourName(at: number) {
  if (at === 24) return 'Midnight';
  return at === 12 ? 'Noon' : clock((at + 24) % 24);
}

type BandProps = { look: string | undefined; spans: Span[]; x: Place };

const Band = ({ look, spans, x }: BandProps) =>
  spans.map(({ from, to }) => (
    <rect
      key={from}
      className={look}
      x={share(x(from))}
      width={share(x(to) - x(from))}
      height="100%"
    />
  ));

type LineProps = {
  look: string | undefined;
  zone: Zone;
  shown: Run[];
  view: Span;
  time: number;
  low: number;
  high: number;
};

function Line({ look, zone, shown, view, time, low, high }: LineProps) {
  const [first] = shown;
  if (!first) return null;
  const steps = shown.map((run) => `H${Math.max(run.at, view.from)}V${-run[zone]}`).join('');
  return (
    <svg
      viewBox={`${view.from} ${-high} ${view.to - view.from} ${high - low}`}
      preserveAspectRatio="none"
      width="100%"
      height="100%"
    >
      <path
        className={look}
        d={`M${Math.max(first.at, view.from)} ${-first[zone]}${steps}H${time}`}
      />
    </svg>
  );
}

// Under the chart: gray while the site ran, amber while it was off.
function State({ ran, off, x }: { ran: Span[]; off: Span[]; x: Place }) {
  const strip = (look: string | undefined) => (span: Span) => (
    <line
      key={`${look} ${span.from}`}
      className={look}
      x1={share(x(span.from))}
      x2={share(x(span.to))}
      y1="100%"
      y2="100%"
    />
  );
  return (
    <g className={css.state}>
      {ran.map(strip(css.ran))}
      {off.map(strip(css.off))}
    </g>
  );
}

function Dot({ run, zone, x, y }: { run: Run; zone: Zone; x: string; y: Scale }) {
  return (
    <>
      <line className={css.now} x1={x} x2={x} y2="100%" />
      <circle className={css.dot} cx={x} cy={share(y(run[zone]))} />
    </>
  );
}
