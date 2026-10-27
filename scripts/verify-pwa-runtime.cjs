const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const filename = path.resolve(__dirname, '../src/components/common/PwaSupport.web.tsx');
const source = ts.transpileModule(fs.readFileSync(filename, 'utf8') + `
globalThis.__runtimeTest = { startPwa, retryOfflineSetup, getSnapshot };
`, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React } }).outputText;

async function flush() { for (let n = 0; n < 80; n++) await Promise.resolve(); }

function harness({ active = true, ready = true, repairReady = true, registerFails = false, silent = false, silentRepair = false } = {}) {
  let now = 100000;
  let nextTimer = 0;
  let updateCalls = 0;
  const timers = new Map();
  const events = new Map();
  const messages = [];
  const flags = { ready, repairReady, registerFails, silent, silentRepair };
  const on = (name, handler) => {
    if (!events.has(name)) events.set(name, new Set());
    events.get(name).add(handler);
  };
  const worker = { postMessage: (message, ports) => {
    messages.push(message.type);
    if (flags.silent || (flags.silentRepair && message.type === 'REPAIR_OFFLINE')) return;
    if (message.type === 'REPAIR_OFFLINE') flags.ready = flags.repairReady;
    void Promise.resolve().then(() => ports[0].deliver({ ready: flags.ready }));
  } };
  const registration = { active: active ? worker : undefined, waiting: undefined,
    addEventListener: on, update: async () => { updateCalls++; } };
  const navigator = { onLine: true, serviceWorker: {
    controller: active ? worker : undefined,
    ready: new Promise(() => {}),
    register: async () => {
      if (flags.registerFails) throw new Error('Network unavailable');
      return registration;
    },
    addEventListener: on,
  } };
  const document = { visibilityState: 'visible', addEventListener: on };
  const fakeWindow = { isSecureContext: true, matchMedia: () => ({ matches: false }), addEventListener: on,
    location: { reload: () => {} },
    setTimeout: (fn, delay) => { const id = ++nextTimer; timers.set(id, { fn, at: now + delay }); return id; },
    clearTimeout: (id) => timers.delete(id),
  };
  const context = { exports: {}, __DEV__: false, navigator, document, window: fakeWindow,
    Promise, Set, WeakSet, Date: { now: () => now },
    MessageChannel: class {
      constructor() {
        this.port1 = { close() {} };
        this.port2 = { deliver: (data) => this.port1.onmessage?.({ data }) };
      }
    },
    require: (name) => {
      if (name === 'react') return { useEffect() {}, useSyncExternalStore() {} };
      if (name === 'react-native') return { StyleSheet: { create: (value) => value } };
      if (name.startsWith('@expo/vector-icons')) return {};
      if (name === '../../constants/theme') return { Colors: {} };
      throw new Error('Unexpected dependency: ' + name);
    },
  };
  vm.runInNewContext(source, context, { filename });
  return { ...context.__runtimeTest, flags, messages, navigator, registration, worker, document,
    updateCalls: () => updateCalls,
    emit: (name) => { for (const listener of events.get(name) || []) listener(); },
    advance: async (milliseconds) => {
      now += milliseconds;
      for (const [id, timer] of [...timers]) if (timer.at <= now) { timers.delete(id); timer.fn(); }
      await flush();
    },
  };
}

async function main() {
  const healthy = harness();
  await healthy.startPwa();
  assert.equal(healthy.getSnapshot().phase, 'ready');
  assert.deepEqual(healthy.messages, ['CHECK_OFFLINE']);

  const evicted = harness({ ready: false });
  await evicted.startPwa();
  assert.equal(evicted.getSnapshot().phase, 'ready');
  assert.deepEqual(evicted.messages, ['CHECK_OFFLINE', 'REPAIR_OFFLINE'], 'Startup must automatically repair an incomplete cache');

  const slowRepair = harness({ ready: false, silentRepair: true });
  const repairingStart = slowRepair.startPwa();
  await flush();
  await slowRepair.advance(9000);
  assert.equal(slowRepair.getSnapshot().phase, 'preparing', 'Repair must outlast the short status-check timeout');
  await slowRepair.advance(26000);
  await repairingStart;
  assert.equal(slowRepair.getSnapshot().phase, 'error', 'A stalled repair must still have a bounded timeout');

  const offline = harness({ registerFails: true });
  await offline.startPwa();
  assert.equal(offline.getSnapshot().phase, 'ready', 'An existing worker must remain usable when registration cannot reach the network');

  const cold = harness({ active: false });
  const coldStart = cold.startPwa();
  await flush();
  await cold.advance(30000);
  await coldStart;
  assert.equal(cold.getSnapshot().phase, 'error', 'A stalled first installation must expose a retry instead of hanging forever');
  cold.registration.active = cold.worker;
  cold.navigator.serviceWorker.controller = cold.worker;
  cold.emit('online');
  await flush();
  assert.equal(cold.getSnapshot().phase, 'ready', 'A timed-out installation must recover after connectivity returns');

  const timeout = harness({ silent: true });
  const timeoutStart = timeout.startPwa();
  await flush();
  await timeout.advance(8000);
  await timeoutStart;
  assert.equal(timeout.getSnapshot().phase, 'error');
  timeout.flags.silent = false;
  for (let n = 0; n < 10; n++) { timeout.emit('online'); timeout.emit('visibilitychange'); }
  await flush();
  assert.equal(timeout.getSnapshot().phase, 'ready');
  assert.equal(timeout.updateCalls(), 1, 'A burst of recovery events must share one retry');
  assert.equal(timeout.messages.filter((type) => type === 'REPAIR_OFFLINE').length, 1);

  healthy.flags.ready = false;
  healthy.navigator.onLine = false;
  healthy.emit('visibilitychange');
  await flush();
  assert.equal(healthy.messages.length, 1, 'Background/offline events must not launch pointless retries');
  healthy.navigator.onLine = true;
  healthy.emit('online');
  await flush();
  assert.equal(healthy.getSnapshot().phase, 'ready');
  assert.deepEqual(healthy.messages, ['CHECK_OFFLINE', 'CHECK_OFFLINE', 'REPAIR_OFFLINE']);
  healthy.emit('visibilitychange');
  await flush();
  assert.equal(healthy.messages.length, 3, 'Immediate repeated focus events must be throttled');
  await healthy.advance(16000);
  healthy.document.visibilityState = 'hidden';
  healthy.emit('visibilitychange');
  await flush();
  assert.equal(healthy.messages.length, 3);
  healthy.document.visibilityState = 'visible';
  healthy.emit('visibilitychange');
  await flush();
  assert.equal(healthy.messages.length, 4, 'Returning to the foreground must recheck cached resources');

  const manual = harness();
  await manual.startPwa();
  await Promise.all([manual.retryOfflineSetup(), manual.retryOfflineSetup(), manual.retryOfflineSetup()]);
  assert.equal(manual.updateCalls(), 1, 'Repeated retry clicks must share one bounded attempt');
  assert.equal(manual.messages.filter((type) => type === 'REPAIR_OFFLINE').length, 1);

  const failedRepair = harness({ ready: false, repairReady: false });
  await failedRepair.startPwa();
  assert.equal(failedRepair.getSnapshot().phase, 'error');
  const attempts = failedRepair.messages.length;
  await failedRepair.advance(60000);
  assert.equal(failedRepair.messages.length, attempts, 'A failed repair must not enter an automatic timer loop');
  console.log('PWA runtime verification passed: startup timeout, cached offline use, automatic recovery, foreground checks and retry deduplication');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
