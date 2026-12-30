/* Offline cache for Q400 CS (generated at build) */
const VERSION = 'q400cs-b58271861a';
const FILES = ["./404/","./404.html","./_next/static/chunks/111.36308e6a613dd7b5.js","./_next/static/chunks/161.56ed4bc4257fbea7.js","./_next/static/chunks/163.8ec94d044b52dfe0.js","./_next/static/chunks/227.c292e09b7c7bb7bf.js","./_next/static/chunks/240-776d286568d2efb5.js","./_next/static/chunks/598451e1.cc4dff16d3b04dee.js","./_next/static/chunks/652-a668cc14549b5d53.js","./_next/static/chunks/688-c3061034096c743b.js","./_next/static/chunks/735-1cbd9d1e049abc09.js","./_next/static/chunks/926.23859da92c1d2771.js","./_next/static/chunks/93-995a7ad7dac19992.js","./_next/static/chunks/a300bc01.56a1f95ddebc8551.js","./_next/static/chunks/app/_not-found/page-da8579231323d82c.js","./_next/static/chunks/app/alerts/page-f0f06e8f9facace6.js","./_next/static/chunks/app/audit/page-8172ca9c75d2eaf3.js","./_next/static/chunks/app/crew/page-b8d82f75eacefd60.js","./_next/static/chunks/app/hours/page-a87bb9c6719d6875.js","./_next/static/chunks/app/import/page-d002e0b24fd060df.js","./_next/static/chunks/app/layout-1db02b62f0804cc1.js","./_next/static/chunks/app/page-36eaa174999f2298.js","./_next/static/chunks/app/planning/page-0e6aa7b8e8f598d9.js","./_next/static/chunks/app/roster/page-3476f05b94e70f1c.js","./_next/static/chunks/app/rosters/page-0e95bf97b4e85955.js","./_next/static/chunks/app/rotations/page-4fdec27f0d0b3cf1.js","./_next/static/chunks/app/settings/page-d84dd345b7269b43.js","./_next/static/chunks/app/swaps/page-769e088e4b6992ac.js","./_next/static/chunks/app/training/page-17fb6b08f2591324.js","./_next/static/chunks/bb351482.954c17c467467a55.js","./_next/static/chunks/c4c91d28-4ecceec0fb65250d.js","./_next/static/chunks/dbc07801.8465a73d51ec5a79.js","./_next/static/chunks/framework-dfd62b733719babc.js","./_next/static/chunks/main-0a0a2c095ba865c7.js","./_next/static/chunks/main-app-9eaa0a3c73fab57a.js","./_next/static/chunks/pages/_app-231aead4cea30951.js","./_next/static/chunks/pages/_error-d3b0c39cbe7c7456.js","./_next/static/chunks/polyfills-42372ed130431b0a.js","./_next/static/chunks/webpack-803ff473993309ae.js","./_next/static/css/74a0bde5f4305b5d.css","./_next/static/media/ibm-plex-mono-latin-400-normal.0176f30d.woff2","./_next/static/media/ibm-plex-mono-latin-600-normal.96718173.woff2","./_next/static/media/ibm-plex-sans-latin-400-normal.13a15bcd.woff2","./_next/static/media/ibm-plex-sans-latin-600-normal.1cdb9a2c.woff2","./_next/static/media/source-serif-4-latin-400-normal.40cb693c.woff2","./_next/static/x_HDAjVG_kLnTqTDRK7B3/_buildManifest.js","./_next/static/x_HDAjVG_kLnTqTDRK7B3/_ssgManifest.js","./alerts/","./alerts/index.txt","./audit/","./audit/index.txt","./brand/domestic-airlines.png","./crew/","./crew/index.txt","./hours/","./hours/index.txt","./icons/apple-touch-icon.png","./icons/icon-192.png","./icons/icon-512.png","./import/","./import/index.txt","./","./index.txt","./manifest.webmanifest","./pdf.worker.min.js","./planning/","./planning/index.txt","./roster/","./roster/index.txt","./roster.enc.json","./rosters/","./rosters/index.txt","./rotations/","./rotations/index.txt","./settings/","./settings/index.txt","./swaps/","./swaps/index.txt","./training/","./training/index.txt"];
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
