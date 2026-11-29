/* FPSP 0x46505350
   Single-precision floating point.
   Floats stored as IEEE 754 32-bit bit patterns reinterpreted as signed ints.
   Trig functions work in radians. */

   

FP_REGISTRY.push(function(libs) {

  const _buf = new ArrayBuffer(4);
  const _f32 = new Float32Array(_buf);
  const _i32 = new Int32Array(_buf);
  const fi = i => { _i32[0] = i; return _f32[0]; };
  const If = f => { _f32[0] = Math.fround(f); return _i32[0]; };
  const CONSTS = [
    Math.fround(Math.PI),                    // 0  π
    Math.fround(Math.PI * 2),                // 1  τ
    Math.fround(Math.E),                     // 2  e
    Math.fround((1 + Math.sqrt(5)) / 2),     // 3  φ  golden ratio
    Math.fround(Math.SQRT2),                 // 4  √2
    Math.fround(Math.sqrt(3)),               // 5  √3
    Math.fround(Math.sqrt(5)),               // 6  √5
    Math.fround(Math.LN2),                   // 7  ln 2
    Math.fround(Math.LN10),                  // 8  ln 10
    Math.fround(Math.LOG2E),                 // 9  log₂ e
    Math.fround(Math.LOG10E),                // 10 log₁₀ e
    Math.fround(1 / Math.PI),                // 11 1/π
    Math.fround(Math.SQRT1_2),               // 12 1/√2
    Math.fround(1.1920929e-7),               // 13 ε  (float32 machine epsilon, FPSP only)
];
  libs.set(0x46505350, {
    65: ip => {                                           // A  (a b -- n)  add
      const b = fi(ip.toss.pop()), a = fi(ip.toss.pop());
      ip.toss.push(If(a + b));
    },
    66: ip => {                                           // B  (n -- n)  sin
      ip.toss.push(If(Math.sin(fi(ip.toss.pop()))));
    },
    67: ip => {                                           // C  (n -- n)  cos
      ip.toss.push(If(Math.cos(fi(ip.toss.pop()))));
    },
    68: ip => {                                           // D  (a b -- n)  divide
      const b = fi(ip.toss.pop()), a = fi(ip.toss.pop());
      ip.toss.push(If(b === 0 ? 0 : a / b));
    },
    69: ip => { ip.toss.push(If(Math.asin(fi(ip.toss.pop())))); }, // E arcsin (no domain check)
    70: ip => {                                           // F  (n -- n)  integer to float
      ip.toss.push(If(ip.toss.pop()));
    },
    71: ip => {                                           // G  (n -- n)  arctan
      ip.toss.push(If(Math.atan(fi(ip.toss.pop()))));
    },
    72: ip => { ip.toss.push(If(Math.acos(fi(ip.toss.pop())))); },           // H arccos
    73: ip => {                                           // I  (n -- n)  float to integer (truncate)
      ip.toss.push(Math.trunc(fi(ip.toss.pop())) | 0);
    },
    75: ip => {                                           // K  (n -- n)  natural log
      ip.toss.push(If(Math.log(fi(ip.toss.pop()))));
    },
    76: ip => {                                           // L  (n -- n)  base-10 log
      const a = fi(ip.toss.pop());
      if (a <= 0) { this._reflect(ip); return; }
      ip.toss.push(If(Math.log10(a)));
    },
    77: ip => {                                           // M  (a b -- n)  multiply
      const b = fi(ip.toss.pop()), a = fi(ip.toss.pop());
      ip.toss.push(If(a * b));
    },
    78: ip => {                                           // N  (n -- n)  negate
      ip.toss.push(If(-fi(ip.toss.pop())));
    },
    80: ip => {                                           // P  (n -- )  print float
      this.I.emit(fi(ip.toss.pop()).toString() + ' ');
    },
    81: ip => { ip.toss.push(If(Math.sqrt(fi(ip.toss.pop())))); },           // Q sqrt
    82: ip => {                                           // R  (0gnirts -- n)  string to float
      const s = popStr(ip);
      const v = parseFloat(s);
      ip.toss.push(If(isNaN(v) ? 0 : v));
    },
    83: ip => {                                           // S  (a b -- n)  subtract
      const b = fi(ip.toss.pop()), a = fi(ip.toss.pop());
      ip.toss.push(If(a - b));
    },
    84: ip => {                                           // T  (n -- n)  tan
      ip.toss.push(If(Math.tan(fi(ip.toss.pop()))));
    },
    86: ip => {                                           // V  (n -- n)  absolute value
      ip.toss.push(If(Math.abs(fi(ip.toss.pop()))));
    },
    88: ip => {                                           // X  (n -- n)  exponential (e^n)
      ip.toss.push(If(Math.exp(fi(ip.toss.pop()))));
    },
    89: ip => {                                           // Y  (x y -- n)  x to the power of y
      const y = fi(ip.toss.pop()), x = fi(ip.toss.pop());
      ip.toss.push(If(Math.pow(x, y)));
    },
    90: ip => {                                                            // Z constants table
      const n = (ip.toss.pop());
      if (n < 0 || n >= CONSTS.length) { this._reflect(ip); return; }
      ip.toss.push(If(CONSTS[n]));
    }
  });
});