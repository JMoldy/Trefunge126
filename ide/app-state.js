
// ── App state · Tabs · Undo · Execution control ──────────
// Requires: funge-space.js, interpreter.js

/* ═══════════════════════════════════════════════════════════
   APP STATE
   ═══════════════════════════════════════════════════════════ */
let editSpace=new FungeSpace();
let viewMode='xy'; // 'xy','xz','yz'
let autoSwitchChars=true;
let hlBranchChars=true;   // XZ/YZ: highlight | _ m tiles whose axis isn't the one the glyph suggests

// ── View character remap ──────────────────────────────────────
// Display-only: maps direction chars to their visual equivalent in current view
const _REMAP_XZ={104:118,108:94,118:104,94:108}; // h↔v, l↔^
const _REMAP_YZ={118:62,94:60,104:118,108:94,62:104,60:108}; // v→>, ^→<, h→v, l→^, >→h, <→l
function viewRemapChar(code){
  if(!autoSwitchChars||viewMode==='xy')return code;
  const map=viewMode==='xz'?_REMAP_XZ:_REMAP_YZ;
  return map[code]??code;
}
// | _ m branch along y, x and z. The remap above can't redraw them: a glyph can't say which way the non-zero branch goes
// (m sends non-zero down in XZ, | sends it up). So in XZ/YZ the tiles whose axis is NOT the one their glyph suggests in XY
// (_ across, | down, m into the screen) are highlighted instead: XZ → | m, YZ → | _ m. _ in XZ still runs across the screen.
const _BRANCH_AXIS={95:0,124:1,109:2};   // _ → x, | → y, m → z
function branchDiffers(code){
  if(!hlBranchChars||viewMode==='xy')return false;
  const ax=_BRANCH_AXIS[code];if(ax===undefined)return false;
  const a=viewAxes();
  return ax===0?a.h!==0:ax===1?a.v!==1:a.s!==2;
}

// ── View model ────────────────────────────────────────────────
// vx,vy,vz are always FUNGE coordinates of the viewport anchor, in every view. A view only decides which funge
// axis runs along the screen's horizontal (h), vertical (v) and into-the-screen (s, the "slice") direction:
//   XY: h=x v=y s=z      XZ: h=x v=z s=y      YZ: h=y v=z s=x
// The cursor, selection, breakpoints, notes, IPs, find matches and undo deltas are funge coordinates as well, so
// nothing needs remapping except at the two edges: drawing (viewCoords) and input (canvasCell, arrow keys,
// PageUp/PageDown, the write direction).
const VIEW_AXES={xy:{h:0,v:1,s:2},xz:{h:0,v:2,s:1},yz:{h:1,v:2,s:0}};
const AXIS_NAMES=['X','Y','Z'];
function viewAxes(){return VIEW_AXES[viewMode]||VIEW_AXES.xy;}
function _anchor(){return[vx,vy,vz];}
function _setAnchor(o){vx=o[0];vy=o[1];vz=o[2];}
function _cursorArr(){return[cursorX,cursorY,cursorZ];}
function _setCursor(c){cursorX=c[0];cursorY=c[1];cursorZ=c[2];}
const _clampV=v=>negSpace?v:Math.max(0,v);
// Funge cell shown at screen (col,row)
function viewCoords(c,r){const a=viewAxes(),p=_anchor();p[a.h]+=c;p[a.v]+=r;return{x:p[0],y:p[1],z:p[2]};}
// Screen {c,r} of a funge cell, or null if it is off-screen or not in the current slice
function screenFromFunge(fx,fy,fz){
  const a=viewAxes(),f=[fx,fy,fz],o=_anchor();
  if(f[a.s]!==o[a.s])return null;
  const c=f[a.h]-o[a.h],r=f[a.v]-o[a.v];
  if(c<0||r<0||c>=cols||r>=rows)return null;
  return{c,r};
}
// Screen-relative step (dh right, dv down, ds out of the screen) → funge vector
function viewVec(dh,dv,ds){const a=viewAxes(),d=[0,0,0];d[a.h]=dh;d[a.v]=dv;d[a.s]=ds;return{dx:d[0],dy:d[1],dz:d[2]};}
// Coordinates as shown to the user: only the axes this fungeoid has ("x", "x,y" or "x,y,z")
function fmtCoord(x,y,z){return fungeDims<2?`${x}`:fungeDims<3?`${x},${y}`:`${x},${y},${z}`;}
// Pins the cursor to the axes this fungeoid actually has (Unefunge: y=z=0; Befunge: z=0).
function clampCursorDims(){
  if(cursorX===null)return;
  if(fungeDims<2)cursorY=0;
  if(fungeDims<3)cursorZ=0;
}
// Moves the cursor one step along the view's screen axes (dh right, dv down, ds along the slice axis).
function cursorStep(dh,dv,ds){
  if(cursorX===null)return;
  const a=viewAxes(),c=_cursorArr();
  c[a.h]+=dh;c[a.v]+=dv;c[a.s]+=ds;   // h, v and s are three distinct axes, so these never collide
  _setCursor(c);clampCursorDims();
}
// Steps the slice (Z buttons, PageUp/PageDown). The cursor, if there is one, goes with it. Needs a 3rd dimension.
function stepSlice(d){
  if(fungeDims<3)return;
  const a=viewAxes(),o=_anchor();o[a.s]=_clampV(o[a.s]+d);_setAnchor(o);
  if(cursorX!==null){const c=_cursorArr();c[a.s]=o[a.s];_setCursor(c);}
}
// Scrolls the viewport along the view's horizontal / vertical axes (Unefunge has no vertical axis).
function scrollView(dh,dv){
  const a=viewAxes(),o=_anchor();
  if(dh)o[a.h]=_clampV(o[a.h]+dh);
  if(dv&&!(fungeDims<2&&a.v===1))o[a.v]=_clampV(o[a.v]+dv);
  _setAnchor(o);
}
// Run whenever the fungeoid (1D/2D/3D) changes or a tab is loaded: fewer than 3 dimensions means no XZ/YZ views,
// no slice axis, no cursor off the plane, and a write direction that only uses axes that exist.
function enforceDims(){
  if(fungeDims<3){viewMode='xy';vz=0;}
  if(fungeDims<2)vy=0;
  clampCursorDims();
  if((fungeDims<3&&wDir.dz)||(fungeDims<2&&wDir.dy))wDir={dx:1,dy:0,dz:0};
}

