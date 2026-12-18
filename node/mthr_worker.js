'use strict';
/* ═══════════════════════════════════════════════════════════
   mthr_worker.js — one worker thread of the threaded engine
   ═══════════════════════════════════════════════════════════

   See mthr.js for the whole design. This file is the speculating half.

   A worker holds a REPLICA of funge-space (its own FungeSpace, kept equal to
   the main thread's by applying the log of committed writes at the start of
   every tick) and a scratch IP. For each IP record it is handed, it:

     1. peeks at the instruction. Anything that is not a pure, local
        instruction (fingerprints, t @ q y ? ~ & k j n { } u ( ) i o =) is
        refused: ok = 0, and the main thread runs that IP itself.
     2. loads the record into the scratch IP and runs the interpreter's own
        _runIp() on it — the very same code the sequential interpreter runs, so
        the instruction semantics are not re-implemented anywhere.
     3. reads the result back out and UNDOES any funge-space write it made
        (the replica must stay equal to the start-of-tick state for the next IP;
        the write is reported in the record instead).

   While it runs, the replica's get() records a hash of every cell read, and
   its set() records the write; emit() captures output. The main thread uses
   those to decide whether the result is still valid when its turn comes.

   Workers never create IPs, never touch input, never load fingerprints and
   never see another IP's state.
   ═══════════════════════════════════════════════════════════ */
const { workerData: D } = require('worker_threads');
const fs = require('fs'), path = require('path'), vm = require('vm');
const L = require('./mthr_layout.js');

const H = new Int32Array(D.hdr), IN = new Float64Array(D.inb), OUT = new Float64Array(D.outb);
const EMIT = new Uint16Array(D.emitb), ELIG = new Uint8Array(D.eligb), BLK = new Int32Array(D.blkb);
const LOG = new Float64Array(D.logb), ERRB = new Uint8Array(D.errb);
const WID = D.index, SPIN = D.spin;

function fail(e) {
  try {
    const t = Buffer.from(String((e && e.stack) || e), 'utf8').subarray(0, ERRB.length - 1);
    ERRB.set(t, 0); ERRB[t.length] = 0;
  } catch (_) {}
  Atomics.store(H, L.H_ERR, 1);
}

