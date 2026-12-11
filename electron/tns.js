// TI-Nspire-Dokumente (.tns) lesen und schreiben – Grundlage für den Seitensortierer.
//
// Aufbau (nach Hackspire, Luna, TnsTools und rust-tns):
//  - Abgewandeltes ZIP: Der erste lokale Kopf beginnt mit „*TIMLP“ + 4 Ziffern statt „PK\3\4“,
//    das Verzeichnisende heißt „TIPD“ statt „PK\5\6“.
//  - XML-Einträge (Document.xml, Problem1.xml …) nutzen Methode 13: 40 Byte verschlüsselter Kopf
//    („TIEN0100“, Blockgröße, Startwert, Schlüsselmaterial), dann mit 3DES im Zählermodus verschlüsselte,
//    roh-komprimierte (deflate) Daten im TI-eigenen „TIXC“-Format (XML mit Wörterbuch für Tag-Namen und
//    gepacktem Text).
//  - Jede Seite ist ein <card>-Element in einem ProblemN.xml; die Reihenfolge der <card>-Elemente ist die
//    Seitenreihenfolge.
'use strict';
const crypto = require('crypto');
const zlib = require('zlib');

class TnsError extends Error { constructor(msg){ super(msg); this.code = 'TNS'; } }

/* ---------- 3DES ---------- */
const HEADER_KEY = Buffer.from('79c4e0f45eef7a5b70137a57c2fd3d2cc2707cc1ad2f1575', 'hex');
const DES3 = (() => {
  for (const n of ['des-ede3', 'des-ede3-ecb']) {
    try { const c = crypto.createCipheriv(n, Buffer.alloc(24, 1), null); c.setAutoPadding(false); c.update(Buffer.alloc(8)); return n; } catch {}
  }
  return null;
})();
function des3(key, data, decrypt){
  if (!DES3) throw new TnsError('Dieses System bietet kein 3DES – .tns-Dateien können nicht gelesen werden.');
  const c = decrypt ? crypto.createDecipheriv(DES3, key, null) : crypto.createCipheriv(DES3, key, null);
  c.setAutoPadding(false);
  return Buffer.concat([c.update(data), c.final()]);
}
function key7to8(b){
  return Buffer.from([b[0] & 0xFE, ((b[1] >> 1) & 0x7E) | ((b[0] << 7) & 0xFF), ((b[2] >> 2) & 0x3E) | ((b[1] << 6) & 0xFF),
    ((b[3] >> 3) & 0x1E) | ((b[2] << 5) & 0xFF), ((b[4] >> 4) & 0x0E) | ((b[3] << 4) & 0xFF), ((b[5] >> 5) & 0x06) | ((b[4] << 3) & 0xFF),
    ((b[6] >> 6) & 0x02) | ((b[5] << 2) & 0xFF), (b[6] << 1) & 0xFF]);
}
function parseCryptHeader(h){
  const p = des3(HEADER_KEY, h.subarray(0, 40), true);
  if (p.toString('latin1', 0, 8) !== 'TIEN0100') throw new TnsError('Unbekannte Verschlüsselung in der Datei.');
  const bs = p.readUInt32LE(8);
  if (bs !== 0x400) throw new TnsError('Unbekannte Blockgröße in der Datei.');
  const m = p.subarray(16, 37);
  return { seed: p.readUInt32LE(12), key: Buffer.concat([key7to8(m.subarray(0, 7)), key7to8(m.subarray(7, 14)), key7to8(m.subarray(14, 21))]) };
}
function keystreamXor(data, { seed, key }){
  const n = Math.ceil(data.length / 8), ctr = Buffer.alloc(n * 8);
  for (let i = 0; i < n; i++) ctr.writeUInt32LE((seed + (i % 0x400)) >>> 0, i * 8 + 4);
  const ks = des3(key, ctr, false), out = Buffer.allocUnsafe(data.length);
  for (let i = 0; i < data.length; i++) out[i] = data[i] ^ ks[i];
  return out;
}
// Eintrag mit Methode 13 → TIXC-Bytes; zurück mit demselben Kopf (und damit demselben Schlüssel)
function decryptEntry(stored){
  if (stored.length < 40) throw new TnsError('Eintrag zu kurz.');
  const hd = parseCryptHeader(stored.subarray(0, 40));
  return zlib.inflateRawSync(keystreamXor(stored.subarray(40), hd));
}
function encryptEntry(tixc, header40){
  const hd = parseCryptHeader(header40);
  return Buffer.concat([header40, keystreamXor(zlib.deflateRawSync(tixc, { level: 9 }), hd)]);
}

/* ---------- TIXC (TI-komprimiertes XML) ---------- */
const ETA = ' etaionsrhAlcduFmfpgybwvkxqjz,.\'';
const DIGIT = '0123456789AN,.EFx; (){}[]^+-/*PB';
const DIGIT_OUT = c => c === 'N' ? [0xE2, 0x88, 0x92] : c === 'E' ? [0xEF, 0x80, 0x80] : c === 'P' ? [0x29, 0x29] : c === 'B' ? [0x5D, 0x5B] : [c.charCodeAt(0)];
const NEEDS_UTF_MASK = 0xFFFFFFFF & ~0x2600;          // Steuerzeichen außer Tab, LF, CR

