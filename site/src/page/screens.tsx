import { lazy } from 'react';

const failed = { default: () => <p>This screen didn&rsquo;t load. Reload to try again.</p> };

// Each loads when it is opened, so none of them slows down the call.
export const Now = lazy(() =>
  import('../now/Screen.tsx').then((module) => ({ default: module.Screen })).catch(() => failed),
);
export const Bill = lazy(() =>
  import('../bill/Bill.tsx').then((module) => ({ default: module.Bill })).catch(() => failed),
);
export const Rates = lazy(() =>
  import('../rates/Rates.tsx').then((module) => ({ default: module.Rates })).catch(() => failed),
);
