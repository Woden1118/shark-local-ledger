// Read-only probe of the exact icon asset referenced by the deployed page.
// Private Sites credentials are accepted over hidden stdin, never saved or logged.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

if (process.stdin.isTTY) process.stdin.setRawMode(true);
console.log('Ready for font probe JSON on stdin (input is hidden).');
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', async (chunk) => {
  input += chunk;
  if (!/[\r\n]/.test(input)) return;
  process.stdin.pause();
  try {
    const { origin, authorization } = JSON.parse(input.trim());
    const flattened = path.resolve(__dirname, '../dist/assets');
    const nested = path.join(flattened, 'node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts');
    const folder = fs.readdirSync(flattened).some((name) => /^Ionicons\..*\.ttf$/.test(name)) ? flattened : nested;
    const filename = fs.readdirSync(folder).find((name) => /^Ionicons\..*\.ttf$/.test(name));
    const asset = '/' + path.relative(path.resolve(__dirname, '../dist'), path.join(folder, filename)).replaceAll(path.sep, '/');
    const response = await fetch(new URL(asset, origin), {
      headers: authorization ? { 'OAI-Sites-Authorization': `Bearer ${authorization}` } : {},
      signal: AbortSignal.timeout(15000),
    });
    const remote = Buffer.from(await response.arrayBuffer());
    const local = fs.readFileSync(path.join(folder, filename));
    const hash = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
    const same = hash(remote) === hash(local);
    console.log(JSON.stringify({ status: response.status, contentType: response.headers.get('content-type'), bytes: remote.length, matchesExportedFont: same }));
    if (!response.ok || !same) throw new Error('Published icon font differs from the exported font.');
    console.log('Published font verification passed.');
    process.exit(0);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
});
