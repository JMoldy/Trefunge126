/* FPSP 0x46505350
   Single-precision floating point.

   Floats are stored on the Funge stack as their IEEE 754 32-bit bit
   pattern reinterpreted as a signed integer. A shared ArrayBuffer with
   both a Float32Array and Int32Array view over the same memory is the
   standard JS trick for this — writing to one view and reading from the
   other gives you the bit-level reinterpretation for free, no math needed.

   Binary ops pop order: b = first pop (top), a = second pop (below).
   So P computes a+b, S computes a-b, D computes a/b. */

FP_REGISTRY.push(function(libs) {

  // ── Float ↔ int bit-cast helpers ─────────────────────────────────
  // One shared buffer, two typed-array views over the same 4 bytes.
  const _buf = new ArrayBuffer(4);
  const _f32 = new Float32Array(_buf);
  const _i32 = new Int32Array(_buf);

  // Reinterpret a 32-bit int's bits as a float (stack → computation)
  const fi = i => { _i32[0] = i; return _f32[0]; };
  // Reinterpret a float's bits as a 32-bit int (computation → stack)
  const If = f => { _f32[0] = f; return _i32[0]; };

  libs.set(0x46505350, {
    // ── Arithmetic ────────────────────────────────────────────────
    80: ip => {                                           // P  (a b -- a+b)  plus
      const b = fi(ip.toss.pop()), a = fi(ip.toss.pop());
      ip.toss.push(If(a + b));
    },
    83: ip => {                                           // S  (a b -- a-b)  subtract
      const b = fi(ip.toss.pop()), a = fi(ip.toss.pop());
      ip.toss.push(If(a - b));
    },
    77: ip => {                                           // M  (a b -- a*b)  multiply
      const b = fi(ip.toss.pop()), a = fi(ip.toss.pop());
      ip.toss.push(If(a * b));
    },
    68: ip => {                                           // D  (a b -- a/b)  divide
      const b = fi(ip.toss.pop()), a = fi(ip.toss.pop());
      ip.toss.push(If(b === 0 ? 0 : a / b));
    },

    // ── Unary math ────────────────────────────────────────────────
    78: ip => {                                           // N  (a -- -a)  negate
      ip.toss.push(If(-fi(ip.toss.pop())));
    },
    86: ip => {                                           // V  (a -- |a|)  absolute value
      ip.toss.push(If(Math.abs(fi(ip.toss.pop()))));
    },
    81: ip => {                                           // Q  (a -- sqrt(a))  square root
      const a = fi(ip.toss.pop());
      if (a < 0) { this._reflect(ip); return; }
      ip.toss.push(If(Math.fround(Math.sqrt(a))));
    },
    69: ip => {                                           // E  (a -- e^a)  exp
      ip.toss.push(If(Math.fround(Math.exp(fi(ip.toss.pop())))));
    },
    76: ip => {                                           // L  (a -- ln(a))  natural log
      const a = fi(ip.toss.pop());
      if (a <= 0) { this._reflect(ip); return; }
      ip.toss.push(If(Math.fround(Math.log(a))));
    },
    82: ip => {                                           // R  (a -- round(a))  round to nearest
      ip.toss.push(If(Math.fround(Math.round(fi(ip.toss.pop())))));
    },

    // ── Conversion ────────────────────────────────────────────────
    73: ip => {                                           // I  (n -- f)  integer to float
      ip.toss.push(If(Math.fround(ip.toss.pop())));
    },
    70: ip => {                                           // F  (f -- n)  float to integer (truncate)
      ip.toss.push(Math.trunc(fi(ip.toss.pop())) | 0);
    },

    // ── Comparison ───────────────────────────────────────────────
    // Y: compare a and b, push -1 if a<b, 0 if a==b, 1 if a>b
    89: ip => {                                           // Y  (a b -- n)  compare
      const b = fi(ip.toss.pop()), a = fi(ip.toss.pop());
      ip.toss.push(a < b ? -1 : a > b ? 1 : 0);
    },

    // ── Output ───────────────────────────────────────────────────
    // X: print float to output (not standard in all impls but Mycology tests it)
    88: ip => {                                           // X  (f -- )  print float
      this.I.emit(fi(ip.toss.pop()).toString() + ' ');
    },
  });
});