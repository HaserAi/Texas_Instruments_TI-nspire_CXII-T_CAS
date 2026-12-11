// Server-Funktion für „Geteilte Ordner“ des Nspire Datei-Managers.
// Die App schickt nur den SHA-256 des Codes (64 Hex-Zeichen) als Ordner-ID; den Code selbst sieht der Server nie.
//
//   POST {a:'anlegen', id, name}            neuen Ordner anlegen
//   POST {a:'info', id}                     Name des Ordners (zum Beitreten)
//   POST {a:'liste', id}                    Dateien im Ordner
//   POST ?a=hochladen&id=…&name=…  (Bytes)  Datei hochladen → {name, loesch}
//   POST {a:'laden', id, name}              kurzlebige Download-Adresse
//   POST {a:'loeschen', id, name, loesch}   nur mit dem Lösch-Schlüssel der hochladenden App
//   POST {a:'ping'} + Kopf x-ping           Wachhalter (GitHub Actions): Datei anlegen, Zeile schreiben, Datei löschen
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const BUCKET = 'geteilt';
const MAX_DATEI = 10 * 1024 * 1024;           // pro Datei
const MAX_ORDNER = 200 * 1024 * 1024;         // pro Ordner
const MAX_GESAMT = 900 * 1024 * 1024;         // Gratis-Speicher: 1 GB
const MAX_DATEIEN = 300;                      // pro Ordner
const UPLOADS_STUNDE = 60;                    // pro Ordner
const ORDNER_STUNDE = 60;                     // neue Ordner insgesamt
const TAGE = 30;                              // danach werden Dateien gelöscht
const ENDUNGEN = new Set(['tns', 'tnsp', 'tco', 'tcc', 'py', 'lua', 'txt', 'csv', 'pdf', 'png', 'jpg', 'jpeg']);

