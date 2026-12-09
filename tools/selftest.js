// Startet die App mit einem Wegwerf-Ordner und prüft die Dateibefehle (echte Dateien bleiben unberührt).
// Aufruf: npm test  (oder: node tools/selftest.js <Pfad zur fertigen App-Datei>)
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const T = fs.mkdtempSync(path.join(os.tmpdir(), 'nspire-test-'));
fs.mkdirSync(path.join(T, 'Mathe')); fs.mkdirSync(path.join(T, 'Physik'));
fs.writeFileSync(path.join(T, 'Mathe', 'Funktionen.tns'), 'a');
fs.writeFileSync(path.join(T, 'Notizen.tns'), 'bb');
// Kleines .tns-Dokument für den Seitensortierer: 2 Probleme mit 3 und 2 Seiten
const TNS = require('../electron/tns');
fs.writeFileSync(path.join(T, 'Sortieren.tns'), TNS._test.build([{ name: 'Erstes', pages: ['Alpha', 'Beta', 'Gamma'] }, { name: 'Zweites', pages: ['Delta', 'Epsilon'] }]));
const ext = path.join(T, '..', path.basename(T) + '-extern'); fs.mkdirSync(path.join(ext, 'Ordner'), { recursive: true });
fs.writeFileSync(path.join(ext, 'Ordner', 'x.tns'), 'x');

