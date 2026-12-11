'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { findUpdate, releaseNotes } = require('../electron/updates');
const updater = require('../electron/updater');

const releasePage = 'https://github.com/HaserAi/Texas_Instruments_TI-nspire_CXII-T_CAS/releases';
const installerStem = 'Cal-Nspire-1.10.0-';
const oldStem = 'Nspire-Datei-Manager-1.10.0-';
const digest = 'sha256:' + 'ab'.repeat(32);
const assets = ['win-x64.exe', 'mac-arm64.dmg', 'mac-x64.dmg'].map(suffix => ({
  name: installerStem + suffix,
  state: 'uploaded',
  size: 1234,
  digest,
  browser_download_url: 'https://example.invalid/installer'
}));
const body = '## Installieren\nDMG öffnen …\n\n## Neu in 1.10.0\n- **Updates** direkt in der App\n- `Schneller`\n\n## Rechner verbinden\nUSB …';
const request = (release = {}) => async () => ({ ok: true, json: async () => ({ tag_name: 'v1.10.0', assets, body, ...release }) });

test('selects an official installer with checksum for each supported platform', async () => {
  for (const [platform, arch, suffix] of [
    ['win32', 'x64', 'win-x64.exe'],
    ['darwin', 'arm64', 'mac-arm64.dmg'],
    ['darwin', 'x64', 'mac-x64.dmg']
  ]) {
    const update = await findUpdate('1.9.0', request(), platform, arch);
    const url = `${releasePage}/download/v1.10.0/${installerStem}${suffix}`;
    assert.deepEqual(update, {
      version: '1.10.0', download: true, url, notes: '• Updates direkt in der App\n• Schneller',
      asset: { name: installerStem + suffix, size: 1234, sha256: 'ab'.repeat(32), url }
    });
  }
});

test('finds installers under the old name (releases before 1.8) and prefers the new name', async () => {
  const old = assets.map(a => ({ ...a, name: a.name.replace(installerStem, oldStem) }));
  const fromOld = await findUpdate('1.9.0', request({ assets: old }), 'darwin', 'arm64');
  assert.equal(fromOld.asset.name, oldStem + 'mac-arm64.dmg');
  assert.equal(fromOld.url, `${releasePage}/download/v1.10.0/${oldStem}mac-arm64.dmg`);
  const both = await findUpdate('1.9.0', request({ assets: [...old, ...assets] }), 'win32', 'x64');
  assert.equal(both.asset.name, installerStem + 'win-x64.exe');
});

test('offers the release page when a matching installer is unavailable', async () => {
  const update = await findUpdate('1.9.0', request({ assets: [] }), 'win32', 'x64');
  assert.equal(update.download, false);
  assert.equal(update.url, `${releasePage}/tag/v1.10.0`);
  assert.equal(update.asset, null);
});

test('never installs without a checksum from GitHub', async () => {
  const noDigest = assets.map(a => ({ ...a, digest: null }));
  const update = await findUpdate('1.9.0', request({ assets: noDigest }), 'darwin', 'arm64');
  assert.equal(update.download, true);
  assert.equal(update.asset, null);
});

test('never offers a downgrade or an unpublished version', async () => {
  assert.equal(await findUpdate('1.10.0', request()), null);
  assert.equal(await findUpdate('2.0.0', request()), null);
  await assert.rejects(findUpdate('1.9.0', request({ prerelease: true })));
  await assert.rejects(findUpdate('1.9.0', request({ tag_name: 'v1.1.0/path' })));
  await assert.rejects(findUpdate('1.9.0', async () => ({ ok: false, status: 403 })), /403/);
});

test('release notes show only the “Neu in …” section', () => {
  assert.equal(releaseNotes('## Neu in 2.0\nAlles neu'), 'Alles neu');
  assert.equal(releaseNotes('## Installieren\nnur das'), '');
  assert.equal(releaseNotes(undefined), '');
});

// Download aus einem nachgebauten GitHub: in Stücken, mit Fortschritt
const fakeDownload = data => async () => ({
  ok: true, status: 200,
  body: (async function* () { for (let i = 0; i < data.length; i += 1000) yield new Uint8Array(data.subarray(i, i + 1000)); })()
});