/* ═══════════════════════════════════════════════════════════
   UNDO / REDO
   Each entry: {deltas:[{x,y,z,from,to}]}
   undoPtr points to the next slot to undo (i.e. top of stack)
   ═══════════════════════════════════════════════════════════ */
const UNDO_LIMIT=200;
let undoStack=[],undoPtr=-1; // undoPtr = index of last committed action
let _pendingDeltas=null;      // deltas accumulating for current typing burst
let _burstTimer=null;         // timer to commit burst on idle

function _commitPending(){
  if(!_pendingDeltas||!_pendingDeltas.length){_pendingDeltas=null;return;}
  // Trim redo history
  undoStack.splice(undoPtr+1);
  undoStack.push({deltas:_pendingDeltas});
  if(undoStack.length>UNDO_LIMIT)undoStack.shift();
  undoPtr=undoStack.length-1;
  _pendingDeltas=null;
}
function _flushBurst(){clearTimeout(_burstTimer);_burstTimer=null;_commitPending();}

// Call this instead of editSpace.set() for undoable edits
function updateUndoButtons(){
  const u=document.getElementById('btnUndo'),r=document.getElementById('btnRedo');
  if(u)u.disabled=undoPtr<0;
  if(r)r.disabled=undoPtr>=undoStack.length-1;
}
function _pushToStack(deltas,meta){
  undoStack.splice(undoPtr+1);
  undoStack.push(meta?{deltas,meta}:{deltas});
  if(undoStack.length>UNDO_LIMIT)undoStack.shift();
  undoPtr=undoStack.length-1;
  updateUndoButtons();
}
// grouping=true: merge into current burst (typing); false: commit immediately (paste, delete-sel, load)
function undoableSet(x,y,z,code,grouping=false){
  const from=editSpace.get(x,y,z);
  editSpace.set(x,y,z,code);
  if(from===code)return; // no change
  if(!grouping){
    _flushBurst();
    _pushToStack([{x,y,z,from,to:code}]);
  }else{
    if(!_pendingDeltas)_pendingDeltas=[];
    _pendingDeltas.push({x,y,z,from,to:code});
    clearTimeout(_burstTimer);
    _burstTimer=setTimeout(_flushBurst,600);
  }
}
function _commitPending(){
  if(!_pendingDeltas||!_pendingDeltas.length){_pendingDeltas=null;return;}
  _pushToStack(_pendingDeltas);
  _pendingDeltas=null;
}
function _flushBurst(){clearTimeout(_burstTimer);_burstTimer=null;_commitPending();}
// Parse a FungeSpace map key ("x|y" when z=0, "x|y|z" otherwise) into numbers. z MUST default to 0:
// with z=undefined, FungeSpace._k files the restored cell under "x|y|0", a key nothing ever reads.
function _keyXYZ(k){const[x,y,z=0]=k.split('|').map(Number);return{x,y,z};}
function undoableClear(){
  _flushBurst();
  const deltas=[];
  editSpace.data.forEach((code,k)=>{const{x,y,z}=_keyXYZ(k);deltas.push({x,y,z,from:code,to:32});});
  editSpace.data.clear();editSpace._b=null;
  if(!deltas.length)return;
  _pushToStack(deltas);
}
// Replace the edit space via applyFn() and record the net change as ONE undo step.
function undoableReplace(applyFn){
  _flushBurst();
  const before=new Map(editSpace.data);
  applyFn();
  const deltas=[];
  new Set([...before.keys(),...editSpace.data.keys()]).forEach(k=>{
    const bv=before.get(k)??32,av=editSpace.data.get(k)??32;
    if(bv!==av){const{x,y,z}=_keyXYZ(k);deltas.push({x,y,z,from:bv,to:av});}
  });
  if(deltas.length)_pushToStack(deltas);
}
function undoableLoad(text,dims){undoableReplace(()=>editSpace.load(text,dims));}
function doUndo(){
  _flushBurst();
  if(undoPtr<0)return;
  const{deltas,meta}=undoStack[undoPtr];
  deltas.slice().reverse().forEach(d=>editSpace.set(d.x,d.y,d.z,d.from));
  _applyMeta(meta,true);
  undoPtr--;
  updateUndoButtons();refresh();
}
function doRedo(){
  _flushBurst();
  if(undoPtr>=undoStack.length-1)return;
  undoPtr++;
  const{deltas,meta}=undoStack[undoPtr];
  deltas.forEach(d=>editSpace.set(d.x,d.y,d.z,d.to));
  _applyMeta(meta,false);
  updateUndoButtons();refresh();
}
let interp=null,execMode='idle',itvId=null,appMode='edit',speed=8,runReset=true;
let traceGlobal=false;
let breakpoints=[];let _bpNextId=0;
let _traceViewerIpId=null;
let findMatches=[],findIdx=0,findChar=null;
let vx=0,vy=0,vz=0,cursorX=null,cursorY=null,cursorZ=null;
let selSet=new Set(),blueprints=[];
let _clipboard = null; // temporary copy/paste slot, not shown in blueprint panel
let annotations = new Map(); // "x,y,z" → {note, color, area?}. area = the chunk the note covers (see NOTE AREAS)
let _gridFocused = false; // true when canvas has captured keyboard focus

