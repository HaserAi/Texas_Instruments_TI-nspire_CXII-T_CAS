/* ---------- KI-Leiste: Chat mit Claude, ChatGPT oder Gemini; Antworten als .tns-Dokument ----------
   Nutzt die Hilfen aus index.html ($, el, esc, api, toast, error, dialog, S, calcReady, ELECTRON, load, selectOnly, SORT)
   und am Rechner CTL (steuern.js). Schlüssel, Anfragen und das Bauen der Dokumente laufen im Hauptprozess (electron/ki.js).
   Zwei Orte mit eigenem Gespräch: „datei“ (Dokumente bauen) und „rechner“ (KI fragen: Fehler in der Eingabe finden). */
'use strict';
const KIUI = (() => {
  const box = $('#ki'), msgs = $('#kimsgs'), text = $('#kitext'), chips = $('#kianh'), sel = $('#kianb'), quick = $('#kiquick');
  let st = null;
  const neuerZustand = () => ({ gespraech: null, nachrichten: [], anhaenge: [], busy: false, open: false });
  const orte = { datei: neuerZustand(), rechner: neuerZustand() };
  let ort = 'datei', z = orte.datei;
  const amRechner = () => ort === 'rechner';
  const SEITE = 376;   // so viel wird der schwebende Rechner breiter, wenn „KI fragen“ offen ist (Leiste 360 + Rand)
  let anfrage = null, stand = { text: '', seiten: 0 };   // laufende Anfrage und ihr Zwischenstand (immer nur eine)

  const SCHNELL = [
    ['Zusammenfassung als Notes', 'Fasse den Inhalt der angehängten Datei als Notes-Seiten für den Rechner zusammen.'],
    ['Formelsammlung', 'Erstelle eine Formelsammlung als Notes-Seiten zum Thema: '],
    ['Übungsaufgaben mit Lösungen', 'Erstelle 5 Übungsaufgaben mit Lösungen (Lösungen jeweils auf eigener Seite) zum Thema: '],
    ['Python-Programm', 'Schreib ein Python-Programm für den Rechner, das '],
    ['TI-Basic-Programm', 'Schreib ein TI-Basic-Programm für den Rechner, das '],
    ['Dokument erklären', 'Erkläre mir, was in der angehängten Datei steht.']
  ];
  const SCHNELL_RECHNER = [
    ['Wo liegt mein Fehler?', 'Wo liegt der Fehler in meiner Eingabe? Aufgabe: '],
    ['Fehlermeldung erklären', 'Was bedeutet die Fehlermeldung auf dem Bildschirm, und wie gebe ich es richtig ein?'],
    ['Ergebnis prüfen', 'Stimmt mein Ergebnis? Aufgabe: '],
    ['Wie tippe ich das ein?', 'Wie gebe ich das am Rechner ein: ']
  ];
  const schnell = () => amRechner() ? SCHNELL_RECHNER : SCHNELL;

  /* ---------- Öffnen, Zustand ---------- */
  async function toggle(force){
    const auf = force ?? !z.open;
    // Schwebender Rechner: Fenster erst verbreitern, dann die Leiste rechts neben dem Gehäuse zeigen (zu: umgekehrt)
    if (amRechner() && FLOAT && auf && !z.open) await api('floatSide', { on: true, width: SEITE }).catch(() => {});
    z.open = auf;
    document.body.classList.toggle(amRechner() ? 'kictl' : 'kiopen', z.open);
    if (amRechner()) {
      $('#fki').classList.toggle('on', z.open);
      if (FLOAT && !z.open) await api('floatSide', { on: false }).catch(() => {});
      requestAnimationFrame(CTL.placeTools);
    }
    if (z.open) { bildZeigen(); await refresh(); dateienZeigen(); text.focus(); }
  }
  // Wechsel zwischen Dateien und Rechner: jede Seite behält ihr Gespräch
  function ortWechseln(rechner){
    const neu = rechner ? 'rechner' : 'datei';
    if (neu === ort) return;
    ort = neu; z = orte[ort];
    // Am Rechner sitzt die Leiste in der Rechner-Ansicht, sonst rechts im Hauptfenster
    if (rechner) $('#control').appendChild(box); else $('#control').before(box);
    document.body.classList.toggle('kictl', rechner && z.open);
    $('#fki').classList.toggle('on', rechner && z.open);
    text.placeholder = rechner ? 'Aufgabe hineinkopieren und fragen … (Foto mit ⌘V einfügen)' : 'Was soll entstehen? Dateien hierher ziehen …';
    quick.innerHTML = schnell().map(([l], i) => `<button class="kq" data-q="${i}">${esc(l)}</button>`).join('');
    renderChips(); bildZeigen(); renderAll();
    if (rechner && z.open) refresh().catch(() => {});
  }
  async function refresh(){
    st = await api('kiStatus');
    sel.replaceChildren(...st.liste.map(a => { const o = el('option', '', esc(a.name)); o.value = a.id; return o; }));
    sel.value = st.anbieter;
    const a = st.liste.find(x => x.id === st.anbieter);
    $('#kimodel').textContent = a.schluessel ? (a.model || 'Modell wählen …') : 'Kein Schlüssel – ⚙ öffnen';
    $('#kimodel').classList.toggle('warn', !a.schluessel);
    renderAll();
  }
  sel.addEventListener('change', async () => { await api('kiEinstellen', { anbieter: sel.value }); refresh(); });

  /* ---------- Nachrichten ---------- */
  // Kleines Markdown: Codeblöcke, `Code`, **fett**, Zeilenumbrüche
  function md(s){
    return String(s).split(/```(?:\w+)?\n?([\s\S]*?)```/).map((part, i) => i % 2
      ? `<pre>${esc(part.replace(/\n$/, ''))}</pre>`
      : esc(part).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')).join('');
  }
  const seitenInfo = s => s.typ === 'python' ? `Python: ${s.name || 'programm'}.py` : s.typ === 'programm' ? `Programm: ${s.name || 'prog'}(${s.parameter})` : `Notes: ${s.titel || s.text.split('\n')[0].slice(0, 40)}`;
  function karte(d, idx){
    const seiten = d.probleme.flatMap((p, i) => p.seiten.map((s, j) => `<li><span class="kn">${i + 1}.${j + 1}</span>${esc(seitenInfo(s))}</li>`));
    const inhalt = d.probleme.flatMap((p, i) => p.seiten.map((s, j) => `<div class="kpg"><b>${i + 1}.${j + 1} ${esc(seitenInfo(s))}</b><pre>${esc((s.titel && s.typ === 'notes' ? s.titel + '\n' : '') + s.text)}</pre></div>`)).join('');
    const hier = rootOf(S.cwd).path === S.cwd ? rootOf(S.cwd).name : base(S.cwd);
    const zielKi = S.ki && S.ki.ausgang, auchHier = !zielKi || (S.cwd !== zielKi && S.cwd !== S.ki.eingang);
    return `<div class="kdoc" data-i="${idx}"><div class="kdt">${ICON.tns || ''}<b>${esc(d.name)}.tns</b><small>${seiten.length} Seite${seiten.length === 1 ? '' : 'n'}</small></div>
      <ol>${seiten.join('')}</ol><details><summary>Inhalt ansehen</summary>${inhalt}</details>
      <div class="kda">${zielKi ? '<button class="btn pri" data-act="ki" title="In den Ordner „KI-Ergebnisse“ im Arbeitsordner speichern">In KI-Ergebnisse speichern</button>' : ''}`
      + (auchHier ? `<button class="btn" data-act="hier" title="In den gerade geöffneten Ordner speichern">In „${esc(hier)}“ speichern</button>` : '')
      + `<button class="btn" data-act="rechner"${calcReady() ? '' : ' disabled title="Kein Rechner angeschlossen"'}>Auf den Rechner</button></div><div class="kdone"></div></div>`;
  }
  // Richtige Eingabe aus „KI fragen“: ins Formelfeld legen oder direkt tippen
  function korrKarte(m, idx){
    const bereit = calcReady() ? '' : ' disabled title="Kein Rechner angeschlossen"';
    const knoepfe = CTL.open
      ? `<div class="kda"><button class="btn" data-act="formel" title="In „Formel schreiben“ legen – dort kannst du sie noch ändern">Ins Formelfeld</button><button class="btn" data-act="tippen"${bereit || ' title="Auf dem Rechner eintippen (ohne Enter)"'}>Auf dem Rechner tippen</button><button class="btn pri" data-act="pruefen"${bereit || ' title="Mit Enter ausrechnen; die KI vergleicht das Ergebnis auf dem Bildschirm"'}>Ausrechnen &amp; prüfen</button></div>`
      : '<small>Unter „Rechner steuern“ kannst du sie ins Formelfeld legen, tippen oder ausrechnen und prüfen lassen.</small>';
    const pruef = m.warnung && m.warnung.length
      ? `<div class="kwarn"><b>⚠ Die App konnte diese Eingabe nicht bestätigen:</b><ul>${m.warnung.map(w => `<li>${esc(w)}</li>`).join('')}</ul>Prüfe sie, bevor du sie verwendest.</div>`
      : `<div class="kok" title="Tippbar, Klammern geschlossen, Befehle und Anzahl Argumente wie im TI-Referenzhandbuch">✓ Von der App geprüft${m.nachgebessert ? ' (nachgebessert)' : ''}</div>`;
    return `<div class="kkor" data-i="${idx}"><div class="kkt">Richtige Eingabe</div><pre>${esc(m.korrektur)}</pre>${pruef}${knoepfe}<div class="kdone"></div></div>`;
  }
  function renderAll(){
    const out = [];
    if (!z.nachrichten.length) {
      const a = st && st.liste.find(x => x.id === st.anbieter);
      out.push(amRechner()
        ? `<div class="kiwelcome"><b>KI fragen</b><p>Kopiere die Aufgabe hier hinein (oder füge ein Foto mit ⌘V ein) und schick sie ab. Der Rechner-Bildschirm geht als Bild mit. Die KI sagt dir, wo der Fehler in deiner Eingabe liegt, und gibt dir die richtige Eingabe.</p><p><small>Lange Rechnung? Am Rechner hochblättern, „+ Bild festhalten“ drücken, weiterblättern.</small></p>`
        : `<div class="kiwelcome"><b>KI-Leiste</b><p>Zieh PDFs, Fotos von Arbeitsblättern, Word- oder .tns-Dateien hierher und schreib, was entstehen soll. Ergebnisse kommen als fertiges Dokument für den Rechner.</p>`);
      out.push((a && !a.schluessel ? `<p class="warn">${a.neuEintragen ? `Die App fragt nicht mehr nach dem Schlüsselbund-Passwort. Trag deinen ${esc(a.name)}-Schlüssel dafür bitte einmal neu ein.` : `Für ${esc(a.name)} fehlt noch ein API-Schlüssel.`} <a data-act="set">Einstellungen öffnen</a></p>` : '') + '</div>');
    }
    z.nachrichten.forEach((m, i) => {
      if (m.rolle === 'user') out.push(`<div class="kmsg ku">${(m.anhaenge || []).map(x => `<span class="kchip">${esc(x.name)}</span>`).join('')}${m.text ? `<div>${md(m.text)}</div>` : ''}</div>`);
      else out.push(`<div class="kmsg ka"><div>${md(m.text)}</div>${m.dokument ? karte(m.dokument, i) : ''}${m.korrektur ? korrKarte(m, i) : ''}${m.anbieter ? `<small class="kvon">${esc(m.anbieter)} · ${esc(m.model || '')}</small>` : ''}</div>`);
    });
    if (z.busy) out.push(`<div class="kmsg ka kbusy">${laufend()}</div>`);
    msgs.innerHTML = out.join('');
    msgs.scrollTop = msgs.scrollHeight;
    quick.hidden = z.nachrichten.length > 0 || z.busy;
    $('#kisend').disabled = z.busy;
  }
  // Antwort, die gerade entsteht: Text Wort für Wort, darunter der Stand des Dokuments
  function laufend(){
    const doc = stand.seiten ? `<div class="kwerd"><span class="spin"></span>Dokument entsteht … ${stand.seiten} Seite${stand.seiten === 1 ? '' : 'n'}</div>` : '';
    const kopf = stand.text ? `<div class="kstream">${md(stand.text)}<span class="kcur"></span></div>` : '<div class="kdenkt"><span class="spin"></span>Denkt nach …</div>';
    return kopf + doc + '<div class="kstop"><a data-act="stop">Abbrechen</a></div>';
  }
  if (window.nspire && window.nspire.onKi) window.nspire.onKi(d => {
    if (d.anfrage !== anfrage) return;
    stand = { text: d.text || '', seiten: d.seiten || 0 };
    const b = msgs.querySelector('.kbusy'); if (!b) return;
    const unten = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 40;   // nur mitscrollen, wenn man unten ist
    b.innerHTML = laufend();
    if (unten) msgs.scrollTop = msgs.scrollHeight;
  });
  quick.innerHTML = SCHNELL.map(([l], i) => `<button class="kq" data-q="${i}">${esc(l)}</button>`).join('');
  quick.addEventListener('click', e => {
    const b = e.target.closest('[data-q]'); if (!b) return;
    text.value = schnell()[+b.dataset.q][1]; text.focus(); text.setSelectionRange(text.value.length, text.value.length);
  });

  /* ---------- Ordner „KI-Dateien“: Dateien mit einem Klick anhängen ---------- */
  const ein = $('#kiein');
  let einListe = [];
  async function dateienZeigen(){
    if (!S.ki || amRechner()) { ein.innerHTML = ''; return; }
    einListe = await api('kiEingang').catch(() => []);
    const dran = new Set(z.anhaenge.map(a => a.quelle));
    const kopf = `<div class="kehd">${ICON.kiIn}<b>KI-Dateien</b><a data-ein="ordner">Ordner öffnen</a></div>`;
    ein.innerHTML = kopf + (einListe.length
      ? `<div class="kel">${einListe.slice(0, 8).map((f, i) => `<button class="kadd${dran.has(f.path) ? ' dran' : ''}" data-ein="${i}" title="${esc(f.name)} anhängen">${dran.has(f.path) ? '✓' : '+'} ${esc(f.name)}</button>`).join('')}`
        + (einListe.length > 8 ? `<button class="kadd" data-ein="ordner">… ${einListe.length - 8} weitere</button>` : '') + '</div>'
      : '<p>Leg PDFs, Fotos, Word- oder .tns-Dateien in diesen Ordner. Dann hängst du sie hier mit einem Klick an.</p>');
  }
  ein.addEventListener('click', async e => {
    const b = e.target.closest('[data-ein]'); if (!b) return;
    if (b.dataset.ein === 'ordner') return navigate(S.ki.eingang);
    const f = einListe[+b.dataset.ein]; if (!f) return;
    const schon = z.anhaenge.findIndex(a => a.quelle === f.path);
    if (schon >= 0) z.anhaenge.splice(schon, 1);
    else { try { const [a] = await api('kiAnhaengen', { paths: [f.path] }); z.anhaenge.push({ ...a, quelle: f.path }); } catch (err) { return error(err); } }
    renderChips(); dateienZeigen();
  });

  /* ---------- Anhänge ---------- */
  function renderChips(){
    chips.innerHTML = z.anhaenge.map((a, i) => `<span class="kchip">${esc(a.name)}<button data-x="${i}" title="Entfernen">×</button></span>`).join('');
    chips.hidden = !z.anhaenge.length;
  }
  chips.addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (b) { z.anhaenge.splice(+b.dataset.x, 1); renderChips(); dateienZeigen(); } });
  async function anhaengen(paths){
    if (!paths.length) return;
    const zz = z;
    try { zz.anhaenge.push(...await api('kiAnhaengen', { paths })); renderChips(); }
    catch (e) { error(e); }
  }
  $('#kiclip').addEventListener('click', async () => {
    const zz = z, r = await api('kiDateiWaehlen').catch(error);
    if (r && r.length) { zz.anhaenge.push(...r); renderChips(); }
  });
  // Fotos mit ⌘V / Strg+V ins Eingabefeld einfügen (z. B. ein Foto der Aufgabe)
  const alsUrl = f => new Promise((ok, nein) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => nein(new Error('Das Bild konnte nicht gelesen werden.')); r.readAsDataURL(f); });
  text.addEventListener('paste', async e => {
    const bilder = [...(e.clipboardData && e.clipboardData.files || [])].filter(f => /^image\/(png|jpeg|gif|webp)$/.test(f.type));
    if (!bilder.length) return;
    e.preventDefault();
    const zz = z;
    try {
      for (const f of bilder.slice(0, 4)) zz.anhaenge.push(await api('kiBild', { name: f.name && !/^image\./.test(f.name) ? f.name : 'Foto', url: await alsUrl(f) }));
      renderChips();
    } catch (err) { error(err); }
  });

  /* ---------- Rechner-Bildschirm mitschicken (nur am Rechner) ---------- */
  const live = $('#kilive'), liveCtx = live.getContext('2d'), bildBox = $('#kibild'), bildAn = $('#kibildan');
  let festgehalten = [];   // zusätzliche Bilder (data:-URLs), z. B. ältere Zeilen vor dem Hochblättern
  let quelle = null;
  const liveMalen = () => {
    if (!quelle || !amRechner() || !z.open || bildBox.hidden) return;
    if (live.width !== quelle.width || live.height !== quelle.height) { live.width = quelle.width; live.height = quelle.height; }
    liveCtx.drawImage(quelle, 0, 0);
  };
  CTL.onFrame(src => { quelle = src; liveMalen(); });
  function bildZeigen(){
    bildBox.hidden = !amRechner();
    if (!amRechner()) return;
    bildBox.classList.toggle('aus', !bildAn.checked);
    const thumbs = festgehalten.map((u, i) => `<figure><img src="${u}" alt=""><button class="x" data-weg="${i}" title="Entfernen">×</button><figcaption>Bild ${i + 1}</figcaption></figure>`).join('');
    $('#kithumbs').querySelectorAll('figure:not(.kblive)').forEach(f => f.remove());
    $('#kithumbs').insertAdjacentHTML('afterbegin', thumbs);
    $('#kifest').disabled = !bildAn.checked || festgehalten.length >= 3;
    $('#kiformelrow').hidden = !CTL.formula();
    liveMalen();
  }
  bildAn.addEventListener('change', bildZeigen);
  $('#kifest').addEventListener('click', () => {
    try { festgehalten.push(CTL.snap()); bildZeigen(); toast('Bild festgehalten. Du kannst am Rechner jetzt weiterblättern.'); }
    catch (e) { error(e); }
  });
  $('#kithumbs').addEventListener('click', e => { const b = e.target.closest('[data-weg]'); if (b) { festgehalten.splice(+b.dataset.weg, 1); bildZeigen(); } });
  text.addEventListener('focus', () => { if (amRechner()) $('#kiformelrow').hidden = !CTL.formula(); });
  // Hineinziehen: aus dem Finder/Explorer oder aus der Dateiliste der App
  box.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; box.classList.add('kdrop'); });
  box.addEventListener('dragleave', e => { if (!box.contains(e.relatedTarget)) box.classList.remove('kdrop'); });
  box.addEventListener('drop', e => {
    e.preventDefault(); e.stopPropagation(); box.classList.remove('kdrop');
    if (S.drag) { const p = S.drag.filter(x => !(itemByPath(x) || {}).dir); S.drag = null; return anhaengen(p); }
    const paths = [...e.dataTransfer.files].map(f => window.nspire.pathForFile && window.nspire.pathForFile(f)).filter(Boolean);
    anhaengen(paths);
  });

  /* ---------- Senden ---------- */
  async function datenschutz(){
    if (!st) { try { await refresh(); } catch (e) { error(e); return false; } }   // Senden, bevor die Leiste fertig geladen ist
    if (st.hinweis) return true;
    const a = st.liste.find(x => x.id === st.anbieter);
    const ok = await dialog({ title: 'Bevor du loslegst', html: `Deine Nachrichten und angehängten Dateien gehen an <b>${esc(a.name)}</b> und werden dort verarbeitet. Es gelten die Bedingungen des Anbieters; die Kosten laufen über deinen API-Schlüssel.<br><br><small>Hänge nichts an, was nicht geteilt werden darf (z. B. Noten oder persönliche Daten anderer).</small>`,
      buttons: [{ label: 'Abbrechen', value: false }, { label: 'Verstanden', value: true, primary: true }] });
    if (ok) { st = await api('kiEinstellen', { hinweis: true }); }
    return ok;
  }
  // auto: { text, bilder } – Nachricht der App selbst (z. B. nach „Ausrechnen & prüfen“), ohne Eingabefeld
  async function senden(auto){
    const zz = z, rechner = amRechner();
    if (zz.busy) return;
    const eingabe = auto ? '' : text.value.trim();
    // Am Rechner: festgehaltene Bilder (ältere Zeilen) zuerst, dann der Bildschirm von jetzt
    const schirm = [];
    if (auto) schirm.push(...auto.bilder);
    else if (rechner && bildAn.checked) { schirm.push(...festgehalten); try { schirm.push(CTL.snap()); } catch {} }
    let t = auto ? auto.text : eingabe;
    const formel = !auto && rechner && $('#kiformel').checked ? CTL.formula() : '';
    if (formel) t += (t ? '\n\n' : '') + 'In „Formel schreiben“ steht:\n' + formel;
    if (!auto && rechner && !eingabe && (schirm.length || zz.anhaenge.length || formel)) t = 'Wo liegt der Fehler in meiner Eingabe?' + (formel ? '\n\n' + t : '');
    if (!t && !zz.anhaenge.length) return;
    if (!await datenschutz()) return;
    zz.busy = true; $('#kisend').disabled = true;
    const mit = auto ? [] : zz.anhaenge.slice();
    try {
      for (let i = 0; i < schirm.length; i++)
        mit.push({ ...await api('kiBild', { name: schirm.length > 1 ? `Rechner-Bildschirm ${i + 1}` : 'Rechner-Bildschirm', url: schirm[i] }), schirm: true });
    } catch (e) { zz.busy = false; if (zz === z) renderAll(); return error(e); }
    anfrage = Math.random().toString(36).slice(2); stand = { text: '', seiten: 0 };
    zz.nachrichten.push({ rolle: 'user', text: t, anhaenge: mit.map(a => ({ name: a.name })) });
    if (!auto) { text.value = ''; zz.anhaenge = []; }
    renderChips(); renderAll(); dateienZeigen();
    try {
      const r = await api('kiSenden', { gespraech: zz.gespraech, text: t, anhaenge: mit.map(a => a.id), anfrage, modus: rechner ? 'fehler' : 'dokument' });
      zz.gespraech = r.gespraech;
      zz.nachrichten[zz.nachrichten.length - 1] = r.frage;
      zz.nachrichten.push(r.antwort);
      if (rechner && !auto) festgehalten = [];
    } catch (e) {
      // Nachricht zurück ins Eingabefeld, damit nichts verloren geht (Bildschirmbilder werden beim nächsten Senden neu gemacht)
      zz.nachrichten.pop(); if (!auto) zz.anhaenge = mit.filter(a => !a.schirm); zz.busy = false;
      if (zz === z) { if (!text.value.trim()) text.value = eingabe; renderChips(); renderAll(); dateienZeigen(); bildZeigen(); }
      if (/Abgebrochen/.test(e && e.message || '')) return toast('Abgebrochen – deine Nachricht steht wieder im Eingabefeld.');
      return error(e);
    }
    zz.busy = false;
    if (zz === z) { renderAll(); bildZeigen(); }
  }
  $('#kisend').addEventListener('click', () => senden());
  text.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); senden(); }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); toggle(false); }
  });

  /* ---------- Dokument speichern ---------- */
  msgs.addEventListener('click', async e => {
    const act = e.target.closest('[data-act]'); if (!act) return;
    if (act.dataset.act === 'stop') return api('kiAbbrechen');
    if (act.dataset.act === 'set') return einstellungen();
    if (act.dataset.act === 'oeffnen') return SORT.show(act.dataset.path);
    if (act.dataset.act === 'ordner') return navigate(act.dataset.path);
    if (act.dataset.act === 'formel' || act.dataset.act === 'tippen' || act.dataset.act === 'pruefen') {
      const kk = act.closest('.kkor'), k = z.nachrichten[+kk.dataset.i].korrektur;
      if (act.dataset.act === 'formel') return CTL.toFormula(k);
      if (act.dataset.act === 'pruefen') {
        if (z.busy) return toast('Die KI antwortet gerade noch.');
        act.disabled = true;
        try {
          const bild = await CTL.runForKi(k);
          if (bild) {
            kk.querySelector('.kdone').textContent = '✓ Ausgerechnet. Die KI vergleicht das Ergebnis …';
            await senden({ bilder: [bild], text: 'Ich habe deine richtige Eingabe am Rechner mit Enter ausgerechnet. Das Bild zeigt den Bildschirm danach. Stimmt das Ergebnis mit deinem „Ergebnis zur Kontrolle“ und mit der Aufgabe überein? Wenn nicht: Wo liegt der Unterschied, und was ist richtig?' });
          }
        } catch (err) { error(err); }
        act.disabled = !calcReady();
        return;
      }
      act.disabled = true;
      try { if (await CTL.typeForKi(k)) kk.querySelector('.kdone').textContent = '✓ Eingetippt. Am Rechner ansehen und mit Enter bestätigen.'; }
      catch (err) { error(err); }
      act.disabled = !calcReady();
      return;
    }
    const card = act.closest('.kdoc'), d = z.nachrichten[+card.dataset.i].dokument;
    const dest = act.dataset.act === 'rechner' ? (calcReady() && S.calc.root.path) : act.dataset.act === 'ki' ? S.ki && S.ki.ausgang : S.cwd;
    if (!dest) return toast('Kein Rechner angeschlossen.');
    act.disabled = true;
    try {
      const p = await api('kiSpeichern', { dokument: d, dest });
      const wo = act.dataset.act === 'rechner' ? 'auf dem Rechner' : `in „${rootOf(dest).path === dest ? rootOf(dest).name : base(dest)}“`;
      card.querySelector('.kdone').innerHTML = `✓ ${esc(base(p))} liegt ${esc(wo)}. <a data-act="oeffnen" data-path="${esc(p)}">Ansehen</a>`
        + (act.dataset.act === 'rechner' || dest === S.cwd ? '' : ` · <a data-act="ordner" data-path="${esc(dest)}">Ordner öffnen</a>`);
      if (dest === S.cwd) { await load(true); selectOnly([p]); } else if (!isCalcPath(dest)) await load(true, 'soft');
    } catch (err) { error(err); }
    act.disabled = false;
  });

  /* ---------- Neues Gespräch, Verlauf ---------- */
  function neu(){ if (z.busy) return; z.gespraech = null; z.nachrichten = []; z.anhaenge = []; if (amRechner()) festgehalten = []; renderChips(); renderAll(); dateienZeigen(); bildZeigen(); text.focus(); }
  $('#kineu').addEventListener('click', neu);
  $('#kiverl').addEventListener('click', async e => {
    const liste = await api('kiVerlauf').catch(error); if (!liste) return;
    const r = e.currentTarget.getBoundingClientRect();
    // Am Rechner nur die Gespräche von „KI fragen“, sonst nur die der KI-Leiste
    const items = liste.filter(g => (g.modus === 'fehler') === amRechner()).slice(0, 20).map(g => ({ label: g.titel || 'Ohne Titel', key: new Date(g.zeit).toLocaleDateString('de'), run: () => laden(g.id) }));
    if (!items.length) items.push({ label: 'Noch keine Gespräche', off: true });
    else items.push('-', { label: 'Verlauf löschen …', run: verlaufLoeschen });
    popup(items, r.right - 260, r.bottom + 4);
  });
  async function laden(id){
    if (z.busy) return;
    const zz = z, g = await api('kiGespraech', { id }).catch(error); if (!g) return;
    zz.gespraech = g.id; zz.nachrichten = g.nachrichten; zz.anhaenge = []; renderChips(); renderAll();
  }
  async function verlaufLoeschen(){
    const ok = await dialog({ title: 'Verlauf löschen', html: 'Alle gespeicherten KI-Gespräche auf diesem Computer löschen?<br><small>Gespeicherte Dokumente bleiben erhalten.</small>',
      buttons: [{ label: 'Abbrechen', value: false }, { label: 'Löschen', value: true, primary: true }] });
    if (!ok) return;
    await api('kiLoeschen', { alle: true });
    for (const o of Object.values(orte)) if (!o.busy) { o.gespraech = null; o.nachrichten = []; }
    neu(); toast('KI-Verlauf gelöscht.');
  }
  // Einfaches Aufklappmenü (gleiche Optik wie die Menüs der App)
  function popup(items, x, y){
    closeMenu();
    const m = el('div', 'menu');
    for (const it of items) {
      if (it === '-') { m.appendChild(el('div', 'msep')); continue; }
      const mi = el('div', 'mi' + (it.off ? ' dis' : ''), `<span>${esc(it.label)}</span><span class="k">${esc(it.key || '')}</span>`);
      mi.addEventListener('mouseup', ev => { ev.stopPropagation(); if (it.off) return; closeMenu(); it.run(); });
      m.appendChild(mi);
    }
    m.style.left = Math.max(8, Math.min(x, innerWidth - 270)) + 'px'; m.style.top = y + 'px';
    m.addEventListener('mousedown', ev => ev.stopPropagation());
    document.body.appendChild(m); openMenu = { el: m };
  }

  /* ---------- Einstellungen: Schlüssel und Modelle ---------- */
  async function einstellungen(){
    st = await api('kiStatus');
    const block = a => `<div class="kset" data-id="${a.id}"><div class="kshd"><b>${esc(a.name)}</b><span class="${a.schluessel ? 'ok' : 'warn'}">${a.schluessel ? '✓ Schlüssel gespeichert' : a.neuEintragen ? 'Bitte neu eintragen' : 'Kein Schlüssel'}</span></div>
      ${a.schluessel ? '' : `<p class="kanl">${esc(a.anleitung)}</p>`}
      <div class="ksrow"><input type="password" placeholder="${a.schluessel ? 'Neuen Schlüssel einfügen' : 'API-Schlüssel einfügen'}" autocomplete="off" spellcheck="false"><button class="btn" data-k="save">Prüfen und speichern</button></div>
      <div class="ksrow"><label>Modell <select data-k="model"><option>${esc(a.model || '–')}</option></select></label><span class="grow"></span>${a.schluessel ? '<button class="btn" data-k="del">Schlüssel entfernen</button>' : ''}<a data-k="link">Schlüssel holen ↗</a></div></div>`;
    const pr = dialog({ title: 'KI-Einstellungen', html: (st.verschluesselung ? '' : '<p class="warn">Auf diesem Computer kann die App Schlüssel nicht sicher ablegen.</p>')
      + st.liste.map(block).join('') + '<p class="hint">Schlüssel werden verschlüsselt auf diesem Computer gespeichert (Mac: im App-Profil, nur für deinen Benutzer lesbar; Windows: mit Windows-Datenschutz) und verlassen ihn nur zum jeweiligen Anbieter. Gemini hat ein kostenloses Kontingent; Claude und ChatGPT rechnen pro Anfrage ab (meist wenige Cent).</p>',
      buttons: [{ label: 'Fertig', value: true, primary: true }] });
    const dlg = document.querySelector('.modal .dlg'); dlg.classList.add('kidlg');
    for (const a of st.liste) {
      const b = dlg.querySelector(`.kset[data-id="${a.id}"]`), selM = b.querySelector('select');
      if (a.schluessel) api('kiModelle', { anbieter: a.id }).then(ids => {
        if (!ids.length) return;
        selM.replaceChildren(...ids.map(i => { const o = el('option', '', esc(i)); o.value = i; return o; }));
        selM.value = ids.includes(a.model) ? a.model : ids[0];
      }).catch(() => {});
      selM.addEventListener('change', () => api('kiEinstellen', { fuer: a.id, model: selM.value }).catch(error));
      b.querySelector('[data-k="link"]').addEventListener('click', () => api('openLink', { url: a.url }).catch(error));
      const inp = b.querySelector('input'), save = b.querySelector('[data-k="save"]');
      const speichern = async () => {
        if (!inp.value.trim()) return inp.focus();
        save.disabled = true; save.textContent = 'Prüfe …';
        try { await api('kiSchluessel', { anbieter: a.id, key: inp.value }); inp.value = ''; document.querySelector('.modal').remove(); toast(`Schlüssel für ${a.name} gespeichert.`); await refresh(); return einstellungen(); }
        catch (e) { save.disabled = false; save.textContent = 'Prüfen und speichern'; error(e); }
      };
      save.addEventListener('click', speichern);
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); speichern(); } });
      const del = b.querySelector('[data-k="del"]');
      if (del) del.addEventListener('click', async () => { await api('kiSchluessel', { anbieter: a.id, key: '' }); document.querySelector('.modal').remove(); await refresh(); einstellungen(); });
    }
    await pr;
    refresh();
  }
  $('#kiset').addEventListener('click', einstellungen);
  $('#kimodel').addEventListener('click', einstellungen);
  $('#kizu').addEventListener('click', () => toggle(false));

  return { toggle, refresh, dateienZeigen, ort: ortWechseln, get open(){ return z.open; }, anhaengen,
    _state: () => ({ ort, gespraech: z.gespraech, nachrichten: z.nachrichten, anhaenge: z.anhaenge, busy: z.busy, festgehalten: festgehalten.length }) };
})();
