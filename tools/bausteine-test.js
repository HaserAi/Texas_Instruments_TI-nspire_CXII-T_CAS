// Prüft neue und bearbeitete Seiten (electron/bausteine.js, TNS.rearrange) an einem Dokument aus der TI-Software
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const TNS = require('../electron/tns');
const JOBS = require('../electron/tns-jobs');

const REF = fs.readFileSync(path.join(__dirname, 'referenz', 'Referenz-Seitentypen.tns'));
const save = plan => JOBS.save({ data: REF, plan });
const apps = v => v.problems.map(p => p.pages.map(g => g.apps.join('+')).join(','));
const pane = (v, p, g, i = 0) => v.problems[p].pages[g].content.panes[i];
const keep = n => Array.from({ length: n }, (_, i) => [0, i]);

test('Jede Art von Seite lässt sich einfügen, auch in einem neuen Problem', () => {
  const types = ['calculator', 'graphs', 'geometry', 'lists', 'data', 'notes', 'leer'];
  const v = save([{ name: '', pages: keep(9) }, { name: 'Neu', pages: types.map(type => ({ make: { type } })) }]);
  assert.deepStrictEqual(apps(v)[1], 'Calculator,Graphs,Geometry,Lists & Spreadsheet,Data & Statistics,Notes,Leer');
  assert.strictEqual(v.problems[1].name, 'Neu');
  // neue Seiten bekommen eigene Kennungen, nicht die der Vorlage
  const guids = [...TNS.readDocument(v.data).problems[1].cards.join('').matchAll(/guid>([0-9A-F]{32})</g)].map(m => m[1]);
  assert.strictEqual(new Set(guids).size, guids.length);
});

test('Zwei Programme in einem Problem: jede Seite zeigt ihr eigenes', () => {
  const v = save([{ name: '', pages: [...keep(9),
    { make: { type: 'program', name: 'eins', params: 'a', code: 'Disp a' } },
    { make: { type: 'program', name: 'zwei', params: '', code: 'For i,1,3\n  Disp i\nEndFor' } }] }]);
  assert.strictEqual(pane(v, 0, 9).code, 'Define eins(a)=\nPrgm\nDisp a\nEndPrgm');
  assert.deepStrictEqual(pane(v, 0, 10).prg, { name: 'zwei', params: '', body: 'For i,1,3\n  Disp i\nEndFor' });
  assert.strictEqual(pane(v, 0, 7, 1).prg.name, 'prog');
});

test('Notes, Python und Programm bearbeiten', () => {
  const paras = [{ runs: [{ t: 'Fett', b: true }, { t: ' und x' }, { t: '2', sup: true }] }, { runs: [] }, { runs: [{ t: 'a & <b>' }] }];
  const v = save([{ name: '', pages: [...keep(5),
    { make: { type: 'notes', paras } },
    ...keep(9).slice(5, 7),
    { src: [0, 7], edit: { 0: { kind: 'python', name: 'leer.py', code: 'print("neu")' }, 1: { kind: 'program', name: 'prog', params: 'x', code: 'Disp x^2' } } },
    [0, 8]] }]);
  const runs = pane(v, 0, 5).paras.map(p => p.runs.map(r => (r.b ? '*' : '') + (r.sup ? '^' : '') + r.t).join(''));
  assert.deepStrictEqual(runs, ['*Fett und x^2', '', 'a & <b>']);
  assert.strictEqual(pane(v, 0, 8, 0).code, 'print("neu")');
  assert.strictEqual(pane(v, 0, 8, 1).code, 'Define prog(x)=\nPrgm\nDisp x^2\nEndPrgm');
  // Seitenzahl und übrige Seiten unverändert
  assert.strictEqual(apps(v)[0], 'Calculator,Graphs,Geometry,Lists & Spreadsheet,Data & Statistics,Notes,Notes,Vernier DataQuest,Python+Program Editor,Leer');
});