/* ═══ NOTE AREAS ═══════════════════════════════════════════
   A note can cover a chunk of cells instead of one. The chunk is kept as disjoint rectangles in the XY
   plane of each z layer: area=[[x,y,z,w,h],...]. The note stays keyed at one "anchor" cell (that cell
   carries the corner marker); the grid outlines the outer edge of the whole chunk in the note's colour,
   and hovering any cell of the chunk shows the note. area is saved with the note in .tf126 and autosave;
   a note without it is a single-cell note exactly as before. */
const NOTE_MAX_RECTS=4000;      // a selection more scattered than this is not outlined
// Cell keys "x,y,z" → rectangles. Each z layer is cut into row runs; a run that repeats the same x span on
// the next row grows the rectangle above it, so a plain box selection comes out as one rectangle.
function noteAreaFromKeys(keys){
  const layers=new Map();
  for(const k of keys){
    const p=k.split(','),x=+p[0],y=+p[1],z=+p[2];
    let L=layers.get(z);if(!L)layers.set(z,L=new Map());
    let R=L.get(y);if(!R)L.set(y,R=[]);R.push(x);
  }
  const out=[];
  for(const[z,L] of [...layers].sort((a,b)=>a[0]-b[0])){
    const open=new Map();   // "x0,x1" → the rectangle still growing downward
    for(const y of [...L.keys()].sort((a,b)=>a-b)){
      const xs=L.get(y).sort((a,b)=>a-b);
      for(let i=0;i<xs.length;){
        let j=i;while(j+1<xs.length&&xs[j+1]<=xs[j]+1)j++;
        const rk=xs[i]+','+xs[j],r=open.get(rk);
        if(r&&r[1]+r[4]===y)r[4]++;
        else{const n=[xs[i],y,z,xs[j]-xs[i]+1,1];open.set(rk,n);out.push(n);}
        i=j+1;
      }
    }
  }
  return out;
}
function noteAreaCount(area){let n=0;for(const r of area)n+=r[3]*r[4];return n;}
function noteAreaHas(area,x,y,z){
  for(const r of area)if(r[2]===z&&x>=r[0]&&x<r[0]+r[3]&&y>=r[1]&&y<r[1]+r[4])return true;
  return false;
}
// The note that applies to a cell: one keyed at the cell itself, else the smallest area note covering it.
// → {key, a} (key = the note's anchor cell) or null
function noteAt(x,y,z){
  const key=`${x},${y},${z}`,own=annotations.get(key);
  if(own)return{key,a:own};
  let best=null;
  for(const[k,a] of annotations){
    if(!a.area||!noteAreaHas(a.area,x,y,z))continue;
    const n=noteAreaCount(a.area);
    if(!best||n<best.n)best={key:k,a,n};
  }
  return best&&{key:best.key,a:best.a};
}
// A note from saved JSON ({x,y,z,note,color,area?}). Files from before areas, or with a bad area, give a single-cell note.
function noteFromJSON(a){
  const n={note:a.note||'',color:a.color||'#44cc88'};
  if(a.cp)n.cp=true;if(a.bps)n.bps=true;
  if(Array.isArray(a.area)){
    const rs=[];
    for(const q of a.area){
      if(rs.length>=NOTE_MAX_RECTS)break;
      if(!Array.isArray(q)||q.length<5)continue;
      const r=q.slice(0,5).map(Number);
      if(r.every(Number.isInteger)&&r[3]>=1&&r[4]>=1)rs.push(r);
    }
    if(rs.length)n.area=rs;
  }
  return n;
}

