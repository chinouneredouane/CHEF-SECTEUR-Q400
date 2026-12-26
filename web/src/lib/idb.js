/* Small IndexedDB key/value store for large files (audit PDFs). Much more space than localStorage on iPhone. */
const DB = 'q400cs', ST = 'files';
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') { rej(new Error('IndexedDB not available')); return; }
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(ST, mode); const s = t.objectStore(ST); const q = fn(s); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
export const idbSet = (k, v) => tx('readwrite', s => s.put(v, k)).catch(() => null);
export const idbGet = k => tx('readonly', s => s.get(k)).catch(() => null);
export const idbDel = k => tx('readwrite', s => s.delete(k)).catch(() => null);
export const idbClear = () => tx('readwrite', s => s.clear()).catch(() => null);