test('Doppelte oder ungültige Namen werden abgelehnt', () => {
  assert.throws(() => save([{ name: '', pages: [...keep(9), { make: { type: 'python', name: 'leer.py', code: '' } }] }]), /schon eine Python-Datei/);
  assert.throws(() => save([{ name: '', pages: [...keep(9), { make: { type: 'program', name: 'prog', params: '', code: '' } }] }]), /gibt es im Dokument schon/);
  // auch in einem anderen Problem (die TI-Software würde es sonst umbenennen)
  assert.throws(() => save([{ name: '', pages: keep(9) }, { name: '', pages: [{ make: { type: 'program', name: 'Prog', params: '', code: '' } }] }]), /gibt es im Dokument schon/);
  assert.throws(() => save([{ name: '', pages: [{ make: { type: 'program', name: 'a', params: '', code: '' } }] }, { name: '', pages: [{ make: { type: 'program', name: 'a', params: '', code: '' } }] }]), /in zwei Problemen/);
  assert.throws(() => save([{ name: '', pages: [{ make: { type: 'program', name: '1abc', params: '', code: '' } }] }]), /kein gültiger Programmname/);
  assert.throws(() => save([{ name: '', pages: [{ make: { type: 'python', name: 'a-b', code: '' } }] }]), /kein gültiger Name/);
  assert.throws(() => save([{ name: '', pages: [{ make: { type: 'vernier' } }] }]), /kann die App nicht anlegen/);
});

/* ---------- Lists & Spreadsheet ---------- */
const BAU = require('../electron/bausteine');
const headOf = (v, p) => TNS.readDocument(v.data).problems[p].head;
const listVar = (head, n) => (new RegExp(`<e t="1"[^>]*><n>${n}</n><v>([^<]*)</v>`).exec(head) || [])[1];

test('Neue Tabelle: Zahlen, Text und benannte Spalten (Listen im Problem)', () => {
  const cols = [{ name: 'zeit', cells: ['1', '2,5', '-3'] }, { name: '', cells: ['Anna', '', '"12"'] }, { name: 'leer', cells: [] }];
  const v = save([{ name: '', pages: [...keep(9), { make: { type: 'lists', cols } }] }]);
  const t = pane(v, 0, 9);
  assert.strictEqual(t.kind, 'table'); assert.strictEqual(t.ed, true);
  assert.deepStrictEqual(t.cols.slice(0, 3).map(c => [c.name, c.cells]), [['zeit', ['1', '2.5', '−3']], ['', ['"Anna"', '', '"12"']], ['leer', []]]);
  const head = headOf(v, 0);
  assert.strictEqual(listVar(head, 'zeit'), '{1,2.5,−3}');
  assert.strictEqual(listVar(head, 'leer'), '{}');
  // so schreibt die TI-Software Zellen: Formel „=Wert“ und Wert, Text in Anführungszeichen
  const card = TNS.readDocument(v.data).problems[0].cards[9];
  assert.match(card, /<tb:cell><tb:rowId>2<\/tb:rowId><tb:formula>=2\.5<\/tb:formula><tb:data>2\.5<\/tb:data><\/tb:cell>/);
  assert.match(card, /<tb:formula>=&quot;Anna&quot;<\/tb:formula><tb:data>&quot;Anna&quot;<\/tb:data>/);
  assert.match(card, /<tb:column type="cell-column"><tb:globalName>zeit<\/tb:globalName>/);
});

