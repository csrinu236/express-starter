// Service worker: makes the app shell (pages, JS, CSS, images) load offline.
// Card data is NOT cached here. It stays in the localStorage cache
// (utils/staleWhileRevalidate.js), which handles per-user separation.

const VERSION = "v1";
const PAGES_CACHE = `pages-${VERSION}`;
const STATIC_CACHE = `static-${VERSION}`;
const IMAGES_CACHE = `images-${VERSION}`;
const KNOWN_CACHES = [PAGES_CACHE, STATIC_CACHE, IMAGES_CACHE];

// Only these app routes are served from cache. Every other navigation on this
// origin (/logout, /auth/..., /api/...) always goes to the network.
const APP_ROUTES = ["/", "/cc", "/saved", "/login", "/verify"];
const MAX_IMAGES = 60;
const NAVIGATION_TIMEOUT_MS = 4000;

// Browsers reject a redirected response for a page navigation, so store a
// plain copy if the server redirected (e.g. /cc/ -> /cc).
const storable = async (response) =>
  response.redirected
    ? new Response(await response.blob(), {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      })
    : response;

const normalizeRoute = (pathname) => {
  const route = pathname.replace(/\.html$/, "").replace(/\/+$/, "") || "/";
  return route === "/index" ? "/" : route;
};

// Fetch every app page and the /_next/static files it references, so any
// route opens offline even if it was never visited while online.
const warmCache = async () => {
  const pages = await caches.open(PAGES_CACHE);
  const statics = await caches.open(STATIC_CACHE);
  const assetUrls = new Set();

  await Promise.all(
    APP_ROUTES.map(async (route) => {
      try {
        const response = await fetch(route, { cache: "no-store" });
        if (!response.ok) return;
        const html = await response.clone().text();
        await pages.put(route, await storable(response));
        for (const match of html.matchAll(/\/_next\/static\/[^"'\s)]+/g)) {
          assetUrls.add(match[0]);
        }
      } catch {
        // Offline or a failed page: keep whatever is already cached.
      }
    })
  );

  await Promise.all(
    [...assetUrls].map(async (url) => {
      if (await statics.match(url)) return; // hashed files never change
      try {
        const response = await fetch(url);
        if (response.ok) await statics.put(url, response);
      } catch {
        // Ignore; it gets cached on its first real load instead.
      }
    })
  );
};

self.addEventListener("install", (event) => {
  event.waitUntil(warmCache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => !KNOWN_CACHES.includes(key)).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

// The page asks for a refresh once per session, so pages cached by an older
// deploy are replaced with the current ones.
self.addEventListener("message", (event) => {
  if (event.data?.type === "WARM_CACHE") event.waitUntil(warmCache());
});

const fetchWithTimeout = (request, ms) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    fetch(request).then(
      (response) => {
        clearTimeout(timer);
        resolve(response);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });

// Pages: network first (always the newest deploy when online), cached copy
// when offline or when the network takes too long.
const handleNavigation = async (request, route) => {
  const pages = await caches.open(PAGES_CACHE);
  try {
    const response = await fetchWithTimeout(request, NAVIGATION_TIMEOUT_MS);
    if (response.ok) storable(response.clone()).then((copy) => pages.put(route, copy));
    return response;
  } catch (error) {
    const cached = (await pages.match(route)) || (await pages.match("/"));
    if (cached) return cached;
    throw error;
  }
};

// /_next/static files have content hashes in their names, so a cached copy
// is always correct.
const handleStatic = async (request) => {
  const statics = await caches.open(STATIC_CACHE);
  const cached = await statics.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) statics.put(request, response.clone());
  return response;
};

const trimCache = async (cache, maxEntries) => {
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - maxEntries)).map((key) => cache.delete(key)));
};

// Images (including card images from other sites): show the cached copy
// immediately and refresh it in the background.
const handleImage = async (request) => {
  const images = await caches.open(IMAGES_CACHE);
  const cached = await images.match(request);
  const refresh = fetch(request)
    .then(async (response) => {
      if (response.ok || response.type === "opaque") {
        await images.put(request, response.clone());
        await trimCache(images, MAX_IMAGES);
      }
      return response;
    })
    .catch(() => cached);
  return cached || refresh;
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;

  if (request.mode === "navigate") {
    if (!sameOrigin) return;
    const route = normalizeRoute(url.pathname);
    if (APP_ROUTES.includes(route)) event.respondWith(handleNavigation(request, route));
    return;
  }

  if (sameOrigin && url.pathname.startsWith("/_next/static/")) {
    event.respondWith(handleStatic(request));
    return;
  }

  if (request.destination === "image") {
    event.respondWith(handleImage(request));
  }
  // Everything else, including all API calls, goes straight to the network.
});
