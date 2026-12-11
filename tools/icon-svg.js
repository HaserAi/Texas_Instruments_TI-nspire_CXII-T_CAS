'use strict';
// Zeichnung des App-Symbols „Cal-Nspire“ als SVG (1024 × 1024).
// Stil: blaue Fläche mit Raster, darauf der Rechner mit dicker schwarzer Kontur und cremefarbener Füllung,
// auf dem Bildschirm eine Funktionskurve mit orangem Punkt.
//   size:  'big'   ab 48 px: mit Raster, Touchpad und Tasten
//          'small' bis 32 px: nur Körper, Bildschirm, Kurve und Punkt, dickere Linien
//   plate: 'mac'   Fläche 824 px mit Rand und Schatten (Apple-Raster)
//          'win'   Fläche fast randlos, ohne Schatten (Windows, Website)

const BLUE = '#2d81ff', SHADE = '#1c62d6', CREAM = '#efe7d6', INK = '#141414', ORANGE = '#ff6a3d', WHITE = '#ffffff';

const PLATES = {
  mac: { x: 100, size: 824, r: 185, shadow: true },
  win: { x: 40, size: 944, r: 212, shadow: false }
};

function grid(p){
  let d = '';
  for (let v = p.x + 64; v < p.x + p.size; v += 64) d += `M${v} ${p.x}V${p.x + p.size}M${p.x} ${v}H${p.x + p.size}`;
  return `<path d="${d}" stroke="${WHITE}" stroke-opacity=".26" stroke-width="4" fill="none" clip-path="url(#plate)"/>`;
}

// Rechner, gezeichnet für die Fläche des Mac (824 px ab 100); für Windows wird er mitskaliert
function calculatorBig(){
  const keys = [];
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
    const last = row === 2 && col === 2;
    keys.push(`<rect x="${384 + col * 95}" y="${628 + row * 75}" width="66" height="42" rx="12" fill="${last ? ORANGE : 'none'}"/>`);
  }
  return `
  <g transform="rotate(-10 512 525)">
    <rect x="346" y="195" width="364" height="700" rx="64" fill="${SHADE}"/>
    <g stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">
      <rect x="330" y="175" width="364" height="700" rx="64" fill="${CREAM}" stroke-width="26"/>
      <rect x="372" y="225" width="280" height="210" rx="20" fill="${WHITE}" stroke-width="20"/>
      <path d="M388 355H636M418 245V415" stroke-width="7" stroke-opacity=".35" fill="none"/>
      <path d="M392 405C440 405 460 270 512 290S585 400 632 255" fill="none" stroke-width="16"/>
      <circle cx="512" cy="290" r="22" fill="${ORANGE}" stroke-width="9"/>
      <circle cx="512" cy="532" r="60" fill="${CREAM}" stroke-width="20"/>
      <circle cx="512" cy="532" r="17" fill="${INK}" stroke="none"/>
      <g stroke-width="16">${keys.join('')}</g>
    </g>
  </g>`;
}

function calculatorSmall(){
  return `
  <g transform="rotate(-10 512 512)" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">
    <rect x="300" y="160" width="424" height="704" rx="80" fill="${CREAM}" stroke-width="56"/>
    <rect x="362" y="232" width="300" height="250" rx="28" fill="${WHITE}" stroke-width="40"/>
    <path d="M400 440C450 440 470 290 520 310S600 420 625 285" fill="none" stroke-width="44"/>
    <circle cx="512" cy="660" r="78" fill="${ORANGE}" stroke-width="44"/>
  </g>`;
}

function iconSvg({ size = 'big', plate = 'mac' } = {}){
  const p = PLATES[plate];
  // Der Rechner ist für die Mac-Fläche gezeichnet; auf einer anderen Fläche mitskalieren
  const k = p.size / 824, shift = p.x - 100 * k;
  const body = size === 'small' ? calculatorSmall() : calculatorBig();
  const shadow = p.shadow
    ? `<filter id="sh" x="-10%" y="-10%" width="120%" height="125%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity=".32"/></filter>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <clipPath id="plate"><rect x="${p.x}" y="${p.x}" width="${p.size}" height="${p.size}" rx="${p.r}"/></clipPath>
    ${shadow}
  </defs>
  <rect x="${p.x}" y="${p.x}" width="${p.size}" height="${p.size}" rx="${p.r}" fill="${BLUE}"${p.shadow ? ' filter="url(#sh)"' : ''}/>
  ${size === 'big' ? grid(p) : ''}
  <g clip-path="url(#plate)"><g transform="translate(${shift} ${shift}) scale(${k})">${body}</g></g>
</svg>
`;
}

module.exports = { iconSvg };
