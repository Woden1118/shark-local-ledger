const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..', 'dist');
const origin = 'https://offline.test';
const source = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const recoveryHtml = fs.readFileSync(path.join(root, 'repair.html'), 'utf8');
const recoveryScript = recoveryHtml.match(/<script>([\s\S]*?)<\/script>/)[1];
new vm.Script(recoveryScript);
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.start_url, '/');
assert.match(html, /rel="manifest"/);
assert.match(html, /apple-touch-icon/);
assert.match(html, /viewport-fit=cover/);
for (const icon of manifest.icons) assert(fs.existsSync(path.join(root, icon.src)), icon.src);
assert(!source.includes('__PRECACHE_MANIFEST__'), 'Build must inject the real asset list');

function harness({ failInstall = false, htmlFallback = false, stores = new Map() } = {}) {
  const handlers = new Map();
  let networkCalls = 0;
  let offline = false;
  let claimed = 0;
  let skipped = 0;
  function key(request) { return new URL(typeof request === 'string' ? request : request.url, origin).pathname; }
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    open: async (name) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const entries = stores.get(name);
      return {
        match: async (request) => entries.get(key(request))?.clone(),
        addAll: async (requests) => {
          const downloaded = await Promise.all(requests.map(async (request) => {
            if (failInstall || offline) throw new Error('Resource download failed');
            const filename = path.join(root, key(request));
            assert(fs.existsSync(filename), `Missing precache resource: ${key(request)}`);
            return [key(request), htmlFallback && filename.endsWith('.ttf')
              ? new Response('<html>Missing font fallback</html>', { headers: { 'Content-Type': 'text/html' } })
              : new Response(fs.readFileSync(filename))];
          }));
          downloaded.forEach(([url, response]) => entries.set(url, response));
        },
      };
    },
  };
  vm.runInNewContext(source, {
    URL, Set, Promise, Uint8Array, Response, Headers,
    Request: class extends Request { constructor(url, options) { super(new URL(url, origin), options); } },
    caches,
    fetch: async () => { networkCalls++; if (offline) throw new Error('Network unavailable'); return new Response('NETWORK'); },
    self: {
      location: { origin },
      addEventListener: (type, handler) => handlers.set(type, handler),
      clients: { claim: async () => { claimed++; } },
      skipWaiting: async () => { skipped++; },
    },
  });
  async function dispatch(type, values = {}) {
    let pending;
    let response;
    handlers.get(type)({
      ...values,
      waitUntil: (promise) => { pending = promise; },
      respondWith: (promise) => { response = promise; },
    });
    await pending;
    return response;
  }
  return { stores, dispatch, setOffline: (value = true) => { offline = value; },
    counters: () => ({ networkCalls, claimed, skipped }) };
}

