'use strict';
/* ═══════════════════════════════════════════════════════════
   funge.js — run a Funge-98 program under Node, outside the editor
   ═══════════════════════════════════════════════════════════

     node node/funge.js [options] <program>

   <program> is a .b98 / .txt source file, or a .tf126 save (the IDE's JSON
   save; a .json of the same format also works). The file is recognised by its
   content, not its name.

   It runs the same interpreter the IDE does: the files in ../core are loaded
   as they are, so a fix made there is a fix here. Only the surroundings differ.

   Options
     --dims 1|2|3     Funge dimensions. Default: what a .tf126 save was saved
                      with; otherwise 3 if the source has a form feed or z
                      cells, else 2.
     --neg            Negative coordinates on.   --no-neg: off.
                      Default: what a .tf126 save was saved with; otherwise on
                      if there are cells at negative coordinates.
     --cores N|auto   Run on N threads (the threaded engine, mthr.js). Results
                      are identical, only speed changes. Default: off, and
                      then the MTHR fingerprint's C instruction reflects.
     --root DIR       Folder that the i and o instructions read and write.
                      Default: the current folder. Paths that leave it
                      (.. or absolute) are refused unless --any-path is given.
     --any-path       Let i and o reach any file the user can.
     --seed N         Make ? (random direction) repeatable.
     --max-ticks N    Stop after N ticks (exit code 124).
     --utf8           Read the source and stdin as UTF-8 text and write output
                      as UTF-8 text, as the IDE does. Default is bytes in,
                      bytes out: each byte is one cell, and output cells under
                      256 are written as single bytes (what Mycology expects).
     --stats          Print ticks and time to stderr when the program ends.
     --help

   Standard input and output stream: output appears as the program produces
   it, and the program waits for input where it asks for it (~ and &). The
   exit code is the one given to q (0 when the program ends with @).

   What differs from the IDE
     - MUSE and TURT run but make no sound and draw nothing.
     - PAWS counts milliseconds as ticks (1 ms = 1 tick), so a run is the same
       on every machine.
     - No heatmap, flashes, breakpoints or tracing.
   ═══════════════════════════════════════════════════════════ */
const fs = require('fs'), path = require('path');
const { StringDecoder } = require('string_decoder');
const tty = require('tty');

const CORE = path.join(__dirname, '..', 'core');
const FILE_MAX = 64 * 1024 * 1024;   // largest file i will read

// ── command line ─────────────────────────────────────────
function usage() {
  const t = fs.readFileSync(__filename, 'utf8');
  const a = t.indexOf('     node node/funge.js'), b = t.indexOf('   ═══', a);
  return t.slice(a, b).replace(/\r/g, '').replace(/^   /gm, '').trimEnd() + '\n';
}
function fail(msg) { process.stderr.write('funge: ' + msg + '\n'); process.exit(2); }
function parseArgs(argv) {
  const o = { dims: 'auto', neg: 'auto', cores: null, root: process.cwd(), anyPath: false, seed: null, maxTicks: 0, utf8: false, stats: false, file: null };
  const num = (name, v, min) => { const n = Number(v); if (v === undefined || v === '' || !Number.isInteger(n) || n < min) fail(name + ' needs a whole number' + (min > 0 ? ' of at least ' + min : '')); return n; };
  for (let i = 0; i < argv.length; i++) {
    let a = argv[i], v;
    const eq = a.startsWith('--') ? a.indexOf('=') : -1;
    if (eq > 0) { v = a.slice(eq + 1); a = a.slice(0, eq); }
    const val = () => v !== undefined ? v : argv[++i];
    switch (a) {
      case '--dims': { const n = num('--dims', val(), 1); if (n > 3) fail('--dims is 1, 2 or 3'); o.dims = n; break; }
      case '--neg': o.neg = true; break;
      case '--no-neg': o.neg = false; break;
      case '--cores': { const s = val(); o.cores = s === 'auto' ? 'auto' : num('--cores', s, 1); break; }
      case '--root': o.root = path.resolve(val() || fail('--root needs a folder')); break;
      case '--any-path': o.anyPath = true; break;
      case '--seed': o.seed = num('--seed', val(), 0); break;
      case '--max-ticks': o.maxTicks = num('--max-ticks', val(), 1); break;
      case '--utf8': o.utf8 = true; break;
      case '--stats': o.stats = true; break;
      case '--help': case '-h': process.stdout.write(usage()); process.exit(0); break;
      default:
        if (a.startsWith('-') && a !== '-') fail('unknown option ' + a + ' (try --help)');
        if (o.file !== null) fail('only one program file at a time');
        o.file = a;
    }
  }
  if (o.file === null) { process.stderr.write(usage()); process.exit(2); }
  return o;
}

