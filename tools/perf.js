// Misst, wie flüssig die App ist, und vergleicht mit festen Zielen.
// Aufruf: npm run perf  (echte Dateien bleiben unberührt, gemessen wird in einem Wegwerf-Ordner)
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const TNS = require('../electron/tns');

const ms = t => Math.round(t * 10) / 10;
const time = (fn, n = 5) => { fn(); const t = performance.now(); for (let i = 0; i < n; i++) fn(); return (performance.now() - t) / n; };

/* ---------- Dokument mit 50 Seiten (2 Probleme à 25 Seiten, viel Text) ---------- */
const para = i => `Seite ${i}: ` + 'Die Ableitung von f(x)=x^2 ist f′(x)=2x. '.repeat(12);
const BIG = TNS._test.build([
  { name: 'Analysis', pages: Array.from({ length: 25 }, (_, i) => para(i + 1)) },
  { name: 'Geometrie', pages: Array.from({ length: 25 }, (_, i) => para(i + 26)) }
]);
const plan = [{ name: 'Geometrie', pages: Array.from({ length: 25 }, (_, i) => [1, i]) }, { name: 'Analysis', pages: Array.from({ length: 25 }, (_, i) => [0, 24 - i]) }];

const node = {
  docOpen: time(() => require('../electron/tns-jobs').open({ data: BIG })),
  docSave: time(() => TNS.rearrange(BIG, plan), 3)
};

/* ---------- App: Ordner mit 1000 Dateien, großes Dokument ---------- */
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'nspire-perf-'));
const many = path.join(T, 'Viele');
fs.mkdirSync(many);
for (let i = 0; i < 20; i++) fs.mkdirSync(path.join(many, `Ordner ${i + 1}`));
for (let i = 0; i < 1000; i++) fs.writeFileSync(path.join(many, `Datei ${String(i + 1).padStart(4, '0')}.tns`), 'x'.repeat(i % 50));
fs.writeFileSync(path.join(T, 'Gross.tns'), BIG);

const js = `
  const R = (await api("root")).path, out = {};
  const now = () => performance.now(), frame = () => new Promise(r => requestAnimationFrame(() => r()));
  let t = now(); await navigate(R + "/Viele"); await frame(); out.list = now() - t;
  t = now(); for (let i = 0; i < 5; i++) renderList(); out.render = (now() - t) / 5;
  t = now(); await load(true); await frame(); out.reload = now() - t;
  t = now(); selectOnly(S.items.slice(0, 500).map(i => i.path)); await frame(); out.select = now() - t;
  // Scrollen: 90 Bilder lang je 40 Pixel, längstes Bild messen
  const w = $("#listwrap"), gaps = []; let last = now();
  for (let i = 0; i < 90; i++) { w.scrollTop += 40; await frame(); const n = now(); gaps.push(n - last); last = n; }
  gaps.sort((a, b) => b - a); out.scrollMax = gaps[1]; out.scrollSlow = gaps.filter(g => g > 20).length;
  await navigate(R);
  t = now(); await SORT.show(R + "/Gross.tns"); await frame(); out.doc = now() - t;
  t = now(); for (let i = 0; i < 20; i++) { $("#srtbody").dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowDown", bubbles:true})); await frame(); } out.page = (now() - t) / 20;
  await SORT.hide();
  return JSON.stringify(out);`;

const bin = process.argv[2] || require('electron');
let output = '';
try {
  output = execFileSync(bin, process.argv[2] ? [] : ['.'], { cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 90000,
    env: { ...process.env, NSPIRE_SELFTEST_ROOT: T, NSPIRE_SELFTEST_JS: js } });
} finally { fs.rmSync(T, { recursive: true, force: true }); fs.rmSync(T + '-profil', { recursive: true, force: true }); }

const ready = +(/PERF ready (\d+)/.exec(output) || [])[1];
const m = /SELFTEST OK (\{.*\})/.exec(output);
if (!m) { console.log(output); console.log('✘ Messung fehlgeschlagen'); process.exit(1); }
const app = JSON.parse(m[1]);

const rows = [
  ['Start bis Fenster sichtbar', ready, 1000],
  ['Ordner mit 1020 Einträgen öffnen', app.list, 150],
  ['Liste neu zeichnen (1020 Einträge)', app.render, 50],
  ['Ordner neu einlesen (Fokus, ⌘R)', app.reload, 150],
  ['500 Einträge auswählen', app.select, 50],
  ['Scrollen: längstes Bild', app.scrollMax, 20],
  ['Scrollen: Bilder über 20 ms (von 90)', app.scrollSlow, 2, ''],
  ['Dokument mit 50 Seiten öffnen (App)', app.doc, 300],
  ['Nächste Seite zeigen', app.page, 20],
  ['.tns lesen samt Seiteninhalt, 50 Seiten', node.docOpen, 60],
  ['.tns sichern, 50 Seiten (Node)', node.docSave, 120]
];
let bad = 0;
console.log('\nMessung'.padEnd(44) + 'Ergebnis'.padStart(12) + 'Ziel'.padStart(10));
for (const [name, v, goal, unit = ' ms'] of rows) {
  const ok = v <= goal; if (!ok) bad++;
  console.log(`${ok ? '✔' : '✘'} ${name.padEnd(41)}${(ms(v) + unit).padStart(12)}${('≤ ' + goal + unit).padStart(10)}`);
}
console.log(bad ? `\n${bad} Ziel(e) verfehlt` : '\nAlle Ziele erreicht');
process.exit(0);
