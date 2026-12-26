/* Local persistence (browser localStorage), one roster per calendar month.
   Replace with an API client for multi-user use. */
import FTL from './rules';
import { monthKey, prevKey } from './months';

const K = { audits: 'q400.audits', months: 'q400.months', active: 'q400.active', roster: 'q400.roster', settings: 'q400.settings', history: 'q400.history', swaps: 'q400.swaps' };
const mem = {};
const get = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return k in mem ? mem[k] : d; } };
const set = (k, v) => { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* quota / private mode */ } };
export const uid = () => Math.random().toString(36).slice(2, 9);

function months() {
  let m = get(K.months, null);
  if (!m) {   // migrate the single roster of earlier versions
    const old = get(K.roster, null);
    m = old ? { [monthKey(old.period.from)]: old } : {};
    if (old) { set(K.months, m); set(K.active, monthKey(old.period.from)); }
  }
  return m;
}

export const Store = {
  months,
  monthKeys: () => Object.keys(months()).sort(),
  active: () => get(K.active, null),
  setActive: key => set(K.active, key),
  /* roster of the active month (or the sample when nothing is stored) */
  roster(fallback) {
    const m = months(), keys = Object.keys(m).sort();
    if (!keys.length) return fallback || null;
    const a = get(K.active, null);
    return m[a] || m[keys[keys.length - 1]];
  },
  previous(r) { if (!r) return null; return months()[prevKey(monthKey(r.period.from))] || null; },
  saveRoster(r) { const m = months(); m[monthKey(r.period.from)] = r; set(K.months, m); },
  saveMonths(m) { set(K.months, m); },
  settings() {
    const saved = get(K.settings, {}), s = Object.assign({}, FTL.DEFAULTS, saved);
    if ((saved.settingsV || 1) < 2) {   // v2: TEMP is a day off
      s.offCodes = [...new Set([...(s.offCodes || []), 'TEMP'])];
      s.neutralCodes = (s.neutralCodes || []).filter(c => c !== 'TEMP');
    }
    return s;
  },
  saveSettings: s => set(K.settings, Object.assign({}, s, { settingsV: 2 })),
  history: () => get(K.history, []),
  saveHistory: h => set(K.history, h),
  addHistory(entry) {
    const h = Store.history();
    h.unshift(Object.assign({ id: uid(), at: new Date().toISOString() }, entry));
    h.forEach((x, i) => { if (i >= 6) delete x.snapshot; });   // keep undo data for the last 6 updates
    set(K.history, h.slice(0, 120));
  },
  acknowledge(id) { const h = Store.history(); const e = h.find(x => x.id === id); if (e) { e.ack = new Date().toISOString(); set(K.history, h); } },
  swaps: () => get(K.swaps, []),
  saveSwaps: s => set(K.swaps, s),
  /* New PDF = fresh start: the old roster, months, swap requests and log are erased.
     Settings (limits, codes, TRI/TRE list, memo sender) are kept; the memo reference and remarks restart. */
  replaceAll(r, entry) {
    const key = monthKey(r.period.from);
    set(K.months, { [key]: r }); set(K.active, key); set(K.swaps, []);
    set(K.history, [Object.assign({ id: uid(), at: new Date().toISOString(), type: 'import', ack: new Date().toISOString() }, entry)]);
    try { localStorage.removeItem(K.roster); } catch (e) {}
    const st = get(K.settings, {});
    if (st.memo) { delete st.memo.ref; st.memo.remarks = ''; set(K.settings, st); }
  },
  /* Archive of generated audits (PDF kept for the last 10; survives new uploads) */
  audits: () => get(K.audits, []),
  addAudit(a) {
    const list = [Object.assign({ id: uid(), at: new Date().toISOString() }, a), ...Store.audits()];
    list.forEach((x, i) => { if (i >= 10) delete x.pdf; });
    for (let n = list.length; n > 0; n--) {   // drop the oldest PDFs if the browser storage is full
      try { localStorage.setItem(K.audits, JSON.stringify(list.slice(0, 40))); mem[K.audits] = list.slice(0, 40); return; }
      catch (e) { const last = [...list].reverse().find(x => x.pdf); if (!last) break; delete last.pdf; }
    }
    mem[K.audits] = list.slice(0, 40);
  },
  deleteAudit(id) { set(K.audits, Store.audits().filter(x => x.id !== id)); },
  deleteMonth(key) { const m = months(); delete m[key]; set(K.months, m); if (get(K.active, null) === key) set(K.active, Object.keys(m).sort().pop() || null); },
  exportAll: () => ({ months: months(), active: get(K.active, null), settings: get(K.settings, {}), history: Store.history(), swaps: Store.swaps(), exported: new Date().toISOString() }),
  importAll(o) {
    if (o.months) set(K.months, o.months); else if (o.roster) set(K.months, { [monthKey(o.roster.period.from)]: o.roster });
    if (o.active) set(K.active, o.active);
    if (o.settings) set(K.settings, o.settings); if (o.history) set(K.history, o.history); if (o.swaps) set(K.swaps, o.swaps);
  },
  reset() { Object.values(K).forEach(k => { delete mem[k]; try { localStorage.removeItem(k); } catch (e) {} }); }
};
export default Store;
