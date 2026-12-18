'use strict';
/* ═══════════════════════════════════════════════════════════
   mthr.js — threaded engine for the raw (Node) interpreter
   ═══════════════════════════════════════════════════════════

   Node only; not part of the browser bundle. Companions: mthr_layout.js
   (shared constants), mthr_worker.js (the worker threads), core/fp/MTHR.js (the
   fingerprint a program uses to ask for cores).

     const { attach } = require('./node/mthr.js');
     const eng = attach(interp, { cores: 'auto' });   // or { workers: 3 }, { cores: 4 }
     while (!interp.halted) interp.step();            // step() now runs threaded
     eng.close();

   THE CONTRACT
   ────────────
   With the engine attached, every tick produces EXACTLY the state the plain
   sequential interpreter would: same IP states, same list order, same funge
   space, same output, same ids. Only speed differs. How badly a program uses
   the threads (few IPs, constant conflicts, bounding box changing every tick)
   costs speed only.

   HOW A TICK RUNS  (k = 1: one instruction per IP per tick)
   ────────────────────────────────────────────────────────
   Funge-98 defines a tick as: each IP, in list order, executes one instruction
   (§ Concurrent Funge-98). So IP i sees the writes of IPs 0..i-1 from the same
   tick and nothing else. The engine keeps the main interpreter as the single
   authority and treats the workers as a speculation service:

     1. PACK     main copies each speculable IP's state (position, delta,
                 storage offset, string mode, top 4 stack cells) into a shared
                 buffer. IPs with fingerprint modes, IMAP, tracing, dormancy,
                 delta 0 and so on are not packed: main runs them itself.
     2. SPECULATE  workers claim blocks of IPs, and for each IP run the
                 interpreter's own _runIp() on a scratch copy against their
                 replica of funge-space as it stood at the start of the tick.
                 They record: the IP's new state, at most one write, the output,
                 and a hash of every cell the turn read. They refuse (ok = 0)
                 instructions that are not pure and local: t @ q y ? ~ & k j n
                 { } u ( ) i o =, and every fingerprint letter A-Z.
     3. COMMIT   main walks the IP list IN ORDER (so everything is exactly the
                 sequential order). For each IP it either
                   · applies the worker's result, if still valid, or
                   · runs the turn itself with the real _runIp().
                 A result is valid iff no write committed EARLIER IN THIS TICK
                 touched a cell it read (hash set lookup; a write that does not
                 change the cell is not a write), the bounding box has not
                 changed this tick, and no earlier IP could have altered other
                 IPs (see taint). When there has been no write yet this tick,
                 validation is free. This is the "ask only the IPs above the
                 lowest writer whether the location they used was touched".
                 Every IP is executed at most twice per tick.
     4. LOG      every funge-space write main commits (speculative or not, or
                 made by the host between ticks) is appended to a log; the next
                 tick starts by handing the log to the workers so their replicas
                 stay equal to main's space.

   The IP list is cut into blocks of `block` IPs (default 32). Workers claim
   blocks from the far end of the list downward; main works from the front,
   running each block it finds unclaimed itself (the exact, in-order path) and
   applying or re-running the worker results for blocks that are done. So main
   is a worker too until the two meet, and a slow or sleeping worker costs
   nothing but speed. Ticks with fewer than `minElig` speculable IPs (default
   256) are run sequentially: below that the hand-off costs more than it saves.

   Taint. IIPC can push onto / pop from ANOTHER IP's stack. If main runs, in
   the commit pass, an IP that could do that (an instruction that is a loaded
   fingerprint letter not marked _mthrLocal, a k, or an IMAP-remapped cell), the
   results for every later IP in that tick are discarded and re-run in order.

   Not recorded in threaded mode: the heatmap (interp.heat is switched off) and
   p/g flashes. Breakpoints still work (step()'s pre-pass runs on main), but
   tracing makes the engine fall back to sequential ticks.

   SPECULATION (k > 1) — where it plugs in
   ───────────────────────────────────────
   k = 1 needs no rollback because a turn is validated before it is applied.
   For chunks of several instructions per IP the same pieces extend:
     · the key of an event becomes (tick, list position) instead of just the
       position; a read is valid iff no write by another IP has a smaller key;
     · workers keep a per-IP overlay of their own writes and a checkpoint (the
       IN record is already one) so one IP can be rewound alone;
     · rewinding an IP retracts its writes, and anyone who read them rewinds
       too (the hash sets here become key-ordered logs);
     · a committed frontier (lowest key not yet final) bounds how long logs live.
   The commit pass (_spec / _slow) and the record layout (mthr_layout.js) are
   the seams. opts.k is accepted and must be 1.
   ═══════════════════════════════════════════════════════════ */
