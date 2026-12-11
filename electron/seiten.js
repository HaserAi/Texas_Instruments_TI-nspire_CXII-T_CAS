// Inhalt der Seiten eines .tns-Dokuments für die Dokumentansicht (nur lesen).
//
// Jede Seite (<card>) hat ein Layout (clay, w1/h1 …) und eine oder mehrere Apps (<wdgt type="…">).
// Pro App liefert die Funktion contents() ein kleines, sicheres JSON, das die Oberfläche zeichnet:
//   notes  – formatierter Text mit Mathe-Feldern und Bildern (Notes, Fragen)
//   calc   – Rechnungen des Calculators
//   code   – Python, TI-Basic, Lua
//   table  – Lists & Spreadsheet
//   graph  – Graphs: Fenster und Funktionen
//   label  – alles andere (Geometry, Data & Statistics, Vernier …): Name und Hinweis
// Bilder kommen einmal pro Dokument als data:-URL mit; die Seiten verweisen nur auf den Namen.
'use strict';
const zlib = require('zlib');

const APP = {
  'TI.Notepad': 'Notes', 'TI.Notes': 'Notes', 'TI.Scratchpad': 'Calculator', 'TI.Calculator': 'Calculator',
  'TI.GeoGrapher': 'Graphs', 'TI.Graphs': 'Graphs', 'TI.Geometry': 'Geometry',
  'tabulator': 'Lists & Spreadsheet', 'TI.ListsAndSpreadsheet': 'Lists & Spreadsheet', 'TI.Spreadsheet': 'Lists & Spreadsheet',
  'TI.DataGrapher': 'Data & Statistics', 'TI.DataAndStatistics': 'Data & Statistics', 'TI.DataStatistics': 'Data & Statistics',
  'TI.PythonEditor': 'Python', 'TI.PythonShell': 'PythonShell', 'TI.ProgramEditor': 'Program Editor', 'TI.PrgmEditor': 'Program Editor',
  'TI.Question': 'Question', 'TI.Vernier': 'Vernier DataQuest', 'TI.vstAppC1W': 'Vernier DataQuest', 'TI.ScriptApp': 'ScriptApp',
  'TI.Placeholder': 'Leer'
};
const MAX_CODE = 40000, MAX_IMAGE = 3 * 1024 * 1024, MAX_ROWS = 200, MAX_COLS = 26;

/* ---------- Kleiner XML-Leser ---------- */
const unesc = s => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (m, e) =>
  e === 'lt' ? '<' : e === 'gt' ? '>' : e === 'quot' ? '"' : e === 'apos' ? "'" : e === 'amp' ? '&'
    : String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)));
// Baum aus { t: Tag ohne Namensraum, a: Attribute, k: Kinder (Knoten oder Text) }
function parse(xml){
  const root = { t: '#', a: {}, k: [] }, stack = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*"[^"]*")*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(xml))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) { top.k.push(m[1]); continue; }
    if (m[6] !== undefined) { top.k.push(unesc(m[6])); continue; }
    if (!m[3]) continue;
    const tag = m[3].replace(/^.*:/, '');
    if (m[2]) { if (stack.length > 1) stack.pop().e = re.lastIndex; continue; }
    const a = {};
    for (const x of (m[4] || '').matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) a[x[1]] = unesc(x[2]);
    const n = { t: tag, a, k: [], s: m.index };      // s/e: Stelle im XML (für unverändertes Übernehmen)
    top.k.push(n);
    if (!m[5]) stack.push(n); else n.e = re.lastIndex;
  }
  return root;
}
const kids = (n, t) => n.k.filter(k => typeof k === 'object' && (!t || k.t === t));
const find = (n, t) => { for (const k of n.k) if (typeof k === 'object') { if (k.t === t) return k; const r = find(k, t); if (r) return r; } return null; };
const findAll = (n, t, out = []) => { for (const k of n.k) if (typeof k === 'object') { if (k.t === t) out.push(k); findAll(k, t, out); } return out; };
const text = n => n.k.map(k => typeof k === 'string' ? k : text(k)).join('');
const child = (n, t) => { const c = n && kids(n, t)[0]; return c ? text(c) : ''; };

