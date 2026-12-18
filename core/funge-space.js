'use strict';
/* ═══════════════════════════════════════════════════════════
   FUNGE SPACE  (funge-space.js)
   ═══════════════════════════════════════════════════════════

   This file defines the three core data structures used by the
   interpreter. Nothing here does any execution — it is purely
   state and storage.

   Classes (in dependency order):
     FungeSpace  — the infinite integer grid that IS the program
     Stack       — a single Funge stack (TOSS or one SOSS entry)
     IP          — one Instruction Pointer and all its state

   ═══════════════════════════════════════════════════════════ */

/* ───────────────────────────────────────────────────────────
   FungeSpace
   ───────────────────────────────────────────────────────────

   Funge-space is an unbounded N-dimensional grid of integers.
   Every cell not explicitly written has the value 32 (ASCII
   space), which the spec calls the "ground state."

   STORAGE — sparse Map
   ────────────────────
   Only non-space cells are stored. Keys are "x|y" (for z=0)
   or "x|y|z"; values are integers. This gives:
     • Unbounded space in any direction including negative
     • O(1) per-cell get/set
     • Compact memory — typical programs are mostly empty

   Coordinates are coerced to integers (x|0) on write so
   floating-point keys never silently accumulate.

   BOUNDS CACHE  (_b)
   ──────────────────
   The interpreter needs the bounding box on every single step
   (for wrapping and the y instruction). An O(n) scan on every
   tick would be too slow, so we cache it in _b:
     • set() with a non-space value expands _b if needed  O(1)
     • set() with space (erase): only invalidates _b if the
       deleted cell was on a boundary — interior erases cannot
       shrink the bounding box
     • If _b is null, getBounds() does a full O(n) rebuild

   DENSE READ CACHE  (_dn)
   ───────────────────────
   Reading through a string key ("x|y") is the slowest thing the
   interpreter does, so get() reads from a flat Int32Array when it can.
     • The Map (data) stays the only source of truth. _dn is a copy that
       set() keeps in step; saves, exports and the threaded engine never
       see it.
     • The array covers a window: the bounding box plus a margin of half
       its size on each side, so a program that grows does not rebuild
       the array on every write. The window always contains every cell,
       so a read outside it is a space without asking the Map.
     • It is valid exactly while _dnb is the live _b object. Anything
       that clears or replaces data directly must set _b=null (the rule
       _b already had); that also drops the cache, and it is rebuilt on
       the next get().
     • A write outside the window drops the cache (and frees the array).
       A box whose window would exceed DENSE_MAX cells, a window that does
       not contain the whole box, or a failed allocation leaves the cache
       off (_dno=b) and reads use the Map as before. An erase clears the
       verdict, because the box may have shrunk.
     • Widths are computed in double arithmetic: a box can be wider than
       2^31 and >> would wrap.

   COORDINATE RANGE
   ────────────────
   Every coordinate is a 32-bit signed integer. A read or write with a
   coordinate outside -2147483648..2147483647 used to wrap silently (x|0)
   and land on some other cell. It now records a fault: a read returns a
   space, a write is ignored, and Interpreter.step() ends the program at
   the end of the tick with a message (exit code 3). An undefined z (2D
   callers omit it) or a NaN passes the test and truncates to 0 as before.
   ─────────────────────────────────────────────────────────── */
const SAVE_GRID_MAX=2048;   // see FungeSpace.saveObject
const DENSE_MAX=16777216;   // most cells the dense read cache may cover (4 bytes each = 64 MB); a sparser box reads from the Map
class FungeSpace{
  constructor(){
    this.data=new Map(); // non-space cells: "x|y[|z]" → integer
    this._b=null;        // cached bounding box, or null if stale
    this._cx=null;this._cy=null;this._cz=null; // coord -> number of cells with that coord; valid exactly while _b is non-null
    // Dense read cache (see above): window origin/size, the array, and the _b it was built for (_dnb) or refused for (_dno)
    this._dn=null;this._dnb=null;this._dno=null;this._dx0=0;this._dy0=0;this._dz0=0;this._dw=0;this._dh=0;this._dd=0;
    this.fault=null;   // first out-of-range read/write not yet seen by the interpreter: {op,x,y,z}
  }
  _cinc(m,v){m.set(v,(m.get(v)||0)+1)}
  _cdec(m,v){const n=m.get(v);if(n>1)m.set(v,n-1);else m.delete(v)}
  _cmin(m){let r=2e9;for(const v of m.keys())if(v<r)r=v;return r}
  _cmax(m){let r=-2e9;for(const v of m.keys())if(v>r)r=v;return r}

