const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const directory = path.resolve(__dirname, '..', 'dist');
const port = Number(process.env.PWA_PORT || 8090);
const types = {
  '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
  '.webmanifest': 'application/manifest+json', '.json': 'application/json',
  '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
};

http.createServer((request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405).end();
    return;
  }
  let pathname;
  try { pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); }
  catch { response.writeHead(400).end(); return; }
  const filename = path.resolve(directory, '.' + pathname);
  if (!filename.startsWith(directory + path.sep) && filename !== directory) {
    response.writeHead(403).end();
    return;
  }
  const routes = ['/', '/charts', '/books', '/settings'];
  const target = routes.includes(pathname.replace(/\/$/, '') || '/')
    ? path.join(directory, 'index.html') : filename;
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, {
    'Content-Type': `${types[path.extname(target)] || 'application/octet-stream'}; charset=utf-8`,
    'Cache-Control': 'no-store',
    'Service-Worker-Allowed': '/',
  });
  if (request.method === 'HEAD') response.end();
  else fs.createReadStream(target).pipe(response);
}).listen(port, '127.0.0.1', () => console.log(`PWA preview: http://localhost:${port}`));