// Textdekoder: wandelt die gepackte Textdarstellung in UTF-8-Bytes. state 0 = bereit für Strukturzeichen.
class TextDec {
  constructor(){ this.state = 0; }
  reset(){ this.state = 0; }
  feed(b, out){
    switch (this.state) {
      case 0:
        if (b < 0xA0) {
          if ((b < 0x20 && ((NEEDS_UTF_MASK >>> b) & 1)) || b >= 0x7F) {
            if ((b & 0xF0) === 0x80) { this.n = (b & 0x0F) + 1; this.state = 28; }
            else if (b === 0x08) { this.state = 30; this.acc = []; }
            else if (b <= 0x07) { this.hold = b; this.state = 27; }
            else throw new TnsError(`Unbekanntes Textzeichen 0x${b.toString(16)} im Dokument.`);
          } else out.push(b);
        } else if (b <= 0xAF) {
          const c = ETA[b & 0xF];
          if (c === 'F') this.state = 24; else if (c === 'A') this.state = 0; else { out.push(c.charCodeAt(0)); this.state = 23; }
        } else if (b >= 0xF0) {
          const c = DIGIT[b & 0xF];
          if (c === 'A') this.state = 26; else if (c === 'F') this.state = 0; else { out.push(...DIGIT_OUT(c)); this.state = 25; }
        } else throw new TnsError(`Unbekanntes Textzeichen 0x${b.toString(16)} im Dokument.`);
        return;
      case 23: {
        const c1 = ETA[b >> 4];
        if (c1 === 'F') { out.push(ETA.charCodeAt((b & 0xF) + 16)); return; }
        if (c1 === 'A') { this.state = 0; return; }
        out.push(c1.charCodeAt(0));
        const c2 = ETA[b & 0xF];
        if (c2 === 'F') this.state = 24; else if (c2 === 'A') this.state = 0; else out.push(c2.charCodeAt(0));
        return;
      }
      case 24: {
        out.push(ETA.charCodeAt((b >> 4) + 16));
        const c2 = ETA[b & 0xF];
        if (c2 === 'F') return; if (c2 === 'A') { this.state = 0; return; }
        out.push(c2.charCodeAt(0)); this.state = 23; return;
      }
      case 25: {
        const c1 = DIGIT[b >> 4];
        if (c1 === 'A') { out.push(...DIGIT_OUT(DIGIT[(b & 0xF) + 16])); return; }
        if (c1 === 'F') { this.state = 0; return; }
        out.push(...DIGIT_OUT(c1));
        const c2 = DIGIT[b & 0xF];
        if (c2 === 'A') this.state = 26; else if (c2 === 'F') this.state = 0; else out.push(...DIGIT_OUT(c2));
        return;
      }
      case 26: {
        out.push(...DIGIT_OUT(DIGIT[(b >> 4) + 16]));
        const c2 = DIGIT[b & 0xF];
        if (c2 === 'A') return; if (c2 === 'F') { this.state = 0; return; }
        this.state = 25; out.push(...DIGIT_OUT(c2)); return;
      }
      case 27: out.push(0xC0 | ((this.hold & 7) << 2) | (b >> 6), (b & 0x3F) | 0x80); this.state = 0; return;
      case 28: this.hold = b; this.state = 29; return;
      case 29: {
        const cp = (this.hold << 8) | b;
        out.push(0xE0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
        this.state = --this.n > 0 ? 28 : 0; return;
      }
      case 30:
        this.acc.push(b);
        if (this.acc.length === 3) {
          const [x, y, z] = this.acc;
          if (x >= 0x20) throw new TnsError('Unbekanntes Textzeichen im Dokument.');
          const s = Buffer.from(String.fromCodePoint((x << 16) | (y << 8) | z), 'utf8');
          out.push(...s); this.state = 0;
        }
        return;
    }
  }
}

function decodeTixc(d){
  if (d.toString('latin1', 0, 9) !== 'TIXC0100-') throw new TnsError('Unbekanntes Dokumentformat.');
  const hEnd = d.indexOf('?>', 9, 'latin1');
  if (hEnd < 0) throw new TnsError('Unbekanntes Dokumentformat.');
  const header = d.subarray(0, hEnd + 2);
  const out = [], tags = [], attrs = [], text = new TextDec();
  const push = s => { for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i)); };
  const pushName = n => out.push(...n);
  let st = 1, tok = [], cdm = 0, i = hEnd + 2;
  const addTag = () => { if (tok.length) { if (tags.length < 256) tags.push(tok); } tok = []; };
  for (; i < d.length; i++) {
    const b = d[i];
    switch (st) {
      case 1: if (b !== 0x3C) throw new TnsError('Dokument beginnt nicht mit einem Element.'); out.push(b); st = 2; tok = []; break;
      case 2:
        if (b === 0x0E) { addTag(); push('></'); st = 12; }
        else if (b === 0x0F) { addTag(); out.push(0x20); st = 13; }
        else if (b === 0x20) { addTag(); out.push(0x20); st = 4; tok = []; }
        else if (b === 0x2F) { addTag(); out.push(b); st = 9; }   // „</name>“ ausgeschrieben oder „<name/>“
        else if (b === 0x3E) { addTag(); out.push(b); st = 3; text.reset(); }
        else { if (tok.length >= 64) throw new TnsError('Ungültiger Elementname.'); tok.push(b); out.push(b); }
        break;
      case 3: text.reset(); // fällt durch
      case 8:
        if (text.state === 0 && b === 0x3C) { out.push(b); st = 17; }
        else if (text.state === 0 && b === 0x0C) { out.push(0x3C); st = 11; }
        else if (text.state === 0 && b === 0x0E) { push('</'); st = 12; }
        else { text.feed(b, out); st = 8; }
        break;
      case 9: out.push(b); if (b === 0x3E) { st = 3; text.reset(); } break;
      case 10: if (b !== 0x3E) throw new TnsError('Ungültiges Element bei Byte ' + i + '.'); out.push(b); st = 3; text.reset(); break;
      case 11: if (b >= tags.length) throw new TnsError('Ungültiger Verweis im Dokument.'); pushName(tags[b]); st = 14; break;
      case 12: if (b >= tags.length) throw new TnsError('Ungültiger Verweis im Dokument.'); pushName(tags[b]); out.push(0x3E); st = 3; text.reset(); break;
      case 13: if (b >= attrs.length) throw new TnsError('Ungültiger Verweis im Dokument.'); pushName(attrs[b]); push('="'); st = 6; text.reset(); break;
      case 14:
        if (b === 0x20) { out.push(0x20); st = 4; tok = []; }
        else if (b === 0x2F) st = 15;
        else if (b === 0x0F) { out.push(0x20); st = 13; }
        else { out.push(0x3E); st = 3; text.reset(); i--; }
        break;
      case 15:
        if (b === 0x3E) { push('/>'); st = 3; text.reset(); }
        else { out.push(0x3E); st = 3; text.reset(); i--; }
        break;
      case 4:
        if (b === 0x3D) { if (attrs.length < 256) attrs.push(tok); tok = []; out.push(b); st = 5; }
        else { tok.push(b); out.push(b); }
        break;
      case 5:
        if (b === 0x22) { out.push(b); st = 6; text.reset(); }
        else if (b !== 0x20) throw new TnsError('Ungültiges Attribut.');
        break;
      case 6:
        if (text.state === 0 && b === 0x22) { out.push(b); st = 7; }
        else text.feed(b, out);
        break;
      case 7:
        if (b === 0x3E) { out.push(b); st = 3; text.reset(); }
        else if (b === 0x2F) { out.push(b); st = 10; }
        else if (b === 0x20) { out.push(b); st = 4; tok = []; }
        else if (b === 0x0F) { out.push(0x20); st = 13; }
        else throw new TnsError('Ungültiges Attribut.');
        break;
      case 17: // nach „<“: CDATA oder Elementname
        if (b === 0x21) { // <![CDATA[
          if (d.toString('latin1', i, i + 8) !== '![CDATA[') throw new TnsError('Ungültiger Abschnitt.');
          push('![CDATA['); i += 7; st = 20; cdm = 0;
        } else { st = 2; tok = []; i--; }
        break;
      case 20: // CDATA-Inhalt unverändert bis „]]>“
        out.push(b);
        if (b === 0x5D) cdm = cdm >= 2 ? 2 : cdm + 1;
        else if (b === 0x3E && cdm === 2) { st = 3; text.reset(); cdm = 0; }
        else cdm = 0;
        break;
      default: throw new TnsError('Interner Fehler beim Lesen.');
    }
  }
  if (st !== 3 && st !== 8) throw new TnsError('Dokument ist unvollständig.');
  if (text.state !== 0) throw new TnsError('Dokument ist unvollständig.');
  return { header, xml: Buffer.from(out).toString('utf8') };
}

