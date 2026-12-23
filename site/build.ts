import { readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const page = 'dist/index.html';
const policy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self'",
  "connect-src 'self'",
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

const { render } = await import(pathToFileURL(resolve('dist/server/server.js')).href);
const rendered = await render();
const template = await readFile(page, 'utf8');
await writeFile(
  page,
  template
    .replace('<!--html-->', () => rendered)
    .replace(
      '<head>',
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
    ),
);
await rm('dist/server', { recursive: true });
