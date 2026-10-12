/* Version and asset list are injected by build-pwa.cjs after Expo export. */
const CACHE_PREFIX = 'shark-pwa-';
const CACHE_NAME = CACHE_PREFIX + __CACHE_VERSION__;
const ASSETS = __PRECACHE_MANIFEST__;
const APP_ROUTES = new Set(['/', '/charts', '/books', '/settings']);
const ASSET_PATHS = new Set(ASSETS);

async function isValidResource(cache, url) {
  const response = await cache.match(url);
  if (!response || !response.ok) return false;
  // SPA hosts can return index.html with status 200 for an absent font/image.
  if (url !== '/index.html' && response.headers.get('Content-Type')?.includes('text/html')) return false;
  if (url.endsWith('.ttf')) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    return bytes.length > 4 && bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0;
  }
  return true;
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
      const cache = await caches.open(CACHE_NAME);
      return await cache.match('/index.html') || fetch(request);
    })());
    return;
  }

  if (ASSET_PATHS.has(url.pathname) || url.pathname.startsWith('/_expo/') || url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const response = await cache.match(request, { ignoreSearch: true });
      if (response) return response;
      for (const key of await caches.keys()) {
        if (!key.startsWith(CACHE_PREFIX) || key === CACHE_NAME) continue;
        const oldResponse = await (await caches.open(key)).match(request, { ignoreSearch: true });
        if (oldResponse) return oldResponse;
      }
      // Never cache unknown requests or any bookkeeping data.
      return fetch(request);
    })());
  }
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    event.waitUntil(self.skipWaiting());
  }
  if (['CHECK_OFFLINE', 'REPAIR_OFFLINE'].includes(event.data?.type) && event.ports[0]) {
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE_NAME);
      if (event.data.type === 'REPAIR_OFFLINE') {
        const missing = [];
        for (const url of ASSETS) {
          if (!await isValidResource(cache, url)) missing.push(new Request(url, {
            cache: 'reload', credentials: 'same-origin',
          }));
        }
        try { await cache.addAll(missing); } catch { /* Preserve resources that still work. */ }
      }
      event.ports[0].postMessage({ ready: await resourcesAreReady(cache), version: CACHE_NAME });
    })());
  }
});
