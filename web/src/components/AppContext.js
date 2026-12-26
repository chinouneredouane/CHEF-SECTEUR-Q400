'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import FTL from '@/lib/rules';
import Store from '@/lib/store';
import { makeFmt, BASE } from '@/lib/fmt';
import { toFlightTimes } from '@/lib/parser';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const b64 = s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));
async function decrypt(E, pw) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(E.salt), iterations: E.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(E.iv) }, key, b64(E.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}

export function AppProvider({ children }) {
  const [unlocked, setUnlocked] = useState(false);
  const [sample, setSample] = useState(null);
  const [rev, setRev] = useState(0);
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const [drawer, setDrawer] = useState(null);
  const [online, setOnline] = useState(true);
  const encRef = useRef(null);

  const refresh = useCallback(() => setRev(r => r + 1), []);
  const toast = useCallback(msg => { const id = Math.random(); setToasts(t => [...t, { id, msg }]); setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 2800); }, []);
  const ask = useCallback((msg, ok = 'Confirm') => new Promise(res => setDialog({ msg, ok, res })), []);

  useEffect(() => {
    Store.migrate();
    // stay unlocked until this browser tab is closed
    try { const keep = sessionStorage.getItem('q400.unlocked'); if (keep) { setSample(JSON.parse(keep)); setUnlocked(true); } } catch (e) {}
    fetch(`${BASE}/roster.enc.json`).then(r => r.json()).then(j => { encRef.current = j; }).catch(() => {});
    const on = () => setOnline(navigator.onLine);
    on(); addEventListener('online', on); addEventListener('offline', on);
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      // a new version was published: reload once so the latest app is used
      const hadController = !!navigator.serviceWorker.controller;
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
      navigator.serviceWorker.register(`${BASE}/sw.js`).then(reg => {
        reg.update().catch(() => {});
        if (!navigator.serviceWorker.controller) reg.addEventListener('updatefound', () => { const w = reg.installing; w && w.addEventListener('statechange', () => { if (w.state === 'activated') toast('Ready to use offline'); }); });
      }).catch(() => {});
    }
    return () => { removeEventListener('online', on); removeEventListener('offline', on); };
  }, [toast]);

  const unlock = useCallback(async pw => {
    let E = encRef.current;
    if (!E) { E = await fetch(`${BASE}/roster.enc.json`).then(r => r.json()); encRef.current = E; }
    const data = await decrypt(E, pw);
    try { sessionStorage.setItem('q400.unlocked', JSON.stringify(data)); } catch (e) {}
    setSample(data); setUnlocked(true);
  }, []);

  // ---- derived data, computed once per change (fast page switches) ----
  const value = useMemo(() => {
    if (!unlocked) return { unlocked, unlock, online, toast, ask };
    const S = Store.settings();
    const R = toFlightTimes(Store.roster(sample), S);
    const base = { unlocked, unlock, online, toast, ask, refresh, setDrawer, R, S, Store, sample };
    if (!R) return base;
    const PREV = toFlightTimes(Store.previous(R), S);
    const EV = FTL.evaluateWithHistory(R, PREV, S);
    const monthKeys = Store.monthKeys();
    const PAIRS = FTL.pairings(R);
    const PAIRIDX = new Map(PAIRS.map(p => [p.key, p]));
    const ALIDX = {};
    for (const a of EV.alerts) { (ALIDX[a.crewId] = ALIDX[a.crewId] || {}); (ALIDX[a.crewId][a.day] = ALIDX[a.crewId][a.day] || []).push(a); }
    const TRN = FTL.training(R, S);
    const SIMS = FTL.simSessions(R, S);
    const crewMap = new Map(R.crews.map(c => [c.id, c]));
    const isInstr = id => (S.instructorIds || []).includes(id);
    return { ...base, EV, PREV, monthKeys, PAIRS, PAIRIDX, ALIDX, TRN, SIMS, F: makeFmt(R, S), crew: id => crewMap.get(id), isInstr, swaps: Store.swaps(), history: Store.history() };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked, sample, rev, online, unlock, toast, ask, refresh]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts">{toasts.map(t => <div key={t.id} className="toast">{t.msg}</div>)}</div>
      {dialog && (
        <div className="modal" onClick={e => { if (e.target === e.currentTarget) { dialog.res(false); setDialog(null); } }}>
          <div className="box">
            <p style={{ whiteSpace: 'pre-line', margin: '0 0 16px' }}>{dialog.msg}</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => { dialog.res(false); setDialog(null); }}>Cancel</button>
              <button className="btn pri" autoFocus onClick={() => { dialog.res(true); setDialog(null); }}>{dialog.ok}</button>
            </div>
          </div>
        </div>
      )}
      <div className={`drawer ${drawer ? 'open' : ''}`} aria-hidden={!drawer}>
        {drawer && (<>
          <div className="hd"><div><h2>{drawer.title}</h2><div className="muted mono" style={{ fontSize: 12 }}>{drawer.sub}</div></div><button className="x" aria-label="Close" onClick={() => setDrawer(null)}>×</button></div>
          <div className="bd">{drawer.body}</div>
        </>)}
      </div>
    </Ctx.Provider>
  );
}