// ── the interpreter, loaded from ../core into its own context ──
// The context stands in for the page: window/document are empty shells, so
// MUSE and TURT run with no sound and no canvas. setTimeout is replaced by a
// tick clock (PAWS).
function boot(opts) {
  const stub = new Proxy(function () {}, {
    get: (t, k) => k === Symbol.toPrimitive ? () => 0 : stub,
    set: () => true, apply: () => stub, construct: () => stub,
  });
  const timers = [];
  let timerId = 0, tickNow = () => 0;
  // The core is loaded as a function body, with the browser things it may touch passed in as parameters, so it sees only these and nothing
  // of this process. (A separate vm context did the same job but ran the interpreter at under half the speed.)
  const env = {
    console, performance,
    window: { AudioContext: stub }, document: { getElementById: () => null }, navigator: {},
    setTimeout: (fn, ms) => { const t = { id: ++timerId, at: tickNow() + Math.max(0, +ms || 0), fn }; timers.push(t); return t.id; },
    clearTimeout: id => { const i = timers.findIndex(t => t.id === id); if (i >= 0) timers.splice(i, 1); },
  };
  const read = f => fs.readFileSync(path.join(CORE, f), 'utf8').replace(/\r/g, '');
  const fps = fs.readdirSync(path.join(CORE, 'fp')).filter(f => f.endsWith('.js')).sort().map(f => 'fp/' + f);
  let src = ['funge-space.js', 'fingerprints.js', ...fps, 'interpreter.js'].map(read).join('\n;\n');
  if (opts.seed !== null) {   // mulberry32, on a copy of Math, so seeding does not touch this process's own Math.random
    let a = opts.seed >>> 0;
    const M = {}; for (const k of Object.getOwnPropertyNames(Math)) M[k] = Math[k];
    M.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    env.Math = M;
  }
  src += '\n;return {Interpreter,FungeSpace,IP};';
  const X = new Function(...Object.keys(env), src)(...Object.values(env));
  return { X, timers, setClock: f => { tickNow = f; } };
}

// ── loading the program ──────────────────────────────────
function loadProgram(I, opts) {
  let buf;
  try { buf = fs.readFileSync(opts.file); } catch (e) { fail('cannot read ' + opts.file + ' (' + e.code + ')'); }
  let gz = false;
  if (buf[0] === 0x1f && buf[1] === 0x8b) { try { buf = require('zlib').gunzipSync(buf); gz = true; } catch (e) { /* not gzip after all: read the bytes as they are */ } }
  let text = buf.toString(gz || opts.utf8 ? 'utf8' : 'latin1');   // a .tf126 is gzipped UTF-8 JSON
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  let save = null, saved = {};   // saved: the options the IDE recorded in a .tf126
  if (text.trimStart().startsWith('{')) {   // same test the IDE uses for a save
    try { const o = JSON.parse(text); if (I.space.constructor.isSave(o)) { save = o; if (o.options && typeof o.options === 'object') saved = o.options; } } catch (e) { /* plain text then */ }
  }
  let dims = opts.dims, neg = opts.neg;   // a flag on the command line beats the save, the save beats guessing
  if (dims === 'auto' && (saved.dims === 1 || saved.dims === 2 || saved.dims === 3)) dims = saved.dims;
  if (neg === 'auto' && typeof saved.negSpace === 'boolean') neg = saved.negSpace;
  let b = null;
  if (save) { I.space.loadSaveObject(save); b = I.space.getBounds(); }
  if (dims === 'auto') dims = save ? (b.z0 !== 0 || b.z1 !== 0 ? 3 : 2) : (text.includes('\f') ? 3 : 2);
  if (neg === 'auto') neg = !!save && (b.x0 < 0 || b.y0 < 0 || b.z0 < 0);
  I.dims = dims; I.allowNeg = neg;
  if (!save) I.space.load(text, dims);
  return { dims, neg, save: !!save };
}

