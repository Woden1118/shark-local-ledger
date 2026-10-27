// Run before React so Safari's changing toolbar and software keyboard cannot
// leave the app or React Native Web's portal outside the visible viewport.
(function () {
  const root = document.documentElement;
  let frame = 0;
  function update() {
    frame = 0;
    const viewport = window.visualViewport;
    // Convert a zoomed viewport back to CSS layout size. Keep tracking height
    // so closing the keyboard while zoomed cannot leave a stale short root.
    const scale = viewport?.scale || 1;
    const unzoomed = Math.abs(scale - 1) <= 0.01;
    const height = viewport ? viewport.height * scale : window.innerHeight;
    const width = viewport ? viewport.width * scale : window.innerWidth;
    if (!(height > 0) || !(width > 0)) return;
    root.style.setProperty('--app-viewport-height', `${height}px`);
    root.style.setProperty('--app-viewport-width', `${width}px`);
    root.style.setProperty('--app-viewport-top', `${unzoomed ? viewport?.offsetTop || 0 : 0}px`);
    root.style.setProperty('--app-viewport-left', `${unzoomed ? viewport?.offsetLeft || 0 : 0}px`);
  }
  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(update);
  }
  update();
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', schedule);
  window.addEventListener('pageshow', schedule);
  window.visualViewport?.addEventListener('resize', schedule);
  window.visualViewport?.addEventListener('scroll', schedule);
  document.addEventListener('focusout', () => window.setTimeout(schedule, 250));
})();
