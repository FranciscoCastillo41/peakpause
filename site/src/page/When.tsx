import type { ReactNode } from 'react';
import { Badge } from '../ui/Badge.tsx';
import { IconButton } from '../ui/IconButton.tsx';
import css from './When.module.css';

type Props = {
  label: string;
  strong?: boolean;
  children: ReactNode;
  steps: readonly [before: string, next: string];
  isFirst: boolean;
  isLast: boolean;
  onStep: (by: 1 | -1) => void;
};

export function When({ label, strong = false, children, steps, isFirst, isLast, onStep }: Props) {
  return (
    <div className={css.when}>
      <Badge strong={strong}>{label}</Badge>
      <span className={css.day}>{children}</span>
      <span className={css.steps}>
        <IconButton label={steps[0]} disabled={isFirst} onPress={() => onStep(-1)}>
          <path d="M10 3.5L5.5 8l4.5 4.5" />
        </IconButton>
        <IconButton label={steps[1]} disabled={isLast} onPress={() => onStep(1)}>
          <path d="M6 3.5L10.5 8L6 12.5" />
        </IconButton>
      </span>
    </div>
  );
}
