// Arbeiten an .tns-Dokumenten: laufen im Hintergrund-Thread (tns-worker.js) oder, falls der nicht startet, direkt.
'use strict';
const TNS = require('./tns');
const SEITEN = require('./seiten');

const buf = u => Buffer.isBuffer(u) ? u : Buffer.from(u.buffer, u.byteOffset, u.byteLength);
function view(data){
  const d = TNS.readDocument(data);
  const { images, pages } = SEITEN.contents(d);
  const problems = TNS.outline(d).map((p, i) => ({ ...p, pages: p.pages.map((g, j) => ({ ...g, content: pages[i][j] })) }));
  // Namen der Python-Dateien im Dokument (für neue Python-Seiten: Namen dürfen nicht doppelt vorkommen)
  const pyFiles = [...new Set(d.container.entries.map(e => e.name).filter(n => /\.pyt?$/i.test(n)).map(n => n.replace(/t$/i, '')))];
  return { problems, images, pyFiles };
}
module.exports = {
  open({ data }){ return view(buf(data)); },
  save({ data, plan, images }){ const out = TNS.rearrange(buf(data), plan, Object.fromEntries(Object.entries(images || {}).map(([k, v]) => [k, Buffer.from(String(v), 'base64')]))); return { data: out, ...view(out) }; }
};