const js = `
  const R = (await api("root")).path, out = [];
  if (MENUS.Hilfe.includes("checkUpdates") && enabled("checkUpdates")) out.push("Update-Menü verfügbar");
  showUpdate({state:"download", version:"9.9.9", done:50, total:200});
  const upd1 = !$("#upd").hidden && $("#updtext").textContent === "Update 9.9.9 wird geladen … 25 %";
  showUpdate({state:"ready", version:"9.9.9"});
  const upd2 = $("#upd").classList.contains("ready") && $("#updbar").hidden;
  showUpdate(null);
  if (upd1 && upd2 && $("#upd").hidden) out.push("Update-Anzeige ok");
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
  // Seitensortierer: Datei-Ebene
  const D = R + "/Sortieren.tns", fmt = d => d.problems.map(p => p.name + "[" + p.pages.map(g => g.text).join(",") + "]").join("|");
  const d0 = await api("docOpen", {path:D});
  const d1 = await api("docSave", {token:d0.token, plan:[{name:"Zweites", pages:[[1,0],[1,1]]}, {name:"Erstes", pages:[[0,2],[0,0],[0,1]]}]});
  out.push("sort1=" + fmt(await api("docOpen", {path:D})));
  const o1 = await api("docOpen", {path:D}), o2 = await api("docOpen", {path:D});
  await api("docSave", {token:o1.token, plan:[{name:"Zweites", pages:[[0,1],[0,0]]}, {name:"Erstes", pages:[[1,0],[1,1],[1,2]]}]});
  try { await api("docSave", {token:o2.token, plan:[{pages:[[0,0]]}]}); out.push("FEHLER: veraltete Fassung gesichert"); } catch (e) { out.push(/inzwischen geändert/.test(e.message) ? "veraltet blockiert" : "FEHLER " + e.message); }
  try { await api("docOpen", {path:R + "/Mathe/Funktionen.tns"}); out.push("FEHLER: kaputte Datei geöffnet"); } catch (e) { out.push("kaputt erkannt"); }
  // Seitensortierer: Oberfläche (Kachel wählen, mit ⌥→ verschieben, sichern)
  await SORT.show(D);
  const tiles = document.querySelectorAll("#srtlist .tile");
  tiles[0].dispatchEvent(new MouseEvent("mousedown", {bubbles:true, button:0}));
  const seen = () => $("#pgtab").textContent + " " + $("#pgscr").textContent.trim();
  const v1 = seen();
  $("#srtbody").dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowRight", altKey:true, bubbles:true}));
  const v2 = seen();
  $("#srtbody").dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowDown", bubbles:true}));
  out.push("ansicht=" + v1 + " → " + v2 + " → " + seen() + ", " + document.querySelectorAll("#srtlist .thumb .pg").length + " Vorschaubilder");
  const dirtyShown = $("#srtinfo").textContent.includes("Nicht gesichert");
  await SORT.save(false);
  out.push("ui=" + tiles.length + " Kacheln, " + (dirtyShown ? "ungesichert angezeigt" : "-") + " | " + fmt(await api("docOpen", {path:D})));
  await SORT.save(true);
  await SORT.hide();
  out.push("kopie=" + (await api("list", {path:R})).filter(i => i.name.startsWith("Sortieren")).map(i => i.name).sort().join(","));
  out.push("sicherungen=" + (await api("list", {path:R + "/.Sicherungen"})).length + " sortierer=" + !document.body.classList.contains("srt"));
  // Einfügen und Bearbeiten (1.6): Notes-Seite einfügen und schreiben, Python-Seite anlegen, vorhandene Notes-Seite ändern
  try {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const pick = label => { const mi = [...document.querySelectorAll(".menu .mi")].find(m => m.textContent.startsWith(label)); mi.dispatchEvent(new MouseEvent("mouseup", {bubbles:true})); };
    await SORT.show(D);
    document.querySelectorAll("#srtlist .tile")[0].dispatchEvent(new MouseEvent("mousedown", {bubbles:true, button:0}));
    $("#srtins").click(); pick("Notes");
    const ok1 = !$("#pgedit").hidden && !!document.querySelector(".ednotes");
    document.querySelector(".ednotes").innerHTML = "<div><b>Fett</b> und <i>schräg</i> x<sup>2</sup></div><div><br></div><div>Zeile &amp; &lt;3&gt;</div>";
    $("#edok").click();
    $("#srtins").click(); pick("Python");
    await wait(50);
    $(".modal #nmname").value = "rechne"; $(".modal .pri").click();
    await wait(50);
    document.querySelector(".edcode").value = "def f(x):\\n  return x*2\\nprint(f(21))"; $("#edok").click();
    document.querySelectorAll("#srtlist .tile")[0].dispatchEvent(new MouseEvent("mousedown", {bubbles:true, button:0}));
    $("#srtedit").click();
    document.querySelector(".ednotes").innerHTML = "<div>Neu: <u>unter</u></div>";
    $("#edok").click();
    const tags = [...document.querySelectorAll("#srtlist .newp")].map(e => e.textContent).join(",");
    await SORT.save(false);
    const d = await api("docOpen", {path:D}), pg = d.problems[0].pages;
    const runs = g => g.content.panes[0].paras.map(p => p.runs.map(r => (r.b ? "*" : "") + (r.i ? "/" : "") + (r.u ? "_" : "") + (r.sup ? "^" : "") + r.t).join("")).join("|");
    out.push("einfuegen=" + (ok1 ? "editor" : "-") + " " + tags + " | " + pg.map(g => g.apps.join("+")).join(",") + " | " + runs(pg[0]) + " | " + runs(pg[1])
      + " | " + pg[2].content.panes[0].name + ":" + JSON.stringify(pg[2].content.panes[0].code) + " | py=" + d.pyFiles.join(","));
    await SORT.hide();
  } catch (e) { out.push("FEHLER einfuegen: " + e.message + " " + (e.stack || "").split("\\n")[1]); }

  // Die Rechneroberfläche mit einer simulierten Verbindung prüfen, ohne Tasten an Hardware zu senden.
  const originalApi = api, priorStatus = S.calc, strokes = [];
  api = async (cmd, args) => {
    if (cmd === "calcScreen") return {unchanged:true};
    if (cmd === "calcKeys") { strokes.push(...args.keys); return; }
    return originalApi(cmd, args);
  };
  try {
    S.calc = {state:"ready", root:{path:CALC, name:"Testrechner"}};
    CTL.show();
    const ctrl = $('#pad [data-mod="CTRL"]');
    const square = [...document.querySelectorAll("#pad .key-main")].find(e => e.textContent === "x²").parentElement;
    const visibleText = key => [...key.querySelectorAll(".key-main, .key-alt")]
      .filter(e => getComputedStyle(e).display !== "none").map(e => e.textContent).join("");
    if (visibleText(square) !== "x²") throw Error("Falsche Grundfunktion");
    ctrl.click();
    if (visibleText(square) !== "√" || ctrl.getAttribute("aria-pressed") !== "true") throw Error("Ctrl-Taste schaltet die Beschriftung nicht um");
    square.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    if (visibleText(square) !== "x²" || strokes.join(",") !== "CTRL_SQUARE") throw Error("Ctrl-Taste sendet nicht die Wurzelfunktion");
    window.dispatchEvent(new KeyboardEvent("keydown", {key:"Control"}));
    window.dispatchEvent(new KeyboardEvent("keyup", {key:"Control"}));
    if (visibleText(square) !== "√") throw Error("Ctrl der Computertastatur schaltet nicht um");
    square.click();
    if (strokes.join(",") !== "CTRL_SQUARE,CTRL_SQUARE" || visibleText(square) !== "x²") throw Error("Ctrl der Computertastatur sendet nicht die Wurzelfunktion");
    const template = $('#pad button[title^="Mathematische Vorlagen"]');
    const space = $('#pad button[title^="Leerzeichen"]');
    template.click();
    ctrl.click();
    if (visibleText(space) !== "_") throw Error("Unterstrich fehlt in der Ctrl-Ebene");
    space.click();
    await new Promise(resolve => setTimeout(resolve, 0));
    if (strokes.slice(2).join(",") !== "TEMPLATE,CTRL_SPACE") throw Error("Vorlage oder Unterstrich senden die falsche Taste");
    const surface = {imageSmoothingEnabled:false, drawImage(){}};
    makeUpscaler({width:10, height:10, getContext:type => type === "2d" ? surface : null})(document.createElement("canvas"));
    if ($("#soft") || !surface.imageSmoothingEnabled) throw Error("Glättung ist nicht durchgehend aktiv");
    if (!['#1766ad','#73b4ed'].includes(getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())) throw Error("Blauer Akzent fehlt");
    out.push("Rechnersteuerung: Ctrl schaltet auf Wurzel, Glättung aktiv, blauer Akzent");
  } finally {
    api = originalApi;
    S.calc = priorStatus;
    CTL.hide();
  }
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
  'Update-Menü verfügbar',
  'Update-Anzeige ok',
  'Rechnersteuerung: Ctrl schaltet auf Wurzel, Glättung aktiv, blauer Akzent',
  'root=Mathe/1,Notizen.tns,Physik/0,Sortieren.tns',
  'after=Mathe/2,Ordner/1,Physik/1,Sortieren.tns,Vorlagen/1',
  'Vorlagen=Notizen.tns | Mathe=Funktionen (2).tns,Funktionen.tns | Physik=neu.tns | Ordner=x.tns',
  'self-move blockiert', 'ausserhalb blockiert', 'ungültiger Name blockiert',
  'sort1=Zweites[Delta,Epsilon]|Erstes[Gamma,Alpha,Beta]', 'veraltet blockiert', 'kaputt erkannt',
  'ansicht=1.1 Epsilon → 1.2 Epsilon → 2.1 Gamma, 5 Vorschaubilder',
  'ui=5 Kacheln, ungesichert angezeigt | Zweites[Delta,Epsilon]|Erstes[Gamma,Alpha,Beta]',
  'kopie=Sortieren (sortiert).tns,Sortieren.tns', 'sicherungen=3 sortierer=true',
  'einfuegen=editor geändert,neu,neu | Notes,Notes,Python,Notes | Neu: _unter | *Fett und /schräg x^2||Zeile & <3> | rechne.py:"def f(x):\\n  return x*2\\nprint(f(21))" | py=rechne.py'
];
const ok = !keyFails.length && output.includes('SELFTEST OK') && expected.every(e => output.includes(e)) && !output.includes('FEHLER');
console.log(ok ? '\n✔ Alle Tests bestanden' : '\n✘ Test fehlgeschlagen');
process.exit(ok ? 0 : 1);
