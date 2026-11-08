const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/app-viewport.js'), 'utf8');
function harness(withVisualViewport = true, installed = false) {
  const styles = new Map(), windowEvents = new Map(), viewportEvents = new Map(), documentEvents = new Map();
  const frames = [], timers = [];
  const viewport = { width: 390, height: 760, offsetTop: 0, offsetLeft: 0, scale: 1, addEventListener: (name, callback) => viewportEvents.set(name, callback) };
  const metrics = { vh: 844, dvh: 844, topInset: 59 };
  const probe = { style: {}, setAttribute() {}, getBoundingClientRect: () => ({ height: probe.style.height === '100dvh' ? metrics.dvh : metrics.vh }) };
  const document = {
    documentElement: { style: { setProperty: (key, value) => styles.set(key, value) }, setAttribute: (key,value) => styles.set(key,value), appendChild() {} },
    createElement: () => probe, activeElement: null, hidden: false,
    addEventListener: (name, callback) => documentEvents.set(name, callback),
  };
  const window = {
    innerWidth: 390, innerHeight: 844, navigator: { standalone: installed },
    CSS: { supports: () => true }, getComputedStyle: () => ({ paddingTop: `${metrics.topInset}px` }), scrollTo() {},
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    visualViewport: withVisualViewport ? viewport : undefined,
    addEventListener: (name, callback) => windowEvents.set(name, callback),
    requestAnimationFrame: callback => { frames.push(callback); return frames.length; },
    setTimeout: (callback, delay) => { timers.push({ callback, delay }); },
  };
  vm.runInNewContext(source, { window, document });
  return { styles, window, viewport, document, metrics, windowEvents, viewportEvents, documentEvents, frames, timers, runTimers: () => { timers.splice(0).forEach(timer => timer.callback()); }, flush: () => { while (frames.length) frames.shift()(); } };
}
const test = harness();
assert.equal(test.styles.get('--app-viewport-height'), '760px', 'Initial height must exclude Safari toolbar');
test.viewport.height = 430;
test.viewport.offsetTop = 32;
test.viewportEvents.get('resize')(); test.viewportEvents.get('scroll')();
assert.equal(test.frames.length, 1, 'Coalesce viewport events');
test.flush();
assert.equal(test.styles.get('--app-viewport-height'), '430px', 'Software keyboard must shrink the app');
assert.equal(test.styles.get('--app-viewport-top'), '32px', 'Keep modal in the visible panned viewport');
test.viewport.scale = 2; test.viewport.width = 195; test.viewport.height = 215;
test.viewportEvents.get('resize')(); test.flush();
assert.equal(test.styles.get('--app-viewport-width'), '390px', 'Preserve pinch zoom without reflowing the app');
assert.equal(test.styles.get('--app-viewport-height'), '430px');
test.viewport.height = 422;
test.documentEvents.get('focusout')(); test.flush();
assert.equal(test.styles.get('--app-viewport-height'), '844px', 'Closing the keyboard while zoomed must restore the full layout height');
assert.equal(test.styles.get('--app-viewport-top'), '0px', 'Pinch panning must remain under browser control');
Object.assign(test.viewport, { scale: 1, width: 844, height: 390, offsetTop: 0 });
test.windowEvents.get('orientationchange')(); test.flush();
assert.equal(test.styles.get('--app-viewport-width'), '844px');
assert.equal(test.styles.get('--app-viewport-height'), '390px');
test.viewport.height = 360;
test.windowEvents.get('pageshow')(); test.flush();
assert.equal(test.styles.get('--app-viewport-height'), '360px', 'Returning from background must refresh bounds');
test.viewport.height = 390;
test.documentEvents.get('focusout')(); test.flush();
assert.equal(test.styles.get('--app-viewport-height'), '390px', 'Restore height when keyboard closes');
const fallback = harness(false);
assert.equal(fallback.styles.get('--app-viewport-height'), '844px');
fallback.window.innerHeight = 600;
fallback.windowEvents.get('resize')(); fallback.flush();
assert.equal(fallback.styles.get('--app-viewport-height'), '600px', 'Support browsers without VisualViewport');
console.log('PASS: toolbar, keyboard, panning, rotation, background return, preserved zoom and viewport fallback');

