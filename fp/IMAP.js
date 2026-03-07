/* IMAP 0x494D4150
   Per-IP instruction remapping. Maps instructions in the 0-255 range.
   Chained remaps are not supported — only one level of indirection.

   C  ( -- )        Clear all remaps for this IP
   M  ( new old -- ) Remap instruction `old` to behave like `new`
                     Reflects if either operand is outside 0-255
   O  ( n -- )      Unmap instruction n, restoring original behaviour
                     Reflects if n is outside 0-255 */
FP_REGISTRY.push(function(libs) {

  // Patch run() once on this InstructionExecutor to honour ip._imap.
  // Guard prevents double-wrapping if multiple IPs load IMAP.
  if (!this._imapPatched) {
    this._imapPatched = true;
    const _orig = this.run.bind(this);
    this.run = function(code, ip) {
      if (ip._imap && ip._imap.has(code)) return _orig(ip._imap.get(code), ip);
      return _orig(code, ip);
    };
  }

  libs.set(0x494D4150, {
    67: ip => {                                                          // C clear all remaps
      ip._imap = new Map();
    },
    77: ip => {                                                          // M remap old -> new
      const old_ = ip.toss.pop(), new_ = ip.toss.pop();
      if (old_ < 0 || old_ > 255 || new_ < 0 || new_ > 255) { this._reflect(ip); return; }
      ip._imap = ip._imap || new Map();
      ip._imap.set(old_, new_);
    },
    79: ip => {                                                          // O unmap n
      const n = ip.toss.pop();
      if (n < 0 || n > 255) { this._reflect(ip); return; }
      if (ip._imap) ip._imap.delete(n);
    },
  });
});