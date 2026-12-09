// Kurzprüfung ohne Rechner (läuft auch auf GitHub): USB-Bibliothek lädt, Geräte lassen sich auflisten,
// und die fertige App enthält die USB-Bibliothek für das jeweilige System.
// Aufruf: node tools/usbsmoke.js [Ordner der fertigen App, z. B. dist/win-unpacked]
'use strict';
const fs = require('fs'), path = require('path');
const usb = require('usb');
const n = usb.getDeviceList().length;
console.log(`USB-Bibliothek geladen, ${n} Gerät(e) gefunden`);
const { Calculator } = require('../electron/nspire');
console.log('Rechner angeschlossen:', !!Calculator.find());
const dir = process.argv[2];
if (dir) {
  const find = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? find(path.join(d, e.name)) : [path.join(d, e.name)]);
  const libs = find(dir).filter(f => f.endsWith('.node') && f.includes('usb') && f.includes(process.platform) && f.includes(process.arch));
  console.log('USB-Bibliothek in der App:', libs.map(f => path.relative(dir, f)).join(', ') || '(fehlt)');
  if (!libs.length || libs.some(f => f.includes('app.asar' + path.sep))) { console.log('✘ USB-Bibliothek fehlt oder ist nicht entpackt'); process.exit(1); }
}
console.log('✔ USB-Kurzprüfung bestanden');
