// Prüft das Auslesen der Seiteninhalte (electron/seiten.js) ohne echte Dokumente
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const zlib = require('zlib');
const TNS = require('../electron/tns');
const SEITEN = require('../electron/seiten');
const { richText, math, parse } = SEITEN._test;

const q = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fmt = '<formatManager><formatEntry entryID="0" fst="0" fs="11"></formatEntry><formatEntry entryID="1" fst="1" fs="11"></formatEntry><formatEntry entryID="2" fst="2" fs="11"></formatEntry></formatManager>';
const notesXml = `<r2dtotree version="1">${fmt}<node name="1doc"><node name="1para"><node name="1rtline"><leaf name="1title" id0="1">Titel</leaf></node></node>`
  + `<node name="1para"><node name="1rtline"><leaf name="1word" id0="0">Es gilt </leaf><leaf name="1word" id0="2">kursiv </leaf>`
  + `<node name="0el" flags="8"><mbox><attr iomode="1"/><out><err>0</err></out></mbox><node name="0el"><leaf name="0text">x</leaf>`
  + `<node name="0power">^(<node name="0el"><leaf name="0text">2</leaf></node>)</node><leaf name="0text">+</leaf>`
  + `<node name="0fraction">((<node name="0el"><leaf name="0text">1</leaf></node>)/(<node name="0el"><leaf name="0text">2</leaf></node>))</node></node></node>`
  + `</node></node><node name="1para"><node name="1rtline"><leaf name="1word"/></node></node></node></r2dtotree>`;

test('Notes: Absätze, Formatierung und Mathe-Feld', () => {
  const p = richText(q(notesXml), {});
  assert.strictEqual(p.length, 2, 'leerer Absatz am Ende fällt weg');
  assert.strictEqual(p[0].h, 'title');
  assert.deepStrictEqual(p[0].runs, [{ t: 'Titel', b: true, i: undefined, u: undefined, sup: undefined, sub: undefined, c: undefined }]);
  assert.strictEqual(p[1].runs[1].i, true);
  assert.deepStrictEqual(p[1].runs[2].m, ['x', { k: 'pow', c: ['2'] }, '+', { k: 'frac', n: ['1'], d: ['2'] }]);
});

test('Notes: reiner Text aus einfachen Dateien', () => {
  assert.deepStrictEqual(richText('Alpha', {}), [{ runs: [{ t: 'Alpha' }] }]);
});

test('Matrix und Wurzel', () => {
  const t = parse('<node name="0el"><node name="0matrix" data="2">[[<node name="0el"><leaf name="0text">1</leaf></node>,<node name="0el"><leaf name="0text">2</leaf></node>][<node name="0el"><leaf name="0text">3</leaf></node>,<node name="0el"><leaf name="0text">4</leaf></node>]]</node><node name="0sqrt">√(<node name="0el"><leaf name="0text">9</leaf></node>)</node></node>');
  assert.deepStrictEqual(math(t.k[0]), [{ k: 'mat', rows: [[['1'], ['2']], [['3'], ['4']]] }, { k: 'sqrt', c: ['9'] }]);
});

test('Ganzes Dokument: Seiten, Layout und Python-Code aus eigener Datei', () => {
  const buf = TNS._test.build([{ name: 'A', pages: [q(notesXml), 'Zwei'] }]);
  // Python-Seite und Code-Eintrag ergänzen
  const d = TNS.readDocument(buf);
  const code = 'print("hallo")\n';
  d.container.entries.push({ name: 'hallo.py', method: 8, data: zlib.deflateRawSync(Buffer.from(code)) });
  d.problems[0].cards.push('<card clay="1" w1="6000" h1="10000"><wdgt xmlns:py="urn:TI.PythonEditor" type="TI.PythonEditor" ver="1.0"><py:data><py:name>hallo.py</py:name></py:data></wdgt>'
    + '<wdgt xmlns:gg="urn:TI.GeoGrapher" type="TI.GeoGrapher"><gg:axes_system><gg:umin>−5</gg:umin><gg:umax>5</gg:umax><gg:vmin>−3</gg:vmin><gg:vmax>3</gg:vmax></gg:axes_system>'
    + '<gg:graph><gg:id>7</gg:id><gg:expr>x^2−1</gg:expr><gg:pref>y</gg:pref><gg:type>0</gg:type><gg:alco>255</gg:alco></gg:graph></wdgt></card>');
  const c = SEITEN.contents(d);
  assert.strictEqual(c.pages[0].length, 3);
  assert.strictEqual(c.pages[0][0].panes[0].kind, 'notes');
  assert.strictEqual(c.pages[0][1].panes[0].paras[0].runs[0].t, 'Zwei');
  const last = c.pages[0][2];
  assert.deepStrictEqual(last.layout, { clay: 1, w1: 6000, h1: 10000 });
  assert.deepStrictEqual([last.panes[0].kind, last.panes[0].code], ['code', code]);
  assert.deepStrictEqual(last.panes[1].win, { xmin: -5, xmax: 5, ymin: -3, ymax: 3 });
  assert.strictEqual(last.panes[1].fns[0].expr, 'x^2-1');
  assert.strictEqual(last.panes[1].fns[0].plot, true);
});

test('Kaputte App-Daten machen die Seite nicht unlesbar', () => {
  const d = TNS.readDocument(TNS._test.build([{ pages: ['x'] }]));
  d.problems[0].cards[0] = '<card><wdgt type="tabulator"><tb:column><tb:cells><tb:cell><tb:rowId>abc</tb:rowId></tb:cell></tb:cells></tb:column></wdgt></card>';
  const c = SEITEN.contents(d);
  assert.strictEqual(c.pages[0][0].panes[0].app, 'Lists & Spreadsheet');
});
