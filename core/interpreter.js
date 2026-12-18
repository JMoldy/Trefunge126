/* ═══════════════════════════════════════════════════════════
   InstructionExecutor  (interpreter.js — top half)
   ═══════════════════════════════════════════════════════════

   Handles all instruction dispatch for the interpreter.
   Created once per Interpreter; shared across all IPs.
   IP state is passed in per call — the executor is stateless.

   DISPATCH DESIGN — two tiers
   ────────────────────────────
   1. Hot-path LUT (lut[charCode])
      256-slot array indexed directly by character code.
      Contains the ~30 most frequently executed instructions:
      digits, hex literals, arithmetic, stack ops, I/O, and
      basic movement. A LUT hit avoids all switch overhead.
      null = not in LUT, fall through to the switch below.

   2. run(code, ip) switch
      Handles everything else: control flow, string mode,
      block operations, fingerprint load/unload, concurrency,
      and any instruction too complex for a one-liner.

   3. A–Z fingerprint fast path (inside run, before the switch)
      ip.fpCache[code-65] is checked first; if a handler is
      loaded it is called directly without touching the switch.

   HELPER METHODS
   ──────────────
   _reflect(ip)      reverse delta — the Funge "error" signal.
                     Used when an instruction can't execute
                     (unknown opcode, missing fingerprint, etc.)
   _stepRaw(ip)      one literal cell step + wrap, NO space/;
                     skipping. Used by #, j, ', s.
   _findNextOp(ip)   scan forward skipping spaces and ; blocks
                     to locate the instruction that k will run.
   _popCoords(ip)    pop 1/2/3 stack values as a coordinate,
                     respecting current dims.
   ═══════════════════════════════════════════════════════════ */
// ( and ) reflect when the name count is more than this. A stray count such as 1326143513 would otherwise
// pop that many cells (zeros, once the stack runs out) before failing. Names are 4 cells; 100 is generous.
const FP_NAME_MAX=100;

class InstructionExecutor{
  constructor(interp){
    this.I=interp;

    // Build fingerprint library (see fingerprints.js)
    this.libs=this._buildLibs();

    // ── Hot-path lookup table ─────────────────────────────────
    // 256 slots indexed by char code. null = not handled here,
    // fall through to the run() switch for that instruction.
    // Only pure stack/arithmetic/output/movement ops belong here
    // — anything that touches ip.stringMode, ip.alive, or needs
    // multi-line logic lives in the switch instead.
    const lut=this.lut=new Array(256).fill(null);

    // 0–9: push digit value (char '0'=48 → value 0, etc.)
    for(let c=48;c<=57;c++){const v=c-48;lut[c]=ip=>ip.toss.push(v);}
    // a–f: push hex value 10–15 (Funge-98 hex extension)
    for(let c=97;c<=102;c++){const v=c-87;lut[c]=ip=>ip.toss.push(v);}

    // Stack ops
    lut[36]=ip=>ip.toss.pop();                                              // $  discard top
    lut[58]=ip=>{const s=ip.toss,v=s.pop();s.push(v);s.push(v)};           // :  duplicate top
    lut[92]=ip=>{const s=ip.toss,b=s.pop(),a=s.pop();s.push(b);s.push(a)}; // \  swap top two
    lut[110]=ip=>{ip.toss.d.length=0};                                      // n  clear stack

    // Arithmetic — all pop b (top), pop a, push result
    lut[43]=ip=>{const s=ip.toss,b=s.pop(),a=s.pop();s.push(a+b)};         // +
    lut[45]=ip=>{const s=ip.toss,b=s.pop(),a=s.pop();s.push(a-b)};         // -
    lut[42]=ip=>{const s=ip.toss,b=s.pop(),a=s.pop();s.push(a*b)};         // *
    lut[47]=ip=>{const s=ip.toss,b=s.pop(),a=s.pop();s.push(b===0?0:Math.trunc(a/b))}; // /  (0 on div-by-zero)
    lut[37]=ip=>{const s=ip.toss,b=s.pop(),a=s.pop();s.push(b===0?0:a%b)}; // %  (0 on div-by-zero)
    lut[96]=ip=>{const s=ip.toss,b=s.pop(),a=s.pop();s.push(a>b?1:0)};     // `  greater-than
    lut[33]=ip=>{const s=ip.toss;s.push(s.pop()===0?1:0)};                 // !  logical NOT

    // Output
    lut[44]=ip=>this.I.emit(String.fromCharCode(ip.toss.pop())); // ,  output as character
    lut[46]=ip=>this.I.emit(ip.toss.pop().toString(10)+' ');     // .  output as decimal integer + space

    // Basic movement — all six cardinal directions.
    // In hovermode (MODE fingerprint H): add to delta rather than set it.
    // ^/v/h/l also enforce dimensionality — reflect if dims < required.
    lut[62]=ip=>{if(ip._hovermode)ip.dx+=1;else{ip.dx=1;ip.dy=0;ip.dz=0;}};                                    // >  east   (always valid)
    lut[60]=ip=>{if(ip._hovermode)ip.dx-=1;else{ip.dx=-1;ip.dy=0;ip.dz=0;}};                                   // <  west   (always valid)
    lut[118]=ip=>{if(ip._hovermode)ip.dy+=1;else if(this.I.dims>=2){ip.dx=0;ip.dy=1;ip.dz=0;}else this._reflect(ip)};  // v  south  (2D+)
    lut[94] =ip=>{if(ip._hovermode)ip.dy-=1;else if(this.I.dims>=2){ip.dx=0;ip.dy=-1;ip.dz=0;}else this._reflect(ip)}; // ^  north  (2D+)
    lut[104]=ip=>{if(ip._hovermode)ip.dz+=1;else if(this.I.dims>=3){ip.dx=0;ip.dy=0;ip.dz=1;}else this._reflect(ip)};  // h  high   (3D only)
    lut[108]=ip=>{if(ip._hovermode){ip.dz-=1;}else if(this.I.dims>=3){ip.dx=0;ip.dy=0;ip.dz=-1;}else this._reflect(ip)};// l  low    (3D only)
  }
  // Reverse the IP's delta — used when an instruction can't execute
  // (unrecognised opcode, fingerprint not loaded, invalid operand, etc.)
  _reflect(ip){ip.dx=-ip.dx;ip.dy=-ip.dy;ip.dz=-ip.dz}

