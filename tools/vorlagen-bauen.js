// Baut electron/vorlagen.json aus tools/referenz/Referenz-Seitentypen.tns.
// Das Referenzdokument wurde mit der TI-Nspire CX CAS Student Software 6.3 angelegt: Einfügen → je eine App
// pro Seite (1.1 Calculator, 1.2 Graphs, 1.3 Geometry, 1.4 Lists & Spreadsheet, 1.5 Data & Statistics,
// 1.6 Notes, 1.7 Vernier, 1.8 Python + Programm, 1.9 leere Seite; 2.1 leeres neues Problem).
// Aufruf: node tools/vorlagen-bauen.js
'use strict';
const fs = require('fs'), path = require('path');
const TNS = require('../electron/tns');
const d = TNS.readDocument(fs.readFileSync(path.join(__dirname, 'referenz', 'Referenz-Seitentypen.tns')));
const c = d.problems[0].cards;
const typeOf = card => (/<wdgt\b[^>]*\btype="([^"]+)"/.exec(card) || [])[1];
const want = { calculator: [0, 'TI.Scratchpad'], graphs: [1, 'TI.GeoGrapher'], geometry: [2, 'TI.GeoGrapher'], lists: [3, 'tabulator'],
  data: [4, 'TI.DataGrapher'], notes: [5, 'TI.Notepad'], leer: [8, 'TI.Placeholder'] };
const out = {};
for (const [k, [i, t]] of Object.entries(want)) {
  if (typeOf(c[i]) !== t) throw new Error(`Seite 1.${i + 1} ist nicht ${t}`);
  out[k] = c[i];
}
// Data & Statistics: Beschriftung zeigt auf Vernier-Daten des Referenzdokuments – leer lassen
out.data = out.data.replace(/<dg:Caption>[^<]*<\/dg:Caption>/, '<dg:Caption></dg:Caption>');
// Problemkopf und -ende eines neuen, leeren Problems
out.problem = { head: d.problems[1].head, tail: d.problems[1].tail };
fs.writeFileSync(path.join(__dirname, '..', 'electron', 'vorlagen.json'), JSON.stringify(out, null, 1) + '\n');
console.log('electron/vorlagen.json:', Object.keys(out).join(', '));

// Leeres Grunddokument für neu erzeugte Dokumente (KI-Leiste): ein Problem mit einer leeren Seite,
// ohne die Python-Datei des Referenzdokuments
const leer = TNS.rearrange(fs.readFileSync(path.join(__dirname, 'referenz', 'Referenz-Seitentypen.tns')), [{ pages: [{ make: { type: 'leer' } }] }]);
const box = TNS.readContainer(leer);
box.entries = box.entries.filter(e => !/\.pyt?$/i.test(e.name));
fs.writeFileSync(path.join(__dirname, '..', 'electron', 'leer.tns'), TNS.writeContainer(box));
console.log('electron/leer.tns:', box.entries.map(e => e.name).join(', '));
