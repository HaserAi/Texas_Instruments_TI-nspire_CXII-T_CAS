// Cal-Nspire (bis 1.7: „Nspire Datei-Manager“) – Desktop-App für macOS und Windows (Electron).
// Die Oberfläche (src/index.html) ruft über window.nspire.call() die Befehle unten auf.
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, clipboard, ClipboardItem, nativeImage, nativeTheme, net, screen, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const { CalcHost, HostError } = require('./host');
const { textToStrokes } = require('./keys');
const crypto = require('crypto');
const { findUpdate, RELEASES } = require('./updates');
const updater = require('./updater');
const geteilt = require('./geteilt');
const umzug = require('./umzug');
const KI = require('./ki');
const Tresor = require('./tresor');

const IS_MAC = process.platform === 'darwin';
const APP_NAME = 'Cal-Nspire';
const OLD_NAME = 'Nspire Datei-Manager';          // Name bis Version 1.7
const SKIP = new Set(['desktop.ini', 'thumbs.db']);
let win = null;
let floatWin = null;                                   // „Rechner steuern“: eigenes, rahmenloses Fenster in Rechnerform
let floatRatio = 0, floatExtra = 0, floatShift = 0;   // Seitenverhältnis des Gehäuses; Verbreiterung für „KI fragen“
const alive = w => !!w && !w.isDestroyed();
const front = () => alive(floatWin) ? floatWin : win;  // Fenster für Dialoge und Menübefehle
const calc = new CalcHost((event, data) => { for (const w of [win, floatWin]) if (alive(w)) w.webContents.send(event === 'status' ? 'calc' : event, data); });
const isCalc = p => typeof p === 'string' && p.startsWith('nspire:');
const isShared = p => typeof p === 'string' && p.startsWith(geteilt.PREFIX);

/* ---------- Einstellungen (Arbeitsordner, Fenstergröße) ---------- */
const settingsFile = () => path.join(app.getPath('userData'), 'einstellungen.json');
function loadSettings(){ try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; } }
function saveSettings(patch){
  const s = { ...loadSettings(), ...patch };
  try { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2)); } catch {}
}

const SELFTEST_ROOT = process.env.NSPIRE_SELFTEST_ROOT || null;
// Selbsttest mit eigenem Profil, damit er neben der geöffneten App laufen kann
if (SELFTEST_ROOT) app.setPath('userData', path.join(SELFTEST_ROOT, '..', path.basename(SELFTEST_ROOT) + '-profil'));
else migrateUserData();
// Mac: Chromium soll für seine eigene Verschlüsselung (Cookies) nicht den Schlüsselbund benutzen – sonst fragt macOS
// bei einer nicht bei Apple registrierten App nach jedem Update nach dem Passwort für „Cal-Nspire Safe Storage“.
// Die API-Schlüssel verschlüsselt die App auf dem Mac selbst (electron/tresor.js).
if (process.platform === 'darwin') app.commandLine.appendSwitch('use-mock-keychain');

// Ab 1.8 heisst die App „Cal-Nspire“: Einstellungen aus dem alten Ordner übernehmen (electron/umzug.js)
function migrateUserData(){
  try {
    const now = app.getPath('userData');
    if (umzug.migrateUserData(now, path.join(path.dirname(now), OLD_NAME))) console.log('[umzug] Einstellungen übernommen');
  } catch (e) { console.error('[umzug]', e.message); }
}
function rootDir(){
  if (SELFTEST_ROOT) return path.resolve(SELFTEST_ROOT);
  const saved = loadSettings().root;
  if (saved && fs.existsSync(saved)) return saved;
  const docs = app.getPath('documents');
  const ti = path.join(docs, 'TI-Nspire CX');
  return fs.existsSync(ti) ? ti : docs;
}

/* ---------- Hilfen ---------- */
class UserError extends Error {}
const ui = p => p.split(path.sep).join('/');               // Pfade für die Oberfläche immer mit „/“
const same = (a, b) => path.relative(a, b) === '';

