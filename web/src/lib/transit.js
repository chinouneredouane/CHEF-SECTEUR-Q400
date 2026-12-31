/* Crew in transit (sector change): a pilot whose AIMS header shows another fleet than the Q400 (DH8D),
   or who appears under two fleets, is being moved between sectors.
   Into the Q400 (from Q100/Q200/Q300): DT400. Out of the Q400 to the B737-800: DT738 (DT + type number). */
export const SECTOR_TYPE = 'DH8D';
const FLEET = { DH8A: 'Q100', DH8B: 'Q200', DH8C: 'Q300', DH8D: 'Q400', B736: 'B737-600', B737: 'B737-700', B738: 'B737-800', B739: 'B737-900', AT72: 'ATR72', AT75: 'ATR72', A332: 'A330', A333: 'A330' };
export const fleetName = t => FLEET[t] || t;
const code = t => `DT${t === SECTOR_TYPE ? '400' : (t.match(/\d{2,3}$/) || [t])[0].slice(-3)}`;

export function transitFor(type, otherTypes = []) {
  const all = [type, ...otherTypes].filter(Boolean);
  if (all.every(t => t === SECTOR_TYPE)) return null;
  const others = all.filter(t => t !== SECTOR_TYPE);
  const t = others[0];
  // an older Dash 8 coming into the Q400, or a Q400 pilot leaving for another fleet
  if (/^DH8[ABC]$/.test(t)) return { from: fleetName(t), to: 'Q400', code: 'DT400', type: t };
  return { from: 'Q400', to: fleetName(t), code: code(t), type: t };
}

/* annotate the crews of a roster read from the PDF (and merge a pilot listed twice under two fleets) */
export function annotateTransit(crews) {
  const byId = new Map();
  for (const c of crews) { c.acts.forEach(a => { a.fleet = c.type; }); if (!byId.has(c.id)) byId.set(c.id, []); byId.get(c.id).push(c); }
  const out = [];
  for (const L of byId.values()) {
    const main = L.find(c => c.type === SECTOR_TYPE) || L[0];
    const tr = transitFor(main.type, L.filter(c => c !== main).map(c => c.type));
    if (L.length > 1) {   // same pilot under two fleets: one line, activities of both
      main.acts = L.flatMap(c => c.acts).sort((a, b) => Date.parse(a.start || 0) - Date.parse(b.start || 0));
      main.codes = main.codes.map((k, i) => k || (L.find(c => c.codes[i]) || {}).codes?.[i] || '');
    }
    if (tr) main.transit = tr; else delete main.transit;
    out.push(main);
  }
  return out;
}

export const inTransit = c => !!(c && c.transit);

/* the roster restricted to Q400 flying: flights printed on another fleet's line are left out
   (used for sector hours, rotations and Today's flights; the FTL rules still see everything) */
export function q400Only(R) {
  return { ...R, crews: R.crews.map(c => c.acts.some(a => a.kind === 'FLT' && (a.fleet || c.type) !== SECTOR_TYPE) ? { ...c, acts: c.acts.filter(a => a.kind !== 'FLT' || (a.fleet || c.type) === SECTOR_TYPE) } : c) };
}