async function main() {
  let repair;
  let destination;
  let activationRequests = 0;
  const listeners = new Set();
  const recoveryWorker = {
    state: 'installed',
    addEventListener: (_, listener) => listeners.add(listener),
    removeEventListener: (_, listener) => listeners.delete(listener),
    postMessage: (message) => {
      assert.equal(message.type, 'SKIP_WAITING');
      activationRequests++;
      recoveryWorker.state = 'activated';
      for (const listener of [...listeners]) listener();
    },
  };
  const button = { addEventListener: (_, listener) => { repair = listener; } };
  const recoveryStatus = {};
  vm.runInNewContext(recoveryScript, {
    setTimeout, clearTimeout,
    document: { getElementById: (id) => id === 'repair' ? button : recoveryStatus },
    navigator: { serviceWorker: { register: async (url) => {
      assert.equal(url, '/sw.js');
      return { update: async () => {}, waiting: recoveryWorker };
    } } },
    window: { location: { replace: (url) => { destination = url; } } },
  });
  assert.equal(activationRequests, 0, 'Recovery must wait for the user to request it');
  await repair();
  assert.equal(activationRequests, 1, 'Recovery must activate the waiting fix');
  assert.equal(destination, '/', 'Recovery must return to the same site after activation');
  const test = harness();
  test.stores.set('unrelated-app-cache', new Map());
  test.stores.set('shark-pwa-oldest', new Map());
  test.stores.set('shark-pwa-previous', new Map());
  await test.dispatch('install');
  assert.equal(test.counters().skipped, 0, 'Updates must not take over an unsaved draft automatically');
  await test.dispatch('activate');
  assert(test.stores.has('unrelated-app-cache'), 'Never remove another app cache');
  assert(test.stores.has('shark-pwa-previous'), 'Keep previous release assets for existing tabs');
  assert(!test.stores.has('shark-pwa-oldest'));
  assert.equal(test.counters().claimed, 1);
  test.setOffline();
  for (const route of ['/', '/books', '/charts', '/settings', '/books/?from=home']) {
    const response = await test.dispatch('fetch', { request: { url: origin + route, method: 'GET', mode: 'navigate' } });
    assert.equal(await response.text(), html, `Route must cold-start without a server: ${route}`);
  }
  const currentCache = [...test.stores.entries()].find(([name]) => name.startsWith('shark-pwa-') && !name.endsWith('previous'))[1];
  const originalShell = currentCache.get('/index.html');
  function redirectedShell() {
    const response = originalShell.clone();
    Object.defineProperty(response, 'redirected', { value: true });
    response.clone = redirectedShell;
    return response;
  }
  currentCache.set('/index.html', redirectedShell());
  const safariResponse = await test.dispatch('fetch', { request: {
    url: origin + '/', method: 'GET', mode: 'navigate', redirect: 'manual',
  } });
  assert.equal(safariResponse.redirected, false, 'Cached redirects must be rebuilt for Safari navigation');
  assert.equal(await safariResponse.text(), html, 'Redirect repair must preserve the application document');
  currentCache.set('/index.html', new Response('<html>Log in to access</html>'));
  test.setOffline(false);
  const loginFallback = await test.dispatch('fetch', { request: {
    url: origin + '/', method: 'GET', mode: 'navigate', redirect: 'manual',
  } });
  assert.equal(await loginFallback.text(), 'NETWORK', 'An auth page must not be served as the app shell');
  currentCache.set('/index.html', originalShell);
  test.setOffline();
  for (const asset of currentCache.keys()) {
    const response = await test.dispatch('fetch', { request: { url: origin + asset, method: 'GET', mode: 'cors' } });
    assert(response?.ok, `Asset must work offline: ${asset}`);
  }
  assert.equal(test.counters().networkCalls, 1, 'Only the rejected auth shell should need a network request');
  for (const request of [
    { url: origin + '/settings', method: 'POST', mode: 'cors' },
    { url: 'https://other.test/api', method: 'GET', mode: 'cors' },
    { url: origin + '/auth/login', method: 'GET', mode: 'navigate' },
    { url: origin + '/signin-with-chatgpt?return_to=%2F', method: 'GET', mode: 'navigate' },
    { url: origin + '/repair.html', method: 'GET', mode: 'navigate' },
  ]) assert.equal(await test.dispatch('fetch', { request }), undefined, 'Auth, external and write requests must bypass the worker');
  let status;
  await test.dispatch('message', { data: { type: 'CHECK_OFFLINE' }, ports: [{ postMessage: (message) => { status = message; } }] });
  assert.equal(status.ready, true);
  const removedAsset = [...currentCache.keys()].find((asset) => asset.endsWith('.ttf'));
  assert(removedAsset, 'Icon fonts must be precached');
  currentCache.delete(removedAsset);
  await test.dispatch('message', { data: { type: 'CHECK_OFFLINE' }, ports: [{ postMessage: (message) => { status = message; } }] });
  assert.equal(status.ready, false, 'Missing fonts must not falsely report offline readiness');
  const cachedBeforeRepair = currentCache.size;
  await test.dispatch('message', { data: { type: 'REPAIR_OFFLINE' }, ports: [{ postMessage: (message) => { status = message; } }] });
  assert.equal(status.ready, false, 'An offline repair must not falsely report success');
  assert.equal(currentCache.size, cachedBeforeRepair, 'Failed repair must preserve existing cached resources');
  test.setOffline(false);
  await test.dispatch('message', { data: { type: 'REPAIR_OFFLINE' }, ports: [{ postMessage: (message) => { status = message; } }] });
  assert.equal(status.ready, true, 'Retry online must restore an evicted resource');
  assert(currentCache.has(removedAsset));
  await test.dispatch('message', { data: { type: 'SKIP_WAITING' }, ports: [] });
  assert.equal(test.counters().skipped, 1);
  const failed = harness({ failInstall: true });
  await assert.rejects(() => failed.dispatch('install'), /download failed/);
  assert.equal(failed.stores.size, 0, 'Failed downloads must not leave a partial ready cache');
  const maskedFont = harness({ htmlFallback: true });
  await assert.rejects(() => maskedFont.dispatch('install'), /Invalid offline resource/,
    'A 200 HTML fallback must never be accepted as an icon font');
  assert.equal(maskedFont.stores.size, 0, 'Invalid fonts must not leave a ready cache');
  console.log('PWA verification passed: manifest, complete resources, offline routes/fonts, updates, cache isolation and failed installs');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
