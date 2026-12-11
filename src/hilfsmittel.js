/* ---------- Hilfsmittel: Vorlagen, Symbole und Befehle ----------
   Wie der Reiter „Hilfsmittel“ der TI-Software. Ein Klick fügt in das Eingabefeld ein, das zuletzt den
   Fokus hatte (Notes, Python, Programm, Tabelle, „Formel schreiben“). Schreibweise wie auf dem Rechner;
   „|“ markiert, wo die Einfügemarke danach steht. */
'use strict';
const HILF = (() => {
  const GROUPS = [
    { title: 'Vorlagen', cls: 'tpl', items: [
      ['▫⁄▫', '(|)/()', 'Bruch'],
      ['▫ⁿ', '(|)^()', 'Potenz'],
      ['√▫', '√(|)', 'Quadratwurzel'],
      ['ⁿ√▫', 'root(|,n)', 'n-te Wurzel: root(Zahl, n)'],
      ['|▫|', 'abs(|)', 'Betrag'],
      ['ln', 'ln(|)', 'Natürlicher Logarithmus'],
      ['log_b', 'log(|,b)', 'Logarithmus zur Basis b: log(x, b)'],
      ['d/dx', 'd(|,x)', 'Ableitung nach x: d(Term, x)'],
      ['∫', '∫(|,x)', 'Stammfunktion: ∫(Term, x)'],
      ['∫ₐᵇ', '∫(|,x,a,b)', 'Bestimmtes Integral von a bis b: ∫(Term, x, a, b)'],
      ['Σ', 'Σ(|,k,1,n)', 'Summe für k = 1 bis n: Σ(Term, k, 1, n)'],
      ['Π', 'Π(|,k,1,n)', 'Produkt für k = 1 bis n: Π(Term, k, 1, n)'],
      ['lim', 'limit(|,x,0)', 'Grenzwert für x → 0: limit(Term, x, 0)'],
      ['[▫▫]', '[[|,][,]]', 'Matrix 2 × 2'],
      ['[▫▫▫]', '[[|,,][,,][,,]]', 'Matrix 3 × 3'],
      ['[▫,▫]', '[|,]', 'Vektor'],
      ['{▫', 'piecewise(|,x<0,,x≥0)', 'Stückweise definierte Funktion: piecewise(Term1, Bedingung1, Term2, Bedingung2)'],
      ['(ⁿₖ)', 'nCr(|,k)', 'Binomialkoeffizient „n über k“: nCr(n, k)']
    ] },
    { title: 'Gleichungen und Terme', cls: 'cmd', items: [
      ['solve', 'solve(|,x)', 'Gleichung nach x lösen: solve(x^2=4, x)'],
      ['System', 'solve(| and ,{x,y})', 'Gleichungssystem: solve(x+y=3 and x-y=1, {x,y})'],
      ['zeros', 'zeros(|,x)', 'Nullstellen: zeros(x^2-4, x)'],
      ['nSolve', 'nSolve(|,x)', 'Näherungsweise lösen: nSolve(cos(x)=x, x)'],
      ['factor', 'factor(|)', 'Faktorisieren'],
      ['expand', 'expand(|)', 'Ausmultiplizieren'],
      ['approx', 'approx(|)', 'Als Dezimalzahl'],
      ['exact', 'exact(|)', 'Exakt (Bruch, Wurzel)'],
      ['fMax', 'fMax(|,x)', 'Stelle des Maximums'],
      ['fMin', 'fMin(|,x)', 'Stelle des Minimums'],
      ['Tangente', 'tangentLine(|,x,a)', 'Tangente an der Stelle a: tangentLine(Term, x, a)'],
      ['ggT', 'gcd(|,)', 'Größter gemeinsamer Teiler'],
      ['kgV', 'lcm(|,)', 'Kleinstes gemeinsames Vielfaches'],
      ['mod', 'mod(|,)', 'Rest bei der Division'],
      ['round', 'round(|,2)', 'Runden auf 2 Stellen'],
      ['mean', 'mean(|)', 'Mittelwert einer Liste: mean({1,2,3})'],
      ['median', 'median(|)', 'Median einer Liste'],
      ['σ', 'stDevSamp(|)', 'Standardabweichung (Stichprobe)']
    ] },
    { title: 'Symbole', cls: 'sym', items: ['π', 'θ', '∞', '°', '≠', '≤', '≥', '→', '∠', '!', '²', '³', '√', '∫', 'Σ', 'Π', '|'].map(s => [s, s]) },
    { title: 'Griechisch', cls: 'sym', items: ['α', 'β', 'γ', 'δ', 'ε', 'ζ', 'η', 'λ', 'μ', 'ν', 'ξ', 'ρ', 'σ', 'τ', 'φ', 'χ', 'ψ', 'ω', 'Γ', 'Δ', 'Θ', 'Λ', 'Φ', 'Ψ', 'Ω'].map(s => [s, s]) }
  ];

  // Zuletzt benutztes Eingabefeld (nicht die Suche, nicht schreibgeschützt)
  let last = null;
  const isField = t => t && t.isConnected && !t.readOnly && !t.disabled && t.id !== 'search'
    && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && /^(text|search|)$/.test(t.type || '')) || t.isContentEditable);
  document.addEventListener('focusin', e => { if (isField(e.target)) last = e.target.isContentEditable ? e.target.closest('[contenteditable="true"]') || e.target : e.target; });

  function insertInto(field, tpl){
    const at = tpl.indexOf('|'), text = tpl.replace('|', ''), back = at < 0 ? 0 : text.length - at;
    field.focus();
    if (field.isContentEditable) {
      document.execCommand('insertText', false, text);
      const s = getSelection(); for (let i = 0; i < back; i++) s.modify('move', 'backward', 'character');
    } else {
      const a = field.selectionStart ?? field.value.length, b = field.selectionEnd ?? a;
      field.setRangeText(text, a, b, 'end');
      const p = a + text.length - back; field.setSelectionRange(p, p);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }

  // Palette bauen. target(): Feld, in das eingefügt wird (oder null). empty: Hinweis, wenn kein Feld da ist
  function palette({ target, empty, compact }){
    const box = el('div', 'hilf' + (compact ? ' compact' : ''));
    for (const g of GROUPS) {
      const sec = el('section'); sec.appendChild(el('h4', '', g.title));
      const grid = el('div', 'hgrid ' + g.cls);
      for (const [label, tpl, tip] of g.items) {
        const b = el('button', 'hb', label);
        b.type = 'button'; b.title = (tip ? tip + ' · ' : '') + 'Fügt ein: ' + tpl.replace('|', '');
        b.addEventListener('mousedown', e => e.preventDefault());       // Fokus bleibt im Eingabefeld
        b.addEventListener('click', () => {
          const f = target();
          if (!f) return toast(empty);
          insertInto(f, tpl);
        });
        grid.appendChild(b);
      }
      sec.appendChild(grid); box.appendChild(sec);
    }
    box.appendChild(el('p', 'hhint', 'Schreibweise wie auf dem Rechner. Im Formelfeld tippt die App das am Rechner ein.'));
    return box;
  }
  const lastIn = root => () => (last && last.isConnected && root.contains(last) && isField(last) ? last : null);
  return { palette, insertInto, lastIn, get last(){ return last; } };
})();
