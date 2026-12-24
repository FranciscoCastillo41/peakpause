import { useEffect, useEffectEvent, useRef, useState } from 'react';

const settle = 200;
const easeOut = (part: number) => 1 - (1 - part) ** 4;

// Every mark of a chart moves on one clock. CSS can't do that: it moves boxes but not lines.
export function useGlide(target: number[], sweep?: number): number[] {
  const [drawn, setDrawn] = useState(target);
  const position = useRef(target);
  const place = (values: number[]) => {
    position.current = values;
    setDrawn(values);
  };

  const depart = useEffectEvent(() => {
    const from = position.current;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = requestAnimationFrame(function move(now, begun = now) {
      const part = still ? 1 : Math.min(1, (now - begun) / (sweep ?? settle));
      const along = sweep ? part : easeOut(part);
      // Nothing has moved in the first frame, and drawing it anyway would hold up the answer to a tap.
      if (part > 0)
        place(
          part === 1 ? target : target.map((to, at) => (from[at] ?? to) * (1 - along) + to * along),
        );
      if (part < 1) frame = requestAnimationFrame((next) => move(next, begun));
    });
    return () => cancelAnimationFrame(frame);
  });
  const destination = target.join();
  useEffect(() => (destination === position.current.join() ? undefined : depart()), [destination]);
  return drawn;
}