test('downloads the installer and checks size and SHA-256', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nspire-upd-'));
  try {
    const data = crypto.randomBytes(5500);
    const sha256 = crypto.createHash('sha256').update(data).digest('hex');
    const asset = { name: 'Setup.exe', size: data.length, sha256, url: 'https://example.invalid/x' };
    const seen = [];
    const file = await updater.download(asset, dir, fakeDownload(data), done => seen.push(done));
    assert.deepEqual(fs.readFileSync(file), data);
    assert.equal(seen.at(-1), data.length);

    const bad = { ...asset, name: 'Bad.exe', sha256: 'cd'.repeat(32) };
    await assert.rejects(updater.download(bad, dir, fakeDownload(data)), /Prüfsumme/);
    await assert.rejects(updater.download({ ...asset, name: 'Big.exe', size: 10 }, dir, fakeDownload(data)), /größer/);
    await assert.rejects(updater.download({ ...asset, name: 'Gone.exe' }, dir, async () => ({ ok: false, status: 404 })), /404/);
    assert.deepEqual(fs.readdirSync(dir), ['Setup.exe'], 'kaputte Downloads bleiben nicht liegen');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('only an installed app may replace itself', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nspire-app-'));
  try {
    const exe = path.join(dir, 'Nspire Datei-Manager.app', 'Contents', 'MacOS', 'Nspire Datei-Manager');
    fs.mkdirSync(path.dirname(exe), { recursive: true });
    assert.deepEqual(updater.installTarget({ platform: 'darwin', exePath: exe, isPackaged: true }),
      { kind: 'mac', bundle: path.join(dir, 'Nspire Datei-Manager.app') });
    assert.equal(updater.installTarget({ platform: 'darwin', exePath: exe, isPackaged: false }), null);
    assert.equal(updater.installTarget({ platform: 'darwin', exePath: '/private/var/folders/x/AppTranslocation/y/A.app/Contents/MacOS/A', isPackaged: true }), null);
    assert.deepEqual(updater.installTarget({ platform: 'win32', exePath: 'C:\\x\\A.exe', isPackaged: true }), { kind: 'win' });
    assert.equal(updater.installTarget({ platform: 'linux', exePath: '/x', isPackaged: true }), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('macOS swap replaces the app after it quit and keeps the old one on failure', { skip: process.platform === 'win32' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nspire-swap-'));
  const sh = (...args) => spawnSync('/bin/sh', ['-c', updater.MAC_SWAP.replace('open "$target"', 'touch "$target.opened"'), 'x', ...args]);
  try {
    const bundle = path.join(dir, 'A.app'), staged = path.join(dir, '.A Update.app'), cleanup = path.join(dir, 'Update');
    for (const [d, v] of [[bundle, 'alt'], [staged, 'neu']]) { fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'v'), v); }
    fs.mkdirSync(cleanup);
    const gone = spawnSync(process.execPath, ['-e', 'process.pid']).pid;     // beendeter Prozess
    sh(String(gone), bundle, staged, '1', cleanup);
    assert.equal(fs.readFileSync(path.join(bundle, 'v'), 'utf8'), 'neu');
    assert.ok(fs.existsSync(bundle + '.opened'), 'App wird neu gestartet');
    assert.deepEqual(fs.readdirSync(dir).sort(), ['A.app', 'A.app.opened']);

    // Fehlt die neue App, bleibt die alte unverändert
    sh(String(gone), bundle, path.join(dir, 'fehlt.app'), '0', cleanup);
    assert.equal(fs.readFileSync(path.join(bundle, 'v'), 'utf8'), 'neu');
    assert.deepEqual(fs.readdirSync(dir).sort(), ['A.app', 'A.app.opened']);

    // Seit 1.8: die alt benannte App wird beim Austausch zu „Cal-Nspire.app“
    fs.rmSync(bundle + '.opened');
    fs.mkdirSync(staged); fs.writeFileSync(path.join(staged, 'v'), 'cal'); fs.mkdirSync(cleanup);
    const target = path.join(dir, 'Cal-Nspire.app');
    sh(String(gone), bundle, staged, '1', cleanup, target);
    assert.equal(fs.readFileSync(path.join(target, 'v'), 'utf8'), 'cal');
    assert.deepEqual(fs.readdirSync(dir).sort(), ['Cal-Nspire.app', 'Cal-Nspire.app.opened']);

    // Liegt am neuen Ort schon etwas, wird am alten Ort ausgetauscht
    fs.rmSync(target + '.opened');
    fs.mkdirSync(bundle); fs.writeFileSync(path.join(bundle, 'v'), 'alt');
    fs.mkdirSync(staged); fs.writeFileSync(path.join(staged, 'v'), 'neu2'); fs.mkdirSync(cleanup);
    sh(String(gone), bundle, staged, '0', cleanup, target);
    assert.equal(fs.readFileSync(path.join(bundle, 'v'), 'utf8'), 'neu2');
    assert.equal(fs.readFileSync(path.join(target, 'v'), 'utf8'), 'cal');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
