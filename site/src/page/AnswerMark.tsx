import type { Outcome } from '../data/reader.ts';
import css from './AnswerMark.module.css';

export function AnswerShape({ outcome }: { outcome: Outcome }) {
  if (outcome === 'right') return <circle className={css.right} r="3" />;
  if (outcome === 'missed') return <circle className={css.missed} r="3" />;
  return <path className={css.wrong} d="M-3.5-3.5l7 7M3.5-3.5l-7 7" />;
}

export function AnswerMark({ outcome }: { outcome: Outcome }) {
  return (
    <svg className={css.mark} viewBox="-6 -6 12 12" aria-hidden="true">
      <AnswerShape outcome={outcome} />
    </svg>
  );
}
