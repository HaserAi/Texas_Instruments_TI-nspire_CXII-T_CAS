/* ---------- Dokumentansicht: Seiten ansehen, Seiten und Probleme eines .tns-Dokuments ordnen ----------
   Links der Seitenbaum mit Vorschaubildern (wie in der TI-Nspire Software), rechts die gewählte Seite in
   Rechnergröße. Nutzt die Hilfen aus index.html ($, el, esc, api, toast, error, dialog, kl, S, IS_MAC, load,
   updateToolbar) und PAGE aus seite.js. Gespeichert wird erst mit „Sichern“; vorher legt die App eine Sicherung
   des Originals an. */
'use strict';
const SORT = (() => {
  const view = $('#sorter'), body = $('#srtbody'), list = $('#srtlist'), info = $('#srtinfo');
  const APPS = {
    'Calculator': ['×÷', '#6b6f9e'], 'Graphs': ['ƒ', '#2f8fe0'], 'Geometry': ['△', '#2b5cab'],
    'Lists & Spreadsheet': ['▦', '#0f9c8c'], 'Data & Statistics': ['▮▮', '#c23a98'], 'Notes': ['≡', '#ec8424'],
    'Python': ['Py', '#3a76b8'], 'PythonShell': ['>>>', '#3a76b8'], 'Program Editor': ['{ }', '#7a7f87'],
    'Question': ['?', '#8e5bd0'], 'Vernier DataQuest': ['◔', '#6ea728'], 'ScriptApp': ['Lua', '#7a7f87'], 'Leer': ['·', '#a1a1a6']
  };
  const APP_NAME = { PythonShell: 'Python-Shell', ScriptApp: 'Widget', Leer: 'Leere Seite' };
  const appName = a => APP_NAME[a] || a;
  const pv = { stage: $('#pgstage'), dev: $('#pgdev'), scr: $('#pgscr'), tab: $('#pgtab'), doc: $('#pgdoc'), app: $('#pgapp'), pos: $('#pgpos'), zoom: $('#pgzoom') };
  let images = {}, cur = null, shown = null;
  // Ersetzte Bilder: imgEdits = { Eintragsname: ID }, imgStore = ID → data-URL (im Verlauf stehen nur die IDs)
  let origImages = {}, imgEdits = {};
  const imgStore = new Map();
  const thumbs = new Map();                           // Seiten-ID → fertiges Vorschaubild

  let open = false, doc = null, probs = [], sel = new Set(), anchor = null, hist = [], pos = -1, saved = '', busy = false;
  let drag = null, nextId = 1;

  /* ---------- Zustand ---------- */
  // probs: [{ id, name, orig, pages: [{ id: "p:c", src: [p, c], apps, text }] }]
  function fromDoc(d){
    doc = d;
    probs = d.problems.map((p, i) => ({ id: nextId++, name: /^Problem \d+$/.test(p.name) ? '' : p.name, orig: i,
      pages: p.pages.map((g, j) => ({ id: i + ':' + j, src: [i, j], apps: g.apps, text: g.text, content: g.content })) }));
    origImages = d.images || {}; imgEdits = {}; imgStore.clear(); images = { ...origImages }; thumbs.clear(); shown = null;
    sel.clear(); anchor = null; cur = probs[0] && probs[0].pages[0] ? probs[0].pages[0].id : null;
    hist = []; pos = -1; snapshot(); saved = planKey();
  }
  // Seite im Plan: unverändert [p, c]; geändert { src, edit }; neu { make }
  const planPage = g => g.make ? { make: g.make } : g.edit ? { src: g.src, edit: g.edit } : g.src;
  const plan = () => probs.filter(p => p.pages.length).map(p => ({ name: p.name.trim(), pages: p.pages.map(planPage) }));
  const planKey = () => JSON.stringify([plan(), imgEdits]);
  function applyImages(){
    images = { ...origImages };
    for (const [n, id] of Object.entries(imgEdits)) images[n] = imgStore.get(id);
    thumbs.clear(); shown = null;
  }
  const dirty = () => !!doc && planKey() !== saved;
  const allPages = () => probs.flatMap(p => p.pages);
  const pageById = id => { for (const p of probs) { const i = p.pages.findIndex(g => g.id === id); if (i >= 0) return { p, i, g: p.pages[i] }; } return null; };
  // Aus welchem alten Problem ein neues Problem Kopf und Variablen bekommt: das, aus dem die meisten Seiten stammen
  function baseOf(p){
    const n = new Map(); for (const g of p.pages) if (g.src) n.set(g.src[0], (n.get(g.src[0]) || 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? p.orig;
  }
  const origName = i => (doc.problems[i] && !/^Problem \d+$/.test(doc.problems[i].name)) ? `„${doc.problems[i].name}“` : `Problem ${i + 1}`;

  /* ---------- Rückgängig ---------- */
  function snapshot(){
    hist = hist.slice(0, pos + 1);
    hist.push(JSON.stringify({ p: probs.map(p => ({ ...p, pages: p.pages.map(g => g.id) })), i: imgEdits }));
    if (hist.length > 200) hist.shift();
    pos = hist.length - 1;
  }
  function restore(k){
    const map = new Map(allPagesEver.map(g => [g.id, g]));
    const h = JSON.parse(hist[k]);
    probs = h.p.map(p => ({ ...p, pages: p.pages.map(id => map.get(id)) }));
    if (JSON.stringify(h.i) !== JSON.stringify(imgEdits)) { imgEdits = h.i; applyImages(); }
    pos = k;
    for (const id of [...sel]) if (!pageById(id)) sel.delete(id);
    render();
  }
  let allPagesEver = [];
  function change(fn){ fn(); snapshot(); render(); }
  const undo = () => { if (pos > 0) restore(pos - 1); };
  const redo = () => { if (pos < hist.length - 1) restore(pos + 1); };

  /* ---------- Öffnen, Schließen, Sichern ---------- */
  async function show(path){
    if (open && doc && doc.path === path) return;
    if (open && !await askSave()) return;
    setBusy('Lese das Dokument …');
    open = true; document.body.classList.add('srt'); view.hidden = false; updateToolbar();
    closeEditor();
    list.replaceChildren(); pv.scr.replaceChildren(); $('#srttitle').textContent = base(path); $('#srtwhere').textContent = '';
    try {
      const d = await api('docOpen', { path });
      allPagesEver = [];
      fromDoc(d);
      allPagesEver = allPages();
      render();
    } catch (e) { open = false; hideView(); setBusy(''); return error(e); }
    setBusy('');
    body.focus({ preventScroll: true });
  }
  function hideView(){ document.body.classList.remove('srt'); view.hidden = true; updateToolbar(); }
  async function hide(){
    if (!open || busy) return;
    if (editing && !endEdit(true)) return;
    if (!await askSave()) return;
    if (doc) api('docClose', { token: doc.token }).catch(() => {});
    open = false; doc = null; probs = []; images = {}; thumbs.clear(); pv.scr.replaceChildren(); shown = null; hideView(); load(true);
  }
  // true: weiter (gesichert oder verworfen), false: abbrechen
  async function askSave(){
    if (!dirty()) return true;
    const r = await dialog({ title: 'Änderungen sichern?', html: `Die Änderungen an „${esc(doc.name)}“ sind noch nicht gesichert.`,
      buttons: [{ label: 'Nicht sichern', value: 'drop' }, { label: 'Abbrechen', value: false }, { label: 'Sichern', value: 'save', primary: true }] });
    if (r === 'drop') return true;
    if (r === 'save') return save(false);
    return false;
  }
  async function save(asCopy){
    if (!doc || busy) return false;
    if (editing && !endEdit(true)) return false;
    if (!asCopy && !dirty()) { toast('Keine Änderungen zu sichern.'); return true; }
    const pl = plan();
    if (!pl.length) { await error(new Error('Ein Dokument braucht mindestens eine Seite.')); return false; }
    const empty = probs.filter(p => !p.pages.length).length;
    setBusy(asCopy ? 'Sichere eine Kopie …' : doc.onCalc ? 'Sichere auf dem Rechner …' : 'Sichere …');
    try {
      const imgs = Object.fromEntries(Object.entries(imgEdits).map(([n, id]) => [n, imgStore.get(id).split(',')[1]]));
      const r = await api('docSave', { token: doc.token, path: doc.path, plan: pl, images: imgs, asCopy });
      const where = r.onCalc ? ' auf dem Rechner' : '';
      fromDoc(r); allPagesEver = allPages(); render();
      toast(asCopy ? `Kopie „${r.name}“${where} gesichert.` : `„${r.name}“${where} gesichert. Das Original liegt unter „Sicherungen“.`);
      if (empty) setTimeout(() => toast(plural(empty, 'leeres Problem wurde', 'leere Probleme wurden') + ' weggelassen.'), 2700);
      return true;
    } catch (e) { await error(e); return false; }
    finally { setBusy(''); }
  }
  function setBusy(text){
    busy = !!text;
    $('#srtbusy').hidden = !text; $('#srtbusy span').textContent = text || '';
    buttons();
  }
  // Während des Bearbeitens gelten nur Sichern, Zurück und die Knöpfe des Eingabefelds
  const EDIT_OFF = ['srtundo', 'srtredo', 'srtins', 'srtedit', 'srtdel', 'srtnew'];
  function buttons(){
    view.querySelectorAll('#sorthdr button').forEach(b => { if (b.id !== 'srtback') b.disabled = busy || (!!editing && EDIT_OFF.includes(b.id)) || (b.dataset.need && !need(b.dataset.need)); });
  }
  const need = what => what === 'undo' ? pos > 0 : what === 'redo' ? pos < hist.length - 1 : what === 'save' ? dirty() : what === 'sel' ? sel.size > 0
    : what === 'edit' ? firstEditable(pageById(cur)?.g) >= 0 : what === 'calc' ? !!doc && calcReady() : true;

  /* ---------- Anzeige ---------- */
  function badge(a){ const [g, c] = APPS[a] || [a.slice(0, 2), '#7a7f87']; return `<span class="app" style="background:${c}" title="${esc(appName(a))}">${esc(g)}</span>`; }
  window.appBadge = badge;
  function thumb(g){
    let t = thumbs.get(g.id);
    if (!t) { t = el('div', 'thumb'); t.appendChild(PAGE.render(g.content, images, true)); thumbs.set(g.id, t); }
    return t;
  }
  function render(){
    if (!doc) return;
    $('#srttitle').textContent = doc.name;
    $('#srtwhere').textContent = doc.onCalc ? 'auf dem Rechner' : 'auf dem Computer';
    const keepScroll = body.scrollTop;
    list.replaceChildren();
    probs.forEach((p, pi) => {
      const sec = el('section', 'prb'); sec.dataset.pid = p.id;
      const b = baseOf(p);
      sec.innerHTML = `<div class="phd" draggable="true" title="Ziehen, um das Problem zu verschieben"><span class="grip">⋮⋮</span>
        <span class="pname" title="Klicken zum Umbenennen">${esc(p.name || 'Problem ' + (pi + 1))}</span>
        <span class="pcount">${p.pages.length}</span>
        <button class="pdel" title="Problem mit allen Seiten entfernen" aria-label="Problem entfernen">×</button></div><div class="pgrid"></div>`;
      const grid = sec.querySelector('.pgrid');
      if (!p.pages.length) grid.appendChild(el('div', 'pempty', 'Seiten hierher ziehen'));
      p.pages.forEach((g, gi) => {
        const t = el('div', 'tile' + (sel.has(g.id) ? ' sel' : '') + (g.id === cur ? ' cur' : ''));
        t.draggable = true; t.dataset.id = g.id; t.tabIndex = -1;
        const guest = !!g.src && g.src[0] !== b;
        const moved = !g.src || !!g.edit || g.src[0] !== pi || g.src[1] !== gi;
        t.title = (g.src ? `Vorher Seite ${g.src[0] + 1}.${g.src[1] + 1}` : 'Neue Seite') + (g.edit ? ' · geändert' : '') + (g.src || g.edit ? '' : '')
          + (guest ? `\nStammt aus ${origName(g.src[0])}: ihre Variablen bleiben dort.` : '');
        const tag = !g.src ? '<span class="newp">neu</span>' : g.edit ? '<span class="newp">geändert</span>' : '';
        t.innerHTML = `<div class="tf">${g.apps.map(badge).join('')}<span>${esc(g.apps.map(appName).join(' + '))}</span>${tag}${guest ? '<span class="guest">⚠ Variablen</span>' : ''}<span class="tn${moved ? ' mv' : ''}">${pi + 1}.${gi + 1}</span></div>`;
        t.prepend(thumb(g));
        grid.appendChild(t);
      });
      list.appendChild(sec);
    });
    const zone = el('div', '', '+ Neues Problem <small>– klicken oder Seiten hierher ziehen</small>'); zone.id = 'srtnewzone';
    list.appendChild(zone);
    body.scrollTop = keepScroll;
    renderInfo();
    showPage();
  }

  /* ---------- Große Seitenansicht ---------- */
  function showPage(){
    if (!pageById(cur)) { const first = allPages()[0]; cur = first ? first.id : null; }
    list.querySelectorAll('.tile.cur').forEach(t => t.classList.toggle('cur', t.dataset.id === cur));
    list.querySelector(`.tile[data-id="${cur}"]`)?.classList.add('cur');
    const at = pageById(cur);
    if (!at) { pv.scr.replaceChildren(); pv.tab.textContent = ''; pv.app.textContent = ''; pv.pos.textContent = 'Keine Seiten'; return; }
    const pi = probs.indexOf(at.p), order = allPages();
    pv.tab.textContent = `${pi + 1}.${at.i + 1}`;
    pv.doc.textContent = doc.name.replace(/\.tns$/i, '');
    pv.app.textContent = at.g.apps.map(appName).join(' + ');
    pv.pos.textContent = `Seite ${order.indexOf(at.g) + 1} von ${order.length}` + (at.p.name ? ` · ${at.p.name}` : ` · Problem ${pi + 1}`);
    $('#pgprev').disabled = order[0] === at.g; $('#pgnext').disabled = order[order.length - 1] === at.g;
    if (shown !== at.g) {
      pv.scr.replaceChildren(PAGE.render(at.g.content, images, false)); shown = at.g;
      pv.scr.querySelectorAll('.pp').forEach((pp, i) => { if (editable(at.g.content.panes[i])) { pp.classList.add('ed'); pp.dataset.i = i; pp.title = 'Doppelklick zum Bearbeiten'; } });
      pv.scr.querySelectorAll('img[data-img]').forEach(im => { im.title = 'Doppelklick: Bild ersetzen'; });
    }
  }
  function goPage(dir){
    const order = allPages().map(g => g.id), i = order.indexOf(cur) + dir;
    if (i < 0 || i >= order.length) return;
    cur = anchor = order[i]; sel = new Set([cur]); updateSel();
    list.querySelector(`.tile[data-id="${cur}"]`)?.scrollIntoView({ block: 'nearest' });
  }
  // Seite an den Platz anpassen oder feste Vergrößerung (dann wird gerollt)
  function fit(){
    const z = pv.zoom.value;
    let k = +z;
    if (z === 'fit') { const r = pv.stage.getBoundingClientRect(); k = Math.max(.6, Math.min((r.width - 40) / PAGE.W, (r.height - 40) / (PAGE.H + 24))); }
    pv.dev.style.zoom = k;
    pv.stage.classList.toggle('fixed', z !== 'fit');
  }
  new ResizeObserver(fit).observe(pv.stage);
  pv.zoom.addEventListener('change', () => { fit(); body.focus({ preventScroll: true }); });
  $('#pgprev').addEventListener('click', () => goPage(-1));
  $('#pgnext').addEventListener('click', () => goPage(1));
  function renderInfo(){
    const n = allPages().length, guests = probs.reduce((k, p) => { const b = baseOf(p); return k + p.pages.filter(g => g.src && g.src[0] !== b).length; }, 0);
    const parts = [`${plural(probs.filter(p => p.pages.length).length, 'Problem', 'Probleme')} · ${plural(n, 'Seite', 'Seiten')}`];
    if (sel.size) parts.push(`${sel.size} ausgewählt`);
    parts.push(dirty() ? '<b>Nicht gesichert</b>' : 'Gesichert');
    let html = parts.map(x => `<span>${x}</span>`).join('');
    if (doc.onCalc) html += '<span>Ist das Dokument auf dem Rechner geöffnet, dort vorher schließen.</span>';
    if (guests) html += `<span class="warn">⚠ ${plural(guests, 'Seite stammt', 'Seiten stammen')} aus einem anderen Problem. Variablen wandern nicht mit – Rechnungen darauf eventuell neu ausführen.</span>`;
    info.innerHTML = html;
    setBusy(busy ? $('#srtbusy span').textContent : '');
  }
  function updateSel(){
    if (anchor && sel.has(anchor)) cur = anchor;
    else if (sel.size === 1) cur = [...sel][0];
    list.querySelectorAll('.tile').forEach(t => t.classList.toggle('sel', sel.has(t.dataset.id)));
    renderInfo();
    showPage();
  }

  /* ---------- Bearbeiten ---------- */
  // Ausgewählte Seiten (in Dokumentreihenfolge) an Stelle idx von Problem pid setzen
  function movePages(ids, pid, idx){
    const set = new Set(ids), moving = allPages().filter(g => set.has(g.id));
    if (!moving.length) return;
    const target = probs.find(p => p.id === pid); if (!target) return;
    // Index um die Seiten verringern, die vor idx im Zielproblem stehen und mitwandern
    const before = target.pages.slice(0, idx).filter(g => set.has(g.id)).length;
    change(() => {
      for (const p of probs) p.pages = p.pages.filter(g => !set.has(g.id));
      target.pages.splice(Math.max(0, idx - before), 0, ...moving);
    });
    sel = new Set(ids);
    updateSel();
  }
  function newProblem(ids){
    const p = { id: nextId++, name: '', orig: null, pages: [] };
    change(() => { probs.push(p); });
    if (ids && ids.length) movePages(ids, p.id, 0);
    list.querySelector(`[data-pid="${p.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return p;
  }
  function removePages(ids){
    if (!ids.length) return;
    const set = new Set(ids);
    change(() => { for (const p of probs) p.pages = p.pages.filter(g => !set.has(g.id)); });
    sel.clear(); updateSel();
    toast(`${plural(ids.length, 'Seite', 'Seiten')} entfernt – mit ${kl('⌘Z')} rückgängig machen.`);
  }
  function removeProblem(pid){
    const p = probs.find(x => x.id === pid); if (!p) return;
    change(() => { probs = probs.filter(x => x !== p); });
    for (const g of p.pages) sel.delete(g.id);
    updateSel();
    toast(`Problem mit ${plural(p.pages.length, 'Seite', 'Seiten')} entfernt – mit ${kl('⌘Z')} rückgängig machen.`);
  }
  function moveProblem(pid, idx){
    const i = probs.findIndex(p => p.id === pid); if (i < 0) return;
    if (idx === i || idx === i + 1) return;
    change(() => { const [p] = probs.splice(i, 1); probs.splice(idx > i ? idx - 1 : idx, 0, p); });
  }
  // Mit ⌥ und den Pfeiltasten: Auswahl um eine Stelle verschieben (auch über Problemgrenzen)
  function nudge(dir){
    if (!sel.size) return;
    const ids = allPages().filter(g => sel.has(g.id)).map(g => g.id);
    const first = pageById(ids[0]), last = pageById(ids[ids.length - 1]);
    const pi = probs.indexOf(dir < 0 ? first.p : last.p);
    if (dir < 0) {
      if (first.i > 0) return movePages(ids, first.p.id, first.i - 1);
      if (pi > 0) return movePages(ids, probs[pi - 1].id, probs[pi - 1].pages.length);
    } else {
      const after = last.i + 2;
      if (last.i < last.p.pages.length - 1) return movePages(ids, last.p.id, after);
      if (pi < probs.length - 1) return movePages(ids, probs[pi + 1].id, 0);
    }
  }
  function rename(pid){
    const sec = list.querySelector(`[data-pid="${pid}"]`), p = probs.find(x => x.id === pid);
    if (!sec || !p) return;
    const span = sec.querySelector('.pname'), inp = el('input', 'pin');
    inp.value = p.name; inp.placeholder = 'Problem ' + (probs.indexOf(p) + 1); inp.maxLength = 60; inp.spellcheck = false;
    span.replaceWith(inp); inp.focus(); inp.select();
    sec.querySelector('.phd').draggable = false;
    let done = false;
    const finish = ok => {
      if (done) return; done = true;
      const v = inp.value.replace(/\s+/g, ' ').trim();
      if (ok && v !== p.name) change(() => { p.name = v; }); else render();
      body.focus({ preventScroll: true });
    };
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
    inp.addEventListener('blur', () => finish(true));
    inp.addEventListener('mousedown', e => e.stopPropagation());
  }

  /* ---------- Einfügen ---------- */
  const MAKE_APP = { leer: 'Leer', calculator: 'Calculator', graphs: 'Graphs', geometry: 'Geometry', lists: 'Lists & Spreadsheet',
    data: 'Data & Statistics', notes: 'Notes', python: 'Python', program: 'Program Editor' };
  const prgShow = (n, p, b) => `Define ${n}(${p})=\nPrgm\n${b ? b + '\n' : ''}EndPrgm`;
  // Inhalt einer neuen Seite für Vorschau und große Ansicht (so legt sie die TI-Software leer an)
  function newContent(m){
    const pane = {
      leer: { kind: 'label', title: 'Leere Seite' },
      calculator: { kind: 'calc', lines: [] },
      graphs: { kind: 'graph', win: { xmin: -10, xmax: 10, ymin: -6.67, ymax: 6.67 }, fns: [] },
      geometry: { kind: 'label', title: 'Geometry' },
      lists: { kind: 'table', ed: true, cols: Array.from({ length: 26 }, (_, i) => (m.cols || [])[i] ? { name: m.cols[i].name, cells: m.cols[i].cells.map(shownCell) } : { name: '', cells: [] }), rows: 0 },
      data: { kind: 'label', title: 'Data & Statistics' },
      notes: { kind: 'notes', paras: m.paras || [] },
      python: { kind: 'code', lang: 'python', name: m.name, code: m.code || '' },
      program: { kind: 'code', lang: 'basic', name: `${m.name}(${m.params || ''})`, prg: { name: m.name, params: m.params || '', body: m.code || '' }, code: prgShow(m.name, m.params || '', m.code || '') }
    }[m.type];
    return { layout: { clay: 0, w1: 10000, h1: 10000 }, panes: [{ ...pane, app: MAKE_APP[m.type] }] };
  }
  function newPageObj(make){
    const g = { id: 'n' + nextId++, src: null, make, apps: [MAKE_APP[make.type]], text: '', content: newContent(make) };
    allPagesEver.push(g);
    return g;
  }
  function selectPage(id){
    cur = anchor = id; sel = new Set([id]); updateSel();
    list.querySelector(`.tile[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' });
  }
  function insertPage(make){
    if (busy || editing) return;
    const at = pageById(cur);
    const p = at ? at.p : probs.find(x => x.pages.length) || probs[probs.length - 1];
    if (p && p.pages.length >= 50) return error(new Error('Ein Problem hat höchstens 50 Seiten. Lege ein neues Problem an.'));
    const g = newPageObj(make);
    change(() => {
      if (p) p.pages.splice(at ? at.i + 1 : p.pages.length, 0, g);
      else probs.push({ id: nextId++, name: '', orig: null, pages: [g] });
    });
    selectPage(g.id);
    if (['notes', 'python', 'program', 'lists'].includes(make.type)) startEdit(g, 0);
  }
  function insertProblem(){
    if (busy || editing) return;
    if (probs.filter(p => p.pages.length).length >= 50) return error(new Error('Ein Dokument hat höchstens 50 Probleme.'));
    const at = pageById(cur), idx = at ? probs.indexOf(at.p) + 1 : probs.length;
    const g = newPageObj({ type: 'leer' });
    change(() => { probs.splice(idx, 0, { id: nextId++, name: '', orig: null, pages: [g] }); });
    selectPage(g.id);
  }
  // Namen, die im Dokument schon vergeben sind – für Python-Dateien wie für Programme dokumentweit
  // (der Program Editor der TI-Software benennt sonst ein neues Programm beim Öffnen um)
  function usedNames(kind){
    const out = new Set();
    // auch Seiten des gesicherten Dokuments, die gerade entfernt sind: beim Sichern zählen sie noch
    const pages = [...probs.flatMap(p => p.pages), ...doc.problems.flatMap(p => p.pages)];
    for (const g of pages) for (const pane of g.content.panes)
      if (kind === 'python' && pane.app === 'Python' && pane.name) out.add(pane.name.toLowerCase());
      else if (kind === 'program' && pane.prg) out.add(pane.prg.name.toLowerCase());
    if (kind === 'python') for (const n of doc.pyFiles || []) out.add(n.toLowerCase());
    return out;
  }
  async function askName(kind){
    const used = usedNames(kind);
    let n = 1; const base = kind === 'python' ? 'programm' : 'prog';
    while (used.has(kind === 'python' ? `${base}${n}.py` : `${base}${n}`)) n++;
    const py = kind === 'python';
    const pr = dialog({ title: py ? 'Neues Python-Programm' : 'Neues TI-Basic-Programm',
      html: `<label class="fld">Name<input id="nmname" value="${py ? base + n : base + n}" maxlength="${py ? 32 : 15}" spellcheck="false" autocomplete="off">${py ? '<span>.py</span>' : ''}</label>`
        + (py ? '' : '<label class="fld">Parameter<input id="nmpar" placeholder="z. B. a,b (leer lassen: keine)" spellcheck="false" autocomplete="off"></label>')
        + `<p class="hint">${py ? 'Buchstaben, Ziffern und _, am Anfang keine Ziffer.' : 'Bis zu 15 Zeichen: Buchstaben, Ziffern und _, am Anfang ein Buchstabe. Der Name muss im ganzen Dokument neu sein.'}</p>`,
      buttons: [{ label: 'Abbrechen', value: false }, { label: 'Anlegen', value: true, primary: true }] });
    const nm = document.querySelector('.modal #nmname'), par = document.querySelector('.modal #nmpar');
    for (const i of [nm, par]) if (i) i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); document.querySelector('.modal .pri').click(); } });
    nm.focus(); nm.select();
    if (!await pr) return null;
    const name = nm.value.trim().replace(/\.py$/i, ''), params = par ? par.value.replace(/\s+/g, '') : '';
    if (py ? !/^[A-Za-z_][A-Za-z0-9_]{0,31}$/.test(name) : !/^[A-Za-z][A-Za-z0-9_]{0,14}$/.test(name)) { await error(new Error(`„${name}“ ist als Name nicht erlaubt.`)); return askName(kind); }
    if (params && !/^[A-Za-z][A-Za-z0-9_]*(,[A-Za-z][A-Za-z0-9_]*)*$/.test(params)) { await error(new Error('Parameter bitte als Namen mit Komma dazwischen angeben, z. B. a,b')); return askName(kind); }
    const full = py ? name + '.py' : name;
    if (used.has(full.toLowerCase())) { await error(new Error(`„${full}“ gibt es im Dokument schon.`)); return askName(kind); }
    return py ? { type: 'python', name: full, code: '' } : { type: 'program', name, params, code: '' };
  }
  function insertMenu(){
    if (!open || busy || editing) return;
    const r = $('#srtins').getBoundingClientRect();
    const item = (label, type) => ({ label, run: () => insertPage({ type }) });
    const ti = { off: true, key: 'nur TI-Software' };
    sortMenu([{ label: 'Problem', run: insertProblem }, { label: 'Seite (leer)', key: 'App am Rechner wählen', run: () => insertPage({ type: 'leer' }) }, '-',
      item('Calculator', 'calculator'), item('Graphs', 'graphs'), item('Geometry', 'geometry'), item('Lists & Spreadsheet', 'lists'),
      item('Data & Statistics', 'data'), item('Notes', 'notes'), '-',
      { label: 'Program Editor …', run: async () => { const m = await askName('program'); if (m) insertPage(m); } },
      { label: 'Python …', run: async () => { const m = await askName('python'); if (m) insertPage(m); } }, '-',
      { label: 'Vernier DataQuest', ...ti }, { label: 'Widget', ...ti }, { label: 'Bild', ...ti }, { label: 'Script Editor', ...ti }], r.left, r.bottom + 4);
  }

  /* ---------- Bearbeiten: Notes, Python, Programme ---------- */
  const ed = { view: $('#srtview'), box: $('#pgedit'), title: $('#edtitle'), tools: $('#edtools'), body: $('#edbody'), hint: $('#edhint') };
  let editing = null;                                // { g, i, kind, value(), start }
  const editable = p => !!p && ((p.kind === 'notes' && p.app === 'Notes') || (p.kind === 'code' && p.app === 'Python') || (p.kind === 'code' && p.app === 'Program Editor' && !!p.prg)
    || (p.kind === 'table' && p.ed));
  const firstEditable = g => g ? g.content.panes.findIndex(editable) : -1;
  function startEdit(g, i){
    if (!g || busy || i < 0) return;
    const pane = g.content.panes[i];
    if (!editable(pane)) return toast('Diese Seite lässt sich hier nicht bearbeiten – dafür „Am Rechner öffnen“.');
    if (editing) closeEditor();
    const at = pageById(g.id), nr = `${probs.indexOf(at.p) + 1}.${at.i + 1}`;
    ed.tools.replaceChildren(); ed.body.replaceChildren(); ed.hint.textContent = '';
    let value;
    if (pane.kind === 'notes') {
      ed.title.textContent = `Notes · Seite ${nr}`;
      value = notesEditor(pane);
      ed.hint.textContent = 'Mathe-Felder und Bilder (umrandet) bleiben erhalten; ändern lassen sie sich am Rechner.';
    } else if (pane.kind === 'table') {
      ed.title.textContent = `Lists & Spreadsheet · Seite ${nr}`;
      value = tableEditor(pane);
      ed.hint.textContent = 'Zahlen (z. B. 3,5 oder −2) oder Text. Eine Spalte mit Namen ist auf dem Rechner eine Liste und darf keine Lücken haben. Graue Zellen enthalten Formeln – die ändert man am Rechner. Einfügen aus Excel/Numbers geht mit ⌘V.';
    } else if (pane.prg) {
      ed.title.textContent = `Programm · Seite ${nr}`;
      value = programEditor(pane);
      ed.hint.textContent = 'Eine Anweisung pro Zeile, wie im Program Editor. Ob alles stimmt, prüft der Rechner beim Ausführen (oder dort mit „Syntax prüfen & speichern“).';
    } else {
      ed.title.textContent = `${pane.name || 'Python'} · Seite ${nr}`;
      value = codeEditor(pane.code || '', 'python');
      ed.hint.textContent = 'Einrücken mit Tab (2 Leerzeichen). Module des Rechners: math, random, time, ti_plotlib, ti_system, ti_draw …';
    }
    editing = { g, i, pane, value, start: JSON.stringify(value()) };
    ed.view.classList.add('editing'); ed.box.hidden = false;
    buttons();
    ed.body.querySelector('[contenteditable],textarea,.edtab td:not(.lock) input')?.focus();
  }
  function closeEditor(){
    editing = null;
    ed.view.classList.remove('editing'); ed.box.hidden = true; ed.body.replaceChildren(); ed.tools.replaceChildren();
    buttons();
  }
  // Übernehmen (ok) oder verwerfen. false: Eingabe ungültig, Feld bleibt offen
  function endEdit(ok){
    if (!editing) return true;
    const { g, i, pane, value, start } = editing;
    const v = value();
    if (ok && v.error) { toast(v.error); return false; }
    closeEditor();
    if (ok && JSON.stringify(v) !== start) applyEdit(g, i, pane, v);
    else showPage();
    body.focus({ preventScroll: true });
    return true;
  }
  function applyEdit(g, i, pane, v){
    const content = JSON.parse(JSON.stringify(g.content)), np = content.panes[i];
    let edit;
    if (pane.kind === 'notes') { np.paras = v.paras; edit = { kind: 'notes', paras: v.paras }; }
    else if (pane.kind === 'table') {
      // Anzeige wie beim Lesen: Text in Anführungszeichen, Minus als „−“
      np.cols = pane.cols.map((c, ci) => { const n = v.cols[ci]; return !n ? c : { ...c, name: n.name, cells: n.cells.map((x, r) => (c.locked || []).includes(r) || x === c.cells[r] ? c.cells[r] : shownCell(x)) }; });
      np.rows = Math.max(0, ...np.cols.map(c => c.cells.length));
      edit = { kind: 'table', cols: v.cols };
    } else if (pane.prg) {
      np.prg = { ...pane.prg, params: v.params, body: v.code }; np.name = `${pane.prg.name}(${v.params})`; np.code = prgShow(pane.prg.name, v.params, v.code);
      edit = { kind: 'program', name: pane.prg.name, params: v.params, code: v.code };
    } else { np.code = v.code; edit = { kind: 'python', name: pane.name, code: v.code }; }
    // Tabellen: nur geänderte Spalten werden geschickt – mit einer früheren Änderung derselben Seite zusammenführen
    if (edit.kind === 'table') {
      const prev = g.make ? g.make.cols : g.edit && g.edit[i] && g.edit[i].cols;
      if (prev) edit.cols = Array.from({ length: Math.max(prev.length, edit.cols.length) }, (_, c) => edit.cols[c] ?? prev[c] ?? null);
    }
    const ng = { ...g, id: 'e' + nextId++, content };
    if (g.make) ng.make = { ...g.make, ...(edit.kind === 'notes' ? { paras: edit.paras } : edit.kind === 'table' ? { cols: edit.cols } : { code: edit.code, params: edit.params }) };
    else ng.edit = { ...(g.edit || {}), [i]: edit };
    allPagesEver.push(ng);
    const at = pageById(g.id); if (!at) return;
    change(() => { at.p.pages[at.i] = ng; });
    selectPage(ng.id);
  }
  ed.box.addEventListener('keydown', e => {
    e.stopPropagation();                             // Tasten gehören dem Eingabefeld, nicht der Seitenliste
    const m = IS_MAC ? e.metaKey : e.ctrlKey;
    if (e.key === 'Escape') { e.preventDefault(); endEdit(false); }
    else if (m && e.key === 'Enter') { e.preventDefault(); endEdit(true); }
    else if (m && e.key.toLowerCase() === 's') { e.preventDefault(); if (endEdit(true)) save(e.shiftKey); }
  });
  $('#edok').addEventListener('click', () => endEdit(true));
  $('#edcancel').addEventListener('click', () => endEdit(false));

  function codeEditor(text, lang){
    const ta = el('textarea', 'edcode'); ta.spellcheck = false; ta.value = text; ta.setAttribute('autocapitalize', 'off'); ta.setAttribute('autocorrect', 'off');
    ta.addEventListener('keydown', e => {
      if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        const a = ta.selectionStart, b = ta.selectionEnd, v = ta.value, ls = v.lastIndexOf('\n', a - 1) + 1;
        if (a === b && !e.shiftKey) ta.setRangeText('  ', a, b, 'end');
        else {                                       // Zeilen ein- oder ausrücken
          const le = v.indexOf('\n', b - (b > a && v[b - 1] === '\n' ? 1 : 0)), end = le < 0 ? v.length : le;
          const block = v.slice(ls, end).split('\n').map(l => e.shiftKey ? l.replace(/^ {1,2}/, '') : '  ' + l).join('\n');
          ta.setRangeText(block, ls, end, 'select');
        }
      } else if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
        // Einrückung der Zeile übernehmen, nach „:“ (Python) eine Stufe mehr
        e.preventDefault();
        const a = ta.selectionStart, ls = ta.value.lastIndexOf('\n', a - 1) + 1, line = ta.value.slice(ls, a);
        const ind = /^ */.exec(line)[0] + (lang === 'python' && /:\s*$/.test(line) ? '  ' : '');
        ta.setRangeText('\n' + ind, a, ta.selectionEnd, 'end');
      }
    });
    ed.body.appendChild(ta);
    return () => ({ code: ta.value.replace(/\r\n?/g, '\n') });
  }
  // Zellwert, wie er nach dem Speichern angezeigt wird
  function shownCell(v){
    const t = String(v ?? '').trim(); if (!t) return '';
    const n = t.replace(/[−–]/g, '-').replace(/,/g, '.');
    return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(n) ? n.replace(/^\+/, '').replace(/^-/, '−') : `"${t.replace(/^"(.*)"$/s, '$1')}"`;
  }
  // Im Eingabefeld: Text ohne Anführungszeichen, außer er sähe sonst wie eine Zahl aus
  function editCell(v){
    const m = /^"(.*)"$/s.exec(v || '');
    if (!m) return (v || '').replace(/−/g, '-');
    return /^[+-−]?(\d+[.,]?\d*|[.,]\d+)$/.test(m[1]) ? v : m[1];
  }
  const trim = a => { const b = a.slice(); while (b.length && !b[b.length - 1]) b.pop(); return b; };
  function tableEditor(pane){
    const NAME = /^[A-Za-z][A-Za-z0-9_]{0,15}$/;
    const cols = pane.cols.slice(0, 26), letter = i => String.fromCharCode(65 + i);
    const used = Math.max(0, ...cols.map((c, i) => c.cells.some(Boolean) || c.name || c.formula ? i + 1 : 0));
    const nCols = Math.min(cols.length, Math.max(used + 2, 5));
    let nRows = Math.min(200, Math.max(pane.rows + 5, 15));
    const wrap = el('div', 'edtab'), tbl = el('table');
    wrap.appendChild(tbl); ed.body.appendChild(wrap);
    const names = [], grid = [];                      // grid[c][r] = <input>
    const head = el('thead'), hr = el('tr'), nr = el('tr', 'nm');
    hr.appendChild(el('th')); nr.appendChild(el('th', '', 'Name'));
    for (let c = 0; c < nCols; c++) {
      const col = cols[c];
      hr.appendChild(el('th', '', letter(c)));
      const th = el('th'), inp = el('input');
      inp.value = col.name || ''; inp.spellcheck = false; inp.placeholder = '–'; inp.dataset.c = c; inp.dataset.r = -1;
      if (col.formula) { inp.readOnly = true; inp.title = 'Spaltenformel: ' + col.formula + ' – am Rechner änderbar'; th.classList.add('lock'); }
      else inp.title = 'Name der Spalte = Name der Liste auf dem Rechner (leer lassen: keine Liste)';
      th.appendChild(inp); nr.appendChild(th); names.push(inp);
    }
    head.append(hr, nr); tbl.appendChild(head);
    const body = el('tbody'); tbl.appendChild(body);
    for (let c = 0; c < nCols; c++) grid.push([]);
    function addRows(to){
      for (let r = body.children.length; r < to; r++) {
        const tr = el('tr'); tr.appendChild(el('th', '', String(r + 1)));
        for (let c = 0; c < nCols; c++) {
          const col = cols[c], td = el('td'), inp = el('input');
          inp.spellcheck = false; inp.dataset.c = c; inp.dataset.r = r;
          inp.value = editCell(col.cells[r]);
          if (col.formula || (col.locked || []).includes(r)) { inp.readOnly = true; td.classList.add('lock'); inp.title = 'Formel – am Rechner änderbar'; }
          td.appendChild(inp); tr.appendChild(td); grid[c][r] = inp;
        }
        body.appendChild(tr);
      }
    }
    addRows(nRows);
    const more = el('button', 'edmore', '+ 10 Zeilen');
    more.addEventListener('click', () => { nRows = Math.min(200, nRows + 10); addRows(nRows); more.hidden = nRows >= 200; });
    ed.tools.appendChild(more);
    const at = (c, r) => r < 0 ? names[c] : grid[c] && grid[c][r];
    wrap.addEventListener('keydown', e => {
      const t = e.target; if (t.tagName !== 'INPUT' || e.metaKey || e.ctrlKey) return;
      const c = +t.dataset.c, r = +t.dataset.r;
      const go = (dc, dr) => { const n = at(c + dc, r + dr); if (n) { e.preventDefault(); n.focus(); n.select(); } };
      if (e.key === 'Enter') go(0, e.shiftKey ? -1 : 1);
      else if (e.key === 'ArrowDown') { if (r + 1 >= nRows && nRows < 200) { nRows++; addRows(nRows); } go(0, 1); }
      else if (e.key === 'ArrowUp') go(0, -1);
      else if (e.key === 'ArrowLeft' && t.selectionStart === 0 && t.selectionEnd === 0) go(-1, 0);
      else if (e.key === 'ArrowRight' && t.selectionStart === t.value.length) go(1, 0);
    });
    // Mehrere Zellen aus einer Tabellenkalkulation einfügen (Tab = nächste Spalte, Zeilenumbruch = nächste Zeile)
    wrap.addEventListener('paste', e => {
      const t = e.target; if (t.tagName !== 'INPUT') return;
      const txt = e.clipboardData.getData('text'); if (!/[\t\n]/.test(txt.trim())) return;
      e.preventDefault();
      const c0 = +t.dataset.c, r0 = Math.max(0, +t.dataset.r);
      const lines = txt.replace(/\r/g, '').replace(/\n$/, '').split('\n');
      if (r0 + lines.length > nRows) { nRows = Math.min(200, r0 + lines.length); addRows(nRows); }
      lines.forEach((line, dr) => line.split('\t').forEach((v, dc) => { const n = at(c0 + dc, r0 + dr); if (n && !n.readOnly) n.value = v.trim(); }));
    });
    return () => {
      const out = [], seen = new Set();
      for (let c = 0; c < nCols; c++) {
        const col = cols[c];
        const name = names[c].value.trim();
        if (col.formula) { out.push(null); continue; }
        // Unveränderte Zellen gehen genau so zurück, wie sie gelesen wurden (die App schreibt sie dann unverändert)
        const cells = grid[c].map((i, r) => (col.locked || []).includes(r) || (col.cells[r] && i.value === editCell(col.cells[r])) ? col.cells[r] : i.value.trim());
        while (cells.length && !cells[cells.length - 1]) cells.pop();
        if (name) {
          if (!NAME.test(name)) return { error: `„${name}“ geht nicht als Spaltenname: bis zu 16 Zeichen, Buchstaben, Ziffern und _, am Anfang ein Buchstabe.` };
          if (seen.has(name.toLowerCase())) return { error: `Der Spaltenname „${name}“ kommt zweimal vor.` };
          seen.add(name.toLowerCase());
          if (cells.some(v => !v)) return { error: `Die Spalte „${name}“ hat leere Zellen zwischen den Werten. Eine benannte Spalte ist eine Liste und darf keine Lücken haben.` };
        }
        const bad = cells.find(v => /^=/.test(v));
        if (bad) return { error: 'Formeln (mit „=“ am Anfang) bitte am Rechner eingeben – hier gehen nur Zahlen und Text.' };
        out.push({ name, cells });
      }
      // Spalten ohne Änderung bleiben ganz unberührt (null)
      cols.forEach((col, c) => { if (c >= nCols || col.formula || (out[c].name === (col.name || '') && JSON.stringify(out[c].cells) === JSON.stringify(trim(col.cells)))) out[c] = null; });
      return { cols: out };
    };
  }
  /* ---------- Reiter „Seiten | Hilfsmittel“ ---------- */
  const hilfBox = $('#srthilf');
  hilfBox.appendChild(HILF.palette({ target: HILF.lastIn($('#pgedit')),
    empty: 'Erst eine Seite bearbeiten (Doppelklick auf Notes, Python, Programm oder Tabelle) – dann fügt ein Klick hier dort ein.' }));
  function srtTab(t){
    for (const b of $('#srttabs').children) b.classList.toggle('on', b.dataset.t === t);
    body.hidden = t !== 'seiten'; hilfBox.hidden = t !== 'hilf';
  }
  $('#srttabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) srtTab(b.dataset.t); });
  $('#srttabs').addEventListener('mousedown', e => e.preventDefault());

  /* ---------- Bild ersetzen ---------- */
  // Das neue Bild bekommt Größe und Format des alten (JPEG, PNG oder BMP); es wird eingepasst, der Rand bleibt weiß.
  const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Das Bild lässt sich nicht lesen.')); i.src = src; });
  function pickImage(){
    return new Promise(ok => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/bmp,image/gif,image/webp,image/heic';
      inp.addEventListener('change', () => ok(inp.files[0] || null));
      inp.addEventListener('cancel', () => ok(null));
      inp.click();
    });
  }
  function bmpUrl(ctx, w, h){
    const px = ctx.getImageData(0, 0, w, h).data, row = (w * 3 + 3) & ~3, size = 54 + row * h;
    const b = new Uint8Array(size), v = new DataView(b.buffer);
    b[0] = 0x42; b[1] = 0x4D; v.setUint32(2, size, true); v.setUint32(10, 54, true); v.setUint32(14, 40, true);
    v.setInt32(18, w, true); v.setInt32(22, h, true); v.setUint16(26, 1, true); v.setUint16(28, 24, true); v.setUint32(34, row * h, true);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const s = ((h - 1 - y) * w + x) * 4, d = 54 + y * row + x * 3;
      b[d] = px[s + 2]; b[d + 1] = px[s + 1]; b[d + 2] = px[s];
    }
    let bin = ''; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
    return 'data:image/bmp;base64,' + btoa(bin);
  }
  async function replaceImage(name){
    if (busy || editing || !images[name]) return;
    const file = await pickImage(); if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      const old = await loadImg(images[name]), neu = await loadImg(url);
      const w = old.naturalWidth, h = old.naturalHeight, type = (/^data:image\/(\w+)/.exec(images[name]) || [])[1] || 'jpeg';
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
      const k = Math.min(w / neu.naturalWidth, h / neu.naturalHeight), dw = Math.round(neu.naturalWidth * k), dh = Math.round(neu.naturalHeight * k);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(neu, Math.round((w - dw) / 2), Math.round((h - dh) / 2), dw, dh);
      const data = type === 'png' ? cv.toDataURL('image/png') : type === 'bmp' ? bmpUrl(ctx, w, h) : cv.toDataURL('image/jpeg', 0.9);
      if (data.length > 4 * 1024 * 1024) throw new Error('Das Bild ist zu groß.');
      const id = 'i' + nextId++; imgStore.set(id, data);
      change(() => { imgEdits = { ...imgEdits, [name]: id }; applyImages(); });
      toast(`Bild ersetzt (${w} × ${h} Punkte wie vorher). Mit „Sichern“ übernehmen.`);
    } catch (e) { error(e); }
    finally { URL.revokeObjectURL(url); }
  }
  pv.scr.addEventListener('dblclick', e => {
    const im = e.target.closest('[data-img]');
    if (im) { e.stopPropagation(); e.preventDefault(); replaceImage(im.dataset.img || im.getAttribute('data-img')); }
  }, true);

  function programEditor(pane){
    const { name, params } = pane.prg;
    const lab = el('label', '', 'Parameter'), inp = el('input'); inp.value = params; inp.spellcheck = false; inp.placeholder = 'keine';
    lab.appendChild(inp); ed.tools.appendChild(lab);
    const top = el('div', 'fix'), bottom = el('div', 'fix', 'EndPrgm');
    const head = () => { top.textContent = `Define ${name}(${inp.value.replace(/\s+/g, '')})=\nPrgm`; };
    inp.addEventListener('input', head); head();
    ed.body.appendChild(top);
    const code = codeEditor(pane.prg.body, 'basic');
    ed.body.appendChild(bottom);
    return () => {
      const p = inp.value.replace(/\s+/g, '');
      if (p && !/^[A-Za-z][A-Za-z0-9_]*(,[A-Za-z][A-Za-z0-9_]*)*$/.test(p)) return { error: 'Parameter bitte als Namen mit Komma dazwischen angeben, z. B. a,b', params: p };
      return { params: p, code: code().code.replace(/\s+$/, '') };
    };
  }
  function notesEditor(pane){
    const objs = [];
    const run = r => {
      if (r.raw !== undefined || r.m || r.img) {
        objs.push(r);
        const inner = r.img && images[r.img] ? `<img src="${images[r.img]}" alt="">` : r.m ? PAGE.math(r.m) : '▢';
        return `<span class="edobj" contenteditable="false" data-o="${objs.length - 1}" title="${r.img ? 'Bild' : 'Mathe-Feld'} – am Rechner änderbar">${inner}</span>`;
      }
      let t = esc(r.t || '');
      if (r.c !== undefined) t = `<span data-c="${r.c}">${t}</span>`;
      if (r.sub) t = `<sub>${t}</sub>`;
      if (r.sup) t = `<sup>${t}</sup>`;
      if (r.u) t = `<u>${t}</u>`;
      if (r.i) t = `<i>${t}</i>`;
      if (r.b) t = `<b>${t}</b>`;
      return t;
    };
    const box = el('div', 'ednotes'); box.contentEditable = 'true'; box.spellcheck = false;
    box.innerHTML = (pane.paras.length ? pane.paras : [{ runs: [] }]).map(p => `<div>${p.runs.map(run).join('') || '<br>'}</div>`).join('');
    ed.body.appendChild(box);
    try { document.execCommand('styleWithCSS', false, false); document.execCommand('defaultParagraphSeparator', false, 'div'); } catch {}
    // Nur reiner Text beim Einfügen
    box.addEventListener('paste', e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
    box.addEventListener('drop', e => e.preventDefault());
    const btns = [['bold', 'B', 'Fett (⌘B)'], ['italic', 'I', 'Kursiv (⌘I)'], ['underline', 'U', 'Unterstrichen (⌘U)'], ['superscript', 'x²', 'Hochgestellt'], ['subscript', 'x₂', 'Tiefgestellt']];
    for (const [cmd, label, tip] of btns) {
      const b = el('button', '', label); b.title = kl(tip); b.dataset.cmd = cmd;
      if (cmd === 'bold') b.style.fontWeight = '800'; if (cmd === 'italic') b.style.fontStyle = 'italic'; if (cmd === 'underline') b.style.textDecoration = 'underline';
      b.addEventListener('mousedown', e => { e.preventDefault(); document.execCommand(cmd); state(); });
      ed.tools.appendChild(b);
    }
    const state = () => { for (const b of ed.tools.querySelectorAll('button')) { let on = false; try { on = document.queryCommandState(b.dataset.cmd); } catch {} b.classList.toggle('on', on); } };
    box.addEventListener('keyup', state); box.addEventListener('mouseup', state);
    box.addEventListener('keydown', e => {
      const m = IS_MAC ? e.metaKey : e.ctrlKey;
      if (m && ['b', 'i', 'u'].includes(e.key.toLowerCase())) { e.preventDefault(); document.execCommand({ b: 'bold', i: 'italic', u: 'underline' }[e.key.toLowerCase()]); state(); }
    });
    return () => ({ paras: readNotes(box, objs) });
  }
  // Inhalt des Eingabefelds → Absätze mit Läufen { t, b, i, u, sup, sub, c } bzw. unveränderten Objekten
  function readNotes(box, objs){
    const paras = [[]];
    let fresh = true;                                // letzter Absatz ist frisch angefangen (noch leer)
    const end = () => { paras.push([]); fresh = true; };
    const add = r => { paras[paras.length - 1].push(r); fresh = false; };
    const walk = (n, st) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) { const t = c.data.replace(/\u200b/g, '').replace(/\u00a0/g, ' '); if (t) add({ t, ...st }); continue; }
        if (c.nodeType !== 1) continue;
        if (c.dataset.o !== undefined) { add(objs[+c.dataset.o]); continue; }
        if (c.tagName === 'BR') { end(); continue; }
        const s2 = { ...st }, tg = c.tagName;
        if (tg === 'B' || tg === 'STRONG' || +c.style.fontWeight >= 600 || c.style.fontWeight === 'bold') s2.b = true;
        if (tg === 'I' || tg === 'EM' || c.style.fontStyle === 'italic') s2.i = true;
        if (tg === 'U' || /underline/.test(c.style.textDecoration)) s2.u = true;
        if (tg === 'SUP') { s2.sup = true; delete s2.sub; }
        if (tg === 'SUB') { s2.sub = true; delete s2.sup; }
        if (c.dataset.c !== undefined) s2.c = +c.dataset.c;
        const block = tg === 'DIV' || tg === 'P';
        if (block && !fresh) end();
        walk(c, s2);
        if (block && !fresh) end();
      }
    };
    walk(box, {});
    while (paras.length > 1 && !paras[paras.length - 1].length) paras.pop();
    return paras.map(runs => ({ runs }));
  }

  /* ---------- Am Rechner öffnen ---------- */
  async function openOnCalc(){
    if (!open || busy || !doc) return;
    if (editing && !endEdit(true)) return;
    if (!calcReady()) return error(new Error('Kein Rechner verbunden. Schließe ihn per USB an und entsperre ihn.'));
    if (dirty()) {
      const r = await dialog({ title: 'Erst sichern?', html: 'Auf den Rechner kommt die gesicherte Fassung. Die Änderungen jetzt sichern?',
        buttons: [{ label: 'Abbrechen', value: false }, { label: 'Ohne Änderungen', value: 'as' }, { label: 'Sichern', value: 'save', primary: true }] });
      if (!r) return;
      if (r === 'save' && !await save(false)) return;
    }
    let where = doc.path;
    if (!doc.onCalc) {
      setBusy('Schicke das Dokument auf den Rechner …');
      try { [where] = await api('copy', { paths: [doc.path], dest: S.calc.root.path }); }
      catch (e) { setBusy(''); return error(e); }
      setBusy('');
    }
    const name = base(where).replace(/\.tns$/i, '');
    open = false; doc && api('docClose', { token: doc.token }).catch(() => {});
    doc = null; probs = []; images = {}; thumbs.clear(); pv.scr.replaceChildren(); shown = null; hideView();
    openControl();
    toast(`„${name}“ liegt auf dem Rechner. Dort öffnen: Home → Meine Dateien.`);
  }

  /* ---------- Maus: Auswahl, Kontextmenü ---------- */
  list.addEventListener('mousedown', e => {
    const t = e.target.closest('.tile');
    if (!t) { if (!e.target.closest('.phd') && e.button === 0) { sel.clear(); updateSel(); } return; }
    body.focus({ preventScroll: true });
    const id = t.dataset.id, order = allPages().map(g => g.id);
    if (e.button === 2) { if (!sel.has(id)) { sel = new Set([id]); anchor = id; updateSel(); } return; }
    if (e.shiftKey && anchor && order.includes(anchor)) {
      const a = order.indexOf(anchor), b = order.indexOf(id);
      if (!(e.metaKey || e.ctrlKey)) sel.clear();
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) sel.add(order[i]);
    } else if (e.metaKey || e.ctrlKey) { sel.has(id) ? sel.delete(id) : sel.add(id); anchor = id; }
    else if (!sel.has(id)) { sel = new Set([id]); anchor = id; }
    updateSel();
  });
  list.addEventListener('click', e => {
    const t = e.target.closest('.tile');
    if (t && !e.shiftKey && !e.metaKey && !e.ctrlKey && sel.size > 1 && !drag) { sel = new Set([t.dataset.id]); anchor = t.dataset.id; updateSel(); }
    const sec = e.target.closest('.prb');
    if (e.target.closest('.pname') && sec) rename(+sec.dataset.pid);
    if (e.target.closest('.pdel') && sec) removeProblem(+sec.dataset.pid);
    if (e.target.closest('#srtnewzone')) newProblem();
  });
  function sortMenu(items, x, y){
    closeMenu();
    const m = el('div', 'menu');
    for (const it of items) {
      if (it === '-') { m.appendChild(el('div', 'msep')); continue; }
      const mi = el('div', 'mi' + (it.off ? ' dis' : ''), `<span>${esc(it.label)}</span><span class="k">${esc(kl(it.key || ''))}</span>`);
      mi.addEventListener('mouseup', ev => { ev.stopPropagation(); if (it.off) return; closeMenu(); it.run(); });
      m.appendChild(mi);
    }
    document.body.appendChild(m);
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(x, innerWidth - r.width - 4) + 'px'; m.style.top = Math.min(y, innerHeight - r.height - 4) + 'px';
    m.addEventListener('mousedown', ev => ev.stopPropagation());
    openMenu = { el: m };
  }
  view.addEventListener('contextmenu', e => {
    e.preventDefault(); e.stopPropagation();
    if (busy || e.target.closest('input')) return;
    const t = e.target.closest('.tile'), sec = e.target.closest('.prb');
    if (t) {
      const ids = allPages().filter(g => sel.has(g.id)).map(g => g.id), cur = pageById(ids[0]).p;
      const n = ids.length === 1 ? 'Seite' : `${ids.length} Seiten`;
      const items = [{ label: `${n} in neues Problem`, run: () => newProblem(ids) }, '-'];
      probs.forEach((p, i) => { if (p !== cur || ids.some(id => pageById(id).p !== p)) items.push({ label: `Ans Ende von ${p.name || 'Problem ' + (i + 1)}`, run: () => movePages(ids, p.id, p.pages.length) }); });
      items.push('-', { label: 'Eine Stelle nach vorn', key: '⌥←', run: () => nudge(-1) }, { label: 'Eine Stelle nach hinten', key: '⌥→', run: () => nudge(1) },
        '-', { label: `${n} entfernen`, key: '⌫', run: () => removePages(ids) });
      return sortMenu(items, e.clientX, e.clientY);
    }
    if (sec) {
      const pid = +sec.dataset.pid, i = probs.findIndex(p => p.id === pid);
      return sortMenu([{ label: 'Umbenennen', run: () => rename(pid) }, '-',
        { label: 'Nach oben', off: i === 0, run: () => moveProblem(pid, i - 1) }, { label: 'Nach unten', off: i === probs.length - 1, run: () => moveProblem(pid, i + 2) },
        '-', { label: 'Problem entfernen', run: () => removeProblem(pid) }], e.clientX, e.clientY);
    }
    sortMenu([{ label: 'Neues Problem', run: () => newProblem() }, { label: 'Alle Seiten auswählen', key: '⌘A', run: selectAll }], e.clientX, e.clientY);
  });
  function selectAll(){ sel = new Set(allPages().map(g => g.id)); updateSel(); }

  /* ---------- Ziehen & Ablegen ---------- */
  const clearIns = () => list.querySelectorAll('.ins-before,.ins-after,.drop').forEach(x => x.classList.remove('ins-before', 'ins-after', 'drop'));
  list.addEventListener('dragstart', e => {
    if (busy) return e.preventDefault();
    const t = e.target.closest && e.target.closest('.tile');
    if (t) {
      if (!sel.has(t.dataset.id)) { sel = new Set([t.dataset.id]); anchor = t.dataset.id; updateSel(); }
      drag = { kind: 'pages', ids: allPages().filter(g => sel.has(g.id)).map(g => g.id) };
      list.querySelectorAll('.tile.sel').forEach(x => x.classList.add('dragging'));
    } else if (e.target.closest && e.target.closest('.phd')) {
      const sec = e.target.closest('.prb');
      drag = { kind: 'prob', pid: +sec.dataset.pid };
      sec.classList.add('dragging');
    } else return;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', 'nspire-seiten');
  });
  list.addEventListener('dragend', () => { drag = null; clearIns(); list.querySelectorAll('.dragging').forEach(x => x.classList.remove('dragging')); });
  // Wohin würde jetzt abgelegt? { pid, idx, mark, cls } oder { newProb } oder { probIdx }
  function target(e){
    if (!drag) return null;
    if (drag.kind === 'pages') {
      if (e.target.closest('#srtnewzone')) return { newProb: true, mark: $('#srtnewzone'), cls: 'drop' };
      const sec = e.target.closest('.prb'); if (!sec) return null;
      const p = probs.find(x => x.id === +sec.dataset.pid);
      const t = e.target.closest('.tile');
      if (t) {
        const i = p.pages.findIndex(g => g.id === t.dataset.id), r = t.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
        return { pid: p.id, idx: i + (after ? 1 : 0), mark: t, cls: after ? 'ins-after' : 'ins-before' };
      }
      // Freie Fläche im Problem: hinter die nächstgelegene Kachel davor (oder ans Ende)
      const tiles = [...sec.querySelectorAll('.tile')];
      let idx = p.pages.length;
      for (let i = 0; i < tiles.length; i++) {
        const r = tiles[i].getBoundingClientRect();
        if (e.clientY < r.top + r.height / 2) { idx = i; break; }
      }
      return { pid: p.id, idx, mark: idx < tiles.length ? tiles[idx] : tiles[tiles.length - 1] || sec.querySelector('.pgrid'), cls: idx < tiles.length ? 'ins-before' : tiles.length ? 'ins-after' : 'drop' };
    }
    const sec = e.target.closest('.prb');
    if (!sec) return e.target.closest('#srtnewzone') ? { probIdx: probs.length, mark: list.querySelector('.prb:last-of-type'), cls: 'ins-after' } : null;
    const i = probs.findIndex(x => x.id === +sec.dataset.pid), r = sec.getBoundingClientRect(), after = e.clientY > r.top + r.height / 2;
    return { probIdx: i + (after ? 1 : 0), mark: sec, cls: after ? 'ins-after' : 'ins-before' };
  }
  list.addEventListener('dragover', e => {
    const t = target(e); clearIns();
    if (!t) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    if (t.mark) t.mark.classList.add(t.cls);
    // Beim Ziehen an den Rand mitrollen
    const r = body.getBoundingClientRect();
    if (e.clientY < r.top + 40) body.scrollTop -= 14; else if (e.clientY > r.bottom - 40) body.scrollTop += 14;
  });
  list.addEventListener('drop', e => {
    const t = target(e), d = drag; clearIns();
    if (!t || !d) return;
    e.preventDefault(); e.stopPropagation();
    if (d.kind === 'pages') { if (t.newProb) newProblem(d.ids); else movePages(d.ids, t.pid, t.idx); }
    else moveProblem(d.pid, t.probIdx);
    drag = null;
  });

  /* ---------- Tastatur ---------- */
  view.addEventListener('keydown', e => {
    if (!open || document.querySelector('.modal') || e.target.closest('input')) return;
    const m = IS_MAC ? e.metaKey : e.ctrlKey, k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const handled = () => { e.preventDefault(); e.stopPropagation(); };
    if (m && k === 'z') { handled(); return e.shiftKey ? redo() : undo(); }
    if (m && k === 'y') { handled(); return redo(); }
    if (m && k === 's') { handled(); return save(e.shiftKey); }
    if (m && k === 'a') { handled(); return selectAll(); }
    if (busy) return;
    if (m && k === 'i') { handled(); return insertMenu(); }
    if (k === 'Enter' && !m) { const g = pageById(cur)?.g, i = firstEditable(g); if (i >= 0) { handled(); return startEdit(g, i); } }
    if (k === 'Escape') { handled(); if (openMenu) return closeMenu(); if (sel.size) { sel.clear(); return updateSel(); } return hide(); }
    if ((k === 'Backspace' || k === 'Delete') && sel.size) { handled(); return removePages(allPages().filter(g => sel.has(g.id)).map(g => g.id)); }
    if (k === 'PageUp' || k === 'PageDown') { handled(); return goPage(k === 'PageUp' ? -1 : 1); }
    if (e.altKey && (k === 'ArrowLeft' || k === 'ArrowUp')) { handled(); return nudge(-1); }
    if (e.altKey && (k === 'ArrowRight' || k === 'ArrowDown')) { handled(); return nudge(1); }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(k)) {
      handled();
      const order = allPages().map(g => g.id); if (!order.length) return;
      let i = anchor && order.includes(anchor) ? order.indexOf(anchor) : -1;
      // Die Seiten stehen untereinander: ↑/← zurück, ↓/→ weiter
      if (k === 'ArrowLeft' || k === 'ArrowUp') i = Math.max(0, i - 1);
      else if (k === 'ArrowRight' || k === 'ArrowDown') i = Math.min(order.length - 1, i + 1);
      else if (k === 'Home') i = 0;
      else i = order.length - 1;
      const id = order[i];
      if (e.shiftKey) sel.add(id); else sel = new Set([id]);
      anchor = id; updateSel();
      list.querySelector(`.tile[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' });
    }
  });

  /* ---------- Knöpfe ---------- */
  $('#srtback').addEventListener('click', () => hide());
  $('#srtundo').addEventListener('click', undo);
  $('#srtredo').addEventListener('click', redo);
  $('#srtins').addEventListener('click', () => insertMenu());
  $('#srtedit').addEventListener('click', () => { const g = pageById(cur)?.g; startEdit(g, firstEditable(g)); });
  $('#srtcalc').addEventListener('click', () => openOnCalc());
  pv.scr.addEventListener('dblclick', e => { const pp = e.target.closest('.pp.ed'); if (pp) startEdit(pageById(cur)?.g, +pp.dataset.i); });
  $('#srtdel').addEventListener('click', () => removePages(allPages().filter(g => sel.has(g.id)).map(g => g.id)));
  $('#srtcopy').addEventListener('click', () => save(true));
  $('#srtsave').addEventListener('click', () => save(false));
  $('#srtbackups').addEventListener('click', () => api('docBackups').catch(error));

  return {
    show, hide, save, undo, redo, selectAll, insertMenu,
    get editing(){ return !!editing; },
    get open(){ return open; },
    get busy(){ return busy; },
    canSave: () => open && dirty() && !busy,
    canUndo: () => open && pos > 0 && !busy,
    canRedo: () => open && pos < hist.length - 1 && !busy,
    canCopy: () => open && !!doc && !busy,
    // Ist die Datei auf dem Rechner und dieser weg, lässt sich nur eine Kopie sichern – aber nicht dort
    statusChanged(){ if (open && doc && doc.onCalc && !calcReady()) toast('Rechner getrennt. Sichern geht erst wieder, wenn er verbunden ist.'); }
  };
})();
