'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import FTL from '@/lib/rules';
import Store from '@/lib/store';
import { makeFmt, BASE } from '@/lib/fmt';
import { toFlightTimes } from '@/lib/parser';
import { SECTOR_TYPE, transitFor, q400Only } from '@/lib/transit';
import { idbGet, idbSet, idbDel } from '@/lib/idb';
const REMEMBER = 'q400.remember';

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
  const [checking, setChecking] = useState(true);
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
    // remembered on this device: the password is asked once, not at each visit.
    // Only a marker of the encrypted file is kept; if the password changes, the marker no longer matches and it is asked again.
    let mark = null; try { mark = localStorage.getItem(REMEMBER); } catch (e) {}
    if (mark) idbGet('sample').then(d => { if (d) { setSample(d); setUnlocked(true); } setChecking(false); }); else setChecking(false);
    fetch(`${BASE}/roster.enc.json`, { cache: 'no-store' }).then(r => r.json()).then(j => {
      encRef.current = j;
      if (mark && mark !== j.iv) { try { localStorage.removeItem(REMEMBER); } catch (e) {} idbDel('sample'); setUnlocked(false); setSample(null); }
    }).catch(() => {});
    const on = () => setOnline(navigator.onLine);
    on(); addEventListener('online', on); addEventListener('offline', on);
    // ask the browser to keep the roster, audits and offline copy (not cleared when the phone needs space)
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch (e) {}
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
    await idbSet('sample', data);
    try { localStorage.setItem(REMEMBER, E.iv); } catch (e) {}
    setSample(data); setUnlocked(true);
  }, []);
  const lock = useCallback(async () => {
    try { localStorage.removeItem(REMEMBER); sessionStorage.removeItem('q400.unlocked'); } catch (e) {}
    await idbDel('sample'); setSample(null); setUnlocked(false);
  }, []);

  // ---- derived data, computed once per change (fast page switches) ----
  const value = useMemo(() => {
    if (!unlocked) return { unlocked, checking, unlock, online, toast, ask };
    const S = Store.settings();
    const R0 = toFlightTimes(Store.roster(sample), S);
    // crew in transit (sector change) also for a roster read before this feature existed
    const R = R0.crews.some(c => c.type && c.type !== SECTOR_TYPE && !c.transit) ? { ...R0, crews: R0.crews.map(c => c.transit || !c.type || c.type === SECTOR_TYPE ? c : { ...c, transit: transitFor(c.type) }) } : R0;
    const base = { unlocked, unlock, lock, online, toast, ask, refresh, setDrawer, R, S, Store, sample };
    if (!R) return base;
    const PREV = toFlightTimes(Store.previous(R), S);
    const EV = FTL.evaluateWithHistory(R, PREV, S);
    const monthKeys = Store.monthKeys();
    const PAIRS = FTL.pairings(q400Only(R));   // rotations and Today's flights: Q400 flights only
    const PAIRIDX = new Map(PAIRS.map(p => [p.key, p]));
    const ALIDX = {};
    // roster colours and "only pilots with alerts" follow violations only (rules respected are not flagged)
    for (const a of EV.alerts.filter(x => x.sev === 'VIOLATION')) { (ALIDX[a.crewId] = ALIDX[a.crewId] || {}); (ALIDX[a.crewId][a.day] = ALIDX[a.crewId][a.day] || []).push(a); }
    const TRN = FTL.training(R, S);
    const SIMS = FTL.simSessions(R, S);
    const crewMap = new Map(R.crews.map(c => [c.id, c]));
    const isInstr = id => (S.instructorIds || []).includes(id);
    return { ...base, EV, PREV, monthKeys, PAIRS, PAIRIDX, ALIDX, TRN, SIMS, F: makeFmt(R, S), crew: id => crewMap.get(id), isInstr, swaps: Store.swaps(), history: Store.history() };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unlocked, checking, sample, rev, online, unlock, lock, toast, ask, refresh]);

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
