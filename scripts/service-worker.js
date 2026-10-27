/* Version and asset list are injected by build-pwa.cjs after Expo export. */
const CACHE_PREFIX = 'shark-pwa-';
const CACHE_NAME = CACHE_PREFIX + __CACHE_VERSION__;
const ASSETS = __PRECACHE_MANIFEST__;
const APP_ROUTES = new Set(['/', '/charts', '/books', '/settings']);
const ASSET_PATHS = new Set(ASSETS);
const APP_ENTRY = ASSETS.find((url) => /\/_expo\/static\/js\/web\/entry-[^/]+\.js$/.test(url));
const downloads = new Map();
let repairInFlight;

async function isValidResponse(response, url) {
  if (!response || !response.ok) return false;
  // Never mark the hosting sign-in page as an offline application shell.
  if (url === '/index.html') {
    const html = await response.clone().text();
    return html.includes('<!-- shark-pwa -->') && html.includes('/manifest.webmanifest')
      && (!APP_ENTRY || html.includes(APP_ENTRY));
  }
  // SPA hosts can return index.html with status 200 for an absent font/image.
  if (response.headers.get('Content-Type')?.toLowerCase().includes('text/html')) return false;
  if (url.endsWith('.ttf')) {
    const bytes = new Uint8Array(await response.clone().arrayBuffer());
    return bytes.length > 4 && bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0;
  }
  if (/\.(js|css)$/.test(url)) {
    const text = await response.clone().text();
    return !!text.trim() && !/^\s*(?:<!doctype\s+html|<html|<head|<body)\b/i.test(text);
  }
  return true;
}

async function isValidResource(cache, url) {
  return isValidResponse(await cache.match(url), url);
}

async function cachedResource(cache, url) {
  if (!cache) return;
  try {
    const response = await cache.match(url, { ignoreSearch: true });
    if (await isValidResponse(response, url)) return response;
  } catch { /* CacheStorage can be unavailable even while the network works. */ }
}

async function openCache() {
  try { return await caches.open(CACHE_NAME); } catch { return undefined; }
}

async function fetchAndCache(url, request, cache) {
  if (!downloads.has(url)) {
    const pending = (async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25000);
      try {
        const response = await fetch(request, { signal: controller.signal });
        if (await isValidResponse(response, url)) {
          // Only this release's explicit asset list may enter its cache.
          if (cache && ASSET_PATHS.has(url)) {
            try { await cache.put(url, response.clone()); } catch { /* Keep online use working if storage is full. */ }
          }
        } else if (url !== '/index.html') throw new Error('Invalid offline resource');
        return response;
      } finally { clearTimeout(timeout); }
    })();
    downloads.set(url, pending);
    void pending.finally(() => downloads.delete(url)).catch(() => {});
  }
  return (await downloads.get(url)).clone();
}

async function resourcesAreReady(cache) {
  const valid = await Promise.all(ASSETS.map((url) => isValidResource(cache, url)));
  return valid.every(Boolean);
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      // All pages, chunks, fonts and icons must succeed before we report ready.
      await cache.addAll(ASSETS.map((url) => new Request(url, {
        cache: 'reload', credentials: 'same-origin',
      })));
      if (!await resourcesAreReady(cache)) throw new Error('Invalid offline resource');
    } catch (error) {
      await caches.delete(CACHE_NAME);
      throw error;
    }
    // Updates wait for user consent so a new release cannot discard a draft.
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = (await caches.keys()).filter((key) => key.startsWith(CACHE_PREFIX));
    const previous = keys.filter((key) => key !== CACHE_NAME).slice(-1);
    await Promise.all(keys
      .filter((key) => key !== CACHE_NAME && !previous.includes(key))
      .map((key) => caches.delete(key)));
    // Keep the previous release's assets available to another open tab.
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const route = url.pathname.replace(/\/$/, '') || '/';

  if (request.mode === 'navigate' && APP_ROUTES.has(route)) {
    event.respondWith((async () => {
      const cache = await openCache();
      const response = await cachedResource(cache, '/index.html')
        || await fetchAndCache('/index.html', request, cache);
      if (!await isValidResponse(response, '/index.html')) return response;
      // Cache API retains the URL list of followed hosting redirects. Safari
      // rejects that response for manual-redirect navigation requests. Rebuild
      // the verified app shell without its network redirect history.
      const headers = new Headers(response.headers);
      headers.delete('Content-Encoding');
      headers.delete('Content-Length');
      return new Response(await response.arrayBuffer(), {
        status: response.status, statusText: response.statusText, headers,
      });
    })());
    return;
  }

  // Sign-in, callback and recovery documents belong to the network. They must
  // never be answered by asset caching, even if present in the asset manifest.
  if (request.mode === 'navigate') return;

  if (ASSET_PATHS.has(url.pathname) || url.pathname.startsWith('/_expo/') || url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const cache = await openCache();
      const response = await cachedResource(cache, url.pathname);
      if (response) return response;
      // Old hashed chunks remain available to another already-open tab. Never
      // use a previous release's document as this release's application shell.
      if (!ASSET_PATHS.has(url.pathname)) {
        try {
          for (const key of await caches.keys()) {
            if (!key.startsWith(CACHE_PREFIX) || key === CACHE_NAME) continue;
            const oldResponse = await cachedResource(await caches.open(key), url.pathname);
            if (oldResponse) return oldResponse;
          }
        } catch { /* An unavailable cache must not block a healthy network. */ }
      }
      // Never cache unknown requests or any bookkeeping data.
      return ASSET_PATHS.has(url.pathname) ? fetchAndCache(url.pathname, request, cache) : fetch(request);
    })());
  }
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    event.waitUntil(self.skipWaiting());
  }
  if (['CHECK_OFFLINE', 'REPAIR_OFFLINE'].includes(event.data?.type) && event.ports[0]) {
    event.waitUntil((async () => {
      let ready = false;
      try {
        const cache = await caches.open(CACHE_NAME);
        if (event.data.type === 'REPAIR_OFFLINE') {
          if (!repairInFlight) {
            repairInFlight = (async () => {
              const missing = [];
              for (const url of ASSETS) if (!await isValidResource(cache, url)) missing.push(url);
              // Validate each response before replacement, and preserve every
              // good cached resource when some downloads fail.
              await Promise.allSettled(missing.map((url) => fetchAndCache(url, new Request(url, {
                cache: 'reload', credentials: 'same-origin',
              }), cache)));
            })().finally(() => { repairInFlight = undefined; });
          }
          await repairInFlight;
        }
        ready = await resourcesAreReady(cache);
      } catch { /* Reply with a recoverable status instead of timing out. */ }
      event.ports[0].postMessage({ ready, version: CACHE_NAME });
    })());
  }
});
