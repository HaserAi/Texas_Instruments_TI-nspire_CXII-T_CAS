// Nspire Datei-Manager – Desktop-App für macOS und Windows (Electron).
// Die Oberfläche (src/index.html) ruft über window.nspire.call() die Befehle unten auf.
'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;

const IS_MAC = process.platform === 'darwin';
const SKIP = new Set(['desktop.ini', 'thumbs.db']);
let win = null;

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

  async list(a){
    const dir = checked(a.path);
    const names = (await fsp.readdir(dir)).filter(visible);
    return (await Promise.all(names.map(n => entry(dir, n)))).filter(Boolean);
  },

  async mkdir(a){
    const t = unique(checked(a.parent), validName(a.name));
    await fsp.mkdir(t);
    return ui(t);
  },

  async rename(a){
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
    for (const p of needPaths(a)) {
      if (isRoot(p)) throw new UserError('Der Arbeitsordner selbst kann nicht gelöscht werden.');
      await shell.trashItem(p);
    }
    return true;
  },

  async open(a){ const err = await shell.openPath(checked(a.path)); if (err) throw new UserError(err); return true; },
  async reveal(a){ shell.showItemInFolder(checked(a.path)); return true; },

  async importPanel(a){
    const dest = checked(a.dest);
    const r = await dialog.showOpenDialog(win, { title: 'Importieren', buttonLabel: 'Importieren',
      properties: IS_MAC ? ['openFile', 'openDirectory', 'multiSelections'] : ['openFile', 'multiSelections'] });
    if (r.canceled) return [];
    return importPaths(r.filePaths, dest);
  },

  // Aus dem Finder/Explorer hineingezogene Dateien und Ordner
  async importPaths(a){ return importPaths(a.paths || [], checked(a.dest)); },

  async importData(a){
    const t = unique(checked(a.dest), validName(a.name));
    await fsp.writeFile(t, Buffer.from(String(a.data || ''), 'base64'));
    return ui(t);
  },

  async exportPanel(a){
    const srcs = needPaths(a);
    const r = await dialog.showOpenDialog(win, { title: `Zielordner für ${srcs.length} Objekt(e) wählen`, buttonLabel: 'Exportieren',
      properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    for (const s of srcs) await copyAny(s, unique(r.filePaths[0], path.basename(s)));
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
  catch (e) { return { ok: false, error: e instanceof UserError ? e.message : (CODES[e.code] || e.message) }; }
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
      app.exit(0);
    });
  }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.setAboutPanelOptions({ applicationName: 'Nspire Datei-Manager', copyright: 'Dateiverwaltung für TI-Nspire-Dokumente' });
  app.whenReady().then(() => { buildMenu(); createWindow(); });
  app.on('window-all-closed', () => app.quit());
}