try {
  // The interpreter core only: no fp/*.js. Letters are never speculated, so no
  // fingerprint code can run here; FP_REGISTRY stays empty.
  const src = ['funge-space.js', 'fingerprints.js', 'interpreter.js']
    .map(f => fs.readFileSync(path.join(D.srcDir, f), 'utf8')).join('\n;\n') +
    '\n;globalThis.__x={Interpreter,FungeSpace,IP};';
  vm.runInThisContext(src, { filename: 'mthr-worker-core' });
  const { Interpreter, FungeSpace, IP } = globalThis.__x;

  const I = new Interpreter();
  I.heat = false;
  const S = I.space;
  const baseGet = FungeSpace.prototype.get, baseSet = FungeSpace.prototype.set;

  // Per-turn capture state
  let rN = 0, rOver = false, eStr = '', nW = 0;
  const rH = new Int32Array(L.RMAX);
  const wxs = [0, 0, 0, 0], wys = [0, 0, 0, 0], wzs = [0, 0, 0, 0], wvs = [0, 0, 0, 0], wos = [0, 0, 0, 0];
  S.get = function (x, y, z) {
    if (rN < L.RMAX) rH[rN++] = L.hcell(x, y, z); else rOver = true;
    return baseGet.call(this, x, y, z);
  };
  S.set = function (x, y, z, v) {
    if (nW > 3) throw new Error('mthr: a speculated turn wrote more than 4 cells');
    wxs[nW] = x; wys[nW] = y; wzs[nW] = z; wvs[nW] = v; wos[nW] = baseGet.call(this, x, y, z);
    nW++;
    baseSet.call(this, x, y, z, v);
  };
  I.emit = function (s) { eStr += s; };

  // Instructions a worker will not run (raw cell value, outside string mode).
  const NONSPEC = new Uint8Array(256);
  for (let c = 65; c <= 90; c++) NONSPEC[c] = 1;                       // A-Z fingerprint letters
  for (const c of [40, 41, 123, 125, 117, 116, 64, 113, 121, 63, 126, 38, 105, 111, 61, 107, 106, 110]) NONSPEC[c] = 1;
  //                  (  )  {   }   u   t   @  q   y   ?  ~   &  i   o   =  k   j   n

  const sc = new IP();
  const nx = [];

  function compute(i) {
    const a = i * L.IN_W, o = i * L.OUT_W;
    const x = IN[a], y = IN[a + 1], z = IN[a + 2];
    const str = IN[a + L.I_STR] !== 0;
    if (!str) {
      const c = baseGet.call(S, x, y, z);          // peek, not recorded
      if (c >= 0 && c < 256 && NONSPEC[c] === 1) { OUT[o] = 0; return; }
    }
    sc.x = x; sc.y = y; sc.z = z;
    sc.dx = IN[a + 3]; sc.dy = IN[a + 4]; sc.dz = IN[a + 5];
    sc.sx = IN[a + 6]; sc.sy = IN[a + 7]; sc.sz = IN[a + 8];
    sc.stringMode = str; sc.alive = true; sc._fork = null;
    sc.dormant = false; sc._wakeup = false; sc._skipAdvance = false;
    const d = sc.toss.d, m = IN[a + L.I_M];
    d.length = 0;
    for (let j = 0; j < m; j++) d.push(IN[a + L.I_V + j]);
    rN = 0; rOver = false; eStr = ''; nW = 0; nx.length = 0; S.fault = null;

    I._runIp(sc, nx);

    // Put the replica back to start-of-tick state (reverse order of the writes).
    for (let k = nW - 1; k >= 0; k--) baseSet.call(S, wxs[k], wys[k], wzs[k], wos[k]);
    I.pgFlash.length = 0;

    const d2 = sc.toss.d;
    if (S.fault || nx.length !== 1 || nx[0] !== sc || !sc.alive || sc._fork !== null || sc._skipAdvance || sc.dormant || d2 !== d || nW > 1 ||
        d2.length > L.FMAX || eStr.length > L.EMAX) { OUT[o] = 0; return; }

    OUT[o] = 1;
    OUT[o + 1] = sc.x; OUT[o + 2] = sc.y; OUT[o + 3] = sc.z;
    OUT[o + 4] = sc.dx; OUT[o + 5] = sc.dy; OUT[o + 6] = sc.dz;
    OUT[o + 7] = sc.sx; OUT[o + 8] = sc.sy; OUT[o + 9] = sc.sz;
    OUT[o + L.O_STR] = sc.stringMode ? 1 : 0;
    const fn = d2.length;
    OUT[o + L.O_FN] = fn;
    for (let f = 0; f < fn; f++) OUT[o + L.O_F + f] = d2[f];
    OUT[o + L.O_WH] = nW;
    if (nW) { OUT[o + L.O_WX] = wxs[0]; OUT[o + L.O_WY] = wys[0]; OUT[o + L.O_WZ] = wzs[0]; OUT[o + L.O_WV] = wvs[0]; }
    const en = eStr.length;
    OUT[o + L.O_EN] = en;
    if (en) { const e = i * L.EMAX; for (let k = 0; k < en; k++) EMIT[e + k] = eStr.charCodeAt(k); }
    OUT[o + L.O_RN] = rOver ? -1 : rN;
    for (let r = 0; r < rN && r < L.RMAX; r++) OUT[o + L.O_R + r] = rH[r];
  }

  function applyLog() {
    const n = H[L.H_LOGN];
    if (Atomics.load(H, L.H_CLEAR) === 1) { S.data.clear(); S._b = null; S._cx = S._cy = S._cz = null; }
    for (let i = 0; i < n; i++) { const e = i * 4; baseSet.call(S, LOG[e], LOG[e + 1], LOG[e + 2], LOG[e + 3]); }
  }

  function runTick() {
    applyLog();
    if (S.data.size !== H[L.H_SIZE]) { Atomics.store(H, L.H_DESYNC, 1); return; }  // main will steal every block
    I.dims = H[L.H_DIMS]; I.allowNeg = H[L.H_NEG] !== 0;
    const n = H[L.H_N], B = H[L.H_B];
    for (;;) {
      const b = Atomics.sub(H, L.H_CUR, 1);       // from the far end down; block 0 is main's
      if (b < 1) break;
      if (Atomics.compareExchange(BLK, b, L.B_FREE, L.B_WORKER) !== L.B_FREE) continue;   // main took it
      const lo = b * B, hi = Math.min(lo + B, n);
      for (let i = lo; i < hi; i++) { if (ELIG[i] === 1) compute(i); else OUT[i * L.OUT_W] = 0; }
      Atomics.store(BLK, b, L.B_DONE);
    }
  }

  // ── event loop ───────────────────────────────────────────
  let seen = Atomics.load(H, L.H_SEQ);
  Atomics.add(H, L.H_READY, 1); Atomics.notify(H, L.H_READY);
  for (;;) {
    let spins = 0;
    for (;;) {
      const s = Atomics.load(H, L.H_SEQ);
      if (s !== seen) { seen = s; break; }
      if (Atomics.load(H, L.H_STOP) !== 0) process.exit(0);
      if (++spins > SPIN) {
        Atomics.add(H, L.H_SLEEP, 1);
        if (Atomics.load(H, L.H_SEQ) === seen && Atomics.load(H, L.H_STOP) === 0) Atomics.wait(H, L.H_SEQ, seen, 20);
        Atomics.sub(H, L.H_SLEEP, 1);
        spins = 0;
      }
    }
    try {
      const evt = Atomics.load(H, L.H_EVT);
      if (evt === L.EVT_LOG) applyLog();
      else if (evt === L.EVT_TICK) runTick();
    } catch (e) { fail(e); }
    Atomics.store(H, L.H_ACK + WID, seen);
  }
} catch (e) {
  fail(e);
  Atomics.add(H, L.H_READY, 1); Atomics.notify(H, L.H_READY);
}