  // Map key. Omits z component when z=0 to keep 2D programs compact.
  _k(x,y,z){return z===0?`${x|0}|${y|0}`:`${x|0}|${y|0}|${z|0}`}

  // True if any coordinate is outside the 32-bit range. Comparisons, not a range test, so an undefined z or a NaN
  // is not "out of range" (it truncates to 0, as it always did).
  _oob(x,y,z){return x>2147483647||x<-2147483648||y>2147483647||y<-2147483648||z>2147483647||z<-2147483648}
  _oor(op,x,y,z){if(!this.fault)this.fault={op,x,y,z};return 32}

  // Read a cell. Returns 32 (space) for any unwritten cell, and for an out-of-range coordinate (which also records a fault).
  get(x,y,z){
    if(this._oob(x,y,z))return this._oor('read',x,y,z);
    x|=0;y|=0;z|=0;
    const b=this._b;
    if(b){
      if(b!==this._dnb&&b!==this._dno)this._dbuild(b);
      if(b===this._dnb){   // the window contains every cell, so anything outside it is a space
        const i=x-this._dx0,j=y-this._dy0,k=z-this._dz0;
        return(i>=0&&i<this._dw&&j>=0&&j<this._dh&&k>=0&&k<this._dd)?this._dn[(k*this._dh+j)*this._dw+i]:32;
      }
    }
    return this.data.get(this._k(x,y,z))??32;
  }
  // Build the dense read cache for bounding box b, or record (_dno) that it is not worth or not safe to.
  _dbuild(b){
    const mx=Math.floor((b.x1-b.x0+1)/2)+8,my=Math.floor((b.y1-b.y0+1)/2)+8,mz=b.z1>b.z0?Math.floor((b.z1-b.z0+1)/2)+1:0;
    const x0=b.x0-mx,y0=b.y0-my,z0=b.z0-mz,w=b.x1+mx-x0+1,h=b.y1+my-y0+1,d=b.z1+mz-z0+1;
    // Too sparse for a flat array, or (belt and braces) a window that does not contain the whole box.
    if(!(w*h*d<=DENSE_MAX)||x0>b.x0||y0>b.y0||z0>b.z0||x0+w-1<b.x1||y0+h-1<b.y1||z0+d-1<b.z1){this._dn=null;this._dno=b;return}
    let dn;try{dn=new Int32Array(w*h*d).fill(32)}catch(e){this._dn=null;this._dno=b;return}   // allocation can fail on a low-memory machine
    for(const[k,v]of this.data){
      const p=k.split('|'),i=+p[0]-x0,j=+p[1]-y0,l=(p.length>2?+p[2]:0)-z0;
      if(i<0||i>=w||j<0||j>=h||l<0||l>=d){this._dn=null;this._dno=b;return}   // a cell outside the box: _b is stale, do not trust a cache built on it
      dn[(l*h+j)*w+i]=v;
    }
    this._dn=dn;this._dnb=b;this._dx0=x0;this._dy0=y0;this._dz0=z0;this._dw=w;this._dh=h;this._dd=d;
  }

