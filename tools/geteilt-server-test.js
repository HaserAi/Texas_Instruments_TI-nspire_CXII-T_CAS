// Prüft die Server-Funktion „ordner“ gegen das echte Supabase-Projekt (braucht Internet).
// Aufruf: node tools/geteilt-server-test.js [ping-key]
'use strict';
const assert = require('assert');
const g = require('../electron/geteilt');
const S = g.create(fetch);

(async () => {
  const code = g.neuerCode(), id = g.idOf(code);
  await S.anlegen(id, 'Servertest');
  assert.strictEqual((await S.info(id)).name, 'Servertest');
  await assert.rejects(S.info(g.idOf(g.neuerCode())), /keinen geteilten Ordner/);

  const data = Buffer.from('Hallo Nspire ' + Date.now());
  const up = await S.hochladen(id, 'Übung 1.tns', data);
  assert.strictEqual(up.name, 'Übung 1.tns'); assert.ok(up.loesch.length > 20);
  const up2 = await S.hochladen(id, 'Übung 1.tns', data);
  assert.strictEqual(up2.name, 'Übung 1 (2).tns');

  const l = await S.liste(id);
  assert.deepStrictEqual(l.dateien.map(d => d.name), ['Übung 1 (2).tns', 'Übung 1.tns']);
  assert.ok(Buffer.from(await S.laden(id, 'Übung 1.tns')).equals(data));

  await assert.rejects(S.hochladen(id, 'virus.exe', data), /können nicht geteilt werden/);
  await assert.rejects(S.hochladen(id, '../x.tns', data), /Ungültiger Dateiname/);
  await assert.rejects(S.hochladen(id, 'gross.tns', Buffer.alloc(10 * 1024 * 1024 + 1)), /größer als 10 MB/);
  await assert.rejects(S.loeschen(id, 'Übung 1.tns', 'falsch'), /Nur wer die Datei hochgeladen hat/);

  await S.loeschen(id, 'Übung 1.tns', up.loesch);
  await S.loeschen(id, 'Übung 1 (2).tns', up2.loesch);
  assert.strictEqual((await S.liste(id)).dateien.length, 0);

  const key = process.argv[2];
  if (key) {
    const r = await fetch(g.URL_ORDNER, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ping': key }, body: '{"a":"ping"}' });
    assert.strictEqual(r.status, 200, await r.text());
    const bad = await fetch(g.URL_ORDNER, { method: 'POST', headers: { 'content-type': 'application/json', 'x-ping': 'falsch' }, body: '{"a":"ping"}' });
    assert.strictEqual(bad.status, 403);
  }
  console.log('✔ Server für geteilte Ordner funktioniert' + (key ? ' (mit Wachhalter)' : ''));
})().catch(e => { console.error('✘', e.message); process.exit(1); });
