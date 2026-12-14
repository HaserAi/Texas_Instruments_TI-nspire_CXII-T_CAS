// Älterer TI-Nspire CX unter Windows über den Treiber von Texas Instruments (tinspusb.sys).
//
// Der CX II meldet sich bei Windows selbst als WinUSB-Gerät, der ältere CX nicht: Er gehört dem Treiber, den die
// TI-Nspire-Software mitbringt. Statt ihn mit Zadig durch WinUSB zu ersetzen (Administratorrechte, eigenes Zertifikat,
// danach findet die TI-Software den Rechner nicht mehr), öffnet die App die Geräteschnittstelle dieses Treibers direkt.
// tinspusb.sys leitet ReadFile/WriteFile auf die Bulk-Endpunkte weiter – genau das, was das NavNet-Protokoll braucht.
// Idee und Schnittstellen-GUID aus ChatLink (https://github.com/DroppingAnvil/ChatLink, src/usb_ti.c).
//
// Die Windows-Funktionen ruft die App über koffi auf (nur unter Windows geladen). Lesen und Schreiben laufen
// „overlapped“: Windows schreibt erst nach dem Aufruf in den Puffer, deshalb bleiben Puffer bis zum Ende jeder
// Übertragung (oder für immer, falls Windows sie nach einem Abbruch nicht freigibt) im Speicher.
'use strict';

// Geräteschnittstelle von tinspusb.sys: {c5b7f228-caff-42d5-a472-6b9eda7982ec}
const GUID = (() => {
  const b = Buffer.alloc(16);
  b.writeUInt32LE(0xc5b7f228, 0); b.writeUInt16LE(0xcaff, 4); b.writeUInt16LE(0x42d5, 6);
  Buffer.from([0xa4, 0x72, 0x6b, 0x9e, 0xda, 0x79, 0x82, 0xec]).copy(b, 8);
  return b;
})();
const DIGCF_PRESENT = 0x2, DIGCF_DEVICEINTERFACE = 0x10;
const GENERIC_RW = 0xC0000000, FILE_SHARE_RW = 0x3, OPEN_EXISTING = 3, FILE_FLAG_OVERLAPPED = 0x40000000;
const WAIT_OBJECT_0 = 0, ERROR_IO_PENDING = 997;
const INVALID = -1;

let A = null;          // geladene Funktionen (oder false, wenn nicht verfügbar)
const festgehalten = new Set();   // Puffer, die Windows noch beschreiben könnte

function laden(){
  if (A !== null) return A;
  A = false;
  if (process.platform !== 'win32') return A;
  try {
    const koffi = require('koffi');
    if (koffi.sizeof('void *') !== 8) return A;          // nur 64-Bit-Windows (Strukturgrößen unten)
    const k32 = koffi.load('kernel32.dll'), sa = koffi.load('setupapi.dll');
    const f = (lib, sig) => lib.func(sig);
    const w = {
      GetClassDevs: f(sa, 'intptr_t __stdcall SetupDiGetClassDevsW(void *guid, void *enumerator, void *hwnd, uint32_t flags)'),
      EnumInterfaces: f(sa, 'int __stdcall SetupDiEnumDeviceInterfaces(intptr_t set, void *devinfo, void *guid, uint32_t index, void *data)'),
      InterfaceDetail: f(sa, 'int __stdcall SetupDiGetDeviceInterfaceDetailW(intptr_t set, void *data, void *detail, uint32_t size, void *required, void *devinfo)'),
      DestroyList: f(sa, 'int __stdcall SetupDiDestroyDeviceInfoList(intptr_t set)'),
      CreateFile: f(k32, 'intptr_t __stdcall CreateFileW(const char16_t *name, uint32_t access, uint32_t share, void *security, uint32_t disposition, uint32_t flags, intptr_t template)'),
      ReadFile: f(k32, 'int __stdcall ReadFile(intptr_t h, void *buf, uint32_t len, void *done, void *ov)'),
      WriteFile: f(k32, 'int __stdcall WriteFile(intptr_t h, void *buf, uint32_t len, void *done, void *ov)'),
      Result: f(k32, 'int __stdcall GetOverlappedResult(intptr_t h, void *ov, void *done, int wait)'),
      CancelIoEx: f(k32, 'int __stdcall CancelIoEx(intptr_t h, void *ov)'),
      CreateEvent: f(k32, 'intptr_t __stdcall CreateEventW(void *security, int manual, int initial, void *name)'),
      Wait: f(k32, 'uint32_t __stdcall WaitForSingleObject(intptr_t h, uint32_t ms)'),
      CloseHandle: f(k32, 'int __stdcall CloseHandle(intptr_t h)'),
      LastError: f(k32, 'uint32_t __stdcall GetLastError()')
    };
    w.warten = (h, ms) => new Promise((res, rej) => w.Wait.async(h, ms >>> 0, (e, r) => e ? rej(e) : res(r)));
    A = w;
  } catch (e) {
    if (process.env.NSPIRE_DEBUG) console.error('[ti-treiber] nicht verfügbar:', e.message);
  }
  return A;
}

