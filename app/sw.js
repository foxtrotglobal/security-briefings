/* OSINT Briefings app service worker */
const VERSION = "osint-app-v10";
const SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.webmanifest",
  "../apple-touch-icon.png?v=5",
  "../favicon-512.png?v=5",
  "../favicon.ico?v=5",
  "../img/sitrp-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) =>
      Promise.all(SHELL.map((u) => cache.add(new Request(u, { cache: "reload" })).catch(() => null)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("osint-app-") && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isNetworkFirst(url) {
  return /\/feed\.xml$/.test(url.pathname) || /\/promotions\.json$/.test(url.pathname);
}

async function networkFirst(request) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(request, { cache: "no-store" });
    if (res && res.ok) {
      const key = new URL(request.url);
      key.search = "";
      cache.put(key.href, res.clone()).catch(() => {});
    }
    return res;
  } catch (e) {
    const key = new URL(request.url);
    key.search = "";
    const hit = await cache.match(key.href);
    if (hit) return hit;
    throw e;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(request, { ignoreSearch: false });
  if (hit) return hit;
  try {
    const res = await fetch(request);
    if (res && res.ok && res.type === "basic") cache.put(request, res.clone()).catch(() => {});
    return res;
  } catch (e) {
    if (request.mode === "navigate") {
      const shell = await cache.match("./index.html");
      if (shell) return shell;
    }
    throw e;
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (isNetworkFirst(url)) {
    event.respondWith(networkFirst(req));
    return;
  }
  // Only manage the app shell and the shared icons it uses; leave report pages to the network.
  const scopePath = new URL(self.registration.scope).pathname;
  if (url.pathname.startsWith(scopePath) || /\/(apple-touch-icon|favicon-512|favicon-32x32)\.png$/.test(url.pathname) || /\/favicon\.ico$/.test(url.pathname)) {
    event.respondWith(cacheFirst(req));
  }
});
