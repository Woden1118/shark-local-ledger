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

  function standalone() {
    return window.navigator.standalone === true || displayMode?.matches === true;
  }
  function editable(element) {
    return element?.tagName === 'TEXTAREA' || element?.isContentEditable === true ||
      (element?.tagName === 'INPUT' && !/^(button|checkbox|radio|range|color|file|submit|reset|hidden)$/.test(element.type));
  }
  function layoutHeight() {
    // On edge-to-edge iOS launches, innerHeight / visualViewport can omit the
    // status-bar height. Measure vh independently instead of adding a guessed
    // number. Newer opaque-status-bar webviews have no top inset: use dvh there
    // so controls stay inside the area the OS actually gives the web app.
    const overlayTop = parseFloat(window.getComputedStyle(probe).paddingTop) || 0;
    probe.style.height = overlayTop > 0 || !window.CSS?.supports('height', '100dvh') ? '100vh' : '100dvh';
    return probe.getBoundingClientRect().height || window.innerHeight;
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
    const keyboard = !!viewport && editable(document.activeElement) && fullHeight - visibleHeight > 100;
    const height = installed && !keyboard ? fullHeight : visibleHeight;
    if (!(height > 0) || !(width > 0)) return;
    const followPan = unzoomed && (!installed || keyboard);
    root.setAttribute('data-app-display', installed ? 'standalone' : 'browser');
    root.style.setProperty('--app-viewport-height', `${height}px`);
    root.style.setProperty('--app-viewport-width', `${width}px`);
    root.style.setProperty('--app-viewport-top', `${followPan ? viewport?.offsetTop || 0 : 0}px`);
    root.style.setProperty('--app-viewport-left', `${followPan ? viewport?.offsetLeft || 0 : 0}px`);
    root.style.setProperty('--app-bottom-inset', keyboard ? '0px' : 'env(safe-area-inset-bottom, 0px)');
  }
  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(update);
  }
  function settle() {
    schedule();
    // WebKit can publish stale metrics during cold start, rotation and resume.
    [100, 350, 700].forEach(delay => window.setTimeout(schedule, delay));
  }
  update();
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', settle);
  window.addEventListener('pageshow', settle);
  window.visualViewport?.addEventListener('resize', schedule);
  window.visualViewport?.addEventListener('scroll', schedule);
  displayMode?.addEventListener?.('change', settle);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) settle(); });
  document.addEventListener('focusin', settle);
  document.addEventListener('focusout', () => {
    settle();
    window.setTimeout(() => {
      if (standalone() && !editable(document.activeElement) && Math.abs((window.visualViewport?.scale || 1) - 1) <= 0.01) {
        // Inner screen ScrollViews own app scrolling; release Safari's keyboard
        // document pan without changing their positions or the user's draft.
        window.scrollTo(0, 0);
      }
      schedule();
    }, 350);
  });
})();
