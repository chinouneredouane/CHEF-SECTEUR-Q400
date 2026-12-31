import { q400Only } from './transit.js';
/* Sector block hours — every flown leg counted once, cross-checked Captain vs First Officer.
   AIMS (narrow format) prints only the first flight number of a duty, so Captain and F/O duties
   are linked by day, overlapping time and route (one route contained in the other).
   Pilot hours = sum of every operating pilot's block (positioning excluded). */
const contains = (big, small) => {
  if (small.length < 2 || small.length > big.length) return false;
  for (let i = 0; i + small.length <= big.length; i++) if (small.every((x, j) => big[i + j] === x)) return true;
  return false;
};

export function computeHours(R0) {
  const R = q400Only(R0);   // flights printed on another fleet's line (crew in transit) are not Q400 sector hours
  // daily-update PDFs give only each pilot's monthly total: per-duty block is an estimate, so allow a margin
  const est = false;
  const same = (a, b) => est ? Math.abs(a - b) <= Math.max(20, 0.15 * Math.max(a, b)) : a === b;
  const duties = [];
  for (const c of R.crews) for (const a of c.acts) {
    if (a.kind !== 'FLT' || a.dh) continue;
    const s0 = Date.parse(a.start), e0 = a.end ? Date.parse(a.end) : s0 + ((a.block || 0) + 60) * 6e4;   // duty ending in next month's roster
    duties.push({ id: c.id, name: c.name, rank: c.rank, flt: a.flt, start: a.start, end: a.end, s: s0, e: e0, open: !a.end, day: a.day, route: a.route, block: a.block || 0, mark: a.mark || null });
  }
  // same flight number + STD with two pilots of the same rank: the second one is supervision / check (not an extra aircraft hour)
  const seen = new Map(), extra = [];
  const primary = { CP: [], FO: [] };
  for (const d of duties.sort((x, y) => x.s - y.s || (x.mark === x.mark?.toUpperCase() ? 1 : -1))) {
    const k = d.rank + '|' + d.flt + '|' + d.start;
    if (seen.has(k)) { extra.push({ ...d, with: seen.get(k) }); continue; }
    seen.set(k, d); (primary[d.rank] || (primary[d.rank] = [])).push(d);
  }
  const link = (a, b) => a.day === b.day && Math.min(a.e, b.e) > Math.max(a.s, b.s) && (contains(a.route, b.route) || contains(b.route, a.route));
  const CP = primary.CP, FO = primary.FO;

  // rotation check, Captain side
  const rows = [];
  const foUsed = new Set();
  for (const cp of CP) {
    const fos = FO.filter(f => link(cp, f));
    fos.forEach(f => foUsed.add(f));
    const inside = fos.filter(f => contains(cp.route, f.route)), outside = fos.filter(f => !contains(cp.route, f.route));
    const sum = inside.reduce((s, f) => s + f.block, 0);
    let status, ok = true;
    if (!fos.length) { status = 'No First Officer in this roster'; ok = false; }
    else if (outside.length) { status = 'Captain change en route (F/O duty is longer)'; }
    else if (inside.length === 1 && same(sum, cp.block)) status = 'Matched';
    else if (same(sum, cp.block)) status = `First Officer change en route (${inside.length} F/O)`;
    else { status = `Block differs: CPT ${cp.block} min / F/O ${sum} min`; ok = false; }
    rows.push({ cp, fos, status, ok, foMin: fos.reduce((s, f) => s + f.block, 0) });
  }
  // First Officer duties with no Captain
  for (const f of FO) if (!foUsed.has(f)) rows.push({ cp: null, fos: [f], status: 'No Captain in this roster', ok: false, foMin: f.block });
  rows.sort((a, b) => (a.cp || a.fos[0]).s - (b.cp || b.fos[0]).s);

  // aircraft (sector) hours: every Captain duty once + the part of F/O duties not flown with a Captain of this roster
  let foOnly = 0;
  for (const f of FO) {
    const cps = CP.filter(cp => link(cp, f));
    if (!cps.length) { foOnly += f.block; continue; }
    if (cps.some(cp => contains(cp.route, f.route))) continue;
    foOnly += Math.max(0, f.block - cps.reduce((s, cp) => s + cp.block, 0));
  }
  const sum = (arr) => arr.reduce((s, x) => s + x.block, 0);
  const cpPrimaryMin = sum(CP), foPrimaryMin = sum(FO);
  const extraCP = extra.filter(x => x.rank === 'CP'), extraFO = extra.filter(x => x.rank === 'FO');
  const cpMin = cpPrimaryMin + sum(extraCP), foMin = foPrimaryMin + sum(extraFO);
  const sectorMin = cpPrimaryMin + foOnly;

  const perDay = Array.from({ length: R.period.days }, () => 0);
  CP.forEach(d => { perDay[d.day] += d.block; });
  FO.forEach(f => { const cps = CP.filter(cp => link(cp, f)); if (!cps.length) perDay[f.day] += f.block; });

  const pilots = R.crews.map(c => ({ c, blockMin: c.acts.reduce((s, a) => s + (a.dh ? 0 : a.block || 0), 0), duties: duties.filter(d => d.id === c.id).length }));
  return {
    sectorMin, cpMin, foMin, pilotMin: cpMin + foMin, cpPrimaryMin, foOnlyMin: foOnly,
    supervisionMin: sum(extraCP) + sum(extraFO), extra, rows, anomalies: rows.filter(r => !r.ok),
    captainDuties: CP.length, foDuties: FO.length, perDay, pilots, estimated: est
  };
}
export default computeHours;
