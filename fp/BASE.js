/* BASE 0x42415345
   I/O in arbitrary numeric bases.

   B  print TOS as unsigned binary (base 2), space-terminated
   H  print TOS as unsigned hex (base 16), space-terminated
   I  read a string from input, interpret as integer in given base
   N  print TOS as integer in given base (base on stack, then value)
   O  print TOS as unsigned octal (base 8), space-terminated */
FP_REGISTRY.push(function(libs) {
  libs.set(0x42415345, {
    66: ip => { const n = ip.toss.pop(); this.output += (n >>> 0).toString(2)  + ' '; },     // B binary
    72: ip => { const n = ip.toss.pop(); this.output += (n >>> 0).toString(16).toUpperCase() + ' '; }, // H hex
    73: ip => {                                                                               // I read in base
      const b = ip.toss.pop();
      const s = this._readLine().trim();
      const v = parseInt(s, b);
      ip.toss.push(isNaN(v) ? 0 : v);
    },
    78: ip => {                                                                               // N print in base
      const b = ip.toss.pop(), n = ip.toss.pop();
      if (b < 2 || b > 36) { this._reflect(ip); return; }
      this.output += (n < 0 ? '-' : '') + Math.abs(n).toString(b).toUpperCase() + ' ';
    },
    79: ip => { const n = ip.toss.pop(); this.output += (n >>> 0).toString(8)  + ' '; },     // O octal
  });
});