/* ═══ BLUEPRINT-SENSITIVE CELLS AND CLIPBOARD METADATA ═════════
   Where things live (a code map for later edits; see also docs/NOTES.md):
   - cellFlags  "x,y,z" → 'both' | 'mirror' | 'init'   per tab, saved in .tf126 ("cellflags") and autosave
       both   the glyph follows rotation and mirroring (BS_TABLE)      mirror  mirroring only
       init   an initial value: blank in the blueprint, filled in by a dialog on paste (openInitDialog, ui.js)
   - notes carry cp (copy/paste sensitive) and bps (blueprint sensitive); breakpoints carry the same two fields
   - clipboard / blueprint cell: {dx,dy,dz,code|null, bs?, label?, note?:{note,color,area?,cp,bps}, bp?:{cond,act,enabled,cp,bps}}
       code null = copy no cell value (the cell was blank), only the metadata. note.area rects are relative to the block's corner.
   - copy: copySelection (traceviewer.js)   cut: cutSelection, erase: eraseSelection (same file; cut removes the copied metadata and every cell flag, erase removes all metadata)   paste: pasteCellsAsk → pasteCells (traceviewer.js)   save to blueprint: cloneClipCells(…,true)
   - rotate/mirror a clipboard or blueprint: bpXform (here), called from rotateBP/flipBP/rotateClip/flipClip (ui.js)
   - undo: an undo entry may carry meta (notes, flags, breakpoints changed by a paste), applied by _applyMeta */
let cellFlags=new Map();
const BS_RULE_TEXT={both:'Rotates + mirrors',mirror:'Mirrors only',init:'Initial value'};
// Glyph changes per operation. cw/ccw = rotate on screen (y points down), fx = mirror left-right, fy = mirror up-down.
// [ and ] turn left/right, so any mirror swaps them; rotating a block leaves them alone.
// ({ } and ( ) are not here: they begin/end a stack block and load/unload a fingerprint, not directions.)
const BS_TABLE=(()=>{
  const t={cw:new Map(),ccw:new Map(),fx:new Map(),fy:new Map()};
  const g=s=>s.charCodeAt(0);
  const pair=(m,a,b)=>{m.set(g(a),g(b));m.set(g(b),g(a));};
  const cyc=(m,s)=>{for(let i=0;i<s.length;i++)m.set(g(s[i]),g(s[(i+1)%s.length]));};
  cyc(t.cw,'>v<^');cyc(t.ccw,'>^<v');
  pair(t.cw,'_','|');pair(t.ccw,'_','|');
  pair(t.fx,'<','>');pair(t.fy,'^','v');
  pair(t.fx,'[',']');pair(t.fy,'[',']');
  return t;
})();
function bsMap(code,rule,op){
  if(code==null||rule==='init')return code;
  if((op==='cw'||op==='ccw')&&rule!=='both')return code;
  const m=BS_TABLE[op].get(code);return m===undefined?code:m;
}
// Move a block's cells to start at (0,0,0) again, and its note-area rectangles with them.
function bpNormalize(cells){
  if(!cells.length)return;
  const mx=Math.min(...cells.map(c=>c.dx)),my=Math.min(...cells.map(c=>c.dy)),mz=Math.min(...cells.map(c=>c.dz));
  for(const c of cells){
    c.dx-=mx;c.dy-=my;c.dz-=mz;
    if(c.note&&c.note.area)for(const r of c.note.area){r[0]-=mx;r[1]-=my;r[2]-=mz;}
  }
}
// One rotate or mirror of a clipboard/blueprint cell list: positions, flagged cell values, note areas, then re-normalise.
// op: 'cw' | 'ccw' | 'fx' | 'fy'. Rotation is on screen (y points down), so a '>' flagged "both" becomes 'v' on 'cw'.
function bpXform(cells,op){
  const P={cw:(x,y)=>[-y,x],ccw:(x,y)=>[y,-x],fx:(x,y)=>[-x,y],fy:(x,y)=>[x,-y]}[op];
  const R=r=>{
    const a=P(r[0],r[1]),b=P(r[0]+r[3]-1,r[1]+r[4]-1);
    return[Math.min(a[0],b[0]),Math.min(a[1],b[1]),r[2],Math.abs(a[0]-b[0])+1,Math.abs(a[1]-b[1])+1];
  };
  for(const c of cells){
    const p=P(c.dx,c.dy);c.dx=p[0];c.dy=p[1];
    if(c.bs)c.code=bsMap(c.code,c.bs,op);
    if(c.note&&c.note.area)c.note.area=c.note.area.map(R);
  }
  bpNormalize(cells);
}
// A deep copy of clipboard cells. toBlueprint=true keeps only the metadata flagged blueprint sensitive
// (cell flags and initial-value labels always stay) and drops cells left with nothing.
function cloneClipCells(cells,toBlueprint){
  const out=[];
  for(const c of cells){
    const n={dx:c.dx,dy:c.dy,dz:c.dz,code:c.code===undefined?null:c.code};
    if(c.bs)n.bs=c.bs;
    if(c.label)n.label=c.label;
    if(c.note&&(!toBlueprint||c.note.bps)){n.note={...c.note};if(c.note.area)n.note.area=c.note.area.map(r=>r.slice());}
    if(c.bp&&(!toBlueprint||c.bp.bps))n.bp=JSON.parse(JSON.stringify(c.bp));
    if(n.code!==null||n.bs||n.note||n.bp)out.push(n);
  }
  return out;
}
function cellFlagsToJSON(m){return[...m.entries()].map(([k,r])=>{const[x,y,z=0]=k.split(',').map(Number);return{x,y,z,r};});}
function cellFlagsFromJSON(list){
  const m=new Map();
  if(Array.isArray(list))for(const a of list)if(a&&Number.isInteger(a.x)&&Number.isInteger(a.y)&&(a.r==='both'||a.r==='mirror'||a.r==='init'))m.set(`${a.x},${a.y},${a.z|0}`,a.r);
  return m;
}
// Breakpoints in a .tf126 save: the same objects minus their id (ids are handed out again on load).
function breakpointsToJSON(list){return list.map(({id,...r})=>JSON.parse(JSON.stringify(r)));}
function breakpointsFromJSON(list){
  const out=[];
  if(Array.isArray(list))for(const b of list){
    if(!b||!Number.isInteger(b.x)||!Number.isInteger(b.y))continue;
    out.push({...b,z:b.z|0,id:_bpNextId++,enabled:b.enabled!==false,
      cond:{vel:false,dx:0,dy:0,dz:0,top:null,tick:null,...b.cond},
      act:{break:true,logOnly:false,fullDump:false,trace:false,traceTarget:'hit',traceOn:true,inject:'',...b.act}});
  }
  return out;
}
function _syncBps(){if(interp)interp.breakpoints=breakpoints.filter(b=>b.enabled).map(b=>({...b}));}
// Undo/redo of the notes, cell flags and breakpoints a paste changed. meta={an:[[key,from,to]],cf:[[key,from,to]],bpDel:[bp],bpAdd:[bp]}
function _applyMeta(meta,undo){
  if(!meta)return;
  const put=(m,k,v)=>{if(v===undefined)m.delete(k);else m.set(k,v);};
  for(const[k,from,to] of meta.an)put(annotations,k,undo?from:to);
  for(const[k,from,to] of meta.cf)put(cellFlags,k,undo?from:to);
  const rm=undo?meta.bpAdd:meta.bpDel,ad=undo?meta.bpDel:meta.bpAdd;
  for(const b of rm){const i=breakpoints.indexOf(b);if(i>=0)breakpoints.splice(i,1);}
  for(const b of ad)if(!breakpoints.includes(b))breakpoints.push(b);
  _syncBps();
}

