const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist');
const indexPath = path.join(output, 'index.html');
if (!fs.existsSync(indexPath)) throw new Error('Run Expo web export before building the PWA.');

// Some static hosts omit paths containing node_modules. Expo exports fonts and
// router images under that name; publish them as ordinary, hashed asset files.
const assetRoot = path.join(output, 'assets');
const relocated = [];
if (fs.existsSync(assetRoot)) {
  for (const file of listFiles(assetRoot)) {
    const destination = path.join(assetRoot, path.basename(file));
    if (file === destination) continue;
    if (!destination.startsWith(assetRoot + path.sep)) throw new Error('Asset must stay inside dist/assets.');
    if (fs.existsSync(destination)) {
      if (!fs.readFileSync(file).equals(fs.readFileSync(destination))) throw new Error(`Conflicting exported asset: ${path.basename(file)}`);
      fs.unlinkSync(file);
    } else fs.renameSync(file, destination);
    relocated.push([
      '/' + path.relative(output, file).replaceAll(path.sep, '/'),
      '/assets/' + path.basename(file),
    ]);
  }
  function removeEmptyDirectories(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const nested = path.join(directory, entry.name);
      removeEmptyDirectories(nested);
      if (fs.readdirSync(nested).length === 0) fs.rmdirSync(nested);
    }
  }
  removeEmptyDirectories(assetRoot);
}
if (relocated.length) {
  for (const file of listFiles(output).filter((name) => /\.(js|css|html|json)$/.test(name))) {
    let text = fs.readFileSync(file, 'utf8');
    for (const [before, after] of relocated) text = text.replaceAll(before, after);
    fs.writeFileSync(file, text);
  }
}
// Rewriting URLs changes the bundle, so its immutable URL must change too.
const bundleDirectory = path.join(output, '_expo/static/js/web');
for (const entry of fs.readdirSync(bundleDirectory).filter((name) => /^entry-[a-f0-9]+\.js$/.test(name))) {
  const bundle = path.join(bundleDirectory, entry);
  const digest = crypto.createHash('sha256').update(fs.readFileSync(bundle)).digest('hex').slice(0, 32);
  const renamed = `entry-${digest}.js`;
  if (entry === renamed) continue;
  fs.renameSync(bundle, path.join(bundleDirectory, renamed));
  fs.writeFileSync(indexPath, fs.readFileSync(indexPath, 'utf8').replaceAll(entry, renamed));
}

let html = fs.readFileSync(indexPath, 'utf8');
html = html.replace(/\s*<!-- shark-pwa -->[\s\S]*?<!-- \/shark-pwa -->/g, '');
html = html.replace(/<html[^>]*>/, '<html lang="zh-CN">');
html = html.replace(/<title>[^<]*<\/title>/, '<title>Woden 记账本</title>');
html = html.replace(/<meta[^>]*name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">');
html = html.replace(/\s*<\/head>/, `
<!-- shark-pwa -->
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" type="image/png" href="/icons/icon-192.png">
<link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png">
<meta name="theme-color" content="#FFDF3F">
<meta name="color-scheme" content="light">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Woden 记账本">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<style id="shark-viewport">
html, body { margin: 0; width: 100%; height: 100vh; overflow: hidden; -webkit-text-size-adjust: 100%; color-scheme: light; }
html { background: #FFDF3F; }
body { background: #FFFFFF; }
#root { position: fixed; top: var(--app-viewport-top, 0px); left: var(--app-viewport-left, 0px); width: var(--app-viewport-width, 100%); height: var(--app-viewport-height, 100%); min-height: 0; overflow: hidden; }
@supports (height: 100dvh) { #root { height: var(--app-viewport-height, 100dvh); } }
/* A fixed root can be clipped to a stale, shorter iOS standalone viewport. */
html[data-app-display="standalone"] #root { position: relative; }
[data-testid="entry-remark-input"] { outline: none; resize: none; box-shadow: none; -webkit-appearance: none; appearance: none; }
[data-local-picker]:focus-within { outline: 2px solid #ECC427; outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { [data-entry-backdrop] { transition: none !important; } }
/* Native Web modals are portals outside #root and need the same bounds. */
[role="dialog"][aria-modal="true"] { top: var(--app-viewport-top, 0px) !important; left: var(--app-viewport-left, 0px) !important; bottom: auto !important; right: auto !important; width: var(--app-viewport-width, 100%) !important; height: var(--app-viewport-height, 100%) !important; max-height: var(--app-viewport-height, 100%) !important; }
@supports (height: 100dvh) { [role="dialog"][aria-modal="true"] { height: var(--app-viewport-height, 100dvh) !important; max-height: var(--app-viewport-height, 100dvh) !important; } }
</style>
<script src="/app-viewport.js"></script>
<!-- /shark-pwa -->
</head>`);
fs.writeFileSync(indexPath, html);

// Expo can leave an unreferenced hashed entry beside the one used by index.html.
// Keep only the active entry so offline installs do not cache an obsolete build.
for (const entry of fs.readdirSync(bundleDirectory).filter((name) => /^entry-[a-f0-9]+\.js$/.test(name))) {
  if (!html.includes(entry)) fs.unlinkSync(path.join(bundleDirectory, entry));
}

function listFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(fullPath) : [fullPath];
  });
}

const files = listFiles(output).filter((file) =>
  // Recovery is intentionally network-only. Treating its HTML as a binary
  // asset would reject a valid text/html response and fail the whole install.
  !['sw.js', 'pwa-version.json', '_headers', '_redirects', 'metadata.json', 'repair.html'].includes(path.basename(file))
  && !file.endsWith('.map')
).sort();
const hash = crypto.createHash('sha256');
const workerTemplate = fs.readFileSync(path.join(__dirname, 'service-worker.js'), 'utf8');
hash.update(workerTemplate);
for (const file of files) {
  hash.update(path.relative(output, file).replaceAll(path.sep, '/'));
  hash.update(fs.readFileSync(file));
}
const version = hash.digest('hex').slice(0, 20);
const assets = files.map((file) => '/' + path.relative(output, file).replaceAll(path.sep, '/'));
const worker = workerTemplate
  .replace('__CACHE_VERSION__', JSON.stringify(version))
  .replace('__PRECACHE_MANIFEST__', JSON.stringify(assets));
fs.writeFileSync(path.join(output, 'sw.js'), worker);
fs.writeFileSync(path.join(output, 'pwa-version.json'), JSON.stringify({ version, assets: assets.length }));
console.log(`PWA ready: ${assets.length} local resources, version ${version}`);