// Text (UTF-8) in TIXC-Text; ASCII bleibt lesbar, andere Zeichen in TIs kompakter Form.
// first = true: Am Inhaltsanfang direkt nach einem Tag-Verweis darf kein Leerzeichen, „/“ oder 0x0F stehen,
// sonst hielte der Leser es für ein Attribut. Diese Zeichen werden dann über die Tabellen kodiert.
function encodeText(s, out, atStart){
  let first = atStart;
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (first && cp === 0x20) { out.push(0xA0, 0xA0); first = false; continue; }             // „ “ über ETA-Tabelle
    if (first && cp === 0x2F) { out.push(0xFA, 0xCF); first = false; continue; }             // „/“ über Ziffern-Tabelle
    first = false;
    if (cp === 0x09 || cp === 0x0A || cp === 0x0D || (cp >= 0x20 && cp <= 0x7E)) out.push(cp);
    else if (cp < 0x80) throw new TnsError('Steuerzeichen im Text können nicht gespeichert werden.');
    else if (cp < 0x800) { const a = 0xC0 | (cp >> 6), b = 0x80 | (cp & 0x3F); out.push((a & 0x1C) >> 2, ((a & 3) << 6) | (b & 0x3F)); }
    else if (cp < 0x10000) out.push(0x80, cp >> 8, cp & 0xFF);
    else out.push(0x08, cp >> 16, (cp >> 8) & 0xFF, cp & 0xFF);
  }
}

// Einfache XML-Zerlegung (nur was TI-Dokumente enthalten): Elemente, Text, CDATA
function tokenizeXml(xml){
  const toks = [];
  let i = 0;
  while (i < xml.length) {
    if (xml.startsWith('<![CDATA[', i)) {
      const e = xml.indexOf(']]>', i + 9); if (e < 0) throw new TnsError('CDATA ohne Ende.');
      toks.push({ t: 'cdata', raw: xml.slice(i, e + 3) }); i = e + 3;
    } else if (xml.startsWith('</', i)) {
      const e = xml.indexOf('>', i); toks.push({ t: 'close', name: xml.slice(i + 2, e).trim() }); i = e + 1;
    } else if (xml[i] === '<') {
      // Ende des Tags: „>“ außerhalb von Anführungszeichen
      let j = i + 1, q = false;
      for (; j < xml.length; j++) { const c = xml[j]; if (c === '"') q = !q; else if (c === '>' && !q) break; }
      if (j >= xml.length) throw new TnsError('Element ohne Ende.');
      let body = xml.slice(i + 1, j); const selfClose = body.endsWith('/'); if (selfClose) body = body.slice(0, -1);
      const m = /^[^\s/>]+/.exec(body); if (!m) throw new TnsError('Ungültiges Element.');
      const attrs = [], re = /\s*([^\s=]+)="([^"]*)"/y;
      let pos = m[0].length;
      for (;;) {
        if (!body.slice(pos).trim()) break;
        re.lastIndex = pos; const a = re.exec(body);
        if (!a) throw new TnsError('Ungültige Attribute: ' + body.slice(0, 80));
        attrs.push([a[1], a[2]]); pos = re.lastIndex;
      }
      toks.push({ t: 'open', name: m[0], attrs, selfClose }); i = j + 1;
    } else {
      const e = xml.indexOf('<', i); const end = e < 0 ? xml.length : e;
      toks.push({ t: 'text', s: xml.slice(i, end) }); i = end;
    }
  }
  return toks;
}

