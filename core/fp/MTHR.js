/* MTHR 0x4D544852
   Multithreading control. Node only: the threaded engine (mthr.js) has to be
   attached to the interpreter, which the browser build never does.

   A program that loads MTHR does not run differently with threads on or off:
   results are identical, only speed changes. These instructions just let the
   program say how many cores it wants and ask what the machine offers.

   C  (n --)  Use n cores in total, counting the main thread. 1 = no worker
              threads (plain sequential ticks). 0 = as many as the machine has.
              Takes effect at the start of the next tick. Reflects if no
              engine is attached, or n is negative or past the engine's limit.
   N  (-- n)  Push how many threads the machine can run at once.
              1 when no engine is attached.
   T  (-- n)  Push how many cores are in use right now (1 = sequential).

   These three are the only letters the engine treats as "local" (they cannot
   touch another IP), so using them does not force the rest of a tick onto the
   sequential path the way other fingerprints do. N and T report the machine,
   so a program that branches on them is not machine-independent. */
FP_REGISTRY.push(function(libs) {
  const eng = () => this.I.mthr || null;
  const C = ip => {
    const n = ip.toss.pop(), e = eng();
    if (!e || !Number.isInteger(n) || n < 0 || n > e.maxCores) { this._reflect(ip); return; }
    e.request(n);
  };
  const N = ip => { const e = eng(); ip.toss.push(e ? e.avail : 1); };
  const T = ip => { const e = eng(); ip.toss.push(e ? e.cores : 1); };
  C._mthrLocal = N._mthrLocal = T._mthrLocal = true;
  libs.set(0x4D544852, { 67: C, 78: N, 84: T });
});
