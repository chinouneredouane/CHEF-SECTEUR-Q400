import fs from 'fs';
import { FTL } from '../src/lib/rules.js';
import { toFlightTimes } from '../src/lib/parser.js';
import { parseMessage, rotations, candidates, catLabel, changeBrief, withDuty } from '../src/lib/planning.js';
const S = { ...FTL.DEFAULTS };
const R = toFlightTimes(JSON.parse(fs.readFileSync('/home/claude/tooling/dec27.json')), S);
const msg = fs.readFileSync(new URL('./planning-sample.txt', import.meta.url), 'utf8');
const P = parseMessage(msg, S);
console.log('basis', P.basis, 'legs', P.legs.map(l => `${l.date} ${l.airline}${l.flt} ${l.dep}-${l.arr} ${new Date(l.std).toISOString().slice(11,16)}-${new Date(l.sta).toISOString().slice(11,16)}`), 'unread', P.unread);
const rots = rotations(P.legs, S); const picks = {}; let RR = R;
for (const r of rots) {
  console.log('\nROT', r.key, r.route.join('-'), 'fdp', r.fdp, '/', r.fdpMax, r.issues, r.mods);
  const cp = candidates(RR, S, r, 'CP'), fo = candidates(RR, S, r, 'FO'); console.log('on leave', cp.onLeave.map(x=>x.c.name+' '+x.code), fo.onLeave.map(x=>x.c.name+' '+x.code));
  for (const [n, X] of [['CP', cp], ['FO', fo]]) { console.log(n, 'day', X.day, 'outside', X.outside, 'n', X.list.length);
    X.list.slice(0, 5).forEach(x => console.log('  ', x.legal ? 'OK ' : 'NO ', x.c.name.padEnd(22), catLabel(x, X.outside), '|', x.notes.map(n => n.lvl[0] + ':' + n.t).join(' ; '))); }
  picks[r.key] = { cp: cp.list.find(x => x.legal), fo: fo.list.find(x => x.legal), cpList: cp.list, foList: fo.list, outside: cp.outside };
  RR = withDuty(withDuty(RR, picks[r.key].cp?.c.id, r), picks[r.key].fo?.c.id, r);
}
console.log('\n' + changeBrief({ rots, picks, unread: P.unread, basis: P.basis }));
