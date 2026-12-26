/* AIMS "Crew Schedule – Flight Details Narrow Format" PDF parser.
 * Works in the browser (window.AIMSParser) and in Node (module.exports).
 * Input: an array of pages, each { width, height, items:[{str, x, y, w}] } where
 * x,y are the PDF text origin (y measured from the bottom) and w the item width.
 * Output: a roster object (see README "Data model").
 */
  const TIME = /^\d{1,2}:\d{2}$/;
  const FLT = /^\d{4}$/;
  const APT = /^[A-Z]{3,4}$/;
  const HDR_DAY = /^([a-zéû]{3,4})(\d{2})$/i;
  const MONTHS = { jan: 0, fev: 1, 'fév': 1, feb: 1, mar: 2, avr: 3, apr: 3, mai: 4, may: 4, jun: 5, jui: 6, jul: 6, aou: 7, 'aoû': 7, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11, 'déc': 11 };
  const TIMED_CODES = ['SBY', 'SIM', 'SIMI'];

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
    const at = (d, hhmm) => new Date(t0 + d * 864e5 + mins(hhmm) * 6e4).toISOString();
    const header = (pw[0] || []).map(w => w.text).join(' ');
    const utc = /ALL\s+Times\s+in\s+UTC/i.test(header);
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
        const blockRow = blk.find(w => w.text === 'BLOCK' && w.x0 < 25 && w.top > s.top + 30);
        const left = blk.filter(w => w.x1 < firstCol + 2).sort((a, b) => (Math.round(a.top) - Math.round(b.top)) || (a.x0 - b.x0)).map(w => w.text).join(' ').replace(/_+/g, ' ');
        const m = left.match(/ALG\s+(DH8\w)\s+(CP|FO|CC|PU|ST|SP)\s+(.*?)\s+(\d{4,6})\s+BLOCK\s*>\s*([\d:]+)/);
        if (!m) return;
        const days = Array.from({ length: hdr.length }, () => []);
        blk.filter(w => w.x1 >= firstCol + 2).sort((a, b) => (Math.round(a.top) - Math.round(b.top)) || (a.x0 - b.x0)).forEach(w => {
          if (/^_+$/.test(w.text)) return;
          const c = colOf(w); if (c == null) return;
          const isBlock = blockRow && Math.abs(w.top - blockRow.top) < 2;
          days[c].push(isBlock ? '§' + w.text : w.text);
        });
        crews.push(buildCrew({ type: m[1], rank: m[2], name: m[3].trim(), id: m[4], aimsBlock: m[5], page: pi + 1 }, days, at));
      });
    });
    return { source: opts.source || 'AIMS PDF', importedAt: new Date().toISOString(), period, timesUTC: utc, crews };
  }

  function buildCrew(info, days, at) {
    const acts = [], codes = [];
    let open = null, carryIn = null;
    days.forEach((raw, d) => {
      const blk = raw.filter(t => t[0] === '§').map(t => mins(t.slice(1))).reduce((a, b) => a + b, 0);
      let toks = raw.filter(t => t[0] !== '§' && !/^(Total|Crew|Schedule|Reported:)$/.test(t));
      if (d === days.length - 1) toks = toks.filter(t => !/^\d{2}$/.test(t));
      let mark = null;
      if (/^[ICLEicle]$/.test(toks[0]) && toks.length > 1) { mark = toks[0]; toks = toks.slice(1); }
      const own = toks.length > 1 && toks.includes('OWN');
      if (own) toks = toks.filter(t => t !== 'OWN');
      if (!toks.length) { codes.push(''); return; }
      if (toks.length === 1 && toks[0] === '/') { codes.push('/'); return; }
      if (open && !FLT.test(toks[0]) && !TIMED_CODES.includes(toks[0])) {
        const times = toks.filter(t => TIME.test(t));
        open.route.push(...toks.filter(t => APT.test(t)));
        if (times.length) open.end = at(d, times[times.length - 1]);
        open.block += blk; open.spanDays.push(d); open = null; codes.push('>'); return;
      }
      if (FLT.test(toks[0])) {
        const times = toks.filter(t => TIME.test(t));
        const a = { kind: 'FLT', flt: toks[0], day: d, start: at(d, times[0]), end: times.length > 1 ? at(d, times[times.length - 1]) : null,
          route: toks.filter(t => APT.test(t)), dh: toks.includes('*'), block: blk, mark, own, spanDays: [d] };
        if (!a.end) open = a; else open = null;
        acts.push(a); codes.push(toks[0]); return;
      }
      const times = toks.filter(t => TIME.test(t));
      if (TIMED_CODES.includes(toks[0]) && times.length === 2) {
        let s = at(d, times[0]), e = at(d, times[1]);
        if (e <= s) e = new Date(Date.parse(e) + 864e5).toISOString();
        acts.push({ kind: toks[0], day: d, start: s, end: e, route: [], dh: false, block: 0, mark, own, spanDays: [d] });
        codes.push(toks[0]); return;
      }
      // first day of the period: arrival of a duty that started in the previous month
      if (d === 0 && times.length && toks.some(t => APT.test(t))) {
        carryIn = { route: toks.filter(t => APT.test(t)), end: at(0, times[times.length - 1]), block: blk };
        codes.push('>'); return;
      }
      codes.push(toks.join(' '));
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
