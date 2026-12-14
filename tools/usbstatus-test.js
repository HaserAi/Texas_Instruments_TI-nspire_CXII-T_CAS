'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const childProcess = require('node:child_process');
const { CalcManager } = require('../electron/calc');
const { Calculator } = require('../electron/nspire');

test('idle status detects TI software and recovers from a temporary USB lock', async t => {
  let now = 10000;
  let tiOpen = false;
  let usbBusy = false;
  let processChecks = 0;
  let opens = 0;
  const iface = { claim() {}, release(_, done){ done(); } };
  const dev = {
    open(){ opens++; if (usbBusy) throw new Error('LIBUSB_ERROR_BUSY'); },
    interface(){ return iface; },
    close() {}
  };
  t.mock.method(Date, 'now', () => now);
  t.mock.method(childProcess, 'execFile', (_exe, _args, _opts, done) => {
    processChecks++;
    const name = process.platform === 'win32' ? '"TI-Nspire Test.exe","1"' : 'TI-Nspire Test';
    done(null, tiOpen ? name : '');
  });
  t.mock.method(Calculator, 'find', () => ({ model: 'cx2', dev }));
  t.mock.method(Calculator.prototype, 'restartSession', async function () { this.ready = true; });
  t.mock.method(Calculator.prototype, 'dataWrite', async () => {});
  t.mock.method(Calculator.prototype, 'info', async () => ({ name: 'Calculator' }));

  const manager = new CalcManager(() => {});
  try {
    await manager.poll();
    assert.equal(manager.state, 'ready');
    await manager.letGo();
    await manager.poll();
    const previousChecks = processChecks;
    now += 1500;
    await manager.poll();
    assert.equal(processChecks, previousChecks, 'Idle polls do not all start a process scan');

    const previousOpens = opens;
    tiOpen = true;
    now += 4500;
    await manager.poll();
    assert.equal(manager.status().root, null);
    assert.match(manager.message, /Beende die TI-Nspire-Software/);
    await assert.rejects(manager.run(() => assert.fail('Used USB while TI software was open')), { code: 'NOT_READY' });
    assert.equal(opens, previousOpens);

    tiOpen = false;
    usbBusy = true;
    await manager.poll();
    assert.match(manager.message, /USB-Zugriff/);
    assert.ok(Number.isFinite(manager.retryAt) && manager.retryAt > now);
    usbBusy = false;
    now = manager.retryAt;
    await manager.poll();
    assert.equal(manager.state, 'ready');
  } finally { await manager.stop(); }
});

test('Windows accepts a delayed handshake on the same claim and bounds a missing reply', {
  skip: process.platform !== 'win32'
}, async t => {
  let now = 0;
  let interfaceRequests = 0;
  const iface = {
    claim() {},
    release(_, done){ done(); },
    setAltSetting(_, done){ interfaceRequests++; done(); },
    endpoints: [{ direction: 'in' }, { direction: 'out' }]
  };
  const dev = { open() {}, interface(){ return iface; }, close() {} };
  t.mock.method(Date, 'now', () => now);

  const delayed = new Calculator(dev);
  t.mock.method(delayed, 'readNNSE', async timeout => (now += timeout) >= 6000 ? {} : null);
  t.mock.method(delayed, 'handle', async () => { delayed.ready = true; });
  t.mock.method(delayed, 'dataWrite', async () => {});
  try {
    await delayed.open();
    assert.equal(now, 6000);
    assert.equal(interfaceRequests, 1);
  } finally { await delayed.close(); }

  now = 0;
  const silent = new Calculator(dev);
  t.mock.method(silent, 'readNNSE', async timeout => { now += timeout; return null; });
  try {
    await assert.rejects(silent.open(), { code: 'NO_HANDSHAKE' });
    assert.equal(now, 10000);
  } finally { await silent.close(); }
});

// Älterer TI-Nspire CX (PID 0xE012): NavNet direkt über USB, jedes Paket wird einzeln bestätigt, höchstens 254 Byte Daten
test('old TI-Nspire CX speaks plain NavNet with per-packet acks', async t => {
  const fromDev = [], seen = [], file = [];
  const iface = { claim() {}, release(_, done){ done(); }, setAltSetting(_, done){ done(); },
    endpoints: [{ direction: 'in', timeout: 0 }, { direction: 'out', timeout: 0 }] };
  const dev = { open() {}, interface(){ return iface; }, close() {}, reset(done){ done(); } };
  const c = new Calculator(dev, 'cx');
  const pkt = (srcSid, dstSid, data, seq = 1, ack = 0) => c.buildNav({ srcSid, dstSid, data: Buffer.from(data), seq, ack });
  fromDev.push(pkt(0x4003, 0x4003, [0x64, 0x01, 0xFF, 0x00]));              // Adressanfrage des Rechners
  let devSeq = 1;
  const reply = (to, data) => fromDev.push(pkt(0x4020, to, data, ++devSeq));
  t.mock.method(c, 'xferIn', async () => {
    if (!fromDev.length) { const e = new Error('LIBUSB_ERROR_TIMEOUT'); e.errno = -7; throw e; }
    return fromDev.shift();
  });
  t.mock.method(c, 'xferOut', async b => {
    const p = c.parseNav(b);
    seen.push({ ...p, len: b.length });
    if (p.srcSid === 0xFF || p.srcSid === 0xFE || p.srcSid === 0xD3) return;   // Bestätigung vom Computer
    fromDev.push(pkt(0xFF, p.srcSid, [p.dstSid >> 8, p.dstSid & 0xFF], p.seq, 0x0A));
    if (p.dstSid === 0x4020 && p.data[0] === 0x01) reply(p.srcSid, Buffer.concat([Buffer.from([0xFF]), Buffer.alloc(64)]));
    else if (p.dstSid === 0x4020 && p.data[0] === 0x02) reply(p.srcSid, Buffer.from('\xffTI-Nspire CX CAS\0', 'latin1'));
    else if (p.dstSid === 0x4020 && p.data[0] === 0x03) reply(p.srcSid, Buffer.from('\xff.tns\0.tcc\0', 'latin1'));
    else if (p.dstSid === 0x4060 && p.data.readUInt16BE(0) === 0x0301) reply(p.srcSid, [0x04]);
    else if (p.dstSid === 0x4060 && p.data[0] === 0x05) { file.push(p.data.subarray(1)); if (Buffer.concat(file).length === 600) reply(p.srcSid, [0xFF, 0x00]); }
  });
  await c.open();
  const info = await c.info();
  assert.equal(info.name, 'TI-Nspire CX CAS');
  assert.equal(info.osExt, '.tcc');
  const data = Buffer.alloc(600, 7);
  assert.equal(await c.writeFile('/a.tns', data), true);
  assert.deepEqual(Buffer.concat(file), data);
  const ours = seen.filter(p => p.srcSid !== 0xFF && p.srcSid !== 0xFE);
  assert.ok(ours.every(p => p.len <= 16 + 254), 'no packet larger than 254 data bytes');
  const seqs = ours.slice(1).map(p => p.seq);
  assert.deepEqual(seqs, seqs.map((_, i) => seqs[0] + i), 'sequence number rises with every acknowledged packet');
  assert.ok(seen.some(p => p.srcSid === 0xFF && p.dstSid === 0x4020), 'device replies are acknowledged');
  await c.close();
});
