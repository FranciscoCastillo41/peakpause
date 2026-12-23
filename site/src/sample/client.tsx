import { hydrateRoot } from 'react-dom/client';
import '@fontsource-variable/inter/wght.css';
import '../tokens.css';
import '../base.css';
import { Sample } from './Sample.tsx';

const root = document.getElementById('root');
if (!root) throw new Error('sample.html has no #root');
hydrateRoot(root, <Sample />);
