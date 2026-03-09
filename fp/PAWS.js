/* PAWS 0x50415753
   Millisecond IP velocity pause.
   Q  ( n -- )  Zero this IP's delta for n ms, then restore it.
                IP continues executing in place. Any direction instruction
                during the pause overrides the frozen delta normally.
                After n ms the original delta is restored unless changed. */
FP_REGISTRY.push(function(libs) {
  libs.set(0x50415753, {
    81: ip => {
      const n = ip.toss.pop();
      const dx = ip.dx, dy = ip.dy, dz = ip.dz;
      this.I._advance(ip);         // advance off Q using current delta
      ip._skipAdvance = true;      // suppress end-of-tick advance
      ip.dx = 0; ip.dy = 0; ip.dz = 0;  // now zero the delta
      setTimeout(() => {
        ip.dx = dx;
        if (this.I.dims >= 2) ip.dy = dy;
        if (this.I.dims >= 3) ip.dz = dz;
      }, Math.max(0, n));
    },
  });
});