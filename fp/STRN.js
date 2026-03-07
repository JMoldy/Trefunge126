/* STRN 0x5354524E
   String functions. All strings on the stack use the Funge-98
   null-terminated convention — see popStr/pushStr in fingerprints.js.

   Stack diagrams use TOS = rightmost. Strings shown as "s".

   A  append    — (s2 s1 -- s1+s2)  concat (note: top is appended last)
   C  compare   — (s2 s1 -- n)  -1/0/1 lexicographic
   D  display   — print string to output, no trailing newline
   F  find      — (needle haystack -- suffix)  push slice from first match,
                  or 0 if not found
   G  get       — read null-terminated string from funge-space at (x,y,z)+SO
   I  input     — read a line from input, push as string
   L  left      — (n s -- s[0..n])  first n chars
   M  mid       — (n start s -- s[start..start+n])  substring; reflects if start OOB
   N  length    — (s -- s n)  push string back, then its length
   P  put       — write string into funge-space at (x,y,z)+SO, null-terminated
   R  right     — (n s -- s[-n..])  last n chars
   S  stringify — (n -- s)  convert integer to decimal string
   V  value     — (s -- n)  parse decimal string to integer (0 if invalid) */
FP_REGISTRY.push(function(libs) {
  libs.set(0x5354524E, {
    65: ip => { const a = popStr(ip), b = popStr(ip); pushStr(ip, a + b); },         // A append
    67: ip => { const a = popStr(ip), b = popStr(ip); ip.toss.push(a < b ? -1 : a > b ? 1 : 0); }, // C compare
    68: ip => { this.output += popStr(ip); },                                         // D display
    70: ip => {                                                                       // F find
      const hay = popStr(ip), needle = popStr(ip);
      const i = hay.indexOf(needle);
      if (i < 0) { ip.toss.push(0); return; }
      pushStr(ip, hay.slice(i));
    },
    71: ip => {                                                                       // G get from space
      const v = this._popCoords(ip);
      let s = '', x = v.x + ip.sx, y = v.y + ip.sy, z = v.z + ip.sz, ch, lim = 0;
      while ((ch = this.space.get(x, y, z)) !== 0 && lim++ < 65536) { s += String.fromCharCode(ch); x++; }
      pushStr(ip, s);
    },
    73: ip => pushStr(ip, this._readLine()),                                          // I input line
    76: ip => { const n = ip.toss.pop(), s = popStr(ip); if(n < 0){ this._reflect(ip); return; } pushStr(ip, s.slice(0, n)); }, // L left n
    77: ip => {                                                                       // M mid
      const n = ip.toss.pop(), start = ip.toss.pop(), s = popStr(ip);
      if (start < 0 || start > s.length) { this._reflect(ip); return; }
      pushStr(ip, s.slice(start, start + Math.max(0, n)));
    },
    78: ip => { const s = popStr(ip); pushStr(ip, s); ip.toss.push(s.length); },     // N length
    80: ip => {                                                                       // P put to space
      const v = this._popCoords(ip), s = popStr(ip);
      const ox = v.x + ip.sx, oy = v.y + ip.sy, oz = v.z + ip.sz;
      for (let i = 0; i < s.length; i++) this.space.set(ox + i, oy, oz, s.charCodeAt(i));
      this.space.set(ox + s.length, oy, oz, 0); // write terminating null
    },
    82: ip => { const n = ip.toss.pop(), s = popStr(ip); if(n < 0){ this._reflect(ip); return; } pushStr(ip, s.slice(s.length - n)); }, // R right n
    83: ip => pushStr(ip, '' + ip.toss.pop()),                                        // S number to string
    86: ip => { const s = popStr(ip); ip.toss.push(parseInt(s, 10) || 0); },         // V value from string
  });
});
