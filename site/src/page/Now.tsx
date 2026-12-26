import { lazy, Suspense } from 'react';

const failed = { default: () => <p>This screen didn&rsquo;t load. Reload to try again.</p> };
// Loaded when it is opened, so it doesn't slow down the call.
const Replay = lazy(() =>
  import('../now/Replay.tsx').then((module) => ({ default: module.Replay })).catch(() => failed),
);

export function Now() {
  return (
    <Suspense>
      <Replay />
    </Suspense>
  );
}
