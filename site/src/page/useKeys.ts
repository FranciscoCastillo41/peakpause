import { useEffect } from 'react';

export function useKeys(keys: { [key: string]: () => void }) {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (usesItself(event) || document.querySelector('dialog[open]')) return;
      const held = event.metaKey || event.ctrlKey ? 'mod+' : '';
      const run = keys[held + event.key];
      if (!run) return;
      event.preventDefault();
      run();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  });
}

// A slider needs its arrows and a button its space bar. The day picker on the race has no steps of its own, so its arrows go through the page.
const usesItself = ({ target, key }: KeyboardEvent) =>
  target instanceof HTMLInputElement
    ? target.step !== 'any' && key.startsWith('Arrow')
    : target instanceof HTMLButtonElement && key === ' ';
