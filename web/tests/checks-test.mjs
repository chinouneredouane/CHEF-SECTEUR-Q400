import fs from 'fs';
import { FTL } from '../src/lib/rules.js';
import { checkRoster } from '../src/lib/checks.js';
const L = f => JSON.parse(fs.readFileSync(f));
const S = FTL.DEFAULTS, dec = L('/home/claude/tooling/dec27.json'), jan = L('/home/claude/tooling/jan3.json');
for (const [n, a, b] of [['dec alone', dec, null], ['dec over jan', dec, jan], ['dec over same', dec, dec], ['older over newer', { ...dec, issuedAt: '2026-12-20T10:00', issued: '20 déc 2026 10:00' }, dec]]) {
  console.log('--', n); for (const c of checkRoster(a, b, S)) console.log(' ', c.level.padEnd(5), c.text.slice(0, 160));
}
