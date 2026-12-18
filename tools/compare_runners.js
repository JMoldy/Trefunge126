// Runs the same random programs on two copies of the runner and checks that output and tick counts are identical.
//   node tools/compare_runners.js OLD_funge.js NEW_funge.js [--count 60] [--ticks 200000] [--seed 7] [--keep DIR]
// OLD is node/funge.js from a copy of the tree before the change you are testing, NEW the one after.
// The programs are random instructions (so they p and g all over the place), made from fixed seeds: the same files every time.
// Every third one uses h and l and is run with --dims 3. Exit code 0 if all match, 1 if any differ.
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');

const a = process.argv.slice(2), opt = { count: 60, ticks: 200000, seed: 7, keep: null }, files = [];
for (let i = 0; i < a.length; i++) {
  if (a[i] === '--count') opt.count = +a[++i];
  else if (a[i] === '--ticks') opt.ticks = +a[++i];
  else if (a[i] === '--seed') opt.seed = +a[++i];
  else if (a[i] === '--keep') opt.keep = a[++i];
  else files.push(a[i]);
}
if (files.length !== 2) { console.error('usage: node tools/compare_runners.js OLD_funge.js NEW_funge.js [--count N] [--ticks N] [--seed N] [--keep DIR]'); process.exit(2); }

function rng(seed) {   // mulberry32
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function program(i) {
  const r = rng(1000 + i), d3 = i % 3 === 2;
  const chars = '><^v?+-*:$\\.,pg#0123456789 " abcdefgh_|wr[]sn;' + (d3 ? 'hl' : '');
  const w = 6 + Math.floor(r() * 25), h = 3 + Math.floor(r() * 12), rows = [];
  for (let y = 0; y < h; y++) { let s = ''; for (let x = 0; x < w; x++) s += r() < 0.7 ? chars[Math.floor(r() * chars.length)] : ' '; rows.push(s); }
  rows[0] = '>' + rows[0].slice(1);      // start by heading east
  return { text: rows.join('\n') + '\n', d3 };
}
function run(script, file, d3) {
  const args = [script, '--seed', String(opt.seed), '--max-ticks', String(opt.ticks), '--stats'];
  if (d3) args.push('--dims', '3');
  args.push(file);
  const r = cp.spawnSync(process.execPath, args, { input: '', timeout: 120000, maxBuffer: 1 << 28 });
  const m = /(\d+) ticks/.exec(String(r.stderr));
  return { out: r.stdout, ticks: m ? m[1] : '?', code: r.status };
}

const dir = opt.keep || fs.mkdtempSync(path.join(os.tmpdir(), 'funge-compare-'));
fs.mkdirSync(dir, { recursive: true });
let same = 0, diff = 0, capped = 0, bytes = 0;
for (let i = 0; i < opt.count; i++) {
  const p = program(i), f = path.join(dir, 'rp' + String(i).padStart(2, '0') + '.b98');
  fs.writeFileSync(f, p.text);
  const o = run(files[0], f, p.d3), n = run(files[1], f, p.d3);
  bytes += o.out.length;
  if (+o.ticks >= opt.ticks) capped++;
  if (o.out.equals(n.out) && o.ticks === n.ticks && o.code === n.code) same++;
  else { diff++; console.log(`DIFFERENT: ${f}  ticks ${o.ticks} vs ${n.ticks}, exit ${o.code} vs ${n.code}, output ${o.out.length} vs ${n.out.length} bytes`); }
}
console.log(`${opt.count} programs, seed ${opt.seed}, ${opt.ticks} ticks each: ${same} identical, ${diff} different (${capped} ran to the tick limit, ${bytes} bytes of output)`);
if (!opt.keep) fs.rmSync(dir, { recursive: true, force: true });
process.exit(diff ? 1 : 0);
