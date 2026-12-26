/* TradeForge service worker.
   Navigations are network-first so updates arrive promptly; static assets
   use stale-while-revalidate for a fast, fluid offline shell. Only
   successful same-origin GET responses inside this worker's scope are
   cached, and only this app's own caches are ever deleted: other apps on
   the same origin keep their caches and requests untouched. */
const CACHE = "tradeforge-v14";
const CACHE_PREFIX = "tradeforge-";
// Required shell: installation must not succeed without these.
const CORE_ASSETS = ["./", "index.html", "style.css", "core.js", "app.js", "guide.js", "locale-en.js", "icon.svg", "manifest.json"];
// Binary icons are optional at install time. If an icon file is missing
// from the deployment, the app shell must still install and work offline;
// icons are cached opportunistically when they are present.
const OPTIONAL_ASSETS = ["icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "favicon.ico", "arj-home.webp", "arj-donate.webp"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE_ASSETS);
    await Promise.allSettled(OPTIONAL_ASSETS.map((asset) => cache.add(asset)));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
          .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});
async function cacheResponse(request, response) {
  if (!response || response.status !== 200 || response.type === "opaque") return;
  try {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  } catch { /* cache quota/full must never break a successful response */ }
}
async function matchOwnCache(request) {
  const cache = await caches.open(CACHE);
  return cache.match(request);
}
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Stay inside this app's scope: sibling apps on the same origin are
  // neither served from nor written into this cache.
  const scopePath = new URL(self.registration.scope).pathname;
  if (!url.pathname.startsWith(scopePath)) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          await cacheResponse("./", response);
          return response;
        })
        .catch(async () => (await matchOwnCache("./")) || (await matchOwnCache("index.html")) || Response.error())
    );
    return;
  }

  event.respondWith((async () => {
    const cached = await matchOwnCache(request);
    const network = fetch(request)
      .then(async (response) => {
        await cacheResponse(request, response);
        return response;
      })
      .catch(() => null);
    if (cached) {
      event.waitUntil(network);
      return cached;
    }
    return (await network) || Response.error();
  })());
});