/* ---------- Formatierter Text (r2dtotree) ---------- */
// Formatliste: id → { b, i, u, s } (fett, kursiv, unterstrichen, Größe)
function formats(tree){
  const out = {};
  for (const e of findAll(tree, 'formatEntry')) {
    const st = +e.a.fst || 0;
    const fc = +e.a.fc;
    out[e.a.entryID ?? e.a.entryIndex] = { b: !!(st & 1), i: !!(st & 2), u: e.a.feun === '1', sub: e.a.fesub === '1', sup: e.a.fesup === '1', s: +e.a.fs || 11,
      c: Number.isFinite(fc) && fc !== 268435199 ? fc : undefined };
  }
  return out;
}
// Mathe-Feld als kleiner Baum: Text oder { k: 'pow' | 'frac' | 'sqrt' | 'root' | 'mat' | 'sub', … }
function math(n){
  const out = [];
  for (const k of n.k) {
    if (typeof k === 'string') continue;                       // Hilfszeichen wie „^(“ stehen nur für die Textfassung da
    if (k.t === 'leaf') { const s = text(k); if (s) out.push(s); continue; }
    if (k.t !== 'node') continue;
    const els = kids(k, 'node').filter(e => e.a.name === '0el');
    const name = k.a.name;
    if (name === '0el') out.push(...math(k));
    else if (name === '0power' && els.length) out.push({ k: 'pow', c: math(els[0]) });
    else if (name === '0subscript' && els.length) out.push({ k: 'sub', c: math(els[0]) });
    else if (name === '0fraction' && els.length >= 2) out.push({ k: 'frac', n: math(els[0]), d: math(els[1]) });
    else if (name === '0sqrt' && els.length) out.push({ k: 'sqrt', c: math(els[0]) });
    else if (name === '0nthroot' && els.length >= 2) out.push({ k: 'root', n: math(els[0]), c: math(els[1]) });
    else if (name === '0matrix' && els.length) {
      const cols = Math.max(1, +k.a.data || 1), rows = [];
      for (let i = 0; i < els.length; i += cols) rows.push(els.slice(i, i + cols).map(math));
      out.push({ k: 'mat', rows });
    } else out.push(text(k).replace(/\s+/g, ' '));             // Listen, Systeme …: als Text
  }
  // Benachbarte Texte zusammenfassen
  return out.reduce((a, x) => { if (typeof x === 'string' && typeof a[a.length - 1] === 'string') a[a.length - 1] += x; else a.push(x); return a; }, []);
}
// Ein Mathe-Feld in Notes: <node name="0el" flags="8"><mbox>…</mbox><node name="0el">…</node></node>
const isMathBox = n => n.t === 'node' && n.a.name === '0el' && kids(n, 'mbox').length > 0;
function mathBox(n){
  const body = kids(n, 'node').find(e => e.a.name === '0el');
  const res = find(n, 'out');
  const outText = res ? kids(res).filter(x => x.t !== 'err').map(text).join('').trim() : '';
  return { m: body ? math(body) : [], out: outText || undefined };
}