/* ═══════════════════════════════════════════════════════════
   PROGRAM TABS
   Per-tab: editSpace, interp, execMode, appMode, cursor/viewport,
            selSet, annotations, undo, find, breakpoints, trace, I/O
   Shared: blueprints, cellSize, theme, negSpace, fungeDims
   ═══════════════════════════════════════════════════════════ */
class Tab{
  constructor(name='Program 1'){
    this.name=name;
    this.editSpace=new FungeSpace();
    this.interp=null;this.execMode='idle';this.appMode='edit';
    this.cursorX=null;this.cursorY=null;this.cursorZ=null;
    this.vx=0;this.vy=0;this.vz=0;
    this.selSet=new Set();
    this.annotations=new Map();this.cellFlags=new Map();
    this.undoStack=[];this.undoPtr=-1;this._pendingDeltas=null;
    this.findChar=null;this.findMatches=[];this.findIdx=0;
    this.breakpoints=[];this._bpNextId=0;
    this.traceGlobal=false;
    this._lastOutputLen=0;
    this.inputLine='';this.outputText='';
  }
}
let tabs=[new Tab()];
let activeTabIdx=0;
// Point initial globals at the first tab's state
editSpace=tabs[0].editSpace;

function _saveTab(i){
  _flushBurst();
  const t=tabs[i];
  t.editSpace=editSpace;t.interp=interp;t.execMode=execMode;t.appMode=appMode;
  t.cursorX=cursorX;t.cursorY=cursorY;t.cursorZ=cursorZ;
  t.vx=vx;t.vy=vy;t.vz=vz;
  t.selSet=selSet;
  t.annotations=annotations;t.cellFlags=cellFlags;
  t.undoStack=undoStack;t.undoPtr=undoPtr;t._pendingDeltas=_pendingDeltas;
  t.findChar=findChar;t.findMatches=findMatches;t.findIdx=findIdx;
  t.breakpoints=breakpoints;t._bpNextId=_bpNextId;
  t.traceGlobal=traceGlobal;
  t._lastOutputLen=_lastOutputLen;
  t.inputLine=document.getElementById('inline').value;
  if(interp)t.outputText=interp.output;
}
function _loadTab(i){
  const t=tabs[i];
  editSpace=t.editSpace;interp=t.interp;execMode=t.execMode;appMode=t.appMode;
  cursorX=t.cursorX;cursorY=t.cursorY;cursorZ=t.cursorZ;
  vx=t.vx;vy=t.vy;vz=t.vz;
  enforceDims();
  selSet=t.selSet;
  annotations=t.annotations;cellFlags=t.cellFlags;
  undoStack=t.undoStack;undoPtr=t.undoPtr;_pendingDeltas=t._pendingDeltas;_burstTimer=null;
  findChar=t.findChar;findMatches=t.findMatches;findIdx=t.findIdx;
  breakpoints=t.breakpoints;_bpNextId=t._bpNextId;
  traceGlobal=t.traceGlobal;
  _lastOutputLen=t._lastOutputLen;
  document.getElementById('inline').value=t.inputLine;
  document.getElementById('chkTrace').checked=traceGlobal;
  // Restore output display
  const pre=document.getElementById('outpre');
  pre.textContent=interp?interp.output:t.outputText;
}
function switchTab(i){
  if(i===activeTabIdx)return;
  stopInterval();
  _saveTab(activeTabIdx);
  activeTabIdx=i;
  _loadTab(i);
  renderTabBar();updateUndoButtons();
  // Close find bar between tabs to avoid stale state
  document.getElementById('findbar').classList.remove('open');
  refresh();
}
function newTab(){
  stopInterval();_saveTab(activeTabIdx);
  const t=new Tab(`Program ${tabs.length+1}`);
  tabs.push(t);activeTabIdx=tabs.length-1;
  // Prime globals from new tab
  editSpace=t.editSpace;interp=null;execMode='idle';appMode='edit';
  cursorX=null;cursorY=null;cursorZ=null;vx=0;vy=0;vz=0;
  selSet=new Set();annotations=new Map();cellFlags=new Map();undoStack=[];undoPtr=-1;_pendingDeltas=null;_burstTimer=null;
  findChar=null;findMatches=[];findIdx=0;
  breakpoints=[];_bpNextId=0;traceGlobal=false;_lastOutputLen=0;
  document.getElementById('inline').value='';
  document.getElementById('outpre').textContent='';
  document.getElementById('chkTrace').checked=false;
  renderTabBar();updateUndoButtons();refresh();triggerAutosave();
}
function closeTab(i){
  if(tabs.length===1)return;
  // Only closing the ACTIVE tab interrupts a run; closing a background tab leaves the active tab's run alone.
  if(i===activeTabIdx)stopInterval();
  // Capture the active tab's live state (cursor, viewport, undoPtr, mode...) first: _loadTab below re-reads
  // it from the Tab object, which is stale until _saveTab runs.
  _saveTab(activeTabIdx);
  tabs.splice(i,1);
  if(activeTabIdx>=tabs.length)activeTabIdx=tabs.length-1;
  else if(activeTabIdx>i)activeTabIdx--;
  _loadTab(activeTabIdx);
  renderTabBar();updateUndoButtons();refresh();triggerAutosave();
}
function renderTabBar(){
  const bar=document.getElementById('programtabbar');
  bar.innerHTML='';
  tabs.forEach((t,i)=>{
    const div=document.createElement('div');
    div.className='ptab'+(i===activeTabIdx?' active':'');
    div.ondblclick=e=>{e.stopPropagation();const n=prompt('Rename tab:',t.name);if(n){t.name=n;if(i===activeTabIdx)tabs[activeTabIdx].name=n;renderTabBar();}};
    div.onclick=e=>{if(e.detail===1)switchTab(i);};
    const nm=document.createElement('span');nm.className='ptab-name';nm.textContent=t.name;
    div.appendChild(nm);
    if(tabs.length>1){
      const x=document.createElement('span');x.className='ptab-close';x.textContent='✕';
      x.title='Close tab';
      x.onclick=e=>{e.stopPropagation();if(confirm(`Close "${t.name}"?`))closeTab(i);};
      div.appendChild(x);
    }
    bar.appendChild(div);
  });
  const add=document.createElement('button');add.className='ptab-add';add.textContent='+';add.title='New program tab';
  add.onclick=newTab;bar.appendChild(add);
}
let showFlowGhost=false;
let showHotpath=false;
let hotpathIpColor=false;
let showPgFlash=true;
let _hoverCell=null;          // {x, y, z} funge cell currently under the mouse, or null
// Note-tooltip hover delay (annotated cells show their note only after this long on the note):
const NOTE_HOVER_MS=700;
const NOTE_EDGE_PX=2,NOTE_EDGE_ALPHA=0.55;   // outline of a note's chunk: thickness, and how faint (the corner marker is solid)
let _hoverKey=null;           // anchor "x,y,z" of the note whose delay is running (area notes: any cell of the chunk), or null
let _noteReady=false;         // true once the delay for _hoverKey has elapsed
let _noteTimer=null;          // setTimeout id for that delay; its callback re-runs _updateCellTip so a
                              // motionless mouse still gets the note (mousemove alone never fires then)
