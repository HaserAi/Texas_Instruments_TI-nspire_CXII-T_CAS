'use strict';
// Ab 1.8 heisst die App „Cal-Nspire“ und damit auch ihr Ordner für Einstellungen (userData).
// Beim ersten Start den alten Ordner übernehmen: Arbeitsordner, geteilte Ordner mit Codes und Lösch-Schlüsseln,
// gemerkte Formeln (Local Storage). Zwischenspeicher von Chromium und ein liegengebliebenes Update bleiben zurück.
// Der alte Ordner wird nicht verändert.
const fs = require('fs');
const path = require('path');

const SKIP = new Set(['Cache', 'Code Cache', 'GPUCache', 'DawnCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'Crashpad',
  'Shared Dictionary', 'Update', 'SingletonLock', 'SingletonSocket', 'SingletonCookie', 'lockfile']);

// Gibt true zurück, wenn etwas übernommen wurde
function migrateUserData(now, old){
  if (path.resolve(now) === path.resolve(old) || !fs.existsSync(old)) return false;
  if (fs.existsSync(path.join(now, 'einstellungen.json'))) return false;   // schon übernommen oder neu eingerichtet
  fs.cpSync(old, now, { recursive: true, force: false, errorOnExist: false, verbatimSymlinks: true,
    filter: src => !(path.dirname(src) === old && SKIP.has(path.basename(src))) });
  return true;
}

module.exports = { migrateUserData, SKIP };
