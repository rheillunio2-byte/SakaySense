/* SakaySense service worker — keeps the app shell available offline.
 * Same-origin files: network first, cache as fallback (so updates arrive). Leaflet from unpkg: cached after first load.
 * Map tiles, place search and road routing are never cached here. */
const CACHE = "sakaysense-v4";
const SHELL = ["./", "index.html", "styles.css", "app.js", "logo.svg", "manifest.webmanifest",
  "js/utils.js", "js/data.js", "js/fare-rules.js", "js/routes-data.js", "js/geocoder.js", "js/roads.js", "js/map.js", "js/fare.js",
  "js/guide.js", "js/routes.js", "js/location-field.js", "js/saved.js", "js/share.js", "js/reports.js"];

self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })
      .catch(() => caches.match(req).then((r) => r || caches.match("index.html"))));
  } else if (url.hostname === "unpkg.com") {
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })));
  }
});
