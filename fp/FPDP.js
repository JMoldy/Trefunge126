/* FPDP 0x46504450
   Double-precision floating point. Values stored as two 32-bit integers
   on the stack (high word on top, low word below) representing the IEEE 754
   64-bit bit pattern.

   Binary ops pop order: b = first pop (top pair), a = second pop (below pair).

   A  (a b -- n)    Add
   B  (n -- n)      Sin
   C  (n -- n)      Cos
   D  (a b -- n)    Divide
   E  (n -- n)      Arcsin
   F  (n -- n)      Integer to double
   G  (n -- n)      Arctan
   H  (n -- n)      Arccos
   I  (n -- n)      Double to integer (truncate)
   K  (n -- n)      Natural log
   L  (n -- n)      Base-10 log
   M  (a b -- n)    Multiply
   N  (n -- n)      Negate
   P  (n -- )       Print double
   Q  (n -- n)      Square root
   R  (0gnirts -- n) String to double
   S  (a b -- n)    Subtract
   T  (n -- n)      Tan
   V  (n -- n)      Absolute value
   X  (n -- n)      Exponential (e^n)
   Y  (x y -- n)    x to the power of y
   Z  (n -- n)      Push constant n from table:
                    0=π  1=τ  2=e  3=φ  4=√2  5=√3  6=√5  7=ln2  8=ln10
                    9=log₂e  10=log₁₀e  11=1/π  12=1/√2  13=ε (float64) */
FP_REGISTRY.push(function(libs) {

  const _buf = new ArrayBuffer(8);
  const _f64 = new Float64Array(_buf);
  const _i32 = new Int32Array(_buf);

  // Pack a JS number into two stack integers (low word on top, high word below)
  const pushD = (ip, f) => {
    _f64[0] = f;
   ip.toss.push(_i32[1]); // high word below
   ip.toss.push(_i32[0]); // low word on top
  };

  // Pop two stack integers and reinterpret as a double
  const popD = ip => {
   _i32[0] = ip.toss.pop(); // low word from top
   _i32[1] = ip.toss.pop(); // high word from below
    return _f64[0];
  };

const CONSTS = [
  Math.PI,                    // 0  π
  Math.PI * 2,                // 1  τ
  Math.E,                     // 2  e
  (1 + Math.sqrt(5)) / 2,    // 3  φ  golden ratio
  Math.SQRT2,                 // 4  √2
  Math.sqrt(3),               // 5  √3
  Math.sqrt(5),               // 6  √5
  Math.LN2,                   // 7  ln 2
  Math.LN10,                  // 8  ln 10
  Math.LOG2E,                 // 9  log₂ e
  Math.LOG10E,                // 10 log₁₀ e
  1 / Math.PI,                // 11 1/π
  Math.SQRT1_2,               // 12 1/√2
  2.220446049250313e-16,               // 13 ε  (float64 machine epsilon, FPDP only)
];

  libs.set(0x46504450, {
    65: ip => { const b = popD(ip), a = popD(ip); pushD(ip, a + b); },   // A add
    66: ip => { pushD(ip, Math.sin(popD(ip))); },                         // B sin
    67: ip => { pushD(ip, Math.cos(popD(ip))); },                         // C cos
    68: ip => { const b = popD(ip), a = popD(ip); pushD(ip, b === 0 ? 0 : a / b); }, // D divide
    69: ip => { pushD(ip, Math.asin(popD(ip))); },                        // E arcsin (no domain check)
    70: ip => { pushD(ip, ip.toss.pop()); },                              // F int to double
    71: ip => { pushD(ip, Math.atan(popD(ip))); },                        // G arctan
    72: ip => { pushD(ip, Math.acos(popD(ip))); },                        // H arccos
    73: ip => { ip.toss.push(Math.trunc(popD(ip)) | 0); },              // I double to int (truncate toward zero)
    75: ip => {                                                            // K natural log
      pushD(ip, Math.log(popD(ip)));
    },
    76: ip => {                                                            // L base-10 log
      const a = popD(ip);
      if (a <= 0) { this._reflect(ip); return; }
      pushD(ip, Math.log10(a));
    },
    77: ip => { const b = popD(ip), a = popD(ip); pushD(ip, a * b); },   // M multiply
    78: ip => { pushD(ip, -popD(ip)); },                                  // N negate
    80: ip => { this.I.emit(popD(ip).toString() + ' '); },               // P print
    81: ip => { pushD(ip, Math.sqrt(popD(ip))); },                           // Q sqrt
    82: ip => {                                                            // R string to double
      const s = popStr(ip);
      const v = parseFloat(s);
      pushD(ip, isNaN(v) ? 0 : v);
    },
    83: ip => { const b = popD(ip), a = popD(ip); pushD(ip, a - b); },   // S subtract
    84: ip => { pushD(ip, Math.tan(popD(ip))); },                         // T tan
    86: ip => { pushD(ip, Math.abs(popD(ip))); },                         // V absolute value
    88: ip => { pushD(ip, Math.exp(popD(ip))); },                         // X exponential
    89: ip => { const y = popD(ip), x = popD(ip); pushD(ip, Math.pow(x, y)); }, // Y power
    90: ip => {                                                            // Z constants table
      const n = ip.toss.pop();
      if (n < 0 || n >= CONSTS.length) { this._reflect(ip); return; }
      pushD(ip, CONSTS[n]);
    },
  });
});