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

test('Ungültige Antworten, abgelehnte Schlüssel und leere Dokumente (mit Streaming)', async () => {
  const ev = list => list.map(o => `data: ${JSON.stringify(o)}\n\n`).join('');
  const antwort = (status, body) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  const mit = f => KI.create({ fetch: f, Anthropic: require('@anthropic-ai/sdk').Anthropic, schluessel: async () => 'k', mock: false });
  const v = [{ rolle: 'user', text: 'x', anhaenge: [] }];
  const fertig = out => ({ type: 'response.completed', response: { status: 'completed', output: [{ type: 'message', content: out }] } });
  await assert.rejects(mit(antwort(200, ev([{ type: 'response.output_text.delta', delta: 'kein json' }, fertig([{ type: 'output_text', text: 'kein json' }])])))
    .fragen({ anbieter: 'openai', model: 'm', verlauf: v }), /kein gültiges JSON/);
  await assert.rejects(mit(antwort(200, ev([fertig([{ type: 'refusal', refusal: 'nein' }])]))).fragen({ anbieter: 'openai', model: 'm', verlauf: v }), /abgelehnt/);
  await assert.rejects(mit(antwort(200, ev([{ type: 'response.output_text.delta', delta: '{"ant' }]))).fragen({ anbieter: 'openai', model: 'm', verlauf: v }), /unvollständig/);
  await assert.rejects(mit(antwort(401, { error: { message: 'bad key' } })).fragen({ anbieter: 'gemini', model: 'm', verlauf: v }), /Schlüssel wurde abgelehnt/);
  // Gemini in drei Stücken, Zwischenstände kommen an
  const json = JSON.stringify({ antwort: 'Hallo "Welt"\nZeile 2', dokument: { name: '', probleme: [] } });
  const stuecke = [json.slice(0, 15), json.slice(15, 30), json.slice(30)].map((t, i) => ({ candidates: [{ content: { parts: [{ text: t }] }, ...(i === 2 ? { finishReason: 'STOP' } : {}) }] }));
  const zwischen = [];
  const ok = await mit(antwort(200, ev(stuecke))).fragen({ anbieter: 'gemini', model: 'm', verlauf: v, fortschrittMelden: d => zwischen.push(d.text) });
  assert.deepStrictEqual(ok, { antwort: 'Hallo "Welt"\nZeile 2', dokument: null });
  assert.strictEqual(zwischen.length, 3);
  assert.ok(zwischen[0].length < zwischen[2].length && zwischen[2] === 'Hallo "Welt"\nZeile 2');
  await assert.rejects(KI.create({ fetch: null, Anthropic: null, schluessel: async () => null, mock: false }).fragen({ anbieter: 'claude', model: 'm', verlauf: v }), /kein API-Schlüssel/);
  assert.strictEqual(KI.dateiname('Kapitel 3: Ableitungen?'), 'Kapitel 3 Ableitungen.tns');
});

test('Teilantwort aus unvollständigem JSON und SSE-Stücke über Paketgrenzen', async () => {
  const { teilAntwort, fortschritt, sse } = KI._test;
  assert.strictEqual(teilAntwort('{"antwort":"Gu'), 'Gu');
  assert.strictEqual(teilAntwort('{"antwort": "a\\nb \\"c\\" \\u00e4'), 'a\nb "c" ä');
  assert.strictEqual(teilAntwort('{"antwort":"x\\'), 'x');
  assert.strictEqual(teilAntwort('{"antwort":"x\\u00'), 'x');
  assert.strictEqual(teilAntwort('{"antwort":"fertig","dokument":{"name":"a"'), 'fertig');
  assert.strictEqual(teilAntwort('{"dok'), '');
  assert.deepStrictEqual(fortschritt('{"antwort":"ok","dokument":{"probleme":[{"seiten":[{"typ":"notes"},{"typ":"py'), { text: 'ok', seiten: 2 });
  // Ereignis mitten im Paket getrennt
  const enc = new TextEncoder(), teile = ['data: {"a":', '1}\n\nda', 'ta: {"a":2}\r\n\r\ndata: [DONE]\n\n'];
  const body = new ReadableStream({ start(c){ for (const t of teile) c.enqueue(enc.encode(t)); c.close(); } });
  const out = []; for await (const e of sse(body)) out.push(e.a);
  assert.deepStrictEqual(out, [1, 2]);
});

