// Copy the static build (out/) to the repository root, where GitHub Pages serves it
// ("Deploy from a branch: main / root"). Files from the previous build are removed first.
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
const ROOT = '..', LIST = join(ROOT, '.site-files.json');
if (existsSync(LIST)) for (const f of JSON.parse(readFileSync(LIST, 'utf8'))) rmSync(join(ROOT, f), { recursive: true, force: true });
const items = readdirSync('out');
for (const f of items) cpSync(join('out', f), join(ROOT, f), { recursive: true });
writeFileSync(LIST, JSON.stringify(items, null, 1));
console.log('Published', items.length, 'items to the repository root:', items.join(', '));
