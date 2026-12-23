import css from './Key.module.css';

const marks = {
  day: <path d="M1.5 6h9" />,
  range: <rect x="3" width="6" height="12" rx="2" />,
  above: <rect x="3" width="6" height="12" rx="2" />,
  line: <path d="M0 6h12" />,
  actual: <path d="M0 6h12" />,
  off: <path d="M0 6h4M7 6h5" />,
};

type Entry = readonly [mark: keyof typeof marks, words: string];

export function Key({ entries }: { entries: readonly Entry[] }) {
  return (
    <ul className={css.key}>
      {entries.map(([mark, words]) => (
        <li key={mark}>
          <svg viewBox="0 0 12 12" className={css[mark]} aria-hidden="true">
            {marks[mark]}
          </svg>
          {words}
        </li>
      ))}
    </ul>
  );
}