const os = require('os'), path = require('path');
const { Worker } = require('worker_threads');
const L = require('./mthr_layout.js');

class MthrEngine {
  constructor(interp, opts = {}) {
    if (opts.k !== undefined && opts.k !== 1) throw new Error('mthr: k > 1 (speculative chunks) is not implemented yet; only k = 1');
    this.I = interp;
    this.avail = (os.availableParallelism ? os.availableParallelism() : os.cpus().length) || 1;
    this.srcDir = opts.srcDir || path.join(__dirname, '..', 'core');   // the interpreter sources the workers load
    this.block = Math.max(1, opts.block | 0 || 32);
    this.cap = Math.max(this.block * 2, opts.maxIps | 0 || 65536);
    this.logCap = opts.logCap | 0 || (1 << 17);
    this.minElig = opts.minElig === undefined ? 256 : opts.minElig;   // fewer IPs than this: plain sequential tick (measured break-even on 2 cores is ~256)
    this.spin = opts.spin | 0 || 40000;
    this.maxCores = opts.maxCores | 0 || Math.max(this.avail, 2);
    this.stats = { ticks: 0, seqTicks: 0, parTicks: 0, applied: 0, refused: 0, redo: 0, slow: 0, resyncs: 0 };
    this.prof = !!opts.profile;   // adds stats.msPack / msWait (main thread: packing, and idle waiting for a block)
    if (this.prof) { this.stats.msPack = 0; this.stats.msWait = 0; }

    this.pending = [];            // flat x,y,z,v of writes not yet sent to the workers
    this.pendMax = this.logCap * 4 * 4;
    this.workers = []; this.nw = 0; this.cores = 1; this.seq = 0;
    this.space = null; this.needResync = true;
    this.inTick = false; this.tickHash = new Set(); this.boxChanged = false; this.taint = false;
    this.wantCores = null;
    this.skip = 0; this.skipLen = 1;
    this.H = null;

    this._heatPrev = interp.heat;
    interp.heat = false;
    interp.mthr = this;
    interp._runAll = next => this.runAll(next);
    this._hook(interp.space);

    let c = opts.cores;
    if (opts.workers !== undefined) c = (opts.workers | 0) + 1;
    this.setCores(c === undefined ? 'auto' : c);
  }

  // ── configuration ────────────────────────────────────────
  // cores = total threads including main. 'auto' / 0 = what the machine offers.
  setCores(c) {
    if (c === 'auto' || c === 0) c = this.avail;
    c = Math.max(1, Math.min(c | 0, this.maxCores));
    this._spawn(c - 1);
  }
  // Same, but deferred to the start of the next tick (safe to call from an instruction).
  request(c) { this.wantCores = c; }
  resync() { this.needResync = true; }

  // ── write hook on the interpreter's funge-space ──────────
  // Instance-level override of set()/load(): every write main makes is logged for
  // the replicas, and (during the commit pass) hashed so later IPs' reads can be
  // checked against it. A set() that changes nothing is skipped entirely: it
  // changes neither data nor bounds in the original either.
  _hook(S) {
    if (this.space && this.space !== S) { delete this.space.set; delete this.space.load; }
    this.space = S;
    this.needResync = true; this.pending.length = 0;
    const eng = this, proto = Object.getPrototypeOf(S), baseSet = proto.set, baseLoad = proto.load;
    S.set = function (x, y, z, v) {
      if (this._oob(x, y, z)) { baseSet.call(this, x, y, z, v); return; }   // out of range: the real set() records the fault
      const nv = v | 0, old = this.data.get(this._k(x, y, z));
      if (old === undefined ? nv === 32 : old === nv) return;
      if (eng.inTick) {
        let b = this.getBounds();
        const x0 = b.x0, x1 = b.x1, y0 = b.y0, y1 = b.y1, z0 = b.z0, z1 = b.z1;
        baseSet.call(this, x, y, z, v);
        eng.tickHash.add(L.hcell(x, y, z));
        b = this.getBounds();
        if (b.x0 !== x0 || b.x1 !== x1 || b.y0 !== y0 || b.y1 !== y1 || b.z0 !== z0 || b.z1 !== z1) eng.boxChanged = true;
      } else baseSet.call(this, x, y, z, v);
      if (eng.nw > 0) {                       // no replicas, nothing to tell them
        const p = eng.pending;
        p.push(x, y, z, v);
        if (p.length > eng.pendMax) { p.length = 0; eng.needResync = true; }
      }
    };
    S.load = function (src, dims) { baseLoad.call(this, src, dims); eng.needResync = true; eng.pending.length = 0; };
  }