function encodeTixc(xml, header){
  const out = [...(header || Buffer.from('TIXC0100-1.0?>', 'latin1'))];
  const tagIdx = new Map(); let nTags = 0;
  const bytes = s => Buffer.from(s, 'utf8');
  let afterRef = false;               // gerade „<“+Verweis ohne Attribute geschrieben (impliziertes „>“)
  for (const tk of tokenizeXml(xml)) {
    if (tk.t === 'open') {
      const known = tagIdx.has(tk.name);
      // Wörterbuch voll (256 Namen): wie TI den Namen ausschreiben, ohne ihn aufzunehmen
      if (known) out.push(0x0C, tagIdx.get(tk.name));
      else { if (nTags < 256) tagIdx.set(tk.name, nTags++); out.push(0x3C, ...bytes(tk.name)); }
      for (const [k, v] of tk.attrs) { out.push(0x20, ...bytes(k), 0x3D, 0x22); encodeText(v, out, false); out.push(0x22); }
      if (tk.selfClose) out.push(0x2F, 0x3E);
      else if (!known || tk.attrs.length) out.push(0x3E);
      afterRef = known && !tk.attrs.length && !tk.selfClose;
    } else if (tk.t === 'close') {
      if (tagIdx.has(tk.name)) out.push(0x0E, tagIdx.get(tk.name));
      else out.push(...bytes('</' + tk.name + '>'));
      afterRef = false;
    } else if (tk.t === 'cdata') {
      if (afterRef) { /* „<“ ist kein Problem nach Verweis */ }
      out.push(...bytes(tk.raw)); afterRef = false;
    } else {
      if (tk.s.length) { encodeText(tk.s, out, afterRef); afterRef = false; }
    }
  }
  return Buffer.from(out);
}

/* ---------- Container ---------- */
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b){ let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

function readContainer(b){
  if (b.length < 30 || b.toString('latin1', 0, 6) !== '*TIMLP') throw new TnsError('Keine TI-Nspire-Datei (.tns).');
  const version = b.toString('latin1', 6, 10);
  let e = b.lastIndexOf(Buffer.from('TIPD'));
  if (e < 0) e = b.lastIndexOf(Buffer.from([0x50, 0x4B, 5, 6]));
  if (e < 0 || e + 22 > b.length) throw new TnsError('Datei ist beschädigt (Verzeichnis fehlt).');
  const n = b.readUInt16LE(e + 10), cdOff = b.readUInt32LE(e + 16);
  const entries = [];
  for (let i = 0, p = cdOff; i < n; i++) {
    if (p + 46 > b.length || b.readUInt32LE(p) !== 0x02014B50) throw new TnsError('Datei ist beschädigt (Verzeichnis).');
    const nl = b.readUInt16LE(p + 28), xl = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32), lo = b.readUInt32LE(p + 42);
    const cd = Buffer.from(b.subarray(p, p + 46 + nl + xl + cl));
    const name = b.toString('utf8', p + 46, p + 46 + nl);
    const first = b.toString('latin1', lo, lo + 6) === '*TIMLP';
    const lh = first ? lo + 6 : lo;
    if (!first && b.readUInt32LE(lh) !== 0x04034B50) throw new TnsError('Datei ist beschädigt (Eintrag).');
    const lnl = b.readUInt16LE(lh + 26), lxl = b.readUInt16LE(lh + 28);
    const ds = lh + 30 + lnl + lxl, csize = b.readUInt32LE(p + 20);
    entries.push({ name, method: b.readUInt16LE(p + 10), crc: b.readUInt32LE(p + 16), csize, usize: b.readUInt32LE(p + 24),
      cd, local: Buffer.from(b.subarray(lh, ds)), data: Buffer.from(b.subarray(ds, ds + csize)) });
    p += 46 + nl + xl + cl;
  }
  return { version, entries, comment: b.subarray(e + 22, e + 22 + b.readUInt16LE(e + 20)) };
}

// Container wieder zusammensetzen. Unveränderte Einträge werden Byte für Byte übernommen.
function writeContainer({ version, entries, comment }){
  const parts = [], cds = [];
  let off = 0;
  entries.forEach((en, idx) => {
    const local = Buffer.from(en.local), cd = Buffer.from(en.cd);
    for (const h of [[local, 14, 18, 22], [cd, 16, 20, 24]]) {
      const [buf, oc, os, ou] = h;
      buf.writeUInt32LE(en.crc >>> 0, oc); buf.writeUInt32LE(en.data.length, os); buf.writeUInt32LE(en.usize >>> 0, ou);
    }
    cd.writeUInt32LE(off, 42);
    const sig = idx === 0 ? Buffer.from('*TIMLP' + version, 'latin1') : null;
    if (sig) { parts.push(sig, local.subarray(4)); off += sig.length + local.length - 4; }
    else { local.writeUInt32LE(0x04034B50, 0); parts.push(local); off += local.length; }
    parts.push(en.data); off += en.data.length;
    cds.push(cd);
  });
  const cdBuf = Buffer.concat(cds);
  const end = Buffer.alloc(22);
  end.write('TIPD', 0, 'latin1');
  end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cdBuf.length, 12); end.writeUInt32LE(off, 16); end.writeUInt16LE(comment.length, 20);
  return Buffer.concat([...parts, cdBuf, end, comment]);
}

