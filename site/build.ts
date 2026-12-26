import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { pricesUrl } from './src/now/pricesUrl.ts';

const logFile = process.argv[2] ?? '../ledger/calls.jsonl';
const page = 'dist/index.html';
const policy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self'",
  `connect-src 'self' ${new URL(pricesUrl).origin}`,
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

await build();
await build({
  build: {
    ssr: true,
    outDir: 'dist/server',
    rolldownOptions: { input: 'src/page/server.tsx' },
  },
});

const { readLog, render } = await import(pathToFileURL(resolve('dist/server/server.js')).href);
const rendered = await render();
const log = existsSync(logFile) ? await readFile(logFile, 'utf8') : '';
await writeFile('dist/data/live.json', JSON.stringify(readLog(log)));
// The replayed evening is then only for visitors without JavaScript, so it can't show before the live call.
const live = `<div id="root" data-live><noscript>${rendered}</noscript>`;
const template = await readFile(page, 'utf8');
await writeFile(
  page,
  template
    .replace('<div id="root"><!--html-->', () => (log ? live : `<div id="root">${rendered}`))
    .replace(
      '<head>',
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
    ),
);
await rm('dist/server', { recursive: true });
