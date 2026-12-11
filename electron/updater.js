'use strict';
// Update laden, prüfen und installieren – nur nachdem der Benutzer zugestimmt hat (Dialoge in main.js).
// macOS: Die App ist nicht bei Apple registriert, deshalb geht der eingebaute Updater (Squirrel) nicht.
//        Die neue App wird aus dem DMG neben die alte kopiert und nach dem Beenden ausgetauscht.
// Windows: Der NSIS-Installer läuft still (/S) als Update über die vorhandene Installation.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');

const run = (cmd, args, timeout = 120000) => new Promise((resolve, reject) =>
  execFile(cmd, args, { timeout, maxBuffer: 1 << 20 }, (e, out, err) => e ? reject(new Error(String(err || e.message).trim())) : resolve(String(out))));

// Kann sich die laufende App selbst ersetzen? Sonst bleibt nur der Download im Browser.
function installTarget({ platform = process.platform, exePath, isPackaged }){
  if (!isPackaged || !exePath) return null;
  if (platform === 'darwin') {
    const bundle = path.resolve(exePath, '..', '..', '..');
    // Aus dem DMG oder aus „Downloads“ gestartet (App Translocation): dort ist nichts beschreibbar
    if (!bundle.endsWith('.app') || bundle.includes('/AppTranslocation/')) return null;
    try { fs.accessSync(path.dirname(bundle), fs.constants.W_OK); fs.accessSync(bundle, fs.constants.W_OK); } catch { return null; }
    return { kind: 'mac', bundle };
  }
  if (platform === 'win32') return { kind: 'win' };
  return null;
}

// Lädt den Installer in dir, prüft Größe und SHA-256 und gibt den Pfad zurück
async function download(asset, dir, request, onProgress = () => {}){
  await fsp.mkdir(dir, { recursive: true });
  const file = path.join(dir, path.basename(asset.name));
  const part = file + '.teil';
  const res = await request(asset.url, { signal: AbortSignal.timeout(30 * 60000) });
  if (!res.ok || !res.body) throw new Error(`Download fehlgeschlagen (HTTP ${res.status}).`);
  const hash = crypto.createHash('sha256');
  const out = fs.createWriteStream(part);
  let done = 0, last = 0;
  try {
    for await (const chunk of res.body) {
      const buf = Buffer.from(chunk);
      hash.update(buf); done += buf.length;
      if (done > asset.size) throw new Error('Der Download ist größer als angekündigt.');
      if (!out.write(buf)) await new Promise(r => out.once('drain', r));
      if (Date.now() - last > 200) { last = Date.now(); onProgress(done, asset.size); }
    }
    await new Promise((resolve, reject) => out.end(e => e ? reject(e) : resolve()));
  } catch (e) {
    if (!out.closed) await new Promise(r => { out.once('close', r); out.destroy(); });   // erst schließen, dann löschen
    await fsp.rm(part, { force: true });
    throw e;
  }
  onProgress(done, asset.size);
  if (done !== asset.size || hash.digest('hex') !== asset.sha256) {
    await fsp.rm(part, { force: true });
    throw new Error('Der Download ist beschädigt (Prüfsumme stimmt nicht).');
  }
  await fsp.rename(part, file);
  return file;
}

// macOS: neue App aus dem DMG neben die alte kopieren („.… Update.app“, versteckt) und Version prüfen
async function prepareMac(dmg, bundle, version){
  const mnt = await fsp.mkdtemp(path.join(os.tmpdir(), 'nspire-update-'));
  const staged = path.join(path.dirname(bundle), `.${path.basename(bundle, '.app')} Update.app`);
  await run('/usr/bin/hdiutil', ['attach', dmg, '-nobrowse', '-noautoopen', '-readonly', '-mountpoint', mnt]);
  try {
    const name = (await fsp.readdir(mnt)).find(n => n.endsWith('.app'));
    if (!name) throw new Error('Im Update fehlt die App.');
    await fsp.rm(staged, { recursive: true, force: true });
    await run('/usr/bin/ditto', [path.join(mnt, name), staged]);
    const v = (await run('/usr/bin/defaults', ['read', path.join(staged, 'Contents', 'Info'), 'CFBundleShortVersionString'])).trim();
    if (v !== version) throw new Error(`Das Update enthält Version ${v} statt ${version}.`);
  } catch (e) {
    await fsp.rm(staged, { recursive: true, force: true });
    throw e;
  } finally {
    await run('/usr/bin/hdiutil', ['detach', mnt, '-force']).catch(() => {});
    await fsp.rm(mnt, { recursive: true, force: true }).catch(() => {});
  }
  return staged;
}

// Wartet im Hintergrund, bis die App beendet ist, tauscht die App aus und startet sie auf Wunsch neu.
// Geht das Umbenennen schief, bleibt die alte App erhalten.
const MAC_SWAP = `
pid="$1"; bundle="$2"; staged="$3"; relaunch="$4"; cleanup="$5"; target="\${6:-$2}"
# Neuer Name nur, wenn dort noch nichts liegt; sonst bleibt die App, wo sie ist
[ "$target" != "$bundle" ] && [ -e "$target" ] && target="$bundle"
i=0; while kill -0 "$pid" 2>/dev/null && [ $i -lt 600 ]; do sleep 0.1; i=$((i+1)); done
old="$bundle.alt-$$"
if mv "$bundle" "$old"; then
  if mv "$staged" "$target"; then rm -rf "$old"; else mv "$old" "$bundle"; target="$bundle"; fi
else target="$bundle"
fi
rm -rf "$staged" "$cleanup"
[ "$relaunch" = 1 ] && open "$target"
exit 0`;

// Startet die Installation; die App muss sich direkt danach beenden
function install(pending, { relaunch, pid = process.pid }){
  if (pending.kind === 'mac') {
    spawn('/bin/sh', ['-c', MAC_SWAP, 'nspire-update', String(pid), pending.bundle, pending.staged, relaunch ? '1' : '0', pending.dir, pending.target || pending.bundle],
      { detached: true, stdio: 'ignore' }).unref();
  } else if (pending.kind === 'win') {
    // --updated: als Update über die vorhandene Installation · --force-run: danach die App starten
    spawn(pending.file, ['--updated', '/S', ...(relaunch ? ['--force-run'] : [])], { detached: true, stdio: 'ignore' }).unref();
  }
}

module.exports = { installTarget, download, prepareMac, install, MAC_SWAP };