class Fehler extends Error { constructor(public status: number, msg: string) { super(msg); } }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha256 = async (d: Uint8Array | string) => hex(await crypto.subtle.digest('SHA-256', typeof d === 'string' ? new TextEncoder().encode(d) : d));
const zufall = (n: number) => { const b = crypto.getRandomValues(new Uint8Array(n)); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const seit = (ms: number) => new Date(Date.now() - ms).toISOString();

function pruefeId(id: unknown): string {
  if (typeof id !== 'string' || !/^[0-9a-f]{64}$/.test(id)) throw new Fehler(400, 'Ungültiger Code.');
  return id;
}
function pruefeName(n: unknown): string {
  const s = String(n ?? '').normalize('NFC').trim();
  if (!s || s.length > 120 || /[\\/:*?"<>|\u0000-\u001f]/.test(s) || s.startsWith('.') || s.endsWith('.'))
    throw new Fehler(400, 'Ungültiger Dateiname.');
  const e = s.includes('.') ? s.slice(s.lastIndexOf('.') + 1).toLowerCase() : '';
  if (!ENDUNGEN.has(e)) throw new Fehler(400, `Dateien vom Typ „.${e || '?'}“ können nicht geteilt werden. Erlaubt: ${[...ENDUNGEN].join(', ')}.`);
  return s;
}
async function ordner(id: string) {
  const { data, error } = await db.from('ordner').select('id,name').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Fehler(404, 'Zu diesem Code gibt es keinen geteilten Ordner.');
  return data;
}
// Dateien älter als TAGE entfernen (Speicher zuerst, dann die Zeilen)
async function aufraeumen(id?: string) {
  let q = db.from('dateien').select('objekt').lt('hochgeladen', seit(TAGE * 86400000)).limit(500);
  if (id) q = q.eq('ordner', id);
  const { data } = await q;
  if (!data?.length) return 0;
  const keys = data.map(d => d.objekt);
  await db.storage.from(BUCKET).remove(keys);
  await db.from('dateien').delete().in('objekt', keys);
  return keys.length;
}
async function liste(id: string) {
  const { data, error } = await db.from('dateien').select('name,groesse,sha256,hochgeladen').eq('ordner', id).order('name');
  if (error) throw error;
  return data.map(d => ({ name: d.name, groesse: d.groesse, sha256: d.sha256, zeit: Date.parse(d.hochgeladen) }));
}
async function freierName(id: string, name: string) {
  const { data } = await db.from('dateien').select('name').eq('ordner', id);
  const da = new Set((data ?? []).map(d => d.name.toLowerCase()));
  if (!da.has(name.toLowerCase())) return name;
  const p = name.lastIndexOf('.'), stem = name.slice(0, p), ext = name.slice(p);
  for (let i = 2; ; i++) { const n = `${stem} (${i})${ext}`; if (!da.has(n.toLowerCase())) return n; }
}

async function hochladen(req: Request, u: URL) {
  const id = pruefeId(u.searchParams.get('id'));
  let name = pruefeName(u.searchParams.get('name'));
  await ordner(id);
  const len = Number(req.headers.get('content-length') || 0);
  if (len > MAX_DATEI) throw new Fehler(413, 'Die Datei ist größer als 10 MB.');
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > MAX_DATEI) throw new Fehler(413, 'Die Datei ist größer als 10 MB.');

  const { data: alle } = await db.from('dateien').select('ordner,groesse,hochgeladen');
  const hier = (alle ?? []).filter(d => d.ordner === id);
  const summe = (l: { groesse: number }[]) => l.reduce((s, d) => s + Number(d.groesse), 0);
  if (hier.length >= MAX_DATEIEN) throw new Fehler(429, 'In diesem Ordner liegen schon zu viele Dateien.');
  if (summe(hier) + bytes.length > MAX_ORDNER) throw new Fehler(429, 'Der geteilte Ordner ist voll (200 MB).');
  if (summe(alle ?? []) + bytes.length > MAX_GESAMT) throw new Fehler(507, 'Der Speicher für geteilte Ordner ist gerade voll. Versuche es in ein paar Tagen wieder.');
  const stunde = Date.now() - 3600000;
  if (hier.filter(d => Date.parse(d.hochgeladen) > stunde).length >= UPLOADS_STUNDE) throw new Fehler(429, 'Zu viele Uploads in diesem Ordner. Warte eine Stunde.');

  name = await freierName(id, name);
  const objekt = `${id}/${crypto.randomUUID()}`;
  const up = await db.storage.from(BUCKET).upload(objekt, bytes, { contentType: 'application/octet-stream', upsert: false });
  if (up.error) throw up.error;
  const loesch = zufall(24);
  const { error } = await db.from('dateien').insert({ ordner: id, name, objekt, groesse: bytes.length, sha256: await sha256(bytes), loesch_hash: await sha256(loesch) });
  if (error) { await db.storage.from(BUCKET).remove([objekt]); throw error; }
  await db.from('ordner').update({ benutzt: new Date().toISOString() }).eq('id', id);
  return { name, loesch };
}

async function ping(req: Request) {
  const key = Deno.env.get('PING_KEY');
  if (!key || req.headers.get('x-ping') !== key) throw new Fehler(403, 'Nicht erlaubt.');
  // Echte Arbeit in Speicher und Datenbank, damit das Gratis-Projekt nicht als „unbenutzt“ pausiert wird
  const obj = `wach/${Date.now()}.txt`;
  const up = await db.storage.from(BUCKET).upload(obj, new TextEncoder().encode(new Date().toISOString()), { contentType: 'text/plain' });
  if (up.error) throw up.error;
  const { data: w } = await db.from('wach').select('anzahl').eq('id', 1).maybeSingle();
  await db.from('wach').upsert({ id: 1, zuletzt: new Date().toISOString(), anzahl: Number(w?.anzahl ?? 0) + 1 });
  await db.storage.from(BUCKET).remove([obj]);
  const geloescht = await aufraeumen();
  // Leere Ordner, die 90 Tage niemand benutzt hat
  const { data: alt } = await db.from('ordner').select('id').lt('benutzt', seit(90 * 86400000)).limit(500);
  let ordnerWeg = 0;
  for (const o of alt ?? []) {
    const { count } = await db.from('dateien').select('*', { count: 'exact', head: true }).eq('ordner', o.id);
    if (!count) { await db.from('ordner').delete().eq('id', o.id); ordnerWeg++; }
  }
  return { ok: true, geloescht, ordnerWeg };
}

Deno.serve(async req => {
  try {
    if (req.method !== 'POST') throw new Fehler(405, 'Nur POST.');
    const u = new URL(req.url);
    if (u.searchParams.get('a') === 'hochladen') return json(await hochladen(req, u));
    const b = await req.json().catch(() => ({}));
    switch (b.a) {
      case 'anlegen': {
        const id = pruefeId(b.id);
        const name = String(b.name ?? '').trim().slice(0, 60) || 'Geteilter Ordner';
        const { count } = await db.from('ordner').select('*', { count: 'exact', head: true }).gt('erstellt', seit(3600000));
        if ((count ?? 0) >= ORDNER_STUNDE) throw new Fehler(429, 'Gerade werden zu viele Ordner angelegt. Versuche es später.');
        const { error } = await db.from('ordner').insert({ id, name });
        if (error) throw error.code === '23505' ? new Fehler(409, 'Diesen Code gibt es schon.') : error;
        return json({ name });
      }
      case 'info': return json({ name: (await ordner(pruefeId(b.id))).name });
      case 'liste': {
        const id = pruefeId(b.id), o = await ordner(id);
        await aufraeumen(id);
        return json({ name: o.name, dateien: await liste(id), tage: TAGE });
      }
      case 'laden': {
        const id = pruefeId(b.id);
        const { data } = await db.from('dateien').select('objekt').eq('ordner', id).eq('name', String(b.name ?? '')).maybeSingle();
        if (!data) throw new Fehler(404, 'Die Datei gibt es im geteilten Ordner nicht mehr.');
        const s = await db.storage.from(BUCKET).createSignedUrl(data.objekt, 120);
        if (s.error) throw s.error;
        return json({ url: s.data.signedUrl });
      }
      case 'loeschen': {
        const id = pruefeId(b.id);
        const { data } = await db.from('dateien').select('objekt,loesch_hash').eq('ordner', id).eq('name', String(b.name ?? '')).maybeSingle();
        if (!data) return json({ ok: true });
        if (typeof b.loesch !== 'string' || await sha256(b.loesch) !== data.loesch_hash)
          throw new Fehler(403, 'Nur wer die Datei hochgeladen hat, kann sie löschen.');
        await db.storage.from(BUCKET).remove([data.objekt]);
        await db.from('dateien').delete().eq('objekt', data.objekt);
        return json({ ok: true });
      }
      case 'ping': return json(await ping(req));
      default: throw new Fehler(400, 'Unbekannter Befehl.');
    }
  } catch (e) {
    if (e instanceof Fehler) return json({ fehler: e.message }, e.status);
    console.error(e);
    return json({ fehler: 'Fehler auf dem Server. Versuche es später erneut.' }, 500);
  }
});
