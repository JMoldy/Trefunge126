/* NULL 0x4E554C4C
   The null fingerprint. Every instruction A-Z reflects.
   Loaded by default as a safe fallback — loading an unrecognised
   fingerprint ID will often leave NULL in its place. */
FP_REGISTRY.push(function(libs) {
  const nul = {};
  for (let c = 65; c <= 90; c++) nul[c] = ip => this._reflect(ip);
  libs.set(0x4E554C4C, nul);
});
