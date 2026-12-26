import type { ReactNode } from 'react';
import { Button } from './Button.tsx';
import { Dialog } from './Dialog.tsx';
import css from './Sheet.module.css';

type Props = { title: string; onClose: () => void; children: ReactNode };

export function Sheet({ title, onClose, children }: Props) {
  return (
    <Dialog label={title} onClose={onClose}>
      <header className={css.header}>
        <h2 className={css.title}>{title}</h2>
        <form method="dialog">
          <Button look="quiet" submits>
            Close
          </Button>
        </form>
      </header>
      <div className={css.body}>{children}</div>
    </Dialog>
  );
}