  // Move IP exactly one cell in its current direction, wrapping at bounds.
  // Does NOT skip spaces or ; blocks — lands on the literal next cell.
  // Used by:
  //   #  (trampoline)  — skips one cell, must land exactly one step away
  //   j  (jump)        — counts literal cells, not logical instructions
  //   '  (fetch)       — reads the literal next character
  //   s  (store)       — writes to the literal next cell
  _stepRaw(ip){ip.x+=ip.dx;ip.y+=ip.dy;ip.z+=ip.dz;this.I._wrap(ip);}
  // Scan forward to find the instruction that k (0x6B) would execute.
  //
  // k repeats the *next real instruction* N times. "Real" means:
  //   - not a space (spaces are skipped in normal movement)
  //   - not inside a ; ... ; skip block
  //
  // This does NOT move ip permanently — it borrows ip temporarily for _wrap()
  // (which needs an IP object) but restores ip's position before returning.
  //
  // Returns { x, y, z, code } of the found instruction.
  _findNextOp(ip){
    const S=this.I.space;
    let tx=ip.x,ty=ip.y,tz=ip.z;
    // Helper: one raw step + wrap using temp coords
    const step=()=>{
      tx+=ip.dx;ty+=ip.dy;tz+=ip.dz;
      const ox=ip.x,oy=ip.y,oz=ip.z;
      ip.x=tx;ip.y=ty;ip.z=tz;this.I._wrap(ip);
      tx=ip.x;ty=ip.y;tz=ip.z;ip.x=ox;ip.y=oy;ip.z=oz;
    };
    step(); // move off k
    let g=0;
    while(g++<1e5){
      const c=S.get(tx,ty,tz);
      if(c===32){step();continue;}
      if(c===59){
        // execute a ; skip: advance until we find the closing ;
        let g2=0;do{step();if(g2++>1e5)break;}while(S.get(tx,ty,tz)!==59);
        step(); // move past closing ;
        continue;
      }
      break; // found real instruction
    }
    return{x:tx,y:ty,z:tz,code:S.get(tx,ty,tz)};
  }
  // Pop a vector using only as many coords as the current dimensionality requires.
  // In 1D: pops x only (y=z=0). In 2D: pops y,x (z=0). In 3D: pops z,y,x.
  // Used by g, p, x — instructions whose stack protocol is dims-dependent.
  _popCoords(ip){
    const d=this.I.dims;
    if(d>=3){const z=ip.toss.pop(),y=ip.toss.pop(),x=ip.toss.pop();return{x,y,z};}
    if(d>=2){const y=ip.toss.pop(),x=ip.toss.pop();return{x,y,z:0};}
    return{x:ip.toss.pop(),y:0,z:0};
  }

  // ── i  Input File ───────────────────────────────────────────
  // Pops 0"gnirts" name, flags, Va (relative to the storage offset).
  // Reads the file through I.fileIO and writes it into Funge-Space at Va.
  //   flags bit 0 set   binary: every byte is one cell on a single row, so
  //                     line ends and form feeds are stored as cells.
  //   flags bit 0 clear text: like loading a source file. Spaces and tabs are
  //                     transparent (never written), CR/LF/CRLF start a new
  //                     row, and in 3D a form feed starts the next layer.
  // Pushes Vb (size of the inserted region) then Va, so the result feeds a
  // matching o. No backend, or a file that can't be read: act like r.
  _fileIn(ip){
    const I=this.I,t=ip.toss,dims=I.dims,S=I.space;
    const name=popStr(ip),flags=t.pop(),v=this._popCoords(ip);
    const data=I.fileIO?I.fileIO.read(name):null;
    if(!data){this._reflect(ip);return}
    const ax=v.x+ip.sx,ay=v.y+ip.sy,az=v.z+ip.sz,neg=I.allowNeg,n=data.length;
    const put=(x,y,z,c)=>{if(neg||(x>=0&&y>=0&&z>=0))S.set(x,y,z,c)};
    let w=0,h=0,d=0;
    if(flags&1){
      for(let i=0;i<n;i++)put(ax+i,ay,az,data[i]);
      w=n;h=1;d=1;
    }else{
      let x=0,y=0,z=0;
      for(let i=0;i<n;i++){
        const c=data[i];
        if(c===10||c===13){
          if(c===13&&data[i+1]===10)i++;
          if(x>w)w=x;y++;x=0;
        }else if(c===12){
          if(dims>=3){
            if(x>w)w=x;
            const rows=y+(x>0?1:0);if(rows>h)h=rows;
            z++;x=0;y=0;
          }
        }else{
          if(c!==32&&c!==9)put(ax+x,ay+y,az+z,c);
          x++;
        }
      }
      if(x>w)w=x;
      const rows=y+(x>0?1:0);if(rows>h)h=rows;
      d=rows>0?z+1:z;
    }
    if(dims>=3){t.push(w);t.push(h);t.push(d);t.push(v.x);t.push(v.y);t.push(v.z)}
    else if(dims>=2){t.push(w);t.push(h);t.push(v.x);t.push(v.y)}
    else{t.push(w);t.push(v.x)}
  }

  // ── o  Output File ──────────────────────────────────────────
  // Pops 0"gnirts" name, flags, Va (least point, relative to the storage
  // offset), Vb (size). Writes the rectangle Va..Va+Vb to the file through
  // I.fileIO. Rows end in LF, 3D layers are separated by a form feed. Cells are
  // written as their low 8 bits.
  //   flags bit 0 set   linear text: spaces before each line end and the line
  //                     ends / form feeds at the end of the file are dropped.
  //   flags bit 0 clear the whole rectangle is written, every row to full width.
  // No backend, a region too large to write, or a failed write: act like r.
  _fileOut(ip){
    const I=this.I,t=ip.toss,dims=I.dims,S=I.space;
    const name=popStr(ip),flags=t.pop(),va=this._popCoords(ip),vb=this._popCoords(ip);
    if(!I.fileIO){this._reflect(ip);return}
    const w=Math.max(0,vb.x),h=dims>=2?Math.max(0,vb.y):1,d=dims>=3?Math.max(0,vb.z):1;
    const ax=va.x+ip.sx,ay=va.y+ip.sy,az=va.z+ip.sz,lin=flags&1;
    if((w+1)*h*d+d>(1<<26)){this._reflect(ip);return}  // 64 MiB cap
    const buf=new Uint8Array(w*h*d?(w+1)*h*d+d:0);let n=0;
    for(let z=0;z<d;z++){
      if(z>0)buf[n++]=12;
      for(let y=0;y<h;y++){
        const start=n;
        for(let x=0;x<w;x++)buf[n++]=S.get(ax+x,ay+y,az+z)&255;
        if(lin)while(n>start&&buf[n-1]===32)n--;
        buf[n++]=10;
      }
    }
    if(lin)while(n>0&&(buf[n-1]===10||buf[n-1]===12))n--;
    if(!I.fileIO.write(name,buf.slice(0,n)))this._reflect(ip);
  }

