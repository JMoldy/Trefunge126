'use strict';
/* ═══════════════════════════════════════════════════════════
   mthr_layout.js — shared constants for the threaded engine
   ═══════════════════════════════════════════════════════════

   Required by BOTH mthr.js (main thread) and mthr_worker.js (workers), so the
   two sides cannot disagree about the layout of the shared buffers.

   Node only. Nothing here is part of the browser bundle (bundle.rb lists its
   files explicitly, and fp/*.js is the only glob).

   PER-IP RECORDS
   ──────────────
   Each tick the main thread packs one IN record per speculable IP into a
   Float64Array (a double holds every JS number exactly, including -0 and NaN).
   A worker answers with one OUT record in a second Float64Array. Index = the
   IP's position in interp.ips at the start of the tick, which is also its
   rank in the sequential order — the key that validation compares.

   IN record (stride IN_W)
     x y z dx dy dz sx sy sz   the IP's position, delta and storage offset
     str                       1 if in string mode
     len                       length of the IP's TOSS
     m                         how many of the top elements are packed (min(len,4))
     v0..v3                    those m elements, bottom first

   OUT record (stride OUT_W)
     ok                        1 = result usable, 0 = main must run this IP itself
     x y z dx dy dz sx sy sz str   the IP after its turn
     fn, f0..f7                the TOSS after the turn replaces the top m elements
     wh wx wy wz wv            at most one funge-space write (raw args to set())
     en                        number of UTF-16 units emitted (codes in the emit buffer)
     rn, r0..r15               hashes of every cell read (rn = -1: more than RMAX)
   ═══════════════════════════════════════════════════════════ */

const IN_W = 18, OUT_W = 44;
const FMAX = 8;    // most TOSS elements a speculated turn may leave behind
const RMAX = 16;   // most cell reads recorded per turn
const EMAX = 32;   // most UTF-16 units of output per turn
const MPACK = 4;   // TOSS elements packed per IP (no speculable op pops more)

// IN indices
const I_X = 0, I_Y = 1, I_Z = 2, I_DX = 3, I_DY = 4, I_DZ = 5, I_SX = 6, I_SY = 7, I_SZ = 8,
      I_STR = 9, I_LEN = 10, I_M = 11, I_V = 12;
// OUT indices
const O_OK = 0, O_X = 1, O_Y = 2, O_Z = 3, O_DX = 4, O_DY = 5, O_DZ = 6, O_SX = 7, O_SY = 8, O_SZ = 9,
      O_STR = 10, O_FN = 11, O_F = 12 /* ..19 */, O_WH = 20, O_WX = 21, O_WY = 22, O_WZ = 23, O_WV = 24,
      O_EN = 25, O_RN = 26, O_R = 27 /* ..42 */;

// Header (Int32Array) indices
const H_SEQ = 0,     // event counter: main bumps it to start an event
      H_EVT = 1,     // what the event is (EVT_*)
      H_CUR = 2,     // next block for a worker to try to claim
      H_NBLK = 3, H_N = 4, H_B = 5,
      H_LOGN = 6,    // log entries in the log buffer for this event
      H_CLEAR = 7,   // 1 = empty the replica before applying the log
      H_DIMS = 8, H_NEG = 9,
      H_SIZE = 10,   // main's cell count after the log: a worker checks its own
      H_ERR = 11,    // non-zero: a worker failed (text in the error buffer)
      H_READY = 12,  // workers that finished loading
      H_SLEEP = 13,  // workers parked in Atomics.wait
      H_STOP = 14,
      H_DESYNC = 15, // a worker's replica did not match: main resyncs
      H_ACK = 16;    // H_ACK+w : last event worker w finished
const H_LEN = H_ACK + 64;
const EVT_TICK = 1, EVT_LOG = 2;

// Block states (Int32Array)
const B_FREE = 0, B_MAIN = 1, B_WORKER = 2, B_DONE = 3;

// Hash of a cell, identical on both sides. Collisions only cause a spurious
// conflict (the turn is simply re-run on the main thread), never a missed one.
function hcell(x, y, z) {
  let h = Math.imul(x | 0, 0x9E3779B1);
  h ^= h >>> 16; h = Math.imul(h ^ (y | 0), 0x85EBCA6B);
  h ^= h >>> 13; h = Math.imul(h ^ (z | 0), 0xC2B2AE35);
  h ^= h >>> 16;
  return h | 0;
}

module.exports = {
  IN_W, OUT_W, FMAX, RMAX, EMAX, MPACK,
  I_X, I_Y, I_Z, I_DX, I_DY, I_DZ, I_SX, I_SY, I_SZ, I_STR, I_LEN, I_M, I_V,
  O_OK, O_X, O_Y, O_Z, O_DX, O_DY, O_DZ, O_SX, O_SY, O_SZ, O_STR, O_FN, O_F, O_WH, O_WX, O_WY, O_WZ, O_WV, O_EN, O_RN, O_R,
  H_SEQ, H_EVT, H_CUR, H_NBLK, H_N, H_B, H_LOGN, H_CLEAR, H_DIMS, H_NEG, H_SIZE, H_ERR, H_READY, H_SLEEP, H_STOP, H_DESYNC, H_ACK, H_LEN,
  EVT_TICK, EVT_LOG, B_FREE, B_MAIN, B_WORKER, B_DONE,
  hcell,
};
