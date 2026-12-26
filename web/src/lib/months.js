/* Month store helpers: a roster is kept per calendar month ("YYYY-MM").
   A new PDF may cover a whole month, part of a month or two months, and may list
   all pilots or only some: only the days and pilots it contains are replaced. */
const DAY = 864e5;
export const monthKey = iso => iso.slice(0, 7);
const t = s => Date.parse(s);
const ymd = ms => new Date(ms).toISOString().slice(0, 10);
const daysIn = key => { const [y, m] = key.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthLabel = key => { const [y, m] = key.split('-').map(Number); return `${MONTHS_EN[m - 1]} ${y}`; };

function emptyMonth(key, src) {
  const n = daysIn(key);
  return { source: src.source, importedAt: src.importedAt, timesUTC: src.timesUTC, period: { from: `${key}-01`, to: `${key}-${String(n).padStart(2, '0')}`, days: n }, crews: [] };
}
const shiftAct = (a, delta) => ({ ...a, day: a.day + delta, spanDays: (a.spanDays || [a.day]).map(x => x + delta) });

/* Split an imported roster into calendar-month parts (day ranges inside each month) */
export function splitByMonth(r) {
  const t0 = t(r.period.from + 'T00:00:00Z'), parts = [];
  for (let d = 0; d < r.period.days; d++) {
    const key = monthKey(ymd(t0 + d * DAY));
    let p = parts.find(x => x.key === key);
    if (!p) { p = { key, srcFrom: d, srcTo: d, monthFrom: new Date(t0 + d * DAY).getUTCDate() - 1 }; parts.push(p); }
    p.srcTo = d;
  }
  return parts.map(p => ({ ...p, monthTo: p.monthFrom + (p.srcTo - p.srcFrom) }));
}

/* Merge one month part of an imported roster into the stored month roster */
export function mergeMonth(existing, incoming, part) {
  const base = existing ? JSON.parse(JSON.stringify(existing)) : emptyMonth(part.key, incoming);
  const delta = part.monthFrom - part.srcFrom;           // incoming day -> month day
  const n = base.period.days;
  const inRange = d => d >= part.monthFrom && d <= part.monthTo;
  const updated = [], added = [];
  for (const ic of incoming.crews) {
    let c = base.crews.find(x => x.id === ic.id);
    if (!c) { c = { ...ic, codes: Array(n).fill(''), acts: [] }; delete c.carryIn; base.crews.push(c); added.push(ic.id); } else updated.push(ic.id);
    c.name = ic.name; c.rank = ic.rank; c.type = ic.type;
    if (part.monthFrom === 0 && part.monthTo === n - 1) c.aimsBlock = ic.aimsBlock;   // AIMS total valid only for a full month
    c.acts = c.acts.filter(a => !inRange(a.day)).concat(ic.acts.filter(a => a.day >= part.srcFrom && a.day <= part.srcTo).map(a => shiftAct(a, delta)));
    c.acts.sort((x, y) => t(x.start) - t(y.start));
    for (let d = part.srcFrom; d <= part.srcTo; d++) c.codes[d + delta] = ic.codes[d] || '';
    if (ic.carryIn && part.srcFrom === 0 && part.monthFrom === 0) c.carryIn = ic.carryIn;
  }
  base.source = incoming.source; base.importedAt = incoming.importedAt;
  const kept = base.crews.filter(c => !updated.includes(c.id) && !added.includes(c.id)).map(c => c.id);
  base.crews.sort((a, b) => (a.rank === b.rank ? 0 : a.rank === 'CP' ? -1 : 1));
  return { roster: base, updated, added, kept, range: [part.monthFrom, part.monthTo], full: part.monthFrom === 0 && part.monthTo === n - 1 };
}

/* Previous calendar month key */
export const prevKey = key => { const [y, m] = key.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
