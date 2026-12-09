// Liest und schreibt .tns-Dokumente in einem eigenen Thread, damit das Fenster dabei nie hängt.
'use strict';
const { parentPort } = require('worker_threads');
const jobs = require('./tns-jobs');

parentPort.on('message', ({ id, op, args }) => {
  try { parentPort.postMessage({ id, ok: true, value: jobs[op](args) }); }
  catch (e) { parentPort.postMessage({ id, ok: false, message: e.message, code: e.code }); }
});
