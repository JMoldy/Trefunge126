/* FPRT 0x46505254
   printf-style string formatting.
   All functions pop a format string and value(s), push the result as a string.
   Reflects if the format produces an error.

   D  (fmt fh fl -- 0gnirts)  Format FPDP double (two-word, low on top)
   F  (fmt f -- 0gnirts)      Format FPSP float
   I  (fmt i -- 0gnirts)      Format integer
   L  (fmt h l -- 0gnirts)    Format long integer (two-word, low on top)
   S  (fmt 0gnirts -- 0gnirts) Format string */
FP_REGISTRY.push(function(libs) {

  // Minimal printf-style formatter — supports %d %i %f %e %g %s %x %o %u
  const fmt = (format, value) => {
    try {
      return format.replace(/%[-+0-9.]*[difeEgGsxXou]/, spec => {
        const t = spec[spec.length - 1];
        if ('di'.includes(t)) return Math.trunc(value).toString(10);
        if ('feEgG'.includes(t)) return t === 'f' ? value.toFixed(6) : value.toExponential();
        if (t === 's') return String(value);
        if ('xX'.includes(t)) return (value >>> 0).toString(16)[t === 'X' ? 'toUpperCase' : 'toLowerCase']();
        if (t === 'o') return (value >>> 0).toString(8);
        if (t === 'u') return (value >>> 0).toString(10);
        return spec;
      }) + ' ';
    } catch(e) { return null; }
  };

  const _buf = new ArrayBuffer(8);
  const _f64 = new Float64Array(_buf);
  const _f32 = new Float32Array(_buf);
  const _i32 = new Int32Array(_buf);

  libs.set(0x46505254, {
    68: ip => {                                                          // D FPDP
      _i32[0] = ip.toss.pop(); _i32[1] = ip.toss.pop();
      const v = _f64[0];
      const f = popStr(ip);
      const r = fmt(f, v);
      if (r === null) { this._reflect(ip); return; }
      pushStr(ip, r);
    },
    70: ip => {                                                          // F FPSP
      _i32[0] = ip.toss.pop();
      const v = _f32[0];
      const f = popStr(ip);
      const r = fmt(f, v);
      if (r === null) { this._reflect(ip); return; }
      pushStr(ip, r);
    },
    73: ip => {                                                          // I integer
      const v = ip.toss.pop();
      const f = popStr(ip);
      const r = fmt(f, v);
      if (r === null) { this._reflect(ip); return; }
      pushStr(ip, r);
    },
    76: ip => {                                                          // L long (two-word)
      const lo = ip.toss.pop(), hi = ip.toss.pop();   // low word on top, high word below
      // combine into a signed 64-bit integer (a plain Number is exact up to 2^53)
      const v = Number(BigInt.asIntN(64, (BigInt(hi) << 32n) | BigInt(lo >>> 0)));
      const f = popStr(ip);
      const r = fmt(f, v);
      if (r === null) { this._reflect(ip); return; }
      pushStr(ip, r);
    },
    83: ip => {                                                          // S string
      const v = popStr(ip);
      const f = popStr(ip);
      const r = fmt(f, v);
      if (r === null) { this._reflect(ip); return; }
      pushStr(ip, r);
    },
  });
});