test('Claude: Stream über das SDK, Anfrage mit Schema und Fallback, Ablehnung erkannt', async () => {
  const json = JSON.stringify({ antwort: 'Hallo von Claude', dokument: { name: '', probleme: [] } });
  const sseText = (stop, teile) => [
    ['message_start', { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5, output_tokens: 0 } } }],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
    ...teile.map(t => ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: t } }]),
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ['message_delta', { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 9 } }],
    ['message_stop', { type: 'message_stop' }]
  ].map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
  let gesendet = null;
  const mit = (stop, teile) => KI.create({ fetch: null, Anthropic: require('@anthropic-ai/sdk').Anthropic, schluessel: async () => 'sk-test', mock: false,
    claudeFetch: async (url, init) => { gesendet = { url: String(url), body: JSON.parse(init.body), headers: init.headers }; return new Response(sseText(stop, teile), { status: 200, headers: { 'content-type': 'text/event-stream' } }); } });
  const zwischen = [];
  const r = await mit('end_turn', [json.slice(0, 20), json.slice(20)]).fragen({ anbieter: 'claude', model: 'claude-opus-5-5', verlauf: [{ rolle: 'user', text: 'Hi', anhaenge: [] }], fortschrittMelden: d => zwischen.push(d.text) });
  assert.deepStrictEqual(r, { antwort: 'Hallo von Claude', dokument: null });
  assert.deepStrictEqual(zwischen, ['Hallo vo', 'Hallo von Claude']);
  assert.strictEqual(gesendet.body.stream, true);
  assert.strictEqual(gesendet.body.fallbacks, 'default');
  assert.strictEqual(gesendet.body.output_config.format.type, 'json_schema');
  await assert.rejects(mit('refusal', ['']).fragen({ anbieter: 'claude', model: 'claude-opus-5-5', verlauf: [{ rolle: 'user', text: 'Hi', anhaenge: [] }] }), /abgelehnt/);
});

test('Testmodus streamt Zwischenstände', async () => {
  const stand = [];
  const r = await ki.fragen({ anbieter: 'claude', model: 'x', verlauf: [{ rolle: 'user', text: 'Hi', anhaenge: [] }], fortschrittMelden: d => stand.push(d) });
  assert.ok(stand.length > 5);
  assert.ok(stand.some(d => d.text && d.text.length < r.antwort.length));
  assert.ok(stand[stand.length - 1].seiten >= 2);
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

/* ---------- KI fragen (am Rechner): Fehler finden ---------- */
const PNG = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]).toString('base64');

test('Fehler finden: Testmodus liefert Erklärung und tippbare Korrektur, kein Dokument', async () => {
  const bild = KI.bildAnhang('Rechner-Bildschirm', PNG);
  const r = await ki.fragen({ anbieter: 'claude', model: 'x', modus: 'fehler', verlauf: [{ rolle: 'user', text: 'Aufgabe: (−2)²+3', anhaenge: [bild] }] });
  assert.strictEqual(r.dokument, null);
  assert.strictEqual(r.korrektur, '(-2)^2+3');
  assert.match(r.antwort, /\*\*Hier liegt der Fehler:\*\*/);
  assert.match(r.antwort, /1 Bild\)/);
  const { textToStrokes } = require('../electron/keys');
  assert.deepStrictEqual(textToStrokes(r.korrektur, { mode: 'math' }).bad, []);
});

test('Fehler finden: Claude bekommt eigene Anleitung, eigenes Schema und das Bild', async () => {
  const json = JSON.stringify({ antwort: '**Hier liegt der Fehler:** Klammer fehlt', korrektur: '```\n"(-2)^2"\n```' });
  let gesendet = null;
  const sse = [
    ['message_start', { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5, output_tokens: 0 } } }],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: json } }],
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ['message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 9 } }],
    ['message_stop', { type: 'message_stop' }]
  ].map(([e, d]) => `event: ${e}\ndata: ${JSON.stringify(d)}\n\n`).join('');
  const k = KI.create({ fetch: null, Anthropic: require('@anthropic-ai/sdk').Anthropic, schluessel: async () => 'sk-test', mock: false,
    claudeFetch: async (url, init) => { gesendet = JSON.parse(init.body); return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } }); } });
  const r = await k.fragen({ anbieter: 'claude', model: 'claude-opus-5-5', modus: 'fehler', verlauf: [{ rolle: 'user', text: 'Wo ist der Fehler?', anhaenge: [KI.bildAnhang('Rechner-Bildschirm', PNG)] }] });
  assert.deepStrictEqual(r, { antwort: '**Hier liegt der Fehler:** Klammer fehlt', dokument: null, korrektur: '(-2)^2' });
  assert.strictEqual(gesendet.system, KI._test.FEHLER_SYSTEM);
  assert.deepStrictEqual(gesendet.output_config.format.schema.required, ['antwort', 'korrektur']);
  assert.strictEqual(gesendet.output_config.effort, 'high');
  assert.deepStrictEqual(gesendet.messages[0].content.map(b => b.type), ['image', 'text']);
  assert.strictEqual(gesendet.messages[0].content[0].source.media_type, 'image/png');
});

