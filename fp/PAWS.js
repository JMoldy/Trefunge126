/* PAWS 0x50415753
   Millisecond-precision IP velocity pausing.

   Q  ( n -- )  Freeze this IP's delta to (0,0,0) for n milliseconds.
                The IP continues executing each tick but stays in place.
                Any direction instruction (>, <, ^, v, x, etc.) during
                the pause will override the frozen delta normally.
                After n ms the original delta is restored — unless the
                IP has already changed direction, in which case the
                restore is a no-op if the delta has changed. */
FP_REGISTRY.push(function(libs) {
  libs.set(0x50415753, {
    81: ip => {                                                          // Q freeze delta n ms
      const n = ip.toss.pop();
      if (n <= 0) return;
      const sdx = ip.dx, sdy = ip.dy, sdz = ip.dz;
      _advance(ip);
      ip.dx = 0; ip.dy = 0; ip.dz = 0;
      setTimeout(() => {
        // Only restore if nothing else changed the delta in the meantime
        if (ip.dx === 0 && ip.dy === 0 && ip.dz === 0) {
          ip.dx = sdx; ip.dy = sdy; ip.dz = sdz;
        }
      }, n);
    },
  });
});