const QRCode = require('qrcode');
const path = require('path');
const fs = require('fs');

const url = process.argv[2];
const outPath = path.join(__dirname, '.expo', 'expo-go-qr.png');

async function run() {
  if (!url || !/^exps?:\/\//.test(url)) {
    throw new Error('Usage: node generate_qr.js <Expo Go URL from the running terminal>');
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await QRCode.toFile(outPath, url, { width: 400, margin: 2 });
  const stringQR = await QRCode.toString(url, { type: 'terminal', small: true });
  console.log('Expo Go: ' + url);
  console.log(stringQR);
  console.log('Saved image to: ' + outPath);
}

run().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
