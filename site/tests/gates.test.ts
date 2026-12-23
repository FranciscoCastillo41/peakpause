import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import stylelint from 'stylelint';
import { expect, test } from 'vitest';

const styles: [string, string][] = [
  ['color: #333', 'color-no-hex'],
  ['color: tomato', 'color-named'],
  ['color: oklch(50% 0.1 27deg)', 'function-disallowed-list'],
  ['background: linear-gradient(var(--ink), var(--canvas))', 'function-disallowed-list'],
  ['padding: 13px', 'unit-disallowed-list'],
  ['transition: opacity 300ms', 'unit-disallowed-list'],
  ['font-size: large', 'declaration-property-value-allowed-list'],
  ['font-weight: 700', 'declaration-property-value-allowed-list'],
  ['line-height: 1.3', 'declaration-property-value-allowed-list'],
  ['color: var(--ink) !important', 'declaration-no-important'],
  ['z-index: 9', 'property-disallowed-list'],
  ['box-shadow: none', 'property-disallowed-list'],
];

test.each(styles)('styles reject "%s"', async (declaration, rule) => {
  const { results } = await stylelint.lint({
    code: `.part {\n  ${declaration};\n}\n`,
    codeFilename: 'src/ui/Example.module.css',
  });
  expect(results[0]?.warnings.map((warning) => warning.rule)).toContain(rule);
});

const code: [string, string][] = [
  ['export const load = () => fetch("/calls.json");', 'no-restricted-globals'],
  ['export const load = () => new WebSocket("wss://x");', 'no-restricted-globals'],
  ['export const keep = () => localStorage.length;', 'no-restricted-globals'],
  ['export const read = (value: any) => String(value);', 'no-explicit-any'],
  ['export const first = (list: string[]) => list[0]!;', 'no-non-null-assertion'],
  ['export const Box = () => <div style={{ top: 1 }} />;', 'forbid-dom-props'],
  ['export const Raw = () => <div dangerouslySetInnerHTML={{ __html: "" }} />;', 'no-danger'],
  ['export const Picture = () => <img src="/a.png" />;', 'alt-text'],
  ['export const Tap = () => <div onClick={() => {}} />;', 'click-events-have-key-events'],
  ['export async function save() {}\nexport function go() { save(); }', 'no-floating-promises'],
  [
    'import { useEffect, useState } from "react";\nexport function Sum({ a }: { a: number }) {\n  const [b, setB] = useState(0);\n  useEffect(() => { setB(a + 1); }, [a]);\n  return <p>{b}</p>;\n}',
    'set-state-in-effect',
  ],
];

test.each(code)('code rejects %s', (source, rule) => {
  const folder = mkdtempSync(join('src', 'gate-'));
  try {
    writeFileSync(join(folder, 'Example.tsx'), source);
    expect(lint(folder)).toContain(`(${rule})`);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

function lint(folder: string): string {
  try {
    return execFileSync('node_modules/.bin/oxlint', ['--type-aware', folder], { encoding: 'utf8' });
  } catch (error) {
    return (error as { stdout: string }).stdout;
  }
}
