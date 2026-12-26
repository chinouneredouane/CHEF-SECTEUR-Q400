/* Change report between two versions of a month roster: duties added / removed / modified,
   pilots affected, block hours (pilot and sector) and alerts created / cleared. */
import FTL from './rules';
import computeHours from './hours';

const sig = (c, d) => {
  if (!c) return { txt: '—', flt: [] };
  const acts = c.acts.filter(a => a.day === d);
  const flt = acts.filter(a => a.kind === 'FLT').map(a => a.flt + '@' + a.start);
  return { txt: FTL.daySig(c, d), flt };
};
const blk = c => (c ? c.acts.reduce((s, a) => s + (a.dh ? 0 : a.block || 0), 0) : 0);

export function changeReport(before, after, prevBefore, prevAfter, S, range) {
  const days = after.period.days;
  const [lo, hi] = range || [0, days - 1];
  const ids = [...new Set([...(before ? before.crews.map(c => c.id) : []), ...after.crews.map(c => c.id)])];
  const items = [], perPilot = [];
  let added = 0, removed = 0, modified = 0, other = 0;
  for (const id of ids) {
    const b = before && before.crews.find(c => c.id === id), a = after.crews.find(c => c.id === id);
    const name = (a || b).name, rank = (a || b).rank;
    let n = 0;
    for (let d = lo; d <= hi; d++) {
      const x = sig(b, d), y = sig(a, d);
      if (x.txt === y.txt) continue;
      n++;
      let kind;
      if (x.flt.length && !y.flt.length) { kind = 'Flight removed'; removed++; }
      else if (!x.flt.length && y.flt.length) { kind = 'Flight added'; added++; }
      else if (x.flt.length && y.flt.length) { kind = 'Flight changed'; modified++; }
      else { kind = 'Activity changed'; other++; }
      items.push({ id, name, rank, day: d, kind, before: x.txt, after: y.txt });
    }
    const db = blk(a) - blk(b);
    if (n || db) perPilot.push({ id, name, rank, changes: n, blockBefore: blk(b), blockAfter: blk(a), delta: db, isNew: !b && !!a });
  }
  const evB = before ? FTL.evaluateWithHistory(before, prevBefore, S) : { alerts: [] };
  const evA = FTL.evaluateWithHistory(after, prevAfter, S);
  const key = x => `${x.crewId}|${x.rule}|${x.day}|${x.msg}`;
  const kb = new Set(evB.alerts.map(key)), ka = new Set(evA.alerts.map(key));
  const newAlerts = evA.alerts.filter(x => !kb.has(key(x))), cleared = evB.alerts.filter(x => !ka.has(key(x)));
  const hb = before ? computeHours(before) : { sectorMin: 0, pilotMin: 0 }, ha = computeHours(after);
  return {
    month: after.period.from.slice(0, 7), newMonth: !before, range: [lo, hi],
    total: items.length, added, removed, modified, other,
    pilots: perPilot.filter(p => p.changes || p.delta).length, perPilot: perPilot.sort((x, y) => y.changes - x.changes || Math.abs(y.delta) - Math.abs(x.delta)),
    items,
    sectorBefore: hb.sectorMin, sectorAfter: ha.sectorMin, pilotHoursBefore: hb.pilotMin, pilotHoursAfter: ha.pilotMin,
    alertsBefore: evB.alerts.filter(x => x.sev === 'VIOLATION').length, alertsAfter: evA.alerts.filter(x => x.sev === 'VIOLATION').length,
    newAlerts: newAlerts.map(({ crewId, name, rank, rule, sev, day, msg }) => ({ crewId, name, rank, rule, sev, day, msg })),
    cleared: cleared.map(({ crewId, name, rank, rule, sev, day, msg }) => ({ crewId, name, rank, rule, sev, day, msg })),
    history: evA.history
  };
}
export default changeReport;
