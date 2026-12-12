/* ---------- Rechner steuern: Bildschirm, Tasten, Maus, Formeln, Aufnahme ----------
   Nutzt die Hilfen aus index.html ($, el, esc, api, toast, error, S, calcReady, ELECTRON)
   sowie tasten.js, bild.js und maus.js. */
'use strict';
const CTL = (() => {
  const view = $('#control'), canvas = $('#screen'), kbd = $('#kbd'), pad = $('#pad');
  // source: das Bild in Originalgröße; canvas (Anzeige) und big (Kopieren/Speichern) sind vergrößerte Fassungen
  const source = document.createElement('canvas'); source.width = 320; source.height = 240;
  const ctx = source.getContext('2d', { willReadFrequently: true }), big = document.createElement('canvas'); big.width = 1280; big.height = 960;
  const renderView = makeUpscaler(canvas), renderBig = makeUpscaler(big);
  const recorder = makeRecorder(render => { if (hasFrame) render(source); });
  let lastImage = null, caps = false;
  const msg = $('#screenmsg'), area = $('#formula'), info = $('#finfo'), bar = $('#fprog');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let open = false, gen = 0, hash = null, hasFrame = false, activeUntil = 0, wake = null;
  let queue = [], flushing = null, typing = false, mod = null;

  /* ---------- Ansicht öffnen/schließen ---------- */
  function show(){
    if (open) return focusKbd();
    open = true; hash = null; hasFrame = false; lastImage = null; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, source.width, source.height); paint();
    document.body.classList.add('ctl'); view.hidden = false;
    updateToolbar();
    setMsg('Verbinde …'); renderSaved(); check(); status(); focusKbd();
    if (typeof KIUI !== 'undefined') KIUI.ort(true);
    live(++gen);
  }
  async function hide(){
    if (!open) return;
    // Im schwebenden Fenster erst die Aufnahme sichern, dann das Fenster schließen
    if (recorder.active) { if (FLOAT) await toggleRecording(); else toggleRecording(); }
    open = false; gen++; queue = []; setMod(null); closePick();
    if (typing) api('calcStopTyping').catch(() => {});
    api('calcRelease').catch(() => {});
    if (FLOAT) return api('floatClose').catch(() => window.close());
    document.body.classList.remove('ctl'); view.hidden = true;
    if (typeof KIUI !== 'undefined') KIUI.ort(false);
    load(true);
  }
  const focusKbd = () => { if (open && !document.querySelector('.modal')) kbd.focus({ preventScroll: true }); };
  function setMsg(text){ msg.textContent = text || ''; msg.hidden = !text; $('#screenbox').classList.toggle('stale', !!text); }
  const active = () => { activeUntil = Date.now() + 3000; if (wake) wake(); };

  /* ---------- Bildschirm ----------
     Das nächste Bild wird erst angefordert, wenn das vorige da ist – so staut sich nie etwas. */
  async function live(my){
    let failures = 0;
    while (my === gen) {
      if (document.hidden && !recorder.active) { await sleep(400); continue; }
      if (!calcReady()) {
        hash = null;
        setMsg(S.calc.state === 'error' ? S.calc.message : S.calc.state === 'connecting' ? 'Verbinde …' : 'Kein Rechner. Kabel einstecken und Rechner einschalten.');
        await sleep(400); continue;
      }
      try {
        const f = await api('calcScreen', { since: hash });
        if (my !== gen) break;
        failures = 0;
        if (!f.unchanged) { draw(f); hash = f.hash; active(); }
        if (hasFrame) setMsg('');
      } catch (e) {
        if (my !== gen) break;
        hash = null;
        if (++failures > 1) setMsg(e.message);
        await sleep(Math.min(3000, 300 * failures));
        continue;
      }
      // Nach Änderungen und Tastendrücken zügig, sonst gemächlich
      await new Promise(r => { const t = setTimeout(r, Date.now() < activeUntil ? 60 : 500); wake = () => { clearTimeout(t); setTimeout(r, 40); wake = null; }; });
      wake = null;
    }
  }

  function draw({ width, height, pixels }){
    if (source.width !== width || source.height !== height) { source.width = width; source.height = height; }
    const img = ctx.createImageData(width, height), d = img.data;
    for (let i = 0, o = 0; i < width * height; i++, o += 4) {
      const v = pixels[i * 2] | (pixels[i * 2 + 1] << 8);          // RGB565
      d[o] = ((v >> 11) * 527 + 23) >> 6; d[o + 1] = (((v >> 5) & 63) * 259 + 33) >> 6; d[o + 2] = ((v & 31) * 527 + 23) >> 6; d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); lastImage = img; hasFrame = true; lastDraw = Date.now(); paint();
    for (const fn of frameHooks) try { fn(source); } catch {}
  }
  const frameHooks = [];
  let lastDraw = 0;
  const paint = () => renderView(source);
  // Anzeige in der echten Auflösung des Computerbildschirms (Retina)
  new ResizeObserver(() => requestAnimationFrame(() => {
    const w = Math.round(canvas.clientWidth * devicePixelRatio), h = Math.round(canvas.clientHeight * devicePixelRatio);
    if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; paint(); }
  })).observe(canvas);

  /* ---------- Tasten ----------
     Gesammelt und nacheinander gesendet. Schlägt etwas fehl, wird der Rest verworfen – nie wiederholt. */
  function press(keys){
    if (!open) return;
    if (typing) return toast('Gerade wird eine Formel getippt – zuerst „Stopp“.');
    if (!calcReady()) return;
    if (queue.length > 200) return;
    queue.push(...keys); active(); flush();
  }
  function flush(){
    return flushing || (flushing = (async () => {
      while (queue.length && open) {
        const batch = queue.splice(0, 10);
        try { await api('calcKeys', { keys: batch }); active(); }
        catch (e) { queue = []; toast(e.message); }
      }
    })().finally(() => { flushing = null; if (queue.length && open) flush(); }));
  }
  const sendKeys = keys => { press(keys); return flushing || Promise.resolve(); };

  // mod: eingerastet (wie am Rechner) · held: ctrl/shift der Computertastatur wird gerade gehalten
  let held = null, tapped = false;
  const currentModifier = () => held || mod;
  function setMod(m){ mod = m; showMod(); }
  function showMod(){
    const m = currentModifier();
    pad.classList.toggle('ctrl', m === 'CTRL');
    for (const b of pad.querySelectorAll('[data-mod]')) {
      const pressed = b.dataset.mod === m || (caps && b.dataset.mod === 'SHIFT');
      b.classList.toggle('on', pressed);
      b.setAttribute('aria-pressed', String(pressed));
    }
  }

  /* ctrl und shift der Computertastatur gelten auch für das Tastenfeld: halten und klicken.
     ctrl kurz antippen rastet es ein, wie die ctrl-Taste am Rechner. */
  const HOLD = { Control: 'CTRL', Shift: 'SHIFT' };
  window.addEventListener('keydown', e => {
    if (!open || e.target === area) return;
    if (!HOLD[e.key]) { tapped = false; return; }
    if (!e.repeat) { held = HOLD[e.key]; tapped = e.key === 'Control'; showMod(); }
  }, true);
  window.addEventListener('keyup', e => {
    if (!held || HOLD[e.key] !== held) return;
    held = null;
    if (tapped && open) setMod(mod === 'CTRL' ? null : 'CTRL'); else showMod();
    tapped = false;
  }, true);
  window.addEventListener('mousedown', () => tapped = false, true);
  window.addEventListener('blur', () => { held = null; tapped = false; showMod(); });
  // ctrl/shift auf dem Tastenfeld gelten auch für die Computertastatur
  function named(name, extra){
    const m = extra || mod;
    if (mod) setMod(null);
    if (!m) return press([name]);
    const combined = m + '_' + name;
    if (COMBOS.has(combined)) return press([combined]);
    toast(m.toLowerCase() + ' + diese Taste gibt es nicht.');
  }
  const COMBOS = new Set(['CTRL_ESC', 'CTRL_TAB', 'CTRL_HOME', 'CTRL_MENU', 'CTRL_CLICK', 'CTRL_ENTER', 'CTRL_VAR', 'CTRL_CATALOG', 'CTRL_SQUARE', 'CTRL_NEG', 'CTRL_E_POWER',
    'CTRL_LEFT', 'CTRL_RIGHT', 'CTRL_UP', 'CTRL_DOWN', 'CTRL_BACK_SPACE', 'CTRL_SPACE', ...'BCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('').map(c => 'CTRL_' + c),
    'SHIFT_LEFT', 'SHIFT_RIGHT', 'SHIFT_UP', 'SHIFT_DOWN', 'SHIFT_TAB']);

  function typeChars(text){
    for (const ch of text) {
      if (mod === 'CTRL' && (ch === ' ' || /[a-z0-9]/i.test(ch))) { named(ch === ' ' ? 'SPACE' : ch.toUpperCase()); continue; }
      const m = mod; if (m) setMod(null);
      press([{ cp: (m === 'SHIFT' ? ch.toUpperCase() : ch).codePointAt(0) }]);
    }
  }

  /* ---------- Tastenfeld ---------- */
  function onKey(def, button){
    closePick();
    const m = currentModifier(), modKey = def.main && def.main.mod;
    // „ctrl, dann shift“ ist CAPS; ctrl/shift sonst ein- und ausschalten
    if (modKey && !(m === 'CTRL' && def.ctrl)) { setMod(mod === modKey ? null : modKey); return focusKbd(); }
    let action = def.main;
    if (m === 'CTRL') action = def.ctrl;
    else if (m === 'SHIFT') action = def.shift || (def.letter ? { t: def.letter.toUpperCase() } : def.main);
    else if (caps && def.letter) action = { t: def.letter.toUpperCase() };
    if (mod) setMod(null);
    if (!action) toast('ctrl + diese Taste gibt es nicht.');
    else run(action, button);
    focusKbd();
  }
  async function run(a, button){
    if (typeof a === 'string') return press([a]);
    if (a.t) return press([...a.t].map(c => ({ cp: c.codePointAt(0) })));
    if (a.mod === 'CAPS') { caps = !caps; setMod(null); return toast(caps ? 'CAPS ein' : 'CAPS aus'); }
    if (a.no) return toast(a.no);
    if (a.pick) return showPick(a.pick, button);
    if (a.off) { if (confirm('Rechner ausschalten? Wieder einschalten geht nur am Rechner selbst.')) press(['CTRL_ON']); return focusKbd(); }
    if (a.seq) for (const [i, k] of a.seq.entries()) {
      if (i) await sleep(450);                       // der Rechner muss die neue Seite erst zeigen
      await sendKeys([typeof k === 'string' ? k : { cp: k.t.codePointAt(0) }]);
    }
  }

  /* Auswahlliste (trig, π, Vorlagen …) */
  let pickBox = null;
  function closePick(){ if (pickBox) pickBox.remove(); pickBox = null; }
  function showPick(items, anchor){
    pickBox = el('div', 'pick' + (items.every(([l]) => [...l].length <= 2) ? ' grid' : ''));
    for (const [label, action] of items) {
      const b = el('button', null, esc(label));
      b.addEventListener('click', () => { closePick(); run(action, anchor); focusKbd(); });
      b.addEventListener('contextmenu', e => { e.preventDefault(); if (e.ctrlKey) b.click(); });     // Mac: ctrl+Klick
      pickBox.append(b);
    }
    pickBox.addEventListener('mousedown', e => e.preventDefault());
    document.body.append(pickBox);
    const r = anchor.getBoundingClientRect(), w = pickBox.offsetWidth, h = pickBox.offsetHeight;
    pickBox.style.left = Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + 'px';
    pickBox.style.top = (r.bottom + h + 6 > innerHeight ? Math.max(6, r.top - h - 4) : r.bottom + 4) + 'px';
  }
  document.addEventListener('mousedown', e => { if (pickBox && !pickBox.contains(e.target) && !pad.contains(e.target)) closePick(); });
  KEYPAD.render(pad, onKey);

  /* ---------- Maus und Trackpad ---------- */
  attachMouse($('#screenbox'), canvas, {
    press, send: sendKeys,
    busy: () => queue.length > 1,
    frame: () => hasFrame && calcReady() ? lastImage : null,
    async freshFrame(){
      await sleep(160);                              // dem Rechner Zeit zum Neuzeichnen geben
      const f = await api('calcScreen', { since: null });
      if (open) { draw(f); hash = f.hash; }
      return lastImage;
    }
  });

  /* ---------- Tastatur des Computers ----------
     Zeichen kommen über das unsichtbare Textfeld (dadurch gehen auch ^, ` und Umlaute mit jeder Tastaturbelegung),
     Sondertasten über keydown. */
  const SPECIAL = { Enter: 'ENTER', Backspace: 'BACK_SPACE', Delete: 'BACK_SPACE', Escape: 'ESC', Tab: 'TAB',
    ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', ArrowUp: 'UP', ArrowDown: 'DOWN', Home: 'HOME' };
  kbd.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (pickBox && e.key === 'Escape') { e.preventDefault(); return closePick(); }
    const ctrl = e.ctrlKey || e.metaKey;
    if (SPECIAL[e.key]) {
      if (e.metaKey && e.key === 'Tab') return;
      e.preventDefault();
      if (!ctrl && e.key === 'Escape' && (e.shiftKey || mod === 'SHIFT')) { if (mod) setMod(null); return press(['CTRL_Y']); }
      return named(SPECIAL[e.key], ctrl ? 'CTRL' : e.shiftKey && (e.key.startsWith('Arrow') || e.key === 'Tab') ? 'SHIFT' : null);
    }
    // ctrl + Taste wirkt auf dem Rechner; von den ⌘-Kürzeln nur ⌘C/⌘X/⌘Z, ⌘Q, ⌘W usw. bleiben beim Computer
    const k = e.key.toLowerCase();
    if (!ctrl || e.altKey || k.length !== 1 || (e.metaKey && !'cxz'.includes(k))) return;
    const name = { '+': 'CTRL_PLUS', '-': 'CTRL_MINUS', '/': 'CTRL_SLASH', ' ': 'CTRL_SPACE' }[k] || 'CTRL_' + k.toUpperCase();
    if (!COMBOS.has(name) && !['CTRL_PLUS', 'CTRL_MINUS', 'CTRL_SLASH'].includes(name)) return;
    e.preventDefault(); if (mod) setMod(null); press([name]);
  });
  let composing = false;
  const take = () => { const t = kbd.value; kbd.value = ''; if (t) typeChars(t.replace(/\r?\n/g, '')); };
  kbd.addEventListener('compositionstart', () => composing = true);
  kbd.addEventListener('compositionend', () => { composing = false; take(); });
  kbd.addEventListener('input', () => { if (!composing) take(); });
  // Einfügen landet zuerst im Formelfeld, damit nichts Unbesehenes getippt wird
  kbd.addEventListener('paste', e => { e.preventDefault(); area.value = e.clipboardData.getData('text'); area.focus(); check(); });
  kbd.addEventListener('focus', () => $('#screenbox').classList.add('focus'));
  kbd.addEventListener('blur', () => $('#screenbox').classList.remove('focus'));
  $('#screenbox').addEventListener('mousedown', e => { e.preventDefault(); focusKbd(); });

  $('#mathbox').addEventListener('click', () => { press(['CTRL_M']); focusKbd(); });
  // „Formel schreiben“ als Leiste neben dem Rechner; die Tasten bleiben immer am Gehäuse
  function showFormula(on){
    closePick(); if (typeof closeHilf === 'function') closeHilf();
    $('#tools').hidden = !on; $('#ftoggle').classList.toggle('on', on);
    if (FLOAT) { document.body.classList.toggle('fopen', on); $('#fformel').classList.toggle('on', on); placeTools(); }
    if (on) area.focus(); else focusKbd();
  }
  // Schwebender Rechner: das Fenster „Formel schreiben“ liegt genau dort, wo sonst das Tastenfeld ist
  function placeTools(){
    if (!FLOAT || $('#tools').hidden) return;
    const s = $('#screenbox').getBoundingClientRect(), d = $('#device').getBoundingClientRect(), t = $('#tools').style;
    t.left = s.left + 'px'; t.right = (innerWidth - s.right) + 'px';
    t.top = (s.bottom + 10) + 'px'; t.bottom = (innerHeight - d.bottom + Math.max(8, s.left - d.left)) + 'px';
  }
  if (FLOAT) addEventListener('resize', placeTools);
  $('#ftoggle').addEventListener('click', () => showFormula($('#tools').hidden));
  $('#fclose').addEventListener('click', () => showFormula(false));
  // Vorlagen und Symbole fürs Formelfeld (gleiche Palette wie der Reiter „Hilfsmittel“ der Dokumentansicht)
  let hpop = null;
  function closeHilf(){ if (hpop) hpop.remove(); hpop = null; $('#fhilf').classList.remove('on'); }
  $('#fhilf').addEventListener('mousedown', e => e.preventDefault());
  $('#fhilf').addEventListener('click', () => {
    if (hpop) return closeHilf();
    hpop = el('div', 'hpop'); hpop.appendChild(HILF.palette({ target: () => area, empty: '', compact: !FLOAT }));
    document.body.appendChild(hpop); $('#fhilf').classList.add('on');
    const r = $('#fhilf').getBoundingClientRect(), w = Math.min(340, innerWidth - 16);
    hpop.style.width = w + 'px';
    hpop.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
    const below = innerHeight - r.bottom - 12, above = r.top - 12;
    if (below >= 260 || below >= above) { hpop.style.top = (r.bottom + 6) + 'px'; hpop.style.maxHeight = below + 'px'; }
    else { hpop.style.bottom = (innerHeight - r.top + 6) + 'px'; hpop.style.maxHeight = above + 'px'; }
    area.focus();
  });
  document.addEventListener('mousedown', e => { if (hpop && !hpop.contains(e.target) && e.target !== $('#fhilf')) closeHilf(); });

  /* ---------- Formel schreiben ---------- */
  const opts = () => ({ mode: $('#fmode').value, enterAtEnd: $('#fenter').checked });
  let checkT, checkNo = 0;
  function check(){
    status();
    clearTimeout(checkT);
    checkT = setTimeout(async () => {
      const no = ++checkNo, text = area.value;
      let r = { count: 0, bad: [] };
      if (text.trim()) try { r = await api('calcCheck', { text, ...opts() }); } catch (e) {}
      if (no !== checkNo) return;
      info.classList.toggle('err', r.bad.length > 0);
      info.textContent = r.bad.length ? 'Kann der Rechner nicht tippen: ' + r.bad.join(' ') : r.count ? plural(r.count, 'Taste', 'Tasten') : '';
    }, 120);
  }
  // „Senden“ hängt nicht von der Vorschau ab – unbekannte Zeichen weist calcType selbst ab, bevor etwas getippt wird
  function status(){
    $('#fsend').disabled = typing || !area.value.trim() || !calcReady();
    $('#fstop').disabled = !typing;
  }
  async function send(){
    if ($('#fsend').disabled) return;
    await typeText(area.value, opts(), 'Auf dem Rechner eingetippt.');
  }
  async function typeText(text, o, fertig){
    if (typing) return false;
    typing = true; queue = []; bar.value = 0; bar.hidden = false; status(); active();
    let ok = false;
    try {
      const r = await api('calcType', { text, ...o });
      toast(r.stopped ? `Gestoppt nach ${r.done} von ${r.total} Tasten.` : fertig);
      ok = !r.stopped;
    } catch (e) { error(e); }
    typing = false; bar.hidden = true; status(); active(); focusKbd();
    return ok;
  }
  /* ---------- Für „KI fragen“ (ki.js) ---------- */
  // Rechner-Bildschirm als PNG in doppelter Größe, Pixel scharf (gut lesbar für die KI)
  function snap(){
    if (!hasFrame) throw new Error('Es ist noch kein Bild vom Rechner da.');
    const c = document.createElement('canvas'); c.width = source.width * 2; c.height = source.height * 2;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(source, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  }
  // Korrektur der KI ins Formelfeld legen (Modus „Rechnung“)
  function toFormula(text){
    if (!open) return;
    showFormula(true); area.value = text; $('#fmode').value = 'math'; check(); area.focus();
  }
  // Korrektur direkt tippen – ohne Enter, damit man sie am Rechner noch ansehen kann
  async function typeForKi(text){
    if (!calcReady()) throw new Error('Kein Rechner angeschlossen.');
    const r = await api('calcCheck', { text, mode: 'math' });
    if (r.bad.length) throw new Error('Diese Zeichen kann der Rechner nicht tippen: ' + r.bad.join(' '));
    if (typing) throw new Error('Es wird gerade schon getippt.');
    return typeText(text, { mode: 'math', enterAtEnd: false }, 'Auf dem Rechner eingetippt – ansehen und mit Enter bestätigen.');
  }
  // Korrektur mit Enter ausrechnen lassen, warten bis der Bildschirm ruhig ist, dann Bild für die KI
  async function runForKi(text){
    if (!calcReady()) throw new Error('Kein Rechner angeschlossen.');
    const r = await api('calcCheck', { text, mode: 'math' });
    if (r.bad.length) throw new Error('Diese Zeichen kann der Rechner nicht tippen: ' + r.bad.join(' '));
    if (typing) throw new Error('Es wird gerade schon getippt.');
    if (!await typeText(text, { mode: 'math', enterAtEnd: true }, 'Auf dem Rechner ausgerechnet – die KI prüft das Ergebnis.')) return null;
    const t0 = Date.now();
    lastDraw = Math.max(lastDraw, t0);
    // Bildschirm gilt als fertig, wenn 1.5 s kein neues Bild kam (der Rechner meldet nur Änderungen); höchstens 20 s
    while (Date.now() - lastDraw < 1500 && Date.now() - t0 < 20000) { active(); await sleep(200); }
    return snap();
  }
  if (ELECTRON && window.nspire.onTyping) window.nspire.onTyping(p => { bar.max = p.total; bar.value = p.done; active(); });
  area.addEventListener('input', check);
  area.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); }
    if (e.key === 'Escape') focusKbd();
  });
  $('#fmode').addEventListener('change', check);
  $('#fenter').addEventListener('change', check);
  $('#fsend').addEventListener('click', send);
  $('#fstop').addEventListener('click', () => api('calcStopTyping').catch(() => {}));

  /* Gespeicherte Formeln (bleiben auf diesem Computer) */
  const saved = () => { try { return JSON.parse(localStorage.getItem('formeln')) || []; } catch { return []; } };
  const store = list => { localStorage.setItem('formeln', JSON.stringify(list)); renderSaved(); };
  function renderSaved(){
    const list = saved();
    $('#flist').replaceChildren(...list.map((f, i) => {
      const row = el('div', 'fitem', `<span class="nm">${esc(f.text.replace(/\n/g, ' ⏎ '))}</span><button class="x" title="Entfernen">×</button>`);
      row.title = f.text;
      row.addEventListener('click', e => {
        if (e.target.closest('.x')) return store(saved().filter((_, j) => j !== i));
        area.value = f.text; $('#fmode').value = f.mode; check(); area.focus();
      });
      return row;
    }));
    if (!list.length) $('#flist').append(el('div', 'fempty', 'Noch keine gespeicherten Formeln.'));
  }
  $('#fsave').addEventListener('click', () => {
    const text = area.value.trim(); if (!text) return;
    store([{ text, mode: $('#fmode').value }, ...saved().filter(f => f.text !== text)].slice(0, 100));
  });

  /* ---------- Kopfzeile ---------- */
  $('#ctlback').addEventListener('click', hide);
  /* ---------- Leiste oben am schwebenden Rechner ---------- */
  $('#fback').addEventListener('click', hide);
  $('#fformel').addEventListener('click', () => $('#ftoggle').click());
  $('#kifrag').addEventListener('click', () => KIUI.toggle());
  $('#fki').addEventListener('click', () => KIUI.toggle());
  $('#frec').addEventListener('click', () => $('#rec').click());
  $('#fshot').addEventListener('click', () => $('#shotcopy').click());
  $('#fsmall').addEventListener('click', () => api('floatZoom', { dir: -1 }).catch(() => {}));
  $('#fbig').addEventListener('click', () => api('floatZoom', { dir: 1 }).catch(() => {}));
  // Fenster an die Form des Gehäuses anpassen: Höhe in em messen, Seitenverhältnis an electron/main.js geben
  function fitFloat(){
    const d = $('#device'), f = parseFloat(getComputedStyle(d).fontSize);
    if (!f || !d.offsetHeight) return;
    const em = d.offsetHeight / f;
    document.documentElement.style.setProperty('--devh', em.toFixed(2));
    requestAnimationFrame(() => {
      const r = d.getBoundingClientRect();
      api('floatFit', { ratio: (r.width + 18) / (r.height + 18) }).catch(() => {});
    });
  }
  if (FLOAT) { if (document.fonts) document.fonts.ready.then(() => setTimeout(fitFloat, 50)); else setTimeout(fitFloat, 100); }
  const png = () => {
    if (!hasFrame) throw new Error('Es ist noch kein Bild vom Rechner da.');
    renderBig(source);
    return big.toDataURL('image/png');
  };
  $('#shotcopy').addEventListener('click', async () => { try { await api('screenshotCopy', { png: png() }); toast('Bildschirmfoto in die Zwischenablage kopiert – mit ⌘V / Strg+V einfügen.'); } catch (e) { error(e); } focusKbd(); });
  $('#shotsave').addEventListener('click', async () => { try { const n = await api('screenshotSave', { png: png() }); if (n) toast(`Gespeichert: ${n}`); } catch (e) { error(e); } focusKbd(); });

  let recClock = null, recBusy = false;
  function recLabel(){
    const b = $('#rec'), t = recorder.seconds;
    b.classList.toggle('on', recorder.active);
    b.textContent = recorder.active ? `■ Video stoppen ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : '● Video aufnehmen';
    const f = $('#frec'); f.classList.toggle('on', recorder.active);
    f.textContent = recorder.active ? `■ Stopp ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : '● Video';
    f.title = recorder.active ? 'Aufnahme beenden und Video speichern' : 'Video vom Rechner-Bildschirm aufnehmen';
  }
  async function toggleRecording(){
    if (recBusy) return;
    recBusy = true;
    try {
      if (recorder.active) {
        clearInterval(recClock);
        const done = recorder.stop(api); recLabel();
        const name = await done;
        if (name) toast(`Aufnahme gespeichert: ${name}`);
      } else {
        if (!hasFrame) throw new Error('Es ist noch kein Bild vom Rechner da.');
        await recorder.start(api, e => { toast('Aufnahme gestört: ' + e.message); toggleRecording(); });
        recClock = setInterval(recLabel, 500); recLabel(); active();
      }
    } catch (e) { error(e); recLabel(); }
    finally { recBusy = false; }
    focusKbd();
  }
  $('#rec').addEventListener('click', toggleRecording);

  document.addEventListener('visibilitychange', () => { if (open && document.hidden && !recorder.active) { queue = []; api('calcRelease').catch(() => {}); } });

  return { show, hide, get open(){ return open; }, snap, toFormula, typeForKi, runForKi, placeTools, onFrame: fn => { frameHooks.push(fn); if (hasFrame) fn(source); },
    formula: () => $('#tools').hidden ? '' : area.value.trim(),
    _draw: draw,   // nur für Tests: ein Bild einspielen, als käme es vom Rechner
    statusChanged(){ if (!open) return; if (!calcReady()) { queue = []; setMod(null); } status(); } };
})();
