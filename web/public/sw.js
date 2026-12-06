// Dugout service worker (S5): the replay works offline after one visit.
// - On install: cache the page, its scripts/CSS and the match data.
// - reveals.json is NEVER precached: the captains' choices must not download before their ball.
//   It's cached at runtime once fetched, so a finished replay also works offline.
// - /api/parse is never cached: offline, the page falls back to its built-in rules parser.
const VERSION = "dugout-v1";
const DATA = ["match", "forks", "narration", "explain", "decisions", "death", "xi", "players"].map((n) => `/data/${n}.json`);

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    const page = await fetch("/", { cache: "reload" });
    const html = await page.clone().text();
    await cache.put("/", page);
    const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]))];
    await cache.addAll([...DATA, ...assets, "/icon-192.png"]);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== VERSION) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    // network first (fresh deploys win); offline, any replay URL gets the cached page (it reads ?at= itself)
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (url.pathname === "/" && res.ok) (await caches.open(VERSION)).put("/", res.clone());
        return res;
      } catch {
        return (await caches.match(url.pathname)) || (await caches.match("/")) || Response.error();
      }
    })());
    return;
  }

  // hashed build assets never change: cache first. Data and everything else: network first, cache fallback.
  const cacheFirst = url.pathname.startsWith("/_next/static/");
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    if (cacheFirst) {
      const hit = await cache.match(req);
      if (hit) return hit;
    }
    try {
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch {
      return (await cache.match(req, { ignoreSearch: url.pathname.startsWith("/data/") })) || Response.error();
    }
  })());
});
