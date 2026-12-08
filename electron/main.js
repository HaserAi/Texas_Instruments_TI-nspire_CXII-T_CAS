// Nspire Datei-Manager – Desktop-App für macOS und Windows (Electron).
// Die Oberfläche (src/index.html) ruft über window.nspire.call() die Befehle unten auf.
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const K = require('./calc');
const { isCalc, cpath, cui, cjoin, cparent, cbase, NspireError } = K;

const IS_MAC = process.platform === 'darwin';
const SKIP = new Set(['desktop.ini', 'thumbs.db']);
let win = null;
const calc = new K.CalcManager(st => { if (win && !win.isDestroyed()) win.webContents.send('calc', st); });

/* ---------- Einstellungen (Arbeitsordner, Fenstergröße) ---------- */
const settingsFile = () => path.join(app.getPath('userData'), 'einstellungen.json');
function loadSettings(){ try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; } }
function saveSettings(patch){
  const s = { ...loadSettings(), ...patch };
  try { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2)); } catch {}
}

const SELFTEST_ROOT = process.env.NSPIRE_SELFTEST_ROOT || null;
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

async function transfer(paths, destP, copy){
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
function transferCalc(paths, destP, copy){
  return calc.run(async c => {
    const destC = isCalc(destP), dest = destC ? cpath(destP) : checked(destP), out = [];
    for (const p of paths) {
      if (isCalc(p)) {
        const s = cpath(p);
        if (s === '/') throw new UserError('Der Rechner selbst kann nicht verschoben werden.');
        if (destC) {
          if (dest === s || dest.startsWith(s + '/')) throw new UserError(`„${cbase(s)}“ kann nicht in sich selbst ${copy ? 'kopiert' : 'verschoben'} werden.`);
          if (!copy && cparent(s) === dest) { out.push(p); continue; }
          const t = await K.uniqueName(c, dest, cbase(s));
          if (copy) await K.copyTree(c, s, t); else await c.move(s, t);
          out.push(cui(t));
        } else {
          const isDir = (await K.stat(c, s)).dir;
          const t = unique(dest, K.localName(cbase(s)));
          await K.download(c, s, t, isDir);
          if (!copy) await K.deleteTree(c, s, isDir);
          out.push(ui(t));
        }
      } else {
        const src = checked(p);
        if (isRoot(src)) throw new UserError('Der Arbeitsordner selbst kann nicht übertragen werden.');
        const t = await K.uniqueName(c, dest, path.basename(src));
        await K.upload(c, src, t);
        if (!copy) await shell.trashItem(src);
        out.push(cui(t));
      }
    }
    return out;
  });
}

function uploadPaths(list, destP){
  const dest = cpath(destP);
  return calc.run(async c => {
    const out = [];
    for (const p of list) { const src = path.resolve(String(p)); const t = await K.uniqueName(c, dest, path.basename(src)); await K.upload(c, src, t); out.push(cui(t)); }
    return out;
  });
}

function needPaths(a){
  if (!Array.isArray(a.paths) || !a.paths.length) throw new UserError('Keine Objekte ausgewählt.');
  return a.paths.map(checked);
}

/* ---------- Befehle ---------- */
const handlers = {
  async root(){ const r = rootDir(); return { path: ui(r), name: path.basename(r) }; },

  async chooseRoot(){
    const r = await dialog.showOpenDialog(win, { title: 'Arbeitsordner wählen', buttonLabel: 'Auswählen', defaultPath: rootDir(),
      properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    saveSettings({ root: r.filePaths[0] });
    return { path: ui(r.filePaths[0]), name: path.basename(r.filePaths[0]) };
  },

  async calcStatus(){ return calc.status(); },
  async calcReconnect(){ await calc.reconnect(); return calc.status(); },
  async calcInfo(){ return calc.refreshInfo(); },

  async list(a){
    if (isCalc(a.path)) return K.list(calc, a.path);
    const dir = checked(a.path);
    const names = (await fsp.readdir(dir)).filter(visible);
    return (await Promise.all(names.map(n => entry(dir, n)))).filter(Boolean);
  },

  async mkdir(a){
    if (isCalc(a.parent)) {
      const name = validName(a.name), dir = cpath(a.parent);
      return calc.run(async c => { const t = await K.uniqueName(c, dir, name); await c.mkdir(t); return cui(t); });
    }
    const t = unique(checked(a.parent), validName(a.name));
    await fsp.mkdir(t);
    return ui(t);
  },

  async rename(a){
    if (isCalc(a.path)) {
      const s = cpath(a.path);
      if (s === '/') throw new UserError('Den Rechner kannst du hier nicht umbenennen.');
      const name = validName(a.name), t = cjoin(cparent(s), name);
      if (t === s) return a.path;
      return calc.run(async c => {
        const exists = (await c.list(cparent(s))).some(i => i.name.toLowerCase() === name.toLowerCase());
        if (exists && t.toLowerCase() !== s.toLowerCase()) throw new UserError(`„${name}“ existiert hier bereits.`);
        await c.move(s, t);
        return cui(t);
      });
    }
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
    const onCalc = (a.paths || []).filter(isCalc);
    if (onCalc.length) {
      await calc.run(async c => { for (const p of onCalc) { const s = cpath(p); if (s === '/') throw new UserError('Der Rechner selbst kann nicht gelöscht werden.'); await K.deleteTree(c, s); } });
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
    if (isCalc(a.path)) {
      // Kopie in einen temporären Ordner laden und dort öffnen
      const s = cpath(a.path);
      const data = await calc.run(async c => { if ((await K.stat(c, s)).dir) throw new UserError('Ordner auf dem Rechner öffnest du direkt hier in der App.'); return c.readFile(s); });
      const dir = path.join(os.tmpdir(), 'Nspire-Datei-Manager', String(Date.now()));
      await fsp.mkdir(dir, { recursive: true });
      const t = path.join(dir, K.localName(cbase(s)));
      await fsp.writeFile(t, data);
      const err = await shell.openPath(t); if (err) throw new UserError(err);
      return true;
    }
    const err = await shell.openPath(checked(a.path)); if (err) throw new UserError(err); return true; },
  async reveal(a){ if (isCalc(a.path)) throw new UserError(`Das geht nur für Dateien auf dem Computer.`); shell.showItemInFolder(checked(a.path)); return true; },

  async importPanel(a){
    const dest = isCalc(a.dest) ? a.dest : checked(a.dest);
    const r = await dialog.showOpenDialog(win, { title: 'Importieren', buttonLabel: 'Importieren',
      properties: IS_MAC ? ['openFile', 'openDirectory', 'multiSelections'] : ['openFile', 'multiSelections'] });
    if (r.canceled) return [];
    return isCalc(dest) ? uploadPaths(r.filePaths, dest) : importPaths(r.filePaths, dest);
  },

  // Aus dem Finder/Explorer hineingezogene Dateien und Ordner
  async importPaths(a){ return isCalc(a.dest) ? uploadPaths(a.paths || [], a.dest) : importPaths(a.paths || [], checked(a.dest)); },

  async importData(a){
    if (isCalc(a.dest)) {
      const name = validName(a.name), dir = cpath(a.dest), buf = Buffer.from(String(a.data || ''), 'base64');
      return calc.run(async c => { const t = await K.uniqueName(c, dir, name); await c.writeFile(t, buf); return cui(t); });
    }
    const t = unique(checked(a.dest), validName(a.name));
    await fsp.writeFile(t, Buffer.from(String(a.data || ''), 'base64'));
    return ui(t);
  },

  async exportPanel(a){
    if (!Array.isArray(a.paths) || !a.paths.length) throw new UserError('Keine Objekte ausgewählt.');
    const calcSrcs = a.paths.filter(isCalc);
    const srcs = a.paths.filter(p => !isCalc(p)).map(checked);
    const total = srcs.length + calcSrcs.length;
    const r = await dialog.showOpenDialog(win, { title: `Zielordner für ${total} Objekt(e) wählen`, buttonLabel: 'Exportieren',
      properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    for (const s of srcs) await copyAny(s, unique(r.filePaths[0], path.basename(s)));
    if (calcSrcs.length) await calc.run(async c => {
      for (const p of calcSrcs) { const s = cpath(p); await K.download(c, s, unique(r.filePaths[0], K.localName(cbase(s)))); }
    });
    return ui(r.filePaths[0]);
  }
};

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
  try { return { ok: true, value: await h(args || {}) }; }
  catch (e) { return { ok: false, error: (e instanceof UserError || e instanceof NspireError) ? e.message : (CODES[e.code] || e.message) }; }
});

/* ---------- Fenster & Menü ---------- */
function buildMenu(){
  if (!IS_MAC) { Menu.setApplicationMenu(null); return; }   // Windows: Menüleiste ist Teil der Oberfläche
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: app.name, submenu: [
      { role: 'about', label: 'Über Nspire Datei-Manager' }, { type: 'separator' },
      { role: 'hide', label: 'Nspire Datei-Manager ausblenden' }, { role: 'hideOthers', label: 'Andere ausblenden' }, { type: 'separator' },
      { role: 'quit', label: 'Nspire Datei-Manager beenden' } ] },
    { label: 'Bearbeiten', submenu: [
      { role: 'undo', label: 'Widerrufen' }, { role: 'redo', label: 'Wiederholen' }, { type: 'separator' },
      { role: 'cut', label: 'Ausschneiden' }, { role: 'copy', label: 'Kopieren' }, { role: 'paste', label: 'Einsetzen' },
      { role: 'selectAll', label: 'Alles auswählen' } ] },
    { label: 'Fenster', role: 'window', submenu: [ { role: 'minimize', label: 'Im Dock ablegen' }, { role: 'close', label: 'Schließen' } ] }
  ]));
}

