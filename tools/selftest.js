// Startet die App mit einem Wegwerf-Ordner und prüft die Dateibefehle (echte Dateien bleiben unberührt).
// Aufruf: npm test  (oder: node tools/selftest.js <Pfad zur fertigen App-Datei>)
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const T = fs.mkdtempSync(path.join(os.tmpdir(), 'nspire-test-'));
fs.mkdirSync(path.join(T, 'Mathe')); fs.mkdirSync(path.join(T, 'Physik'));
fs.writeFileSync(path.join(T, 'Mathe', 'Funktionen.tns'), 'a');
fs.writeFileSync(path.join(T, 'Notizen.tns'), 'bb');
const ext = path.join(T, '..', path.basename(T) + '-extern'); fs.mkdirSync(path.join(ext, 'Ordner'), { recursive: true });
fs.writeFileSync(path.join(ext, 'Ordner', 'x.tns'), 'x');

const js = `
  const R = (await api("root")).path, out = [];
  const names = async p => (await api("list", {path:p})).map(i => i.name + (i.dir ? "/" + i.count : "")).sort().join(",");
  out.push("root=" + await names(R));
  const nf = await api("mkdir", {parent:R, name:"Neuer Ordner"});
  const rn = await api("rename", {path:nf, name:"Vorlagen"});
  await api("move", {paths:[R + "/Notizen.tns"], dest:rn});
  await api("copy", {paths:[R + "/Mathe/Funktionen.tns"], dest:R + "/Mathe"});
  await api("importData", {dest:R + "/Physik", name:"neu.tns", data:btoa("hallo")});
  await api("importPaths", {dest:R, paths:[${JSON.stringify(path.join(ext, 'Ordner'))}]});
  out.push("after=" + await names(R));
  out.push("Vorlagen=" + await names(rn) + " | Mathe=" + await names(R + "/Mathe") + " | Physik=" + await names(R + "/Physik") + " | Ordner=" + await names(R + "/Ordner"));
  try { await api("move", {paths:[R + "/Mathe"], dest:R + "/Mathe"}); out.push("FEHLER: self-move erlaubt"); } catch (e) { out.push("self-move blockiert: " + e.message); }
  try { await api("list", {path:R + "/.."}); out.push("FEHLER: Zugriff ausserhalb erlaubt"); } catch (e) { out.push("ausserhalb blockiert: " + e.message); }
  try { await api("rename", {path:R + "/Mathe", name:"a/b"}); out.push("FEHLER: ungültiger Name erlaubt"); } catch (e) { out.push("ungültiger Name blockiert"); }
  return out.join("\\n");`;

// Übersetzung von Formeln in Tastendrücke (ohne Rechner prüfbar)
const { textToStrokes } = require('../electron/keys');
const typed = (t, o) => { const r = textToStrokes(t, o); return r.bad.length ? 'BAD ' + r.bad.join('') : r.strokes.map(k => typeof k === 'string' ? `<${k}>` : String.fromCodePoint(k.cp)).join(''); };
const keyCases = [
  ['x^2+1', 'x^2<RIGHT>+1'],
  ['x=(-b+√(b²-4ac))/(2a)', 'x=(<NEG>b+sqrt(b^2<RIGHT>-4ac))/(2a)'],
  ['e^(-x^2)*2', 'e^<NEG>x^2<RIGHT><RIGHT>*2'],
  ['(x+1)^(n+1)', '(x+1)^n+1<RIGHT>'],
  ['2^10x', '2^10<RIGHT>x'],
  ['5-3', '5-3'],
  ['a\nb\n', 'a<ENTER>b'],
  ['hi 🙂', 'BAD 🙂']
];
const keyFails = keyCases.filter(([t, want]) => typed(t) !== want);
for (const [t, want] of keyFails) console.log(`✘ Tasten für ${JSON.stringify(t)}: ${typed(t)} statt ${want}`);
if (typed('a^2-1', { mode: 'text' }) !== 'a^2-1') keyFails.push('text');
const { isTiProcess } = require('../electron/calc');
if (!isTiProcess('/Applications/TI-Nspire CX CAS Student Software.app/Contents/MacOS/JavaAppLauncher') || isTiProcess('/Users/x/TI-nspire Files/node'))
  { console.log('✘ Erkennung der TI-Software'); keyFails.push('ti'); }

// Jede Taste des Tastenfelds muss auf einen bekannten Tastencode zeigen
const { KEYS } = require('../electron/keys');
const keypad = new Function(fs.readFileSync(path.join(__dirname, '..', 'src', 'tasten.js'), 'utf8') + '\nreturn KEYPAD.all;')();
const unknown = [];
const walk = a => {
  if (typeof a === 'string') { if (!(a in KEYS)) unknown.push(a); }
  else if (a && a.seq) a.seq.forEach(walk);
  else if (a && a.pick) a.pick.forEach(([, x]) => walk(x));
};
keypad.forEach(d => [d.main, d.ctrl, d.shift].forEach(walk));
if (unknown.length || keypad.length < 70) { console.log('✘ Tastenfeld:', keypad.length, 'Tasten, unbekannt:', unknown.join(' ')); keyFails.push('pad'); }

const bin = process.argv[2] || require('electron');
const args = process.argv[2] ? [] : ['.'];
let output;
try {
  output = execFileSync(bin, args, { cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 60000,
    env: { ...process.env, NSPIRE_SELFTEST_ROOT: T, NSPIRE_SELFTEST_JS: js } });
} finally {
  fs.rmSync(T, { recursive: true, force: true }); fs.rmSync(ext, { recursive: true, force: true });
}
const line = output.split('\n').filter(l => !/^\s*$/.test(l)).join('\n');
console.log(line);
const expected = [
  'root=Mathe/1,Notizen.tns,Physik/0',
  'after=Mathe/2,Ordner/1,Physik/1,Vorlagen/1',
  'Vorlagen=Notizen.tns | Mathe=Funktionen (2).tns,Funktionen.tns | Physik=neu.tns | Ordner=x.tns',
  'self-move blockiert', 'ausserhalb blockiert', 'ungültiger Name blockiert'
];
const ok = !keyFails.length && output.includes('SELFTEST OK') && expected.every(e => output.includes(e)) && !output.includes('FEHLER');
console.log(ok ? '\n✔ Alle Tests bestanden' : '\n✘ Test fehlgeschlagen');
process.exit(ok ? 0 : 1);