let _mouseClient={x:0,y:0};   // last mouse clientX/Y, so the timer can update the tooltip without an event
let fungeDims=3; // 1=Unefunge, 2=Befunge, 3=Trefunge
let negSpace=false; // allow negative funge-space coordinates in editor
const panels={bp:{open:true,width:200},ascii:{open:false,width:270},ref:{open:false,width:250},files:{open:false,width:270},opts:{open:false,width:230}};
let cellSize=20,uiScale=1.15;
let pointerLock = false; // whether pointer lock cursor mode is enabled
let currentThemeKey='ocean';
let TC={}; // canvas theme colors — set by applyTheme()

let shakeFrames=0,shakeOffset={x:0,y:0};
const SHAKE=[4,-4,3,-3,2,-2,1,-1,0];
function triggerShake(){shakeFrames=SHAKE.length;requestAnimationFrame(shakeStep);}
function shakeStep(){if(shakeFrames<=0){shakeOffset={x:0,y:0};drawGrid();return;}shakeOffset={x:SHAKE[SHAKE.length-shakeFrames],y:0};shakeFrames--;drawGrid();requestAnimationFrame(shakeStep);}

const EDGE_PAD=5;
// Teleport viewport to centre on an IP (called from stack panel click)
// Centres the viewport on a funge cell: the slice axis snaps to it, the two plane axes are centred on it.
function centerOn(x,y,z){
  const a=viewAxes(),minV=negSpace?-1e9:0,f=[x,y,z],o=_anchor();
  o[a.h]=Math.max(minV,f[a.h]-Math.floor(cols/2));
  o[a.v]=Math.max(minV,f[a.v]-Math.floor(rows/2));
  o[a.s]=negSpace?f[a.s]:Math.max(0,f[a.s]);
  _setAnchor(o);
  if(fungeDims<2)vy=0;
  if(fungeDims<3)vz=0;
}
function gotoIP(x,y,z){centerOn(x,y,z);canvas.focus();refresh();}
// Keeps the cursor on screen: the two plane axes scroll with the usual edge padding, the slice axis snaps to it.
function followCursor(){
  if(cursorX===null)return;
  const a=viewAxes(),minV=negSpace?-1e9:0,cur=_cursorArr(),o=_anchor();
  const fit=(i,n)=>{const c=cur[i];if(c<o[i]+EDGE_PAD)o[i]=Math.max(minV,c-EDGE_PAD);if(c>o[i]+n-1-EDGE_PAD)o[i]=c-(n-1-EDGE_PAD);};
  fit(a.h,cols);fit(a.v,rows);
  o[a.s]=negSpace?cur[a.s]:Math.max(0,cur[a.s]);
  _setAnchor(o);
}

