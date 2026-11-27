/* Module Neopreneur Matrix · offline cache */
const SHELL = "nm-shell-v1", PAGES = "nm-pages-v1";
const CORE = ["./", "index.html", "styles.css", "app.js", "data/pages.json", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "qr.png", "pages/md/01.webp", "pages/md/02.webp", "pages/md/03.webp"];
self.addEventListener("install", e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => ![SHELL, PAGES].includes(k)).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  const url = new URL(req.url);
  if (url.pathname.includes("/pages/") || url.pathname.endsWith(".pdf")) {
    // page images: cache first
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok && !url.pathname.endsWith(".pdf")) { const cp = res.clone(); caches.open(PAGES).then(c => c.put(req, cp)); }
      return res;
    })));
    return;
  }
  // app shell: network first, fall back to cache
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const cp = res.clone(); caches.open(SHELL).then(c => c.put(req, cp)); }
    return res;
  }).catch(() => caches.match(req).then(hit => hit || caches.match("index.html"))));
});
