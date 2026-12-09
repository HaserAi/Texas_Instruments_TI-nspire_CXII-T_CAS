// Bausteine für neue und geänderte Seiten eines .tns-Dokuments.
//
// Alles, was hier entsteht, folgt Seiten, die die TI-Nspire CX CAS Student Software selbst angelegt hat
// (tools/referenz/Referenz-Seitentypen.tns, daraus electron/vorlagen.json):
//   leere Seite      TI.Placeholder (der Rechner fragt beim Öffnen nach der App)
//   Calculator, Graphs, Geometry, Lists & Spreadsheet, Data & Statistics, Notes: leere Vorlage, neue GUID
//   Notes mit Text   r2dtotree: je Absatz 1para › 1rtline › ein 1word-Blatt je Wort; Formate in formatManager
//   Python           Seite nennt nur den Dateinamen; der Code liegt als eigener Eintrag (Deflate) im Container
//   Programm         Seite mit Program Editor; der Code steht als Variable (<e t="7">) im Kopf des Problems
'use strict';
const crypto = require('crypto');
const VORLAGEN = require('./vorlagen.json');

class BauError extends Error { constructor(m){ super(m); this.code = 'TNS'; } }
const x = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\r/g, '&#13;');
const guid = () => crypto.randomBytes(16).toString('hex').toUpperCase();
const freshGuids = xml => xml.replace(/<(\w+):guid>[0-9A-Fa-f]{32}<\/\1:guid>/g, (_, ns) => `<${ns}:guid>${guid()}</${ns}:guid>`);
const CARD = inner => `<card clay="0" h1="10000" h2="10000" w1="10000" w2="10000"><isDummyCard>0</isDummyCard><flag>0</flag>${inner}</card>`;

