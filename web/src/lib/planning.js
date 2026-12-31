/* Planning messages (telex from the Planning Department) -> flights -> rotations -> crew proposals -> Change Brief.
   Every candidate is tested by inserting the new duty in his roster and running the same FTL engine as the app,
   so the proposals follow exactly the rules in Settings (rest, FDP, 7/28 days, 6+1 / 7+2 RLH, Friday off). */
import { FTL } from './rules.js';
import { flightMin, GROUPS, byPriority, noFlight } from './priority.js';

const MONTHS = { JANVIER: 1, FEVRIER: 2, FÉVRIER: 2, MARS: 3, AVRIL: 4, MAI: 5, JUIN: 6, JUILLET: 7, AOUT: 8, AOÛT: 8, SEPTEMBRE: 9, OCTOBRE: 10, NOVEMBRE: 11, DECEMBRE: 12, DÉCEMBRE: 12,
  JANUARY: 1, FEBRUARY: 2, MARCH: 3, APRIL: 4, MAY: 5, JUNE: 6, JULY: 7, AUGUST: 8, SEPTEMBER: 9, OCTOBER: 10, NOVEMBER: 11, DECEMBER: 12,
  JAN: 1, FEB: 2, FEV: 2, MAR: 3, APR: 4, AVR: 4, JUN: 6, JUL: 7, JUI: 7, AUG: 8, AOU: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
const WDAYS = ['DIMANCHE', 'LUNDI', 'MARDI', 'MERCREDI', 'JEUDI', 'VENDREDI', 'SAMEDI'];
const WD_FR = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const MIN = 6e4, HOUR = 36e5, DAY = 864e5;
const two = n => String(n).padStart(2, '0');
const hm = ms => { const d = new Date(ms); return `${two(d.getUTCHours())}${two(d.getUTCMinutes())}`; };
const hmc = ms => { const d = new Date(ms); return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`; };
const dur = m => `${Math.floor(m / 60)}h${two(Math.round(m % 60))}`;
const MIN_TURN = 25;   // minutes on the ground between two legs

/* 1. Read the message. Accepts "JEUDI 31 DECEMBRE 2026", "31/12/2026", "31DEC26" as day headers and
      "SF2340 ALG1550 1700ELU" / "2340 ALG 1550 1700 ELU" as flight lines. HORTU/UTC = UTC, HL/HORLOC = local. */
export function parseMessage(text, { tzOffsetH = 1 } = {}) {
  const up = (text || '').toUpperCase().replace(/[«»"]/g, ' ');
  const local = /\b(HORLOC|HEURE[S]?\s+LOCALE[S]?|\bHL\b|LOCAL\s+TIME|\bLT\b)/.test(up) && !/\b(HORTU|HEURE[S]?\s+TU|\bUTC\b|\bGMT\b|\bZ\b)/.test(up);
  const lines = up.split(/\r?\n/);
  const legs = [], unread = [];
  let date = null;
  const reDay = new RegExp(`(?:${WDAYS.join('|')})?\\s*(\\d{1,2})\\s+(${Object.keys(MONTHS).join('|')})\\.?\\s+(\\d{4})`);
  const reNum = /\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/, reShort = /\b(\d{1,2})(JAN|FEB|FEV|MAR|APR|AVR|MAY|MAI|JUN|JUL|AUG|AOU|SEP|OCT|NOV|DEC)(\d{2,4})\b/;
  const reLeg = /(?:\b([A-Z]{2}|[A-Z]\d|\d[A-Z]))?\s*(\d{3,4}[A-Z]?)\s+([A-Z]{3})\s*(\d{4})\s+(\d{4})\s*([A-Z]{3})\b/;
  lines.forEach((raw, i) => {
    const ln = raw.trim();
    if (!ln || /^[-=_*\s]+$/.test(ln)) return;
    let m;
    if ((m = ln.match(reDay)) || (m = ln.match(reShort))) {
      const y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
      date = `${y}-${two(MONTHS[m[2]])}-${two(+m[1])}`;
      if (!reLeg.test(ln)) return;
    } else if ((m = ln.match(reNum)) && !reLeg.test(ln.replace(reNum, ''))) {
      const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; date = `${y}-${two(+m[2])}-${two(+m[1])}`; return;
    }
    const lg = ln.replace(reNum, ' ').match(reLeg);
    if (lg) {
      if (!date) { unread.push({ line: i + 1, text: raw.trim(), why: 'flight before any date' }); return; }
      const [, al, num, dep, std, sta, arr] = lg;
      const base = Date.parse(date + 'T00:00:00Z') - (local ? tzOffsetH * HOUR : 0);
      const t = s => base + (+s.slice(0, 2)) * HOUR + (+s.slice(2)) * MIN;
      let s = t(std), e = t(sta);
      if (e <= s) e += DAY;
      legs.push({ line: i + 1, date, airline: al || '', flt: num, dep, arr, std: s, sta: e, block: (e - s) / MIN, type: /^\s*Q\b/.test(ln) ? 'Q400' : '' });
      return;
    }
    if (/\d{4}/.test(ln) && /[A-Z]{3}/.test(ln) && !/ATTN|DEMANDE|PROCEDONS|SELON|STP|DIRECTION|LANCEMENT/.test(ln)) unread.push({ line: i + 1, text: raw.trim(), why: 'not read as a flight' });
  });
  return { legs, unread, basis: local ? 'LOCAL' : 'UTC' };
}

/* 2. Chain the legs of each day into rotations (arrival station = next departure, same day). */
export function rotations(legs, S) {
  const out = [];
  const byDate = {};
  for (const l of legs) (byDate[l.date] = byDate[l.date] || []).push(l);
  for (const date of Object.keys(byDate).sort()) {
    const L = byDate[date].sort((a, b) => a.std - b.std), used = new Set();
    for (const first of L) {
      if (used.has(first)) continue;
      const chain = [first]; used.add(first);
      let cur = first;
      for (;;) { const nx = L.find(l => !used.has(l) && l.dep === cur.arr && l.std >= cur.sta); if (!nx) break; chain.push(nx); used.add(nx); cur = nx; }
      out.push(checkRotation({ date, legs: chain }, S));
    }
  }
  return out;
}

function fdpMax(S, sectors) {
  const base = S.fdpBaseH * 60, red = S.fdpPerSectorMin * Math.max(0, sectors - S.fdpFreeSectors), min = S.fdpMinH * 60;
  return Math.max(min, base - red);
}

/* 3. Is the rotation itself workable? Returns issues and suggested modifications (Change Brief). */
export function checkRotation(rot, S) {
  const L = rot.legs, first = L[0], last = L[L.length - 1];
  const rep = first.std - S.reportMin * MIN, rel = last.sta + S.postMin * MIN;
  const fdp = (last.sta - rep) / MIN, max = fdpMax(S, L.length), block = L.reduce((s, l) => s + l.block, 0);
  const issues = [], mods = [];
  L.forEach((l, i) => {
    if (l.dep === l.arr) issues.push({ lvl: 'error', t: `${l.flt}: departure and arrival are both ${l.dep}` });
    if (l.block < 20 || l.block > 300) issues.push({ lvl: 'warn', t: `${l.flt}: block ${dur(l.block)} looks wrong` });
    const nx = L[i + 1];
    if (nx) { const turn = (nx.std - l.sta) / MIN; if (turn < MIN_TURN) { issues.push({ lvl: 'error', t: `${l.arr}: only ${turn} min between ${l.flt} and ${nx.flt}` }); mods.push(`Porter l'escale de ${l.arr} entre ${l.flt} et ${nx.flt} à ${MIN_TURN} min minimum (actuellement ${turn} min).`); } }
  });
  if (first.dep !== S.base) { issues.push({ lvl: 'warn', t: `starts at ${first.dep}, not ${S.base}: crew must be positioned` }); mods.push(`Prévoir la mise en place de l'équipage à ${first.dep} (DH) avant le ${first.flt}.`); }
  if (last.arr !== S.base) { issues.push({ lvl: 'warn', t: `ends at ${last.arr}: night stop away from base` }); mods.push(`Prévoir l'hébergement de l'équipage à ${last.arr} (fin de rotation hors base) et un repos de ${S.restAwayH} h minimum.`); }
  if (fdp > max) {
    issues.push({ lvl: 'error', t: `FDP ${dur(fdp)} exceeds ${dur(max)} for ${L.length} sectors` });
    const split = L.findIndex((l, i) => i > 0 && i < L.length - 1 && l.arr === S.base);
    mods.push(split >= 0 ? `Scinder la rotation à ${S.base} après le ${L[split].flt} avec relève d'équipage (TSV ${dur(fdp)} > ${dur(max)}).` : `Réduire la rotation ou prévoir deux équipages : TSV ${dur(fdp)} supérieur au maximum de ${dur(max)} pour ${L.length} étapes.`);
  }
  return { ...rot, key: `${rot.date}-${first.flt}`, rep, rel, fdp, fdpMax: max, block, from: first.dep, to: last.arr, route: [first.dep, ...L.map(l => l.arr)], issues, mods };
}

