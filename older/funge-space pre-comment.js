'use strict';
/* ═══════════════════════════════════════════════════════════
   FUNGE SPACE
   ═══════════════════════════════════════════════════════════ */
class FungeSpace{
  constructor(){this.data=new Map();this._b=null;}
  _k(x,y,z){return z===0?`${x|0}|${y|0}`:`${x|0}|${y|0}|${z|0}`}
  get(x,y,z){return this.data.get(this._k(x,y,z))??32}
  set(x,y,z,v){
    v=v|0;const k=this._k(x,y,z);
    if(v===32){
      if(!this.data.has(k))return;
      this.data.delete(k);
      // Only rescan if this cell was on a boundary edge
      if(this._b){const b=this._b;if(x===b.x0||x===b.x1||y===b.y0||y===b.y1||z===b.z0||z===b.z1)this._b=null;}
    }else{
      this.data.set(k,v);
      // Expand bounds if needed — no rescan necessary
      if(!this._b){/* will be computed on next getBounds */}
      else{const b=this._b;if(x<b.x0)b.x0=x;if(x>b.x1)b.x1=x;if(y<b.y0)b.y0=y;if(y>b.y1)b.y1=y;if(z<b.z0)b.z0=z;if(z>b.z1)b.z1=z;}
    }
  }
  getBounds(){
    if(this._b)return this._b;
    if(!this.data.size)return{x0:0,x1:0,y0:0,y1:0,z0:0,z1:0};
    let x0=2e9,x1=-2e9,y0=2e9,y1=-2e9,z0=2e9,z1=-2e9;
    for(const k of this.data.keys()){const p=k.split('|').map(Number);const x=p[0],y=p[1],z=p[2]??0;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;if(z<z0)z0=z;if(z>z1)z1=z;}
    return this._b={x0,x1,y0,y1,z0,z1};
  }
  load(src,dims=3){
    this.data.clear();this._b=null;
    const levels=dims>=3?src.split('\f'):[src.replace(/\f/g,'')];
    levels.forEach((lvl,z)=>{lvl.split('\n').map(l=>l.endsWith('\r')?l.slice(0,-1):l).forEach((line,y)=>{for(let x=0;x<line.length;x++){const c=line.charCodeAt(x);if(c!==32&&c!==9)this.data.set(this._k(x,y,z),c);}});});
    // Build cache once after load
    this.getBounds();
  }
  clone(){const f=new FungeSpace();f.data=new Map(this.data);f._b=this._b?{...this._b}:null;return f}
  exportB98(){
    if(!this.data.size)return'';
    const b=this.getBounds();const levels=[];
    for(let z=b.z0;z<=b.z1;z++){const rows=[];for(let y=b.y0;y<=b.y1;y++){let row='';for(let x=b.x0;x<=b.x1;x++){const c=this.get(x,y,z);row+=c>=32&&c<127?String.fromCharCode(c):' ';}rows.push(row.trimEnd());}levels.push(rows.join('\n'));}
    return levels.join('\f');
  }
  exportJSON(){
    const entries=[];for(const[k,v]of this.data){const[x,y,z]=k.split('|').map(Number);entries.push({x,y,z,v,ch:v>=32&&v<127?String.fromCharCode(v):null});}
    return JSON.stringify({format:'trefunge98',cells:entries},null,2);
  }
}
class Stack{
  constructor(){this.d=[];this._rec=null;}
  push(v){
  if(this._ip?._invertmode) this.d.unshift(v);
  else this.d.push(v);
}
pop(){
  if(this._ip?._queuemode) return this.d.length ? this.d.shift() : 0;
  return this.d.length ? this.d.pop() : 0;
}
  get len(){return this.d.length}
  clone(){const s=new Stack();s.d=[...this.d];return s}
  lastIndexOf(v){return this.d.lastIndexOf(v);}
  
}
let _uid=0;
class IP{
  constructor(){
    this.id=_uid++;this.x=0;this.y=0;this.z=0;this.dx=1;this.dy=0;this.dz=0;
    this.toss=new Stack();this.soss=[];this.sx=0;this.sy=0;this.sz=0;
    this.stringMode=false;this.alive=true;this._fork=null;
    this.rotAxis={x:0,y:0,z:1}; // rotation axis for [ and ]
    this.hue=Math.floor(Math.random()*360);this.color=`hsl(${this.hue},80%,68%)`;
    this.fp=new Map();          // per-IP fingerprint handler stacks
    this.fpCache=new Array(26).fill(null); // A-Z fast cache: current top handler or null
    this.tracing=false;         // per-IP trace enabled
    this.traceLog=[];           // ring buffer of trace entries
    this.parent = -1            // for setting up IIPC fingerprint
    this.dormant = false        // ditto
    this._hovermode  = false;   // MODE's fingerprint
    this._invertmode = false;
    this._queuemode  = false;
    this._switchmode = false;   
    this.toss._ip = this;       // end MODE
  }
  fork(){
    const c=new IP();
    c.parent = this.id;
    c.x=this.x;c.y=this.y;c.z=this.z;
    c.dx=-this.dx;c.dy=-this.dy;c.dz=-this.dz;
    c.toss=this.toss.clone();c.soss=this.soss.map(s=>s.clone());
    c.sx=this.sx;c.sy=this.sy;c.sz=this.sz;
    // Deep-copy per-IP fingerprint stacks and cache
    this.fp.forEach((stk,k)=>c.fp.set(k,[...stk]));
    c.fpCache=this.fpCache.slice();
    c.rotAxis={...this.rotAxis}; // child inherits rotation axis
    if(this._fwd){c._fwd={...this._fwd};c._up={...this._up};c._right={...this._right};}
    c.tracing=this.tracing;
    return c;
  }
}
