'use strict';
// Übernahme der Einstellungen aus „Nspire Datei-Manager“ (bis 1.7) nach „Cal-Nspire“
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { migrateUserData } = require('../electron/umzug');

function setup(){
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'umzug-'));
  const old = path.join(base, 'Nspire Datei-Manager'), now = path.join(base, 'Cal-Nspire');
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(old, rel)), { recursive: true }); fs.writeFileSync(path.join(old, rel), text); };
  put('einstellungen.json', JSON.stringify({ root: '/x', geteilt: [{ code: 'K7F29Q', name: 'Mathe' }] }));
  put('Local Storage/leveldb/000003.log', 'formeln');
  put('Cache/Cache_Data/data_0', 'weg');
  put('Code Cache/js/index', 'weg');
  put('Update/Nspire-Datei-Manager-1.7.0-mac-arm64.dmg', 'weg');
  return { base, old, now };
}

test('copies settings, shared folders and saved formulas, but no caches or pending updates', () => {
  const { base, old, now } = setup();
  try {
    assert.equal(migrateUserData(now, old), true);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(now, 'einstellungen.json'), 'utf8')).geteilt, [{ code: 'K7F29Q', name: 'Mathe' }]);
    assert.equal(fs.readFileSync(path.join(now, 'Local Storage/leveldb/000003.log'), 'utf8'), 'formeln');
    for (const gone of ['Cache', 'Code Cache', 'Update']) assert.equal(fs.existsSync(path.join(now, gone)), false, gone);
    assert.ok(fs.existsSync(path.join(old, 'einstellungen.json')), 'der alte Ordner bleibt unverändert');
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('runs only once and never overwrites newer settings', () => {
  const { base, old, now } = setup();
  try {
    fs.mkdirSync(now); fs.writeFileSync(path.join(now, 'einstellungen.json'), '{"root":"/neu"}');
    assert.equal(migrateUserData(now, old), false);
    assert.equal(fs.readFileSync(path.join(now, 'einstellungen.json'), 'utf8'), '{"root":"/neu"}');
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

test('does nothing without an old folder', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'umzug-'));
  try {
    assert.equal(migrateUserData(path.join(base, 'Cal-Nspire'), path.join(base, 'Nspire Datei-Manager')), false);
    assert.equal(fs.existsSync(path.join(base, 'Cal-Nspire')), false);
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});
