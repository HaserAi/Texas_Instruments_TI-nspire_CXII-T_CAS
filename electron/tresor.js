'use strict';
/* API-Schlüssel verschlüsselt ablegen.
   - Mac: eigene Verschlüsselung (AES-256-GCM). Der Schlüssel dafür liegt als Datei im App-Profil und ist nur für
     den eigenen Benutzer lesbar. Der Schlüsselbund wird nicht benutzt, weil macOS bei einer nicht bei Apple
     registrierten App nach jedem Update (und je nach Antwort bei jedem Start) nach dem Passwort fragt.
   - Windows/Linux: Electron safeStorage (Windows-Datenschutz/DPAPI fragt nie nach einem Passwort).
   Gespeicherte Werte mit „v2:“ stammen von der eigenen Verschlüsselung; alles andere von safeStorage. */
const crypto = require('crypto'), fs = require('fs'), path = require('path');

function create({ dir, safeStorage, eigen = process.platform === 'darwin' }){
  const datei = path.join(dir, 'schluessel.bin');
  let geheim = null;
  function holen(){
    if (geheim) return geheim;
    try {
      const b = fs.readFileSync(datei);
      if (b.length === 32) { try { fs.chmodSync(datei, 0o600); } catch {} return (geheim = b); }
    } catch {}
    const b = crypto.randomBytes(32);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(datei, b, { mode: 0o600 });
    return (geheim = b);
  }
  return {
    eigen,
    async verfuegbar(){
      if (eigen) return true;
      try { return await safeStorage.isAsyncEncryptionAvailable(); } catch { return false; }
    },
    // Text → gespeicherter Wert
    async verschluesseln(text){
      if (!eigen) return (await safeStorage.encryptStringAsync(text)).toString('base64');
      const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', holen(), iv);
      const daten = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
      return 'v2:' + Buffer.concat([iv, c.getAuthTag(), daten]).toString('base64');
    },
    // gespeicherter Wert → { text, neu } (neu: frisch verschlüsselt speichern) oder null, wenn nicht lesbar
    async entschluesseln(wert){
      const s = String(wert || '');
      if (s.startsWith('v2:')) {
        try {
          const b = Buffer.from(s.slice(3), 'base64');
          const d = crypto.createDecipheriv('aes-256-gcm', holen(), b.subarray(0, 12));
          d.setAuthTag(b.subarray(12, 28));
          return { text: Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'), neu: false };
        } catch { return null; }
      }
      if (eigen || !s) return null;   // alter Eintrag aus dem Schlüsselbund: nicht mehr lesen (würde nach dem Passwort fragen)
      try {
        const r = await safeStorage.decryptStringAsync(Buffer.from(s, 'base64'));
        return { text: r.result, neu: !!r.shouldReEncrypt };
      } catch { return null; }
    },
    // Ist der Wert mit dieser Ablage lesbar (ohne ihn zu entschlüsseln)?
    passt: wert => !!wert && (String(wert).startsWith('v2:') ? eigen : !eigen)
  };
}

module.exports = { create };
