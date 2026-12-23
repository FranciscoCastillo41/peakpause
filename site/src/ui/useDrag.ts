import { useRef, type MouseEvent, type PointerEvent } from 'react';

type Surface = HTMLDivElement;
const slack = 5;

function partOf({ clientX, currentTarget }: PointerEvent<Surface>) {
  const { left, width } = currentTarget.getBoundingClientRect();
  return Math.min(1, Math.max(0, (clientX - left) / width));
}

// iPhones only move a native slider by its thumb. Here any point works, and a finger that
// scrolls the page past the slider leaves it alone.
export function useDrag(onDrag: (part: number) => void, onHover?: (part: number | null) => void) {
  const pressedAt = useRef<number | null>(null);
  const dragging = useRef(false);
  return {
    onMouseDown: (event: MouseEvent<Surface>) => {
      event.preventDefault();
      event.currentTarget.querySelector('input')?.focus({ preventScroll: true });
    },
    onPointerDown: (event: PointerEvent<Surface>) => {
      if (event.button) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      pressedAt.current = event.clientX;
      dragging.current = event.pointerType === 'mouse';
      if (dragging.current) onDrag(partOf(event));
    },
    onPointerMove: (event: PointerEvent<Surface>) => {
      if (pressedAt.current === null) {
        if (event.pointerType === 'mouse') onHover?.(partOf(event));
        return;
      }
      dragging.current ||= Math.abs(event.clientX - pressedAt.current) > slack;
      if (dragging.current) onDrag(partOf(event));
    },
    onPointerUp: (event: PointerEvent<Surface>) => {
      if (pressedAt.current !== null) onDrag(partOf(event));
      pressedAt.current = null;
    },
    onPointerCancel: () => {
      pressedAt.current = null;
    },
    onPointerLeave: () => onHover?.(null),
  };
}
