// Verwaltung der Rechner-Verbindung und Dateiübertragung Computer ⇄ Rechner.
// Pfade auf dem Rechner heißen in der Oberfläche „nspire:/Ordner/Datei.tns“, der Rechner selbst „nspire:“.
'use strict';
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { Calculator, NspireError } = require('./nspire');

const CALC = 'nspire:';
const RESET_CODES = new Set(['GONE', 'USB', 'TIMEOUT', 'NO_ACK', 'NO_HANDSHAKE', 'BAD_PACKET']);

const isCalc = p => typeof p === 'string' && p.startsWith(CALC);
function cpath(p){
  let s = p.slice(CALC.length) || '/';
  if (!s.startsWith('/')) s = '/' + s;
  if (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1);
  if (s.split('/').some(x => x === '.' || x === '..')) throw new NspireError('Ungültiger Pfad.');
  return s;
}
const cui = s => s === '/' ? CALC : CALC + s;
const cjoin = (d, n) => d === '/' ? '/' + n : d + '/' + n;
const cparent = s => s.slice(0, s.lastIndexOf('/')) || '/';
const cbase = s => s.slice(s.lastIndexOf('/') + 1);
const localName = n => n.replace(/[\\/:*?"<>|]/g, '_');          // Windows verträgt nicht alle Zeichen
const visible = n => !n.startsWith('.') && !['desktop.ini', 'thumbs.db'].includes(n.toLowerCase());

class CalcManager {
  constructor(onChange){
    this.onChange = onChange;
    this.state = 'none'; this.message = ''; this.info = null;
    this.c = null; this.retryAt = 0; this.queue = Promise.resolve();
  }
  start(ms = 1500){ this.poll(); this.timer = setInterval(() => this.poll(), ms); }
  stop(){ clearInterval(this.timer); this.drop(); }
  status(){
    return { state: this.state, message: this.message, info: this.info,
      root: this.state === 'ready' ? { path: CALC, name: (this.info && this.info.name) || 'TI-Nspire' } : null };
  }
  set(patch){ Object.assign(this, patch); try { this.onChange(this.status()); } catch {} }
  drop(){ if (this.c) { try { this.c.close(); } catch {} } this.c = null; }

  async poll(){
    if (this.polling) return;
    this.polling = true;
    try {
      let f = null;
      try { f = Calculator.find(); } catch {}
      if (!f) {
        this.retryAt = 0;
        if (this.state !== 'none') { this.drop(); this.set({ state: 'none', info: null, message: '' }); }
        return;
      }
      if (this.state === 'ready' || this.state === 'connecting') return;
      if (Date.now() < this.retryAt) return;
      if (f.model !== 'cx2') {
        this.retryAt = Infinity;
        return this.set({ state: 'error', message: 'Dieses Modell wird nicht unterstützt. Die App funktioniert mit dem TI-Nspire CX II, CX II-T und CX II CAS.' });
      }
      this.set({ state: 'connecting', message: '' });
      const c = new Calculator(f.dev);
      try {
        await c.open();
        const info = await c.info();
        this.c = c;
        this.set({ state: 'ready', info, message: '' });
      } catch (e) {
        try { c.close(); } catch {}
        this.retryAt = Date.now() + 8000;      // nicht pausenlos neu versuchen
        this.set({ state: 'error', message: e.message });
      }
    } finally { this.polling = false; }
  }

  reconnect(){ this.drop(); this.retryAt = 0; this.set({ state: 'none', info: null, message: '' }); return this.poll(); }

  // Führt Rechner-Vorgänge nacheinander aus; bei Verbindungsfehlern wird neu verbunden.
  run(fn){
    const job = async () => {
      if (this.state !== 'ready' || !this.c) throw new NspireError('Kein Rechner verbunden.');
      try { return await fn(this.c); }
      catch (e) {
        if (e instanceof NspireError && RESET_CODES.has(e.code)) {
          this.drop(); this.set({ state: 'none', info: null });
          setTimeout(() => this.poll(), 500);
        }
        throw e;
      }
    };
    const p = this.queue.then(job, job);
    this.queue = p.catch(() => {});
    return p;
  }

  async refreshInfo(){ const info = await this.run(c => c.info()); this.set({ info }); return info; }
}

/* ---------- Dateioperationen auf dem Rechner ---------- */
async function stat(c, s){
  if (s === '/') return { dir: true, size: 0 };
  const a = await c.attr(s);
  if (!a) throw new NspireError(`„${cbase(s)}“ wurde auf dem Rechner nicht gefunden.`, 'NOT_FOUND');
  return a;
}

async function uniqueName(c, dir, name){
  const names = new Set((await c.list(dir)).map(i => i.name.toLowerCase()));
  if (!names.has(name.toLowerCase())) return cjoin(dir, name);
  const ext = path.extname(name), stem = ext ? name.slice(0, -ext.length) : name;
  for (let i = 2; ; i++) { const n = `${stem} (${i})${ext}`; if (!names.has(n.toLowerCase())) return cjoin(dir, n); }
}

async function copyTree(c, s, t, isDir){
  if (isDir === undefined) isDir = (await stat(c, s)).dir;
  if (!isDir) {
    // Der Rechner lehnt das interne Kopieren größerer Dateien ab → dann über den Computer kopieren
    try { return await c.copy(s, t); }
    catch (e) { if (e.code !== 'FAILED') throw e; return c.writeFile(t, await c.readFile(s)); }
  }
  await c.mkdir(t);
  for (const i of await c.list(s)) await copyTree(c, cjoin(s, i.name), cjoin(t, i.name), i.dir);
}

async function deleteTree(c, s, isDir){
  if (isDir === undefined) isDir = (await stat(c, s)).dir;
  if (!isDir) return c.remove(s);
  for (const i of await c.list(s)) await deleteTree(c, cjoin(s, i.name), i.dir);
  await c.rmdir(s);
}

async function upload(c, local, t){
  const st = await fsp.stat(local);
  if (st.isDirectory()) {
    await c.mkdir(t);
    for (const n of (await fsp.readdir(local)).filter(visible)) await upload(c, path.join(local, n), cjoin(t, n));
  } else await c.writeFile(t, await fsp.readFile(local));
}

async function download(c, s, local, isDir){
  if (isDir === undefined) isDir = (await stat(c, s)).dir;
  if (isDir) {
    await fsp.mkdir(local);
    for (const i of await c.list(s)) await download(c, cjoin(s, i.name), path.join(local, localName(i.name)), i.dir);
  } else await fsp.writeFile(local, await c.readFile(s), { flag: 'wx' });
}

async function list(m, uiPath){
  const s = cpath(uiPath);
  const items = await m.run(c => c.list(s));
  return items.map(i => ({ name: i.name, path: cui(cjoin(s, i.name)), dir: i.dir, size: i.dir ? 0 : i.size,
    mtime: i.date > 1e9 ? i.date * 1000 : 0, count: null, hasSub: i.dir }));
}

module.exports = { CALC, CalcManager, NspireError, isCalc, cpath, cui, cjoin, cparent, cbase, localName,
  stat, uniqueName, copyTree, deleteTree, upload, download, list };