  get space(){return this.I.space;}
  get output(){return this.I.output;}
  set output(v){this.I.output=v;}
  _readLine(){
    const I=this.I;
    let s='',c;
    while((c=I.readChar())!==null&&c!==10)s+=String.fromCharCode(c);
    return s;
  }
  // Delegates to buildLibs() in fingerprints.js.
  // Called as buildLibs.call(this) so each fp file's `this` is the executor.
  _buildLibs(){
    return buildLibs.call(this);
  }
  run(code,ip){
    const I=this.I,S=I.space,t=ip.toss;
    // Control chars: no-op per spec
    if((code>0&&code<32)||code===127){return;}
    // LUT fast path: handles digits, hex, stack ops, arithmetic, I/O
    const fn=this.lut[code];
    if(fn){fn(ip);return;}
    // A-Z: per-IP fingerprint cache (one array lookup)
    if(code>=65&&code<=90){
      const h=ip.fpCache[code-65];
      if(h){h(ip);return;}
      this._reflect(ip);return;
    }
    switch(code){
      // (stack/arith/IO now handled by LUT — only complex instructions remain)
      case 126:{const c=I.readChar();if(c===null)this._reflect(ip);else t.push(c)}break;
      case 38:{const v=I.readInt();if(v===null)this._reflect(ip);else t.push(v)}break;
      // r- always reflect, z - no-op
      case 114:this._reflect(ip);break;case 122:break;
      // ?: random direction limited to current dims
      case 63:{
        const pool=I.dims>=3
          ?[{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:-1,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1}]
          :I.dims>=2?[{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:-1,z:0}]
          :[{x:1,y:0,z:0},{x:-1,y:0,z:0}];
        const d=pool[Math.floor(Math.random()*pool.length)];ip.dx=d.x;ip.dy=d.y;ip.dz=d.z;
      }break;
      // _ horizontal if: go west if non-zero, east if zero (x-axis)
      // | vertical if:   go north if non-zero, south if zero (y-axis)
      // m z-axis if:     go high (+z) if non-zero, low (-z) if zero (Trefunge only)
      // In hovermode (MODE H) each acts as the instruction it picks, which adds to the delta
      // instead of setting it: _ is < or >, | is ^ or v, m is l or h (same as the lut entries above).
      case 95:{const v=t.pop();if(ip._hovermode)ip.dx+=v?-1:1;else{ip.dx=v?-1:1;ip.dy=0;ip.dz=0}}break;
      case 124:{const v=t.pop();if(ip._hovermode)ip.dy+=v?-1:1;else{ip.dx=0;ip.dy=v?-1:1;ip.dz=0}}break;
      case 109:{const v=t.pop();if(ip._hovermode)ip.dz+=v?1:-1;else{ip.dx=0;ip.dy=0;ip.dz=v?1:-1}}break;
      case 119:{const b=t.pop(),a=t.pop();if(a>b){const nx=-ip.dy,ny=ip.dx;ip.dx=nx;ip.dy=ny}else if(a<b){const nx=ip.dy,ny=-ip.dx;ip.dx=nx;ip.dy=ny}}break;
      case 91:{const nx=ip.dy,ny=-ip.dx;ip.dx=nx;ip.dy=ny}break;case 93:{const nx=-ip.dy,ny=ip.dx;ip.dx=nx;ip.dy=ny}break;
      // x: set delta — dims-aware pop
      case 120:{const v=this._popCoords(ip);ip.dx=v.x;ip.dy=v.y;ip.dz=v.z}break;
      // #: trampoline — skip exactly one cell, NO space-skipping
      case 35:this._stepRaw(ip);break;
      // ; should never be landed on during normal execution — _advance() always
      // skips ; ... ; blocks entirely. If an IP lands here anyway (e.g. via 'x'
      // setting an exotic delta that bypasses _advance's skip), reflect as fallback.
      case 59:this._reflect(ip);break;
      // j: jump n cells in delta direction — counts LITERAL cells (no space skipping)
      // IP lands on the target cell; _advance in step() then carries it forward normally.
      case 106:{
        const n=t.pop();
        if(n===0)break;
        if(n<0){
          // jump backward: reverse delta, step |n| raw cells, restore delta
          const od=ip.dx,oe=ip.dy,of=ip.dz;
          ip.dx=-od;ip.dy=-oe;ip.dz=-of;
          for(let i=0;i<-n;i++)this._stepRaw(ip);
          ip.dx=od;ip.dy=oe;ip.dz=of;
        }else{
          for(let i=0;i<n;i++)this._stepRaw(ip);
        }
      }break;
      // k: Iterate — execute next instruction n times AT k (not at operand cell).
      // Spaces and ; blocks are skipped to find the operand.
      // n=0: advance IP to operand cell (so normal advance skips it).
      // n>0: execute opCode n times at k; IP stays at k; normal _advance then
      //      carries IP forward to the operand, which executes once more naturally.
      // n<0: reflect.
      case 107:{
        const n=t.pop();
        if(n<0){this._reflect(ip);break;}
        const{x:opX,y:opY,z:opZ,code:opCode}=this._findNextOp(ip);
        if(n===0){
          // k=0 is a no-op — execute the operand zero times.
          // Move IP onto the operand cell without executing it; _advance()
          // in step() will then carry the IP forward past it normally.
          ip.x=opX;ip.y=opY;ip.z=opZ;
          break;
        }
        // Execute n times AT the k cell (ip position unchanged between runs
        // unless the instruction itself moves ip, e.g. #)
        for(let i=0;i<n;i++)this.run(opCode,ip);
        // DO NOT advance to operand — leave IP at k (or wherever the
        // instruction moved it). Normal _advance in step() handles movement.
      }break;
      case 34:ip.stringMode=!ip.stringMode;break;
      // ' fetch: land on the LITERAL next cell (no space-skipping)
      case 39:{this._stepRaw(ip);t.push(S.get(ip.x,ip.y,ip.z))}break;
      // s store: write to the LITERAL next cell (no space-skipping)
      case 115:{const c=t.pop();this._stepRaw(ip);S.set(ip.x,ip.y,ip.z,c)}break;
      // g: pop coords (dims-aware), push cell value
      case 103:{const v=this._popCoords(ip);const gx=v.x+ip.sx,gy=v.y+ip.sy,gz=v.z+ip.sz;if(!I.allowNeg&&(gx<0||gy<0||gz<0)){t.push(0);break;}t.push(S.get(gx,gy,gz));if(I.heat)I.pgFlash.push({x:gx,y:gy,z:gz,type:'g',ttl:8});}break;
      // p: pop coords (dims-aware), then pop value, write cell
      case 112:{const v=this._popCoords(ip);const px=v.x+ip.sx,py=v.y+ip.sy,pz=v.z+ip.sz;const c=t.pop();if(!I.allowNeg&&(px<0||py<0||pz<0))break;S.set(px,py,pz,c);if(I.heat)I.pgFlash.push({x:px,y:py,z:pz,type:'p',ttl:8});}break;
      // { Begin Block
      // Spec order:
      //   1. Pop n.
      //   2. Push new stack onto stack-stack (old TOSS becomes SOSS).
      //   3a. If n>0: transfer n items from SOSS to new TOSS.
      //   3b. If n<0: push |n| zeros onto SOSS (old TOSS).
      //   4. Push storage offset onto SOSS.
      //   5. Update storage offset to cell after {.
      case 123:{
        const n=t.pop(), ot=ip.toss;
        // 1. If n>0, capture the top n items from old TOSS before we touch it
        const xfer=[];
        if(n>0){for(let i=0;i<n;i++)xfer.unshift(ot.pop());}
        // 2. If n<0, push |n| zeros onto old TOSS (it becomes SOSS)
        if(n<0){for(let i=0;i<-n;i++)ot.push(0);}
        // 3. Push storage offset onto old TOSS (becomes SOSS)
        ot.push(ip.sx);
        if(I.dims>=2)ot.push(ip.sy);
        if(I.dims>=3)ot.push(ip.sz);
        // 4. Old TOSS becomes SOSS; new empty TOSS is current
        ip.soss.push(ot);ip.toss=new Stack();ip.toss._ip=ip;
        // 5. Transfer captured items to new TOSS
        xfer.forEach(v=>ip.toss.push(v));
        // 6. Advance storage offset to cell after {
        ip.sx=ip.x+ip.dx;
        ip.sy=I.dims>=2?ip.y+ip.dy:0;
        ip.sz=I.dims>=3?ip.z+ip.dz:0;
      }break;
      // } End Block
      // Reverse of {: restore old TOSS, restore SO, transfer items.
      case 125:{
        if(!ip.soss.length){this._reflect(ip);break;}
        const n=ip.toss.pop();
        // 1. Capture n items from new TOSS to transfer to old TOSS
        const xfer=[];
        if(n>0)for(let i=0;i<n;i++)xfer.unshift(ip.toss.pop());
        // 2. Restore old TOSS
        const ot=ip.soss.pop();
        // 3. Pop SO — { pushed sx first, then sy, then sz (if dims allow)
        //    so top of stack is sz (if 3D), then sy, then sx
        if(I.dims>=3)ip.sz=ot.pop();else ip.sz=0;
        if(I.dims>=2)ip.sy=ot.pop();else ip.sy=0;
        ip.sx=ot.pop();
        // 4. If n<0: pop |n| items from the now-restored TOSS
        if(n<0)for(let i=0;i<-n;i++)ot.pop();
        // 5. Make old TOSS current, then push transferred items
        ip.toss=ot;
        xfer.forEach(v=>ot.push(v));
      }break;
      // u: Transfer — move n items between TOSS and SOSS.
      // n>0: pop n items from SOSS and push onto TOSS.
      // n<0: pop |n| items from TOSS and push onto SOSS.
      // Reflect if SOSS is empty.
      case 117:{if(!ip.soss.length){this._reflect(ip);break}const n=ip.toss.pop(),ss=ip.soss[ip.soss.length-1];if(n>0){for(let i=0;i<n;i++)ip.toss.push(ss.len?ss.pop():0)}else if(n<0){for(let i=0;i<-n;i++)ss.push(ip.toss.pop())}}break;
      // t: fork — create a child IP moving in the opposite direction.
      // Child is stored in ip._fork and collected at end of tick.
      case 116:ip._fork=ip.fork();break;
      // @: end this IP's execution thread.
      case 64:ip.alive=false;break;
      // q: quit — halt the entire interpreter with an exit code.
      case 113:{const rc=t.pop();I.halted=true;I.ips.forEach(p=>p.alive=false);if(I.onHalt)I.onHalt(rc)}break;
      // y: system info — dims-aware, correct stack reporting
      case 121:{
        const n=t.pop(), b=S.getBounds(), now=new Date(), d=I.dims;
        // sys[0] = topmost item (flags). Build top-to-bottom.
        const sys=[];
        const vec=(x,y,z)=>{if(d>=3)sys.push(z);if(d>=2)sys.push(y);sys.push(x);};
        sys.push(I.fileIO?7:1);  // [0]  flags: t always; i and o (bits 1, 2) when a file backend is attached
        sys.push(4);             // [1]  bytes per cell
        sys.push(0x54524636);    // [2]  handprint "TRF6"
        sys.push(1);             // [3]  version
        sys.push(0);             // [4]  operating paradigm (0 = unavailable)
        sys.push(47);            // [5]  path separator '/'
        sys.push(d);             // [6]  dimensions (scalars per vector)
        sys.push(ip.id);         // [7]  unique IP id
        sys.push(0);             // [8]  team number
        vec(ip.x,ip.y,ip.z);    // [9..]  IP position
        vec(ip.dx,ip.dy,ip.dz); //        IP delta
        vec(ip.sx,ip.sy,ip.sz); //        storage offset
        vec(b.x0,b.y0,b.z0);    //        least point (absolute)
        vec(b.x1-b.x0,b.y1-b.y0,b.z1-b.z0); // greatest point RELATIVE to least
        // date: (year-1900)*256*256 + month*256 + day   (note: spec date first, time second)
        sys.push((now.getFullYear()-1900)*65536+(now.getMonth()+1)*256+now.getDate());
        sys.push(now.getHours()*65536+now.getMinutes()*256+now.getSeconds());
        // stack info: count on top, then TOSS size, then SOSS top-to-bottom
        sys.push(ip.soss.length + 1);        // total stack count
        sys.push(ip.toss.len);               // TOSS (top of stack-stack) size
        for(let i=ip.soss.length-1;i>=0;i--) sys.push(ip.soss[i].len); // SOSS top→bottom
        // null-terminated command line args (just null null for us)
        sys.push(0); sys.push(0);
        // null-terminated env vars (just a terminating null)
        sys.push(0);
      
        if(n>0){
          // Push everything, pick nth from top (may reach pre-y stack), clean up
          const before=t.d.length;
          for(let i=sys.length-1;i>=0;i--) t.push(sys[i]); // sys[0] on top
          const pick = t.d[t.d.length - n] ?? 0;
          t.d.length = before;
          t.push(pick);
        } else {
          // 0y or negative: push all, sys[0] ends up on top → push in reverse
          for(let i=sys.length-1;i>=0;i--) t.push(sys[i]);
        }
      }break;
      // ( Load fingerprint
      // Pop n, then pop n bytes to build a fingerprint id (big-endian).
      // Look up the id in this.libs (built from FP_REGISTRY at startup).
      // For each letter A-Z the fingerprint defines, push its handler onto
      // the per-IP stack ip.fp[letter] and update ip.fpCache for O(1) dispatch.
      // Push the fingerprint id and 1 (success) onto the stack.
      // Reflect if the fingerprint is not found.
      case 40:{const n=t.pop();if(n>FP_NAME_MAX){this._reflect(ip);break}let id=0;for(let i=0;i<n;i++)id=(id*256+t.pop())|0;const lib=this.libs.get(id);if(!lib){this._reflect(ip);break}for(let c=65;c<=90;c++)if(lib[c]){if(!ip.fp.has(c))ip.fp.set(c,[]);ip.fp.get(c).push(lib[c]);ip.fpCache[c-65]=lib[c];}t.push(id);t.push(1)}break;
      // ) Unload fingerprint
      // Same id-building protocol as (. Pop each letter's handler stack
      // and restore the previous handler in fpCache (or null if stack empties).
      // Reflect if the fingerprint is not found.
      case 41:{const n=t.pop();if(n>FP_NAME_MAX){this._reflect(ip);break}let id=0;for(let i=0;i<n;i++)id=(id*256+t.pop())|0;const lib=this.libs.get(id);if(!lib){this._reflect(ip);break}for(let c=65;c<=90;c++){const s=ip.fp.get(c);if(s&&s.length&&lib[c]){s.pop();ip.fpCache[c-65]=s.length?s[s.length-1]:null;}}}break;
      // i file input, o file output — backed by I.fileIO (no backend: reflect).
      case 105:this._fileIn(ip);break;
      case 111:this._fileOut(ip);break;
      // = shell execute — not implemented
      case 61:this._reflect(ip);break;
      case 32:break;
      default:this._reflect(ip);break;
    }
  }
}
/* ═══════════════════════════════════════════════════════════
   Interpreter  (interpreter.js — bottom half)
   ═══════════════════════════════════════════════════════════

   Top-level execution state. Owns funge-space, all live IPs,
   I/O buffers, and the InstructionExecutor. The UI calls
   step() once per tick from its run loop.

   KEY FIELDS
   ──────────
   space       FungeSpace — the program grid
   ips         live IPs being executed this tick
   deadIps     IPs that have died (kept for trace/display)
   tick        monotonically increasing step counter
   dims        1, 2, or 3 — controls how many coords g/p/x/y pop
   allowNeg    whether negative coordinates are valid for g/p
   inputBuf    pending input characters (string)
   inputPos    read cursor into inputBuf
   heatmap     visit counts per cell per IP (for hotpath overlay)
                 Map: "x|y|z" → Map(ipId → visitCount)
   pgFlash     short-lived put/get flash events for the overlay
                 [{x,y,z, type:'p'|'g', ttl:8}]

   CALLBACKS  (set by the UI layer)
   ─────────────────────────────────
   onHalt(rc)        called when execution ends (rc = exit code)
   onOut(s)          called whenever output is emitted
   onBreak(ip, bp)   called when a breakpoint pauses execution

   FILE BACKEND  (set by the host)
   ───────────────────────────────
   fileIO            {read(name)->Uint8Array|null, write(name,bytes)->bool}
                     Used by i and o. Both calls are synchronous. read returns
                     null if the file can't be opened; write returns false if
                     it can't be written. With fileIO=null, i and o reflect.

   step() STRUCTURE
   ─────────────────
   Phase 1 — Breakpoint pre-pass
     Walk all live IPs, check breakpoints BEFORE executing.
     If any BP fires with act.break=true, pause immediately.
     Checked before tick++ so displayed tick matches paused state.
     _skipBpOnce suppresses one pre-pass after a resume to avoid
     immediately re-triggering the breakpoint we just unpaused from.

   Phase 2 — Execute
     For each live IP (skipping dormant ones):
       • Read instruction at current cell
       • Record visit in heatmap
       • If tracing: snapshot delta, enable stack recorder
       • Execute via exec.run() (or push char in string mode)
       • Apply switchmode cell swap if active
       • Write trace entry if tracing
       • Advance IP to next cell (unless _skipAdvance)
       • Collect any forked child IPs

   Phase 3 — Collect
     Replace this.ips with the survivors + newly forked IPs.
     If no IPs remain and halt wasn't triggered, halt with rc=0.
   ═══════════════════════════════════════════════════════════ */
