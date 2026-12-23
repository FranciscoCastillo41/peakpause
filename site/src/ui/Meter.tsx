import css from './Meter.module.css';
import { useGlide } from './useGlide.ts';

export function Meter({ part, strong }: { part: number; strong: boolean }) {
  const [drawn = 0] = useGlide([part]);
  return (
    <svg className={strong ? `${css.meter} ${css.strong}` : css.meter} aria-hidden="true">
      <line x1="0" x2="100%" y1="50%" y2="50%" />
      <line className={css.filled} x1="0" x2={`${drawn * 100}%`} y1="50%" y2="50%" />
    </svg>
  );
}
