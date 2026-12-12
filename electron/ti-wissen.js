'use strict';
/* Wissen über den TI-Nspire CX II-T CAS für „KI fragen“ am Rechner.
   - kontext(): Kurzanleitung (in eigenen Worten nach den Schul-Anleitungen und dem TI-Handbuch),
     die Aufrufformen der wichtigsten Befehle und die Fehlermeldungen des Rechners – wird an den Systemprompt gehängt.
   - pruefen(korrektur): prüft die vorgeschlagene Eingabe, bevor sie die Person sieht
     (tippbar, Klammern, Befehl existiert, Anzahl Argumente, Komma statt Dezimalpunkt, fehlendes Malzeichen).
   Die Befehlsliste (ti-befehle.json) enthält nur Fakten: Namen, Aufrufformen, Meldungstexte. */
const { textToStrokes } = require('./keys');
const DATEN = require('./ti-befehle.json');

const BEKANNT = new Set(DATEN.namen.map(n => n.toLowerCase()));
const LETTER = 'A-Za-zÄÖÜäöüΔθσμχ';
const NAME_RE = new RegExp(`[${LETTER}][${LETTER}0-9_⁻¹²►]*`, 'g');

// Mindest- und Höchstzahl der Argumente aus den Aufrufformen, z. B. „solve(Gleichung, Var)“ → 2…2
function stellen(sig){
  const a = sig.indexOf('('), z = sig.lastIndexOf(')');
  if (a < 1 || z < a) return null;
  const innen = sig.slice(a + 1, z);
  let eckig = 0, rund = 0, pflicht = 0, frei = 0, offen = false;
  for (const ch of innen) {
    if (ch === '[') eckig++; else if (ch === ']') eckig--;
    else if ('({'.includes(ch)) rund++; else if (')}'.includes(ch)) rund--;
    else if (ch === ',' && rund === 0) { if (eckig) frei++; else pflicht++; }
    else if (ch === '…' && eckig) offen = true;
  }
  const ohneOptional = innen.replace(/\[[^\]]*(\[[^\]]*\][^\]]*)*\]/g, '').trim();
  const min = ohneOptional ? pflicht + 1 : 0;
  const max = offen ? Infinity : min + frei + (ohneOptional ? 0 : 1);
  return { min, max };
}
const ARGUMENTE = {};
for (const [n, formen] of Object.entries(DATEN.syntax)) {
  const st = formen.filter(f => f.startsWith(n + '(')).map(stellen).filter(Boolean);
  if (st.length) ARGUMENTE[n.toLowerCase()] = { min: Math.min(...st.map(s => s.min)), max: Math.max(...st.map(s => s.max)), formen };
}

// Argumente eines Aufrufs ab der öffnenden Klammer zählen; gibt { args, ende } oder null (Klammer offen)
function aufruf(z, auf){
  let tiefe = 0, args = [''], i = auf;
  for (; i < z.length; i++) {
    const ch = z[i];
    if ('([{'.includes(ch)) { tiefe++; if (tiefe === 1) continue; }
    else if (')]}'.includes(ch)) { tiefe--; if (tiefe === 0) break; }
    else if (ch === ',' && tiefe === 1) { args.push(''); continue; }
    args[args.length - 1] += ch;
  }
  if (tiefe !== 0) return null;
  if (args.length === 1 && !args[0].trim()) args = [];
  return { args, ende: i };
}

function klammern(z){
  const paar = { ')': '(', ']': '[', '}': '{' }, stapel = [];
  for (const ch of z) {
    if ('([{'.includes(ch)) stapel.push(ch);
    else if (paar[ch]) {
      if (stapel.pop() !== paar[ch]) return `Zu „${ch}“ fehlt die passende öffnende Klammer.`;
    }
  }
  return stapel.length ? `Es fehlt ${stapel.length === 1 ? 'eine schliessende Klammer' : stapel.length + ' schliessende Klammern'} zu „${stapel[stapel.length - 1]}“.` : '';
}

// Selbst definierte Funktionen in der Korrektur: „f(x):=…“ oder „Define f(x)=…“
function eigene(text){
  const s = new Set();
  for (const m of text.matchAll(new RegExp(`(?:^|\\n)\\s*(?:Define\\s+)?([${LETTER}][${LETTER}0-9_]*)\\s*\\([^)]*\\)\\s*:?=`, 'gi'))) s.add(m[1].toLowerCase());
  return s;
}

