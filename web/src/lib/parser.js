/* AIMS "Crew Schedule – Flight Details Narrow Format" PDF parser.
 * Works in the browser (window.AIMSParser) and in Node (module.exports).
 * Input: an array of pages, each { width, height, items:[{str, x, y, w}] } where
 * x,y are the PDF text origin (y measured from the bottom) and w the item width.
 * Output: a roster object (see README "Data model").
 */
import { annotateTransit } from './transit.js';
  const TIME = /^\d{1,2}:\d{2}$/;
  const FLT = /^\d{4}[A-Z]?$/;   // 1231D: AIMS suffix letter
  const APT = /^[A-Z]{3,4}$/;
  const HDR_DAY = /^([a-zéû]{3,4})(\d{2})$/i;
  const MONTHS = { jan: 0, fev: 1, 'fév': 1, feb: 1, mar: 2, avr: 3, apr: 3, mai: 4, may: 4, jun: 5, jui: 6, jul: 6, aou: 7, 'aoû': 7, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11, 'déc': 11 };
  const TIMED_CODES = ['SBY', 'SIM', 'SIMI', 'DA', 'DEP', 'RDV'];

  /* split pdf.js items into words with x0/x1/top, like pdfplumber.extract_words */
  function toWords(page) {
    const words = [];
    for (const it of page.items) {
      const s = it.str;
      if (!s || !s.trim()) continue;
      const n = s.length, cw = n ? it.w / n : 0;
      const re = /\S+/g; let m;
      while ((m = re.exec(s))) {
        words.push({
          text: m[0],
          x0: it.x + m.index * cw,
          x1: it.x + (m.index + m[0].length) * cw,
          top: page.height - it.y
        });
      }
    }
    return words;
  }

  function parsePeriod(allWords) {
    const t = allWords.map(w => w.text).join(' ');
    const m = t.match(/FROM\s*:?\s*(\d{2})\/(\d{2})\/(\d{4})\s+TO\s+(\d{2})\/(\d{2})\/(\d{4})/);
    if (!m) return null;
    const from = Date.UTC(+m[3], +m[2] - 1, +m[1]);
    const to = Date.UTC(+m[6], +m[5] - 1, +m[4]);
    return { from: new Date(from).toISOString().slice(0, 10), to: new Date(to).toISOString().slice(0, 10), days: Math.round((to - from) / 864e5) + 1 };
  }

  const mins = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };

  function parse(pages, opts = {}) {
    const pw = pages.map(toWords);
    const period = parsePeriod(pw[0] || []) || opts.period;
    if (!period) throw new Error('Could not read the schedule period ("FROM dd/mm/yyyy TO dd/mm/yyyy").');
    const t0 = Date.parse(period.from + 'T00:00:00Z');
    const header = (pw[0] || []).map(w => w.text).join(' ');
    const utc = /ALL\s+Times\s+in\s+UTC/i.test(header);
    // "ALL Times in LOCAL STATION": all Q400 stations are in Algeria (UTC+1, no summer time) -> stored as true UTC
    const local = !utc && /ALL\s+Times\s+in\s+LOCAL/i.test(header);
    const shift = local ? (opts.tzOffsetH ?? 1) * 36e5 : 0;
    const at = (d, hhmm) => new Date(t0 + d * 864e5 + mins(hhmm) * 6e4 - shift).toISOString();
    const crews = [];

    pw.forEach((ws, pi) => {
      const hdr = ws.filter(w => HDR_DAY.test(w.text) && w.top < 90).sort((a, b) => a.x0 - b.x0);
      if (!hdr.length) return;
      const hdrTop = Math.max(...hdr.map(w => w.top));
      const edges = hdr.map(w => w.x1 + 1.5);
      const firstCol = hdr[0].x0 - 6;
      const colOf = w => { for (let i = 0; i < edges.length; i++) if (w.x1 <= edges[i] + 0.5) return w.x1 > firstCol ? i : null; return null; };
      const starts = ws.filter(w => w.x0 < 25 && w.text === 'ALG' && w.top > hdrTop + 2).sort((a, b) => a.top - b.top);
      starts.forEach((s, si) => {
        const top = s.top - 8, bot = si + 1 < starts.length ? starts[si + 1].top - 8 : 1e9;
        const blk = ws.filter(w => w.top >= top && w.top < bot);
        // full-month layout: a BLOCK row (per-day block) at the bottom; daily-update layout: TAFB / DHDair / DHDgrd rows instead
        const blockRow = blk.find(w => w.text === 'BLOCK' && w.x0 < 25 && w.top > s.top + 30);
        const tafb = blk.find(w => /^(TAFB|DHDair|DHDgrd|CREDIT)$/.test(w.text) && w.x0 < 25 && w.top > s.top + 30);
        const cut = tafb ? (blockRow && blockRow.top > tafb.top ? null : tafb.top - 1) : null;
        const left = blk.filter(w => w.x1 < firstCol + 2).sort((a, b) => (Math.round(a.top) - Math.round(b.top)) || (a.x0 - b.x0)).map(w => w.text).join(' ').replace(/_+/g, ' ');
        const m = left.match(/ALG\s+([A-Z][A-Z0-9]{2,3})\s+(CP|FO|CC|PU|ST|SP)\s+(.*?)\s+(\d{4,6})\s+BLOCK\s*>\s*([\d:]+)/);   // any fleet: DH8D Q400, DH8B Q200, B738…
        if (!m) return;
        const days = Array.from({ length: hdr.length }, () => []);
        blk.filter(w => w.x1 >= firstCol + 2).sort((a, b) => (Math.round(a.top) - Math.round(b.top)) || (a.x0 - b.x0)).forEach(w => {
          if (/^_+$/.test(w.text)) return;
          if (cut != null && w.top >= cut && !(blockRow && Math.abs(w.top - blockRow.top) < 2)) return;
          if (blockRow && w.top > blockRow.top + 2) return;   // CREDIT row and below
          const c = colOf(w); if (c == null) return;
          const isBlock = blockRow && Math.abs(w.top - blockRow.top) < 2;
          days[c].push(isBlock ? '§' + w.text : w.text);
        });
        const crew = buildCrew({ type: m[1], rank: m[2], name: m[3].trim(), id: m[4], aimsBlock: m[5], page: pi + 1 }, days, at);
        if (!blockRow) crew.noBlockRow = true;
        crews.push(crew);
      });
    });
    // daily-update layout (TAFB rows, no BLOCK row): no flight hours, and duty times (report → release) instead of STD → STA
    const daily = crews.length > 0 && crews.every(c => c.noBlockRow);
    crews.forEach(c => { delete c.noBlockRow; if (daily) c.acts.forEach(a => { a.block = 0; }); });
    // date and time the PDF was printed by AIMS ("sam. ,26 déc. 2026 ... Time : 18:29")
    const im = header.match(/,\s*(\d{1,2})\s+([a-zéûô]{3,5})\.?\s+(\d{4})/i), tm = header.match(/Time\s*:\s*(\d{1,2}:\d{2})/i);
    const MO = { janv: 1, jan: 1, 'févr': 2, fevr: 2, feb: 2, mars: 3, mar: 3, avr: 4, apr: 4, mai: 5, may: 5, juin: 6, jun: 6, juil: 7, jul: 7, 'août': 8, aout: 8, aug: 8, sept: 9, sep: 9, oct: 10, nov: 11, 'déc': 12, dec: 12 };
    const mo = im && MO[im[2].toLowerCase()];
    const issuedAt = mo ? `${im[3]}-${String(mo).padStart(2, '0')}-${im[1].padStart(2, '0')}T${(tm ? tm[1] : '00:00').padStart(5, '0')}` : null;
    // "rpt times included": printed times are report → release (duty), not STD → STA
    const dutyTimes = /rpt\s+times\s+included/i.test(header) || daily;
    // pilots of another fleet (DH8B Q200, B738…) or listed under two fleets: crew in transit (DT400, DT738)
    crews.splice(0, crews.length, ...annotateTransit(crews));
    return { source: opts.source || 'AIMS PDF', importedAt: new Date().toISOString(), period, timesUTC: true, timesBasis: utc ? 'UTC' : local ? 'LOCAL' : 'UTC?', crews,
      layout: daily ? 'daily' : 'month', blockMissing: daily, timesAreDuty: dutyTimes, issuedAt,
      issued: issuedAt ? `${im[1]} ${im[2]} ${im[3]}${tm ? ' ' + tm[1] : ''}` : null };
  }

  /* Duty times (report → release) to flight times (STD → STA), so the FTL rules can add report/release as usual. */
  export function toFlightTimes(R, S) {
    if (!R || !R.timesAreDuty || R._flightTimes) return R;
    const sh = (iso, m) => iso && new Date(Date.parse(iso) + m * 6e4).toISOString();
    return { ...R, _flightTimes: true, crews: R.crews.map(c => ({ ...c, acts: c.acts.map(a => a.kind !== 'FLT' ? a :
      { ...a, start: sh(a.start, S.reportMin), end: a.end && sh(a.end, -(a.dh ? S.dhPostMin : S.postMin)) }) })) };
  }

  function buildCrew(info, days, at) {
    const acts = [], codes = [];
    let open = null, carryIn = null;
    days.forEach((raw, d) => {
      const blk = raw.filter(t => t[0] === '§').map(t => mins(t.slice(1))).reduce((a, b) => a + b, 0);
      let toks = raw.filter(t => t[0] !== '§' && !/^(Total|Crew|Schedule|Reported:)$/.test(t));
      if (d === days.length - 1) toks = toks.filter(t => !/^\d{2}$/.test(t));
      const dayCodes = [];
      // the arrival of a duty that started the day before (or last month) is printed first: stations + end time [+ "/"]
      const arrival = (cont) => {
        const ti = toks.findIndex(t => TIME.test(t));
        if (ti < 0) return false;
        const head = toks.slice(0, ti + 1); let rest = toks.slice(ti + 1);
        if (head.some(t => FLT.test(t))) return false;
        if (rest[0] === '/') rest = rest.slice(1);
        cont(head.filter(t => APT.test(t)), at(d, head[ti]));
        toks = rest; return true;
      };
      if (open && toks.length && !FLT.test(toks[0]) && !TIMED_CODES.includes(toks[0])) {
        const o = open; open = null;
        if (arrival((route, end) => { o.route.push(...route); o.end = end; o.block += blk; o.spanDays.push(d); })) dayCodes.push('>');
        else { o.route.push(...toks.filter(t => APT.test(t))); o.block += blk; o.spanDays.push(d); toks = []; dayCodes.push('>'); }
      } else if (d === 0 && !TIMED_CODES.includes(toks[0]) && APT.test(toks[0] || '') && (APT.test(toks[1] || '') || TIME.test(toks[1] || ''))) {
        if (arrival((route, end) => { carryIn = { route, end, block: blk }; })) dayCodes.push('>');
      }
      let mark = null;
      if (/^[ICLESicles]$/.test(toks[0]) && toks.length > 1) { mark = toks[0]; toks = toks.slice(1); }
      const own = toks.length > 1 && toks.includes('OWN');
      if (own) toks = toks.filter(t => t !== 'OWN');
      if (toks.length === 1 && toks[0] === '/') toks = [];
      const times = toks.filter(t => TIME.test(t));
      if (!toks.length) { codes.push(dayCodes.length ? dayCodes[0] : (raw.includes('/') ? '/' : '')); return; }
      if (FLT.test(toks[0])) {
        const a = { kind: 'FLT', flt: toks[0], day: d, start: at(d, times[0]), end: times.length > 1 ? at(d, times[times.length - 1]) : null,
          route: toks.filter(t => APT.test(t)), dh: toks.includes('*'), block: dayCodes.length ? 0 : blk, mark, own, spanDays: [d] };
        if (a.end && Date.parse(a.end) <= Date.parse(a.start)) a.end = new Date(Date.parse(a.end) + 864e5).toISOString();
        open = a.end ? null : a;
        acts.push(a); codes.push(toks[0]); return;
      }
      if (TIMED_CODES.includes(toks[0]) && times.length >= 2) {
        let s = at(d, times[0]), e = at(d, times[times.length - 1]);
        if (e <= s) e = new Date(Date.parse(e) + 864e5).toISOString();
        acts.push({ kind: toks[0], day: d, start: s, end: e, route: [], dh: false, block: 0, mark, own, spanDays: [d] });
        codes.push(toks[0]); return;
      }
      codes.push(toks[0] && !TIME.test(toks[0]) && !APT.test(toks[1] || 'x') ? toks.filter(t => !TIME.test(t)).join(' ') : toks.join(' '));
    });
    return carryIn ? { ...info, codes, acts, carryIn } : { ...info, codes, acts };
  }

  /* Browser helper: File -> roster using global pdfjsLib */
  /* Browser: File -> roster. pdf.js is loaded on demand (code-split). */
  async function parseFile(file, workerSrc) {
    const pdfjsLib = await import('pdfjs-dist/build/pdf');
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;
    const buf = await file.arrayBuffer();
    return parseBuffer(buf, pdfjsLib, file.name);
  }
  async function parseBuffer(buf, pdfjsLib, source) {
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i);
      const vp = p.getViewport({ scale: 1 });
      const tc = await p.getTextContent();
      pages.push({ width: vp.width, height: vp.height, items: tc.items.map(it => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width })) });
    }
    return parse(pages, { source });
  }

  export const AIMSParser = { parse, parseFile, parseBuffer, toWords };
  export default AIMSParser;