  // ── workers ──────────────────────────────────────────────
  _err() {
    let s = 'mthr: a worker failed';
    try {
      const b = Buffer.from(this.errb); const z = b.indexOf(0);
      const t = b.subarray(0, z < 0 ? b.length : z).toString('utf8');
      if (t) s += ': ' + t;
    } catch (_) {}
    return new Error(s);
  }
  _stopWorkers() {
    if (this.H) {
      Atomics.store(this.H, L.H_STOP, 1);
      Atomics.add(this.H, L.H_SEQ, 1); Atomics.notify(this.H, L.H_SEQ);
    }
    for (const w of this.workers) w.terminate().catch(() => {});
    this.workers = []; this.nw = 0; this.cores = 1; this.H = null;
  }
  _spawn(n) {
    this._stopWorkers();
    if (n <= 0) return;
    if (n > 60) n = 60;
    const cap = this.cap, B = this.block, nbMax = Math.ceil(cap / B);
    const sab = bytes => new SharedArrayBuffer(bytes);
    const sh = {
      hdr: sab(L.H_LEN * 4), inb: sab(cap * L.IN_W * 8), outb: sab(cap * L.OUT_W * 8), emitb: sab(cap * L.EMAX * 2),
      eligb: sab(cap), blkb: sab(nbMax * 4), logb: sab(this.logCap * 4 * 8), errb: sab(2048),
    };
    this.H = new Int32Array(sh.hdr); this.IN = new Float64Array(sh.inb); this.OUT = new Float64Array(sh.outb);
    this.EMIT = new Uint16Array(sh.emitb); this.ELIG = new Uint8Array(sh.eligb); this.BLK = new Int32Array(sh.blkb);
    this.LOG = new Float64Array(sh.logb); this.errb = new Uint8Array(sh.errb);
    this.seq = 0;
    for (let w = 0; w < n; w++) {
      const wk = new Worker(path.join(__dirname, 'mthr_worker.js'),
        { workerData: Object.assign({}, sh, { index: w, srcDir: this.srcDir, spin: this.spin }) });
      wk.unref(); wk.on('error', () => {});
      this.workers.push(wk);
    }
    this.nw = n; this.cores = n + 1;
    const t0 = Date.now();
    for (;;) {
      const r = Atomics.load(this.H, L.H_READY);
      if (Atomics.load(this.H, L.H_ERR)) { const e = this._err(); this._stopWorkers(); throw e; }
      if (r >= n) break;
      if (Date.now() - t0 > 30000) { this._stopWorkers(); throw new Error('mthr: workers did not start'); }
      Atomics.wait(this.H, L.H_READY, r, 50);
    }
    this.needResync = true;
  }
  _event(kind) {
    Atomics.store(this.H, L.H_EVT, kind);
    this.seq++;
    Atomics.add(this.H, L.H_SEQ, 1);
    if (Atomics.load(this.H, L.H_SLEEP) > 0) Atomics.notify(this.H, L.H_SEQ);
  }
  _waitAcks() {
    const H = this.H, target = this.seq;
    if (!target) return;
    const t0 = Date.now();
    for (let w = 0; w < this.nw; w++) {
      let sp = 0;
      while (Atomics.load(H, L.H_ACK + w) !== target) {
        if (++sp > 100000) {
          sp = 0;
          if (Atomics.load(H, L.H_ERR)) throw this._err();
          if (Date.now() - t0 > 30000) throw new Error('mthr: worker unresponsive');
        }
      }
    }
  }
  _snapshot() {
    const out = [];
    for (const [k, v] of this.space.data) {
      const p = k.split('|');
      out.push(+p[0], +p[1], p.length > 2 ? +p[2] : 0, v);
    }
    return out;
  }
  // Bring the replicas up to main's space (log of writes, or a full snapshot).
  _publish() {
    const H = this.H, S = this.space;
    if (Atomics.load(H, L.H_DESYNC)) { Atomics.store(H, L.H_DESYNC, 0); this.needResync = true; }
    let flat, first = false;
    if (this.needResync) { flat = this._snapshot(); first = true; this.needResync = false; this.pending.length = 0; this.stats.resyncs++; }
    else flat = this.pending;
    const CAP = this.logCap * 4;
    let off = 0;
    while (flat.length - off > CAP) {
      this.LOG.set(flat.slice(off, off + CAP), 0);
      Atomics.store(H, L.H_LOGN, this.logCap); Atomics.store(H, L.H_CLEAR, first ? 1 : 0);
      this._event(L.EVT_LOG); this._waitAcks();
      first = false; off += CAP;
    }
    const n = (flat.length - off) / 4, LOG = this.LOG;
    for (let i = off, j = 0; i < flat.length; i++, j++) LOG[j] = flat[i];
    Atomics.store(H, L.H_LOGN, n); Atomics.store(H, L.H_CLEAR, first ? 1 : 0);
    Atomics.store(H, L.H_SIZE, S.data.size);
    if (flat === this.pending) this.pending.length = 0;
  }