function richText(fmtxt, images){
  const xml = fmtxt.includes('<r2dtotree') ? fmtxt : unesc(fmtxt);
  if (!xml.includes('<r2dtotree')) return [{ runs: [{ t: unesc(fmtxt) }] }];   // reiner Text
  const tree = parse(xml), F = formats(tree), paras = [];
  const doc = findAll(tree, 'node').find(n => n.a.name === '1doc') || tree;
  for (const p of kids(doc, 'node')) {
    const para = { runs: [] };
    const walk = n => {
      for (const k of n.k) {
        if (typeof k === 'string') continue;
        if (k.t === 'leaf') {
          if (k.a.name === '1widgetNode') {
            const w = find(k, 'wdgt'), nm = w && child(w, 'name');
            if (nm && images[nm] !== undefined) para.runs.push({ img: nm, w: +k.a.baseWidth || 0, h: +k.a.baseHeight || 0, raw: xml.slice(k.s, k.e) });
            else para.runs.push({ raw: xml.slice(k.s, k.e) });                  // unbekanntes Objekt: beim Bearbeiten mitnehmen
            continue;
          }
          const s = text(k); if (!s) continue;
          if (k.a.name === '1title') para.h = 'title';
          else if (k.a.name === '1subhead') para.h = para.h || 'sub';
          const f = F[k.a.id0] || {}, last = para.runs[para.runs.length - 1];
          const run = { t: s, b: f.b || undefined, i: f.i || undefined, u: f.u || undefined, sup: f.sup || undefined, sub: f.sub || undefined, c: f.c };
          if (last && last.t !== undefined && last.b === run.b && last.i === run.i && last.u === run.u && last.sup === run.sup && last.sub === run.sub && last.c === run.c) last.t += s;
          else para.runs.push(run);
        } else if (isMathBox(k)) para.runs.push({ ...mathBox(k), raw: xml.slice(k.s, k.e) });
        else if (k.t === 'node') walk(k);
      }
    };
    walk(p);
    paras.push(para);
  }
  // Leere Absätze am Ende weglassen
  while (paras.length && !paras[paras.length - 1].runs.some(r => r.img || r.m || (r.t && r.t.trim()))) paras.pop();
  return paras;
}

