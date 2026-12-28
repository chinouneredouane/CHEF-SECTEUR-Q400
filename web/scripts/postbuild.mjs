// After `next build`: write the offline service worker with every exported file precached.
import { readdirSync, statSync, writeFileSync, readFileSync } from 'fs';
import { join, relative } from 'path';
import { createHash } from 'crypto';
const OUT = 'out';
const files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); } })(OUT);
const list = files.map(f => relative(OUT, f).split('\\').join('/')).filter(f => f !== 'sw.js' && !f.endsWith('.map'));   // .txt = page data used when moving between pages
const hash = createHash('sha1'); list.forEach(f => hash.update(f + readFileSync(join(OUT, f)).length)); const VERSION = 'q400cs-' + hash.digest('hex').slice(0, 10);
const urls = list.map(f => './' + f.replace(/(^|\/)index\.html$/, '$1'));
writeFileSync(join(OUT, 'sw.js'), `/* Offline cache for Q400 CS (generated at build) */
const VERSION = '${VERSION}';
const FILES = ${JSON.stringify(urls)};
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
const fromCache = req => caches.match(req, { ignoreSearch: true, ignoreVary: true }).then(r => r || (req.mode === 'navigate' ? caches.match(new URL('./', self.registration.scope).href) : undefined));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const url = new URL(req.url);
  // hashed build files, fonts, icons and the PDF reader never change between versions: cache first
  const P = url.pathname, STATIC = P.includes('/_next/static/') || P.includes('pdf.worker') || ['.woff2', '.png', '.svg', '.ico', '.webmanifest'].some(x => P.endsWith(x));
  if (STATIC) { e.respondWith(fromCache(req).then(r => r || fetch(req))); return; }
  // pages, page data and the roster file: network first (to get updates) but never wait more than 4 s
  // on a weak connection; offline or too slow -> the copy saved on this device
  e.respondWith(new Promise(resolve => {
    let done = false;
    const fallback = () => fromCache(req).then(r => { if (!done && r) { done = true; resolve(r); } return r; });
    const timer = setTimeout(fallback, 4000);
    fetch(req).then(res => {
      clearTimeout(timer);
      if (res.ok) { const c = res.clone(); caches.open(VERSION).then(x => x.put(req, c)); }
      if (!done) { done = true; resolve(res); }
    }).catch(() => { clearTimeout(timer); fallback().then(r => { if (!done) { done = true; resolve(r || new Response('Offline: this page is not saved on this device yet.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })); } }); });
  }));
});
`);
// never publish a broken offline worker: it would silently stop the app working offline
try { new Function(readFileSync(join(OUT, 'sw.js'), 'utf8')); } catch (e) { console.error('sw.js has a syntax error:', e.message); process.exit(1); }
writeFileSync(join(OUT, '.nojekyll'), '');
console.log('sw.js written:', urls.length, 'files, version', VERSION);
