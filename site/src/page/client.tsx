import { createRoot, hydrateRoot } from 'react-dom/client';
import '@fontsource-variable/inter/wght.css';
import '../tokens.css';
import '../base.css';
import { loadMonth, loadRecord } from '../data/load.ts';
import { monthKey, readRecord } from '../data/record.ts';
import { Page } from './Page.tsx';
import { fromQuery } from './link.ts';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root');
const { search } = window.location;
// The built page shows the first evening. A link to another one must not flash it.
root.hidden = search !== '';

async function load() {
  const history = readRecord(await loadRecord());
  const start = fromQuery(
    search,
    history.days.map(({ date }) => date),
  );
  return { history, start, startHours: await loadMonth(monthKey(start.date)) };
}

const props = await load().finally(() => {
  root.hidden = false;
});
if (search) {
  root.replaceChildren();
  createRoot(root).render(<Page {...props} />);
} else {
  hydrateRoot(root, <Page {...props} />);
}