function checked(p){
  if (typeof p !== 'string') throw new UserError('Ungültiger Pfad.');
  const abs = path.resolve(p), root = rootDir();
  const rel = path.relative(root, abs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new UserError('Zugriff ist nur innerhalb des Arbeitsordners erlaubt.');
  if (!fs.existsSync(abs)) throw new UserError(`„${path.basename(abs)}“ wurde nicht gefunden.`);
  return abs;
}
const isRoot = p => same(p, rootDir());
const inside = (child, parent) => { const r = path.relative(parent, child); return r !== '' && !r.startsWith('..') && !path.isAbsolute(r); };

function validName(n){
  n = String(n || '').trim();
  if (!n || /[\\/:*?"<>|]/.test(n) || n.startsWith('.') || n.endsWith('.') || Buffer.byteLength(n) > 255)
    throw new UserError('Ungültiger Name. Nicht erlaubt sind \\ / : * ? " < > | sowie ein Punkt am Anfang oder Ende.');
  return n;
}

function unique(dir, name){
  let t = path.join(dir, name);
  if (!fs.existsSync(t)) return t;
  const ext = path.extname(name), stem = ext ? name.slice(0, -ext.length) : name;
  for (let i = 2; ; i++) { t = path.join(dir, `${stem} (${i})${ext}`); if (!fs.existsSync(t)) return t; }
}

async function entry(dir, name){
  const full = path.join(dir, name);
  let st; try { st = await fsp.stat(full); } catch { return null; }
  const d = { name, path: ui(full), dir: st.isDirectory(), size: st.isDirectory() ? 0 : st.size, mtime: st.mtimeMs, count: 0, hasSub: false };
  if (d.dir) {
    try {
      const kids = (await fsp.readdir(full, { withFileTypes: true })).filter(k => visible(k.name));
      d.count = kids.length; d.hasSub = kids.some(k => k.isDirectory());
    } catch {}
  }
  return d;
}
const visible = n => !n.startsWith('.') && !SKIP.has(n.toLowerCase());

async function copyAny(src, dst){ await fsp.cp(src, dst, { recursive: true, errorOnExist: true, force: false, preserveTimestamps: true }); }
async function moveAny(src, dst){
  try { await fsp.rename(src, dst); }
  catch (e) { if (e.code !== 'EXDEV') throw e; await copyAny(src, dst); await fsp.rm(src, { recursive: true, force: true }); }
}

/* ---------- Geteilte Ordner ----------
   Pfade: „geteilt:<ID>“ ist ein Ordner, „geteilt:<ID>/<Name>“ eine Datei darin (keine Unterordner).
   Die beigetretenen Ordner (mit Code) und die Lösch-Schlüssel eigener Uploads stehen in den Einstellungen. */
const shared = geteilt.create((url, options) => net.fetch(url, options));
const sharedFolders = () => Array.isArray(loadSettings().geteilt) ? loadSettings().geteilt : [];
const sharedId = p => p.slice(geteilt.PREFIX.length).split('/')[0];
const sharedName = p => { const i = p.indexOf('/'); return i < 0 ? '' : p.slice(i + 1); };
function sharedRoot(p){
  const id = sharedId(p), f = sharedFolders().find(x => geteilt.idOf(x.code) === id);
  if (!f) throw new UserError('Diesen geteilten Ordner hast du verlassen.');
  return { id, ...f };
}
const sharedKeys = () => loadSettings().geteiltLoeschen || {};
function rememberKey(id, name, key){ saveSettings({ geteiltLoeschen: { ...sharedKeys(), [`${id}/${name}`]: key } }); }

// Bytes einer Datei, egal wo sie liegt
async function bytesOf(p){
  if (isShared(p)) { sharedRoot(p); return { name: sharedName(p), data: await shared.laden(sharedId(p), sharedName(p)) }; }
  if (isCalc(p)) { const f = await calc.call('read', { path: p }); return { name: f.name, data: Buffer.from(f.data) }; }
  const src = checked(p);
  if ((await fsp.stat(src)).isDirectory()) throw new UserError(`„${path.basename(src)}“ ist ein Ordner. Geteilt werden können nur einzelne Dateien.`);
  return { name: path.basename(src), data: await fsp.readFile(src) };
}
async function shareUpload(id, name, data){
  const r = await shared.hochladen(id, name, data);
  rememberKey(id, r.name, r.loesch);
  return geteilt.PREFIX + id + '/' + r.name;
}
// Kopieren, wenn ein geteilter Ordner beteiligt ist. Aus geteilten Ordnern wird immer nur kopiert.
async function transferShared(paths, destP){
  const out = [];
  if (isShared(destP)) {
    const { id } = sharedRoot(destP);
    for (const p of paths) { const f = await bytesOf(p); out.push(await shareUpload(id, f.name, f.data)); }
    return out;
  }
  const tmp = isCalc(destP) ? await fsp.mkdtemp(path.join(os.tmpdir(), 'nspire-geteilt-')) : null;
  try {
    const files = [];
    for (const p of paths) {
      const f = await bytesOf(p);
      const t = unique(tmp || checked(destP), validName(f.name));
      await fsp.writeFile(t, f.data);
      files.push(t); out.push(ui(t));
    }
    return tmp ? await uploadPaths(files, destP) : out;
  } finally { if (tmp) await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); }
}
async function importShared(list, dest){
  const { id } = sharedRoot(dest), out = [];
  for (const p of list) {
    const abs = path.resolve(String(p));
    if ((await fsp.stat(abs)).isDirectory()) throw new UserError(`„${path.basename(abs)}“ ist ein Ordner. Geteilt werden können nur einzelne Dateien.`);
    out.push(await shareUpload(id, path.basename(abs), await fsp.readFile(abs)));
  }
  return out;
}

async function transfer(paths, destP, copy){
  if (isShared(destP) || paths.some(isShared)) return transferShared(paths, destP);
  if (isCalc(destP) || paths.some(isCalc)) return transferCalc(paths, destP, copy);
  const dest = checked(destP), out = [];
  for (const p of paths) {
    const src = checked(p);
    if (isRoot(src)) throw new UserError('Der Arbeitsordner selbst kann nicht verschoben werden.');
    if (same(src, dest) || inside(dest, src)) throw new UserError(`„${path.basename(src)}“ kann nicht in sich selbst ${copy ? 'kopiert' : 'verschoben'} werden.`);
    if (!copy && same(path.dirname(src), dest)) { out.push(ui(src)); continue; }
    const t = unique(dest, path.basename(src));
    copy ? await copyAny(src, t) : await moveAny(src, t);
    out.push(ui(t));
  }
  return out;
}

// Übertragungen, an denen der Rechner beteiligt ist (Rechner ⇄ Rechner, Computer ⇄ Rechner)
async function transferCalc(paths, destP, copy){
  const dest = isCalc(destP) ? destP : checked(destP);
  const local = paths.map(p => {
    if (isCalc(p)) return p;
    const src = checked(p);
    if (isRoot(src)) throw new UserError('Der Arbeitsordner selbst kann nicht übertragen werden.');
    return src;
  });
  const r = await calc.call('transfer', { paths: local, dest, copy });
  for (const src of r.trash) await shell.trashItem(src);
  return r.out;
}

const uploadPaths = (list, dest) => calc.call('upload', { files: list.map(p => path.resolve(String(p))), dest });

function needPaths(a){
  if (!Array.isArray(a.paths) || !a.paths.length) throw new UserError('Keine Objekte ausgewählt.');
  return a.paths.map(checked);
}

/* ---------- Bildschirmaufnahme ----------
   Die Daten laufen während der Aufnahme in eine Zwischendatei; am Ende fragt die App, wohin damit. */
let recording = null;
const stampName = () => 'Rechner ' + new Date().toLocaleString('sv-SE').replace(/:/g, '.');
function videoDir(){
  if (SELFTEST_ROOT) return rootDir();
  try { return app.getPath('videos'); } catch { return rootDir(); }
}
function moveFile(from, to){
  try { fs.renameSync(from, to); }
  catch (e) { if (e.code !== 'EXDEV') throw e; fs.copyFileSync(from, to); fs.unlinkSync(from); }   // anderes Laufwerk
}
// Beim Beenden mitten in einer Aufnahme: nichts verlieren, sondern ohne Rückfrage sichern
function rescueRecording(){
  if (!recording) return;
  try {
    if (fs.statSync(recording.file).size) moveFile(recording.file, path.join(videoDir(), `${stampName()}.${recording.ext}`));
    else fs.unlinkSync(recording.file);
  } catch (e) { console.error('[aufnahme]', e.message); }
  recording = null;
}

/* ---------- KI-Leiste ----------
   Schlüssel verschlüsselt in den Einstellungen (electron/tresor.js), Gespräche in ki-verlauf.json, Anhänge nur im Speicher. */
const KI_MOCK = !!process.env.NSPIRE_KI_MOCK;
const kiSettings = () => ({ anbieter: 'claude', modelle: {}, schluessel: {}, hinweis: false, ...(loadSettings().ki || {}) });
const kiSave = patch => saveSettings({ ki: { ...kiSettings(), ...patch } });
let tresorObj = null;
const tresor = () => tresorObj || (tresorObj = Tresor.create({ dir: app.getPath('userData'), safeStorage }));
async function kiKey(anbieter){
  const enc = kiSettings().schluessel[anbieter];
  if (!enc || !tresor().passt(enc)) return null;
  const r = await tresor().entschluesseln(enc);
  if (!r) return null;
  if (r.neu) kiSave({ schluessel: { ...kiSettings().schluessel, [anbieter]: await tresor().verschluesseln(r.text) } });
  return r.text;
}
const kiSicher = () => tresor().verfuegbar();
const ki = KI.create({ fetch: (url, options) => net.fetch(url, options), Anthropic: require('@anthropic-ai/sdk').Anthropic, schluessel: kiKey, mock: KI_MOCK });
const kiAnh = new Map();          // Kennung → Anhang (mit Inhalt); nur solange die App läuft
let kiLaeuft = null;              // AbortController der laufenden Anfrage
const kiVerlaufFile = () => path.join(app.getPath('userData'), 'ki-verlauf.json');
function kiVerlauf(){ try { const v = JSON.parse(fs.readFileSync(kiVerlaufFile(), 'utf8')); return Array.isArray(v) ? v : []; } catch { return []; } }
function kiVerlaufSpeichern(v){
  try { fs.mkdirSync(path.dirname(kiVerlaufFile()), { recursive: true }); fs.writeFileSync(kiVerlaufFile(), JSON.stringify(v.slice(0, 50))); } catch (e) { console.error('[ki]', e.message); }
}
async function kiStatus(){
  const s = kiSettings();
  return { anbieter: s.anbieter, hinweis: !!s.hinweis, test: KI_MOCK, verschluesselung: KI_MOCK || await kiSicher(),
    liste: Object.entries(KI.ANBIETER).map(([id, a]) => ({ id, name: a.name, url: a.schluesselUrl, anleitung: a.anleitung, schluessel: KI_MOCK || tresor().passt(s.schluessel[id]), neuEintragen: !KI_MOCK && !!s.schluessel[id] && !tresor().passt(s.schluessel[id]), model: s.modelle[id] || a.standard || '' })) };
}
async function kiLesen(paths){
  const out = [];
  for (const p of paths) {
    let f;
    if (isShared(p) || isCalc(p) || inside(path.resolve(p), rootDir())) f = await bytesOf(p);
    else {   // aus dem Finder/Explorer hineingezogen oder im Dialog gewählt
      const abs = path.resolve(String(p));
      if ((await fsp.stat(abs)).isDirectory()) throw new UserError(`„${path.basename(abs)}“ ist ein Ordner. Hänge einzelne Dateien an.`);
      f = { name: path.basename(abs), data: await fsp.readFile(abs) };
    }
    const a = KI.anhang(f.name, f.data, data => require('./tns-jobs').open({ data }));
    const id = crypto.randomUUID();
    kiAnh.set(id, a);
    out.push({ id, name: a.name, art: a.art, groesse: a.groesse });
  }
  return out;
}
// Zwei feste Ordner im Arbeitsordner: Material für die KI und fertige Ergebnisse
const KI_EIN = 'KI-Dateien', KI_AUS = 'KI-Ergebnisse';
async function kiOrdner(){
  if (SELFTEST_ROOT && !KI_MOCK) return null;   // Selbsttests zählen die Dateien im Arbeitsordner
  const r = rootDir(), ein = path.join(r, KI_EIN), aus = path.join(r, KI_AUS);
  for (const d of [ein, aus]) {
    try { if (!(await fsp.stat(d)).isDirectory()) return null; }   // gleichnamige Datei: nichts anlegen
    catch { await fsp.mkdir(d, { recursive: true }).catch(() => {}); }
  }
  return { eingang: ui(ein), ausgang: ui(aus) };
}
const kiOhneInhalt = m => ({ ...m, anhaenge: (m.anhaenge || []).map(a => ({ id: a.id, name: a.name })) });

/* ---------- Befehle ---------- */
const handlers = {
  async kiStatus(){ return kiStatus(); },
  async kiOrdner(){ return kiOrdner(); },
  // Dateien im Ordner „KI-Dateien“, neueste zuerst (zum schnellen Anhängen)
  async kiEingang(){
    const o = await kiOrdner(); if (!o) return [];
    const dir = path.join(rootDir(), KI_EIN);
    const names = (await fsp.readdir(dir).catch(() => [])).filter(n => visible(n) && KI.erlaubt(n));
    const out = [];
    for (const n of names) { try { const st = await fsp.stat(path.join(dir, n)); if (st.isFile()) out.push({ name: n, path: ui(path.join(dir, n)), mtime: st.mtimeMs, size: st.size }); } catch {} }
    return out.sort((a, b) => b.mtime - a.mtime).slice(0, 30);
  },
  async kiEinstellen(a){
    const s = kiSettings();
    const patch = {};
    if (a.anbieter && KI.ANBIETER[a.anbieter]) patch.anbieter = a.anbieter;
    if (a.model && a.fuer && KI.ANBIETER[a.fuer]) patch.modelle = { ...s.modelle, [a.fuer]: String(a.model) };
    if (typeof a.hinweis === 'boolean') patch.hinweis = a.hinweis;
    kiSave(patch);
    return kiStatus();
  },
  // Schlüssel prüfen (Modelle abrufen) und verschlüsselt ablegen; leer = entfernen
  async kiSchluessel(a){
    const id = a.anbieter;
    if (!KI.ANBIETER[id]) throw new UserError('Unbekannter Anbieter.');
    const s = kiSettings();
    const key = String(a.key || '').trim();
    if (!key) { const k = { ...s.schluessel }; delete k[id]; kiSave({ schluessel: k }); return kiStatus(); }
    if (!await kiSicher()) throw new UserError('Auf diesem Computer kann die App keine Schlüssel sicher ablegen.');
    let ids;
    try { ids = await ki.modelle(id, key); } catch (e) { throw new UserError(e.message); }
    if (!ids.length) throw new UserError('Mit diesem Schlüssel steht kein passendes Modell zur Verfügung.');
    const model = s.modelle[id] && ids.includes(s.modelle[id]) ? s.modelle[id] : ki.vorschlag(id, ids);
    kiSave({ schluessel: { ...s.schluessel, [id]: await tresor().verschluesseln(key) }, modelle: { ...s.modelle, [id]: model }, anbieter: id });
    return kiStatus();
  },
  async kiModelle(a){
    if (!KI_MOCK && !await kiKey(a.anbieter)) return [];
    try { return await ki.modelle(a.anbieter); } catch (e) { throw new UserError(e.message); }
  },
  async kiAnhaengen(a){ return kiLesen(Array.isArray(a.paths) ? a.paths : []); },
  // Bild direkt aus der Oberfläche: Rechner-Bildschirm oder mit ⌘V eingefügtes Foto (data:-URL)
  async kiBild(a){
    if (typeof a.url !== 'string' || a.url.length > 15 * 1024 * 1024) throw new UserError('Das Bild ist zu groß (höchstens etwa 10 MB).');
    let bild;
    try { bild = KI.bildAnhang(a.name, a.url); } catch (e) { throw new UserError(e.message); }
    const id = crypto.randomUUID();
    kiAnh.set(id, bild);
    return { id, name: bild.name, art: bild.art, groesse: bild.groesse };
  },
  async kiDateiWaehlen(){
    const o = await kiOrdner();
    const r = await dialog.showOpenDialog(front(), { title: 'Datei für die KI anhängen', buttonLabel: 'Anhängen', properties: ['openFile', 'multiSelections'],
      ...(o ? { defaultPath: path.join(rootDir(), KI_EIN) } : {}),
      filters: [{ name: 'PDF, Bilder, Word, Text, TI-Nspire', extensions: ['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'docx', 'txt', 'md', 'py', 'csv', 'tns'] }] });
    return r.canceled ? [] : kiLesen(r.filePaths);
  },
  async kiSenden(a, sender){
    if (kiLaeuft) throw new UserError('Es läuft schon eine Anfrage.');
    const s = kiSettings(), anbieter = s.anbieter, model = s.modelle[anbieter] || KI.ANBIETER[anbieter].standard;
    if (!model) throw new UserError(`Für ${KI.ANBIETER[anbieter].name} ist noch kein Modell gewählt. Öffne die KI-Einstellungen (Zahnrad).`);
    const text = String(a.text || '').trim();
    const ids = (Array.isArray(a.anhaenge) ? a.anhaenge : []).filter(id => kiAnh.has(id));
    if (!text && !ids.length) throw new UserError('Schreib eine Nachricht oder hänge eine Datei an.');
    const gesamt = ids.reduce((n, id) => n + (kiAnh.get(id).groesse || 0), 0);
    if (gesamt > 30 * 1024 * 1024) throw new UserError('Die Anhänge sind zusammen größer als 30 MB.');
    const v = kiVerlauf();
    let g = a.gespraech && v.find(x => x.id === a.gespraech);
    if (!g) g = { id: crypto.randomUUID(), titel: (text || kiAnh.get(ids[0]).name).slice(0, 60), nachrichten: [], modus: a.modus === 'fehler' ? 'fehler' : 'dokument' };
    // Ein Gespräch behält seinen Modus: „fehler“ = KI am Rechner (Eingabefehler finden), sonst Dokumente bauen
    const modus = g.modus === 'fehler' ? 'fehler' : 'dokument';
    const frage = { rolle: 'user', text, anhaenge: ids.map(id => ({ id, name: kiAnh.get(id).name })), zeit: Date.now() };
    // Verlauf für das Modell: Anhänge aus dem Speicher; nach einem Neustart sind sie weg
    const fuerModell = [...g.nachrichten, frage].map(m => {
      if (m.rolle === 'assistant') return { rolle: 'assistant', text: m.text + (m.dokument ? `\n[Dokument „${m.dokument.name}“ erstellt]` : '') + (m.korrektur ? `\n[Richtige Eingabe: ${m.korrektur}]` : '') };
      const da = (m.anhaenge || []).filter(x => kiAnh.has(x.id)), weg = (m.anhaenge || []).filter(x => !kiAnh.has(x.id));
      return { rolle: 'user', text: m.text + (weg.length ? `\n(Anhang nicht mehr verfügbar: ${weg.map(x => x.name).join(', ')})` : ''), anhaenge: da.map(x => kiAnh.get(x.id)) };
    });
    kiLaeuft = new AbortController();
    let r;
    // Zwischenstand an die Leiste schicken, höchstens etwa 20-mal pro Sekunde
    // an das Fenster, das gefragt hat (Hauptfenster oder schwebender Rechner)
    const ziel = sender && !sender.isDestroyed() ? sender : alive(win) ? win.webContents : null;
    const anfrage = String(a.anfrage || ''), senden = d => { if (ziel && !ziel.isDestroyed()) ziel.send('ki', { anfrage, ...d }); };
    let zuletzt = 0, wartend = null, timer = null;
    const fortschrittMelden = d => {
      wartend = d;
      const jetzt = Date.now();
      if (jetzt - zuletzt >= 50) { zuletzt = jetzt; senden(wartend); wartend = null; }
      else if (!timer) timer = setTimeout(() => { timer = null; if (wartend) { zuletzt = Date.now(); senden(wartend); wartend = null; } }, 50);
    };
    const ci = calc.status.state === 'ready' && calc.status.info;
    const rechner = ci ? { model: ci.model, name: ci.name, os: ci.os } : null;
    try { r = await ki.fragen({ anbieter, model, verlauf: fuerModell, signal: kiLaeuft.signal, fortschrittMelden, modus, rechner }); }
    catch (e) { throw new UserError(e.message); }
    finally { kiLaeuft = null; clearTimeout(timer); }
    const antwort = { rolle: 'assistant', text: r.antwort, dokument: r.dokument, ...(r.korrektur ? { korrektur: r.korrektur } : {}), ...(r.warnung ? { warnung: r.warnung } : {}), ...(r.nachgebessert ? { nachgebessert: true } : {}), anbieter: KI.ANBIETER[anbieter].name, model, zeit: Date.now() };
    g.nachrichten.push(frage, antwort);
    g.zeit = Date.now();
    kiVerlaufSpeichern([g, ...v.filter(x => x.id !== g.id)]);
    return { gespraech: g.id, titel: g.titel, modus, frage: kiOhneInhalt(frage), antwort };
  },
  async kiAbbrechen(){ if (kiLaeuft) kiLaeuft.abort(); return true; },
  async kiVerlauf(){ return kiVerlauf().map(g => ({ id: g.id, titel: g.titel, zeit: g.zeit, anzahl: g.nachrichten.length, modus: g.modus === 'fehler' ? 'fehler' : 'dokument' })); },
  async kiGespraech(a){ const g = kiVerlauf().find(x => x.id === a.id); if (!g) throw new UserError('Dieses Gespräch gibt es nicht mehr.'); return { ...g, nachrichten: g.nachrichten.map(kiOhneInhalt) }; },
  async kiLoeschen(a){ kiVerlaufSpeichern(a.alle ? [] : kiVerlauf().filter(x => x.id !== a.id)); return true; },
  // Dokument aus einer Antwort bauen und in einen Ordner (Computer, Rechner, geteilt) legen
  async kiSpeichern(a){
    let data;
    try { data = KI.bauen(a.dokument, { TNS: require('./tns'), leer: fs.readFileSync(path.join(__dirname, 'leer.tns')) }); }
    catch (e) { throw new UserError('Das Dokument konnte nicht gebaut werden: ' + e.message); }
    return handlers.importData({ dest: a.dest, name: KI.dateiname(a.dokument.name), data: data.toString('base64') });
  },
  async openLink(a){
    const ok = Object.values(KI.ANBIETER).some(x => x.schluesselUrl === a.url);
    if (!ok) throw new UserError('Dieser Link ist nicht erlaubt.');
    await shell.openExternal(a.url);
    return true;
  },
  async appearance(a){
    if (THEMES.includes(a.theme)) { nativeTheme.themeSource = a.theme; saveSettings({ theme: a.theme }); buildMenu(); }
    if (typeof a.effects === 'boolean') { saveSettings({ effects: a.effects }); applyEffects(); buildMenu(); }
    return { theme: a.theme || savedTheme(), effects: effectsOn() };
  },
  async menuState(a){ return menuState(a); },
  async checkUpdates(){ return lookForUpdate(true); },
  async appVersion(){ return app.getVersion(); },
  // Einstellungsfenster: Werte für den Bereich „Updates“; Erscheinungsbild und Arbeitsordner haben eigene Befehle
  async settings(){
    return { version: app.getVersion(), autoUpdate: autoUpdate(), lastUpdateCheck: loadSettings().lastUpdateCheck || null,
      update: UPD.status, busy: UPD.busy, packaged: app.isPackaged,
      selfUpdate: !!updater.installTarget({ exePath: app.getPath('exe'), isPackaged: app.isPackaged }) };
  },
  async setSettings(a){
    if (typeof a.autoUpdate === 'boolean') saveSettings({ autoUpdate: a.autoUpdate });
    return handlers.settings();
  },
  async openReleases(){ await shell.openExternal(RELEASES); return true; },
  // Nur im Selbsttest: USB-Hintergrundprozess abschießen, um den Neustart zu prüfen
  ...(SELFTEST_ROOT ? {
    async debugKillHost(){ calc.kill(); return true; },
    async debugQuit(){ setTimeout(() => app.quit(), 100); return true; },
    async debugInput(a){ win.focus(); win.webContents.focus(); win.webContents.sendInputEvent(a.event); return true; },
    async debugFreezeHost(){ process.kill(calc.child.pid, 'SIGSTOP'); return true; }
  } : {}),

  async root(){ const r = rootDir(); return { path: ui(r), name: path.basename(r) }; },

  async chooseRoot(){
    const r = await dialog.showOpenDialog(win, { title: 'Arbeitsordner wählen', buttonLabel: 'Auswählen', defaultPath: rootDir(),
      properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    saveSettings({ root: r.filePaths[0] });
    return { path: ui(r.filePaths[0]), name: path.basename(r.filePaths[0]) };
  },

  async calcStatus(){ return calc.status; },
  async calcReconnect(){ return calc.call('reconnect'); },
  async calcInfo(){ return calc.call('info'); },

  // Steuern: Bildschirm und Tastatur des Rechners
  async calcScreen(a){ return calc.call('screen', { since: a.since }); },
  async calcKeys(a){ return calc.call('keys', { keys: a.keys }); },
  async calcCheck(a){ const r = textToStrokes(a.text || '', a); return { count: r.strokes.length, bad: r.bad }; },
  async calcType(a){ return calc.call('type', { text: String(a.text || ''), mode: a.mode, enterAtEnd: !!a.enterAtEnd }); },
  async calcStopTyping(){ return calc.call('stopTyping'); },
  async calcRelease(){ return calc.call('release'); },
  // Rechner als eigenes Fenster: schwebt rahmenlos auf dem Schreibtisch, die App ist so lange ausgeblendet
  async calcFloat(){ openFloat(); return true; },
  async floatClose(){ if (alive(floatWin)) floatWin.close(); return true; },
  // Seitenverhältnis des Gehäuses (aus der Oberfläche gemessen): Fenster passend machen und beim Ziehen festhalten
  async floatFit(a){
    if (!alive(floatWin) || !(a.ratio > 0.2 && a.ratio < 2)) return false;
    floatRatio = a.ratio;
    const b = floatWin.getBounds(), w = Math.round(b.height * a.ratio) + floatExtra;
    floatWin.setAspectRatio(floatExtra ? 0 : a.ratio);
    floatWin.setBounds({ x: b.x + Math.round((b.width - w) / 2), y: b.y, width: w, height: b.height });
    return true;
  },
  // Größer/kleiner um die Mitte, innerhalb des Bildschirms
  async floatZoom(a){
    if (!alive(floatWin)) return false;
    const b = floatWin.getBounds(), wa = screen.getDisplayMatching(b).workArea, ratio = (b.width - floatExtra) / b.height;
    const h = Math.max(480, Math.min(wa.height, Math.round(b.height * (a.dir > 0 ? 1.12 : 1 / 1.12)))), w = Math.round(h * ratio) + floatExtra;
    const x = Math.max(wa.x, Math.min(wa.x + wa.width - w, Math.round(b.x + (b.width - w) / 2)));
    const y = Math.max(wa.y, Math.min(wa.y + wa.height - h, Math.round(b.y + (b.height - h) / 2)));
    floatWin.setBounds({ x, y, width: w, height: h });
    return true;
  },
  // „KI fragen“ im schwebenden Rechner: Fenster um die Leiste verbreitern bzw. wieder schmal machen.
  // Das Gehäuse bleibt, wo es ist; nur wenn rechts kein Platz ist, rückt das Fenster nach links (und beim Schließen zurück).
  async floatSide(a){
    if (!alive(floatWin)) return false;
    const b = floatWin.getBounds(), wa = screen.getDisplayMatching(b).workArea;
    if (a.on && !floatExtra) {
      const extra = Math.max(200, Math.min(600, Math.round(Number(a.width) || 376)));
      const w = Math.min(wa.width, b.width + extra), x = Math.max(wa.x, Math.min(b.x, wa.x + wa.width - w));
      floatShift = b.x - x; floatExtra = w - b.width;
      floatWin.setAspectRatio(0);
      floatWin.setBounds({ x, y: b.y, width: w, height: b.height });
    } else if (!a.on && floatExtra) {
      const w = Math.max(220, b.width - floatExtra), x = Math.min(b.x + floatShift, wa.x + wa.width - w);
      floatExtra = 0; floatShift = 0;
      floatWin.setBounds({ x, y: b.y, width: w, height: b.height });
      if (floatRatio) floatWin.setAspectRatio(floatRatio);
    }
    return true;
  },

  async screenshotCopy(a){
    const png = nativeImage.createFromDataURL(String(a.png)).toPNG();
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
    if (!await clipboard.has('image/png')) throw new UserError('Das Bild konnte nicht in die Zwischenablage kopiert werden.');
    return true;
  },
  async screenshotSave(a){
    const stamp = new Date().toLocaleString('sv-SE').replace(/:/g, '.');
    const r = await dialog.showSaveDialog(front(), { title: 'Bildschirm speichern', defaultPath: path.join(rootDir(), `Rechner ${stamp}.png`),
      filters: [{ name: 'PNG-Bild', extensions: ['png'] }] });
    if (r.canceled || !r.filePath) return null;
    await fsp.writeFile(r.filePath, nativeImage.createFromDataURL(String(a.png)).toPNG());
    return path.basename(r.filePath);
  },

  async recStart(a){
    rescueRecording();
    const ext = a.ext === 'webm' ? 'webm' : 'mp4';
    const file = path.join(app.getPath('temp'), `nspire-aufnahme-${Date.now()}.${ext}`);
    await fsp.writeFile(file, Buffer.alloc(0));
    recording = { file, ext };
    front().webContents.setBackgroundThrottling(false);   // auch verdeckt oder minimiert weiter aufnehmen
    return true;
  },
  async recChunk(a){
    if (!recording) throw new UserError('Es läuft keine Aufnahme.');
    await fsp.appendFile(recording.file, Buffer.from(a.data));
    return true;
  },
  async recStop(){
    const r = recording; if (!r) return null;
    if (!SELFTEST_ROOT) front().webContents.setBackgroundThrottling(true);
    if (!(await fsp.stat(r.file)).size) { recording = null; await fsp.unlink(r.file); throw new UserError('Die Aufnahme ist leer.'); }
    let target = SELFTEST_ROOT ? path.join(videoDir(), `${stampName()}.${r.ext}`) : null;
    while (!target) {
      const s = await dialog.showSaveDialog(front(), { title: 'Aufnahme speichern', defaultPath: path.join(videoDir(), `${stampName()}.${r.ext}`),
        filters: [{ name: 'Video', extensions: [r.ext] }] });
      if (!s.canceled && s.filePath) { target = s.filePath; break; }
      const q = await dialog.showMessageBox(front(), { type: 'question', message: 'Aufnahme verwerfen?', buttons: ['Speichern …', 'Verwerfen'], defaultId: 0, cancelId: 0 });
      if (q.response === 1) { await fsp.unlink(r.file); recording = null; return null; }
    }
    await moveAny(r.file, target);
    recording = null;
    return path.basename(target);
  },

  // Geteilte Ordner: anlegen, beitreten, verlassen
  async sharedFolders(){ return sharedFolders().map(f => ({ path: geteilt.PREFIX + geteilt.idOf(f.code), name: f.name, code: f.code })); },
  async sharedCreate(a){
    const name = String(a.name || '').trim().slice(0, 60) || 'Geteilter Ordner';
    const code = geteilt.neuerCode();
    await shared.anlegen(geteilt.idOf(code), name);
    saveSettings({ geteilt: [...sharedFolders(), { code, name }] });
    return { path: geteilt.PREFIX + geteilt.idOf(code), name, code };
  },
  async sharedJoin(a){
    const code = geteilt.normCode(a.code);
    if (!code) throw new UserError('Der Code hat 12 Zeichen, z. B. K7QM-2XRP-H4TD.');
    const id = geteilt.idOf(code);
    const p = geteilt.PREFIX + id;
    const had = sharedFolders().find(f => f.code === code);
    if (had) return { path: p, name: had.name, code, schon: true };
    const { name } = await shared.info(id);
    saveSettings({ geteilt: [...sharedFolders(), { code, name }] });
    return { path: p, name, code };
  },
  async sharedLeave(a){
    const id = sharedId(String(a.path || ''));
    saveSettings({ geteilt: sharedFolders().filter(f => geteilt.idOf(f.code) !== id) });
    return true;
  },

  async list(a){
    if (isShared(a.path)) {
      const { id } = sharedRoot(a.path), keys = sharedKeys();
      const r = await shared.liste(id);
      // Name im Server geändert? Dann lokal übernehmen
      if (r.name && sharedFolders().some(f => geteilt.idOf(f.code) === id && f.name !== r.name))
        saveSettings({ geteilt: sharedFolders().map(f => geteilt.idOf(f.code) === id ? { ...f, name: r.name } : f) });
      return r.dateien.map(d => ({ name: d.name, path: geteilt.PREFIX + id + '/' + d.name, dir: false, size: d.groesse, mtime: d.zeit,
        count: 0, hasSub: false, mine: !!keys[`${id}/${d.name}`] }));
    }
    if (isCalc(a.path)) return calc.call('list', { path: a.path });
    const dir = checked(a.path);
    const names = (await fsp.readdir(dir)).filter(visible);
    return (await Promise.all(names.map(n => entry(dir, n)))).filter(Boolean);
  },

  async mkdir(a){
    if (isShared(a.parent)) throw new UserError('In geteilten Ordnern gibt es keine Unterordner.');
    if (isCalc(a.parent)) return calc.call('mkdir', { parent: a.parent, name: validName(a.name) });
    const t = unique(checked(a.parent), validName(a.name));
    await fsp.mkdir(t);
    return ui(t);
  },

  async rename(a){
    if (isShared(a.path)) throw new UserError('Dateien in geteilten Ordnern lassen sich nicht umbenennen. Lade sie unter neuem Namen hoch.');
    if (isCalc(a.path)) return calc.call('rename', { path: a.path, name: validName(a.name) });
    const src = checked(a.path);
    if (isRoot(src)) throw new UserError('Den Arbeitsordner kannst du hier nicht umbenennen.');
    const name = validName(a.name), t = path.join(path.dirname(src), name);
    if (t === src) return ui(src);
    if (fs.existsSync(t) && t.toLowerCase() !== src.toLowerCase()) throw new UserError(`„${name}“ existiert hier bereits.`);
    await fsp.rename(src, t);
    return ui(t);
  },

  async move(a){ return transfer(a.paths, a.dest, false); },
  async copy(a){ return transfer(a.paths, a.dest, true); },

  async trash(a){
    const inShared = (a.paths || []).filter(isShared);
    if (inShared.length) {
      const keys = sharedKeys();
      for (const p of inShared) {
        const { id } = sharedRoot(p), name = sharedName(p), key = keys[`${id}/${name}`];
        if (!key) throw new UserError(`„${name}“ hat jemand anderes geteilt. Löschen kann nur, wer die Datei hochgeladen hat.`);
        await shared.loeschen(id, name, key);
        const k = { ...sharedKeys() }; delete k[`${id}/${name}`]; saveSettings({ geteiltLoeschen: k });
      }
      a = { ...a, paths: a.paths.filter(p => !isShared(p)) };
      if (!a.paths.length) return true;
    }
    const onCalc = (a.paths || []).filter(isCalc);
    if (onCalc.length) {
      await calc.call('remove', { paths: onCalc });
      a = { ...a, paths: a.paths.filter(p => !isCalc(p)) };
      if (!a.paths.length) return true;
    }
    for (const p of needPaths(a)) {
      if (isRoot(p)) throw new UserError('Der Arbeitsordner selbst kann nicht gelöscht werden.');
      await shell.trashItem(p);
    }
    return true;
  },

  async open(a){
    if (isCalc(a.path) || isShared(a.path)) {
      // Kopie in einen temporären Ordner laden und dort öffnen
      const file = await bytesOf(a.path);
      const dir = path.join(os.tmpdir(), 'Cal-Nspire', String(Date.now()));
      await fsp.mkdir(dir, { recursive: true });
      const t = path.join(dir, file.name);
      await fsp.writeFile(t, file.data);
      const err = await shell.openPath(t); if (err) throw new UserError(err);
      return true;
    }
    const err = await shell.openPath(checked(a.path)); if (err) throw new UserError(err); return true; },
  async reveal(a){ if (isCalc(a.path) || isShared(a.path)) throw new UserError(`Das geht nur für Dateien auf dem Computer.`); shell.showItemInFolder(checked(a.path)); return true; },

  async importPanel(a){
    const dest = isCalc(a.dest) || isShared(a.dest) ? a.dest : checked(a.dest);
    const r = await dialog.showOpenDialog(win, { title: 'Importieren', buttonLabel: 'Importieren',
      properties: IS_MAC ? ['openFile', 'openDirectory', 'multiSelections'] : ['openFile', 'multiSelections'] });
    if (r.canceled) return [];
    if (isShared(dest)) return importShared(r.filePaths, dest);
    return isCalc(dest) ? uploadPaths(r.filePaths, dest) : importPaths(r.filePaths, dest);
  },

  // Aus dem Finder/Explorer hineingezogene Dateien und Ordner
  async importPaths(a){ if (isShared(a.dest)) return importShared(a.paths || [], a.dest); return isCalc(a.dest) ? uploadPaths(a.paths || [], a.dest) : importPaths(a.paths || [], checked(a.dest)); },

  async importData(a){
    if (isShared(a.dest)) return shareUpload(sharedRoot(a.dest).id, validName(a.name), Buffer.from(String(a.data || ''), 'base64'));
    if (isCalc(a.dest)) return calc.call('write', { dest: a.dest, name: validName(a.name), data: String(a.data || '') });
    const t = unique(checked(a.dest), validName(a.name));
    await fsp.writeFile(t, Buffer.from(String(a.data || ''), 'base64'));
    return ui(t);
  },

  async exportPanel(a){
    if (!Array.isArray(a.paths) || !a.paths.length) throw new UserError('Keine Objekte ausgewählt.');
    const calcSrcs = a.paths.filter(isCalc), sharedSrcs = a.paths.filter(isShared);
    const srcs = a.paths.filter(p => !isCalc(p) && !isShared(p)).map(checked);
    const total = srcs.length + calcSrcs.length + sharedSrcs.length;
    const r = await dialog.showOpenDialog(win, { title: `Zielordner für ${total} Objekt(e) wählen`, buttonLabel: 'Exportieren',
      properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    for (const s of srcs) await copyAny(s, unique(r.filePaths[0], path.basename(s)));
    if (calcSrcs.length) await calc.call('download', { paths: calcSrcs, dir: r.filePaths[0] });
    for (const p of sharedSrcs) { const f = await bytesOf(p); await fsp.writeFile(unique(r.filePaths[0], validName(f.name)), f.data); }
    return ui(r.filePaths[0]);
  }
};

/* ---------- Seitensortierer ---------- */
// Geöffnete Dokumente: Kennung → { path, data } mit den Bytes, so wie sie gelesen wurden
const docs = new Map();
const sha1 = b => crypto.createHash('sha1').update(b).digest('hex');
const backupDir = () => SELFTEST_ROOT ? path.join(SELFTEST_ROOT, '.Sicherungen') : path.join(app.getPath('userData'), 'Sicherungen');
const docName = p => p.slice(p.lastIndexOf('/') + 1);
const BACKUPS_KEEP = 40;

async function readDoc(p){
  if (isShared(p)) return (await bytesOf(p)).data;
  if (isCalc(p)) return Buffer.from((await calc.call('read', { path: p })).data);
  return fsp.readFile(checked(p));
}
// Lesen, Umsortieren und Prüfen laufen in einem eigenen Thread; startet der nicht, direkt hier
let tnsWorker = null, tnsNext = 1;
const tnsWaiting = new Map();
const tnsHere = (op, args) => Promise.resolve().then(() => require('./tns-jobs')[op](args));
function tnsJob(op, args){
  if (tnsWorker === false) return tnsHere(op, args);
  if (!tnsWorker) {
    try {
      const { Worker } = require('worker_threads');
      const w = tnsWorker = new Worker(path.join(__dirname, 'tns-worker.js'));
      w.unref();
      w.on('message', m => { const j = tnsWaiting.get(m.id); if (!j) return; tnsWaiting.delete(m.id);
        if (m.ok) j.resolve(m.value); else j.reject(Object.assign(new Error(m.message), { code: m.code })); });
      // Thread kaputt: offene Aufträge hier erledigen; startet er gar nicht, bleibt es dabei
      const broken = (e, never) => {
        if (tnsWorker !== w) return;
        console.error('[tns-thread]', e && e.message || e);
        tnsWorker = never ? false : null;
        for (const [id, j] of tnsWaiting) { tnsWaiting.delete(id); tnsHere(j.op, j.args).then(j.resolve, j.reject); }
      };
      w.on('error', e => broken(e, true));
      w.on('exit', code => broken('beendet mit ' + code, false));
    } catch (e) { console.error('[tns-thread]', e.message); tnsWorker = false; return tnsHere(op, args); }
  }
  return new Promise((resolve, reject) => { const id = tnsNext++; tnsWaiting.set(id, { resolve, reject, op, args }); tnsWorker.postMessage({ id, op, args }); });
}
async function docView(token, p, data, known){
  let v = known;
  if (!v) {
    try { v = await tnsJob('open', { data }); }
    catch (e) { throw new UserError(`„${docName(p)}“ lässt sich nicht öffnen: ${e.message}`); }
  }
  return { token, path: p, name: docName(p), size: data.length, onCalc: isCalc(p), problems: v.problems, images: v.images, pyFiles: v.pyFiles || [] };
}
// Vor jedem Speichern das Original sichern; nur die neuesten Sicherungen behalten
async function backup(p, data){
  const dir = backupDir();
  await fsp.mkdir(dir, { recursive: true });
  const stamp = new Date().toLocaleString('sv-SE').replace(/:/g, '.');
  const t = unique(dir, `${stamp} ${(isCalc(p) ? 'Rechner – ' : '') + docName(p)}`);
  await fsp.writeFile(t, data);
  const all = (await fsp.readdir(dir)).filter(n => n.toLowerCase().endsWith('.tns')).sort();
  for (const n of all.slice(0, Math.max(0, all.length - BACKUPS_KEEP))) await fsp.unlink(path.join(dir, n)).catch(() => {});
  return path.basename(t);
}
Object.assign(handlers, {
  async docOpen(a){
    if (typeof a.path !== 'string' || !/\.tns$/i.test(a.path)) throw new UserError('Der Seitensortierer öffnet nur TI-Nspire-Dokumente (.tns).');
    const data = await readDoc(a.path);
    const token = crypto.randomUUID();
    const view = await docView(token, a.path, data);
    docs.set(token, { path: a.path, data });
    while (docs.size > 6) docs.delete(docs.keys().next().value);
    return view;
  },
  async docClose(a){ docs.delete(a.token); return true; },
  // plan: [{ name, pages: [[Problem, Seite], …] }, …] bezogen auf das geöffnete Dokument
  async docSave(a){
    const doc = docs.get(a.token);
    if (!doc) throw new UserError('Das Dokument ist nicht mehr geöffnet. Öffne es neu im Seitensortierer.');
    let out, saved;
    const images = a.images && typeof a.images === 'object' ? a.images : {};
    if (Object.keys(images).length > 50 || Object.values(images).some(v => typeof v !== 'string' || v.length > 4.5 * 1024 * 1024)) throw new UserError('Zu viele oder zu große Bilder.');
    try { saved = await tnsJob('save', { data: doc.data, plan: a.plan, images }); out = Buffer.from(saved.data.buffer, saved.data.byteOffset, saved.data.byteLength); }
    catch (e) { throw new UserError('Speichern nicht möglich: ' + e.message); }
    const copy = !!a.asCopy, stem = docName(doc.path).replace(/\.tns$/i, '');
    // Geteilte Datei: nie überschreiben, sondern als neue Datei in denselben geteilten Ordner hochladen
    if (isShared(doc.path)) {
      const target = await shareUpload(sharedRoot(doc.path).id, `${stem} (bearbeitet).tns`, out);
      docs.delete(a.token);
      const token = crypto.randomUUID();
      docs.set(token, { path: target, data: out });
      return { ...await docView(token, target, out, saved), backup: null };
    }
    if (!copy && !isCalc(doc.path) && !(await fsp.readFile(checked(doc.path))).equals(doc.data))
      throw new UserError(`„${docName(doc.path)}“ wurde inzwischen geändert. Öffne die Datei neu im Seitensortierer.`);
    const backupName = copy ? null : await backup(doc.path, doc.data);
    let target;
    if (isCalc(doc.path)) {
      target = await calc.call('saveDoc', { path: doc.path, data: out, expectHash: sha1(doc.data), copyName: copy ? `${stem} (sortiert).tns` : null });
    } else {
      const abs = checked(doc.path), dir = path.dirname(abs);
      const t = copy ? unique(dir, `${stem} (sortiert).tns`) : abs;
      // Erst vollständig in eine Hilfsdatei schreiben, dann in einem Schritt ersetzen
      const tmp = path.join(dir, `.${path.basename(t)}.${process.pid}.speichern`);
      try { await fsp.writeFile(tmp, out); await fsp.rename(tmp, t); }
      catch (e) { await fsp.unlink(tmp).catch(() => {}); throw e; }
      target = ui(t);
    }
    // Danach gilt die gespeicherte Datei als geöffnet
    docs.delete(a.token);
    const token = crypto.randomUUID();
    docs.set(token, { path: target, data: out });
    return { ...await docView(token, target, out, saved), backup: backupName };
  },
  async docBackups(){ const dir = backupDir(); await fsp.mkdir(dir, { recursive: true }); const err = await shell.openPath(dir); if (err) throw new UserError(err); return true; }
});

async function importPaths(list, dest){
  const out = [];
  for (const p of list) {
    const src = path.resolve(String(p));
    if (same(src, dest) || inside(dest, src)) throw new UserError(`„${path.basename(src)}“ kann nicht in sich selbst kopiert werden.`);
    const t = unique(dest, path.basename(src));
    await copyAny(src, t);
    out.push(ui(t));
  }
  return out;
}

const CODES = { ENOENT: 'Datei oder Ordner wurde nicht gefunden.', EACCES: 'Keine Berechtigung für diesen Vorgang.', EPERM: 'Keine Berechtigung für diesen Vorgang.',
  EEXIST: 'Ein Objekt mit diesem Namen existiert bereits.', EBUSY: 'Die Datei wird gerade von einem anderen Programm verwendet.', ENOTEMPTY: 'Der Ordner ist nicht leer.',
  ENOSPC: 'Nicht genug Speicherplatz.' };

ipcMain.handle('bridge', async (_e, cmd, args) => {
  const h = Object.prototype.hasOwnProperty.call(handlers, cmd) && handlers[cmd];
  if (!h) return { ok: false, error: 'Unbekannter Befehl: ' + cmd };
  try { return { ok: true, value: await h(args || {}, _e.sender) }; }
  catch (e) { return { ok: false, code: e.code, error: CODES[e.code] || e.message }; }
});

/* ---------- Updates ----------
   Automatisch (Standard): beim Start und danach alle 4 Stunden nach einer neuen Version auf GitHub suchen, sie ohne
   Rückfrage laden, mit der SHA-256-Prüfsumme prüfen und beim nächsten Beenden installieren. Unten rechts steht
   dann „Update … wird beim Beenden installiert“; ein Klick darauf startet sofort neu.
   „Hilfe → Nach Updates suchen“ fragt wie bisher nach. Abschalten lässt sich das im Dialog dort. */
const UPD = { busy: false, pending: null, relaunch: false, status: null };
const updateDir = () => path.join(app.getPath('userData'), 'Update');
const mb = n => Math.round(n / 1048576) + ' MB';
function updateStatus(s){
  if (!s || s.state !== 'note') UPD.status = s;   // Zustand fürs Einstellungsfenster (Hinweise zählen nicht)
  if (win && !win.isDestroyed()) {
    win.webContents.send('update', s);
    win.setProgressBar(s && s.state === 'download' && s.total ? s.done / s.total : -1);
  }
}
async function ask(opts){
  if (!win || win.isDestroyed()) return { response: opts.cancelId ?? 0, checkboxChecked: false };
  return dialog.showMessageBox(front(), { type: 'info', title: 'Software-Update', noLink: true, ...opts });
}
const autoUpdate = () => loadSettings().autoUpdate !== false;
const UPDATE_EVERY = 4 * 3600000;

async function lookForUpdate(manual){
  if (UPD.pending) return manual ? askRestart() : undefined;
  if (UPD.busy) { if (manual) updateStatus({ state: 'note', text: 'Das Update wird bereits geladen …' }); return; }
  UPD.busy = true;
  try {
    const installed = app.getVersion();
    let update;
    try { update = await findUpdate(installed, (url, options) => net.fetch(url, options)); }
    catch (e) {
      if (manual) throw new UserError('Die Suche nach Updates ist fehlgeschlagen. Prüfe die Internetverbindung und versuche es erneut.');
      return;
    }
    saveSettings({ lastUpdateCheck: Date.now() });
    const checkbox = { checkboxLabel: 'Updates automatisch laden und installieren', checkboxChecked: autoUpdate() };
    if (!update) {
      if (!manual) return;
      const r = await ask({ message: 'Die App ist auf dem neuesten Stand.', detail: `Installierte Version ${installed}`, buttons: ['OK'], ...checkbox });
      saveSettings({ autoUpdate: r.checkboxChecked });
      return;
    }
    const target = update.asset && updater.installTarget({ exePath: app.getPath('exe'), isPackaged: app.isPackaged });
    // Automatisch und die App kann sich selbst ersetzen: ohne Rückfrage laden, beim Beenden installieren
    const silent = !manual && !!target;
    // Kann sie das nicht (z. B. nicht im Ordner „Programme“), dieselbe Version höchstens alle drei Tage anbieten
    const later = loadSettings().updateLater;
    if (!manual && !target && later && later.version === update.version && Date.now() - later.at < 3 * 86400000) return;
    if (!silent) {
      const notes = update.notes ? `\n\n${update.notes}` : '';
      const how = target
        ? `\n\nDas Update (${mb(update.asset.size)}) wird geladen und geprüft. Danach kannst du wählen, ob die App gleich neu startet.`
        : `\n\n${app.isPackaged ? 'Die App kann sich hier nicht selbst aktualisieren (z. B. weil sie nicht im Ordner „Programme“ liegt).' : 'Diese Version kann sich nicht selbst aktualisieren.'} Der Installer öffnet sich im Browser.`;
      const r = await ask({
        message: `Version ${update.version} ist verfügbar.`,
        detail: `Installiert ist Version ${installed}.${notes}${how}`,
        buttons: ['Später', target ? 'Jetzt aktualisieren' : (update.download ? 'Installer herunterladen' : 'Release öffnen')],
        // Beim automatischen Suchen ist „Später“ vorgewählt: ein versehentliches Return lädt nichts
        defaultId: manual ? 1 : 0, cancelId: 0, ...checkbox
      });
      saveSettings({ autoUpdate: r.checkboxChecked, updateLater: r.response === 0 ? { version: update.version, at: Date.now() } : null });
      if (r.response !== 1) return;
      if (!target) return shell.openExternal(update.url);
    }

    const total = update.asset.size;
    updateStatus({ state: 'download', version: update.version, done: 0, total });
    try {
      await fsp.rm(updateDir(), { recursive: true, force: true });
      const file = await updater.download(update.asset, updateDir(), (url, options) => net.fetch(url, options),
        done => updateStatus({ state: 'download', version: update.version, done, total }));
      UPD.pending = target.kind === 'mac'
        ? { kind: 'mac', version: update.version, bundle: target.bundle, dir: updateDir(), staged: await updater.prepareMac(file, target.bundle, update.version),
            // die App heisst seit 1.8 „Cal-Nspire.app“; eine noch alt benannte wird beim Austausch umbenannt
            target: path.join(path.dirname(target.bundle), `${APP_NAME}.app`) }
        : { kind: 'win', version: update.version, file };
    } catch (e) {
      updateStatus(null);
      await fsp.rm(updateDir(), { recursive: true, force: true }).catch(() => {});
      if (silent) { console.error('[update]', e.message); return; }   // beim nächsten Suchen wieder versuchen
      const r2 = await ask({ type: 'error', message: 'Das Update konnte nicht installiert werden.', detail: e.message, buttons: ['OK', 'Installer im Browser öffnen'], cancelId: 0 });
      if (r2.response === 1) await shell.openExternal(update.url);
      return;
    }
    updateStatus({ state: 'ready', version: update.version });
    if (!silent) await askRestart();
  } finally { UPD.busy = false; }
}

async function askRestart(){
  const p = UPD.pending;
  let work = {};
  try { work = await win.webContents.executeJavaScript('({sort: typeof SORT !== "undefined" && SORT.open && SORT.canSave(), busy: S.busy > 0})'); } catch {}
  const warn = [work.sort && 'Im Seitensortierer gibt es ungesicherte Änderungen.', work.busy && 'Gerade läuft eine Übertragung mit dem Rechner.'].filter(Boolean).join(' ');
  const r = await ask({
    message: `Version ${p.version} ist bereit zur Installation.`,
    detail: 'Zum Installieren beendet sich die App und startet danach neu. Du kannst das Update auch beim nächsten Beenden installieren lassen.'
      + (warn ? `\n\n${warn} Sichere bzw. warte zuerst, bevor du neu startest.` : ''),
    // Neu gestartet wird nur auf ausdrücklichen Klick, nie mit Return
    buttons: ['Beim Beenden installieren', 'Jetzt neu starten'], defaultId: 0, cancelId: 0
  });
  if (r.response === 1) { UPD.relaunch = true; app.quit(); }
  else updateStatus({ state: 'ready', version: p.version });
}

/* ---------- Erscheinungsbild ---------- */
const THEMES = ['system', 'light', 'dark'];
// Durchsichtige Effekte: frei wählbar; ohne Wahl an, außer Windows rechnet ohne Grafikbeschleunigung
function effectsOn(){
  const v = loadSettings().effects;
  if (typeof v === 'boolean') return v;
  if (IS_MAC) return true;
  try { return String(app.getGPUFeatureStatus().gpu_compositing || '').startsWith('enabled'); } catch { return true; }
}
// Auf dem Mac scheint ohne Effekte das Fenstermaterial nicht mehr durch
function applyEffects(){ if (IS_MAC && win && !win.isDestroyed()) win.setVibrancy(effectsOn() ? 'sidebar' : null); }
const savedTheme = () => { const t = process.env.NSPIRE_SELFTEST_THEME || loadSettings().theme; return THEMES.includes(t) ? t : 'system'; };

/* ---------- Fenster & Menü ---------- */
function buildMenu(){
  if (!IS_MAC) { Menu.setApplicationMenu(null); return; }   // Windows: Menüleiste ist Teil der Oberfläche
  // Befehle führt die Oberfläche aus; hier stehen nur Name und Kürzel
  const send = (id, e) => { const w = front(); if (alive(w)) w.webContents.send('menu', { id, key: !!(e && e.triggeredByAccelerator) }); };
  const cmd = (id, label, accelerator, extra) => ({ id, label, accelerator, click: (_i, _w, e) => send(id, e), ...extra });
  const radio = (id, label, checked) => cmd(id, label, undefined, { type: 'radio', checked });
  const sep = { type: 'separator' };
  const theme = savedTheme();
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: app.name, submenu: [
      { role: 'about', label: `Über ${APP_NAME}` }, sep,
      cmd('settings', 'Einstellungen …', 'Cmd+,'), sep,
      { role: 'hide', label: `${APP_NAME} ausblenden` }, { role: 'hideOthers', label: 'Andere ausblenden' }, { role: 'unhide', label: 'Alle einblenden' }, sep,
      { role: 'quit', label: `${APP_NAME} beenden` } ] },
    { label: 'Ablage', submenu: [
      cmd('newFolder', 'Neuer Ordner', 'Shift+Cmd+N'), cmd('open', 'Öffnen'), cmd('sortPages', 'Dokument ansehen …', 'Cmd+P'), cmd('reveal', 'Im Finder zeigen'), sep,
      cmd('docSave', 'Sichern', 'Cmd+S'), cmd('docSaveCopy', 'Als Kopie sichern', 'Shift+Cmd+S'), cmd('docBackups', 'Sicherungen zeigen'), sep,
      cmd('import', 'Importieren …', 'Cmd+I'), cmd('export', 'Exportieren …', 'Cmd+E'), sep,
      cmd('rename', 'Umbenennen'), cmd('duplicate', 'Duplizieren', 'Cmd+D'), cmd('trash', 'In den Papierkorb legen', 'Cmd+Backspace'), sep,
      cmd('chooseRoot', 'Arbeitsordner wählen …', 'Cmd+O') ] },
    { label: 'Bearbeiten', submenu: [
      cmd('undo', 'Widerrufen', 'Cmd+Z'), cmd('redo', 'Wiederholen', 'Shift+Cmd+Z'), sep,
      { role: 'cut', label: 'Ausschneiden' }, { role: 'copy', label: 'Kopieren' }, { role: 'paste', label: 'Einsetzen' },
      cmd('selectAll', 'Alles auswählen', 'Cmd+A') ] },
    { label: 'Darstellung', submenu: [
      cmd('refresh', 'Aktualisieren', 'Cmd+R'), cmd('ki', 'KI-Leiste', 'Cmd+K'), sep,
      radio('sortName', 'Nach Name sortieren', true), radio('sortType', 'Nach Typ sortieren', false),
      radio('sortSize', 'Nach Größe sortieren', false), radio('sortDate', 'Nach Datum sortieren', false), sep,
      { label: 'Erscheinungsbild', submenu: [
        radio('themeAuto', 'Automatisch', theme === 'system'), radio('themeLight', 'Hell', theme === 'light'), radio('themeDark', 'Dunkel', theme === 'dark') ] },
      cmd('effects', 'Durchsichtige Effekte', undefined, { type: 'checkbox', checked: effectsOn() }),
      sep, cmd('back', 'Zurück', 'Cmd+['), cmd('up', 'Übergeordneter Ordner', 'Cmd+Up') ] },
    { label: 'Rechner', submenu: [
      cmd('control', 'Rechner steuern', 'Cmd+T'), cmd('calcOpen', 'Rechner öffnen'), cmd('calcInfo', 'Rechner-Informationen …'), sep,
      cmd('calcReconnect', 'Erneut verbinden') ] },
    { label: 'Geteilt', submenu: [ cmd('sharedNew', 'Neuer geteilter Ordner …'), cmd('sharedJoin', 'Mit Code beitreten …'), { type: 'separator' },
      cmd('sharedCode', 'Code anzeigen …'), cmd('sharedLeave', 'Geteilten Ordner verlassen …') ] },
    { label: 'Fenster', role: 'window', submenu: [
      { role: 'minimize', label: 'Im Dock ablegen' }, { role: 'zoom', label: 'Zoomen' }, { role: 'togglefullscreen', label: 'Vollbild' }, sep,
      { role: 'close', label: 'Schließen' } ] },
    { label: 'Hilfe', role: 'help', submenu: [ cmd('shortcuts', 'Tastenkürzel'), cmd('checkUpdates', 'Nach Updates suchen …') ] }
  ]));
}
// Ausgegraute Einträge und Sortier-Häkchen an die Oberfläche angleichen
function menuState({ off, sort }){
  const menu = Menu.getApplicationMenu();
  if (!menu) return false;
  const walk = items => { for (const it of items) { if (it.submenu) walk(it.submenu.items); if (it.id && Array.isArray(off)) it.enabled = !off.includes(it.id); } };
  walk(menu.items);
  const s = typeof sort === 'string' && menu.getMenuItemById(sort);
  if (s) s.checked = true;
  return true;
}

function openFloat(){
  if (alive(floatWin)) { floatWin.show(); floatWin.focus(); return; }
  const saved = loadSettings().floatBounds;
  const wa = screen.getDisplayMatching(saved || win.getBounds()).workArea;
  // Standard: fast so hoch wie der Bildschirm, mittig; sonst die letzte Größe und Lage
  const h = saved ? saved.height : Math.round(wa.height * 0.96), w = saved ? saved.width : Math.round(h * 0.47);
  const fits = saved && screen.getAllDisplays().some(d => { const r = d.workArea; return saved.x >= r.x - 40 && saved.y >= r.y - 40 && saved.x + 80 <= r.x + r.width && saved.y + 80 <= r.y + r.height; });
  floatWin = new BrowserWindow({
    width: w, height: h, x: fits ? saved.x : Math.round(wa.x + (wa.width - w) / 2), y: fits ? saved.y : Math.round(wa.y + (wa.height - h) / 2),
    minWidth: 220, minHeight: 480, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: true,
    fullscreenable: false, maximizable: false, title: `Rechner – ${APP_NAME}`, show: false,
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false }
  });
  const fw = floatWin;
  fw.webContents.on('will-navigate', e => e.preventDefault());
  fw.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  fw.once('ready-to-show', () => { fw.show(); fw.focus(); if (alive(win)) win.hide(); });
  fw.on('close', () => { if (!SELFTEST_ROOT) { const b = fw.getBounds(); saveSettings({ floatBounds: { ...b, x: b.x + floatShift, width: b.width - floatExtra } }); } });
  fw.on('closed', () => {
    if (floatWin === fw) { floatWin = null; floatExtra = 0; floatShift = 0; }
    calc.call('release').catch(() => {});
    if (alive(win)) { win.show(); win.focus(); win.webContents.send('menu', { id: 'refresh', key: false }); }
  });
  fw.loadFile(path.join(__dirname, '..', 'src', 'index.html'), { query: { float: '1' } });
}

function createWindow(){
  const b = loadSettings().bounds || {};
  win = new BrowserWindow({
    width: b.width || 1120, height: b.height || 720, x: b.x, y: b.y, minWidth: 780, minHeight: 460,
    title: APP_NAME, show: false,
    // macOS: Titelleiste in der Oberfläche und das durchscheinende Fenstermaterial des Systems
    ...(IS_MAC ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 22, y: 22 }, ...(effectsOn() ? { vibrancy: 'sidebar' } : {}), visualEffectState: 'followWindow', backgroundColor: '#00000000' }
      : { backgroundColor: nativeTheme.shouldUseDarkColors ? '#262628' : '#ececef' }),
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false,
      // Im Selbsttest läuft das Fenster oft verdeckt – dann Zeitgeber nicht drosseln
      backgroundThrottling: !SELFTEST_ROOT }
  });
  win.webContents.on('will-navigate', e => e.preventDefault());           // hineingezogene Dateien nicht „öffnen“
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.once('ready-to-show', () => { win.show(); if (SELFTEST_ROOT) console.log('PERF ready', Math.round(process.uptime() * 1000)); });
  win.on('close', () => { if (!SELFTEST_ROOT) saveSettings({ bounds: win.getBounds() }); });
  win.loadFile(path.join(__dirname, '..', 'src', 'index.html'));

  if (SELFTEST_ROOT) {
    win.webContents.once('did-finish-load', async () => {
      try { console.log('SELFTEST OK', await win.webContents.executeJavaScript(`(async () => { ${process.env.NSPIRE_SELFTEST_JS || "return 'ok'"} })()`)); }
      catch (e) { console.log('SELFTEST FAIL', e.message); }
      if (process.env.NSPIRE_SELFTEST_SHOT) {
        try { fs.writeFileSync(process.env.NSPIRE_SELFTEST_SHOT, (await win.webContents.capturePage()).toPNG()); } catch (e) { console.log('SHOT FAIL', e.message); }
        if (alive(floatWin) && process.env.NSPIRE_SELFTEST_FLOAT_JS) try { console.log('SELFTEST FLOAT', await floatWin.webContents.executeJavaScript(`(async () => { ${process.env.NSPIRE_SELFTEST_FLOAT_JS} })()`)); } catch (e) { console.log('SELFTEST FLOAT FAIL', e.message); }
        if (alive(floatWin)) try { fs.writeFileSync(process.env.NSPIRE_SELFTEST_SHOT.replace(/\.png$/, '-schwebend.png'), (await floatWin.webContents.capturePage()).toPNG()); } catch (e) { console.log('SHOT FAIL', e.message); }
      }
      await calc.stop();
      app.exit(0);
    });
  }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const w = front(); if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.setAboutPanelOptions({ applicationName: APP_NAME, copyright: 'Dateien und Bildschirm des TI-Nspire CX II und CX am Computer. Nicht mit Texas Instruments verbunden.' });
  app.whenReady().then(() => {
    nativeTheme.themeSource = savedTheme();
    buildMenu(); createWindow();
    if (!SELFTEST_ROOT || process.env.NSPIRE_SELFTEST_CALC) calc.start();
    // Reste eines installierten Updates entfernen, dann (falls gewünscht) nach einer neuen Version suchen
    if (!SELFTEST_ROOT && app.isPackaged) {
      fsp.rm(updateDir(), { recursive: true, force: true }).catch(() => {});
      const auto = () => { if (autoUpdate()) lookForUpdate(false).catch(() => {}); };
      setTimeout(auto, 6000);
      setInterval(auto, UPDATE_EVERY);
    }
  });
  // Ein bereitliegendes Update wird erst installiert, wenn das Beenden wirklich passiert
  app.on('will-quit', () => {
    if (UPD.pending) { try { updater.install(UPD.pending, { relaunch: UPD.relaunch }); } catch (e) { console.error('[update]', e.message); } UPD.pending = null; }
  });
  // Erst den Rechner freigeben, dann beenden
  let released = false;
  app.on('before-quit', e => {
    rescueRecording();
    if (released) return;
    e.preventDefault();
    calc.stop().then(() => { released = true; app.quit(); });
  });
  app.on('window-all-closed', () => app.quit());
}