  // Write a cell. Writing 32 (space) deletes the entry, maintaining
  // the invariant that only non-space cells are stored.
  set(x,y,z,v){
    if(this._oob(x,y,z)){this._oor('write',x,y,z);return}   // an out-of-range write is ignored (and recorded)
    v=v|0;const k=this._k(x,y,z);
    if(v===32){
      if(!this.data.delete(k))return;
      this._dno=null;   // the box may shrink: let a "too sparse" verdict be re-checked
      if(this._dnb){const i=(x|0)-this._dx0,j=(y|0)-this._dy0,l=(z|0)-this._dz0;if(i>=0&&i<this._dw&&j>=0&&j<this._dh&&l>=0&&l<this._dd)this._dn[(l*this._dh+j)*this._dw+i]=32}
      // Keep the per-axis counts; a boundary erase re-derives that axis from the
      // (few) distinct coordinates left, not from every cell.
      const b=this._b;
      if(b){
        const xi=x|0,yi=y|0,zi=z|0;
        this._cdec(this._cx,xi);this._cdec(this._cy,yi);this._cdec(this._cz,zi);
        if(this.data.size===0)this._b=null;
        else{
          if(xi===b.x0||xi===b.x1){if(!this._cx.has(xi)){b.x0=this._cmin(this._cx);b.x1=this._cmax(this._cx)}}
          if(yi===b.y0||yi===b.y1){if(!this._cy.has(yi)){b.y0=this._cmin(this._cy);b.y1=this._cmax(this._cy)}}
          if(zi===b.z0||zi===b.z1){if(!this._cz.has(zi)){b.z0=this._cmin(this._cz);b.z1=this._cmax(this._cz)}}
        }
      }
    }else{
      const n0=this.data.size;
      this.data.set(k,v);
      if(this._dnb){   // keep the dense copy in step, or drop it (and free the array) if the write is outside its window
        const i=(x|0)-this._dx0,j=(y|0)-this._dy0,l=(z|0)-this._dz0;
        if(i>=0&&i<this._dw&&j>=0&&j<this._dh&&l>=0&&l<this._dd)this._dn[(l*this._dh+j)*this._dw+i]=v;else{this._dnb=null;this._dn=null}
      }
      // A new cell expands the cached bounds and bumps the axis counts; an overwrite changes neither.
      if(this._b&&this.data.size!==n0){
        const b=this._b,xi=x|0,yi=y|0,zi=z|0;
        this._cinc(this._cx,xi);this._cinc(this._cy,yi);this._cinc(this._cz,zi);
        if(xi<b.x0)b.x0=xi;if(xi>b.x1)b.x1=xi;if(yi<b.y0)b.y0=yi;if(yi>b.y1)b.y1=yi;if(zi<b.z0)b.z0=zi;if(zi>b.z1)b.z1=zi;
      }
    }
  }

  // Return {x0,x1,y0,y1,z0,z1} — the inclusive bounding box of all
  // non-space cells. Uses cache when valid; O(n) rebuild otherwise.
  // Empty space returns a degenerate box at the origin.
  getBounds(){
    if(this._b)return this._b;
    if(!this.data.size)return{x0:0,x1:0,y0:0,y1:0,z0:0,z1:0};
    let x0=2e9,x1=-2e9,y0=2e9,y1=-2e9,z0=2e9,z1=-2e9;
    const cx=new Map(),cy=new Map(),cz=new Map();
    for(const k of this.data.keys()){const p=k.split('|');const x=+p[0],y=+p[1],z=p.length>2?+p[2]:0;this._cinc(cx,x);this._cinc(cy,y);this._cinc(cz,z);}
    for(const v of cx.keys()){if(v<x0)x0=v;if(v>x1)x1=v}
    for(const v of cy.keys()){if(v<y0)y0=v;if(v>y1)y1=v}
    for(const v of cz.keys()){if(v<z0)z0=v;if(v>z1)z1=v}
    this._cx=cx;this._cy=cy;this._cz=cz;
    return this._b={x0,x1,y0,y1,z0,z1};
  }

  // Load a program from a string.
  // In 3D mode, form-feed (\f) separates z-planes. In 2D/1D mode,
  // form-feeds are stripped. Trailing \r is stripped (Windows endings).
  // Spaces and tabs are not stored — they are the ground state.
  load(src,dims=3){
    this.data.clear();this._b=null;this._cx=this._cy=this._cz=null;
    const levels=dims>=3?src.split('\f'):[src.replace(/\f/g,'')];
    levels.forEach((lvl,z)=>{lvl.split('\n').map(l=>l.endsWith('\r')?l.slice(0,-1):l).forEach((line,y)=>{for(let x=0;x<line.length;x++){const c=line.charCodeAt(x);if(c!==32&&c!==9)this.data.set(this._k(x,y,z),c);}});});
    this.getBounds(); // pre-build bounds cache after load
  }

  // Deep copy — bounds cache is copied too so the clone doesn't rescan.
  clone(){const f=new FungeSpace();f.data=new Map(this.data);if(this._b){f._b={...this._b};f._cx=new Map(this._cx);f._cy=new Map(this._cy);f._cz=new Map(this._cz)}return f}