// Fehler so benennen wie libusb, damit nspire.js sie gleich behandelt (Zeitüberschreitung, getrennt, belegt)
function usbFehler(name, winCode){
  const e = new Error('LIBUSB_ERROR_' + name + (winCode ? ` (Windows-Fehler ${winCode})` : ''));
  if (name === 'TIMEOUT') e.errno = -7;
  return e;
}
const winFehler = c => usbFehler(c === 5 || c === 32 ? 'BUSY' : [2, 6, 22, 31, 995, 1167].includes(c) ? 'NO_DEVICE' : 'IO', c);

// Geräte-Pfad der Treiber-Schnittstelle für VID/PID, oder null (kein TI-Treiber, kein Rechner, kein Windows)
function finden(vid, pid){
  const w = laden(); if (!w) return null;
  const set = w.GetClassDevs(GUID, null, null, DIGCF_PRESENT | DIGCF_DEVICEINTERFACE);
  if (set === INVALID || !set) return null;
  const muster = `vid_${vid.toString(16).padStart(4, '0')}&pid_${pid.toString(16).padStart(4, '0')}`;
  try {
    for (let i = 0; i < 32; i++) {
      const data = Buffer.alloc(32); data.writeUInt32LE(32, 0);           // SP_DEVICE_INTERFACE_DATA (64 Bit)
      if (!w.EnumInterfaces(set, null, GUID, i, data)) break;
      const noetig = Buffer.alloc(4);
      w.InterfaceDetail(set, data, null, 0, noetig, null);
      const n = noetig.readUInt32LE(0); if (n < 8 || n > 4096) continue;
      const detail = Buffer.alloc(n); detail.writeUInt32LE(8, 0);          // cbSize des festen Teils (64 Bit)
      if (!w.InterfaceDetail(set, data, detail, n, noetig, null)) continue;
      let pfad = detail.toString('utf16le', 4); const z = pfad.indexOf('\0'); if (z >= 0) pfad = pfad.slice(0, z);
      if (pfad.toLowerCase().includes(muster)) return pfad;
    }
  } finally { w.DestroyList(set); }
  return null;
}

class TiTreiber {
  constructor(pfad){ this.pfad = pfad; this.h = INVALID; }

  open(){
    const w = laden(); if (!w) throw usbFehler('NOT_SUPPORTED');
    const h = w.CreateFile(this.pfad, GENERIC_RW, FILE_SHARE_RW, null, OPEN_EXISTING, FILE_FLAG_OVERLAPPED, 0);
    if (h === INVALID || !h) throw winFehler(w.LastError());    // 5/32: TI-Software hält den Rechner
    this.h = h;
  }

  async lesen(len, timeout){
    const buf = Buffer.alloc(len);
    const n = await this.io(false, buf, timeout);
    return buf.subarray(0, n);
  }

  async schreiben(daten, timeout){
    const buf = Buffer.from(daten);
    const n = await this.io(true, buf, timeout);
    if (n !== buf.length) throw usbFehler('IO');
  }

  async io(schreib, buf, timeout){
    const w = laden();
    if (this.h === INVALID) throw usbFehler('NO_DEVICE');
    const ev = w.CreateEvent(null, 1, 0, null);
    if (!ev) throw usbFehler('NO_MEM');
    const ov = Buffer.alloc(32); ov.writeBigInt64LE(BigInt(ev), 24);     // OVERLAPPED (64 Bit), hEvent am Ende
    const anzahl = Buffer.alloc(4), halten = { buf, ov, anzahl };
    festgehalten.add(halten);
    let frei = true;
    try {
      const ok = (schreib ? w.WriteFile : w.ReadFile)(this.h, buf, buf.length, null, ov);
      if (!ok) { const c = w.LastError(); if (c !== ERROR_IO_PENDING) throw winFehler(c); }
      if (await w.warten(ev, timeout) !== WAIT_OBJECT_0) {
        w.CancelIoEx(this.h, ov);
        // Erst wenn Windows den Abbruch bestätigt, dürfen die Puffer weg
        if (await w.warten(ev, 3000) !== WAIT_OBJECT_0) frei = false;
        else w.Result(this.h, ov, anzahl, 0);
        throw usbFehler('TIMEOUT');
      }
      if (!w.Result(this.h, ov, anzahl, 0)) throw winFehler(w.LastError());
      return anzahl.readUInt32LE(0);
    } finally {
      if (frei) { festgehalten.delete(halten); w.CloseHandle(ev); }
    }
  }

  close(){
    const w = laden();
    if (!w || this.h === INVALID) return;
    const h = this.h; this.h = INVALID;
    try { w.CancelIoEx(h, null); } catch {}
    try { w.CloseHandle(h); } catch {}
  }
}

module.exports = { finden, TiTreiber, verfuegbar: () => !!laden(), _test: { GUID, winFehler } };
