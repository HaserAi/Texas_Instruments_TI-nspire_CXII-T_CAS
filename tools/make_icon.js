'use strict';
// Erzeugt alle App-Symbole aus tools/icon-svg.js. Aufruf: npx electron tools/make_icon.js
//   assets/icon/icon.icns   macOS (16–1024, bis 32 px die vereinfachte Zeichnung)
//   assets/icon/icon.ico    Windows (16–256, bis 32 px die vereinfachte Zeichnung)
//   assets/icon.png         Fenstersymbol (512)
//   assets/icon/*.svg       die Vorlagen, zum Ansehen und für die Website
// Gezeichnet wird mit Chromium aus Electron, damit das Ergebnis auf jedem System gleich aussieht.
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const { iconSvg } = require('./icon-svg');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'assets', 'icon');
const SMALL = 32;   // bis zu dieser Grösse die vereinfachte Zeichnung

async function render(win, svg, n){
  const url = await win.webContents.executeJavaScript(`(async () => {
    const img = new Image();
    img.src = 'data:image/svg+xml;base64,' + ${JSON.stringify(Buffer.from(svg).toString('base64'))};
    await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = ${n};
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, ${n}, ${n});
    return c.toDataURL('image/png');
  })()`);
  return Buffer.from(url.split(',')[1], 'base64');
}

// .icns: Kopf „icns“ + Gesamtlänge, danach je Eintrag Typ + Länge + PNG
function icns(entries){
  const parts = entries.map(([type, png]) => {
    const head = Buffer.alloc(8); head.write(type, 0, 'ascii'); head.writeUInt32BE(png.length + 8, 4);
    return Buffer.concat([head, png]);
  });
  const head = Buffer.alloc(8); head.write('icns', 0, 'ascii');
  head.writeUInt32BE(8 + parts.reduce((s, p) => s + p.length, 0), 4);
  return Buffer.concat([head, ...parts]);
}

// .ico mit PNG-Einträgen (Windows Vista und neuer)
function ico(entries){
  const head = Buffer.alloc(6); head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(entries.length, 4);
  let offset = 6 + 16 * entries.length;
  const dir = entries.map(([n, png]) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(n >= 256 ? 0 : n, 0); e.writeUInt8(n >= 256 ? 0 : n, 1);
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(png.length, 8); e.writeUInt32LE(offset, 12);
    offset += png.length;
    return e;
  });
  return Buffer.concat([head, ...dir, ...entries.map(([, png]) => png)]);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await win.loadURL('about:blank');
  const svg = (plate, n) => iconSvg({ plate, size: n <= SMALL ? 'small' : 'big' });
  const png = (plate, n) => render(win, svg(plate, n), n);

  fs.mkdirSync(OUT, { recursive: true });
  for (const plate of ['mac', 'win']) for (const size of ['big', 'small']) {
    const name = `icon${plate === 'win' ? '-win' : ''}${size === 'small' ? '-small' : ''}.svg`;
    fs.writeFileSync(path.join(OUT, name), iconSvg({ plate, size }));
  }

  // macOS: Typen nach Apple (icp4 = 16, ic11 = 16@2x usw.)
  const mac = [['icp4', 16], ['ic11', 32], ['icp5', 32], ['ic12', 64], ['ic07', 128], ['ic13', 256],
               ['ic08', 256], ['ic14', 512], ['ic09', 512], ['ic10', 1024]];
  const macPng = [];
  for (const [type, n] of mac) macPng.push([type, await png('mac', n)]);
  fs.writeFileSync(path.join(OUT, 'icon.icns'), icns(macPng));

  const winPng = [];
  for (const n of [16, 24, 32, 48, 64, 128, 256]) winPng.push([n, await png('win', n)]);
  fs.writeFileSync(path.join(OUT, 'icon.ico'), ico(winPng));

  fs.writeFileSync(path.join(ROOT, 'assets', 'icon.png'), await png('win', 512));
  fs.writeFileSync(path.join(OUT, 'icon-1024.png'), await png('mac', 1024));

  // Vorschau aller Grössen (nicht eingecheckt)
  if (process.argv.includes('--preview')) {
    const dir = path.join(ROOT, 'build', 'icon-preview'); fs.mkdirSync(dir, { recursive: true });
    for (const [type, buf] of macPng) fs.writeFileSync(path.join(dir, `mac-${type}.png`), buf);
    for (const [n, buf] of winPng) fs.writeFileSync(path.join(dir, `win-${n}.png`), buf);
  }
  console.log('Symbole geschrieben:', path.relative(ROOT, OUT));
  app.quit();
});
