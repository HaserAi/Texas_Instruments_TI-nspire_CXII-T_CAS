// Prüft mit einem echten Rechner, dass die App den USB-Anschluss nicht blockiert:
//  1. Nach einem Vorgang wird der Rechner wieder freigegeben (ein anderes Programm kann ihn öffnen).
//  2. Läuft die TI-Nspire-Software, lässt die App den Rechner in Ruhe und verbindet danach von selbst.
//  3. Bricht die Verbindung mitten in einer Übertragung ab, hängt nichts und die App verbindet neu.
// Aufruf: npm run test:usb   (TI-Nspire-Software vorher schließen)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const { CalcManager } = require('../electron/calc');
const { Calculator } = require('../electron/nspire');

const wait = ms => new Promise(r => setTimeout(r, ms));
const t0 = Date.now(), log = (...a) => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s`, ...a);
let failed = 0;
const check = (ok, what) => { log(ok ? '✔' : '✘', what); if (!ok) failed++; };
async function until(fn, ms){ const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await wait(100); } return fn(); }

(async () => {
  const m = new CalcManager(st => log('Status:', st.state, st.message || (st.info ? st.info.name : '')));
  m.start();
  check(await until(() => m.state === 'ready', 15000), 'Rechner erkannt');
  if (m.state !== 'ready') throw new Error('Kein Rechner – Test abgebrochen');

  // 1. Freigabe nach Leerlauf
  const items = await m.run(c => c.list('/'));
  check(items.length > 0, `Liste gelesen (${items.length} Einträge)`);
  check(await until(() => !m.c, 10000), 'USB nach Leerlauf freigegeben');
  const other = new Calculator(Calculator.find().dev);
  let otherOk = false;
  try { await other.open(); otherOk = (await other.list('/')).length > 0; } catch (e) { log('anderes Programm:', e.message); }
  await other.close();
  check(otherOk, 'Anderes Programm kann den Rechner benutzen');
  check((await m.run(c => c.list('/'))).length === items.length, 'App verbindet danach selbst wieder');

  // 2. TI-Software (nachgestellt durch einen Prozess mit passendem Namen)
  check(await until(() => !m.c, 10000), 'USB vor dem Start der TI-Software im Leerlauf freigegeben');
  const fakeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nspire-usb-'));
  const fake = path.join(fakeDir, process.platform === 'win32' ? 'TI-Nspire Test.exe' : 'TI-Nspire Test');
  if (process.platform === 'win32') fs.copyFileSync(process.execPath, fake); else fs.symlinkSync(process.execPath, fake);
  const p = spawn(fake, ['-e', 'setTimeout(()=>{},60000)'], { stdio: 'ignore' });
  check(await until(() => m.state === 'error' && !m.c && m.message.includes('Beende die TI-Nspire-Software'), 10000),
    'Hinweis „TI-Software schließen“ erscheint ohne weiteren Dateibefehl');
  let err = null;
  try { await m.run(c => c.list('/')); } catch (e) { err = e; }
  check(err && err.code === 'NOT_READY' && !m.c, 'Bei geöffneter TI-Software wird der Rechner nicht angefasst');
  p.kill(); await wait(200); fs.rmSync(fakeDir, { recursive: true, force: true });
  check(await until(() => m.state === 'ready', 20000), 'Nach dem Schließen verbindet die App von selbst');

  // 3. Abbruch mitten in einer Übertragung (Verbindung wird hart geschlossen, wie beim Abziehen)
  const name = '/zz_USB_Test.tns', data = Buffer.alloc(3 << 20, 7);
  const start = Date.now();
  const job = m.run(c => c.writeFile(name, data));
  await wait(400); m.c.close();
  let e3 = null; try { await job; } catch (e) { e3 = e; }
  const took = Date.now() - start;
  check(!!e3 && took < 6000, `Übertragung bricht sauber ab (${took} ms: ${e3 ? e3.message : 'kein Fehler'})`);
  check(await until(() => m.state === 'ready', 15000), 'Danach wieder verbunden');
  const left = (await m.run(c => c.list('/'))).find(i => '/' + i.name === name);
  if (left) await m.run(c => c.remove(name));
  check(!(await m.run(c => c.list('/'))).some(i => '/' + i.name === name), 'Halbe Testdatei entfernt');

  m.stop();
  console.log(failed ? `\n✘ ${failed} Prüfung(en) fehlgeschlagen` : '\n✔ USB-Test bestanden');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.log('✘', e.message); process.exit(1); });
