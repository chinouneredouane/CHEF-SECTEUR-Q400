/* Reports: French sector memo (note interne), pilot schedule PDF and audit PDF.
   jsPDF is loaded only when a PDF is exported (keeps pages fast). */
import { HM, RANK, WD, hhmm, cellInfo } from './fmt';
import { computeHours } from './hours';
import { lineTraining } from './linetraining';

/* Company logo for PDF letterheads (cached after first load, available offline) */
let LOGO = null;
async function loadLogo() {
  if (LOGO) return LOGO;
  try {
    const blob = await fetch(`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/brand/domestic-airlines.png`).then(r => r.blob());
    LOGO = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
  } catch (e) { LOGO = null; }
  return LOGO;
}
export const COMPANY = 'Domestic Airlines';
export const BRAND = { green: [62, 139, 47], red: [168, 72, 60] };

async function loadPdf() {
  const { jsPDF } = await import('jspdf');
  const at = await import('jspdf-autotable');
  if (at.applyPlugin) at.applyPlugin(jsPDF);
  return jsPDF;
}

export function makeReport(ctx) {
  const { R, S, EV, PAIRS, TRN, SIMS, ALIDX, isInstr, toast, ask, history, swaps: swapsList } = ctx;
  const crew = ctx.crew;
  const { dateOf, fmtDate, isFri, lt, dayIdx } = ctx.F;
  const pdfTxt = v => String(v == null ? '' : v).replace(/→/g, '->').replace(/↳/g, '>').replace(/⇄/g, '<->').replace(/[–—]/g, '-').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/′/g, "'").replace(/[^\x00-\xFF]/g, '');
  function newPdf(jsPDF, title, sub, orient = 'p') {
    const doc = new jsPDF({ orientation: orient, unit: 'mm', format: 'a4' });
    header(doc, title, sub);
    return doc;
  }
  function header(doc, title, sub) {
    const W = doc.internal.pageSize.getWidth();
    doc.setFillColor(...BRAND.green); doc.rect(0, 0, W, 24, 'F'); doc.setFillColor(...BRAND.red); doc.rect(0, 24, W, 1.2, 'F');
    doc.setDrawColor(255, 255, 255); doc.setLineWidth(0.4); doc.roundedRect(10, 5.5, 13, 13, 2, 2, 'S');
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(6); doc.text('Q400', 16.5, 11.2, { align: 'center' }); doc.setFontSize(8); doc.text('CS', 16.5, 16.2, { align: 'center' });
    doc.setTextColor(255, 255, 255); doc.setFontSize(14); doc.text(pdfTxt(title), 27, 12);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(225, 240, 220); doc.text(pdfTxt(sub), 27, 18);
    doc.setFont('helvetica', 'bold'); doc.text('DOMESTIC AIRLINES  -  CHEF SECTEUR Q400', W - 10, 12, { align: 'right' }); doc.setFont('helvetica', 'normal');
    doc.text('Generated ' + new Date().toLocaleString('en-GB'), W - 10, 18, { align: 'right' });
    doc.setTextColor(20, 20, 20);
  }
  function pdfFooter(doc) {
    const n = doc.getNumberOfPages(), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(120); doc.text(pdfTxt(`${COMPANY} · Chef Secteur Q400 · times UTC (LT = UTC+${S.tzOffsetH}) · report ${S.reportMin} min / release ${S.postMin} min`), 10, H - 6); doc.text(`Page ${i} / ${n}`, W - 10, H - 6, { align: 'right' }); }
  }
  const TBL = { theme: 'grid', styles: { font: 'helvetica', fontSize: 8, cellPadding: 1.6, lineColor: [210, 216, 225], lineWidth: 0.1 }, headStyles: { fillColor: [62, 139, 47], textColor: 255, fontStyle: 'bold' }, alternateRowStyles: { fillColor: [246, 248, 251] }, margin: { left: 10, right: 10 } };
  const sevColor = { VIOLATION: [200, 40, 40], 'AT LIMIT': [170, 120, 0], WARNING: [40, 90, 170] };
  function section(doc, y, title) {
    if (y > doc.internal.pageSize.getHeight() - 30) { doc.addPage(); y = 16; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(33, 50, 73); doc.text(pdfTxt(title), 10, y);
    doc.setDrawColor(244, 183, 62); doc.setLineWidth(0.6); doc.line(10, y + 1.5, 40, y + 1.5); doc.setTextColor(20, 20, 20); doc.setFont('helvetica', 'normal');
    return y + 5;
  }
  function kpiRow(doc, y, items) {
    const W = doc.internal.pageSize.getWidth() - 20, w = W / items.length;
    items.forEach(([v, l], i) => {
      const x = 10 + i * w; doc.setDrawColor(210, 216, 225); doc.setLineWidth(0.2); doc.roundedRect(x + 1, y, w - 2, 16, 1.5, 1.5);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(20, 20, 20); doc.text(pdfTxt(v), x + 4, y + 7.5);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(100); doc.text(pdfTxt(l), x + 4, y + 12.5);
    });
    doc.setTextColor(20, 20, 20); return y + 21;
  }
  /* The PDF is handed over as a file (never as a web link): on a phone it opens the share sheet with the file itself,
     on a computer it is downloaded. Its name and title carry only the ID, the pilot's name and the month. */
  async function savePdf(doc, name, title) {
    pdfFooter(doc);
    doc.setProperties({ title: title || name.replace(/\.pdf$/, '').replace(/_/g, ' '), author: `${COMPANY} - Chef Secteur Q400`, subject: title || '', creator: 'Chef Secteur Q400', keywords: '' });
    const blob = doc.output('blob'), file = new File([blob], name, { type: 'application/pdf' });
    const phone = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
    if (phone && navigator.canShare && navigator.canShare({ files: [file] })) {
      const go = ask ? await ask(`Roster ready: ${name}`, 'Share PDF') : true;
      if (!go) return;
      try { await navigator.share({ files: [file], title: title || name }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast('PDF ready: ' + name);
  }


  function scheduleRows(c) {
    const rows = [];
    for (let d = 0; d < R.period.days; d++) {
      const ci = cellInfo(c, d, S), al = (ALIDX[c.id] && ALIDX[c.id][d]) || [];
      const date = `${WD[dateOf(d).getUTCDay()]} ${fmtDate(d)}`;
      const note = al.map(a => `${a.sev}: ${a.rule} (${a.msg})`).join('; ');
      if (ci.acts.length) {
        ci.acts.forEach(a => {
          const isF = a.kind === 'FLT';
          const rep = isF ? new Date(Date.parse(a.start) - S.reportMin * 6e4).toISOString() : a.start;
          const rel = a.end ? new Date(Date.parse(a.end) + (isF ? (a.dh ? S.dhPostMin : S.postMin) : 0) * 6e4).toISOString() : null;
          const fdp = isF && a.end && !a.dh ? HM((Date.parse(a.end) - Date.parse(rep)) / 6e4) : '';
          const tr = a.mark ? ` [${S.flightMarks[a.mark.toUpperCase()] || a.mark} ${a.mark === a.mark.toUpperCase() ? 'instr.' : 'trainee'}]` : '';
          rows.push({ date, act: (isF ? a.flt + (a.dh ? ' DH' : '') : a.kind) + tr, route: a.route.join('-'), rep: `${hhmm(rep)} / ${lt(rep)}`, std: hhmm(a.start), sta: hhmm(a.end) + (a.end && dayIdx(a.end) !== d ? ' +1' : ''), rel: rel ? `${hhmm(rel)} / ${lt(rel)}` : '', blk: a.block ? HM(a.block) : '', fdp, note, cls: ci.cls, fri: isFri(d), sev: al[0] && al[0].sev });
        });
      } else {
        const txt = ci.cls === 'cont' ? `(arrival ${ci.b})` : c.codes[d] === '/' ? '(after late arrival)' : (c.codes[d] || '-');
        rows.push({ date, act: txt, route: '', rep: '', std: '', sta: '', rel: '', blk: '', fdp: '', note, cls: ci.cls, fri: isFri(d), sev: al[0] && al[0].sev });
      }
    }
    return rows;
  }
  /* Individual roster of one pilot, drawn on the current page of doc */
  function drawPilot(doc, id) {
    const c = crew(id), st = EV.stats[id];
    header(doc, `${c.name} - ${RANK[c.rank] || c.rank}${isInstr(id) ? ' ' + S.instructorRole : ''}`, `ID ${c.id} · ${c.type} · Roster ${fmtDate(0)} to ${fmtDate(R.period.days - 1)}/${R.period.to.slice(0, 4)}`);
    const y = kpiRow(doc, 30, [[R.blockMissing ? 'n/a' : HM(st.blockMin), 'Block hours'], [HM(st.dutyMin), 'Duty hours'], [String(st.flightDuties), 'Flight duties'], [String(st.sectors), 'Sectors'], [String(st.dutyDays), 'Duty days'], [String(st.daysOff), 'Days off'], [st.fridaysOff.length ? st.fridaysOff.map(x => String(x).padStart(2, '0')).join(', ') : 'none', 'Fridays off'], [String(EV.alerts.filter(a => a.crewId === id).length), 'Alerts']]);
    const rows = scheduleRows(c);
    const fill = { flt: [225, 240, 250], dh: [235, 244, 250], sby: [237, 232, 252], sim: [222, 246, 238], gnd: [252, 236, 222], cont: [240, 246, 250] };
    doc.autoTable(Object.assign({}, TBL, { startY: y,
      head: [['Date', 'Activity', 'Route', 'Report Z / LT', 'STD Z', 'STA Z', 'Release Z / LT', 'Block', 'FDP', 'Alerts']],
      body: rows.map(r => [r.date, r.act, r.route, r.rep, r.std, r.sta, r.rel, r.blk, r.fdp, r.note].map(pdfTxt))
        .concat([[{ content: pdfTxt(`Total block ${R.blockMissing ? 'n/a' : HM(st.blockMin)} · duty ${HM(st.dutyMin)} · ${st.flightDuties} flight duties · ${st.sectors} sectors`), colSpan: 10, styles: { fontStyle: 'bold', fillColor: [233, 238, 246] } }]]),
      columnStyles: { 0: { cellWidth: 20 }, 1: { cellWidth: 32, fontStyle: 'bold' }, 2: { cellWidth: 40 }, 9: { cellWidth: 62, fontSize: 7 } },
      didParseCell: h => { if (h.section !== 'body') return; const r = rows[h.row.index]; if (!r) return; if (fill[r.cls] && h.column.index <= 1) h.cell.styles.fillColor = fill[r.cls]; if (r.fri && h.column.index === 0) h.cell.styles.textColor = [180, 110, 0]; if (h.column.index === 9 && r.sev) h.cell.styles.textColor = sevColor[r.sev]; }
    }));
  }
  async function pilotPdf(id) { return pilotsPdf([id]); }
  /* One PDF, one pilot after the other (each pilot starts on a new page) */
  async function pilotsPdf(ids, name) {
    const jsPDF = await loadPdf();
    const doc = new jsPDF({ orientation: 'l', unit: 'mm', format: 'a4' });
    ids.forEach((id, i) => { if (i) doc.addPage(); drawPilot(doc, id); });
    const one = ids.length === 1 && crew(ids[0]);
    const [yy, mm] = R.period.from.split('-');
    const month = `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][+mm - 1]} ${yy}`;
    const clean = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, ' ').trim();
    if (one) { const t = `${one.id} ${clean(one.name)} ${month}`; await savePdf(doc, name || `${t.replace(/ /g, '_')}.pdf`, t); }
    else { const t = `Q400 rosters ${ids.length} pilots ${month}`; await savePdf(doc, name || `${t.replace(/ /g, '_')}.pdf`, t); }
  }

  function auditData() {
    const cs = R.crews, st = EV.stats;
    const by = r => cs.filter(c => c.rank === r && !c.transit);   // crew in transit are not part of the Q400 averages
    const sum = (list, k) => list.reduce((s, c) => s + st[c.id][k], 0);
    const avg = (list, k) => list.length ? sum(list, k) / list.length : 0;
    const active = cs.filter(c => st[c.id].flightDuties > 0);
    const rules = [...new Set(EV.alerts.map(a => a.rule))];
    const matrix = rules.map(r => ({ rule: r, V: EV.alerts.filter(a => a.rule === r && a.sev === 'VIOLATION').length, L: EV.alerts.filter(a => a.rule === r && a.sev === 'AT LIMIT').length, W: EV.alerts.filter(a => a.rule === r && a.sev === 'WARNING').length }));
    const viol = EV.alerts.filter(a => a.sev === 'VIOLATION');
    const hist = history, swaps = swapsList;
    const avgAll = avg(active, 'blockMin');
    const low = active.filter(c => st[c.id].blockMin < avgAll * 0.6);
    const top = [...cs].sort((a, b) => st[b.id].blockMin - st[a.id].blockMin).slice(0, 3);
    const noFri = cs.filter(c => st[c.id].fridaysOff.length < S.minFridaysOff);
    const sbyTotal = sum(cs, 'sby');
    const inactive = cs.filter(c => st[c.id].flightDuties === 0);
    const tr = { sim: SIMS.length, simOk: SIMS.filter(x => x.complete).length, simBad: SIMS.filter(x => !x.complete), simi: SIMS.filter(x => x.instructors.length).length, flt: TRN.filter(e => e.cat === 'Flight').length, gnd: TRN.filter(e => e.cat === 'Ground training').length, med: TRN.filter(e => e.cat === 'Medical').length, trainees: new Set(TRN.filter(e => e.role === 'Trainee').map(e => e.crewId)).size };
    const instr = cs.filter(c => isInstr(c.id)).map(c => { const m = TRN.filter(e => e.crewId === c.id); return { c, simi: SIMS.filter(x => x.instructors.some(y => y.id === c.id)).length, fi: m.filter(e => e.cat === 'Flight' && e.role !== 'Trainee').length, gnd: m.filter(e => e.cat === 'Ground training').length, blk: st[c.id].blockMin }; });
    const obs = [];
    obs.push(viol.length ? `${viol.length} rule violation(s) found: ${[...new Set(viol.map(a => a.rule))].join(', ')}. Corrective action needed before the roster is final.` : 'No rule violation found with the current limits.');
    const lim = EV.alerts.filter(a => a.sev === 'AT LIMIT').length; if (lim) obs.push(`${lim} duty/rest situation(s) exactly at the limit; there is no margin for delays.`);
    if (noFri.length) obs.push(`${noFri.length} pilot(s) without the required Friday off: ${noFri.map(c => c.name).join(', ')}.`);
    if (low.length) obs.push(`Low flying activity (below 60% of the active-pilot average of ${HM(avgAll)}): ${low.map(c => `${c.name} ${HM(st[c.id].blockMin)}`).join(', ')}.`);
    if (inactive.length) obs.push(`No flight duty this period: ${inactive.map(c => c.name).join(', ')}.`);
    if (!R.blockMissing) obs.push(`Highest block hours: ${top.map(c => `${c.name} ${HM(st[c.id].blockMin)}`).join(', ')} (limit ${S.block28MaxH} h / 28 days).`);
    obs.push(`${sbyTotal} standby duties planned (${(sbyTotal / Math.max(1, sum(cs, 'flightDuties') + sbyTotal) * 100).toFixed(0)}% of flight + standby duties).`);
    obs.push(`Training: ${tr.sim} simulator sessions (${tr.simi} as instructor), ${tr.flt} check/instruction flight entries, ${tr.gnd} ground-training days, ${tr.trainees} pilot(s) under training.`);
    if (hist.length) obs.push(`${hist.length} roster update(s) recorded (${hist.filter(h => h.type === 'import').length} PDF import, ${hist.filter(h => h.type === 'swap').length} swap${hist.some(h => h.override) ? ', including override approvals' : ''}).`);
    if (swaps.length) obs.push(`Swap requests: ${swaps.filter(x => x.status === 'approved').length} approved, ${swaps.filter(x => x.status === 'rejected').length} rejected, ${swaps.filter(x => x.status === 'pending').length} pending.`);
    tr.fltI = TRN.filter(e => e.cat === 'Flight' && e.role !== 'Trainee').length;
    const watch = EV.alerts.filter(a => a.sev !== 'VIOLATION');
    const hours = R.blockMissing ? null : computeHours(R);
    const LT = lineTraining(R, S);
    return { cs, st, cp: by('CP'), fo: by('FO'), sum, avg, active, matrix, viol, watch, hours, LT, obs, tr, instr, avgAll, low };
  }
  /* ---- Note interne (français administratif) ---- */
  const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const surname = n => n.split(',')[0].trim().split(/\s+/)[0].toUpperCase();
  const who = c => { const sn = surname(c.name); const dup = R.crews.some(o => o.id !== c.id && surname(o.name) === sn); const ini = dup ? ' ' + c.name.replace(/^[^,\s]+,?\s*/, '').split(/\s+/).filter(Boolean).map(w => w[0].toUpperCase() + '.').join('') : ''; return `${c.rank === 'CP' ? 'CDB' : 'OPL'} ${sn}${ini}`; };
  const le = c => (c.rank === 'CP' ? 'le ' : "l'") + who(c);
  const au = c => (c.rank === 'CP' ? 'au ' : "à l'") + who(c);
  const Le = c => (c.rank === 'CP' ? 'Le ' : "L'") + who(c);
  const hC = m => `${Math.floor(m / 60)}h${String(Math.round(m % 60)).padStart(2, '0')}`;
  const hB = m => R.blockMissing ? 'n.c.' : hC(m);   // non communiqué
  const hrC = iso => iso ? `${iso.slice(11, 13)}h${iso.slice(14, 16)}` : '';
  const etList = a => a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' et ' + a[a.length - 1];
  const dFr = d => { const x = dateOf(d); return `${x.getUTCDate() === 1 ? '1er' : x.getUTCDate()} ${MOIS[x.getUTCMonth()]}`; };
  const dCourt = d => { const x = dateOf(d); return `${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}`; };
  const hFr = m => { const h = Math.floor(m / 60), mm = Math.round(m % 60); return `${h} h ${String(mm).padStart(2, '0')}`; };
  const heureFr = iso => iso ? `${iso.slice(11, 13)} h ${iso.slice(14, 16)}` : '';
  const grosH = m => Math.round(m / 60).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ');
  const plFr = (n, un, plusieurs) => `${n} ${n > 1 ? (plusieurs || un + 's') : un}`;
  const periodeFr = () => { const a = dateOf(0), b = dateOf(R.period.days - 1); return a.getUTCMonth() === b.getUTCMonth() && R.period.days >= 28 ? `${MOIS[a.getUTCMonth()]} ${a.getUTCFullYear()}` : `du ${dFr(0)} au ${dFr(R.period.days - 1)} ${b.getUTCFullYear()}`; };
  const memoDefaults = () => ({ to: 'Monsieur le Chef Pilote', from: 'Chef Secteur Q400', ref: `CS-Q400/${R.period.from.slice(0, 7).replace('-', '/')}`, remarks: '' });
  function memoState() { const m = Object.assign(memoDefaults(), S.memo || {}); if (m.to === 'Chief Pilot') m.to = 'Monsieur le Chef Pilote'; return m; }
  const REGLE = { 'Min rest': 'Repos minimum', 'Max FDP': 'Temps de service de vol maximal', 'Duty 7 days': 'Temps de service sur 7 jours', 'Duty 28 days': 'Temps de service sur 28 jours', 'Block 28 days': 'Heures bloc sur 28 jours', 'Consecutive duty days': 'Jours de service consécutifs', 'Friday off': 'Vendredi de repos' };
  const EQUIP = { 'Captain + First Officer': 'CDB + OPL', 'Two Captains': 'Deux CDB', 'Two First Officers': 'Deux OPL', 'One Captain': 'Un CDB seul', 'One First Officer': 'Un OPL seul', '—': '—' };
  const ANOM = { 'No instructor in the roster': 'aucun instructeur au programme', 'No trainee in the roster': 'aucun stagiaire au programme', 'Only one trainee': 'un seul stagiaire', 'Two instructors': 'deux instructeurs' };
  const anomFr = i => ANOM[i] || i.replace(/(\d+) instructors/, '$1 instructeurs').replace(/(\d+) trainees/, '$1 stagiaires');
  function detailFr(a) {
    let m;
    if (a.rule === 'Consecutive duty days' && a.fr) return a.fr;
    if (a.rule === 'Consecutive duty days' && (m = a.msg.match(/^(\d+)/))) return `${m[1]} jours de service consécutifs (maximum ${S.maxConsecDutyDays})`;
    if (a.rule === 'Friday off' && (m = a.msg.match(/^(\d+)/))) return `${m[1]} vendredi de repos (minimum ${S.minFridaysOff})`;
    if (a.rule === 'Min rest' && (m = a.msg.match(/^([\d:]+) rest (at base|at (\w+)) \(min ([\d:]+)\)/))) return `Repos de ${m[1].replace(':', ' h ')} ${m[2] === 'at base' ? 'à la base' : 'à ' + m[3]} (minimum ${m[4].replace(':', ' h ')})`;
    if ((m = a.msg.match(/^FDP ([\d:]+) for (\d+) sectors \(max ([\d:]+)\)/))) return `TSV de ${m[1].replace(':', ' h ')} pour ${m[2]} étapes (maximum ${m[3].replace(':', ' h ')})`;
    if ((m = a.msg.match(/^([\d:]+) in (\d+) days from day (\d+) \(max ([\d:]+)\)/))) return `${m[1].replace(':', ' h ')} sur ${m[2]} jours à partir du ${m[3]} (maximum ${m[4].split(':')[0]} h)`;
    return a.msg;
  }
  const calcFr = c => c.replace(/release/g, 'fin de service').replace(/report/g, 'présentation').replace(/block-on/g, 'calage').replace(/:>/g, ':suite').replace(/rolling window inside this roster only/, 'fenêtre glissante limitée au présent programme');

  function memoText(A) {
    const st = A.st, cs = A.cs, cps = A.cp, fos = A.fo;
    const tri = cps.filter(c => isInstr(c.id));
    const P = [];
    P.push(`J'ai l'honneur de vous transmettre ci-après l'analyse du programme des équipages Q400 pour la période de ${periodeFr()}. Ce programme concerne ${cs.length} pilotes : ${plFr(cps.length, 'commandant de bord', 'commandants de bord')}${tri.length ? `, dont ${tri.length} qualifiés ${S.instructorRole}` : ''}, et ${plFr(fos.length, 'officier pilote de ligne', 'officiers pilotes de ligne')}${cs.some(c => c.transit) ? `, ainsi que ${plFr(cs.filter(c => c.transit).length, 'pilote en transit de secteur', 'pilotes en transit de secteur')}` : ''}.`);
    // activité
    const byB = [...A.active].sort((a, b) => st[b.id].blockMin - st[a.id].blockMin);
    const tempDays = c => c.codes.filter(x => (x || '').split(' ')[0] === 'TEMP').length;
    const motif = c => {
      const codes = {}; c.codes.forEach(x => { const k = (x || '').split(' ')[0]; if (k && !/^\d{4}$/.test(k) && !['>', '/', 'SBY', ...S.offCodes.filter(o => o !== 'TEMP')].includes(k)) codes[k] = (codes[k] || 0) + 1; });
      c.acts.forEach(a => { if (S.simCodes.includes(a.kind)) codes.SIM = (codes.SIM || 0) + 1; });
      const top = Object.entries(codes).sort((a, b) => b[1] - a[1]);
      if (top.length && top[0][0] === 'TEMP') return `${top[0][1]} jours TEMP`;
      const main = top.filter(x => x[0] !== 'TEMP').slice(0, 2).map(x => x[0]);
      return main.length ? `en formation ${main.join(' et ')}` : '';
    };
    const lowTxt = A.low.map(c => { const mo = motif(c); return `${le(c)} (${hFr(st[c.id].blockMin)}${mo ? ', ' + mo : ''})`; });
    if (R.blockMissing) P.push(`La mise à jour transmise par la programmation ne comporte pas les heures de vol : seuls les horaires de service y figurent. L'analyse des heures bloc sera établie dès réception d'un programme les mentionnant.`);
    else P.push(`Le programme totalise environ ${grosH(A.sum(cs, 'blockMin'))} heures bloc réparties sur ${PAIRS.length} services de vol. La moyenne s'établit à ${hFr(A.avg(cps, 'blockMin'))} pour les commandants de bord et à ${hFr(A.avg(fos, 'blockMin'))} pour les officiers pilotes de ligne. Les pilotes les plus sollicités sont ${etList(byB.slice(0, 3).map(c => `${le(c)} (${hFr(st[c.id].blockMin)})`))}, valeurs inférieures à la limite de ${S.block28MaxH} heures sur 28 jours.${lowTxt.length ? ` Une activité de vol réduite est relevée pour ${etList(lowTxt)}.` : ''}`);
    const temps = cs.filter(c => tempDays(c) > 0);
    // crew in transit (sector change): DT400 into the Q400, DT738 towards the B737-800
    const trs = cs.filter(c => c.transit);
    if (trs.length) {
      const g = {}; trs.forEach(c => { (g[c.transit.code] = g[c.transit.code] || { tr: c.transit, L: [] }).L.push(c); });
      const cap = x => x.charAt(0).toUpperCase() + x.slice(1);
      P.push(cap(`${Object.values(g).map(({ tr, L }) => `${etList(L.map(c => le(c)))} ${L.length > 1 ? 'sont programmés' : 'est programmé'} en changement de secteur (${tr.code} : ${tr.from} vers ${tr.to})`).join(' ; ')}. ${trs.length > 1 ? 'Ces pilotes ne sont pas proposés' : "Ce pilote n'est pas proposé"} pour les appels et permutations Q400, et leurs vols effectués sur un autre type ne sont pas comptés dans les heures du secteur Q400.`));
    }
    if (temps.length === 1) P.push(`${Le(temps[0])} totalise ${plFr(tempDays(temps[0]), 'jour', 'jours')} en position TEMP. Ces journées sont comptabilisées comme jours de repos, dans l'attente de la délivrance de la licence à l'issue de la qualification.`);
    else if (temps.length) P.push(`Les jours en position TEMP concernent ${etList(temps.map(c => `${le(c)} (${plFr(tempDays(c), 'jour', 'jours')})`))}. Ces journées sont comptabilisées comme jours de repos, dans l'attente de la délivrance de la licence à l'issue de la qualification.`);
    // repos
    const rest = EV.alerts.filter(a => a.rule === 'Min rest');
    const rv = rest.filter(a => a.sev === 'VIOLATION'), rl = rest.filter(a => a.sev === 'AT LIMIT');
    let t = rv.length ? `${plFr(rv.length, 'temps de repos inférieur', 'temps de repos inférieurs')} aux minima (${S.restBaseH} heures à la base d'${S.base === 'ALG' ? 'Alger' : S.base}, ${S.restAwayH} heures hors base) ${rv.length > 1 ? 'ont été relevés' : 'a été relevé'}. ` : `L'ensemble des temps de repos respecte les minima de ${S.restBaseH} heures à la base d'${S.base === 'ALG' ? 'Alger' : S.base} et de ${S.restAwayH} heures hors base. `;
    if (rl.length) {
      const away = rl.filter(a => !/at base/.test(a.msg)).length, base = rl.length - away, sbyB = rl.filter(a => /SBY/.test(a.calc)).length;
      t += `Toutefois, ${plFr(rl.length, 'repos se situe', 'repos se situent')} exactement à la limite (${[base ? `${base} à la base${sbyB ? ', essentiellement entre deux réserves' : ''}` : '', away ? `${away} en découcher` : ''].filter(Boolean).join(', ')}), ce qui ne laisse aucune marge en cas de retard.`;
    }
    P.push(t);
    // points à corriger
    const cd = A.viol.filter(a => a.rule === 'Consecutive duty days'), fr = A.viol.filter(a => a.rule === 'Friday off'), other = A.viol.filter(a => a.rule !== 'Consecutive duty days' && a.rule !== 'Friday off');
    const g = {}; cd.forEach(a => (g[a.crewId] = g[a.crewId] || []).push(a));
    if (A.viol.length) {
      const parts = [];
      const nb = Object.keys(g).length;
      if (nb) parts.push(`${nb > 1 ? `${nb} pilotes ne respectent pas` : '1 pilote ne respecte pas'} la règle des jours de service consécutifs (${S.maxConsecDutyDays} jours suivis d'un RLH, ou ${S.maxConsecDutyDays + 1} jours suivis de ${S.restAfterExtended || 2} RLH) : ${etList(Object.entries(g).map(([id, L]) => `${le(crew(id))} (${L.map(a => `${a.fr ? a.fr.replace(/ \(.*\)$/, '') : +a.msg.match(/^\d+/)[0] + ' jours'} à compter du ${dFr(a.day)}`).join(' ; ')})`))}`);
      if (fr.length) parts.push(`${etList(fr.map(a => le(crew(a.crewId))))} ne ${fr.length > 1 ? 'bénéficient' : 'bénéficie'} d'aucun vendredi de repos sur la période`);
      if (other.length) parts.push(`${plFr(other.length, 'autre point concerne', 'autres points concernent')} : ${etList([...new Set(other.map(a => (REGLE[a.rule] || a.rule).toLowerCase()))])}`);
      P.push(`${A.viol.length > 1 ? `${A.viol.length} points nécessitent` : 'Un point nécessite'} une correction avant la validation définitive du programme. ${parts.map(x => x[0].toUpperCase() + x.slice(1)).join('. ')}.`);
    } else P.push(`Aucun dépassement des limitations de temps de vol et de service n'a été relevé.`);
    // réserves
    const sby = A.sum(cs, 'sby'), fl = A.sum(cs, 'flightDuties');
    P.push(`${plFr(sby, 'réserve est programmée', 'réserves sont programmées')}, soit environ ${Math.round(sby / Math.max(1, fl + sby) * 100)} % de l'ensemble des services de vol et de réserve.`);
    // formation
    const tr = A.tr, busyI = [...A.instr].sort((a, b) => (b.simi + b.fi) - (a.simi + a.fi))[0];
    if (TRN.length) {
      const bad = tr.simBad.map(x => `le ${dFr(x.day)} à ${heureFr(x.start)}, ${anomFr(x.issues[0])}${x.trainees.length && !x.instructors.length ? ` (${etList(x.trainees.map(y => who(crew(y.id))))})` : x.instructors.length && !x.trainees.length ? ` (${etList(x.instructors.map(y => who(crew(y.id))))})` : ''}`);
      P.push(`Sur le plan de la formation, la période comprend ${plFr(tr.sim, 'séance de simulateur', 'séances de simulateur')}, dont ${tr.simOk} ${tr.simOk > 1 ? 'complètes' : 'complète'} (un instructeur ${S.instructorRole} et deux stagiaires), ${plFr(Math.round(tr.fltI), 'vol de contrôle', 'vols de contrôle')} et ${plFr(tr.gnd, 'journée de formation au sol', 'journées de formation au sol')}${tr.trainees ? ` ; ${plFr(tr.trainees, 'pilote est', 'pilotes sont')} en formation` : ''}.${bad.length ? ` ${bad.length > 1 ? `${bad.length} séances appellent` : 'Une séance appelle'} une vérification : ${bad.join(' ; ')}.` : ''}${busyI && (busyI.simi + busyI.fi) ? ` La charge d'instruction la plus importante revient ${au(busyI.c)} (${[busyI.simi ? plFr(busyI.simi, 'séance de simulateur', 'séances de simulateur') : '', busyI.fi ? plFr(busyI.fi, 'vol de contrôle', 'vols de contrôle') : ''].filter(Boolean).join(' et ')}).` : ''}`);
    }
    // entraînement en ligne (lettres L / S d'AIMS)
    if (A.LT && A.LT.trainees.length) {
      const ltd = iso => { const d = new Date(Date.parse(iso) + 36e5); return `${d.getUTCDate()}${d.getUTCDate() === 1 ? 'er' : ''} ${['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][d.getUTCMonth()]}`; };
      const items = A.LT.trainees.map(t => `${le(t.trainee)} (${plFr(t.sectors, 'étape', 'étapes')} à partir du ${ltd(t.start.start)}, ${t.instructors.length ? 'avec ' + etList(t.instructors.map(i => le(i))) : 'sans instructeur identifié'}${t.withSafety ? `, dont ${t.withSafety} avec pilote de sécurité` : ''}${t.reached ? ` ; ${A.LT.limit}e étape le ${ltd(t.reached.start)}` : ''})`);
      const conf = A.LT.trainees.filter(t => t.reached);
      P.push(`L'entraînement en ligne concerne ${etList(items)}.${conf.length ? ` ${conf.length > 1 ? 'Ces stagiaires atteignant' : 'Ce stagiaire atteignant'} ${A.LT.limit} étapes, la décision de l'instructeur sur le maintien du pilote de sécurité sera demandée.` : ''}${A.LT.issues.length ? ` Le contrôle croisé des lettres d'entraînement relève ${plFr(A.LT.issues.length, 'point', 'points')} à vérifier : ${A.LT.issues.map(x => x.fr || x.t).join(' ; ')}.` : ''}`);
    }
    // mises à jour
    const hist = history, sw = swapsList.filter(x => x.status === 'approved');
    if (hist.length > 1 || sw.length) P.push(`Le programme a fait l'objet de ${plFr(hist.length, 'mise à jour', 'mises à jour')}${sw.length ? `, dont ${plFr(sw.length, 'permutation approuvée', 'permutations approuvées')}` : ''}${hist.some(h => h.override) ? ' ; certaines permutations ont été approuvées par dérogation et doivent être revues' : ''}.`);
    // actions demandées
    const act = [];
    Object.entries(g).forEach(([id, L]) => act.push(`Accorder un jour de repos ${au(crew(id))} dans ${L.length > 1 ? 'chacune des séquences débutant le ' + etList(L.map(a => dFr(a.day))) : 'la séquence débutant le ' + dFr(L[0].day)}.`));
    fr.forEach(a => act.push(`Programmer un vendredi de repos pour ${le(crew(a.crewId))}.`));
    if (rl.length) act.push(`Prévoir une marge sur les ${plFr(rl.length, 'repos situé', 'repos situés')} exactement à la limite, dans la mesure où le programme le permet.`);
    if (tr.simBad.length) act.push(`Vérifier la composition ${tr.simBad.length > 1 ? 'des séances simulateur' : 'de la séance simulateur'} ${etList(tr.simBad.map(x => `du ${dFr(x.day)} à ${heureFr(x.start)} (${anomFr(x.issues[0])})`))}.`);
    other.forEach(a => act.push(`${who(crew(a.crewId))} : ${(REGLE[a.rule] || a.rule).toLowerCase()} le ${dFr(a.day)} - ${detailFr(a)}.`));
    return { P, act };
  }

  const reglesFr = () => `Règles appliquées : présentation ${S.reportMin} min avant le départ et fin de service ${S.postMin} min après l'arrivée ; repos minimum de ${S.restBaseH} h à ${S.base} et de ${S.restAwayH} h hors base ; ${S.maxConsecDutyDays} jours de service consécutifs (réserves et formation comprises) suivis d'au moins un RLH, ou ${S.maxConsecDutyDays + 1} jours suivis de ${S.restAfterExtended || 2} RLH ; au moins ${S.minFridaysOff} vendredi de repos ; temps de service limité à ${S.duty7MaxH} h sur 7 jours et ${S.duty28MaxH} h sur 28 jours ; heures bloc limitées à ${S.block28MaxH} h sur 28 jours ; les jours TEMP, CA (congé), CM (maladie) et INPV (indisponibilité) sont comptés comme jours non travaillés ; les pilotes en ${(S.noCallCodes || ['ROFF']).join(', ')} (commandants de bord comme officiers pilotes de ligne) ne peuvent pas être appelés.${R.timesAreDuty ? ` Les horaires de la mise à jour étant des horaires de service (présentation et fin de service), les heures de départ et d'arrivée en ont été déduites.` : ''}`;

  async function auditPdf(A, M, T, opts = {}) {
    const jsPDF = await loadPdf();
    // Domestic Airlines colours: green for headings, red for accents
    const NAVY = BRAND.green, GREEN = BRAND.red, INK = [28, 30, 36], GREY = [110, 116, 128];
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, H = 297, L = 20, RM = 190, TW = RM - L;
    const st = A.st;
    const logo = await loadLogo();
    if (logo) doc.addImage(logo, 'PNG', L, 8, 66, 11.45);
    else { doc.setTextColor(...NAVY); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text('DOMESTIC AIRLINES', L, 15); }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text('NOTE INTERNE', RM, 12.5, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...GREY); doc.text(pdfTxt('Opérations aériennes  -  Secteur Q400'), RM, 18, { align: 'right' });
    doc.setFillColor(...NAVY); doc.rect(L, 23, TW, 0.9, 'F'); doc.setFillColor(...GREEN); doc.rect(L, 24.3, TW, 0.35, 'F');
    let y = 40;
    const today = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    const field = (lab, val, x, yy, lw = 24) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(8.6); doc.setTextColor(...NAVY); doc.text(pdfTxt(lab), x, yy); doc.setFont('times', 'normal'); doc.setFontSize(11); doc.setTextColor(...INK); doc.text(pdfTxt(val), x + lw, yy); };
    field('Destinataire', M.to, L, y); field('Date', `Alger, le ${today}`, 122, y, 12); y += 6.5;
    field('Expéditeur', M.from, L, y); field('Réf.', M.ref, 122, y, 12); y += 6.5;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.6); doc.setTextColor(...NAVY); doc.text('Objet', L, y);
    doc.setFont('times', 'bold'); doc.setFontSize(11.5); doc.setTextColor(...INK); doc.text(pdfTxt(`Analyse du programme des équipages Q400 - ${periodeFr()}`), L + 24, y);
    y += 4; doc.setDrawColor(...GREEN); doc.setLineWidth(0.5); doc.line(L, y, RM, y); y += 9;
    const para = (txt, opt = {}) => {
      doc.setFont('times', opt.bold ? 'bold' : (opt.italic ? 'italic' : 'normal')); doc.setFontSize(opt.size || 10.8); doc.setTextColor(...(opt.color || INK));
      const lines = doc.splitTextToSize(pdfTxt(txt), opt.w || TW);
      lines.forEach(ln => { if (y > H - 22) { doc.addPage(); y = 22; } doc.text(ln, opt.x || L, y); y += opt.lh || 4.95; });
      y += opt.after == null ? 2.3 : opt.after;
    };
    const head = txt => { if (y > H - 35) { doc.addPage(); y = 22; } y += 1.5; doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text(pdfTxt(txt), L, y); y += 6; };
    para(`${M.to},`);
    T.P.forEach(p => para(p));
    if (T.act.length) { head('Actions demandées'); T.act.forEach(a => { if (y > H - 22) { doc.addPage(); y = 22; } doc.setFillColor(...GREEN); doc.circle(L + 1.5, y - 1.3, 0.8, 'F'); para(a, { x: L + 5, w: TW - 5, after: 1 }); }); y += 2; }
    if ((M.remarks || '').trim()) { head('Observations'); para(M.remarks); }
    if (y > H - 58) { doc.addPage(); y = 24; }
    const short = opts.mode === 'short';
    para(short ? "Je reste à votre disposition pour tout complément d'information, ainsi que pour la transmission du détail chiffré." : "Les éléments chiffrés détaillés figurent en annexe. Je reste à votre disposition pour tout complément d'information.");
    para(`Veuillez agréer, ${M.to}, l'expression de mes salutations distinguées.`, { after: 6 });
    doc.setFont('times', 'italic'); doc.setFontSize(10.5); doc.setTextColor(...GREY); doc.text('Le Chef Secteur Q400', 125, y); y += 16;
    doc.setDrawColor(160); doc.setLineWidth(0.3); doc.line(125, y - 4, 185, y - 4);
    if (!/^chef secteur q400$/i.test(M.from.trim())) { doc.setFont('times', 'bold'); doc.setFontSize(11); doc.setTextColor(...INK); doc.text(pdfTxt(M.from), 125, y + 1); }
    // annexes (expanded audit only)
    if (short) { y += 10; if (y > H - 30) { doc.addPage(); y = 22; } doc.setFont('helvetica', 'normal'); doc.setFontSize(7.3); doc.setTextColor(...GREY); doc.text(doc.splitTextToSize(pdfTxt(reglesFr()), TW), L, y); }
    else {
    const T2 = { theme: 'plain', styles: { font: 'helvetica', fontSize: 8.2, cellPadding: { top: 1.6, bottom: 1.6, left: 2, right: 2 }, textColor: INK, lineColor: [215, 222, 232], lineWidth: { bottom: 0.15 } }, headStyles: { textColor: NAVY, fontStyle: 'bold', lineWidth: { bottom: 0.5 }, lineColor: NAVY }, margin: { left: L, right: W - RM } };
    const sub = t => { if (y > H - 40) { doc.addPage(); y = 22; } doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text(pdfTxt(t), L, y); y += 3; };
    if (y < H - 110) { y += 18; doc.setDrawColor(...GREEN); doc.setLineWidth(0.3); doc.line(L, y - 8, RM, y - 8); } else { doc.addPage(); y = 22; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text('Annexes', L, y); doc.setFillColor(...GREEN); doc.rect(L, y + 2, 18, 0.9, 'F'); y += 8;
    const dec = v => v.toFixed(1).replace('.', ',');
    sub('A. Chiffres clés');
    doc.autoTable(Object.assign({}, T2, { startY: y, head: [['', 'Pilotes', 'Total bloc', 'Moyenne', 'Maximum', 'Minimum', 'Jours service (moy.)', 'Jours repos (moy.)'].map(pdfTxt)],
      body: [['Commandants de bord', A.cp], ['Officiers pilotes de ligne', A.fo], ['Ensemble', A.cs]].map(([l, Ls]) => { const b = Ls.map(c => st[c.id].blockMin); return [l, Ls.length, hB(A.sum(Ls, 'blockMin')), hB(A.avg(Ls, 'blockMin')), hB(Math.max(...b)), hB(Math.min(...b)), dec(A.avg(Ls, 'dutyDays')), dec(A.avg(Ls, 'daysOff'))].map(pdfTxt); }) }));
    y = doc.lastAutoTable.finalY + 5;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...INK);
    doc.text(doc.splitTextToSize(pdfTxt(A.hours ? `Heures du secteur Q400 (vols appariés CDB / OPL) : ${hC(A.hours.sectorMin)}  -  dont heures des commandants de bord : ${hC(A.hours.cpMin)}  -  heures des officiers pilotes de ligne : ${hC(A.hours.foMin)}.` : 'Heures du secteur Q400 : non communiquées dans la mise à jour reçue.'), TW), L, y);
    y += 9;
    sub('B. Points à corriger');
    doc.autoTable(Object.assign({}, T2, { startY: y, head: [['Pilote', 'Date', 'Règle', 'Détail'].map(pdfTxt)],
      body: A.viol.length ? A.viol.map(a => [who(crew(a.crewId)), dCourt(a.day), REGLE[a.rule] || a.rule, detailFr(a) + '\n' + calcFr(a.calc)].map(pdfTxt)) : [['Néant', '', '', ''].map(pdfTxt)], columnStyles: { 3: { cellWidth: 88 } } }));
    y = doc.lastAutoTable.finalY + 9;
    sub('C. Points de vigilance (à la limite ou proches de la limite)');
    doc.autoTable(Object.assign({}, T2, { startY: y, head: [['Pilote', 'Date', 'Règle', 'Niveau', 'Détail'].map(pdfTxt)],
      body: A.watch.length ? A.watch.map(a => [who(crew(a.crewId)), dCourt(a.day), REGLE[a.rule] || a.rule, a.sev === 'AT LIMIT' ? 'À la limite' : 'Proche', detailFr(a)].map(pdfTxt)) : [['Néant', '', '', '', ''].map(pdfTxt)], columnStyles: { 4: { cellWidth: 78 } } }));
    y = doc.lastAutoTable.finalY + 9;
    sub(`D. Activité des instructeurs ${S.instructorRole}`);
    doc.autoTable(Object.assign({}, T2, { startY: y, head: [['Instructeur', 'Séances simulateur', 'Vols de contrôle', 'Jours sol', 'Bloc'].map(pdfTxt)], body: A.instr.map(x => [who(x.c), x.simi, x.fi, x.gnd, hC(x.blk)]) }));
    y = doc.lastAutoTable.finalY + 9;
    sub('E. Séances simulateur');
    doc.autoTable(Object.assign({}, T2, { startY: y, head: [['Date', 'Horaire (UTC)', 'Instructeur', 'Stagiaires', 'Équipage', 'Statut'].map(pdfTxt)],
      body: SIMS.length ? SIMS.map(x => [dCourt(x.day), `${hrC(x.start)}-${hrC(x.end)}`, x.instructors.map(q => who(crew(q.id))).join(', ') || '-', x.trainees.map(q => who(crew(q.id))).join(', ') || '-', EQUIP[x.crewType] || x.crewType, x.complete ? 'Complète' : x.issues.map(anomFr).join(', ')].map(pdfTxt)) : [['Néant', '', '', '', '', ''].map(pdfTxt)],
      didParseCell: h => { if (h.section === 'body' && h.column.index === 5 && h.cell.raw !== pdfTxt('Complète')) h.cell.styles.textColor = [190, 40, 40]; } }));
    y = doc.lastAutoTable.finalY + 9;
    sub('F. Entraînement en ligne');
    { const rows = []; for (const t of (A.LT ? A.LT.trainees : [])) for (const x of t.sessions) rows.push([who(t.trainee), dCourt(x.day), `${x.flt} ${x.route.join('-')}`, x.sectors, x.total, x.instructor ? who(x.instructor) : 'aucun', x.safety.length ? who(x.safety[0]) : '-', t.reached === x ? `${A.LT.limit}e étape` : '']);
      doc.autoTable(Object.assign({}, T2, { startY: y, head: [['Stagiaire', 'Date', 'Vol', 'Étapes', 'Cumul', 'Instructeur', 'Pilote de sécurité', 'Point'].map(pdfTxt)],
        body: rows.length ? rows.map(r => r.map(v => pdfTxt(String(v)))) : [['Néant', '', '', '', '', '', '', ''].map(pdfTxt)],
        didParseCell: h => { if (h.section === 'body' && ((h.column.index === 5 && h.cell.raw === 'aucun') || (h.column.index === 7 && h.cell.raw))) { h.cell.styles.textColor = [190, 40, 40]; h.cell.styles.fontStyle = 'bold'; } } }));
      y = doc.lastAutoTable.finalY + 9; }
    sub('G. Détail par pilote');
    doc.autoTable(Object.assign({}, T2, { startY: y, head: [['Pilote', 'Matricule', 'Bloc', 'Service', 'Vols', 'Jours service', 'Jours repos', 'Ven. repos', 'Réserves', 'SIM', 'Points'].map(pdfTxt)],
      body: A.cs.map(c => { const s = st[c.id], nv = A.viol.filter(a => a.crewId === c.id).length; return [who(c) + (isInstr(c.id) ? ' (' + S.instructorRole + ')' : ''), c.id, hB(s.blockMin), hC(s.dutyMin), s.flightDuties, s.dutyDays, s.daysOff, s.fridaysOff.length, s.sby, s.sim, nv || '-'].map(pdfTxt); }),
      styles: Object.assign({}, T2.styles, { fontSize: 7.6 }),
      didParseCell: h => { if (h.section === 'body' && h.column.index === 10 && h.cell.raw !== '-') { h.cell.styles.textColor = [190, 40, 40]; h.cell.styles.fontStyle = 'bold'; } } }));
    y = doc.lastAutoTable.finalY + 6;
    if (y > H - 25) { doc.addPage(); y = 22; }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.3); doc.setTextColor(...GREY);
    doc.text(doc.splitTextToSize(pdfTxt(reglesFr()), TW), L, y);
    }
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setDrawColor(...GREEN); doc.setLineWidth(0.3); doc.line(L, H - 12, RM, H - 12); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...GREY); doc.text(pdfTxt(`${COMPANY}  -  Secteur Q400  -  ${M.ref}`), L, H - 7.5); doc.text(`${i} / ${n}`, RM, H - 7.5, { align: 'right' }); }
    const name = `Note_Programme_Q400_${R.period.from.slice(0, 7)}_${short ? 'courte' : 'complete'}_${(M.ref || '').replace(/[^A-Za-z0-9]+/g, '-')}.pdf`;
    doc.setProperties({ title: `Note programme Q400 ${R.period.from.slice(0, 7)}`, author: `${COMPANY} - Chef Secteur Q400`, creator: 'Chef Secteur Q400' });
    if (opts.download !== false) {
      // downloaded as a file (no web link), so it can be forwarded from the phone as a PDF
      try { const u = URL.createObjectURL(doc.output('blob')), l = document.createElement('a'); l.href = u; l.download = name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 10000); toast('PDF téléchargé'); }
      catch (e) { toast('Téléchargement impossible sur cet appareil.'); }
    }
    return { name, dataUri: doc.output('datauristring') };
  }


  return { auditData, memoText, memoState, auditPdf, pilotPdf, pilotsPdf, scheduleRows, who, dFr, dCourt, hFr, heureFr, periodeFr, REGLE, EQUIP, anomFr, detailFr, calcFr, reglesFr };
}
