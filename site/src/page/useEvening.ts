import { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { loadMonth } from '../data/load.ts';
import type { LiveCall } from '../data/calls.ts';
import type { History, Month, RaceDay } from '../data/record.ts';
import { listEvenings, openEvening, type Opened } from './evenings.ts';

export type Evening = Opened & {
  revealed: boolean;
  isFirst: boolean;
  isLast: boolean;
  failed: boolean;
  inMonth: string[];
  show: (day: Pick<RaceDay, 'date'>) => Promise<boolean>;
  step: (by: 1 | -1) => void;
  reveal: (revealed: boolean) => void;
};

export function useEvening(history: History, calls: LiveCall[], start: Opened): Evening {
  const [opened, setOpened] = useState({ ...start, revealed: false });
  const [failed, setFailed] = useState(false);
  const wanted = useRef(start.day.date);
  const dates = useMemo(() => listEvenings(history, calls), [history, calls]);
  const { day, month } = opened;
  const index = dates.indexOf(day.date);
  useNeighbours(history.months, month.key);

  const show = async ({ date }: Pick<RaceDay, 'date'>) => {
    // A live month also has days without a call.
    if (!dates.includes(date)) return false;
    wanted.current = date;
    const next = await openEvening(history, calls, date).catch(() => null);
    if (wanted.current !== date) return false;
    setFailed(next === null);
    if (!next) {
      wanted.current = day.date;
      return false;
    }
    // The button answers first and the charts follow, so a slow phone never feels stuck.
    startTransition(() =>
      setOpened((now) => ({ ...next, revealed: now.revealed && now.month.key === next.month.key })),
    );
    return true;
  };

  // Counts from the day last asked for, so fast presses don't get lost while one is being drawn.
  const step = (by: 1 | -1) => {
    const date = dates[dates.indexOf(wanted.current) + by];
    if (date) void show({ date });
  };

  return {
    ...opened,
    isFirst: index === 0,
    isLast: index === dates.length - 1,
    failed,
    inMonth: dates.filter((date) => date.startsWith(month.key)),
    show,
    step,
    reveal: (revealed) =>
      setOpened((now) => ({ ...now, revealed: revealed && now.ending !== null })),
  };
}

function useNeighbours(months: Month[], key: string) {
  useEffect(() => {
    const found = months.findIndex((month) => month.key === key);
    const at = found < 0 ? months.length : found;
    for (const neighbour of [months[at - 1], months[at + 1]])
      if (neighbour) loadMonth(neighbour.key).catch(() => {});
  }, [months, key]);
}
