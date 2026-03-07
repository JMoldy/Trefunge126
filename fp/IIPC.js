/* IIPC 0x49495043
   Inter-IP communication. Requires ip.parent and ip.dormant on the IP class,
   and step() must keep dormant IPs in the cycle (skip execute+advance only).

   A  ( -- n)    Push ancestor (parent) IP's unique id
   D  ( -- )     Go dormant; IP suspends until another IP uses P or G on it
   G  (i -- n)   Pop top of IP i's stack onto this stack; wakes IP i
   I  ( -- n)    Push this IP's unique id
   L  (i -- n)   Peek top of IP i's stack (non-destructive copy); does not wake
   P  (n i -- )  Push n onto IP i's stack; wakes IP i */
FP_REGISTRY.push(function(libs) {

  const findIP = (interp, id) => (interp.ips.find(p => p.id === id)) ?? null;

  libs.set(0x49495043, {
    73: ip => { ip.toss.push(ip.id); },                                  // I own id
    65: ip => { ip.toss.push(ip.parent); },                              // A parent id
    68: ip => {                                                          // D go dormant
      this.I._advance(ip);   // move off D before sleeping
      ip.dormant = true;
      ip._skipAdvance = true; // skip the normal end-of-tick advance
    },                                    
    76: ip => {                                                           // L peek
      const id = ip.toss.pop();
      const target = findIP(this.I, id);
      if (!target) { this._reflect(ip); return; }
      const v = target.toss.len ? target.toss.d[target.toss.d.length - 1] : 0;
      ip.toss.push(v);
    },
    71: ip => {                                                           // G pop + wake
      const id = ip.toss.pop();
      const target = findIP(this.I, id);
      if (!target) { this._reflect(ip); return; }
      ip.toss.push(target.toss.pop());
      target._wakeup = true;
      console.log('setting _wakeup on', target.id, target._wakeup);
    },
    80: ip => {                                                           // P push + wake
      const id = ip.toss.pop(), n = ip.toss.pop();
      const target = findIP(this.I, id);
      if (!target) { this._reflect(ip); return; }
      target.toss.push(n);
      target._wakeup = true;
      console.log('setting _wakeup on', target.id);
    },
  });
});