test('Vorhandene Tabelle bearbeiten: unveränderte Spalten bleiben Zeichen für Zeichen gleich', () => {
  const before = TNS.readDocument(REF).problems[0].cards[3];
  const v = save([{ name: '', pages: [...keep(3), { src: [0, 3], edit: { 0: { kind: 'table', cols: [null, { name: 'werte', cells: ['4', '5'] }] } } }, ...keep(9).slice(4)] }]);
  const after = TNS.readDocument(v.data).problems[0].cards[3];
  const colsOf = x => [...x.matchAll(/<tb:column type="[^"]+">[\s\S]*?<\/tb:column>/g)].map(m => m[0]);
  const a = colsOf(before), b = colsOf(after);
  assert.strictEqual(a.length, b.length);
  assert.strictEqual(b[0], a[0]); assert.deepStrictEqual(b.slice(2), a.slice(2));
  assert.deepStrictEqual(pane(v, 0, 3).cols[1].cells, ['4', '5']);
  assert.strictEqual(listVar(headOf(v, 0), 'werte'), '{4,5}');
});

test('Zellen mit Formeln und unveränderte Werte bleiben, wie sie sind', () => {
  const W = '<wdgt xmlns:tb="urn:tabulator" type="tabulator" ver="1.0"><tb:table><tb:columns>'
    + '<tb:column type="cell-column"><tb:columnFlags>0</tb:columnFlags><tb:cells>'
    + '<tb:cell><tb:rowId>1</tb:rowId><tb:formula>=1.E-5</tb:formula><tb:data>1.E-5</tb:data></tb:cell>'
    + '<tb:cell><tb:rowId>2</tb:rowId><tb:formula>=a1*2</tb:formula><tb:data>2.E-5</tb:data></tb:cell>'
    + '</tb:cells></tb:column><tb:column type="cell-column"><tb:cells></tb:cells></tb:column></tb:columns></tb:table></wdgt>';
  const r = BAU._test.tableWidget(W, [{ name: '', cells: ['1.E-5', 'egal', '7'] }]);
  assert.match(r.xml, /<tb:rowId>1<\/tb:rowId><tb:formula>=1\.E-5<\/tb:formula><tb:data>1\.E-5<\/tb:data>/);   // nicht zu Text geworden
  assert.match(r.xml, /<tb:formula>=a1\*2<\/tb:formula>/);                                                        // Formel bleibt
  assert.match(r.xml, /<tb:rowId>3<\/tb:rowId><tb:formula>=7<\/tb:formula>/);
  assert.throws(() => BAU._test.tableWidget(W, [{ name: 'liste', cells: ['1', '2'] }]), /enthält Formeln/);
});

test('Ungültige Tabellen werden abgelehnt', () => {
  const T = cols => save([{ name: '', pages: [{ make: { type: 'lists', cols } }] }]);
  assert.throws(() => T([{ name: 'a', cells: ['1', '', '3'] }]), /keine Lücken/);
  assert.throws(() => T([{ name: '1a', cells: [] }]), /nicht erlaubt/);
  assert.throws(() => T([{ name: 'a1', cells: [] }]), /wie eine Zelle/);
  assert.throws(() => T([{ name: 'sin', cells: [] }]), /schon vergeben/);
  assert.throws(() => T([{ name: 'ab', cells: [] }, { name: 'AB', cells: [] }]), /zweimal/);
  assert.throws(() => T([{ name: '', cells: ['=a1+1'] }]), /Formeln/);
  assert.throws(() => T([{ name: '', cells: ['123456789012345'] }]), /mehr Stellen/);
  assert.throws(() => T([{ name: '', cells: ['sag "hi"'] }]), /Anführungszeichen/);
  // Name einer Variablen, die keine Liste ist (hier ein Programm im selben Problem)
  assert.throws(() => save([{ name: '', pages: [{ make: { type: 'program', name: 'werte', params: '', code: '' } }, { make: { type: 'lists', cols: [{ name: 'werte', cells: ['1'] }] } }] }]), /schon ein Programm/);
});

/* ---------- Bilder ersetzen ---------- */
// Dokument mit einem eingebetteten Bild: Kopie des Eintrags „leer.pyt“ unter neuem Namen und mit Bilddaten
function withImage(name, raw){
  const zlib = require('zlib'), c = TNS.readContainer(REF), src = c.entries.find(e => e.name === 'leer.pyt'), nb = Buffer.from(name);
  const local = Buffer.concat([src.local.subarray(0, 30), nb]); local.writeUInt16LE(nb.length, 26); local.writeUInt16LE(0, 28);
  const cd = Buffer.concat([src.cd.subarray(0, 46), nb]); cd.writeUInt16LE(nb.length, 28); cd.writeUInt16LE(0, 30); cd.writeUInt16LE(0, 32);
  const data = zlib.deflateRawSync(raw);
  c.entries.push({ ...src, name, local, cd, data, crc: TNS.crc32(raw), usize: raw.length });
  return TNS.writeContainer(c);
}
test('Eingebettetes Bild ersetzen (gleiches Format), sonst ablehnen', () => {
  const PNG = b => Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), Buffer.from(b)]);
  const doc = withImage('bild.png', PNG('alt'));
  const plan = [{ name: '', pages: keep(9) }, { name: '', pages: [[1, 0]] }];
  const out = TNS.rearrange(doc, plan, { 'bild.png': PNG('neu') });
  const en = TNS.readContainer(out).entries.find(e => e.name === 'bild.png');
  assert.deepStrictEqual(require('zlib').inflateRawSync(en.data), PNG('neu'));
  assert.throws(() => TNS.rearrange(doc, plan, { 'bild.png': Buffer.from([0xFF, 0xD8, 0xFF, 1]) }), /dasselbe Format/);
  assert.throws(() => TNS.rearrange(doc, plan, { 'fehlt.png': PNG('x') }), /gibt es im Dokument nicht/);
  assert.throws(() => TNS.rearrange(doc, plan, { 'leer.pyt': PNG('x') }), /gibt es im Dokument nicht/);
  // über den Hintergrund-Job (Base64 aus der Oberfläche)
  const v = JOBS.save({ data: doc, plan, images: { 'bild.png': PNG('b64').toString('base64') } });
  assert.deepStrictEqual(require('zlib').inflateRawSync(TNS.readContainer(v.data).entries.find(e => e.name === 'bild.png').data), PNG('b64'));
});