// Eintrag mit neuem Namen anlegen (Kopie der Kopfdaten eines Vorbilds)
function renameEntry(en, name){
  const nb = Buffer.from(name, 'utf8');
  const onl = en.local.readUInt16LE(26), lxl = en.local.readUInt16LE(28);
  const local = Buffer.concat([en.local.subarray(0, 30), nb, en.local.subarray(30 + onl, 30 + onl + lxl)]);
  local.writeUInt16LE(nb.length, 26);
  const cnl = en.cd.readUInt16LE(28), cxl = en.cd.readUInt16LE(30), ccl = en.cd.readUInt16LE(32);
  const cd = Buffer.concat([en.cd.subarray(0, 46), nb, en.cd.subarray(46 + cnl, 46 + cnl + cxl + ccl)]);
  cd.writeUInt16LE(nb.length, 28);
  return { ...en, name, local, cd };
}

/* ---------- Dokument: Probleme und Seiten ---------- */
const APPS = {
  'TI.Scratchpad': 'Calculator', 'TI.Calculator': 'Calculator', 'TI.GeoGrapher': 'Graphs', 'TI.Graphs': 'Graphs',
  'TI.Geometry': 'Geometry', 'TI.Notepad': 'Notes', 'TI.Notes': 'Notes', 'TI.ListsAndSpreadsheet': 'Lists & Spreadsheet',
  'TI.Spreadsheet': 'Lists & Spreadsheet', 'TI.DataAndStatistics': 'Data & Statistics', 'TI.DataStatistics': 'Data & Statistics',
  'TI.PythonEditor': 'Python', 'TI.ProgramEditor': 'Program Editor', 'TI.Question': 'Question', 'TI.Vernier': 'Vernier DataQuest',
  'tabulator': 'Lists & Spreadsheet', 'TI.DataGrapher': 'Data & Statistics', 'TI.vstAppC1W': 'Vernier DataQuest',
  'TI.PythonShell': 'PythonShell', 'TI.ScriptApp': 'ScriptApp', 'TI.Placeholder': 'Leer',
};

// Teilt ein ProblemN.xml in: Kopf (alles vor der ersten Seite), Seiten (<card>…</card>) und Ende
function splitProblem(xml){
  const cards = [];
  let depth = 0, i = 0, start = -1, head = null, lastEnd = -1;
  const re = /<!\[CDATA\[[\s\S]*?\]\]>|<\/?([A-Za-z_][^\s/>]*)[^>]*?(\/?)>/g;
  let m;
  while ((m = re.exec(xml))) {
    if (m[0].startsWith('<![CDATA[')) continue;
    const isClose = m[0][1] === '/', self = m[2] === '/';
    if (!isClose && !self) {
      if (depth === 1 && m[1] === 'card') { if (head === null) head = xml.slice(0, m.index); else if (m.index !== lastEnd) throw new TnsError('Unerwarteter Inhalt zwischen den Seiten.'); start = m.index; }
      depth++;
    } else if (isClose) {
      depth--;
      if (depth === 1 && m[1] === 'card' && start >= 0) { cards.push(xml.slice(start, m.index + m[0].length)); lastEnd = m.index + m[0].length; start = -1; }
    }
    i = re.lastIndex;
  }
  if (head === null) throw new TnsError('Problem ohne Seiten.');
  return { head, cards, tail: xml.slice(lastEnd) };
}

const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
// Sichtbarer Text einer Seite: Textknoten ohne Zahlen-/Schalterwerte. Notizen enthalten ihr
// Format als eingebettetes XML, darum zweimal auspacken.
function textOf(xml){
  let s = xml.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, t) => '\u0001' + t.replace(/</g, '&lt;') + '\u0001');
  for (let k = 0; k < 2; k++) s = unesc(s.replace(/<[^>]*>/g, '\u0001'));
  s = s.replace(/<[^>]*>/g, '\u0001');
  return s.split('\u0001').map(t => t.replace(/\s+/g, ' ').trim())
    .filter(t => /\p{L}{2,}/u.test(t) && !/^(true|false|none|null)$/i.test(t) && !/^[0-9A-F]{12,}$/i.test(t))
    .join(' ');
}
function describeCard(card){
  const types = [...card.matchAll(/<wdgt\b[^>]*\btype="([^"]+)"[\s\S]*?(?:<\/wdgt>|\/>)/g)].map(m =>
    m[1] === 'TI.GeoGrapher' && /<gg:fsmo>1<\/gg:fsmo>/.test(m[0]) ? 'Geometry' : APPS[m[1]] || m[1].replace(/^TI\./, ''));
  let text = textOf(card);
  if (text.length > 160) text = text.slice(0, 157) + '…';
  return { apps: types.length ? types : ['Leer'], text };
}

function attr(xml, name){ const m = new RegExp(`\\b${name}="([^"]*)"`).exec(xml); return m ? m[1] : ''; }

// Liest ein Dokument vollständig ein
function readDocument(buf){
  const c = readContainer(buf);
  const doc = c.entries.find(e => e.name === 'Document.xml');
  if (!doc) throw new TnsError('Dokument ohne Document.xml.');
  const problems = [];
  for (const en of c.entries) {
    const m = /^Problem(\d+)\.xml$/.exec(en.name);
    if (!m) continue;
    if (en.method !== 13) throw new TnsError('Unbekanntes Format eines Problems.');
    const { header, xml } = decodeTixc(decryptEntry(en.data));
    problems.push({ n: +m[1], entry: en, tixcHeader: header, xml, ...splitProblem(xml) });
  }
  problems.sort((a, b) => a.n - b.n);
  problems.forEach((p, i) => { if (p.n !== i + 1) throw new TnsError('Die Probleme sind nicht fortlaufend nummeriert.'); });
  let docXml = null;
  try { docXml = decodeTixc(decryptEntry(doc.data)); } catch {}
  return { container: c, problems, docXml };
}

// Übersicht für die Oberfläche
function outline(d){
  return d.problems.map((p, i) => ({
    name: unesc(attr(p.head, 'pbname')) || `Problem ${i + 1}`,
    pages: p.cards.map(describeCard),
  }));
}