/* 4. Candidates for one rotation and one rank. */
export function candidates(R, S, rot, rank, exclude = new Set()) {
  const day = Math.round((Date.parse(rot.date + 'T00:00:00Z') - Date.parse(R.period.from + 'T00:00:00Z')) / DAY);
  const outside = day < 0 || day >= R.period.days;
  if (day < 0 || day > R.period.days + 6) return { day, outside, unavailable: true, list: [] };
  const off = new Set(S.offCodes), leave = new Set(['CA', 'CM', 'INPV', 'TEMP', 'CONG']);
  const list = [], onLeave = [], noCall = [];
  for (const c of R.crews) {
    if (c.rank !== rank || exclude.has(c.id)) continue;
    if (c.transit) { noCall.push({ c, code: c.transit.code }); continue; }   // crew in transit: not proposed on the Q400
    const code = outside ? '?' : ((c.codes[day] || '').split(' ')[0]);
    if (leave.has(code)) continue;
    if ((S.noCallCodes || ['ROFF']).includes(code)) { noCall.push({ c, code }); continue; }   // ROFF: never called
    // day after the loaded roster: a pilot on leave on the last loaded day is most likely still on leave
    const lastCode = (c.codes[R.period.days - 1] || '').split(' ')[0];
    if (outside && leave.has(lastCode)) { onLeave.push({ c, code: lastCode }); continue; }
    // conflicts with activities that overlap the new duty (a standby is replaced by the flight)
    const clash = c.acts.find(a => a.kind !== 'SBY' && a.start && Date.parse(a.start) - S.reportMin * MIN < rot.rel && (a.end ? Date.parse(a.end) + S.postMin * MIN : Date.parse(a.start) + 3 * HOUR) > rot.rep);
    if (clash) continue;
    const sby = c.acts.find(a => a.kind === 'SBY' && Date.parse(a.start) <= rot.rep && Date.parse(a.end) >= rot.rep);
    const sameDayDuty = !outside && !sby && c.acts.some(a => a.kind !== 'SBY' && (a.spanDays || [a.day]).includes(day));
    // order: EOS, Available, Standby, Rest day, already working (see priority.js)
    const cat = code === 'EOS' ? 1 : sby ? 3 : outside ? 2 : sameDayDuty ? 5 : (code === 'AVLB' || code === '' || code === '/') ? 2 : off.has(code) ? 4 : 5;
    const res = tryInsert(R, S, c, rot, day, outside, sby);
    list.push({ c, cat, code, sby, ...res });
  }
  const dutyDays = id => { const c = R.crews.find(x => x.id === id); return c.codes.filter(k => k && k !== '/' && !off.has(k.split(' ')[0]) && !S.neutralCodes.includes(k.split(' ')[0])).length; };
  const instr = id => (S.instructorIds || []).includes(id);
  list.forEach(x => { x.dutyDays = dutyDays(x.c.id); x.instr = instr(x.c.id); x.group = x.cat; x.flight = flightMin(x.c); x.noFlight = noFlight(x.c); if (x.noFlight) x.notes.unshift({ lvl: 'warn', t: 'no flight this month (ground training or leave): check his line qualification' }); });
  list.sort(byPriority);
  return { day, outside, list, onLeave, noCall };
}

