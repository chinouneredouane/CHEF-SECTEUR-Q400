import fs from 'fs';
import { FTL } from '../src/lib/rules.js';
import { toFlightTimes } from '../src/lib/parser.js';
import { parseMessage, rotations, candidates, changeBrief } from '../src/lib/planning.js';
const S = { ...FTL.DEFAULTS };
const R = toFlightTimes(JSON.parse(fs.readFileSync('/home/claude/tooling/dec27.json')), S);
const msg = `MARDI 29 DECEMBRE 2026 (HL)
SF2500 ALG0600 0730TMR
SF2501 TMR0745 0915ALG
SF2502 ALG1000 1130INZ
SF2503 INZ1200 1400ALG
SF2504 ALG1430 1600TMR
SF2505 TMR1630 1800ALG
SF9999 ALG 18H00 ORN`;
const P = parseMessage(msg, S), rots = rotations(P.legs, S), picks = {};
for (const r of rots) { const cp = candidates(R, S, r, 'CP'), fo = candidates(R, S, r, 'FO'); picks[r.key] = { cp: cp.list.find(x => x.legal), fo: fo.list.find(x => x.legal), cpList: cp.list, foList: fo.list }; }
console.log(changeBrief({ rots, picks, unread: P.unread, basis: P.basis }));