function createWindow(){
  const b = loadSettings().bounds || {};
  win = new BrowserWindow({
    width: b.width || 1120, height: b.height || 720, x: b.x, y: b.y, minWidth: 780, minHeight: 460,
    title: 'Nspire Datei-Manager', backgroundColor: '#e9eef5', show: false,
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
  });
  win.webContents.on('will-navigate', e => e.preventDefault());           // hineingezogene Dateien nicht „öffnen“
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.once('ready-to-show', () => win.show());
  win.on('close', () => { if (!SELFTEST_ROOT) saveSettings({ bounds: win.getBounds() }); });
  win.loadFile(path.join(__dirname, '..', 'src', 'index.html'));

  if (SELFTEST_ROOT) {
    win.webContents.once('did-finish-load', async () => {
      try { console.log('SELFTEST OK', await win.webContents.executeJavaScript(`(async () => { ${process.env.NSPIRE_SELFTEST_JS || "return 'ok'"} })()`)); }
      catch (e) { console.log('SELFTEST FAIL', e.message); }
      if (process.env.NSPIRE_SELFTEST_SHOT) {
        try { fs.writeFileSync(process.env.NSPIRE_SELFTEST_SHOT, (await win.webContents.capturePage()).toPNG()); } catch (e) { console.log('SHOT FAIL', e.message); }
      }
      app.exit(0);
    });
  }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.setAboutPanelOptions({ applicationName: 'Nspire Datei-Manager', copyright: 'Dateiverwaltung für TI-Nspire-Dokumente' });
  app.whenReady().then(() => {
    buildMenu(); createWindow();
    if (!SELFTEST_ROOT || process.env.NSPIRE_SELFTEST_CALC) calc.start();
  });
  app.on('before-quit', () => calc.stop());
  app.on('window-all-closed', () => app.quit());
}
