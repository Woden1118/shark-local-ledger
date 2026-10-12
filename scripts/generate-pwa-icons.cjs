// Draw the app's wallet mark directly as vector geometry, then encode PNGs.
// Uses Node built-ins so icon generation needs no extra package or image service.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const output = path.resolve(__dirname, '..', 'public', 'icons');
fs.mkdirSync(output, { recursive: true });
const yellow = [255, 218, 68];
const dark = [34, 34, 34];
const white = [255, 255, 255];

function roundedRect(x, y, left, top, width, height, radius) {
  if (x < left || x > left + width || y < top || y > top + height) return false;
  const dx = x - Math.max(left + radius, Math.min(x, left + width - radius));
  const dy = y - Math.max(top + radius, Math.min(y, top + height - radius));
  return dx * dx + dy * dy <= radius * radius;
}
function colorAt(x, y) {
  const badge = Math.hypot(x - 350, y - 344);
  if (badge <= 54) {
    if (badge > 45) return white;
    if ((Math.abs(x - 350) <= 6 && Math.abs(y - 344) <= 24)
      || (Math.abs(y - 344) <= 6 && Math.abs(x - 350) <= 24)) return dark;
    return yellow;
  }
  const outer = roundedRect(x, y, 112, 192, 272, 180, 30);
  const inner = roundedRect(x, y, 126, 206, 244, 152, 16);
  if (outer && !inner) return dark;
  if (roundedRect(x, y, 300, 250, 84, 64, 16)
    && !roundedRect(x, y, 314, 264, 56, 36, 5)) return dark;
  if (Math.hypot(x - 330, y - 282) <= 6) return dark;
  // A folded banknote above the wallet.
  if (x >= 132 && x <= 354 && Math.abs(y - (185 - (x - 132) * 0.18)) <= 7) return dark;
  if (x >= 347 && x <= 361 && y >= 145 && y <= 192) return dark;
  return yellow;
}
const crcTable = Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xEDB88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
function chunk(type, data) {
  const name = Buffer.from(type);
  let crc = 0xFFFFFFFF;
  for (const byte of Buffer.concat([name, data])) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4); checksum.writeUInt32BE((crc ^ 0xFFFFFFFF) >>> 0);
  return Buffer.concat([length, name, data, checksum]);
}
for (const [size, name] of [[192, 'icon-192.png'], [512, 'icon-512.png'], [180, 'apple-touch-icon.png']]) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const samples = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]
        .map(([dx, dy]) => colorAt((x + dx) * 512 / size, (y + dy) * 512 / size));
      const offset = y * (size * 3 + 1) + 1 + x * 3;
      for (let channel = 0; channel < 3; channel++) raw[offset + channel] = Math.round(samples.reduce((sum, color) => sum + color[channel], 0) / 4);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0); header.writeUInt32BE(size, 4);
  header[8] = 8; header[9] = 2;
  fs.writeFileSync(path.join(output, name), Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]));
}
console.log('Generated yellow wallet icons: 192, 512 and Apple 180 px');