  // ── the tick ─────────────────────────────────────────────
  // Replaces Interpreter._runAll for this instance: step() calls it for phase 2.
  runAll(next) {
    const I = this.I, ips = I.ips, n = ips.length;
    if (this.wantCores !== null) { const c = this.wantCores; this.wantCores = null; this.setCores(c); }
    if (I.space !== this.space) this._hook(I.space);
    this.stats.ticks++;
    // Sequential tick: no workers, too few IPs, tracing, or the last scans found too few speculable IPs
    // (mostly dormant ones, say). After a miss the next few scans are skipped, up to 32 ticks, since
    // sequential is always exact and scanning every tick for nothing costs ~10%.
    if (this.nw === 0 || n <= this.block || n < this.minElig || I.traceGlobal || this.skip > 0) {
      if (this.skip > 0) this.skip--;
      this.stats.seqTicks++;
      for (let i = 0; i < n; i++) I._runIp(ips[i], next);
      return;
    }
    const lim = n < this.cap ? n : this.cap;
    this._waitAcks();

    // 1. pack
    const tp0 = this.prof ? performance.now() : 0;
    const IN = this.IN, EL = this.ELIG, IW = L.IN_W;
    let ne = 0;
    for (let i = 0; i < lim; i++) {
      const ip = ips[i];
      let ok = false;
      if (ip.alive && !ip.dormant && !ip._wakeup && !ip._skipAdvance && !ip.tracing && !ip._hovermode &&
          !ip._invertmode && !ip._queuemode && !ip._switchmode && ip._imap === undefined &&
          (ip.dx !== 0 || ip.dy !== 0 || ip.dz !== 0)) {
        const d = ip.toss.d, len = d.length, m = len < 4 ? len : 4, a = i * IW;
        ok = true;
        for (let j = 0; j < m; j++) {
          const v = d[len - m + j];
          if (typeof v !== 'number') { ok = false; break; }
          IN[a + 12 + j] = v;
        }
        if (ok) {
          IN[a] = ip.x; IN[a + 1] = ip.y; IN[a + 2] = ip.z;
          IN[a + 3] = ip.dx; IN[a + 4] = ip.dy; IN[a + 5] = ip.dz;
          IN[a + 6] = ip.sx; IN[a + 7] = ip.sy; IN[a + 8] = ip.sz;
          IN[a + 9] = ip.stringMode ? 1 : 0; IN[a + 10] = len; IN[a + 11] = m;
          ne++;
        }
      }
      EL[i] = ok ? 1 : 0;
    }
    if (ne < this.minElig) {
      this.skipLen = this.skipLen < 32 ? this.skipLen * 2 : 32; this.skip = this.skipLen;
      this.stats.seqTicks++; for (let i = 0; i < n; i++) I._runIp(ips[i], next); return;
    }
    this.skipLen = 1;

    if (this.prof) this.stats.msPack += performance.now() - tp0;
    // 2. hand the replicas the log, release the workers
    const H = this.H, B = this.block, nb = Math.ceil(lim / B);
    this._publish();
    Atomics.store(H, L.H_N, lim); Atomics.store(H, L.H_B, B); Atomics.store(H, L.H_NBLK, nb);
    Atomics.store(H, L.H_DIMS, I.dims); Atomics.store(H, L.H_NEG, I.allowNeg ? 1 : 0);
    const BLK = this.BLK;
    for (let b = 0; b < nb; b++) BLK[b] = L.B_FREE;
    BLK[0] = L.B_MAIN;
    Atomics.store(H, L.H_CUR, nb - 1);          // workers take blocks from the far end, main from the front
    this.tickHash.clear(); this.boxChanged = false; this.taint = false; this.inTick = true;
    this.stats.parTicks++;
    this._event(L.EVT_TICK);

    // 3. commit, in list order
    try {
      const t0 = Date.now();
      for (let b = 0; b < nb; b++) {
        const lo = b * B, hi = lo + B < lim ? lo + B : lim;
        if (b === 0 || Atomics.compareExchange(BLK, b, L.B_FREE, L.B_MAIN) === L.B_FREE) {
          for (let i = lo; i < hi; i++) this._slow(ips[i], next);
        } else {
          let sp = 0;
          if (this.prof && Atomics.load(BLK, b) !== L.B_DONE) {
            const w0 = performance.now();
            while (Atomics.load(BLK, b) !== L.B_DONE) { if (++sp > 200000) { sp = 0; if (Atomics.load(H, L.H_ERR)) throw this._err(); } }
            this.stats.msWait += performance.now() - w0;
          }
          while (Atomics.load(BLK, b) !== L.B_DONE) {
            if (++sp > 200000) {
              sp = 0;
              if (Atomics.load(H, L.H_ERR)) throw this._err();
              if (Date.now() - t0 > 30000) throw new Error('mthr: worker unresponsive');
            }
          }
          for (let i = lo; i < hi; i++) this._spec(ips[i], i, next);
        }
      }
      for (let i = lim; i < n; i++) this._slow(ips[i], next);
    } finally { this.inTick = false; }
  }

