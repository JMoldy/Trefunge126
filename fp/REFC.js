/* REFC 0x52454643
   Reference cells — store and retrieve (x,y,z) vectors by integer ID.
   Useful for passing coordinates between distant parts of a program
   without manually shuffling three stack values.

   The reference table is a simple array, shared across all IPs.
   IDs are assigned in order starting from 0 and are never freed.

   R  store  — pop a coordinate vector, push its assigned ID
   D  load   — pop ID, push the stored coordinate vector back
               (reflects if the ID is out of range or was never stored) */
FP_REGISTRY.push(function(libs) {
  const refs = []; // index -> {x, y, z}

  libs.set(0x52454643, {
    82: ip => {                                                           // R store vector
      const v = this._popCoords(ip);
      refs.push(v);
      ip.toss.push(refs.length - 1);
    },
    68: ip => {                                                           // D load vector
      const id = ip.toss.pop();
      if (!refs[id]) { this._reflect(ip); return; }
      const v = refs[id];
      ip.toss.push(v.x);
      ip.toss.push(v.y);
      if (this.I.dims >= 3) ip.toss.push(v.z);
    },
  });
});
