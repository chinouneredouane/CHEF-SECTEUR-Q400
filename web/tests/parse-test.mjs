// node tests/parse-test.mjs path/to/roster.pdf [out.json] — block totals must match AIMS for every pilot
import fs from 'fs';
import path from 'path';
import pdfjsPkg from 'pdfjs-dist/legacy/build/pdf.js';
const pdfjs = pdfjsPkg.default || pdfjsPkg;
import P from '../src/lib/parser.js';
const r = await P.parseBuffer(fs.readFileSync(process.argv[2]), pdfjs, path.basename(process.argv[2]));
let bad = 0;
if (r.blockMissing) console.log('Daily-update layout: no flight hours in this PDF, block check skipped');
for (const c of r.crews) {
  const b = c.acts.reduce((s, a) => s + a.block, 0), [h, m] = c.aimsBlock.split(':').map(Number);
  const ok = r.blockMissing || b === h * 60 + m; if (!ok) bad++;
  console.log((ok ? 'OK ' : 'XX ') + c.name.padEnd(26), c.rank, c.id, 'block', `${Math.floor(b / 60)}:${String(b % 60).padStart(2, '0')}`, 'aims', c.aimsBlock);
}
console.log(r.period, 'crews', r.crews.length, 'mismatch', bad);
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(r));
process.exit(bad ? 1 : 0);
