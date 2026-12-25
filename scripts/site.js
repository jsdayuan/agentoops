import { mkdir, writeFile } from 'node:fs/promises';
import { demo } from '../src/demo.js';
import { render } from '../src/render.js';
await mkdir('out', { recursive: true });
await writeFile('out/index.html', render(demo));
