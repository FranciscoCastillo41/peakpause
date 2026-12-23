import css from './OutcomeMark.module.css';
import type { Outcome } from './policy.ts';

export function OutcomeShape({ outcome }: { outcome: Outcome }) {
  if (outcome === 'caught') return <circle className={css.caught} r="3" />;
  if (outcome === 'ran') return <path className={css.ran} d="M-3-3l6 6M3-3l-6 6" />;
  return <path className={css.wrong} d="M0-4.5L4.7 3.6H-4.7z" />;
}

export function OutcomeMark({ outcome }: { outcome: Outcome }) {
  return (
    <svg className={css.mark} viewBox="-6 -6 12 12" aria-hidden="true">
      <OutcomeShape outcome={outcome} />
    </svg>
  );
}
