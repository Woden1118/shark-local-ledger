const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../public/app-viewport.js'), 'utf8');
function harness(withVisualViewport = true) {
  const styles = new Map(), windowEvents = new Map(), viewportEvents = new Map(), documentEvents = new Map();
  const frames = [];
  const viewport = { width: 390, height: 760, offsetTop: 0, offsetLeft: 0, scale: 1, addEventListener: (name, callback) => viewportEvents.set(name, callback) };
  const window = {
    innerWidth: 390, innerHeight: 844,
    visualViewport: withVisualViewport ? viewport : undefined,
    addEventListener: (name, callback) => windowEvents.set(name, callback),
    requestAnimationFrame: callback => { frames.push(callback); return frames.length; },
    setTimeout: callback => { callback(); },
  };
  vm.runInNewContext(source, { window, document: {
    documentElement: { style: { setProperty: (key, value) => styles.set(key, value) } },
    addEventListener: (name, callback) => documentEvents.set(name, callback),
  } });
  return { styles, window, viewport, windowEvents, viewportEvents, documentEvents, frames, flush: () => { while (frames.length) frames.shift()(); } };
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
