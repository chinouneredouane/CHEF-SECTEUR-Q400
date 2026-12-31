import fs from 'fs';
import { FTL } from '../src/lib/rules.js';
import { toFlightTimes } from '../src/lib/parser.js';
import { lineTraining, msgTrainee, msgInstructor, msgConfirm } from '../src/lib/linetraining.js';
const S = { ...FTL.DEFAULTS };
const R = toFlightTimes(JSON.parse(fs.readFileSync(process.argv[2])), S);
const L = lineTraining(R, S);
for (const t of L.trainees) {
  console.log(`\nTRAINEE ${t.trainee.rank} ${t.trainee.name} — ${t.sectors} sectors (with safety pilot ${t.withSafety}) — start ${t.start.start.slice(0,10)} — 8 reached: ${t.reached ? t.reached.start.slice(0,10) + ' ' + t.reached.flt : 'no'}`);
  for (const s of t.sessions) console.log(`   ${String(s.day + 1).padStart(2)} ${s.flt} ${s.route.join('-').padEnd(26)} ${s.sectors} sect · total ${String(s.total).padStart(2)} · instr ${s.instructor ? s.instructor.name.split(',')[0] : '—'}${s.safety.length ? ' · safety ' + s.safety[0].name.split(',')[0] : ''}`);
}
console.log('\nISSUES:'); L.issues.forEach(i => console.log(' ', i.lvl, 'day', i.day + 1, i.t));
if (process.argv[3]) { const t = L.trainees[+process.argv[3]]; console.log('\n' + msgTrainee(t) + '\n\n-----\n' + msgInstructor(t, t.instructors[0]) + (t.reached ? '\n\n-----\n' + msgConfirm(t) : '')); }