/* ---------- Apps ---------- */
function notes(w, images){ return { kind: 'notes', paras: richText(child(w, 'fmtxt'), images) }; }
function question(w, images){
  const q = find(w, 'fmtxt') || find(w, 'question');
  return { kind: 'notes', paras: q ? richText(text(q), images) : [] };
}
// Calculator: alle Rechnungen (Eingabe → Ergebnis) der Reihe nach
function calculator(w){
  const lines = [];
  for (const k of w.k) {
    if (typeof k !== 'object') continue;
    const xml = text(k);
    if (!xml.includes('<r2dtotree')) continue;
    const tree = parse(xml);
    for (const n of findAll(tree, 'node').filter(isMathBox)) { const b = mathBox(n); if (b.m.length) lines.push({ in: b.m, out: b.out }); }
    if (!lines.length) {
      const top = findAll(tree, 'node').filter(n => n.a.name === '0el');
      for (const n of top) { const m = math(n); if (m.length && m.some(x => typeof x !== 'string' || x.trim())) { lines.push({ in: m }); break; } }
    }
  }
  return { kind: 'calc', lines };
}
function python(w, entries){
  const nm = find(w, 'name'), name = nm ? text(nm) : '';
  // dirf ≠ 0: ungesicherte Fassung liegt in „….pyt“ (so speichert die TI-Software offene Änderungen)
  const dirty = (child(w, 'dirf') || '0') !== '0';
  const en = (dirty && entries.get(name + 't')) || entries.get(name) || entries.get(name + 't');
  let code = '';
  if (en) { try { code = en.method === 8 ? zlib.inflateRawSync(en.data).toString('utf8') : en.method === 0 ? en.data.toString('utf8') : ''; } catch {} }
  return { kind: 'code', lang: 'python', name, code: cut(code) };
}
const cut = s => s.length > MAX_CODE ? s.slice(0, MAX_CODE) + '\n…' : s;
// Programme und Funktionen stehen in der Variablenliste des Problems (<sym>), die Seite nennt nur den Namen
function program(w, sym){
  // Der Name steht in <pe:data><pe:name> (Tags ohne Namensraum-Präfix)
  const nm = find(w, 'name');
  const name = (nm ? text(nm) : child(w, 'prgmName') || child(w, 'pname') || '').trim();
  const e = sym.find(s => s.name.toLowerCase() === name.toLowerCase()) || (sym.length === 1 ? sym[0] : null);
  if (!e) return { kind: 'code', lang: 'basic', name, code: '' };
  // Programm (Prgm … EndPrgm): Zeilen ohne den Doppelpunkt davor – so zeigt sie der Program Editor, so lassen sie sich bearbeiten
  const m = /^Prgm\n:([\s\S]*?)\n?:?EndPrgm\s*$/.exec(e.code) || (/^Prgm\n:?EndPrgm\s*$/.test(e.code) ? ['', ''] : null);
  if (m) {
    const body = m[1].split('\n').map(l => l.replace(/^:/, '')).join('\n').replace(/\n$/, '');
    return { kind: 'code', lang: 'basic', name: `${e.name}(${e.params})`, prg: { name: e.name, params: e.params, body },
      code: cut(`Define ${e.name}(${e.params})=\nPrgm\n${body ? body + '\n' : ''}EndPrgm`) };
  }
  return { kind: 'code', lang: 'basic', name: `${e.name}(${e.params})`, code: cut(e.code) };
}
function script(w){
  const title = (kids(find(w, 'md') || { k: [] }, 'mde').find(m => m.a.name === 'TITLE') || null);
  const sc = find(w, 'script');
  return { kind: 'code', lang: 'lua', name: title ? text(title) : 'Widget', code: sc ? cut(text(sc)) : '' };
}
function table(w){
  // Nur die Spalten der eigentlichen Tabelle (die Funktionstabelle hat eigene <column>)
  const cols = [], t = find(w, 'table'), head = t && kids(t, 'columns')[0];
  for (const c of (head ? kids(head, 'column') : []).slice(0, MAX_COLS)) {
    const cells = [], locked = [];
    for (const cell of kids(find(c, 'cells') || { k: [] }, 'cell')) {
      const row = +child(cell, 'rowId'); if (!(row >= 1 && row <= MAX_ROWS)) continue;
      const data = child(cell, 'data'), formula = child(cell, 'formula');
      cells[row - 1] = data || formula.replace(/^=/, '');
      if (formula && formula !== '=' + data) locked.push(row - 1);     // echte Formel: nur am Rechner änderbar
    }
    cols.push({ name: child(c, 'globalName'), formula: child(c, 'columnFormula') || (c.a.type === 'formula-column' ? child(c, 'formula') : '') || undefined,
      cells: Array.from(cells, x => x ?? ''), ...(locked.length ? { locked } : {}) });
  }
  return { kind: 'table', cols, rows: Math.max(0, ...cols.map(c => c.cells.length)), ...(w.a.type === 'tabulator' ? { ed: true } : {}) };
}
function graph(w, images){
  const num = s => { const v = parseFloat(String(s).replace(/−/g, '-')); return Number.isFinite(v) ? v : null; };
  const ax = find(w, 'axes_system');
  const win = ax ? { xmin: num(child(ax, 'umin')), xmax: num(child(ax, 'umax')), ymin: num(child(ax, 'vmin')), ymax: num(child(ax, 'vmax')) } : null;
  // Gezeichnete Funktionen: <graph> mit Term, Art (0 = y=f(x)) und Farbe; Beschriftung aus dem zugehörigen Label
  const fns = [], seen = new Set();
  const labels = new Map(findAll(w, 'label').map(l => [child(l, 'par').trim(), child(l, 'chrs').replace(/^(\d+ ){6}/, '').trim()]));
  for (const g of findAll(w, 'graph')) {
    const expr = child(g, 'expr').replace(/−/g, '-').trim();
    if (!expr || seen.has(expr)) continue;
    seen.add(expr);
    const col = +child(g, 'alco') || 0;
    fns.push({ lbl: child(g, 'lbl') || '', text: labels.get(child(g, 'id').trim()) || '', expr, plot: child(g, 'type') === '0' && child(g, 'pref') !== 'x',
      color: col > 0x010000 ? '#' + col.toString(16).padStart(6, '0') : undefined });
  }
  const bg = child(w, 'name');
  return { kind: 'graph', win: win && Object.values(win).every(v => v !== null) ? win : { xmin: -10, xmax: 10, ymin: -6.67, ymax: 6.67 }, fns: fns.slice(0, 12),
    img: bg && images[bg] !== undefined ? bg : undefined };
}

