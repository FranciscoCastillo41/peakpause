import { useEffect } from 'react';
import { loadCalls } from '../data/load.ts';
import { Headline } from '../ui/Headline.tsx';
import { shortDay } from '../ui/words.ts';
import css from './Call.module.css';
import { missingDay, type Moment } from './standing.ts';

type Props = { lastDate: string; standing: 'over' | 'missing'; now: Moment };

const tenMinutes = 600_000;

// A page left open overnight must not say there is no call when a new one is out.
function useReloadForNewer(lastDate: string) {
  useEffect(() => {
    const look = () =>
      loadCalls()
        .then(({ calls }) => {
          if ((calls.at(-1)?.date ?? '') > lastDate) window.location.reload();
          return undefined;
        })
        .catch(() => {});
    void look();
    const timer = setInterval(look, tenMinutes);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [lastDate]);
}

export function Notice({ lastDate, standing, now }: Props) {
  useReloadForNewer(lastDate);
  return (
    <header className={css.call}>
      {standing === 'over' ? (
        <Headline then="Tomorrow’s call comes out this evening.">
          The hours of this call are over.
        </Headline>
      ) : (
        <Headline then="Something went wrong, so don’t go by the last one.">
          There is no call for {shortDay(missingDay(now))}.
        </Headline>
      )}
      <p className={css.stake}>Below is the last call, kept as it was made.</p>
    </header>
  );
}