// iPhone cold launch: the physical/CSS viewport is 852 but JS reports 793.
const pwa = harness(true, true);
pwa.metrics.vh = 852; pwa.metrics.dvh = 793; pwa.metrics.topInset = 59;
pwa.window.innerHeight = 793; pwa.viewport.height = 793;
pwa.windowEvents.get('pageshow')(); pwa.flush();
assert.equal(pwa.styles.get('--app-viewport-height'), '852px', 'Installed overlay app must not leave a 59px strip');
assert.equal(pwa.styles.get('data-app-display'), 'standalone');
pwa.document.activeElement = { tagName: 'TEXTAREA' };
pwa.documentEvents.get('focusin')(); pwa.flush();
assert.equal(pwa.styles.get('--app-viewport-height'), '852px', 'Focusing without a keyboard must not reintroduce the strip');
pwa.viewport.height = 430; pwa.viewport.offsetTop = 24;
pwa.viewportEvents.get('resize')(); pwa.flush();
assert.equal(pwa.styles.get('--app-viewport-height'), '430px');
assert.equal(pwa.styles.get('--app-viewport-top'), '24px');
assert.equal(pwa.styles.get('--app-bottom-inset'), '0px', 'No home-indicator spacer above the software keyboard');
pwa.document.activeElement = null;
pwa.documentEvents.get('focusout')(); pwa.flush();
assert.equal(pwa.styles.get('--app-viewport-height'), '430px', 'Blur must not resize the app before the keyboard starts closing');
assert.equal(pwa.styles.get('--app-keyboard-height'), '422px');
pwa.runTimers(); pwa.flush();
assert.equal(pwa.styles.get('--app-viewport-height'), '852px', 'Recover if WebKit never reports its final keyboard dismissal metrics');
assert.equal(pwa.styles.get('--app-viewport-top'), '0px');
assert.equal(pwa.styles.get('--app-bottom-inset'), 'env(safe-area-inset-bottom, 0px)');
// Opaque status bar: the OS gives the page only 793px. Do not draw under it.
pwa.metrics.topInset = 0;
pwa.windowEvents.get('pageshow')(); pwa.flush();
assert.equal(pwa.styles.get('--app-viewport-height'), '793px');
// Keyboard-dismissed landscape metrics must not survive portrait rotation.
pwa.metrics.vh = 393; pwa.metrics.dvh = 393; pwa.viewport.width = 852; pwa.viewport.height = 330;
pwa.windowEvents.get('orientationchange')(); pwa.flush();
assert.equal(pwa.styles.get('--app-viewport-height'), '393px');
pwa.metrics.vh = 852; pwa.metrics.dvh = 793; pwa.metrics.topInset = 59; pwa.viewport.width = 393;
pwa.windowEvents.get('orientationchange')(); pwa.flush();
assert.equal(pwa.styles.get('--app-viewport-height'), '852px');
console.log('PASS: standalone underreported height, overlay/opaque status bars, keyboard-only resizing, stale dismissal and rotation recovery');

// Every opening/closing frame must publish the exact layout delta for the dock.
const animation = harness(true, true);
animation.viewport.height = 844; animation.windowEvents.get('pageshow')(); animation.flush();
animation.document.activeElement = { tagName: 'INPUT', type: 'text' };
animation.documentEvents.get('focusin')(); animation.flush();
assert.equal(animation.styles.get('--app-keyboard-height'), '0px');
for (const height of [824, 784, 724, 644, 564, 484]) {
  animation.viewport.height = height; animation.viewportEvents.get('resize')(); animation.flush();
  assert.equal(animation.styles.get('--app-viewport-height'), `${height}px`);
  assert.equal(animation.styles.get('--app-keyboard-height'), `${844 - height}px`);
}
animation.document.activeElement = null; animation.documentEvents.get('focusout')(); animation.flush();
assert.equal(animation.styles.get('--app-viewport-height'), '484px', 'Hold keyboard geometry through blur');
for (const height of [564, 644, 724, 784, 824, 844]) {
  animation.viewport.height = height; animation.viewportEvents.get('resize')(); animation.flush();
  assert.equal(animation.styles.get('--app-keyboard-height'), `${844 - height}px`);
}
// An old blur fallback must never clear a subsequently focused keyboard.
animation.document.activeElement = { tagName: 'INPUT', type: 'text' };
animation.documentEvents.get('focusin')(); animation.flush();
animation.viewport.height = 484; animation.viewportEvents.get('resize')(); animation.flush();
animation.runTimers(); animation.flush();
assert.equal(animation.styles.get('--app-keyboard-height'), '360px');
console.log('PASS: continuous keyboard geometry, latched dismissal and stale-blur focus protection');