/* Put a planned rotation in a pilot's roster, so the next rotations are checked with it. */
export function withDuty(R, crewId, rot) {
  if (!crewId) return R;
  const day = Math.round((Date.parse(rot.date + 'T00:00:00Z') - Date.parse(R.period.from + 'T00:00:00Z')) / DAY);
  const act = { kind: 'FLT', flt: rot.legs[0].flt, day, start: new Date(rot.legs[0].std).toISOString(), end: new Date(rot.legs[rot.legs.length - 1].sta).toISOString(), route: rot.route, dh: false, block: rot.block, mark: null, own: false, spanDays: [day], planned: true };
  return { ...R, crews: R.crews.map(c => { if (c.id !== crewId) return c; const codes = c.codes.slice(); if (day < codes.length) codes[day] = act.flt; return { ...c, codes, acts: [...c.acts.filter(a => !(a.kind === 'SBY' && Date.parse(a.start) <= rot.rep && Date.parse(a.end) >= rot.rep)), act] }; }) };
}

export const catLabel = (x, outside) => outside && x.cat !== 3 ? 'Next month not loaded: day unknown' : x.cat === 3 ? 'Standby covering the report time' : x.cat === 4 ? `Rest day (${x.code})` : GROUPS[x.cat];

function tryInsert(R, S, c, rot, day, outside, sby) {
  const extra = outside ? day - R.period.days + 1 : 0;
  const nDays = R.period.days + extra;
  const act = { kind: 'FLT', flt: rot.legs[0].flt, day, start: new Date(rot.legs[0].std).toISOString(), end: new Date(rot.legs[rot.legs.length - 1].sta).toISOString(),
    route: rot.route, dh: false, block: rot.block, mark: null, own: false, spanDays: [day], planned: true };
  const codes0 = [...c.codes, ...Array(extra).fill('')];
  const c0 = { ...c, codes: codes0 }, c1 = { ...c, codes: codes0.slice(), acts: [...c.acts.filter(a => a !== sby), act] };
  c1.codes[day] = act.flt;
  const P = { ...R.period, days: nDays };
  const ev = cr => FTL.evaluate({ ...R, period: P, crews: [cr] }, S).alerts;
  const key = a => `${a.rule}|${a.day}|${a.sev}`;
  const before = new Set(ev(c0).map(key));
  let added = ev(c1).filter(a => !before.has(key(a)));
  const notes = [];
  if (outside) {
    // days after the loaded roster are unknown: drop alerts that only come from that gap, and say so
    added = added.filter(a => !(a.rule === 'Consecutive duty days' && /not followed|check next month/.test(a.msg)) && a.rule !== 'Friday off');
    notes.push({ lvl: 'warn', t: 'next month is not loaded: check his assignments that day in AIMS' });
    if (new Date(rot.date + 'T12:00:00Z').getUTCDay() === 5) notes.push({ lvl: 'warn', t: 'this day is a Friday: check his Fridays off next month' });
  }
  // rest before / after, in words
  const rel = a => Date.parse(a.end) + (a.kind === 'FLT' ? (a.dh ? S.dhPostMin : S.postMin) : 0) * MIN;
  const prev = c.acts.filter(a => a.end && a !== sby && rel(a) <= rot.rep).sort((a, b) => rel(b) - rel(a))[0];
  const next = c.acts.filter(a => a.start && Date.parse(a.start) - (a.kind === 'FLT' ? S.reportMin : 0) * MIN >= rot.rel).sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
  if (prev) { const at = prev.kind === 'FLT' ? prev.route[prev.route.length - 1] : S.base, h = (rot.rep - rel(prev)) / HOUR; notes.push({ lvl: at !== rot.from ? 'error' : 'ok', t: `before: ${prev.kind === 'FLT' ? prev.flt : prev.kind} ends ${hmc(rel(prev))}Z at ${at} · rest ${h.toFixed(1)} h${at !== rot.from ? ` · not at ${rot.from}` : ''}` }); }
  if (next) { const h = (Date.parse(next.start) - (next.kind === 'FLT' ? S.reportMin : 0) * MIN - rot.rel) / HOUR; notes.push({ lvl: 'ok', t: `after: ${next.kind === 'FLT' ? next.flt : next.kind} reports ${hmc(Date.parse(next.start) - (next.kind === 'FLT' ? S.reportMin : 0) * MIN)}Z · rest ${h.toFixed(1)} h` }); }
  const atWrong = prev && prev.kind === 'FLT' && prev.route[prev.route.length - 1] !== rot.from;
  const viol = added.filter(a => a.sev === 'VIOLATION'), warn = added.filter(a => a.sev !== 'VIOLATION');
  // explicit effect on the day before and the day after (nothing already planned may be broken)
  const tag = a => a.kind === 'FLT' ? a.flt : a.kind;
  // when the rest after this flight runs past the end of the roster loaded, the next day cannot be checked here
  const endLoaded = Date.parse(R.period.from + 'T00:00:00Z') + R.period.days * DAY, beyond = outside || day >= R.period.days - 1 || rot.rel + S.restBaseH * HOUR > endLoaded;   // last loaded day: the next one is unknown
  let dBefore = { ok: true, t: 'no duty before it in the roster loaded' }, dAfter = { ok: true, warn: beyond, t: beyond ? 'the following day is not in the roster loaded: check it in AIMS' : 'no duty after it in the roster loaded' };
  if (prev) {
    const at = prev.kind === 'FLT' ? prev.route[prev.route.length - 1] : S.base, h = (rot.rep - rel(prev)) / HOUR, need = at === S.base ? S.restBaseH : S.restAwayH;
    dBefore = { ok: h >= need && at === rot.from, t: at !== rot.from ? `last duty ${tag(prev)} ends at ${at}, not ${rot.from}` : `${h.toFixed(1)} h rest after ${tag(prev)} (min ${need} h)` };
  }
  if (next) {
    const nRep = Date.parse(next.start) - (next.kind === 'FLT' ? S.reportMin : 0) * MIN, h = (nRep - rot.rel) / HOUR, need = rot.to === S.base ? S.restBaseH : S.restAwayH;
    const from = next.kind === 'FLT' ? next.route[0] : S.base;
    dAfter = { ok: h >= need && from === rot.to, t: from !== rot.to ? `next duty ${tag(next)} starts at ${from}, this flight ends at ${rot.to}` : `${h.toFixed(1)} h rest before ${tag(next)} (min ${need} h)` };
  }
  const runViol = viol.filter(a => a.rule === 'Consecutive duty days' || a.rule === 'Friday off' || a.rule.startsWith('Duty'));
  if (runViol.length) dAfter = { ok: false, t: runViol.map(a => a.msg).join(' · ') };
  viol.forEach(a => notes.push({ lvl: 'error', t: a.msg }));
  warn.forEach(a => notes.push({ lvl: 'warn', t: a.msg }));
  return { legal: !viol.length && !atWrong && dBefore.ok && dAfter.ok, viol, warn, notes, before: dBefore, after: dAfter };
}