  // Run one IP's turn on the main thread (the exact sequential code), noting
  // whether it could have touched another IP.
  _slow(ip, next) {
    this.stats.slow++;
    if (!this.taint && ip.alive && !(ip.dormant && !ip._wakeup)) {   // a sleeping IP does nothing this tick
      if (ip._imap !== undefined) this.taint = true;
      else if (!ip.stringMode) {
        const c = this.I.space.get(ip.x, ip.y, ip.z);
        if (c === 107) this.taint = true;
        else if (c >= 65 && c <= 90) { const h = ip.fpCache[c - 65]; if (h && h._mthrLocal !== true) this.taint = true; }
      }
    }
    this.I._runIp(ip, next);
  }

  // Apply a worker's result for IP i if it is still valid, else run it here.
  _spec(ip, i, next) {
    if (!ip.alive) return;                                   // same first line as _runIp
    if (this.taint || this.ELIG[i] !== 1) return this._slow(ip, next);
    const OUT = this.OUT, o = i * L.OUT_W;
    if (OUT[o] !== 1) { this.stats.refused++; return this._slow(ip, next); }
    const IN = this.IN, a = i * L.IN_W, d = ip.toss.d, len = IN[a + 10];
    if (d.length !== len || ip.dormant || ip._wakeup) { this.stats.redo++; return this._slow(ip, next); }
    if (this.tickHash.size !== 0) {
      let bad = this.boxChanged;
      if (!bad) {
        const rn = OUT[o + L.O_RN];
        if (rn < 0) bad = true;
        else for (let r = 0; r < rn; r++) if (this.tickHash.has(OUT[o + L.O_R + r])) { bad = true; break; }
      }
      if (bad) { this.stats.redo++; return this._slow(ip, next); }
    }
    this.stats.applied++;
    ip.x = OUT[o + 1]; ip.y = OUT[o + 2]; ip.z = OUT[o + 3];
    ip.dx = OUT[o + 4]; ip.dy = OUT[o + 5]; ip.dz = OUT[o + 6];
    ip.sx = OUT[o + 7]; ip.sy = OUT[o + 8]; ip.sz = OUT[o + 9];
    ip.stringMode = OUT[o + L.O_STR] !== 0;
    const m = IN[a + 11], fn = OUT[o + L.O_FN];
    d.length = len - m;
    for (let f = 0; f < fn; f++) d.push(OUT[o + L.O_F + f]);
    const en = OUT[o + L.O_EN];
    if (en) {
      let s = ''; const e = i * L.EMAX, E = this.EMIT;
      for (let k = 0; k < en; k++) s += String.fromCharCode(E[e + k]);
      this.I.emit(s);
    }
    if (OUT[o + L.O_WH]) this.I.space.set(OUT[o + L.O_WX], OUT[o + L.O_WY], OUT[o + L.O_WZ], OUT[o + L.O_WV]);
    next.push(ip);
  }

  close() {
    this._stopWorkers();
    const I = this.I;
    delete I._runAll;
    if (this.space) { delete this.space.set; delete this.space.load; }
    I.heat = this._heatPrev;
    if (I.mthr === this) I.mthr = null;
  }
}

function attach(interp, opts) { return new MthrEngine(interp, opts); }
module.exports = { attach, MthrEngine };
