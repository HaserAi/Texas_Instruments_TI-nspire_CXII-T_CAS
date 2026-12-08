/* ---------- Maus und Trackpad auf dem Bildschirm ----------
   Über das Kabel lässt sich kein Mauszeiger setzen, nur Tasten. Deshalb:
   Ziehen und Scrollen wirken wie Wischen auf dem Touchpad (Pfeiltasten), ein Klick auf eine Zeile eines Menüs
   bewegt die blaue Markierung dorthin und drückt Enter, ein Klick anderswo ist der Touchpad-Klick. */
'use strict';
const HIGHLIGHT_BLUE = [33, 121, 206];   // Farbe der Markierung in Menüs und Listen

// Blaue Markierungsbalken im Bild finden: [{x0, x1, y0, y1}]
function findHighlights({ data, width, height }){
  const blue = i => Math.abs(data[i] - HIGHLIGHT_BLUE[0]) < 28 && Math.abs(data[i + 1] - HIGHLIGHT_BLUE[1]) < 28 && Math.abs(data[i + 2] - HIGHLIGHT_BLUE[2]) < 28;
  const bars = [];
  for (let y = 0; y < height; y++) {
    let x0 = -1, last = -1, count = 0;
    const close = () => {
      const w = last - x0 + 1;
      if (x0 >= 0 && w >= 48 && count >= w * .35) {
        const b = bars.find(b => b.y1 === y - 1 && Math.min(b.x1, last) - Math.max(b.x0, x0) > .7 * Math.min(b.x1 - b.x0, w));
        if (b) { b.y1 = y; b.x0 = Math.min(b.x0, x0); b.x1 = Math.max(b.x1, last); }
        else bars.push({ x0, x1: last, y0: y, y1: y });
      }
      x0 = -1; count = 0;
    };
    for (let x = 0; x < width; x++) {
      if (!blue((y * width + x) * 4)) continue;
      if (x0 >= 0 && x - last > 14) close();      // Lücken durch Buchstaben überbrücken
      if (x0 < 0) x0 = x;
      last = x; count++;
    }
    close();
  }
  return bars.filter(b => b.y1 - b.y0 >= 9 && b.y1 - b.y0 <= 34);
}

// Startbildschirm: zwei Spalten mit Kurztasten. Erkannt am schwarzen Grund ohne Fenster darüber.
function homeKey({ data, width, height }, x, y){
  let black = 0, white = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] < 24 && data[i + 1] < 24 && data[i + 2] < 24) black++;
    else if (data[i] > 232 && data[i + 1] > 232 && data[i + 2] > 232) white++;
  }
  if (black < width * height * .7 || white > width * height * .06) return null;
  const row = Math.floor((y - 53) / 20);
  const keys = x < 156 ? 'ab' : '12345';
  return row >= 0 && row < keys.length ? keys[row] : null;
}

function attachMouse(box, canvas, io){
  // io: press(keys), busy(), frame() → ImageData|null, freshFrame() → Promise, send(keys) → Promise
  const STEP = 14, WHEEL = 40;
  let drag = null, wheelX = 0, wheelY = 0, wheelT = 0, selecting = false;
  const point = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * 320 / r.width, y: (e.clientY - r.top) * 240 / r.height }; };

  box.addEventListener('pointerdown', e => {
    if (e.button !== 0 || (e.ctrlKey && /Mac/.test(navigator.platform))) return;   // Mac: ctrl+Klick ist Rechtsklick
    try { box.setPointerCapture(e.pointerId); } catch {}   // Ziehen auch außerhalb des Bildes
    drag = { ...point(e), moved: false };
  });
  box.addEventListener('pointermove', e => {
    if (!drag) return;
    const p = point(e), dx = p.x - drag.x, dy = p.y - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 7) return;
    drag.moved = true;
    const horizontal = Math.abs(dx) > Math.abs(dy), d = horizontal ? dx : dy;
    if (Math.abs(d) < STEP || io.busy()) return;
    io.press([horizontal ? (d < 0 ? 'LEFT' : 'RIGHT') : (d < 0 ? 'UP' : 'DOWN')]);
    drag.x = p.x; drag.y = p.y;
  });
  box.addEventListener('pointerup', e => {
    const d = drag; drag = null;
    if (!d || d.moved || e.button !== 0) return;
    ripple(e); click(point(e));
  });
  box.addEventListener('pointercancel', () => drag = null);
  box.addEventListener('auxclick', e => { if (e.button === 3) io.press(['ESC']); });
  box.addEventListener('contextmenu', e => { e.preventDefault(); ripple(e); io.press(['CTRL_MENU']); });
  box.addEventListener('wheel', e => {
    e.preventDefault();
    const now = Date.now();
    if (now - wheelT > 250) { wheelX = 0; wheelY = 0; }
    wheelT = now;
    const unit = e.deltaMode === 1 ? WHEEL : 1;
    wheelX += e.deltaX * unit; wheelY += e.deltaY * unit;
    const horizontal = Math.abs(wheelX) > Math.abs(wheelY), d = horizontal ? wheelX : wheelY;
    if (Math.abs(d) < WHEEL || io.busy()) return;   // nicht auf Vorrat sammeln, sonst läuft die Liste nach
    io.press([horizontal ? (d < 0 ? 'LEFT' : 'RIGHT') : (d < 0 ? 'UP' : 'DOWN')]);
    wheelX = 0; wheelY = 0;
  }, { passive: false });

  function ripple(e){
    const r = box.getBoundingClientRect(), dot = document.createElement('div');
    dot.className = 'ripple';
    dot.style.left = (e.clientX - r.left - box.clientLeft) + 'px'; dot.style.top = (e.clientY - r.top - box.clientTop) + 'px';
    box.append(dot); setTimeout(() => dot.remove(), 450);
  }

  // Schritt für Schritt zur angeklickten Zeile – nach jedem Schritt wird nachgesehen.
  // Enter kommt nur, wenn die Markierung wirklich dort angekommen ist.
  async function click({ x, y }){
    if (selecting) return;
    const img = io.frame(); if (!img) return;
    const home = homeKey(img, x, y);
    if (home) return io.press([{ cp: home.charCodeAt(0) }]);
    const inColumn = b => x >= b.x0 - 3 && x <= b.x1 + 3;
    const nearest = list => list.filter(inColumn).sort((a, b) => Math.abs((a.y0 + a.y1) / 2 - y) - Math.abs((b.y0 + b.y1) / 2 - y))[0];
    let bar = nearest(findHighlights(img));
    if (!bar) return io.press(['CLICK']);
    selecting = true;
    try {
      for (let step = 0; step < 24; step++) {
        if (y >= bar.y0 - 1 && y <= bar.y1 + 1) return await io.send(['ENTER']);
        const down = y > bar.y1;
        await io.send([down ? 'DOWN' : 'UP']);
        const next = nearest(findHighlights(await io.freshFrame()));
        if (!next || (down ? next.y0 <= bar.y0 : next.y0 >= bar.y0)) return;   // nichts bewegt sich: nichts auslösen
        if (down ? next.y0 > y + 1 : next.y1 < y - 1) return;                  // vorbei (z. B. Klick auf eine Trennlinie)
        bar = next;
      }
    } catch (e) { toast(e.message); }
    finally { selecting = false; }
  }
}
