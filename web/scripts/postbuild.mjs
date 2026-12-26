// After `next build`: write the offline service worker with every exported file precached.
import { readdirSync, statSync, writeFileSync, readFileSync } from 'fs';
import { join, relative } from 'path';
import { createHash } from 'crypto';
const OUT = 'out';
const files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(p); } })(OUT);
const list = files.map(f => relative(OUT, f).split('\\').join('/')).filter(f => f !== 'sw.js' && !f.endsWith('.txt') && !f.endsWith('.map'));
const hash = createHash('sha1'); list.forEach(f => hash.update(f + readFileSync(join(OUT, f)).length)); const VERSION = 'q400cs-' + hash.digest('hex').slice(0, 10);
const urls = list.map(f => './' + f.replace(/(^|\/)index\.html$/, '$1'));
writeFileSync(join(OUT, 'sw.js'), `/* Offline cache for Q400 CS (generated at build) */
const VERSION = '${VERSION}';
const FILES = ${JSON.stringify(urls)};
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const url = new URL(req.url);
  // hashed build files never change: cache first. Pages and data: network first, cache when offline.
  if (url.pathname.includes('/_next/static/')) { e.respondWith(caches.match(req).then(r => r || fetch(req))); return; }
  e.respondWith(fetch(req).then(res => { if (res.ok) { const c = res.clone(); caches.open(VERSION).then(x => x.put(req, c)); } return res; })
    .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match(new URL('./', self.registration.scope).href))));
});
`);
writeFileSync(join(OUT, '.nojekyll'), '');
console.log('sw.js written:', urls.length, 'files, version', VERSION);
