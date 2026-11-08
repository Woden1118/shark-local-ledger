// Run before React. Safari tabs follow visualViewport; installed web apps use
// CSS layout height unless an editable field really opens the software keyboard.
(function () {
  const root = document.documentElement;
  const displayMode = window.matchMedia?.('(display-mode: standalone), (display-mode: fullscreen)');
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:absolute;top:0;left:0;width:0;height:100vh;box-sizing:border-box;padding-top:env(safe-area-inset-top, 0px);visibility:hidden;pointer-events:none;overflow:hidden';
  root.appendChild(probe);
  let frame = 0;
  let focusGeneration = 0;
  let keyboardSession = null;
  let lastHeight = 0;
  let lastVisibleHeight = 0;
  let lastWidth = 0;
  const written = new Map();

  function standalone() {
    return window.navigator.standalone === true || displayMode?.matches === true;
  }
  function editable(element) {
    return element?.tagName === 'TEXTAREA' || element?.isContentEditable === true ||
      (element?.tagName === 'INPUT' && !/^(button|checkbox|radio|range|color|file|submit|reset|hidden)$/.test(element.type));
  }
  function layoutHeight() {
    // Preserve the installed-app correction for WebKit's underreported viewport.
    const overlayTop = parseFloat(window.getComputedStyle(probe).paddingTop) || 0;
    const unit = overlayTop > 0 || !window.CSS?.supports('height', '100dvh') ? '100vh' : '100dvh';
    if (probe.style.height !== unit) probe.style.height = unit;
    return probe.getBoundingClientRect().height || window.innerHeight;
  }
  function write(name, value) {
    if (written.get(name) === value) return;
    written.set(name, value);
    root.style.setProperty(name, value);
  }
  function update() {
    frame = 0;
    const viewport = window.visualViewport;
    const installed = standalone();
    const scale = viewport?.scale || 1;
    const unzoomed = Math.abs(scale - 1) <= 0.01;
    const visibleHeight = viewport ? viewport.height * scale : window.innerHeight;
    const width = viewport ? viewport.width * scale : window.innerWidth;
    const fullHeight = installed ? layoutHeight() : window.innerHeight;
    if (lastWidth && Math.abs(width - lastWidth) > 1) keyboardSession = null;
    let height = installed ? fullHeight : visibleHeight;
    let keyboardHeight = 0;
    if (viewport && unzoomed && keyboardSession) {
      // Compare with the pre-focus visual viewport, rather than an arbitrary
      // 100px threshold. Keep the same session while the keyboard animates out.
      if (visibleHeight < keyboardSession.visibleHeight - 1) {
        height = Math.min(keyboardSession.height, visibleHeight);
        keyboardHeight = Math.max(0, keyboardSession.height - height);
      } else if (!editable(document.activeElement)) {
        keyboardSession = null;
      }
    }
    if (!(height > 0) || !(width > 0)) return;
    const followPan = unzoomed && (!installed || keyboardHeight > 0);
    const display = installed ? 'standalone' : 'browser';
    if (written.get('display') !== display) {
      written.set('display', display);
      root.setAttribute('data-app-display', display);
    }
    write('--app-viewport-height', `${height}px`);
    write('--app-viewport-width', `${width}px`);
    write('--app-viewport-top', `${followPan ? viewport?.offsetTop || 0 : 0}px`);
    write('--app-viewport-left', `${followPan ? viewport?.offsetLeft || 0 : 0}px`);
    write('--app-keyboard-height', `${keyboardHeight}px`);
    write('--app-bottom-inset', keyboardHeight > 0 ? '0px' : 'env(safe-area-inset-bottom, 0px)');
    lastHeight = height;
    lastVisibleHeight = visibleHeight;
    lastWidth = width;
  }
  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(update);
  }
  function settle() {
    schedule();
    // WebKit can publish stale metrics during cold start, rotation and resume.
    [100, 350, 700].forEach(delay => window.setTimeout(schedule, delay));
  }
  function resetViewport() {
    keyboardSession = null;
    focusGeneration += 1;
    settle();
  }
  update();
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', resetViewport);
  window.addEventListener('pageshow', resetViewport);
  window.visualViewport?.addEventListener('resize', schedule);
  window.visualViewport?.addEventListener('scroll', schedule);
  displayMode?.addEventListener?.('change', resetViewport);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) resetViewport(); });
  document.addEventListener('focusin', () => {
    focusGeneration += 1;
    if (editable(document.activeElement) && !keyboardSession) {
      keyboardSession = { height: lastHeight, visibleHeight: lastVisibleHeight };
    }
    schedule();
  });
  document.addEventListener('focusout', () => {
    const generation = ++focusGeneration;
    schedule();
    // Wait for real resize events during dismissal. Recover separately from
    // WebKit's occasionally stale final metrics, without interrupting a new focus.
    window.setTimeout(() => {
      if (generation !== focusGeneration || editable(document.activeElement)) return;
      keyboardSession = null;
      if (standalone() && Math.abs((window.visualViewport?.scale || 1) - 1) <= 0.01) window.scrollTo(0, 0);
      schedule();
    }, 1000);
  });
})();