/* 5. The Change Brief sent back to the Planning Department (French, telex style). */
export function changeBrief({ rots, picks, msgDate, sender, unread, basis }) {
  const dFr = iso => { const d = new Date(iso + 'T12:00:00Z'); return `${WD_FR[d.getUTCDay()].toUpperCase()} ${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`; };
  const name = c => c ? `${c.name.split(',')[0].trim().toUpperCase()} (${c.id})` : 'A DESIGNER';
  const allNew = rots.length && rots.every(r => r.quick);
  const out = ['ATTN : PROGRAMMATION EQUIPAGES / PLANNING', 'DE   : CHEF SECTEUR Q400', `OBJET: CHANGE BRIEF - ${allNew ? (rots.length > 1 ? 'NOUVEAUX VOLS' : 'NOUVEAU VOL') : 'VOLS SUPPLEMENTAIRES'} Q400${msgDate ? ' - VOTRE MESSAGE DU ' + msgDate : ''}`, '----------------------------------------', '',
    `SUITE A VOTRE ${allNew ? 'APPEL' : 'MESSAGE'}, APRES VERIFICATION DU PROGRAMME EQUIPAGES ET DES LIMITATIONS (TEMPS DE SERVICE, REPOS, JOURS CONSECUTIFS), VEUILLEZ TROUVER CI-DESSOUS L\'AFFECTATION PROPOSEE :`, ''];
  const allMods = [];
  rots.forEach((r, i) => {
    const p = picks[r.key] || {}, cp = p.cp, fo = p.fo;
    out.push(`${i + 1}) ${dFr(r.date)} - ${r.legs.map(l => (l.airline || '') + l.flt).join('/')} - ${r.route.join('-')}${r.quick ? ' (NOUVEAU VOL)' : ''}`);
    if (r.estimated) out.push('   HORAIRE DE RETOUR ESTIME - MERCI DE CONFIRMER.');
    r.legs.forEach(l => out.push(`   ${(l.airline || '') + l.flt}  ${l.dep}${hm(l.std)}  ${hm(l.sta)}${l.arr}`));
    out.push(`   PRESENTATION ${hm(r.rep)}Z - FIN DE SERVICE ${hm(r.rel)}Z - TSV ${dur(r.fdp)} / ${r.legs.length} ETAPES (MAX ${dur(r.fdpMax)})${r.issues.some(x => x.lvl === 'error') ? ' - NON CONFORME' : ' - CONFORME'}`);
    out.push(`   CDB : ${name(cp && cp.c)}${cp ? statusFr(cp) : ''}`);
    out.push(`   OPL : ${name(fo && fo.c)}${fo ? statusFr(fo) : ''}`);
    const alt = (L, chosen) => (L || []).filter(x => x.legal && (!chosen || x.c.id !== chosen.c.id)).slice(0, 2).map(x => name(x.c)).join(', ');
    const aC = alt(p.cpList, cp), aF = alt(p.foList, fo);
    if (aC || aF) out.push(`   ALTERNATIVES : ${aC ? 'CDB ' + aC : ''}${aC && aF ? ' / ' : ''}${aF ? 'OPL ' + aF : ''}`);
    const warn = [cp, fo].filter(Boolean).flatMap(x => x.notes.filter(n => n.lvl !== 'ok').map(n => n.t));
    if (p.outside || [cp, fo].some(x => x && x.after && x.after.warn)) out.push('   NB : PROGRAMME DU MOIS SUIVANT NON CHARGE - JOUR SUIVANT A CONFIRMER DANS AIMS.');
    if (!cp || !fo || !cp.legal || !fo.legal) allMods.push(`${dFr(r.date)} ${r.legs[0].flt} : ${!cp || !fo ? (r.fdp > r.fdpMax ? "rotation non réalisable par un seul équipage en l'état (TSV dépassé) - voir modification ci-dessous" : 'aucun équipage conforme disponible - proposer un décalage horaire ou un appel de réserve') : 'équipage proposé à confirmer (' + [...new Set(warn)].slice(0, 2).join(' ; ') + ')'}.`);
    r.mods.forEach(m => allMods.push(`${dFr(r.date)} ${r.legs[0].flt} : ${m}`));
    out.push('');
  });
  if (unread.length) allMods.push(`Lignes non reconnues dans votre message (merci de confirmer) : ${unread.map(u => `« ${u.text} »`).join(' ; ')}.`);
  if (allMods.length) { out.push('MODIFICATIONS / POINTS A CONFIRMER :'); allMods.forEach(m => out.push(`- ${m.toUpperCase()}`)); out.push(''); }
  out.push(`HORAIRES EN ${basis === 'LOCAL' ? 'HEURE LOCALE CONVERTIE EN TU' : 'TU'}. MERCI DE PROCEDER A LA PROGRAMMATION DES EQUIPAGES CI-DESSUS DANS AIMS.`, '', 'SALUTATIONS', sender || 'CHEF SECTEUR Q400');
  return out.join('\n');
}

