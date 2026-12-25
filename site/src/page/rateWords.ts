import type { ReaderQuestion } from '../data/reader.ts';

export function verdict({ outcome, said, key }: ReaderQuestion) {
  if (outcome === 'missed') return `Left blank. The sheet says ${key}.`;
  if (outcome === 'wrong')
    return key === null ? 'Wrong. The sheet doesn’t say.' : `Wrong. The sheet says ${key}.`;
  return said === null ? 'Right. The sheet doesn’t say.' : 'Right, and this line proves it.';
}