// ── i and o on real files ────────────────────────────────
function makeFileIO(root, anyPath) {
  const resolve = name => {
    if (!name || name.includes('\0')) return null;
    const full = path.resolve(root, process.platform === 'win32' ? name.replace(/\//g, path.sep) : name);
    if (anyPath) return full;
    const rel = path.relative(root, full);
    return rel === '' || rel.startsWith('..') || path.isAbsolute(rel) ? null : full;
  };
  return {
    read(name) {
      const f = resolve(name); if (!f) return null;
      try { const st = fs.statSync(f); return st.isFile() && st.size <= FILE_MAX ? new Uint8Array(fs.readFileSync(f)) : null; } catch (e) { return null; }
    },
    write(name, bytes) {
      const f = resolve(name); if (!f) return false;
      try { fs.writeFileSync(f, bytes); return true; } catch (e) { return false; }
    },
  };
}

// ── main ─────────────────────────────────────────────────
function main() {
  const opts = parseArgs(process.argv.slice(2));
  const { X, timers, setClock } = boot(opts);
  const I = new X.Interpreter();
  const info = loadProgram(I, opts);
  I.init();
  setClock(() => I.tick);
  I.heat = false;
  I.fileIO = makeFileIO(opts.root, opts.anyPath);
  let exitCode = 0;
  I.onHalt = rc => { exitCode = rc | 0; };

  let eng = null;
  if (opts.cores !== null) {
    const { attach } = require('./mthr.js');
    eng = attach(I, { cores: opts.cores });
  }

  // output: collect in I.output, write in batches
  const sab = new Int32Array(new SharedArrayBuffer(4));
  const sleep = ms => Atomics.wait(sab, 0, 0, ms);
  const encode = s => {
    if (opts.utf8) return Buffer.from(s, 'utf8');
    let wide = false;
    for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 255) { wide = true; break; }
    if (!wide) return Buffer.from(s, 'latin1');
    return Buffer.concat([...s].map(ch => ch.codePointAt(0) < 256 ? Buffer.from([ch.codePointAt(0)]) : Buffer.from(ch, 'utf8')));
  };
  const writeAll = (fd, buf) => {
    let off = 0;
    while (off < buf.length) {
      try { off += fs.writeSync(fd, buf, off, buf.length - off); }
      catch (e) { if (e.code === 'EAGAIN') { sleep(2); continue; } if (e.code === 'EPIPE') process.exit(0); throw e; }
    }
  };
  const flush = () => { if (!I.output) return; const s = I.output; I.output = ''; writeAll(1, encode(s)); };

  // input: wait for stdin right where the program asks for it
  const dec = new StringDecoder(opts.utf8 ? 'utf8' : 'latin1'), rb = Buffer.alloc(65536);
  let ended = false;
  const addInput = s => {
    if (I.inputPos > 0) { I.inputBuf = I.inputBuf.slice(I.inputPos); I.inputPos = 0; }
    I.inputBuf += opts.utf8 || tty.isatty(0) ? s.replace(/\r\n/g, '\n') : s;   // a console sends CRLF; pipes are passed through as bytes
  };
  const more = () => {   // blocks until input arrives; false at the end of input
    if (ended) return false;
    flush();   // show any prompt first
    for (;;) {
      let n = 0;
      try { n = fs.readSync(0, rb, 0, rb.length, null); }
      catch (e) { if (e.code === 'EAGAIN') { sleep(5); continue; } n = 0; }   // EOF and any other error end the input
      if (n === 0) { ended = true; const rest = dec.end(); if (rest) { addInput(rest); return true; } return false; }
      const s = dec.write(rb.subarray(0, n));
      if (s) { addInput(s); return true; }
    }
  };
  const readChar0 = I.readChar.bind(I), readInt0 = I.readInt.bind(I);
  I.readChar = () => { if (I.inputPos >= I.inputBuf.length) more(); return readChar0(); };
  I.readInt = () => {   // wait until a whole number has arrived (something after its last digit) or input ends
    for (;;) {
      const s = I.inputBuf.substring(I.inputPos), m = s.match(/[+\-]?\d+/);
      if (m && m.index + m[0].length < s.length) break;
      if (!more()) break;
    }
    return readInt0();
  };

  const t0 = Date.now();
  let limited = false, last = t0;
  try {
    while (!I.halted) {
      for (let i = 0; i < 2048 && !I.halted; i++) {
        I.step();
        if (timers.length) for (let j = 0; j < timers.length;) { const t = timers[j]; if (t.at <= I.tick) { timers.splice(j, 1); t.fn(); } else j++; }
        if (opts.maxTicks && I.tick >= opts.maxTicks) { limited = true; I.halted = true; }
      }
      if (I.output.length > 8192 || (I.output && Date.now() - last > 50)) { flush(); last = Date.now(); }
    }
    flush();
  } catch (e) {
    try { flush(); } catch (_) { /* nothing more to do */ }
    process.stderr.write('funge: ' + (e && e.stack || e) + '\n');
    if (eng) eng.close();
    process.exit(1);
  }
  if (opts.stats) process.stderr.write(`funge: ${I.tick} ticks, ${((Date.now() - t0) / 1000).toFixed(3)} s, ${info.dims}D${info.neg ? ', negative coordinates' : ''}${eng ? `, ${eng.cores} core(s), ${eng.stats.parTicks} threaded ticks` : ''}\n`);
  if (eng) eng.close();
  if (limited) { process.stderr.write(`funge: stopped after ${opts.maxTicks} ticks\n`); process.exit(124); }
  process.exit(exitCode & 255);
}
main();