function statusFr(x) {
  const k = x.sby ? 'RESERVE' : x.cat === 1 ? 'EOS' : x.cat === 4 ? 'REPOS (' + x.code + ')' : x.cat === 5 ? 'DEJA EN SERVICE CE JOUR' : x.code === '?' ? 'JOUR NON CHARGE' : 'DISPONIBLE';
  return ` - ${k} - ${Math.floor(x.flight / 60)}H${String(x.flight % 60).padStart(2, '0')} DE VOL CE MOIS${x.legal ? '' : ' - A VERIFIER'}`;
}

/* A new flight announced by phone: date, flight number(s), route, expected departure (and return if known).
   When the return time is not given, it is estimated from the same route already flown in the roster loaded. */
export function quickRotation(q, R, S) {
  const st = String(q.route || '').toUpperCase().split(/[^A-Z]+/).filter(Boolean);
  if (st.length < 2) return { error: 'Enter the route, for example ALG-ELU-ALG' };
  if (!q.date || !/^\d{1,2}:?\d{2}$/.test(String(q.dep || '').trim())) return { error: 'Enter the expected departure time, for example 07:30' };
  const hhmm = t => { const m = String(t).trim().match(/^(\d{1,2}):?(\d{2})$/); return m ? (+m[1]) * HOUR + (+m[2]) * MIN : null; };
  const shift = q.basis === 'UTC' ? 0 : (S.tzOffsetH ?? 1) * HOUR;          // times given in local time by default
  const day0 = Date.parse(q.date + 'T00:00:00Z');
  const std = day0 + hhmm(q.dep) - shift;
  let sta = q.ret ? day0 + hhmm(q.ret) - shift : null, estimated = false, basedOn = null;
  if (sta != null && sta <= std) sta += DAY;
  const n = st.length - 1, turn = 30 * MIN;
  if (sta == null) {
    // same route in the roster: median STD -> STA of those duties
    const key = st.join('-'), spans = [];
    for (const c of R.crews) for (const a of c.acts) if (a.kind === 'FLT' && !a.dh && a.end && a.route.join('-') === key) spans.push(Date.parse(a.end) - Date.parse(a.start));
    if (!spans.length) return { error: `Route ${key} is not in the roster loaded: enter the expected return time` };
    spans.sort((a, b) => a - b); sta = std + spans[Math.floor(spans.length / 2)]; estimated = true; basedOn = spans.length;
  }
  // flight numbers: "2380" or "SF2380/2381" (missing ones numbered on)
  const parts = String(q.flt || 'NEW').toUpperCase().split(/[\/,\s]+/).filter(Boolean);
  const al = (parts[0].match(/^([A-Z]{2})\d/) || [])[1] || '';
  const nums = parts.map(p => p.replace(/^[A-Z]{2}(?=\d)/, ''));
  while (nums.length < n) { const last = nums[nums.length - 1]; nums.push(/^\d+$/.test(last) ? String(+last + 1).padStart(last.length, '0') : last); }
  const legBlock = Math.max(20 * MIN, (sta - std - turn * (n - 1)) / n);
  const legs = []; let t = std;
  for (let i = 0; i < n; i++) { const e = i === n - 1 ? sta : t + legBlock; legs.push({ date: q.date, airline: al, flt: nums[i], dep: st[i], arr: st[i + 1], std: t, sta: e, block: Math.round((e - t) / MIN) }); t = e + turn; }
  const rot = checkRotation({ date: q.date, legs }, S);
  return { rot: { ...rot, key: `${q.date}-${nums[0]}-new`, quick: true, estimated, basedOn } };
}
