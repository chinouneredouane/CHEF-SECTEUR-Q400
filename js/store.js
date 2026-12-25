/* Local persistence (browser localStorage). Replace with an API client for multi-user use. */
(function (root) {
  'use strict';
  const K = { roster: 'q400.roster', settings: 'q400.settings', history: 'q400.history', swaps: 'q400.swaps' };
  const mem = {};
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return k in mem ? mem[k] : d; } };
  const set = (k, v) => { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* quota or private mode: keep in memory */ } };
  const uid = () => Math.random().toString(36).slice(2, 9);

  const Store = {
    roster() { return get(K.roster, null) || root.SAMPLE_ROSTER || null; },
    saveRoster(r) { set(K.roster, r); },
    settings() {
      const saved = get(K.settings, {}), s = Object.assign({}, root.FTL.DEFAULTS, saved);
      if ((saved.settingsV || 1) < 2) {   // v2: TEMP is a day off
        s.offCodes = [...new Set([...(s.offCodes || []), 'TEMP'])];
        s.neutralCodes = (s.neutralCodes || []).filter(c => c !== 'TEMP');
      }
      return s;
    },
    saveSettings(s) { set(K.settings, Object.assign({}, s, { settingsV: 2 })); },
    history() { return get(K.history, []); },
    addHistory(entry) {
      const h = Store.history();
      h.unshift(Object.assign({ id: uid(), at: new Date().toISOString() }, entry));
      // keep full snapshots only for the 8 most recent versions
      h.forEach((x, i) => { if (i >= 8) delete x.snapshot; });
      set(K.history, h.slice(0, 60));
    },
    swaps() { return get(K.swaps, []); },
    saveSwaps(s) { set(K.swaps, s); },
    addSwap(s) { const all = Store.swaps(); all.unshift(Object.assign({ id: uid(), created: new Date().toISOString(), status: 'pending' }, s)); Store.saveSwaps(all); },
    exportAll() { return { roster: Store.roster(), settings: get(K.settings, {}), history: Store.history(), swaps: Store.swaps(), exported: new Date().toISOString() }; },
    importAll(o) { if (o.roster) set(K.roster, o.roster); if (o.settings) set(K.settings, o.settings); if (o.history) set(K.history, o.history); if (o.swaps) set(K.swaps, o.swaps); },
    /* New roster replaces everything that belonged to the old one. Settings are kept. */
    replaceRoster(r, source, summary) {
      set(K.roster, r);
      set(K.swaps, []);
      set(K.history, [{ id: uid(), at: new Date().toISOString(), type: 'import', source, changes: [], summary }]);
      const st = get(K.settings, {});
      if (st.memo) { delete st.memo.ref; set(K.settings, st); }
    },
    reset() { Object.values(K).forEach(k => { delete mem[k]; try { localStorage.removeItem(k); } catch (e) {} }); }
  };
  root.Store = Store;
})(window);
