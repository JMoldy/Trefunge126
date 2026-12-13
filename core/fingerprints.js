/* ═══════════════════════════════════════════════════════════
   Fingerprint registry
   ═══════════════════════════════════════════════════════════

   How it works:
     Each fp/*.js file calls FP_REGISTRY.push(fn) with a
     registration function. When the interpreter starts,
     _buildLibs() calls every registration function with
     reg.call(this, libs), so inside each fp file:
       - `this`  is the InstructionExecutor
       - `libs`  is the Map being built (id → instruction table)

   To add a new fingerprint: create fp/XXXX.js and push onto
   FP_REGISTRY. No other file needs to change.

   Load order: fingerprints.js must come before all fp/*.js,
   which must all come before interpreter.js. bundle.rb enforces
   this via Dir.glob order.

   String helpers (popStr / pushStr):
     The null-terminated Funge-98 string convention is used by
     STRN and any fingerprint that passes strings on the stack.
     These helpers are defined here so any fingerprint can use
     them without reimplementing or duplicating.

       popStr(ip)     — pops a null-terminated string off TOSS,
                        returns a JS string (most-recent char on top)
       pushStr(ip, s) — pushes a null-terminated string onto TOSS
                        (null first, then chars right-to-left so the
                        first char ends up on top)
   ═══════════════════════════════════════════════════════════ */

const FP_REGISTRY = [];

// Pop a null-terminated Funge string from TOSS.
// Stack layout (top = right): ... 0 c1 c2 c3   <- top is last char
// Returns the chars between TOS and the nearest 0 as a JS string.
// If no 0 is found, consumes the entire stack (treats bottom as implicit 0).
function popStr(ip) {
  const d = ip.toss.d;
  const i = d.lastIndexOf(0);
  let chars;
  if (i < 0) {
    chars = d.splice(0); // no null found -- consume everything
  } else {
    chars = d.splice(i + 1); // take everything above the null
    d.pop();                  // discard the null itself
  }
  return chars.reverse().map(c => String.fromCharCode(c)).join('');
}

// Push a JS string onto TOSS as a null-terminated Funge string.
// Pushes null first, then chars right-to-left so first char is on top.
// Stack result (top = right): ... 0 cN ... c2 c1
function pushStr(ip, s) {
  ip.toss.push(0);
  for (let i = s.length - 1; i >= 0; i--) ip.toss.push(s.charCodeAt(i));
}

// Called once by InstructionExecutor constructor to build the fingerprint map.
// Each registration function receives (libs) with `this` = InstructionExecutor.
function buildLibs() {
  const libs = new Map();
  for (const reg of FP_REGISTRY) reg.call(this, libs);
  return libs;
}
