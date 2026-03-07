/* BOOL 0x424F4F4C
   Bitwise boolean operations on integers.
   A  AND  (a & b)
   N  NOT  (~a, bitwise complement)
   O  OR   (a | b)
   X  XOR  (a ^ b) */
FP_REGISTRY.push(function(libs) {
  libs.set(0x424F4F4C, {
    65: ip => { const b = ip.toss.pop(), a = ip.toss.pop(); ip.toss.push(a & b); }, // A AND
    78: ip => { ip.toss.push(~ip.toss.pop()); },                                    // N NOT
    79: ip => { const b = ip.toss.pop(), a = ip.toss.pop(); ip.toss.push(a | b); }, // O OR
    88: ip => { const b = ip.toss.pop(), a = ip.toss.pop(); ip.toss.push(a ^ b); }, // X XOR
  });
});
