/* IMTH 0x494D5448
   Integer math extensions.

   A  average of n values (pops n, then n values; reflects if n<0)
   B  absolute value
   C  multiply by 100
   D  decrement toward zero (n>0: n-1, n<0: n+1, 0: 0)
   E  multiply by 10000
   F  factorial (reflects if negative)
   G  sign (-1, 0, or 1)
   H  multiply by 1000
   I  increment away from zero (n>0: n+1, n<0: n-1, 0: 0)
   L  arithmetic shift left by c bits (negative c shifts right)
   N  minimum of n values (reflects if n<=0)
   R  arithmetic shift right by c bits (negative c shifts left)
   S  sum of n values (reflects if n<0)
   T  multiply by 10
   U  print TOS as unsigned integer
   X  maximum of n values (reflects if n<=0)
   Z  negate */
FP_REGISTRY.push(function(libs) {
  libs.set(0x494D5448, {
    65: ip => {                                                           // A average
      const n = ip.toss.pop();
      if (n < 0) { this._reflect(ip); return; }
      let s = 0; for (let i = 0; i < n; i++) s += ip.toss.pop();
      ip.toss.push(n ? Math.round(s / n) : 0);
    },
    66: ip => ip.toss.push(Math.abs(ip.toss.pop())),                     // B abs
    67: ip => ip.toss.push(ip.toss.pop() * 100),                         // C *100
    68: ip => { const n = ip.toss.pop(); ip.toss.push(n > 0 ? n-1 : n < 0 ? n+1 : 0); }, // D toward 0
    69: ip => ip.toss.push(ip.toss.pop() * 10000),                       // E *10000
    70: ip => {                                                           // F factorial
      const n = ip.toss.pop();
      if (n < 0) { this._reflect(ip); return; }
      let f = 1; for (let i = 2; i <= n; i++) f *= i;
      ip.toss.push(f | 0);
    },
    71: ip => { const n = ip.toss.pop(); ip.toss.push(n > 0 ? 1 : n < 0 ? -1 : 0); }, // G sign
    72: ip => ip.toss.push(ip.toss.pop() * 1000),                        // H *1000
    73: ip => { const n = ip.toss.pop(); ip.toss.push(n > 0 ? n+1 : n < 0 ? n-1 : 0); }, // I away from 0
    76: ip => { const c = ip.toss.pop(), n = ip.toss.pop(); ip.toss.push(c >= 0 ? n << c : n >> (-c)); }, // L shift left
    78: ip => {                                                           // N minimum of n
      const n = ip.toss.pop();
      if (n <= 0) { this._reflect(ip); return; }
      let m = ip.toss.pop(); for (let i = 1; i < n; i++) { const v = ip.toss.pop(); if (v < m) m = v; }
      ip.toss.push(m);
    },
    82: ip => { const c = ip.toss.pop(), n = ip.toss.pop(); ip.toss.push(c >= 0 ? n >> c : n << (-c)); }, // R shift right
    83: ip => {                                                           // S sum of n
      const n = ip.toss.pop();
      if (n < 0) { this._reflect(ip); return; }
      let s = 0; for (let i = 0; i < n; i++) s += ip.toss.pop();
      ip.toss.push(s | 0);
    },
    84: ip => ip.toss.push(ip.toss.pop() * 10),                          // T *10
    85: ip => { this.output += (ip.toss.pop() >>> 0) + ' '; },           // U unsigned print
    88: ip => {                                                           // X maximum of n
      const n = ip.toss.pop();
      if (n <= 0) { this._reflect(ip); return; }
      let m = ip.toss.pop(); for (let i = 1; i < n; i++) { const v = ip.toss.pop(); if (v > m) m = v; }
      ip.toss.push(m);
    },
    90: ip => ip.toss.push(-ip.toss.pop()),                              // Z negate
  });
});