/* ---------- Dokument ---------- */
function symbols(head){
  const sym = find(parse(head + '</prob>'), 'sym');
  if (!sym) return [];
  return kids(sym, 'e').map(e => ({ name: child(e, 'n'), params: child(e, 'p'), code: child(e, 'v').replace(/\r/g, '\n'), type: +e.a.t }))
    .filter(e => e.name && e.code && (e.type === 6 || e.type === 7 || /^(Prgm|Func|Define)/.test(e.code)));
}
function imageData(en){
  try {
    const raw = en.method === 8 ? zlib.inflateRawSync(en.data) : en.method === 0 ? en.data : null;
    if (!raw || raw.length > MAX_IMAGE) return null;
    const type = raw[0] === 0x42 && raw[1] === 0x4d ? 'bmp' : raw[0] === 0x89 ? 'png' : raw[0] === 0xff ? 'jpeg' : 'bmp';
    return `data:image/${type};base64,` + raw.toString('base64');
  } catch { return null; }
}
const LAYOUT = c => ({ clay: +(/\bclay="(\d+)"/.exec(c) || [])[1] || 0, w1: +(/\bw1="(\d+)"/.exec(c) || [])[1] || 10000, h1: +(/\bh1="(\d+)"/.exec(c) || [])[1] || 10000 });

// Liefert { images: { Name: data-URL }, pages: [[Inhalt je Seite] je Problem] }
function contents(d){
  const entries = new Map(d.container.entries.map(e => [e.name, e]));
  const images = {};
  for (const e of d.container.entries) if (/\.(bmp|png|jpe?g)$/i.test(e.name)) images[e.name] = null;
  const used = new Set();
  const pages = d.problems.map(p => {
    let sym = null;
    return p.cards.map(card => {
      const panes = [];
      for (const m of card.matchAll(/<wdgt\b[^>]*\btype="([^"]+)"[\s\S]*?<\/wdgt>|<wdgt\b[^>]*\btype="([^"]+)"[^>]*\/>/g)) {
        const type = m[1] || m[2];
        // Graphs und Geometry sind dieselbe App; Geometry hat ein festes Maßstabsfenster (fsmo = 1)
        const app = type === 'TI.GeoGrapher' && /<gg:fsmo>1<\/gg:fsmo>/.test(m[0]) ? 'Geometry' : APP[type] || type.replace(/^TI\./, '');
        let w;
        try { w = parse(m[0]).k[0]; } catch { w = { k: [] }; }
        let pane;
        try {
          if (app === 'Notes') pane = notes(w, images);
          else if (app === 'Question') pane = question(w, images);
          else if (app === 'Calculator') pane = calculator(w);
          else if (app === 'Python') pane = python(w, entries);
          else if (app === 'Program Editor') pane = program(w, sym || (sym = symbols(p.head)));
          else if (app === 'ScriptApp') pane = script(w);
          else if (app === 'Lists & Spreadsheet') pane = table(w);
          else if (app === 'Graphs') pane = graph(w, images);
          else if (app === 'PythonShell') pane = { kind: 'label', title: 'Python-Shell' };
          else if (app === 'Leer') pane = { kind: 'label', title: 'Leere Seite', note: 'Am Rechner mit menu eine App wählen' };
          else pane = { kind: 'label', title: app };
        } catch (e) { pane = { kind: 'label', title: app, note: 'Inhalt nicht lesbar' }; }
        pane.app = app;
        for (const r of (pane.paras || []).flatMap(x => x.runs)) if (r.img) used.add(r.img);
        if (pane.img) used.add(pane.img);
        panes.push(pane);
      }
      if (!panes.length) panes.push({ kind: 'label', app: 'Leer', title: 'Leere Seite' });
      return { layout: LAYOUT(card), panes };
    });
  });
  for (const nm of used) { const en = entries.get(nm); const url = en && imageData(en); if (url) images[nm] = url; }
  for (const k of Object.keys(images)) if (!images[k]) delete images[k];
  // Seiten, deren Bild fehlt, verweisen nicht ins Leere
  for (const pr of pages) for (const pg of pr) for (const pane of pg.panes) {
    if (pane.img && !images[pane.img]) delete pane.img;
    if (pane.paras) for (const para of pane.paras) for (const r of para.runs) if (r.img && !images[r.img]) delete r.img;   // raw bleibt fürs Bearbeiten
  }
  return { images, pages };
}

module.exports = { contents, _test: { parse, richText, math } };