// Neue Reihenfolge anwenden. plan = [{ name?, pages: [Seite, …] }, …], Seite:
//   [problemIndex, pageIndex]                         vorhandene Seite, unverändert
//   { src: [p, c], edit: { Bereich: Änderung } }       vorhandene Seite mit geänderten Apps (bausteine.editPane)
//   { make: { type, … } }                              neue Seite (bausteine.newPage)
// Gibt die neue Datei zurück; prüft vor der Rückgabe, dass sie sich wieder genau so lesen lässt.
// images: { Eintragsname: Buffer } ersetzt eingebettete Bilder (gleiches Format wie vorher: JPEG, PNG oder BMP)
function rearrange(buf, plan, images = {}){
  const BAU = require('./bausteine');
  const d = readDocument(buf);
  if (!Array.isArray(plan) || !plan.length) throw new TnsError('Ein Dokument braucht mindestens ein Problem.');
  const newImages = new Map();
  for (const [name, data] of Object.entries(images || {})) {
    const en = d.container.entries.find(e => e.name === name);
    if (!en || !/\.(bmp|png|jpe?g)$/i.test(name) || ![0, 8].includes(en.method)) throw new TnsError(`Das Bild „${name}“ gibt es im Dokument nicht.`);
    const raw = Buffer.isBuffer(data) ? data : Buffer.from(data);
    const old = en.method === 8 ? zlib.inflateRawSync(en.data) : en.data;
    const kind = b => b[0] === 0x89 && b[1] === 0x50 ? 'png' : b[0] === 0xFF && b[1] === 0xD8 ? 'jpeg' : b[0] === 0x42 && b[1] === 0x4D ? 'bmp' : '';
    if (!kind(raw) || kind(raw) !== kind(old)) throw new TnsError(`Das neue Bild für „${name}“ hat nicht dasselbe Format wie das alte.`);
    if (raw.length > 3 * 1024 * 1024) throw new TnsError('Das Bild ist zu groß (höchstens 3 MB).');
    newImages.set(name, raw);
  }
  const used = new Set(), pyFiles = new Map();
  const addPy = py => {
    const k = py.name.toLowerCase();
    if (pyFiles.has(k) && pyFiles.get(k).code !== py.code) throw new TnsError(`Die Python-Datei „${py.name}“ kommt zweimal mit verschiedenem Inhalt vor.`);
    pyFiles.set(k, py);
  };
  const want = plan.map((pp, i) => {
    if (!pp.pages || !pp.pages.length) throw new TnsError(`Problem ${i + 1} hat keine Seiten.`);
    if (pp.pages.length > 50) throw new TnsError(`Problem ${i + 1} hat mehr als 50 Seiten.`);
    return pp.pages.map(item => {
      if (item && item.make) {
        const r = BAU.newPage(item.make);
        if (r.python) addPy({ ...r.python, isNew: true });
        return { pi: null, xml: r.card, programs: r.program ? [r.program] : [], lists: r.lists || [] };
      }
      const [pi, ci] = Array.isArray(item) ? item : (item && item.src) || [];
      const p = d.problems[pi]; if (!p || !p.cards[ci]) throw new TnsError('Ungültige Seite.');
      const k = pi + ':' + ci; if (used.has(k)) throw new TnsError('Eine Seite kommt doppelt vor.'); used.add(k);
      let xml = p.cards[ci];
      const programs = [], lists = [];
      if (!Array.isArray(item) && item.edit) for (const [pane, e] of Object.entries(item.edit)) {
        const r = BAU.editPane(xml, +pane, e);
        xml = r.card;
        if (r.python) addPy(r.python);
        if (r.program) programs.push(r.program);
        if (r.lists) lists.push(...r.lists);
      }
      return { pi, ci, xml, programs, lists };
    });
  });
  if (plan.length > 50) throw new TnsError('Ein Dokument kann höchstens 50 Probleme haben.');
  // Neue Python-Dateien dürfen keine vorhandenen überschreiben
  // (auch ungesicherte: deren Code liegt in „name.pyt“)
  const names = new Set(d.container.entries.map(e => e.name.toLowerCase().replace(/\.pyt$/, '.py')));
  for (const py of pyFiles.values()) if (py.isNew && names.has(py.name.toLowerCase())) throw new TnsError(`Im Dokument gibt es schon eine Python-Datei „${py.name}“.`);

  // Neues Problem i: Kopf/Variablen vom Problem, aus dem die meisten Seiten stammen (beim Umsortieren
  // innerhalb eines Problems ist das genau das alte Problem). Seiten aus anderen Problemen nehmen ihre
  // Variablen nicht mit – darauf weist die Oberfläche hin.
  // Der Program Editor der TI-Software verlangt Namen, die im ganzen Dokument eindeutig sind: ein neues Programm,
  // dessen Name schon in einem anderen Problem vorkommt, benennt er beim Öffnen um (prog → prog1)
  const progNames = new Set();
  for (const pr of d.problems) {
    for (const m of pr.cards.join('').matchAll(/<pe:name>([^<]*)<\/pe:name>/g)) progNames.add(m[1].toLowerCase());
    for (const m of pr.head.matchAll(/<e t="[67]"[^>]*><n>([^<]*)<\/n>/g)) progNames.add(m[1].toLowerCase());
  }
  const fresh = new Map();
  want.forEach((pages, i) => { for (const p of pages) if (p.pi === null) for (const pr of p.programs) {
    const k = pr.name.toLowerCase();
    if (progNames.has(k)) throw new TnsError(`Ein Programm „${pr.name}“ gibt es im Dokument schon. Neue Programme brauchen einen Namen, der im ganzen Dokument eindeutig ist.`);
    if (fresh.has(k) && fresh.get(k) !== i) throw new TnsError(`Das Programm „${pr.name}“ kommt in zwei Problemen vor. Neue Programme brauchen einen Namen, der im ganzen Dokument eindeutig ist.`);
    fresh.set(k, i);
  } });
  const out = { ...d.container, entries: [] };
  const docEntry = d.container.entries.find(e => e.name === 'Document.xml');
  const newProblems = want.map((pages, i) => {
    const count = new Map(); for (const p of pages) if (p.pi !== null) count.set(p.pi, (count.get(p.pi) || 0) + 1);
    const best = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    // Nur neue Seiten: frischer Problemkopf wie in der TI-Software; Kodierung und Eintrag wie Problem 1
    const base = best ? best[0] : -1;
    const src = best ? d.problems[base] : { ...d.problems[0], head: BAU.problemHead(), tail: BAU.problemTail(), xml: null };
    let head = src.head;
    const progs = new Map();
    for (const p of pages) for (const pr of p.programs) {
      const k = pr.name.toLowerCase();
      if (progs.has(k) && JSON.stringify(progs.get(k)) !== JSON.stringify(pr)) throw new TnsError(`Das Programm „${pr.name}“ kommt in Problem ${i + 1} zweimal vor.`);
      progs.set(k, pr);
    }
    for (const pr of progs.values()) {
      if (pages.some(p => p.pi === null && p.programs.includes(pr)) && new RegExp(`<n>${pr.name}</n>`, 'i').test(head))
        throw new TnsError(`In Problem ${i + 1} gibt es schon eine Variable „${pr.name}“.`);
      head = BAU.setProgram(head, pr.name, pr.params, pr.lines);
    }
    // Benannte Spalten geänderter Tabellen: die Liste im Problem mitändern (sonst zeigt der Rechner die alten Werte)
    const lists = new Map();
    for (const p of pages) for (const l of p.lists) {
      const k = l.name.toLowerCase();
      if (lists.has(k) && lists.get(k).value !== l.value) throw new TnsError(`Die Liste „${l.name}“ kommt in Problem ${i + 1} in zwei Tabellen mit verschiedenen Werten vor.`);
      if (progs.has(k)) throw new TnsError(`„${l.name}“ ist in Problem ${i + 1} schon ein Programm.`);
      lists.set(k, l);
    }
    for (const l of lists.values()) head = BAU.setList(head, l.name, l.value);
    if (plan[i].name !== undefined) {
      const nm = String(plan[i].name).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
      head = /\bpbname="[^"]*"/.test(head) ? head.replace(/\bpbname="[^"]*"/, `pbname="${nm}"`) : nm ? head.replace(/<prob\b/, `<prob pbname="${nm}"`) : head;
    }
    const xml = head + pages.map(p => p.xml).join('') + src.tail;
    const unchanged = src.xml !== null && xml === src.xml && i === base;
    return { i, src, xml, unchanged };
  });

  // Einträge in der alten Reihenfolge, Probleme ersetzt; Document.xml bleibt (bis auf die Anzahl) unverändert
  const others = d.container.entries.filter(e => !/^Problem\d+\.xml$/.test(e.name));
  // Python-Dateien: vorhandene ersetzen (auch die ungesicherte Fassung „….pyt“), neue hinten anhängen
  const pyDone = new Set();
  for (const en of others) {
    if (en === docEntry) {
      out.entries.push(updateDocCount(en, d, newProblems.length));
      for (const np of newProblems) out.entries.push(problemEntry(np));
      continue;
    }
    const k = en.name.toLowerCase(), py = pyFiles.get(k) || pyFiles.get(k.replace(/\.pyt$/, '.py'));
    if (py && /\.pyt?$/.test(k)) { out.entries.push(withData(en, Buffer.from(py.code, 'utf8'))); if (k.endsWith('.py')) pyDone.add(k); }
    else if (newImages.has(en.name)) out.entries.push(en.method === 0 ? storedData(en, newImages.get(en.name)) : withData(en, newImages.get(en.name)));
    else out.entries.push(en);
  }
  for (const [k, py] of pyFiles) if (!pyDone.has(k)) out.entries.push(newEntry(py.name, Buffer.from(py.code, 'utf8')));
  const result = writeContainer(out);

  // Gegenprobe: neu einlesen und mit dem Plan vergleichen
  const check = readDocument(result);
  if (check.problems.length !== newProblems.length) throw new TnsError('Prüfung fehlgeschlagen (Anzahl der Probleme).');
  check.problems.forEach((p, i) => {
    if (p.xml !== newProblems[i].xml) throw new TnsError('Prüfung fehlgeschlagen (Inhalt eines Problems).');
  });
  for (const py of pyFiles.values()) {
    const en = check.container.entries.find(e => e.name === py.name) || check.container.entries.find(e => e.name.toLowerCase() === py.name.toLowerCase());
    if (!en || zlib.inflateRawSync(en.data).toString('utf8') !== py.code) throw new TnsError(`Prüfung fehlgeschlagen (Python-Datei „${py.name}“).`);
  }
  for (const [name, raw] of newImages) {
    const en = check.container.entries.find(e => e.name === name);
    const got = en && (en.method === 8 ? zlib.inflateRawSync(en.data) : en.data);
    if (!got || !got.equals(raw)) throw new TnsError(`Prüfung fehlgeschlagen (Bild „${name}“).`);
  }
  return result;

  function problemEntry(np){
    const name = `Problem${np.i + 1}.xml`;
    if (np.unchanged) return np.src.entry.name === name ? np.src.entry : renameEntry(np.src.entry, name);
    const tixc = encodeTixc(np.xml, np.src.tixcHeader);
    const again = decodeTixc(tixc).xml;
    if (again !== np.xml) throw new TnsError('Prüfung fehlgeschlagen (Kodierung).');
    const data = encryptEntry(tixc, np.src.entry.data.subarray(0, 40));
    const en = renameEntry(np.src.entry, name);
    return { ...en, data, ...sizes(np.src.entry, data, np.src.tixcHeader, np.xml) };
  }
}

