import { useEffect, useRef, type ReactNode } from 'react';
import css from './Dialog.module.css';

type Props = { label: string; top?: boolean; onClose: () => void; children: ReactNode };

export function Dialog({ label, top = false, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog
      ref={dialog}
      className={top ? `${css.dialog} ${css.top}` : css.dialog}
      aria-label={label}
      closedby="any"
      onClose={onClose}
    >
      {children}
    </dialog>
  );
}
