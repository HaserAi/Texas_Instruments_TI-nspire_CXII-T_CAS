// KI-Leiste ohne Netz: Antwort lesen (Testmodus), .tns bauen und wieder öffnen, Anhänge umwandeln
'use strict';
const test = require('node:test'), assert = require('assert'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const KI = require('../electron/ki'), TNS = require('../electron/tns'), J = require('../electron/tns-jobs');
const leer = fs.readFileSync(path.join(__dirname, '..', 'electron', 'leer.tns'));
const ki = KI.create({ fetch: null, Anthropic: require('@anthropic-ai/sdk').Anthropic, schluessel: () => null, mock: true });

test('Testantwort wird zu einem Dokument mit Notes, Python und Programm', async () => {
  const r = await ki.fragen({ anbieter: 'claude', model: 'x', verlauf: [{ rolle: 'user', text: 'Mitternachtsformel', anhaenge: [] }] });
  assert.match(r.antwort, /Mitternachtsformel/);
  const buf = KI.bauen(r.dokument, { TNS, leer });
  const v = J.open({ data: buf });
  assert.strictEqual(v.problems.length, 1);
  const panes = v.problems[0].pages.map(p => p.content.panes[0]);
  assert.deepStrictEqual(panes.map(p => p.app), ['Notes', 'Python', 'Program Editor']);
  const notes = panes[0].paras.map(pa => pa.runs.map(r => r.t).join(''));
  assert.deepStrictEqual(notes.slice(0, 3), ['Mitternachtsformel', 'Für ax² + bx + c = 0 gilt:', 'x = (−b ± √(b² − 4ac)) / (2a)']);
  assert.ok(panes[0].paras[2].runs[0].b, 'fett');
  assert.strictEqual(notes[3], '• D = b² − 4ac');
  assert.strictEqual(panes[1].name, 'mitternacht.py');
  assert.match(panes[1].code, /sqrt/);
  assert.deepStrictEqual(panes[2].prg, { name: 'quadgl', params: 'a,b,c', body: 'Local d\nd:=b^2-4*a*c\nDisp d' });
});

test('Namen werden passend gemacht und im ganzen Dokument eindeutig', () => {
  const seite = (typ, name) => ({ typ, titel: '', text: typ === 'python' ? 'print(1)' : 'Disp 1', name, parameter: 'x, 2y' });
  const buf = KI.bauen({ name: 'x', probleme: [{ name: 'a', seiten: [seite('python', 'Lösung 1'), seite('python', 'Lösung 1'), seite('programm', '1abc')] },
    { name: 'b', seiten: [seite('programm', '1abc')] }] }, { TNS, leer });
  const v = J.open({ data: buf });
  const all = v.problems.flatMap(p => p.pages.map(g => g.content.panes[0]));
  assert.deepStrictEqual(all.map(p => p.prg ? p.prg.name : p.name), ['Losung_1.py', 'Losung_12.py', 'p1abc', 'p1abc2']);
  assert.strictEqual(all[2].prg.params, 'x,p2y');
});

test('Define/Prgm/EndPrgm werden aus dem Programmrumpf entfernt', () => {
  assert.strictEqual(KI._test.programmRumpf('Define f(a)=\nPrgm\nDisp a\nEndPrgm'), 'Disp a');
});

test('Ungültige Antworten, abgelehnte Schlüssel und leere Dokumente', async () => {
  const antwort = (status, body) => async () => ({ ok: status === 200, status, json: async () => body });
  const mit = f => KI.create({ fetch: f, Anthropic: require('@anthropic-ai/sdk').Anthropic, schluessel: () => 'k', mock: false });
  const v = [{ rolle: 'user', text: 'x', anhaenge: [] }];
  await assert.rejects(mit(antwort(200, { output: [{ type: 'message', content: [{ type: 'output_text', text: 'kein json' }] }] })).fragen({ anbieter: 'openai', model: 'm', verlauf: v }), /kein gültiges JSON/);
  await assert.rejects(mit(antwort(200, { output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'nein' }] }] })).fragen({ anbieter: 'openai', model: 'm', verlauf: v }), /abgelehnt/);
  await assert.rejects(mit(antwort(401, { error: { message: 'bad key' } })).fragen({ anbieter: 'gemini', model: 'm', verlauf: v }), /Schlüssel wurde abgelehnt/);
  const ok = await mit(antwort(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ antwort: 'Hallo', dokument: { name: '', probleme: [] } }) }] } }] }))
    .fragen({ anbieter: 'gemini', model: 'm', verlauf: v });
  assert.deepStrictEqual(ok, { antwort: 'Hallo', dokument: null });
  await assert.rejects(KI.create({ fetch: null, Anthropic: null, schluessel: () => null, mock: false }).fragen({ anbieter: 'claude', model: 'm', verlauf: v }), /kein API-Schlüssel/);
  assert.strictEqual(KI.dateiname('Kapitel 3: Ableitungen?'), 'Kapitel 3 Ableitungen.tns');
});