  // Export as .b98 text. Non-printable cells become spaces (can't be
  // represented in plain text). Z-planes separated by form-feed.
  exportB98(){
    if(!this.data.size)return'';
    const b=this.getBounds();const levels=[];
    for(let z=b.z0;z<=b.z1;z++){const rows=[];for(let y=b.y0;y<=b.y1;y++){let row='';for(let x=b.x0;x<=b.x1;x++){const c=this.get(x,y,z);row+=c>=32&&c<127?String.fromCharCode(c):' ';}rows.push(row.trimEnd());}levels.push(rows.join('\n'));}
    return levels.join('\f');
  }

  // ── Save file (.tf126) ──────────────────────────────────
  // Printable cells (33..126) are the characters of a text grid, one row per line in the file. Every other cell (a plain
  // number, a control byte: anything with no single visible character) is listed in `extra` as [x,y,z,v], in z, y, x order.
  // The grid starts at (0,0,0), or lower on an axis that has cells below 0, so adding a cell does not move the rows that are
  // already there, and the same cells always give the same text. A printable cell more than SAVE_GRID_MAX from the origin
  // goes in `extra` too, so one stray far cell cannot make a huge empty grid. Rows lose trailing spaces; so do layers (rows).
  saveObject(){
    const g=[],extra=[];
    for(const[k,v]of this.data){
      const p=k.split('|'),x=+p[0],y=+p[1],z=p.length>2?+p[2]:0;
      if(v>32&&v<127&&Math.abs(x)<=SAVE_GRID_MAX&&Math.abs(y)<=SAVE_GRID_MAX&&Math.abs(z)<=SAVE_GRID_MAX)g.push([x,y,z,v]);
      else extra.push([x,y,z,v]);
    }
    extra.sort((a,b)=>a[2]-b[2]||a[1]-b[1]||a[0]-b[0]);
    let ox=0,oy=0,oz=0;
    for(const c of g){if(c[0]<ox)ox=c[0];if(c[1]<oy)oy=c[1];if(c[2]<oz)oz=c[2];}
    const layers=[];   // layers[z-oz][y-oy][x-ox] = character; sparse, so a length is "last cell + 1"
    for(const[x,y,z,v]of g){
      const L=layers[z-oz]||(layers[z-oz]=[]),R=L[y-oy]||(L[y-oy]=[]);
      R[x-ox]=String.fromCharCode(v);
    }
    const grid=[];
    for(let i=0;i<layers.length;i++){
      const L=layers[i]||[],rows=[];
      for(let j=0;j<L.length;j++)rows.push(L[j]?Array.from(L[j],c=>c||' ').join(''):'');
      grid.push(rows);
    }
    return{format:'trefunge98',version:2,origin:[ox,oy,oz],grid,extra};
  }
  // The text of a save (a saveObject plus optional options and annotations): one grid row, one extra cell and one note per line.
  static saveText(o){
    const J=JSON.stringify;
    const list=(name,items,fmt)=>items.length?['  "'+name+'": [',...items.map((it,i)=>'    '+fmt(it)+(i<items.length-1?',':'')),'  ]']:['  "'+name+'": []'];
    const parts=[['  "format": '+J(o.format)],['  "version": '+J(o.version)]];
    if(o.options)parts.push(['  "options": '+J(o.options)]);
    parts.push(['  "origin": '+J(o.origin)]);
    parts.push(list('grid',o.grid,layer=>layer.length?'[\n'+layer.map((r,i)=>'      '+J(r)+(i<layer.length-1?',':'')).join('\n')+'\n    ]':'[]'));
    parts.push(list('extra',o.extra,c=>J(c)));
    if(o.annotations)parts.push(list('annotations',o.annotations,a=>J(a)));
    if(o.cellflags&&o.cellflags.length)parts.push(list('cellflags',o.cellflags,a=>J(a)));
    if(o.breakpoints&&o.breakpoints.length)parts.push(list('breakpoints',o.breakpoints,a=>J(a)));
    return'{\n'+parts.map(p=>p.join('\n')).join(',\n')+'\n}\n';
  }
  // Is this parsed JSON one of our saves? (An older save listed its cells as {x,y,z,v} objects; those still load.)
  static isSave(o){return!!o&&o.format==='trefunge98'&&(Array.isArray(o.grid)||Array.isArray(o.cells));}
  // Write a parsed save's cells into this space (clear it first if it should replace what is there).
  loadSaveObject(o){
    if(Array.isArray(o.grid)){
      const org=Array.isArray(o.origin)?o.origin:[0,0,0],ox=org[0]|0,oy=org[1]|0,oz=org[2]|0;
      o.grid.forEach((rows,zi)=>rows.forEach((s,yi)=>{for(let xi=0;xi<s.length;xi++){const c=s.charCodeAt(xi);if(c>32)this.set(ox+xi,oy+yi,oz+zi,c);}}));
    }
    if(Array.isArray(o.extra))for(const c of o.extra)this.set(c[0],c[1],c[2],c[3]);
    if(Array.isArray(o.cells))for(const c of o.cells)this.set(c.x??0,c.y??0,c.z??0,c.v);
  }
}
/* ───────────────────────────────────────────────────────────
   Stack
   ───────────────────────────────────────────────────────────

   A single Funge stack. Each IP has one active stack (TOSS —
   Top Of Stack Stack) and zero or more saved stacks pushed by
   the { instruction (SOSS entries, restored by }).

   Storage: plain JS array (this.d), top-of-stack at the END.
   pop() returns 0 on underflow — the spec requires this.

   MODE fingerprint hooks
   ──────────────────────
   Two per-IP mode flags alter stack behaviour:
     _invertmode  push goes to the BOTTOM (unshift instead of push)
     _queuemode   pop comes from the BOTTOM (shift instead of pop)

   These are checked via this._ip which is set to the owning IP
   when the stack is first created (in IP constructor). Optional
   chaining (?.) means cloned stacks without an IP link behave
   normally — safe for SOSS entries.

   Trace recorder (_rec)
   ─────────────────────
   When tracing is active, the interpreter sets _rec to an object
   {popped:[], pushed:[]} before executing each instruction. push()
   and pop() append to _rec while it is set, giving the trace system
   a per-instruction stack diff without needing full snapshots.
   _rec is cleared (set to null) after each instruction.
   ─────────────────────────────────────────────────────────── */