test('Fehler finden: ChatGPT und Gemini mit eigenem Schema', async () => {
  const json = JSON.stringify({ antwort: 'Alles richtig.', korrektur: '' });
  const ev = list => list.map(o => `data: ${JSON.stringify(o)}\n\n`).join('');
  let body = null;
  const mit = text => KI.create({ fetch: async (url, init) => { body = JSON.parse(init.body); return new Response(text, { status: 200 }); }, Anthropic: null, schluessel: async () => 'k', mock: false });
  const v = [{ rolle: 'user', text: 'x', anhaenge: [] }];
  const o = await mit(ev([{ type: 'response.completed', response: { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: json }] }] } }]))
    .fragen({ anbieter: 'openai', model: 'm', verlauf: v, modus: 'fehler' });
  assert.deepStrictEqual(o, { antwort: 'Alles richtig.', dokument: null, korrektur: '' });
  assert.strictEqual(body.text.format.name, 'nspire_fehler');
  assert.strictEqual(body.instructions, KI._test.FEHLER_SYSTEM);
  await mit(ev([{ candidates: [{ content: { parts: [{ text: json }] }, finishReason: 'STOP' }] }])).fragen({ anbieter: 'gemini', model: 'm', verlauf: v, modus: 'fehler' });
  assert.strictEqual(body.systemInstruction.parts[0].text, KI._test.FEHLER_SYSTEM);
  assert.ok(body.generationConfig.responseJsonSchema.properties.korrektur);
  // ohne modus bleibt alles beim Alten (Dokumente)
  await mit(ev([{ candidates: [{ content: { parts: [{ text: JSON.stringify({ antwort: 'a', dokument: { name: '', probleme: [] } }) }] }, finishReason: 'STOP' }] }])).fragen({ anbieter: 'gemini', model: 'm', verlauf: v });
  assert.ok(body.generationConfig.responseJsonSchema.properties.dokument);
});

test('Korrektur wird aufgeräumt; zu lange Antworten fallen weg', () => {
  const k = KI._test.korrektur;
  assert.strictEqual(k('  „solve(x^2-4=0,x)“ '), 'solve(x^2-4=0,x)');
  assert.strictEqual(k('```nspire\na:=3\n\nb:=4\n```'), 'a:=3\nb:=4');
  assert.strictEqual(k(''), '');
  assert.strictEqual(k(null), '');
  assert.strictEqual(k('1\n2\n3\n4\n5\n6'), '');
  assert.strictEqual(k('x'.repeat(301)), '');
});

