import { use, useMemo, useState } from 'react';
import type { LiveCall } from '../data/calls.ts';
import { loadReports } from '../data/load.ts';
import { withGaps, type MachineDay, type MachineFile } from '../data/machine.ts';
import { Badge } from '../ui/Badge.tsx';
import { Headline } from '../ui/Headline.tsx';
import { shortDay } from '../ui/words.ts';
import { Facts } from './Facts.tsx';
import css from './Machine.module.css';
import { MachineDays } from './MachineDays.tsx';
import { PowerChart } from './PowerChart.tsx';
import layout from './Tomorrow.module.css';
import { Meaning } from './Meaning.tsx';
import { When } from './When.tsx';
import { describeDay } from './machineWords.ts';
import { useNow } from './standing.ts';
import { useKeys } from './useKeys.ts';

const label = 'Our own report';

export function Machine({ calls }: { calls: LiveCall[] }) {
  const file = use(loadReports());
  const { date: today } = useNow();
  const days = useMemo(
    () =>
      withGaps(
        file?.days ?? [],
        calls.map(({ date }) => date),
        today,
      ),
    [file, calls, today],
  );
  const [chosen, setChosen] = useState<string | null>(null);
  const day = days.find(({ date }) => date === chosen) ?? days.at(-1);
  if (!file || !day) return <Nothing failed={file === null} />;
  return <Reported file={file} days={days} day={day} onDay={setChosen} />;
}

type ReportedProps = {
  file: MachineFile;
  days: MachineDay[];
  day: MachineDay;
  onDay: (date: string) => void;
};

function Reported({ file, days, day, onDay }: ReportedProps) {
  const index = days.indexOf(day);
  const step = (by: 1 | -1) => {
    const next = days[index + by];
    if (next) onDay(next.date);
  };
  useKeys({ ArrowLeft: () => step(-1), ArrowRight: () => step(1) });
  const { headline, second, story } = describeDay(day);
  return (
    <div className={layout.screen}>
      <div className={layout.answer}>
        <When
          label={day.isTest ? 'Test run' : label}
          steps={['Day before', 'Next day']}
          isFirst={index === 0}
          isLast={index === days.length - 1}
          onStep={step}
        >
          {shortDay(day.date)}
        </When>
        <div className={css.day}>
          <Headline then={story}>
            {headline} <span className={css.second}>{second}</span>
          </Headline>
        </div>
      </div>
      <PowerChart day={day} />
      <div className={layout.worth}>
        <Facts day={day} />
      </div>
      <MachineDays file={file} days={days} day={day} onDay={onDay} />
      <Meaning day={day} />
    </div>
  );
}

function Nothing({ failed }: { failed: boolean }) {
  return (
    <div className={css.nothing}>
      <Badge>{label}</Badge>
      <div className={css.day}>
        {failed ? (
          <Headline then="Reload the page to try again.">The report didn’t load.</Headline>
        ) : (
          <Headline then="Every evening’s call will also run a small AI training job on our own Mac. When the call says switch off, only that job stops, and the Mac stays on. Each day shows up here after its hours are over.">
            No days yet.
          </Headline>
        )}
      </div>
      <Meaning day={null} />
    </div>
  );
}
