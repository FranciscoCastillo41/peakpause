import { text } from 'node:stream/consumers';
import { prerenderToNodeStream } from 'react-dom/static';
import { Sample } from './Sample.tsx';

export async function render() {
  const { prelude } = await prerenderToNodeStream(<Sample />);
  return text(prelude);
}