// Write-direction buttons are screen-relative (dh right, dv down, ds out of the screen); viewVec() turns one into the
// funge vector wDir actually holds. ⊕/⊖ are the slice axis: z in XY, y in XZ, x in YZ.
const WRITE_DIRS=[
  {label:'→',dh:1,dv:0,ds:0},{label:'←',dh:-1,dv:0,ds:0},
  {label:'↓',dh:0,dv:1,ds:0},{label:'↑',dh:0,dv:-1,ds:0},
  {label:'↘',dh:1,dv:1,ds:0},{label:'↗',dh:1,dv:-1,ds:0},
  {label:'↙',dh:-1,dv:1,ds:0},{label:'↖',dh:-1,dv:-1,ds:0},
  {label:'⊕',dh:0,dv:0,ds:1},{label:'⊖',dh:0,dv:0,ds:-1},
];
const AUTO_DIR_MAP={62:{dx:1,dy:0,dz:0},60:{dx:-1,dy:0,dz:0},118:{dx:0,dy:1,dz:0},94:{dx:0,dy:-1,dz:0},104:{dx:0,dy:0,dz:1},108:{dx:0,dy:0,dz:-1}};
let wDir={dx:1,dy:0,dz:0},autoDir=false,autoDirStringPaused=false,autoDirSkipNext=false;
// A typed direction char sets the write direction, unless it points along an axis this fungeoid doesn't have.
function _autoDirVec(m){if(!m)return null;if(m.dz&&fungeDims<3)return null;if(m.dy&&fungeDims<2)return null;return{dx:m.dx,dy:m.dy,dz:m.dz};}

editSpace.load('"Hello, World!">:#,_@', fungeDims);

/* ═══════════════════════════════════════════════════════════
   APPLY THEME
   ═══════════════════════════════════════════════════════════ */
function applyTheme(key){
  currentThemeKey=key;
  const t=THEMES[key];
  const root=document.documentElement;
  for(const[k,v]of Object.entries(t.vars)) root.style.setProperty(k,v);
  TC=t.c;
  document.body.dataset.theme=t.special||'';
  // update title
  const titleEl=document.getElementById('appTitle');
  titleEl.innerHTML=`<span style="color:${t.titleMain}">TREFUNGE</span><span style="color:${t.titleSub}">-98</span>`;
  // update theme grid selection
  document.querySelectorAll('.theme-btn').forEach(b=>{
    b.classList.toggle('active',b.dataset.themeKey===key);
  });
  refresh();
}

/* ═══════════════════════════════════════════════════════════
   APPLY UI SCALE (zoom on #app)
   ═══════════════════════════════════════════════════════════ */
function applyUIScale(pct){
  uiScale=pct/100;
  const app=document.getElementById('app');
  app.style.zoom=uiScale;
  app.style.height=`calc(${100/uiScale}vh)`;
  requestAnimationFrame(()=>requestAnimationFrame(resizeCanvas));
}

/* ═══════════════════════════════════════════════════════════
   PANEL SYSTEM
   ═══════════════════════════════════════════════════════════ */