class Interpreter{
  constructor(){
    this.space=new FungeSpace();
    this.ips=[];this.deadIps=[];
    this.tick=0;this.halted=false;this.paused=false;
    this.output='';this.inputBuf='';this.inputPos=0;
    this.dims=3;this.allowNeg=false;
    this.traceGlobal=false;this.breakpoints=[];
    this.exec=new InstructionExecutor(this);
    this.onHalt=null;this.onOut=null;this.onBreak=null;
    this.fileIO=null;       // backend for i/o: {read(name)->Uint8Array|null, write(name,Uint8Array)->bool}; null = i/o reflect
    this.heat=true;         // record heatmap visits and p/g flashes (IDE overlays; headless/threaded runs set false)
    this.heatmap=new Map(); // cellKey → Map(ipId → visitCount)
    this.pgFlash=[];        // [{x,y,z,type:'p'|'g',ttl}]
  }

  // Reset to initial state: one IP at origin facing east, tick=0, output cleared.
  // Does NOT clear funge-space — load code before calling init().
  init(){_uid=0;this.ips=[new IP()];this.deadIps=[];this.tick=0;this.halted=false;this.output='';if(this.space)this.space.fault=null;}
  // Wrap ip position to stay inside funge-space bounds after a move.
  //
  // Funge-98 wrapping rule: if an IP steps outside the bounding box,
  // it re-enters from the opposite side along the same ray.
  //
  // Cardinal movement (only one axis non-zero): simple modulo per axis. O(1).
  //
  // Non-cardinal movement (diagonal/arbitrary delta): we can't modulo cleanly
  // across multiple axes at once, so we walk BACKWARDS along the delta until
  // we're about to leave bounds — that's the re-entry point. O(space size).
  // This is spec-correct but only used for exotic deltas set by 'x'.
  _wrap(ip){
    const b=this.space.getBounds();
    const an=this.allowNeg;
    const x0=an?b.x0:Math.max(0,b.x0), x1=b.x1;
    const y0=an?b.y0:Math.max(0,b.y0), y1=b.y1;
    const z0=an?b.z0:Math.max(0,b.z0), z1=b.z1;

    // Already inside — nothing to do
    if(ip.x>=x0&&ip.x<=x1&&ip.y>=y0&&ip.y<=y1&&ip.z>=z0&&ip.z<=z1)return;

    // Cardinal: fast modulo wrap on the single moving axis
    if(ip.dy===0&&ip.dz===0){const w=x1-x0+1;ip.x=x0+((ip.x-x0)%w+w)%w;return;}
    if(ip.dx===0&&ip.dz===0){const w=y1-y0+1;ip.y=y0+((ip.y-y0)%w+w)%w;return;}
    if(ip.dx===0&&ip.dy===0){const w=z1-z0+1;ip.z=z0+((ip.z-z0)%w+w)%w;return;}

    // Non-cardinal: back up until the step before us would be out of bounds
    ip.x-=ip.dx;ip.y-=ip.dy;ip.z-=ip.dz;
    let g=0;
    while(g++<1e6){
      const nx=ip.x-ip.dx, ny=ip.y-ip.dy, nz=ip.z-ip.dz;
      if(nx<x0||nx>x1||ny<y0||ny>y1||nz<z0||nz>z1)break;
      ip.x=nx;ip.y=ny;ip.z=nz;
    }
  }
  // Move ip to its next instruction after execution.
  //
  // In normal (non-string) mode this means:
  //   1. Take one step in the current delta direction, wrapping if needed.
  //   2. Skip over spaces (char 32) — they are not instructions.
  //   3. Skip over ; ... ; blocks — the semicolon pair acts as a comment.
  //      The IP jumps to the cell AFTER the closing ;.
  //
  // In string mode we advance only one cell at a time so the caller can
  // read each character individually (spaces are significant in strings).
  //
  // Note: _advance is NOT called when ip._skipAdvance is set (used by PAWS
  // to let a timed delay expire before the IP resumes normal movement).
  _advance(ip){
    const b=this.space.getBounds();
    const an=this.allowNeg;
    const x0=an?b.x0:Math.max(0,b.x0), x1=b.x1;
    const y0=an?b.y0:Math.max(0,b.y0), y1=b.y1;
    const z0=an?b.z0:Math.max(0,b.z0), z1=b.z1;

    // Inline wrap helper (same logic as _wrap, inlined to avoid repeated bounds lookup)

    // Step forward one cell
    ip.x+=ip.dx;ip.y+=ip.dy;ip.z+=ip.dz;this._wrapB(ip,x0,x1,y0,y1,z0,z1);

    // In string mode stop here — the next char is always the next instruction
    if(ip.stringMode)return;

    // Zero delta: every further step below adds 0 and w() is the identity once
    // the first w() above has pulled the IP inside the bounds, so the skip loop
    // can only re-read the same cell up to 1e5 times (and on a ';' up to 1e10).
    // Nothing it does can change ip.x/y/z, so stop here.
    if(ip.dx===0&&ip.dy===0&&ip.dz===0)return;

    // Skip spaces and ; blocks
    const S=this.space;let g=0;
    while(g++<1e5){
      const c=S.get(ip.x,ip.y,ip.z);
      if(c===32){
        // Space: keep moving
        ip.x+=ip.dx;ip.y+=ip.dy;ip.z+=ip.dz;this._wrapB(ip,x0,x1,y0,y1,z0,z1);
      } else if(c===59){
        // Opening ;: advance until we hit the closing ;, then one more step past it
        let g2=0;
        do{ip.x+=ip.dx;ip.y+=ip.dy;ip.z+=ip.dz;this._wrapB(ip,x0,x1,y0,y1,z0,z1);if(g2++>1e5)break;}
        while(S.get(ip.x,ip.y,ip.z)!==59);
        ip.x+=ip.dx;ip.y+=ip.dy;ip.z+=ip.dz;this._wrapB(ip,x0,x1,y0,y1,z0,z1);
      } else break; // Found a real instruction
    }
  }
  // Wrap ip back into the box x0..x1,y0..y1,z0..z1 along its own ray (the Funge-98 wrapping rule). A method, not a
  // closure made on every tick: _advance runs once per IP per tick and the closure was pure garbage.
  _wrapB(ip,x0,x1,y0,y1,z0,z1){
    if(ip.x>=x0&&ip.x<=x1&&ip.y>=y0&&ip.y<=y1&&ip.z>=z0&&ip.z<=z1)return;
    if(ip.dy===0&&ip.dz===0){const s=x1-x0+1;ip.x=x0+((ip.x-x0)%s+s)%s;return;}
    if(ip.dx===0&&ip.dz===0){const s=y1-y0+1;ip.y=y0+((ip.y-y0)%s+s)%s;return;}
    if(ip.dx===0&&ip.dy===0){const s=z1-z0+1;ip.z=z0+((ip.z-z0)%s+s)%s;return;}
    ip.x-=ip.dx;ip.y-=ip.dy;ip.z-=ip.dz;
    let g=0;while(g++<1e6){const nx=ip.x-ip.dx,ny=ip.y-ip.dy,nz=ip.z-ip.dz;if(nx<x0||nx>x1||ny<y0||ny>y1||nz<z0||nz>z1)break;ip.x=nx;ip.y=ny;ip.z=nz;}
  }
  // Instructions that cause direction change: classify cause
  static _dirCause(c){
    // Direct cardinal/diagonal: ><^vhl↘↗↙↖⊕z⊖z and r
    if([62,60,94,118,104,108].includes(c))return'cmd';
    // x: set delta from stack
    if(c===120)return'x';
    // branch: |_m w
    if([124,95,109,119].includes(c))return'branch';
    // ? random
    if(c===63)return'rand';
    return null;
  }
  static _shouldTrace(c){
    // Skip spaces and ;
    return c!==32&&c!==59;
  }
  // ── _standby(ip) — parked-IP fast path ───────────────────────────
  //
  // An IP with delta (0,0,0) never leaves its cell. If the instruction under
  // it is one of those below AND the TOSS is already in that instruction's
  // fixed point, then executing it changes nothing at all: not the stack, not
  // the delta, not the position. step() can then skip the IP for this tick
  // without any visible difference. The test runs fresh every tick (nothing is
  // cached), so a p overwriting the cell, an IIPC P/G pushing onto the stack,
  // or PAWS restoring the delta all take effect on the very next tick.
  //
  //   Fixed point of the instruction (stack d, n = d.length), delta = 0:
  //     space z              any stack      (no effect)
  //     r [ ]                any stack      (rotate/negate 0: same 0, but see below)
  //     $ n x w k            n === 0        (they pop; underflow pops are not
  //                                          stored, so only an empty stack stays put)
  //     +                    n === 1        (0 + a = a)
  //     * - / % `            n === 1, d[0] is 0   ([a] -> [0] first, then fixed)
  //     \                    n >= 2, top two identical
  //     :                    NOT a fixed point: an empty stack gets 0,0, any
  //                          other stack gets one more copy of its top, every
  //                          tick. Done here as a direct push so the pile of
  //                          literal 0s (a dwell-tick count) is identical.
  //
  // Signed zero: JS has +0 and -0, and the real path does produce -0 (r, [ ]
  // flip a 0 delta; a negative * 0 and 0 / a negative give a -0 value). They
  // compare equal and print the same, but they are different values to
  // Object.is and to anything that looks at float bits, so the checks below
  // use Object.is where a sign could change the result (a -0 on the stack gets
  // one real tick to settle before it parks), and r [ ] x apply their exact
  // writes to the zero delta instead of leaving it alone.
  //
  // Not eligible (return false, run normally): string mode, _skipAdvance set
  // (PAWS/IIPC hold must be consumed by a real tick), any tracing, TOSS under
  // MODE queue/invert, S-mode (it rewrites the cell on [ ]), a cell whose code
  // this IP has remapped with IMAP, and an IP that is outside the wrap bounds
  // (the real _advance would move it back inside).
  //
  // Returns true if the tick for this IP was fully handled here.
  _standby(ip){
    if(ip.stringMode||ip._skipAdvance||this.traceGlobal||ip.tracing||ip._switchmode)return false;
    const tp=ip.toss._ip;
    if(tp&&(tp._invertmode||tp._queuemode))return false;
    const S=this.space,c=S.get(ip.x,ip.y,ip.z),d=ip.toss.d,n=d.length;
    // IMAP: a remapped code runs as something else, so the table below no longer
    // describes this cell. Leave those to the normal path.
    const im=ip._imap;
    if(im!==undefined&&im.has(c))return false;
    switch(c){
      case 32:case 122:case 91:case 93:case 114:break;
      case 36:case 110:case 120:case 119:case 107:if(n!==0)return false;break;
      case 43:if(n!==1||Object.is(d[0],-0))return false;break;
      case 42:case 45:case 47:case 37:case 96:if(n!==1||!Object.is(d[0],0))return false;break;
      case 92:if(n<2||!Object.is(d[n-1],d[n-2]))return false;break;
      case 58:break;
      default:return false;
    }
    // Same inside-the-bounds test _wrap()/_advance() use (without allowNeg the
    // lower edge is max(0,min), written as two plain compares because the
    // Math.max form measured ~4x slower per parked IP). Checked after the
    // stack test and before any write, so a false return leaves the IP untouched.
    const b=S.getBounds();
    if(ip.x<b.x0||ip.x>b.x1||ip.y<b.y0||ip.y>b.y1||ip.z<b.z0||ip.z>b.z1)return false;
    if(!this.allowNeg&&(ip.x<0||ip.y<0||ip.z<0))return false;
    // The only writes: exactly what the real instruction would have written.
    switch(c){
      case 58:if(n)d.push(d[n-1]);else d.push(0,0);break;
      case 114:ip.dx=-ip.dx;ip.dy=-ip.dy;ip.dz=-ip.dz;break;
      case 91:{const nx=ip.dy,ny=-ip.dx;ip.dx=nx;ip.dy=ny}break;
      case 93:{const nx=-ip.dy,ny=ip.dx;ip.dx=nx;ip.dy=ny}break;
      case 120:ip.dx=0;ip.dy=0;ip.dz=0;break;
    }
    return true;
  }
  // ── _runIp(ip, next) — one IP's turn within a tick ──────────────
  //
  // The body of step()'s phase-2 loop, unchanged except that `continue` became
  // `return`. `next` is the array collecting this tick's survivors, in order.
  // Nothing outside this method may assume more than that: it reads and writes
  // the IP, funge-space, the output and (for t) this.deadIps/next only.
  // The threaded engine (mthr.js) runs the same method on the main thread for
  // every IP it cannot apply a worker's result for, so there is exactly one
  // definition of what a turn does.
  _runIp(ip,next){
    if(!ip.alive)return;
    if(ip._wakeup){ip._wakeup = false; ip.dormant = false}
    if(ip.dormant){next.push(ip);return;}

    // Standby: delta (0,0,0) on an instruction whose effect is nil (see _standby).
    // Skips the heatmap visit, the trace bookkeeping and _advance for this tick.
    if(ip.dx===0&&ip.dy===0&&ip.dz===0&&this._standby(ip)){next.push(ip);return;}

    const c=this.space.get(ip.x,ip.y,ip.z);

    // Record visit in heatmap: cellKey → Map(ipId → visitCount)
    // (heat=false skips this; the headless/threaded engine turns it off)
    if(this.heat){
      const hk=`${ip.x}|${ip.y}|${ip.z}`;
      if(!this.heatmap.has(hk))this.heatmap.set(hk,new Map());
      const ipMap=this.heatmap.get(hk);ipMap.set(ip.id,(ipMap.get(ip.id)||0)+1);
    }

    const doTrace=(this.traceGlobal||ip.tracing)&&Interpreter._shouldTrace(c);

    // Snapshot delta and enable stack recording before execution (for trace diff)
    let tracePre=null;
    if(doTrace){
      tracePre={ddx:ip.dx,ddy:ip.dy,ddz:ip.dz};
      ip.toss._rec={popped:[],pushed:[]};
    }

    // ── Execute instruction ───────────────────────────────
    if(ip.stringMode){
      if(c===34){
        // Closing " — exit string mode. Falls through to trace-post below.
        ip.stringMode=false;
      } else if(c===32){
        // SGML-space rule (Funge-98 spec §6):
        // A run of one or more spaces inside a string counts as a SINGLE space (32).
        // Only one 32 is pushed regardless of how many consecutive spaces there are.
        // This matches how spaces are skipped in normal mode — the program text
        // can freely use multiple spaces for alignment without affecting string values.
        ip.toss.push(32); // push exactly one space for the entire run
        this._advance(ip);
        let g=0;
        while(this.space.get(ip.x,ip.y,ip.z)===32&&g++<1e5){
          ip.x+=ip.dx;ip.y+=ip.dy;ip.z+=ip.dz;this._wrap(ip);
        }
        // Emit trace entry for the space push before continuing
        if(tracePre){
          const rec=ip.toss._rec||{popped:[],pushed:[]};ip.toss._rec=null;
          ip.traceLog.push({tick:this.tick,ipId:ip.id,x:ip.x,y:ip.y,z:ip.z,code:c,popped:rec.popped,pushed:rec.pushed,dir:null,fullStack:null});
          if(ip.traceLog.length>10000)ip.traceLog.shift();
        }
        if(ip.alive){
          if(ip._fork){this._advance(ip._fork);next.push(ip._fork);ip._fork=null;}
          next.push(ip);
        }else this.deadIps.push(ip);
        return;
      }
      else{ip.toss.push(c);}
    }else{
      this.exec.run(c,ip);
    }
    if(ip._switchmode){
      // MODE switchmode: when a paired bracket executes, overwrite the cell
      // it's sitting on with its partner instruction. This creates a toggle
      // that alternates between the two forms each time it is executed,
      // letting coincident IPs take different paths on successive passes.
      const _sp={91:93,93:91,123:125,125:123,40:41,41:40}; // [ ] { } ( )
      if(_sp[c]!==undefined) this.space.set(ip.x,ip.y,ip.z,_sp[c]);
    }
    // — Trace post —
    if(tracePre){
      const rec=ip.toss._rec||{popped:[],pushed:[]};
      ip.toss._rec=null;
      const entry={
        tick:this.tick,ipId:ip.id,
        x:ip.x,y:ip.y,z:ip.z,
        code:c,
        popped:rec.popped,pushed:rec.pushed,
        dir:null,
        fullStack:null
      };
      // Direction change?
      if(ip.dx!==tracePre.ddx||ip.dy!==tracePre.ddy||ip.dz!==tracePre.ddz){
        entry.dir={
          from:{dx:tracePre.ddx,dy:tracePre.ddy,dz:tracePre.ddz},
          to:{dx:ip.dx,dy:ip.dy,dz:ip.dz},
          by:Interpreter._dirCause(c)||'?'
        };
      }
      if(doTrace){
        ip.traceLog.push(entry);
        if(ip.traceLog.length>10000)ip.traceLog.shift();
      }
    }
    // ── Advance and collect ──────────────────────────────────
    if(ip.alive){
      // _skipAdvance is set by PAWS (Q instruction) to hold the IP in place
      // for one tick while a setTimeout fires to restore the delta, and by IIPC.
      // to hold the IP in place entirely until it is activated by another IP.
      if(ip._skipAdvance||ip.dormant){ip._skipAdvance=false;}else{this._advance(ip);}

      // If this tick produced a fork (t instruction), advance the child
      // IP past the t cell and add it to next tick's roster.
      if(ip._fork){this._advance(ip._fork);next.push(ip._fork);ip._fork=null;}

      next.push(ip);
    }else{
      this.deadIps.push(ip);
    }
  }
  // Runs every IP's turn for this tick, in list order. step() calls this; the
  // threaded engine (mthr.js) replaces it on its interpreter instance.
  _runAll(next){
    for(const ip of this.ips)this._runIp(ip,next);
  }
  // ── step() — advance every live IP by one instruction ──────────
  //
  // Called once per "tick" from the UI run loop (or manually for step/walk).
  //
  // Structure:
  //   Phase 1 — Breakpoint pre-pass:
  //     Walk all IPs, check breakpoints BEFORE executing. If any BP fires
  //     with act.break=true, pause the interpreter immediately. Breakpoints
  //     are checked before tick++ so the displayed tick matches the paused state.
  //
  //   Phase 2 — Execute:
  //     For each live IP: read instruction, execute it, record trace if enabled,
  //     advance to next cell (unless _skipAdvance is set), collect forked IPs.
  //
  //   Phase 3 — Collect:
  //     Replace this.ips with the next array (live IPs + newly forked IPs).
  //     If no IPs survive and halt hasn't been triggered, halt now.
  step(){
    if(this.halted||this.paused)return;

    // next[] collects IPs that survive this tick (including newly forked ones)
    const next=[];

    // ── Phase 1: Breakpoint pre-pass ─────────────────────────
    // After a resume we skip one pre-pass to avoid immediately re-triggering
    // the breakpoint we just unpaused from.
    // With no breakpoints the pass can neither pause nor change anything, and it
    // costs a funge-space lookup per IP per tick, so it is skipped.
    const skipBp=this._skipBpOnce;this._skipBpOnce=false;
    if(this.breakpoints.length)for(const ip of this.ips){
      if(!ip.alive)continue;
      if(ip.dormant){continue;}
      const c=this.space.get(ip.x,ip.y,ip.z);
      const doTrace=(this.traceGlobal||ip.tracing)&&Interpreter._shouldTrace(c);
      // Check every enabled BP against this IP's current position/state
      let bpHit=null;
      if(!skipBp)for(const bp of this.breakpoints){
        if(!bp.enabled)continue;
        if(bp.x!==ip.x||bp.y!==ip.y||bp.z!==ip.z)continue;
        const{cond,act}=bp;
        if(cond.vel&&(cond.dx!==ip.dx||cond.dy!==ip.dy||cond.dz!==ip.dz))continue;
        if(cond.top!==null&&ip.toss.d[ip.toss.d.length-1]!==cond.top)continue;
        if(cond.tick){const t=this.tick;if(cond.tick.op==='<'&&!(t<cond.tick.n))continue;if(cond.tick.op==='>'&&!(t>cond.tick.n))continue;if(cond.tick.op==='='&&t!==cond.tick.n)continue;}
        bpHit=bp;break;
      }
      if(bpHit){
        const{act}=bpHit;
        if(act.inject){act.inject.split(',').forEach(s=>{const t=s.trim();if(t==='$'){ip.toss.pop();}else{const n=parseInt(t,10);if(!isNaN(n))ip.toss.push(n);}});}
        if(act.trace){if(act.traceTarget==='all')this.ips.forEach(i=>i.tracing=act.traceOn);else ip.tracing=act.traceOn;}
        if(act.break&&!act.logOnly){this.paused=true;this._skipBpOnce=true;if(this.onBreak)this.onBreak(ip,bpHit);}
      }
      if(this.paused){next.push(...this.ips.filter(i=>i.alive));break;}
    }
    if(this.paused)return;
    // ── Phase 2: Execute ─────────────────────────────────────────
    this.tick++;

    // Age p/g flash overlays (each lives for 8 ticks)
    if(this.pgFlash.length)this.pgFlash=this.pgFlash.filter(f=>{f.ttl--;return f.ttl>0;});

    this._runAll(next);

    // ── Phase 3: Collect ─────────────────────────────────────
    this.ips=next;

    // A read or write outside the 32-bit coordinate range (see FungeSpace.get) ends the program at the end of the tick.
    if(this.space.fault)this._rangeHalt();

    // If all IPs are dead and nothing explicitly halted (via q), halt now.
    if(!next.length&&!this.halted){this.halted=true;if(this.onHalt)this.onHalt(0);}
  }
  // The program touched a cell outside the 32-bit coordinate range (FungeSpace.fault). The read gave a space and the
  // write was ignored, so nothing was changed; say so on the output and stop. Exit code 3 (q's own code if it ended this tick).
  _rangeHalt(){
    const f=this.space.fault;this.space.fault=null;
    const o=this.output,pre=o&&o[o.length-1]!=='\n'?'\n':'';
    const at=this.dims>=3||f.z?`${f.x}, ${f.y}, ${f.z}`:`${f.x}, ${f.y}`;
    this.emit(`${pre}Illegal ${f.op} at (${at}): coordinate outside -2147483648..2147483647. Program stopped.\n`);
    if(!this.halted){this.halted=true;this.ips.forEach(p=>p.alive=false);if(this.onHalt)this.onHalt(3);}
  }
  // Append s to output and notify UI
  emit(s){this.output+=s;if(this.onOut)this.onOut(s);}

  // Read one character from input buffer, advancing position.
  // Returns null (causing ~ to reflect) if the buffer is exhausted.
  readChar(){if(this.inputPos>=this.inputBuf.length)return null;return this.inputBuf.charCodeAt(this.inputPos++);}

  // Read the next integer from input, skipping non-numeric characters.
  // Returns null (causing & to reflect) if no integer is found.
  readInt(){
    const s=this.inputBuf.substring(this.inputPos);
    const m=s.match(/([+\-]?\d+)/);
    if(!m){this.inputPos=this.inputBuf.length;return null;}
    const idx=s.indexOf(m[0]);
    this.inputPos+=idx+m[0].length;
    return parseInt(m[0],10);
  }

  // Append a line of input (adds trailing newline for ~ to consume)
  feedInput(s){this.inputBuf+=s+'\n';}

  // Reset input buffer entirely
  clearInput(){this.inputBuf='';this.inputPos=0;}

  get inputRemaining(){return Math.max(0,this.inputBuf.length-this.inputPos);}
  get inputPreview(){return this.inputBuf.slice(this.inputPos);}
}

/* ═══════════════════════════════════════════════════════════
   THEMES
   ═══════════════════════════════════════════════════════════ */
