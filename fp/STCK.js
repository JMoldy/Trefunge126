/* STCK 0x5354434B
   Extended stack manipulation.

   B  bury     — pop n and v, insert v at depth n from top
                 (n<0: pads stack with |n| zeros, then pushes v)
   C  count    — push current stack depth (same as FRTH D)
   D  dup-n    — duplicate the top n items as a group
   N  reverse-n — reverse the top n items
   R  reverse  — reverse the entire stack
   S  dup-second — duplicate the second item: (a b -- a a b)
   T  swap-deep  — swap the second and third items: (a b c -- b a c)
   U  drop-until — pop values until the sentinel n is found on top;
                   pushes the count of values dropped (reflects if n not found) */
FP_REGISTRY.push(function(libs) {
  libs.set(0x5354434B, {
    66: ip => {                                                           // B bury
      const n = ip.toss.pop(), v = ip.toss.pop(), d = ip.toss.d;
      if (n >= 0) {
        if (n > d.length) { this._reflect(ip); return; }
        d.splice(d.length - n, 0, v);
      } else {
        for (let i = 0; i < -n; i++) d.push(0);
        d.push(v);
      }
    },
    67: ip => ip.toss.push(ip.toss.d.length),                            // C count
    68: ip => {                                                           // D dup top-n group
      const n = ip.toss.pop(), d = ip.toss.d, orig = d.slice();
      for (let i = 0; i < n; i++) d.push(orig[orig.length - n + i] ?? 0);
    },
    78: ip => {                                                           // N reverse top n
      const n = ip.toss.pop(), d = ip.toss.d;
      const seg = d.splice(Math.max(0, d.length - n)).reverse();
      seg.forEach(v => d.push(v));
    },
    82: ip => ip.toss.d.reverse(),                                        // R reverse all
    83: ip => {                                                           // S dup second (a b -- a a b)
      const d = ip.toss.d;
      if (d.length < 2) return;
      d.splice(d.length - 1, 0, d[d.length - 2]);
    },
    84: ip => {                                                           // T swap 2nd+3rd
      const d = ip.toss.d;
      if (d.length < 3) return;
      const tmp = d[d.length - 2]; d[d.length - 2] = d[d.length - 3]; d[d.length - 3] = tmp;
    },
    85: ip => {                                                           // U drop until sentinel
      const d = ip.toss.d, n = ip.toss.pop();
      let dropped = 0;
      while (d.length && d[d.length - 1] !== n) { d.pop(); dropped++; }
      if (!d.length) { this._reflect(ip); return; }
      ip.toss.push(dropped);
    },
  });
});