function togglePanel(id){panels[id].open=!panels[id].open;applyPanelStates();resizeCanvas();}
function applyPanelStates(){
  for(const[id,p]of Object.entries(panels)){
    const panel=document.getElementById('panel-'+id);
    const handle=document.getElementById('handle-'+id);
    const tab=document.getElementById('tab-'+id);
    if(p.open){panel.classList.remove('closed');panel.style.width=p.width+'px';handle.classList.remove('closed');tab.classList.add('open');}
    else{panel.classList.add('closed');handle.classList.add('closed');tab.classList.remove('open');}
  }
}
function makeResizable(panelId){
  const handle=document.getElementById('handle-'+panelId);
  let resizing=false,startX=0,startW=0;
  handle.addEventListener('mousedown',e=>{if(!panels[panelId].open)return;resizing=true;startX=e.clientX;startW=panels[panelId].width;e.preventDefault();});
  document.addEventListener('mousemove',e=>{if(!resizing)return;panels[panelId].width=Math.max(150,Math.min(600,startW+(startX-e.clientX)));document.getElementById('panel-'+panelId).style.width=panels[panelId].width+'px';if(panelId==='bp')renderBPs();resizeCanvas();});
  document.addEventListener('mouseup',()=>{resizing=false;});
}
['bp','ascii','ref','files','opts'].forEach(makeResizable);


// ── Shared state object for cross-module access ──────────────
const STATE = {
  get editSpace(){ return editSpace; },
  set editSpace(v){ editSpace=v; },
  get interp(){ return interp; },
  set interp(v){ interp=v; },
  get execMode(){ return execMode; },
  set execMode(v){ execMode=v; },
  get appMode(){ return appMode; },
  set appMode(v){ appMode=v; },
  get speed(){ return speed; },
  set speed(v){ speed=v; },
  get runReset(){ return runReset; },
  set runReset(v){ runReset=v; },
  get traceGlobal(){ return traceGlobal; },
  set traceGlobal(v){ traceGlobal=v; },
  get breakpoints(){ return breakpoints; },
  get tabs(){ return tabs; },
  get activeTabIdx(){ return activeTabIdx; },
  set activeTabIdx(v){ activeTabIdx=v; },
  get findMatches(){ return findMatches; },
  set findMatches(v){ findMatches=v; },
  get findIdx(){ return findIdx; },
  set findIdx(v){ findIdx=v; },
  get findChar(){ return findChar; },
  set findChar(v){ findChar=v; },
  get vx(){ return vx; }, set vx(v){ vx=v; },
  get vy(){ return vy; }, set vy(v){ vy=v; },
  get vz(){ return vz; }, set vz(v){ vz=v; },
  get cursorX(){ return cursorX; }, set cursorX(v){ cursorX=v; },
  get cursorY(){ return cursorY; }, set cursorY(v){ cursorY=v; },
  get cursorZ(){ return cursorZ; }, set cursorZ(v){ cursorZ=v; },
  get selSet(){ return selSet; },
  get blueprints(){ return blueprints; },
  get fungeDims(){ return fungeDims; }, set fungeDims(v){ fungeDims=v; },
  get negSpace(){ return negSpace; }, set negSpace(v){ negSpace=v; },
  get viewMode(){ return viewMode; }, set viewMode(v){ viewMode=v; },
  get autoSwitchChars(){ return autoSwitchChars; }, set autoSwitchChars(v){ autoSwitchChars=v; },
  get hlBranchChars(){ return hlBranchChars; }, set hlBranchChars(v){ hlBranchChars=v; },
  get showFlowGhost(){ return showFlowGhost; }, set showFlowGhost(v){ showFlowGhost=v; },
  get showHotpath(){ return showHotpath; }, set showHotpath(v){ showHotpath=v; },
  get hotpathIpColor(){ return hotpathIpColor; }, set hotpathIpColor(v){ hotpathIpColor=v; },
  get showPgFlash(){ return showPgFlash; }, set showPgFlash(v){ showPgFlash=v; },
  get cellSize(){ return cellSize; }, set cellSize(v){ cellSize=v; },
  get uiScale(){ return uiScale; }, set uiScale(v){ uiScale=v; },
  get currentThemeKey(){ return currentThemeKey; }, set currentThemeKey(v){ currentThemeKey=v; },
  get TC(){ return TC; }, set TC(v){ TC=v; },
  get panels(){ return panels; },
  get _hoverCell(){ return _hoverCell; }, set _hoverCell(v){ _hoverCell=v; },
  get _ghostHasStrCandidates(){ return _ghostHasStrCandidates; }, set _ghostHasStrCandidates(v){ _ghostHasStrCandidates=v; },
  get itvId(){ return itvId; }, set itvId(v){ itvId=v; },
  get _lastOutputLen(){ return _lastOutputLen; }, set _lastOutputLen(v){ _lastOutputLen=v; },
  get _traceViewerIpId(){ return _traceViewerIpId; }, set _traceViewerIpId(v){ _traceViewerIpId=v; },
  get wDir(){ return wDir; }, set wDir(v){ wDir=v; },
  get autoDir(){ return autoDir; }, set autoDir(v){ autoDir=v; },
  get autoDirStringPaused(){ return autoDirStringPaused; }, set autoDirStringPaused(v){ autoDirStringPaused=v; },
  get autoDirSkipNext(){ return autoDirSkipNext; }, set autoDirSkipNext(v){ autoDirSkipNext=v; },
  get gridFocused(){ return _gridFocused; },
  set gridFocused(v){ _gridFocused = v; },
};

