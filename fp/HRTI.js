/* HRTI 0x48525449
   High-Resolution Timer Interface.
   Provides microsecond-precision timing using performance.now().

   Each IP has its own independent mark (stored by IP id).

   E  erase mark  — delete this IP's stored mark
   G  granularity — push 1 (we have microsecond resolution)
   M  mark        — record current time for this IP
   S  second      — push seconds elapsed since interpreter started
   T  timer       — push microseconds since this IP's last mark (reflects if no mark) */
FP_REGISTRY.push(function(libs) {
  const startMs = Date.now();          // wall-clock ms at interpreter load
  const marks   = new Map();           // ipId -> performance.now() snapshot (microseconds)

  libs.set(0x48525449, {
    69: ip => marks.delete(ip.id),                                                            // E erase
    71: ip => ip.toss.push(1),                                                                // G granularity (1 microsecond)
    77: ip => marks.set(ip.id, performance.now() * 1000 | 0),                                // M mark
    83: ip => ip.toss.push(((Date.now() - startMs) / 1000) | 0),                             // S seconds since start
    84: ip => {                                                                               // T timer
      const m = marks.get(ip.id);
      if (m == null) { this._reflect(ip); return; }
      ip.toss.push((performance.now() * 1000 | 0) - m);
    },
  });
});
