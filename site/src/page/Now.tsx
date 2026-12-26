import { lazy, Suspense } from 'react';
import type { LiveCall } from '../data/calls.ts';

const failed = { default: () => <p>This screen didn&rsquo;t load. Reload to try again.</p> };
// Loaded when it is opened, so it doesn't slow down the call.
const Screen = lazy(() =>
  import('../now/Screen.tsx').then((module) => ({ default: module.Screen })).catch(() => failed),
);

export function Now({ calls }: { calls: LiveCall[] }) {
  return (
    <Suspense>
      <Screen calls={calls} />
    </Suspense>
  );
}
