/* MODU 0x4D4F4455
   Three modulo variants — the base % operator is ambiguous for
   negative numbers, so MODU provides all three common behaviours.

   M  floored modulo:  result has same sign as divisor (Python %)
   R  C99 modulo:      result has same sign as dividend (C %)
   U  unsigned modulo: result is always non-negative */
FP_REGISTRY.push(function(libs) {
  libs.set(0x4D4F4455, {
    77: ip => { const b = ip.toss.pop(), a = ip.toss.pop(); ip.toss.push(b ? ((a % b) + b) % b : 0); }, // M floored
    82: ip => { const b = ip.toss.pop(), a = ip.toss.pop(); ip.toss.push(b ? (a % b) | 0 : 0); },       // R C99
    85: ip => { const b = ip.toss.pop(), a = ip.toss.pop();                                              // U unsigned
      if (!b) { ip.toss.push(0); return; }
      const r = a % b; ip.toss.push(r < 0 ? (r + Math.abs(b)) | 0 : r | 0);
    },
  });
});
