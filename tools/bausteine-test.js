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
