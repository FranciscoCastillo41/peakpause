import { useRef, useState, type KeyboardEvent } from 'react';
import type { Day, History, Month } from '../data/record.ts';
import { Dialog } from '../ui/Dialog.tsx';
import { Keycap } from '../ui/Keycap.tsx';
import { monthAndYear, shortDay } from '../ui/words.ts';
import css from './Commands.module.css';
import { OutcomeMark } from './OutcomeMark.tsx';
import { monthResult, outcomeWords, type Outcome, type Site } from './policy.ts';

export type Command = {
  name: string;
  note?: string;
  outcome?: Outcome;
  key?: string;
  run: () => void;
};
type Props = {
  actions: Command[];
  history: History;
  site: Site;
  onOpen: (day: Pick<Day, 'date'>) => void;
  onClose: () => void;
};

export function Commands({ actions, history, site, onOpen, onClose }: Props) {
  const [text, setText] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const toCommand = (month: Month): Command => {
    const { outcome } = monthResult(month, site);
    return {
      name: monthAndYear(month.key),
      note: `${outcomeWords[outcome]}, ${shortDay(month.peak.date)}`,
      outcome,
      run: () => onOpen(month.peak),
    };
  };
  const found = search([...actions, ...history.months.toReversed().map(toCommand)], text);
  const buttons = () => [...(list.current?.querySelectorAll('button') ?? [])];

  return (
    <Dialog label="Jump to" top onClose={onClose}>
      <input
        className={css.input}
        aria-label="Jump to"
        placeholder="Jump to a month, a miss or a setting"
        autoComplete="off"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') buttons()[0]?.click();
          else moveFocus(event, buttons());
        }}
      />
      <ul className={css.list} ref={list}>
        {found.map((command, index) => (
          <li key={command.name}>
            <Choice
              first={index === 0}
              command={command}
              onMove={(event) => moveFocus(event, buttons())}
            />
          </li>
        ))}
        {found.length === 0 && <li className={css.none}>Nothing matches.</li>}
      </ul>
    </Dialog>
  );
}

function search(commands: Command[], text: string) {
  const words = text.toLowerCase().split(/\s+/);
  return commands.filter(({ name, note = '' }) =>
    words.every((word) => `${name} ${note}`.toLowerCase().includes(word)),
  );
}

function moveFocus(event: KeyboardEvent, buttons: HTMLButtonElement[]) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  event.preventDefault();
  const at = buttons.findIndex((button) => button === document.activeElement);
  buttons[Math.max(0, at + (event.key === 'ArrowDown' ? 1 : -1))]?.focus();
}

type ChoiceProps = { first: boolean; command: Command; onMove: (event: KeyboardEvent) => void };

function Choice({ command: { name, note, outcome, key, run }, first, onMove }: ChoiceProps) {
  return (
    <button
      type="button"
      className={first ? `${css.option} ${css.first}` : css.option}
      onKeyDown={onMove}
      onClick={(event) => {
        event.currentTarget.closest('dialog')?.close();
        run();
      }}
    >
      {name}
      <span className={css.note}>
        {note}
        {outcome && <OutcomeMark outcome={outcome} />}
      </span>
      {key && <Keycap>{key}</Keycap>}
    </button>
  );
}