function pruefen(korrektur){
  const text = String(korrektur || '').trim();
  if (!text) return [];
  const probleme = [], selbst = eigene(text);
  for (const zeile of text.split('\n')) {
    const z = zeile.trim();
    if (!z) continue;
    const vor = probleme.length;
    const { bad } = textToStrokes(z, { mode: 'math' });
    if (bad.length) probleme.push(`„${z}“: Das Zeichen ${bad.map(b => `„${b}“`).join(', ')} gibt es auf dem Rechner nicht.`);
    const k = klammern(z);
    if (k) { probleme.push(`„${z}“: ${k}`); continue; }
    // Dezimalkomma ausserhalb von Klammern (in Klammern trennt das Komma Argumente)
    let tiefe = 0;
    for (let i = 0; i < z.length; i++) {
      if ('([{'.includes(z[i])) tiefe++; else if (')]}'.includes(z[i])) tiefe--;
      else if (z[i] === ',' && tiefe === 0 && /\d/.test(z[i - 1] || '') && /\d/.test(z[i + 1] || '')) {
        probleme.push(`„${z}“: Komma statt Dezimalpunkt? Auf dem Rechner schreibt man 3.5, das Komma trennt Argumente.`); break;
      }
    }
    // Variablen in dieser Zeile (Namen ohne Klammer dahinter)
    const namen = [...z.matchAll(NAME_RE)].map(m => ({ n: m[0], i: m.index, auf: /^\s*\(/.test(z.slice(m.index + m[0].length)) }));
    const variablen = new Set(namen.filter(x => !x.auf).map(x => x.n.toLowerCase()));
    for (const x of namen) {
      if (!x.auf) continue;
      const n = x.n.toLowerCase();
      if (selbst.has(n)) continue;
      if (!BEKANNT.has(n)) {
        if (/^[a-z]$/i.test(x.n) && variablen.has(n)) probleme.push(`„${z}“: ${x.n}(…) liest der Rechner als Funktion ${x.n}. Malzeichen fehlt: ${x.n}*(…).`);
        else if (!/^[a-z][0-9]*$/i.test(x.n)) probleme.push(`„${z}“: Den Befehl „${x.n}“ gibt es auf dem TI-Nspire nicht.`);
        continue;
      }
      const auf = z.indexOf('(', x.i + x.n.length);
      const a = aufruf(z, auf), soll = ARGUMENTE[n];
      if (!a || !soll) continue;
      const anz = a.args.length;
      if (anz < soll.min) probleme.push(`„${z}“: ${x.n} braucht mehr Argumente. Schreibweise: ${soll.formen[0]}.`);
      else if (anz > soll.max) probleme.push(`„${z}“: ${x.n} hat zu viele Argumente.${soll.max === 1 ? ' Komma statt Dezimalpunkt?' : ''} Schreibweise: ${soll.formen[0]}.`);
      else if (['solve', 'csolve', 'nsolve'].includes(n) && a.args[0] && !/[=<>≤≥≠]|\band\b/.test(a.args[0]) && !/^\s*\{/.test(a.args[0]))
        probleme.push(`„${z}“: Das erste Argument von ${x.n} muss eine Gleichung sein (z. B. …=0).`);
    }
    if (probleme.length > vor + 3) probleme.length = vor + 3;
  }
  return probleme.slice(0, 6);
}

function nachfrage(probleme){
  return 'Automatische Prüfung der App: Deine Eingabe in korrektur kann so am Rechner nicht stimmen:\n' +
    probleme.map(p => '- ' + p).join('\n') +
    '\nKorrigiere korrektur und den Abschnitt „So ist es richtig“. Verwende nur Befehle des TI-Nspire in der Schreibweise aus deiner Befehlsliste. Wenn du sicher bist, dass deine Eingabe stimmt, lass sie und erkläre kurz warum. Antworte wieder vollständig im gleichen Format.';
}

const KURZANLEITUNG = `Wissen zum TI-Nspire CX II-T CAS (nach den Anleitungen der Schule und dem Handbuch von Texas Instruments):

Eingeben
- Die Schule rechnet in der App Notes in einer Math-Box (ctrl+M); Calculator und Scratchpad gehen auch. enter rechnet exakt, ctrl+enter gibt die Näherung als Dezimalzahl (≈).
- Minus und Vorzeichen sind zwei Tasten: (−) für negative Zahlen, − zum Subtrahieren.
- Nach ^ steht der Cursor im Exponenten, bis man mit Pfeil rechts hinausgeht; dasselbe in Bruch- und Wurzelvorlagen. Wer das vergisst, rechnet z. B. 2^(3+1) statt 2^3+1.
- Malzeichen zwischen Variablen nie weglassen: ab ist eine einzige Variable namens ab. 2x ist erlaubt. Ein Produkt ohne Malzeichen hat am Rechner keinen Vorrang: 111s/37s ergibt 3s², gemeint ist 111s/(37s). Lieber eine Klammer zu viel.
- Dezimalpunkt statt Komma: 3.5. Das Komma trennt Argumente, z. B. nCr(42,6).
- Betrag mit abs( oder der Vorlage, Wurzel mit √( bzw. sqrt(, n-te Wurzel mit root(x,n).

Variablen und Funktionen
- Zuweisen mit := (z. B. r:=17) oder Wert, dann ctrl+var (sto→), dann Name. = vergleicht nur.
- Funktionen: f(x):=x^2+2*x oder Define f(x)=x^2+2*x. Für den Graphen f1(x) … f99(x).
- Variablen gelten in allen Seiten desselben Problems. Taste var zeigt die belegten Variablen. Löschen mit DelVar Name. Bei Durcheinander ein neues Problem einfügen (doc ▸ Einfügen ▸ Problem).
- Eine belegte Variable verfälscht spätere Rechnungen: ist x:=3 gespeichert, rechnet solve(…,x) mit 3 statt mit x. Dann DelVar x.
- Variablennamen beginnen nicht mit einer Ziffer; Namen wie e, i, π, ans oder Befehlsnamen sind reserviert.

Einstellungen
- Dokumenteinstellungen: doc ▸ 7 Einstellungen ▸ 2 Dokumenteinstellungen, oder vom Startbildschirm aus: on ▸ 5 Einstellungen ▸ 2 Dokumenteinstellungen. Dort: Angezeigte Ziffern (Float, Fix …), Winkel (Bogenmaß, Grad, Neugrad), Berechnungsmodus (Auto, Exakt, Approximiert), Reell oder Komplex, Vektorformat.
- Oben rechts zeigt der Rechner den Winkelmodus: RAD = Bogenmass, DEG = Grad. Ohne Umstellen geht Grad auch mit dem Gradzeichen: sin(30°). Das Gradzeichen ° liegt auf der Taste π▸ (Symbolpalette); weitere Sonderzeichen mit ctrl+Katalog-Taste oder im Katalog.
- Im Modus Auto kommt ein Bruch heraus, solange in der Aufgabe keine Dezimalzahl steht; mit einer Dezimalzahl (z. B. 1.5) kommt eine Dezimalzahl heraus.
- Gelbes Warndreieck nach dem Vereinfachen: Der Definitionsbereich kann sich geändert haben, z. B. (a^2-9)/(a-3) wird a+3, gilt aber nur für a≠3.

Befehle aus dem Unterricht (Menüpfade gelten in Notes; den Befehlsnamen eintippen geht immer und ist am sichersten)
- solve(Gleichung,x), Notes: menu ▸ 6 ▸ 3 ▸ 1. Einschränkung mit |: solve(x^2=4,x)|x>0. Mehrere Bedingungen mit and, nicht mit or.
- Gleichungssystem: solve(Gl1 and Gl2,x,y) oder die Vorlage für Gleichungssysteme; so viele Variablen wie Gleichungen.
- expand( ausmultiplizieren (menu ▸ 6 ▸ 3 ▸ 3), factor( faktorisieren (menu ▸ 6 ▸ 3 ▸ 2), comDenom( gleichnamig machen, domain(Term,x) Definitionsmenge.
- completeSquare(f(x),x) Scheitelform, tangentLine(f(x),x,a) Tangente in x=a, normalLine(f(x),x,a) Normale.
- Nullstellen mit solve(f(x)=0,x) oder zeros(f(x),x). Extremstellen mit fMax(f(x),x) bzw. fMin(f(x),x); lokale Extremstellen nur mit Intervall: fMax(f(x),x,0,1).
- Vektoren: Spaltenvektor [a;b] bzw. [a;b;c] (Strichpunkt für neue Zeile), Polarform mit Winkelzeichen [r;∠θ]. Vektorformat auf Kartesisch stellen. norm( Länge, unitV( Einheitsvektor, dotP( Skalarprodukt, crossP( Kreuzprodukt.
- Graphs: Funktion als f1(x) eingeben; Wertetabelle ctrl+T; Spur menu ▸ 5 ▸ 1; Graph analysieren menu ▸ 6 (Nullstelle, Minimum, Maximum, Schnittpunkt) mit unterer und oberer Schranke.
- Kombinatorik nCr(n,k), nPr(n,k), n!. Logarithmus: log(x) zur Basis 10, log(x,b) zur Basis b, ln(x) zur Basis e.`;

function kontext(){
  const formen = Object.values(DATEN.syntax).map(f => f.join('  |  ')).join('\n');
  const meldungen = Object.entries(DATEN.fehler).map(([c, m]) => `${c}: ${m}`).join('\n');
  return `${KURZANLEITUNG}

Aufrufformen (so schreiben; [ ] = darf fehlen):
${formen}

Fehlermeldungen des Rechners (Code: Meldung). Typische Ursachen: 200 Bedingungen mit or statt and verbunden; 320 bei solve fehlt „=“; 440 und 750 Malzeichen fehlt (x(x+1) wird als Funktion gelesen); 680/690 Klammer fehlt; 800 und 1100 Wurzel oder Logarithmus einer negativen Zahl im Modus Reell; 870 reservierter Name; 910 Tippfehler, Komma statt Punkt oder zwei Rechenzeichen hintereinander; 930/940 Argumente zählen; 960 Variable oder Funktion noch nicht definiert.
${meldungen}`;
}

module.exports = { pruefen, nachfrage, kontext, _test: { stellen, ARGUMENTE, klammern, eigene } };
