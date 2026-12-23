import { startTransition, useEffect, useRef, useState } from 'react';
import { loadMonth } from '../data/load.ts';
import type { MonthHours } from '../data/hours.ts';
import { monthKey, type Day, type History, type Month } from '../data/record.ts';

type Opened = { day: Day; month: Month; hours: MonthHours; revealed: boolean };

export type Evening = Opened & {
  isFirst: boolean;
  isLast: boolean;
  failed: boolean;
  show: (day: Day) => Promise<boolean>;
  step: (by: 1 | -1) => void;
  reveal: (revealed: boolean) => void;
};

export function useEvening(history: History, startDate: string, startHours: MonthHours): Evening {
  const [opened, setOpened] = useState(() => openEvening(history, startHours, startDate));
  const [failed, setFailed] = useState(false);
  const wanted = useRef(startDate);
  const index = history.days.indexOf(opened.day);
  useNeighbours(history.months, opened.month);

  const show = async ({ date }: Day) => {
    wanted.current = date;
    const hours = await loadMonth(monthKey(date)).catch(() => null);
    if (wanted.current !== date) return false;
    setFailed(hours === null);
    if (!hours) {
      wanted.current = opened.day.date;
      return false;
    }
    const next = openEvening(history, hours, date);
    startTransition(() =>
      setOpened((now) => ({ ...next, revealed: now.revealed && now.month === next.month })),
    );
    return true;
  };

  // Counts from the day last asked for, so fast presses don't get lost while one is being drawn.
  const step = (by: 1 | -1) => {
    const from = history.days.findIndex(({ date }) => date === wanted.current);
    const next = history.days[from + by];
    if (next) void show(next);
  };

  return {
    ...opened,
    isFirst: index === 0,
    isLast: index === history.days.length - 1,
    failed,
    show,
    step,
    reveal: (revealed) => setOpened((now) => ({ ...now, revealed })),
  };
}

function useNeighbours(months: Month[], month: Month) {
  useEffect(() => {
    const at = months.indexOf(month);
    for (const neighbour of [months[at - 1], months[at + 1]])
      if (neighbour) loadMonth(neighbour.key).catch(() => {});
  }, [months, month]);
}

function openEvening(history: History, hours: MonthHours, date: string): Opened {
  const month = history.months.find(({ key }) => key === monthKey(date));
  const day = month?.days.find((each) => each.date === date);
  if (!month || !day) throw new Error(`no evening before ${date}`);
  return { day, month, hours, revealed: false };
}
