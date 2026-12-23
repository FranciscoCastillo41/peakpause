import css from './Verdict.module.css';

const looks = {
  pause: { word: 'Pause', path: 'M4 3h3v10H4zM9 3h3v10H9z' },
  run: { word: 'Run', path: 'M4 3l9 5-9 5z' },
  missing: { word: 'No call', path: 'M3 8h10' },
  expired: { word: 'Out of date', path: 'M8 3v6M8 12v1' },
};

type Props = { state: keyof typeof looks };

export function Verdict({ state }: Props) {
  const { word, path } = looks[state];
  const known = state === 'pause' || state === 'run';
  return (
    <span className={known ? css.verdict : `${css.verdict} ${css.unknown}`}>
      <svg className={css.mark} viewBox="0 0 16 16" aria-hidden="true">
        <path d={path} />
      </svg>
      {word}
    </span>
  );
}
