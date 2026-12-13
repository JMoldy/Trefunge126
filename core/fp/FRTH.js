/* FRTH 0x46525448
   Forth-style stack operations beyond what core Funge-98 provides.

   D  depth  — push the current stack depth
   L  roll   — rotate the stack (see below)
   O  over   — push a copy of the second item: (a b -- a b a)
   P  pick   — push a copy of the nth item from top (0=top, 1=second, ...)
   R  rot    — rotate top three: (a b c -- b c a)

   L (roll) semantics:
     Positive n: lift the item n places below the top (0-indexed: 0 = top) to the top.
       n=1 = swap, n=2 = rot (a b c -- b c a).
       e.g. n=3 on [..., a, b, c, d, e] (top=e): removes b, pushes it → [..., a, c, d, e, b]
     Negative n: bury the top item |n| positions below the new top.
       n=-1 = swap, n=-2 = insert two below top, etc.
     n=0: no-op (the top item is already on top). */
FP_REGISTRY.push(function(libs) {
  libs.set(0x46525448, {
    68: ip => ip.toss.push(ip.toss.d.length),                            // D depth
    76: ip => {                                                           // L roll
      const n = ip.toss.pop(), d = ip.toss.d;
      if (n === 0) return;
      if (n > 0) {
        const item = d.splice(Math.max(0, d.length - 1 - n), 1)[0] ?? 0;
        d.push(item);
      } else {
        const item = d.pop() ?? 0;
        d.splice(Math.max(0, d.length + n), 0, item);
      }
    },
    79: ip => {                                                           // O over (a b -- a b a)
      const b = ip.toss.pop(), a = ip.toss.pop();
      ip.toss.push(a); ip.toss.push(b); ip.toss.push(a);
    },
    80: ip => {                                                           // P pick (0=top)
      const n = ip.toss.pop();
      if (n < 0) { this._reflect(ip); return; }
      ip.toss.push(ip.toss.d[ip.toss.d.length - 1 - n] ?? 0);
    },
    82: ip => {                                                           // R rot (a b c -- b c a)
      const c = ip.toss.pop(), b = ip.toss.pop(), a = ip.toss.pop();
      ip.toss.push(b); ip.toss.push(c); ip.toss.push(a);
    },
  });
});
