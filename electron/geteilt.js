// Geteilte Ordner mit Code: Verbindung zur Server-Funktion „ordner“ (supabase/functions/ordner).
// Der Code bleibt auf dem Gerät; zum Server geht nur SHA-256("nspire-geteilt:" + Code) als Ordner-ID.
'use strict';
const crypto = require('crypto');

const URL_ORDNER = process.env.NSPIRE_GETEILT_URL || 'https://mfxcklmgpgdgohzmgjsb.supabase.co/functions/v1/ordner';
const ZEICHEN = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';   // ohne 0/O und 1/I/L
const PREFIX = 'geteilt:';
const MAX_DATEI = 10 * 1024 * 1024;

class SharedError extends Error {}

function neuerCode(){
  const b = crypto.randomBytes(12);
  const s = [...b].map(x => ZEICHEN[x % 32]).join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}
// Eingabe großzügig lesen: Kleinbuchstaben, Leerzeichen und Striche sind egal
function normCode(c){
  const s = String(c || '').toUpperCase().replace(/[\s\-_.]/g, '');
  if (s.length !== 12 || [...s].some(ch => !ZEICHEN.includes(ch))) return null;
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}
const idOf = code => crypto.createHash('sha256').update('nspire-geteilt:' + code.replace(/-/g, '')).digest('hex');

function create(fetch){
  async function call(body, query, bytes){
    let r;
    try {
      r = await fetch(URL_ORDNER + (query ? '?' + new URLSearchParams(query) : ''), bytes
        ? { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: bytes }
        : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    } catch { throw new SharedError('Keine Verbindung zum Server für geteilte Ordner. Prüfe die Internetverbindung.'); }
    let j = null; try { j = await r.json(); } catch {}
    if (r.ok && j) return j;
    if (j && j.fehler) throw new SharedError(j.fehler);
    if ([502, 503, 504, 540, 544].includes(r.status)) throw new SharedError('Der Server für geteilte Ordner schläft gerade oder ist nicht erreichbar. Versuche es in ein paar Minuten wieder.');
    throw new SharedError(`Der Server für geteilte Ordner antwortet nicht richtig (${r.status}).`);
  }
  return {
    anlegen: (id, name) => call({ a: 'anlegen', id, name }),
    info: id => call({ a: 'info', id }),
    liste: id => call({ a: 'liste', id }),
    // Größe vorher prüfen: der Server bricht zu große Uploads mitten im Senden ab
    hochladen(id, name, bytes){
      if (bytes.length > MAX_DATEI) return Promise.reject(new SharedError(`„${name}“ ist größer als 10 MB und kann nicht geteilt werden.`));
      return call(null, { a: 'hochladen', id, name }, bytes);
    },
    async laden(id, name){
      const { url } = await call({ a: 'laden', id, name });
      const r = await fetch(url);
      if (!r.ok) throw new SharedError(`„${name}“ konnte nicht geladen werden (${r.status}).`);
      return Buffer.from(await r.arrayBuffer());
    },
    loeschen: (id, name, loesch) => call({ a: 'loeschen', id, name, loesch })
  };
}

module.exports = { create, neuerCode, normCode, idOf, PREFIX, SharedError, URL_ORDNER };