// Eintrag mit neuem Inhalt (Deflate, wie die TI-Software Python-Dateien speichert)
function withData(en, raw){
  const data = zlib.deflateRawSync(raw, { level: 9 });
  const local = Buffer.from(en.local), cd = Buffer.from(en.cd);
  local.writeUInt16LE(8, 8); cd.writeUInt16LE(8, 10);
  return { ...en, method: 8, local, cd, data, crc: crc32(raw), usize: raw.length };
}
// Eintrag mit neuem Inhalt, unkomprimiert (wie vorher)
function storedData(en, raw){
  return { ...en, method: 0, data: raw, crc: crc32(raw), usize: raw.length };
}
function dosTime(t = new Date()){
  return { time: (t.getHours() << 11) | (t.getMinutes() << 5) | (t.getSeconds() >> 1), date: ((t.getFullYear() - 1980) << 9) | ((t.getMonth() + 1) << 5) | t.getDate() };
}
function newEntry(name, raw){
  const nb = Buffer.from(name, 'utf8'), { time, date } = dosTime();
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034B50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
  local.writeUInt16LE(time, 10); local.writeUInt16LE(date, 12); local.writeUInt16LE(nb.length, 26);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014B50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(8, 10);
  cd.writeUInt16LE(time, 12); cd.writeUInt16LE(date, 14); cd.writeUInt16LE(nb.length, 28); cd.writeUInt16LE(1, 36); cd.writeUInt32LE(0x20, 38);
  return withData({ name, local: Buffer.concat([local, nb]), cd: Buffer.concat([cd, nb]) }, raw);
}

