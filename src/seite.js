/* ---------- Seiten zeichnen: eine Seite so, wie sie auf dem Rechner aussieht (318 × 212 Punkte) ----------
   Der Inhalt kommt fertig ausgelesen aus electron/seiten.js. Dieselbe Darstellung dient als große Seitenansicht
   und, verkleinert, als Vorschaubild im Seitenbaum. Nutzt esc() und el() aus index.html. */
'use strict';
const PAGE = (() => {
  const W = 318, H = 212;
  const KW = {
    python: /\b(def|return|if|elif|else|for|while|in|import|from|as|and|or|not|True|False|None|print|input|range|class|try|except|break|continue|pass|lambda|global|with|is)\b/g,
    basic: /\b(Define|Prgm|EndPrgm|Func|EndFunc|Local|If|Then|Else|ElseIf|EndIf|For|EndFor|While|EndWhile|Loop|EndLoop|Return|Disp|Request|RequestStr|Try|Else|EndTry|Cycle|Exit|Text|and|or|not|true|false)\b/g,
    lua: /\b(function|end|local|return|if|then|elseif|else|for|while|do|repeat|until|in|and|or|not|nil|true|false|break)\b/g
  };
  const COMMENT = { python: /#.*$/, basic: /©.*$/, lua: /--.*$/ };

  /* Mathe: Text oder { k: 'pow' | 'sub' | 'frac' | 'sqrt' | 'root' | 'mat' } */
  function math(m){
    return (m || []).map(x => {
      if (typeof x === 'string') return esc(x);
      if (x.k === 'pow') return `<sup>${math(x.c)}</sup>`;
      if (x.k === 'sub') return `<sub>${math(x.c)}</sub>`;
      if (x.k === 'frac') return `<span class="fr"><span>${math(x.n)}</span><span>${math(x.d)}</span></span>`;
      if (x.k === 'sqrt') return `<span class="sq">√<span>${math(x.c)}</span></span>`;
      if (x.k === 'root') return `<span class="sq"><sup class="ix">${math(x.n)}</sup>√<span>${math(x.c)}</span></span>`;
      if (x.k === 'mat') return `<span class="mat" style="grid-template-columns:repeat(${x.rows[0] ? x.rows[0].length : 1},auto)">${x.rows.flat().map(c => `<span>${math(c)}</span>`).join('')}</span>`;
      return '';
    }).join('');
  }

  function notes(p, images){
    const out = (p.paras || []).map(para => {
      const html = para.runs.map(r => {
        if (r.img) return images[r.img] ? `<img data-img="${esc(r.img)}" src="${images[r.img]}" alt="" style="width:${Math.min(r.w || W, W - 8)}px" draggable="false">` : '';
        if (r.m) return `<span class="mbox">${math(r.m)}</span>${r.out ? ` <span class="mout">→ ${esc(r.out)}</span>` : ''}`;
        let t = esc(r.t);
        if (r.b) t = `<b>${t}</b>`;
        if (r.i) t = `<i>${t}</i>`;
        if (r.u) t = `<u>${t}</u>`;
        if (r.sup) t = `<sup>${t}</sup>`;
        if (r.sub) t = `<sub>${t}</sub>`;
        return t;
      }).join('');
      return `<p${para.h ? ` class="${para.h}"` : ''}>${html || '&#8203;'}</p>`;
    }).join('');
    return `<div class="notes">${out}</div>`;
  }
  function calc(p){
    if (!p.lines.length) return '<div class="calc empty"></div>';
    return `<div class="calc">${p.lines.map(l => `<div class="cl"><div class="ci">${math(l.in)}</div>${l.out ? `<div class="co">${esc(l.out)}</div>` : ''}</div>`).join('')}</div>`;
  }
  function hilite(line, lang){
    const cm = COMMENT[lang] && COMMENT[lang].exec(line);
    const code = cm ? line.slice(0, cm.index) : line, rest = cm ? `<span class="k-c">${esc(cm[0])}</span>` : '';
    // Zeichenketten zuerst herauslösen, damit Schlüsselwörter darin nicht gefärbt werden
    const parts = code.split(/("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?)/);
    return parts.map((s, i) => i % 2 ? `<span class="k-s">${esc(s)}</span>`
      : esc(s).replace(KW[lang] || /$^/, '<span class="k-k">$1</span>').replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="k-n">$1</span>')).join('') + rest;
  }
  function code(p, thumb){
    const lines = (p.code || '').replace(/\r\n?/g, '\n').split('\n');
    const shown = thumb ? lines.slice(0, 18) : lines;
    const label = { python: 'Python', basic: 'Programm', lua: 'Widget' }[p.lang] || '';
    return `<div class="code"><div class="ch">${esc(p.name || label)}<span>${label}</span></div>`
      + (p.code ? `<pre>${shown.map(l => hilite(l, p.lang)).join('\n')}</pre>` : '<div class="none">Kein Code gespeichert</div>') + '</div>';
  }
  function table(p, thumb){
    // Wie auf dem Rechner: gefüllte Spalten und dahinter leere, jede gleich breit (gerollt wird in der großen Ansicht)
    const n = thumb ? 4 : Math.min(26, Math.max(5, p.cols.length + 1));
    const cols = Array.from({ length: n }, (_, i) => p.cols[i] || { name: '', cells: [] }), rows = Math.max(p.rows, thumb ? 8 : 12);
    const letter = i => String.fromCharCode(65 + i);
    let h = `<table class="tbl" style="width:${22 + n * 74}px"><thead><tr><th></th>${cols.map((c, i) => `<th>${letter(i)}<small>${esc(c.name || '')}&nbsp;</small></th>`).join('')}</tr></thead><tbody>`;
    for (let r = 0; r < Math.min(rows, thumb ? 9 : 200); r++)
      h += `<tr><th>${r + 1}</th>${cols.map(c => { const v = c.cells[r] ?? ''; return `<td${/^["{]/.test(v) ? ' class="s"' : ''}>${esc(fmtNum(v))}</td>`; }).join('')}</tr>`;
    return h + '</tbody></table>';
  }
  // Zahlen kürzen wie auf dem Rechner (höchstens 6 Stellen)
  function fmtNum(s){
    if (!/^-?\d+\.\d{6,}$/.test(s)) return s;
    return String(+(+s).toPrecision(6));
  }
  function graph(p, images){
    const { xmin, xmax, ymin, ymax } = p.win;
    const X = x => (x - xmin) / (xmax - xmin) * W, Y = y => H - (y - ymin) / (ymax - ymin) * H;
    let s = `<svg class="gr" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">`;
    if (p.img && images[p.img]) s += `<image data-img="${esc(p.img)}" href="${images[p.img]}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none"/>`;
    // Teilstriche: etwa 10 je Achse
    const step = span => { const r = span / 10, e = 10 ** Math.floor(Math.log10(r)); return [1, 2, 5, 10].map(m => m * e).find(v => v >= r); };
    const sx = step(xmax - xmin), sy = step(ymax - ymin);
    if (ymin <= 0 && ymax >= 0) {
      s += `<line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" class="ax"/>`;
      for (let x = Math.ceil(xmin / sx) * sx; x <= xmax; x += sx) s += `<line x1="${X(x)}" x2="${X(x)}" y1="${Y(0) - 2}" y2="${Y(0) + 2}" class="ax"/>`;
    }
    if (xmin <= 0 && xmax >= 0) {
      s += `<line y1="0" y2="${H}" x1="${X(0)}" x2="${X(0)}" class="ax"/>`;
      for (let y = Math.ceil(ymin / sy) * sy; y <= ymax; y += sy) s += `<line y1="${Y(y)}" y2="${Y(y)}" x1="${X(0) - 2}" x2="${X(0) + 2}" class="ax"/>`;
    }
    for (const f of p.fns) {
      const fn = f.plot && compile(f.expr);
      if (!fn) continue;
      let d = '', pen = false;
      for (let i = 0; i <= W; i++) {
        const y = fn(xmin + (xmax - xmin) * i / W), py = Y(y);
        if (!Number.isFinite(py) || py < -H || py > 2 * H) { pen = false; continue; }
        d += (pen ? 'L' : 'M') + i + ' ' + py.toFixed(1); pen = true;
      }
      if (d) s += `<path d="${d}" class="fn" style="stroke:${f.color || '#1c5fb0'}"/>`;
    }
    const n = v => String(+v.toPrecision(3));
    s += `<text x="${W - 3}" y="${Math.min(H - 3, Math.max(10, Y(0) - 4))}" text-anchor="end">${n(xmax)}</text><text x="3" y="${Math.min(H - 3, Math.max(10, Y(0) - 4))}">${n(xmin)}</text>`;
    s += `<text x="${Math.min(W - 3, Math.max(3, X(0) + 4))}" y="10">${n(ymax)}</text><text x="${Math.min(W - 3, Math.max(3, X(0) + 4))}" y="${H - 3}">${n(ymin)}</text></svg>`;
    const f = p.fns.length ? `<div class="fns">${p.fns.map(f => `<div style="color:${f.color || '#1c5fb0'}">${esc(f.text || (f.lbl ? f.lbl + (/\(/.test(f.lbl) ? '' : '(x)') + '=' : 'y=') + f.expr)}</div>`).join('')}</div>` : '';
    return `<div class="graph">${s}${f}</div>`;
  }
  /* Kleiner Term-Leser für Funktionen wie 2*x, x^2-3x+1, sin(x)/x, √(x): gibt f(x) zurück oder null */
  const FN = { sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, sinh: Math.sinh, cosh: Math.cosh,
    tanh: Math.tanh, sqrt: Math.sqrt, '√': Math.sqrt, ln: Math.log, log: Math.log10, abs: Math.abs, exp: Math.exp, floor: Math.floor, ceiling: Math.ceil, round: Math.round };
  function compile(src){
    const toks = String(src).replace(/\s+/g, '').replace(/−/g, '-').replace(/·|×/g, '*').match(/\d*\.?\d+(?:[Ee][-+]?\d+)?|[a-zA-Zπ√]+|[-+*/^()]|./g) || [];
    let i = 0;
    const peek = () => toks[i], next = () => toks[i++];
    const startsFactor = t => t !== undefined && (/^[\d.]/.test(t) || /^[a-zA-Zπ√]/.test(t) || t === '(');
    function expr(){ let a = term(); while (peek() === '+' || peek() === '-') { const o = next(), b = term(), l = a; a = o === '+' ? x => l(x) + b(x) : x => l(x) - b(x); } return a; }
    function term(){
      let a = unary();
      for (;;) {
        if (peek() === '*' || peek() === '/') { const o = next(), b = unary(), l = a; a = o === '*' ? x => l(x) * b(x) : x => l(x) / b(x); }
        else if (startsFactor(peek())) { const b = power(), l = a; a = x => l(x) * b(x); }   // 2x, 3(x+1)
        else return a;
      }
    }
    function unary(){ if (peek() === '-') { next(); const a = unary(); return x => -a(x); } if (peek() === '+') { next(); return unary(); } return power(); }
    function power(){ const a = atom(); if (peek() === '^') { next(); const b = unary(); return x => Math.pow(a(x), b(x)); } return a; }
    function atom(){
      const t = next();
      if (t === undefined) throw 0;
      if (/^[\d.]/.test(t)) { const v = parseFloat(t); return () => v; }
      if (t === '(') { const a = expr(); if (next() !== ')') throw 0; return a; }
      if (t === 'x') return x => x;
      if (t === 'π' || t === 'pi') return () => Math.PI;
      if (t === 'e') return () => Math.E;
      if (FN[t] || t === '√') { const f = FN[t]; const a = peek() === '(' ? atom() : power(); return x => f(a(x)); }
      // „xx“ oder „2πx“ als Produkt einzelner Buchstaben
      if (/^[xπe]+$/.test(t)) return x => [...t].reduce((v, c) => v * (c === 'x' ? x : c === 'π' ? Math.PI : Math.E), 1);
      throw 0;
    }
    try { const f = expr(); if (i < toks.length) return null; f(1); return f; } catch { return null; }
  }
  function label(p){
    return `<div class="lbl">${appBadge(p.app)}<b>${esc(p.title || p.app)}</b>${p.app !== 'Leer' ? `<small>${esc(p.note || 'Wird auf dem Rechner dargestellt')}</small>` : ''}</div>`;
  }
  function pane(p, images, thumb){
    switch (p.kind) {
      case 'notes': return notes(p, images);
      case 'calc': return calc(p);
      case 'code': return code(p, thumb);
      case 'table': return table(p, thumb);
      case 'graph': return graph(p, images);
      default: return label(p);
    }
  }
  // Aufteilung der Seite: 0 = eine App, 1 = nebeneinander, 2 = untereinander, sonst Raster
  function layout(c){
    const n = c.panes.length, L = c.layout || {};
    if (n === 1) return { cls: 'l1', style: '' };
    if (L.clay === 1 && n === 2) return { cls: 'lh', style: `grid-template-columns:${L.w1 / 100}% 1fr` };
    if (L.clay === 2 && n === 2) return { cls: 'lv', style: `grid-template-rows:${L.h1 / 100}% 1fr` };
    if (n === 2) return { cls: 'lh', style: 'grid-template-columns:1fr 1fr' };
    return { cls: 'lg', style: 'grid-template-columns:1fr 1fr' };
  }

  // Liefert das Element einer Seite in Originalgröße (318 × 212); verkleinert wird außen per CSS
  function render(content, images, thumb){
    const c = content || { panes: [{ kind: 'label', app: 'Leer', title: 'Leere Seite' }] };
    const L = layout(c);
    const d = el('div', 'pg ' + L.cls);
    if (L.style) d.style.cssText = L.style;
    d.innerHTML = c.panes.map((p, i) => `<div class="pp${c.panes.length === 3 && i === 0 ? ' tall' : ''}">${pane(p, images || {}, thumb)}</div>`).join('');
    return d;
  }
  return { render, W, H, compile, math };
})();