test('Bilder aus der Oberfläche: nur echte PNG/JPEG/GIF/WebP', () => {
  const a = KI.bildAnhang('Rechner-Bildschirm 1', PNG);
  assert.deepStrictEqual([a.name, a.art, a.mime], ['Rechner-Bildschirm 1.png', 'bild', 'image/png']);
  assert.strictEqual(KI.bildAnhang('foto.JPG', 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64')).name, 'foto.jpg');
  assert.strictEqual(KI.bildAnhang('a/b:c', PNG).name, 'a b c.png');
  assert.throws(() => KI.bildAnhang('x', 'data:image/png;base64,' + Buffer.from('kein Bild').toString('base64')), /beschädigt/);
  assert.throws(() => KI.bildAnhang('x', 'data:text/html;base64,PGI+'), /nicht anhängen/);
  assert.throws(() => KI.bildAnhang('x', 'https://example.com/a.png'), /nicht anhängen/);
});

test('Die Beispiele in der Anleitung kann der Rechner tippen', () => {
  const { textToStrokes } = require('../electron/keys');
  for (const t of ['(-2)^2+3', 'solve(x^2-4=0,x)', 'log(8,2)', 'Define f(x)=x^2-1', 'approx(√(2))', 'a:=3', '2E-3'])
    assert.deepStrictEqual(textToStrokes(t, { mode: 'math' }).bad, [], t);
});

/* ---------- Wissen aus den Anleitungen: Befehlsliste, Kurzanleitung, Prüfung der Korrektur ---------- */
const W = require('../electron/ti-wissen'), BEFEHLE = require('../electron/ti-befehle.json');

test('Befehlsliste: jede Aufrufform gehört zu einem bekannten Befehl', () => {
  const namen = new Set(BEFEHLE.namen.map(n => n.toLowerCase()));
  assert.ok(BEFEHLE.namen.length > 300);
  for (const n of ['solve', 'zeros', 'nCr', 'fMax', 'nfMax', 'tangentLine', 'completeSquare', 'domain', 'DelVar', 'Define', 'norm', 'unitV', 'sin⁻¹', '∫', '►Rad'])
    assert.ok(namen.has(n.toLowerCase()), n);
  for (const n of Object.keys(BEFEHLE.syntax)) assert.ok(namen.has(n.toLowerCase()), n);
  assert.strictEqual(BEFEHLE.fehler['910'], 'Syntaxfehler');
  const st = W._test.stellen;
  assert.deepStrictEqual(st('solve(Gleichung, Var)'), { min: 2, max: 2 });
  assert.deepStrictEqual(st('log(Ausdr[, Basis])'), { min: 1, max: 2 });
  assert.deepStrictEqual(st('solve(Gl1 and Gl2 [and …], Var1, Var2 [, …])'), { min: 3, max: Infinity });
  assert.deepStrictEqual(st('nfMax(Ausdr, Var[, UntereGrenze[, ObereGrenze]])'), { min: 2, max: 4 });
  assert.deepStrictEqual(st('approx([Tol])'), { min: 0, max: 1 });
  assert.strictEqual(st('Ausdr►Rad'), null);
});

test('Korrektur-Prüfung: richtige Eingaben gehen durch', () => {
  for (const t of ['(-2)^2+3', 'sin(30°)', 'solve(1/(2*x)=4,x)', 'solve(x+y=1 and x-y=3,x,y)', 'solve({x+y=1,x-y=3},{x,y})', 'solve(x^2=4,x)|x>0',
    'f(x):=x^2+2*x\nf(3)', 'Define g(t)=2*t\ng(1)', 'fMax(x^3-3*x,x,-2,0)', 'nCr(42,6)', '[1;2;3]', 'log(8,2)', '√(2*25)', 'approx(1/3)', 'r:=17\nr^2*π',
    'tangentLine(x^2,x,1)', 'f1(x)', '∫(x^2,x,0,1)', 'd(x^3,x)', 'DelVar x', '10→r', 'sin⁻¹(0.5)', '30►Rad', 'binomCdf(10,0.5,3)', '2E-3', ''])
    assert.deepStrictEqual(W.pruefen(t), [], t);
});

test('Korrektur-Prüfung: typische Fehler werden gefunden', () => {
  const fall = (t, re) => { const p = W.pruefen(t); assert.ok(p.length && re.test(p.join(' ')), `${t} → ${p.join(' / ')}`); };
  fall('solve(x(x+1)=0,x)', /Malzeichen fehlt/);
  fall('sin(0,5)', /zu viele Argumente\. Komma statt Dezimalpunkt/);
  fall('3,5*2', /Komma statt Dezimalpunkt/);
  fall('solve(x^2-4,x)', /muss eine Gleichung sein/);
  fall('solve(x^2-4=0)', /braucht mehr Argumente.*solve\(Gleichung, Var\)/);
  fall('simplify(x^2)', /„simplify“ gibt es auf dem TI-Nspire nicht/);
  fall('sqrt((2+3)', /schliessende Klammer/);
  fall('2^3)', /öffnende Klammer/);
  fall('nCr(42;6)', /braucht mehr Argumente/);
  fall('x😀2', /Zeichen „😀“/);
  assert.match(W.nachfrage(['A']), /Automatische Prüfung der App[\s\S]*- A/);
});

test('Systemprompt enthält Kurzanleitung, Aufrufformen und Fehlermeldungen; Beispiele darin sind gültig', () => {
  const s = KI._test.FEHLER_SYSTEM;
  assert.match(s, /doc ▸ 7 Einstellungen ▸ 2 Dokumenteinstellungen/);
  assert.match(s, /solve\(Gleichung, Var\)/);
  assert.match(s, /910: Syntaxfehler/);
  assert.match(s, /Erfinde keine Befehle/);
  assert.ok(s.length < 16000, 'Prompt bleibt kompakt: ' + s.length);
  for (const t of ['solve(x^2=4,x)|x>0', 'solve(Gl1 and Gl2,x,y)'.replace('Gl1', 'x+y=1').replace('Gl2', 'x-y=3'), 'fMax(f(x),x,0,1)', 'completeSquare(f(x),x)', 'tangentLine(f(x),x,a)', 'domain(Term,x)', 'nCr(n,k)', 'log(x,b)', 'root(x,n)', 'sin(30°)', 'r:=17'])
    assert.deepStrictEqual(W.pruefen(t), [], t);
});

test('Fehler finden: ungültige Korrektur wird einmal automatisch nachgebessert', async () => {
  const meldungen = [];
  const r = await ki.fragen({ anbieter: 'claude', model: 'x', modus: 'fehler', fortschrittMelden: m => meldungen.push(m.text), verlauf: [{ rolle: 'user', text: 'PRUEF (−2)²+3', anhaenge: [] }] });
  assert.strictEqual(r.korrektur, '(-2)^2+3');
  assert.strictEqual(r.nachgebessert, true);
  assert.strictEqual(r.warnung, undefined);
  assert.ok(meldungen.some(t => /prüft die Eingabe/.test(t)));
  // Ohne Problem keine zweite Anfrage
  const r2 = await ki.fragen({ anbieter: 'claude', model: 'x', modus: 'fehler', verlauf: [{ rolle: 'user', text: '(−2)²+3', anhaenge: [] }] });
  assert.strictEqual(r2.nachgebessert, undefined);
});

test('Fehler finden: bleibt die Korrektur falsch, kommt eine Warnung mit', async () => {
  let n = 0;
  const falsch = JSON.stringify({ antwort: 'x', korrektur: 'simplify(x)' });
  const k = KI.create({ fetch: async () => { n++; return new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: falsch }] }, finishReason: 'STOP' }] })}\n\n`, { status: 200 }); }, Anthropic: null, schluessel: async () => 'k', mock: false });
  const r = await k.fragen({ anbieter: 'gemini', model: 'm', modus: 'fehler', verlauf: [{ rolle: 'user', text: 'x', anhaenge: [] }] });
  assert.strictEqual(n, 2, 'genau eine Nachfrage');
  assert.strictEqual(r.korrektur, 'simplify(x)');
  assert.match(r.warnung.join(' '), /simplify/);
});

/* ---------- Schlüsselablage ohne Schlüsselbund (Mac) ---------- */
test('Tresor: Mac verschlüsselt selbst, fragt nie den Schlüsselbund', async () => {
  const os = require('os'), Tresor = require('../electron/tresor');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tresor-'));
  try {
    const nie = new Proxy({}, { get: () => { throw new Error('Schlüsselbund benutzt'); } });
    const t = Tresor.create({ dir, safeStorage: nie, eigen: true });
    assert.strictEqual(await t.verfuegbar(), true);
    const w1 = await t.verschluesseln('AIza-test-123'), w2 = await t.verschluesseln('AIza-test-123');
    assert.match(w1, /^v2:/); assert.notStrictEqual(w1, w2, 'jedes Mal neuer Zufallswert');
    assert.ok(!w1.includes('AIza'));
    assert.deepStrictEqual(await t.entschluesseln(w1), { text: 'AIza-test-123', neu: false });
    if (process.platform !== 'win32') assert.strictEqual((fs.statSync(path.join(dir, 'schluessel.bin')).mode & 0o777), 0o600);   // Windows kennt diese Rechte nicht
    // neue Instanz (App neu gestartet) liest denselben Wert
    assert.strictEqual((await Tresor.create({ dir, safeStorage: nie, eigen: true }).entschluesseln(w1)).text, 'AIza-test-123');
    // verändert oder alter Schlüsselbund-Eintrag: nicht lesbar, ohne nachzufragen
    assert.strictEqual(await t.entschluesseln(w1.slice(0, -4) + 'AAAA'), null);
    assert.strictEqual(t.passt('djEwAAAA'), false);
    assert.strictEqual(await t.entschluesseln('djEwAAAA'), null);
    assert.strictEqual(t.passt(w1), true);
    assert.strictEqual(t.passt(undefined), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Tresor: Windows bleibt bei safeStorage', async () => {
  const Tresor = require('../electron/tresor');
  const fake = { isAsyncEncryptionAvailable: async () => true, encryptStringAsync: async s => Buffer.from('X' + s), decryptStringAsync: async b => ({ result: b.toString().slice(1), shouldReEncrypt: true }) };
  const t = Tresor.create({ dir: '/gibt/es/nicht', safeStorage: fake, eigen: false });
  const w = await t.verschluesseln('k');
  assert.strictEqual(w, Buffer.from('Xk').toString('base64'));
  assert.deepStrictEqual(await t.entschluesseln(w), { text: 'k', neu: true });
  assert.strictEqual(t.passt(w), true);
  assert.strictEqual(t.passt('v2:abc'), false);
});