test('Anhänge: Word, Text, .tns, PDF; falsche Typen abgelehnt', () => {
  // Minimal-docx mit einem Absatz
  const xml = Buffer.from('<w:document><w:body><w:p><w:r><w:t>Hallo &amp; Welt</w:t></w:r></w:p><w:p><w:r><w:t>Zeile 2</w:t></w:r></w:p></w:body></w:document>');
  const comp = zlib.deflateRawSync(xml), name = Buffer.from('word/document.xml');
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(comp.length, 18); local.writeUInt16LE(name.length, 26);
  const cdOff = 30 + name.length + comp.length;
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(comp.length, 20); cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE(0, 42);
  const eocd = Buffer.alloc(22); eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 10); eocd.writeUInt32LE(46 + name.length, 12); eocd.writeUInt32LE(cdOff, 16);
  const docx = Buffer.concat([local, name, comp, cd, name, eocd]);
  assert.strictEqual(KI.anhang('a.docx', docx, J.open).text, 'Hallo & Welt\nZeile 2');
  assert.strictEqual(KI.anhang('b.txt', Buffer.from('abc'), null).text, 'abc');
  assert.strictEqual(KI.anhang('c.pdf', Buffer.from('%PDF'), null).art, 'pdf');
  const tns = KI.anhang('d.tns', fs.readFileSync(path.join(__dirname, 'referenz', 'Referenz-Seitentypen.tns')), d => J.open({ data: d }));
  assert.match(tns.text, /Disp 1/);
  assert.throws(() => KI.anhang('e.exe', Buffer.from('x'), null), /Dateityp/);
});

test('Nachrichten je Anbieter: PDF, Bild und Text an der richtigen Stelle', () => {
  const v = [{ rolle: 'user', text: 'Fasse zusammen', anhaenge: [{ name: 'a.pdf', art: 'pdf', mime: 'application/pdf', b64: 'QQ==' }, { name: 'b.png', art: 'bild', mime: 'image/png', b64: 'Qg==' }, { name: 'c.txt', art: 'text', text: 'T' }] },
    { rolle: 'assistant', text: 'ok' }];
  const c = KI._test.nachrichtenFuer('claude', v);
  assert.deepStrictEqual(c[0].content.map(b => b.type), ['document', 'image', 'text', 'text']);
  const o = KI._test.nachrichtenFuer('openai', v);
  assert.deepStrictEqual(o[0].content.map(b => b.type), ['input_file', 'input_image', 'input_text', 'input_text']);
  assert.match(o[0].content[0].file_data, /^data:application\/pdf;base64,/);
  const g = KI._test.nachrichtenFuer('gemini', v);
  assert.strictEqual(g[0].parts[0].inlineData.mimeType, 'application/pdf');
  assert.strictEqual(g[1].role, 'model');
});
