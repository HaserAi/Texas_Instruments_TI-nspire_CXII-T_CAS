'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { findUpdate } = require('../electron/updates');

const releasePage = 'https://github.com/HaserAi/Texas_Instruments_TI-nspire_CXII-T_CAS/releases';
const installerStem = 'Nspire-Datei-Manager-1.10.0-';
const assets = ['win-x64.exe', 'mac-arm64.dmg', 'mac-x64.dmg'].map(suffix => ({
  name: installerStem + suffix,
  state: 'uploaded',
  browser_download_url: 'https://example.invalid/installer'
}));
const request = (release = {}) => async () => ({ ok: true, json: async () => ({ tag_name: 'v1.10.0', assets, ...release }) });

test('selects an official installer for each supported platform', async () => {
  for (const [platform, arch, suffix] of [
    ['win32', 'x64', 'win-x64.exe'],
    ['darwin', 'arm64', 'mac-arm64.dmg'],
    ['darwin', 'x64', 'mac-x64.dmg']
  ]) {
    const update = await findUpdate('1.9.0', request(), platform, arch);
    assert.deepEqual(update, { version: '1.10.0', download: true, url: `${releasePage}/download/v1.10.0/${installerStem}${suffix}` });
  }
});

test('offers the release page when a matching installer is unavailable', async () => {
  const update = await findUpdate('1.9.0', request({ assets: [] }), 'win32', 'x64');
  assert.deepEqual(update, { version: '1.10.0', download: false, url: `${releasePage}/tag/v1.10.0` });
});

test('never offers a downgrade or an unpublished version', async () => {
  assert.equal(await findUpdate('1.10.0', request()), null);
  assert.equal(await findUpdate('2.0.0', request()), null);
  await assert.rejects(findUpdate('1.9.0', request({ prerelease: true })));
  await assert.rejects(findUpdate('1.9.0', request({ tag_name: 'v1.1.0/path' })));
  await assert.rejects(findUpdate('1.9.0', async () => ({ ok: false, status: 403 })), /403/);
});
