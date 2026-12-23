import { useEffect } from 'react';

export function useKeys(keys: { [key: string]: () => void }) {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (movesItself(event.target) || document.querySelector('dialog[open]')) return;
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

// The day picker on the race has no steps of its own, so its arrows go through the page.
const movesItself = (target: EventTarget | null) =>
  target instanceof HTMLInputElement && target.step !== 'any';
