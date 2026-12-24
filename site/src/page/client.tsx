import { createRoot, hydrateRoot } from 'react-dom/client';
import '@fontsource-variable/inter/wght.css';
import '../fallback.css';
import '../tokens.css';
import '../base.css';
import { loadCalls, loadRecord } from '../data/load.ts';
import { readRecord } from '../data/record.ts';
import { Page } from './Page.tsx';
import { listEvenings, openEvening } from './evenings.ts';
import { fromQuery } from './link.ts';
import { homeOf, noCalls } from './start.ts';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root');
const { search } = window.location;
const hasCalls = root.dataset.live !== undefined;
// The built page shows a replayed evening. A live call or a link to another one must not flash it.
const isBuilt = search === '' && !hasCalls;
root.hidden = !isBuilt;

async function load() {
  const [record, live] = await Promise.all([
    loadRecord(),
    hasCalls ? loadCalls().catch(() => null) : noCalls,
  ]);
  const history = readRecord(record);
  const { calls } = live ?? noCalls;
  const place = fromQuery(search, listEvenings(history, calls), homeOf(live ?? noCalls));
  return { history, live, place, opened: await openEvening(history, calls, place.date) };
}

const props = await load().finally(() => {
  root.hidden = false;
});
if (isBuilt) {
  hydrateRoot(root, <Page {...props} />);
} else {
  root.replaceChildren();
  createRoot(root).render(<Page {...props} />);
}