class Stack{
  constructor(){
    this.d=[];      // raw array, bottom at index 0, top at end
    this._rec=null; // trace recorder; set by interpreter during traced instructions
  }

  push(v){
    if(this._rec)this._rec.pushed.push(v);
    if(this._ip?._invertmode) this.d.unshift(v); // MODE invertmode: push to bottom
    else this.d.push(v);
  }

  pop(){
    let v;
    if(this._ip?._queuemode) v=this.d.length?this.d.shift():0; // MODE queuemode: pop from bottom
    else v=this.d.length?this.d.pop():0; // spec: underflow yields 0
    if(this._rec)this._rec.popped.push(v);
    return v;
  }

  get len(){return this.d.length}

  // Shallow copy — _ip is NOT copied. The clone is an independent
  // stack used for SOSS entries and fork().
  clone(){const s=new Stack();s.d=[...this.d];return s}

  // Used by popStr (fingerprints.js) to locate the null terminator.
  lastIndexOf(v){return this.d.lastIndexOf(v);}
}

/* ───────────────────────────────────────────────────────────
   IP  (Instruction Pointer)
   ───────────────────────────────────────────────────────────

   One IP = one concurrent thread of execution. Multiple IPs
   can run simultaneously, created by the 't' instruction.

   POSITION AND MOVEMENT
   ─────────────────────
   x, y, z    current cell coordinates
   dx, dy, dz delta (direction vector). Normally a cardinal unit
              vector, but 'x' can set any arbitrary value.
              Default (1,0,0) = east = rightward.

   STACK SYSTEM
   ────────────
   Funge-98 uses a stack-of-stacks:
     toss        the currently active stack (Top Of Stack Stack)
     soss        array of saved stacks; bottom at index 0
     sx, sy, sz  storage offset — added to all g/p coordinates

   '{' pushes toss onto soss and creates a new empty toss.
   '}' restores the previous toss from soss.

   FINGERPRINT SYSTEM
   ──────────────────
   Each letter A–Z can be "loaded" with a handler from a
   fingerprint. Multiple fingerprints can load the same letter;
   they stack, and unloading pops the top handler.

     fp        Map: charCode → handler array (oldest at index 0)
     fpCache   Array[26]: the current top handler for each letter,
               or null if nothing is loaded for that letter.

   fpCache is the fast path: run() checks fpCache[code-65] with
   a single array lookup. '(' and ')' keep cache in sync with fp.

   When 't' forks an IP, the child gets a deep copy of fp and
   fpCache so it inherits all loaded fingerprints independently.

   MODE FLAGS  (set by the MODE fingerprint)
   ──────────────────────────────────────────
   _hovermode   direction instructions ADD to delta instead of
                setting it absolutely (relative turning)
   _invertmode  push goes to the bottom of the stack (Stack hook)
   _queuemode   pop comes from the bottom of the stack (Stack hook)
   _switchmode  '['/']', '{'/'}', '('/')' overwrite themselves
                with their partner instruction when executed

   IIPC / DORMANCY
   ────────────────
   parent    id of the IP that forked this one (-1 = root IP)
   dormant   if true, IP is suspended (IIPC D instruction) and
             skips execution each tick until woken
   _wakeup   flag set by another IP (IIPC P or G) to wake this
             IP on the next tick; avoids phase-ordering issues
             where the waking IP executes before the sleeping one

   TRACING
   ───────
   tracing    if true, this IP writes a trace entry every tick
   traceLog   ring buffer capped at 10000 entries
   ─────────────────────────────────────────────────────────── */