// Prüfsumme/Größe von Methode-13-Einträgen: TI rechnet über das ausgepackte XML samt Kopfzeile
// (<?xml version="1.0" encoding="UTF-8" ?>), Luna über die gespeicherten Bytes. Dieselbe Regel weiterverwenden.
function fullXml(header, xml){
  const v = /^TIXC0100-(.*)\?>$/.exec(header.toString('latin1'));
  return Buffer.from(`<?xml version="${v ? v[1] : '1.0'}" encoding="UTF-8" ?>` + xml, 'utf8');
}
function sizeRule(en){
  if (en.crc === crc32(en.data) && en.usize === en.data.length) return 'stored';
  const { header, xml } = decodeTixc(decryptEntry(en.data));
  const full = fullXml(header, xml);
  if (en.crc === crc32(full) && en.usize === full.length) return 'xml';
  return 'xml';                                    // unbekannt: so wie TI
}
function sizes(src, data, header, xml){
  if (sizeRule(src) === 'stored') return { crc: crc32(data), usize: data.length };
  const full = fullXml(header, xml);
  return { crc: crc32(full), usize: full.length };
}

function updateDocCount(en, d, count){
  if (count === d.problems.length || !d.docXml) return en;
  const xml = d.docXml.xml;
  if (!/<nps>\d+<\/nps>/.test(xml)) return en;
  const nx = xml.replace(/<nps>\d+<\/nps>/, `<nps>${count}</nps>`);
  const tixc = encodeTixc(nx, d.docXml.header);
  if (decodeTixc(tixc).xml !== nx) throw new TnsError('Prüfung fehlgeschlagen (Dokumentdaten).');
  const data = encryptEntry(tixc, en.data.subarray(0, 40));
  return { ...en, data, ...sizes(en, data, d.docXml.header, nx) };
}

// Nur für Selbsttests: kleines Dokument aus Seiten-XML bauen (nicht für den Rechner gedacht)
function buildForTest(problems){
  const plain = Buffer.alloc(40); plain.write('TIEN0100', 0, 'latin1'); plain.writeUInt32LE(0x400, 8); plain.writeUInt32LE(0x1234, 12);
  crypto.randomBytes(21).copy(plain, 16);
  const c = crypto.createCipheriv(DES3, HEADER_KEY, null); c.setAutoPadding(false);
  const header40 = Buffer.concat([c.update(plain), c.final()]);
  const hdr = Buffer.from('TIXC0100-1.0?>', 'latin1');
  const entry = (name, xml) => {
    const data = encryptEntry(encodeTixc(xml, hdr), header40), nb = Buffer.from(name), full = fullXml(hdr, xml);
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034B50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(13, 8); local.writeUInt16LE(nb.length, 26);
    const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014B50, 0); cd.writeUInt16LE(20, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(13, 10); cd.writeUInt16LE(nb.length, 28);
    return { name, method: 13, crc: crc32(full), usize: full.length, local: Buffer.concat([local, nb]), cd: Buffer.concat([cd, nb]), data };
  };
  const doc = `<doc ver="1.0"><settings><lastview>1</lastview></settings><nps>${problems.length}</nps></doc>`;
  const probs = problems.map((p, i) => entry(`Problem${i + 1}.xml`,
    `<prob xmlns="urn:TI.Problem" ver="1.0" pbname="${p.name || ''}"><sym></sym>` + p.pages.map(t =>
      `<card clay="0" h1="10000" h2="10000" w1="10000" w2="10000"><isDummyCard>0</isDummyCard><flag>0</flag><wdgt xmlns:np="urn:TI.Notepad" type="TI.Notepad" ver="2.0"><np:mFlags>0</np:mFlags><np:value>3</np:value><np:fmtxt>${t}</np:fmtxt></wdgt></card>`).join('') + '</prob>'));
  return writeContainer({ version: '0601', entries: [entry('Document.xml', doc), ...probs], comment: Buffer.alloc(0) });
}

module.exports = { TnsError, readContainer, writeContainer, readDocument, outline, rearrange, decodeTixc, encodeTixc,
  decryptEntry, encryptEntry, crc32, splitProblem, _test: { sizeRule, build: buildForTest } };
