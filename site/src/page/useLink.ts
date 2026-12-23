import { useEffect } from 'react';
import { toQuery, type Place } from './link.ts';

// Safari refuses more than 100 changes in 30 seconds, and dragging a slider makes that many.
const settled = 300;

export function useLink(place: Place, home: string) {
  const query = toQuery(place, home);
  useEffect(() => {
    if (window.location.search === (query && `?${query}`)) return undefined;
    const timer = setTimeout(
      () => window.history.replaceState(null, '', query ? `?${query}` : window.location.pathname),
      settled,
    );
    return () => clearTimeout(timer);
  }, [query]);
}