/* ---------- Apps einer Seite ---------- */
// Dieselbe Zählung wie beim Anzeigen (seiten.js): Apps der Seite der Reihe nach
const WDGT = /<wdgt\b[^>]*\btype="([^"]+)"[\s\S]*?<\/wdgt>|<wdgt\b[^>]*\btype="([^"]+)"[^>]*\/>/g;
function widgets(card){ return [...card.matchAll(WDGT)].map(m => ({ type: m[1] || m[2], start: m.index, end: m.index + m[0].length, xml: m[0] })); }
function replaceWidget(card, i, xml){
  const w = widgets(card)[i];
  if (!w) throw new BauError('Die Seite hat diesen Bereich nicht mehr.');
  return card.slice(0, w.start) + xml + card.slice(w.end);
}

/* ---------- Notes ---------- */
const DEFAULT_FC = 268435199;
const FMT_DEFAULT = '<formatEntry entryIndex="0" entryID="0" entryRefCnt="2147483647" tc="0" fc="268435199" fs="11" fst="0" cc="0" fest="0" feun="0" fesub="0" fesup="0" fn0="TI-Nspire Sans"></formatEntry>';
const attrOf = (s, n) => (new RegExp(`\\b${n}="([^"]*)"`).exec(s) || [])[1];
const styleKey = r => [r.b ? 1 : 0, r.i ? 1 : 0, r.u ? 1 : 0, r.sub ? 1 : 0, r.sup ? 1 : 0, r.c ?? DEFAULT_FC].join(',');

// paras: [{ runs: [{ t, b, i, u, sub, sup, c } | { raw }] }]  –  raw: unverändertes XML (Mathe-Feld, Bild)
// base: bisheriger r2dtotree-Text (unescaped). Seine Formate bleiben erhalten, weil Mathe-Felder darauf verweisen.
function notesTree(paras, base){
  const entries = [];
  const fm = base && /<formatManager\b[^>]*>([\s\S]*?)<\/formatManager>/.exec(base);
  if (fm) for (const m of fm[1].matchAll(/<formatEntry\b[^>]*>(?:<\/formatEntry>)?/g)) entries.push(m[0].endsWith('</formatEntry>') ? m[0] : m[0] + '</formatEntry>');
  if (!entries.length) entries.push(FMT_DEFAULT);
  const known = new Map(), uses = new Map();
  entries.forEach((e, i) => {
    if ((attrOf(e, 'fn0') || '') !== 'TI-Nspire Sans' || (attrOf(e, 'fs') || '11') !== '11') return;
    const st = +attrOf(e, 'fst') || 0;
    const k = [st & 1, st & 2 ? 1 : 0, attrOf(e, 'feun') === '1' ? 1 : 0, attrOf(e, 'fesub') === '1' ? 1 : 0, attrOf(e, 'fesup') === '1' ? 1 : 0, +attrOf(e, 'fc') || DEFAULT_FC].join(',');
    if (!known.has(k)) known.set(k, +attrOf(e, 'entryID') || i);
  });
  const fmt = r => {
    const k = styleKey(r);
    if (!known.has(k)) {
      const id = entries.length;
      entries.push(`<formatEntry entryIndex="${id}" entryID="${id}" entryRefCnt="0" tc="0" fc="${r.c ?? DEFAULT_FC}" fs="11" fst="${(r.b ? 1 : 0) | (r.i ? 2 : 0)}" cc="0" fest="0" feun="${r.u ? 1 : 0}" fesub="${r.sub ? 1 : 0}" fesup="${r.sup ? 1 : 0}" fn0="TI-Nspire Sans"></formatEntry>`);
      known.set(k, id);
    }
    const id = known.get(k); uses.set(id, (uses.get(id) || 0) + 1);
    return id;
  };
  let cursor = '<cursor index="0"/>';
  const leaf = (s, id) => { const c = cursor; cursor = ''; return `<leaf name="1word" np="1" id0="${id}" pp0="${s.length}"${id ? ' ucf="1"' : ''}>${c}${x(s)}</leaf>`; };
  const body = (paras.length ? paras : [{ runs: [] }]).map(p => {
    let line = '';
    for (const r of p.runs || []) {
      if (r.raw) { line += r.raw; continue; }
      const t = String(r.t || '').replace(/[\r\n\t]/g, ' ');
      if (!t) continue;
      const id = fmt(r);
      for (const w of t.match(/\S+\s*|\s+/g)) line += leaf(w, id);
    }
    if (!line) line = cursor ? `<leaf name="1word" np="1" id0="0" pp0="0">${cursor}</leaf>` : '<leaf name="1word" np="1" id0="0" pp0="0"/>', cursor = '';
    return `<node name="1para"><node name="1rtline">${line}</node></node>`;
  }).join('');
  const fixed = entries.map((e, i) => uses.has(i) && attrOf(e, 'entryRefCnt') !== '2147483647' ? e.replace(/entryRefCnt="\d+"/, `entryRefCnt="${(+attrOf(e, 'entryRefCnt') || 0) + uses.get(i)}"`) : e);
  return `<r2dtotree version="1"><formatManager tableSize="${fixed.length}" capacity="${Math.max(10, fixed.length + 1)}">${fixed.join('')}</formatManager><node name="1doc">${body}</node></r2dtotree>`;
}
function notesWidget(paras, oldWidget){
  if (oldWidget) {
    const m = /<(\w+):fmtxt>([\s\S]*?)<\/\1:fmtxt>/.exec(oldWidget);
    if (!m) throw new BauError('Diese Notes-Seite lässt sich nicht bearbeiten.');
    const base = m[2].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#13;/g, '\r').replace(/&amp;/g, '&');
    return oldWidget.slice(0, m.index) + `<${m[1]}:fmtxt>${x(notesTree(paras, base))}</${m[1]}:fmtxt>` + oldWidget.slice(m.index + m[0].length);
  }
  return `<wdgt xmlns:np="urn:TI.Notepad" type="TI.Notepad" ver="2.0"><np:mFlags>0</np:mFlags><np:value>3</np:value><np:fmtxt>${x(notesTree(paras))}</np:fmtxt></wdgt>`;
}

/* ---------- Python ---------- */
const PY_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,31}\.py$/;
function pyName(n){
  let s = String(n || '').trim();
  if (!/\.py$/i.test(s)) s += '.py';
  s = s.replace(/\.py$/i, '.py');
  if (!PY_NAME.test(s)) throw new BauError(`„${n}“ ist kein gültiger Name für eine Python-Datei. Erlaubt: Buchstaben, Ziffern und _, am Anfang keine Ziffer.`);
  return s;
}
const pythonWidget = name => `<wdgt xmlns:py="urn:TI.PythonEditor" type="TI.PythonEditor" ver="1.0"><py:data><py:name>${x(name)}</py:name><py:dirf>0</py:dirf></py:data><py:mFlags>0</py:mFlags><py:value>10</py:value></wdgt>`;
const pyCode = code => String(code || '').replace(/\r\n?/g, '\n');

/* ---------- TI-Basic-Programm ---------- */
const PRG_NAME = /^[A-Za-z][A-Za-z0-9_]{0,14}$/;
function prgName(n){
  const s = String(n || '').trim();
  if (!PRG_NAME.test(s)) throw new BauError(`„${n}“ ist kein gültiger Programmname. Erlaubt: bis zu 15 Buchstaben, Ziffern und _, am Anfang ein Buchstabe.`);
  return s;
}
const prgParams = p => String(p || '').replace(/\s+/g, '');
const prgLines = code => { const l = String(code || '').replace(/\r\n?/g, '\n').replace(/\s+$/, '').split('\n'); return l.length === 1 && !l[0] ? [] : l; };
// Variable im Problem: Prgm↵:Zeile↵:…↵:EndPrgm (↵ = CR)
const prgValue = lines => ['Prgm', ...lines, 'EndPrgm'].join('\r:');
function programWidget(name, params, lines){
  const F = (i, fst) => `<formatEntry entryIndex="${i}" entryID="${i}" entryRefCnt="1" tc="1" fc="268435199" fs="11" fst="${fst}" cc="0" fest="0" feun="0" fesub="0" fesup="0" fn0="TI-Nspire"></formatEntry>`;
  const t = s => `<leaf name="0text" np="1" id0="0" pp0="${s.length}"${s ? `>${x(s)}</leaf>` : '/>'}`;
  const hidden = '<leaf name="0text" hide="1" np="1" id0="0" pp0="0"/>';
  const head = `<node name="0el" id0="0"><leaf name="0text" readonly="1" np="2" id0="0" pp0="6" id1="1" pp1="${7 + name.length}">Define ${x(name)}</leaf>`
    + `<leaf name="0paren" id0="0" readonly="1" data="0">(</leaf>${t(params)}<leaf name="0paren" id0="0" readonly="1" data="2147483648">)</leaf>`
    + `<leaf name="0text" readonly="1" np="1" id0="0" pp0="1">=</leaf></node>`;
  const body = (lines.length ? lines : ['']).map(l => `<node name="0el" id0="0">${t(l)}</node>`).join('');
  const tree = `<r2dtotree version="1"><formatManager tableSize="2" capacity="10">${F(0, 0)}${F(1, 1)}</formatManager>`
    + `<node name="0el" id0="0">${hidden}<node name="0mlstatement">${head}\\:<node name="0el" id0="0">${hidden}<node name="0prgm" readonly="1">${body}</node>${hidden}</node></node>${hidden}</node></r2dtotree>`;
  const stored = `Define ${name}(${params})=\n` + prgValue(lines);
  return `<wdgt xmlns:pe="urn:TI.ProgramEditor" type="TI.ProgramEditor" ver="1.0"><pe:data><pe:dirty>0</pe:dirty><pe:name>${x(name)}</pe:name><pe:type>Prgm</pe:type>`
    + `<pe:laststoredexpr>${x(stored)}</pe:laststoredexpr><pe:editor>${x(tree)}</pe:editor></pe:data><pe:mFlags>0</pe:mFlags><pe:value>6</pe:value></wdgt>`;
}
// Programm in die Variablenliste <sym> eines Problemkopfs schreiben (gleicher Name: ersetzen, sonst alphabetisch einsortieren)
function setProgram(head, name, params, lines){
  const e = `<e t="7" f="0" c="0"><n>${x(name)}</n><p>${x(params)}</p><v>${x(prgValue(lines))}</v></e>`;
  let m = /<sym>([\s\S]*?)<\/sym>/.exec(head);
  if (!m) {
    if (/<sym\/>/.test(head)) head = head.replace('<sym/>', '<sym></sym>');
    else head = head.replace(/(<prob\b[^>]*>)/, '$1<sym></sym>');
    m = /<sym>([\s\S]*?)<\/sym>/.exec(head);
    if (!m) throw new BauError('Das Problem hat keine Variablenliste.');
  }
  const list = [...m[1].matchAll(/<e\b[^>]*>[\s\S]*?<\/e>/g)].map(y => y[0]);
  const nameOf = s => ((/<n>([^<]*)<\/n>/.exec(s) || [])[1] || '').toLowerCase();
  const key = name.toLowerCase();
  const i = list.findIndex(s => nameOf(s) === key);
  if (i >= 0) list[i] = e;
  else { const j = list.findIndex(s => nameOf(s) > key); list.splice(j < 0 ? list.length : j, 0, e); }
  const start = m.index + 5;
  return head.slice(0, start) + list.join('') + head.slice(start + m[1].length);
}

/* ---------- Neue Seiten ---------- */
const TYPES = ['leer', 'calculator', 'graphs', 'geometry', 'lists', 'data', 'notes', 'python', 'program'];
// Gibt { card, python?: { name, code }, program?: { name, params, lines } } zurück
function newPage(make){
  const type = make && make.type;
  if (!TYPES.includes(type)) throw new BauError('Diese Art von Seite kann die App nicht anlegen.');
  if (type === 'python') { const name = pyName(make.name); return { card: CARD(pythonWidget(name)), python: { name, code: pyCode(make.code) } }; }
  if (type === 'program') {
    const name = prgName(make.name), params = prgParams(make.params), lines = prgLines(make.code);
    return { card: CARD(programWidget(name, params, lines)), program: { name, params, lines } };
  }
  if (type === 'notes' && make.paras) return { card: CARD(notesWidget(make.paras)) };
  return { card: freshGuids(VORLAGEN[type]) };
}
// Änderung einer App auf einer vorhandenen Seite. edit: { kind: 'notes', paras } | { kind: 'python', name, code } | { kind: 'program', name, params, code }
function editPane(card, i, edit){
  const w = widgets(card)[i];
  if (!w) throw new BauError('Die Seite hat diesen Bereich nicht mehr.');
  if (edit.kind === 'notes') {
    if (!/^TI\.(Notepad|Notes)$/.test(w.type)) throw new BauError('Dieser Bereich ist keine Notes-Seite.');
    return { card: replaceWidget(card, i, notesWidget(edit.paras || [], w.xml)) };
  }
  if (edit.kind === 'python') {
    if (w.type !== 'TI.PythonEditor') throw new BauError('Dieser Bereich ist kein Python-Editor.');
    const name = pyName(edit.name), old = (/<\w+:name>([^<]*)<\/\w+:name>/.exec(w.xml) || [])[1] || '';
    // Neuer Name: neue Datei (darf keine vorhandene überschreiben); die alte bleibt im Dokument
    return { card: replaceWidget(card, i, pythonWidget(name)), python: { name, code: pyCode(edit.code), isNew: old.toLowerCase() !== name.toLowerCase() } };
  }
  if (edit.kind === 'program') {
    if (w.type !== 'TI.ProgramEditor') throw new BauError('Dieser Bereich ist kein Program Editor.');
    const name = prgName(edit.name), params = prgParams(edit.params), lines = prgLines(edit.code);
    return { card: replaceWidget(card, i, programWidget(name, params, lines)), program: { name, params, lines } };
  }
  throw new BauError('Diese Änderung wird nicht unterstützt.');
}

module.exports = { BauError, newPage, editPane, setProgram, widgets, problemHead: () => VORLAGEN.problem.head, problemTail: () => VORLAGEN.problem.tail,
  _test: { notesTree, programWidget, prgValue, pyName, prgName } };