let _uid=0; // monotonically increasing IP id; reset to 0 by Interpreter.init()
class IP{
  constructor(){
    // Identity
    this.id=_uid++;

    // Position and direction
    this.x=0;this.y=0;this.z=0;
    this.dx=1;this.dy=0;this.dz=0; // default: moving east

    // Stack system
    this.toss=new Stack();  // active stack
    this.soss=[];           // saved stacks (bottom of stack-stack at index 0)
    this.sx=0;this.sy=0;this.sz=0; // storage offset for g/p

    // Execution state
    this.stringMode=false;  // true while inside "..." — chars pushed not executed
    this.alive=true;        // set false by @ or q; IP removed at end of tick
    this._fork=null;        // set to new child IP by 't'; collected end of tick

    // 3D rotation axis for [ and ] (default z-axis = standard 2D left/right turn)
    this.rotAxis={x:0,y:0,z:1};

    // Visual identity used by the IDE renderer
    this.hue=Math.floor(Math.random()*360);
    this.color=`hsl(${this.hue},80%,68%)`;

    // Fingerprint handler stacks (per-IP, not shared)
    this.fp=new Map();                     // charCode → stack of handlers
    this.fpCache=new Array(26).fill(null); // fast path: A-Z current handler or null

    // Tracing
    this.tracing=false;
    this.traceLog=[];

    // IIPC inter-IP communication
    this.parent=-1;       // id of parent IP (-1 = no parent, this is root)
    this.dormant=false;   // suspended by IIPC D; woken by P or G from another IP

    // MODE fingerprint flags
    this._hovermode =false; // H: direction instructions modify delta relatively
    this._invertmode=false; // I: push goes to bottom of stack (see Stack.push)
    this._queuemode =false; // Q: pop comes from bottom of stack (see Stack.pop)
    this._switchmode=false; // S: paired bracket instructions swap themselves on execute

    // Link toss to this IP so Stack.push/pop can read mode flags
    this.toss._ip=this;
  }

  // Create a child IP for the 't' (split/fork) instruction.
  //
  // Child starts at the same position as the parent but moves in the
  // OPPOSITE direction (reversed delta). It inherits a full copy of
  // the parent's stacks, storage offset, fingerprints, rotation axis,
  // and trace state.
  //
  // Child does NOT inherit: dormancy, _wakeup, _fork, _skipAdvance —
  // those are transient per-tick state that belongs only to the parent.
  fork(){
    const c=new IP();
    c.parent=this.id;
    c.x=this.x;c.y=this.y;c.z=this.z;
    c.dx=-this.dx;c.dy=-this.dy;c.dz=-this.dz; // reversed delta
    c.toss=this.toss.clone();
    c.soss=this.soss.map(s=>s.clone());
    c.toss._ip=c;c.soss.forEach(s=>{s._ip=c;});  // stacks point at their IP, for the MODE hooks in Stack.push/pop
    c.sx=this.sx;c.sy=this.sy;c.sz=this.sz;
    // Deep-copy fingerprint stacks so child can load/unload independently
    this.fp.forEach((stk,k)=>c.fp.set(k,[...stk]));
    c.fpCache=this.fpCache.slice();
    c.rotAxis={...this.rotAxis};
    // Copy 3D orientation vectors if present (used by 3DSP or similar)
    if(this._fwd){c._fwd={...this._fwd};c._up={...this._up};c._right={...this._right};}
    c.tracing=this.tracing;
    return c;
  }
}
