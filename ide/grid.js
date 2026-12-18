
// Unpack frequently-used state refs — grid.js reads these each drawGrid() call
// so we access them through STATE getters directly in the functions below.

// ── Canvas grid renderer · Ghost overlay · Canvas input ──
// Requires: funge-space.js, themes.js, app-state.js

/* ═══════════════════════════════════════════════════════════
   CANVAS GRID
   ═══════════════════════════════════════════════════════════ */
const canvas=document.getElementById('grid');
const ctx=canvas.getContext('2d');
let cols=40,rows=24;
let _plX=0,_plY=0;

function resizeCanvas(){
  const wrap=document.getElementById('gridwrap');
  canvas.width=wrap.clientWidth;canvas.height=wrap.clientHeight;
  cols=Math.max(2,Math.floor((canvas.width-28)/cellSize));
  rows=Math.max(2,Math.floor((canvas.height-16)/cellSize));
  drawGrid();
}

function hslAlpha(hsl,a){return hsl.replace('hsl(','hsla(').replace(')',`,${a})`)}

// ── Flow ghost ───────────────────────────────────────────────
// Direction characters and the funge delta each sets (matches the interpreter: h is +z, l is -z).
const _GHOST_DIR={62:[1,0,0],60:[-1,0,0],94:[0,-1,0],118:[0,1,0],104:[0,0,1],108:[0,0,-1]};   // > < ^ v h l
// Branches: the axis they act along and the sign of the NON-ZERO branch (_ and | send non-zero to -x / -y, m sends it to +z).
const _GHOST_IF={95:{ax:0,nz:-1},124:{ax:1,nz:-1},109:{ax:2,nz:1}};                              // _ | m
// Anything that redirects, branches or ends an IP stops a ray: > < ^ v h l | _ m w [ ] ? r @ q j x
const _GHOST_TERM=new Set([62,60,94,118,104,108,124,95,109,119,91,93,63,114,64,113,106,120]);
function drawFlowGhost(space,H){
  const A=viewAxes(),O=_anchor(),CELL=cellSize,rW=28,rH=16;
  const add=(p,d,n=1)=>[p[0]+d[0]*n,p[1]+d[1]*n,p[2]+d[2]*n];
  const get=p=>space.get(p[0],p[1],p[2]);
  const unit=(ax,sg)=>{const d=[0,0,0];d[ax]=sg;return d;};
  const inPlane=d=>d[A.s]===0;
  const cellCx=p=>({px:rW+(p[A.h]-O[A.h])*CELL+CELL/2,py:rH+(p[A.v]-O[A.v])*CELL+CELL/2});
  const seg=(p,q)=>{const{px:x1,py:y1}=cellCx(p),{px:x2,py:y2}=cellCx(q);return{x1,y1,x2,y2};};

  // Outbound trace: returns array of chains [ [seg,...], ... ]
  // Special cells:
  //   # — end chain on #, skip one cell, recurse (gap in line)
  //   ; — end chain on ;, scan invisibly to closing ;, recurse
  //   " — draw through everything until closing ", then recurse normally
  function traceRay(sp,d,maxSteps=200,depth=0){
    if(depth>50)return[];
    const segs=[];let cp=sp;
    for(let i=0;i<maxSteps;i++){
      const np=add(cp,d),nc=get(np);
      if(nc===35){
        // Draw to #, gap over skipped cell, recurse
        segs.push(seg(cp,np));
        const lp=add(np,d,2),lc=get(lp);
        if(_GHOST_TERM.has(lc)&&lc!==35)return segs.length?[segs]:[];
        const rest=traceRay(lp,d,maxSteps,depth+1);
        return segs.length?[segs,...rest]:rest;
      }
      if(nc===59){
        // Draw to ;, scan invisibly to closing ;, recurse
        segs.push(seg(cp,np));
        let tp=add(np,d);
        for(let j=0;j<maxSteps;j++){
          if(get(tp)===59){
            const rest=traceRay(add(tp,d),d,maxSteps,depth+1);
            return segs.length?[segs,...rest]:rest;
          }
          tp=add(tp,d);
        }
        return segs.length?[segs]:[];
      }
      if(nc===34){
        // Draw to opening ", then draw through string contents to closing ", then recurse normally
        segs.push(seg(cp,np));
        let tp=add(np,d);
        for(let j=0;j<maxSteps;j++){
          const sc=get(tp);
          segs.push(seg(add(tp,d,-1),tp));
          if(sc===34){
            const rest=traceRay(add(tp,d),d,maxSteps,depth+1);
            return segs.length?[segs,...rest]:rest;
          }
          tp=add(tp,d);
        }
        return segs.length?[segs]:[];
      }
      segs.push(seg(cp,np));
      cp=np;
      if(_GHOST_TERM.has(nc))break;
    }
    return segs.length?[segs]:[];
  }

  // Inbound trace: walks outward from the hovered cell (direction d) looking for things pointing at us.
  // ; toggles "tunnel mode" — inside a tunnel, directors are ignored (we're behind a ;).
  // " toggles "string mode" — inside a string, directors are also ignored.
  // # mid-path is drawn through (provenance tracing). Single # adjacent to us terminates.
  function traceIncoming(d,maxSteps=200){
    // d points away from us, so a cell that feeds us has to send the IP along -d
    const pointsAtUs=nc=>{
      const dv=_GHOST_DIR[nc];
      if(dv&&dv[0]===-d[0]&&dv[1]===-d[1]&&dv[2]===-d[2])return{kind:'cardinal'};
      const f=_GHOST_IF[nc];
      if(f&&d[f.ax]!==0)return{kind:'branch',nonzero:-d[f.ax]===f.nz};   // the branch that points back at us: non-zero or zero?
      return null;
    };
    // Single # immediately adjacent: IP skips us, no feed
    // ## immediately adjacent: cancels, IP lands on us, proceed
    if(get(add(H,d))===35){
      if(get(add(H,d,2))!==35)return null;
    }
    const segs=[];
    let cp=H;
    let tunneled=false; // inside ; ... ; section
    let stringed=false; // inside " ... " section
    for(let i=0;i<maxSteps;i++){
      const np=add(cp,d),nc=get(np);
      segs.push(seg(cp,np));
      cp=np;
      if(nc===59){tunneled=!tunneled;continue;}  // ; toggles tunnel mode
      if(nc===34){stringed=!stringed;continue;}  // " toggles string mode
      if(tunneled)continue;                       // inside tunnel: skip checks
      if(stringed)continue;                       // inside string: draw but skip checks
      const hit=pointsAtUs(nc);
      if(hit)return{chains:[segs],hit};
      if(_GHOST_TERM.has(nc))break;
    }
    return null;
  }

  // Draws an array of chains — each as a separate continuous polyline.
  function drawTrace(chains,dashed,alpha){
    if(!chains.length)return;
    ctx.save();
    ctx.globalAlpha=alpha;
    ctx.lineWidth=2;
    ctx.lineCap='round';
    if(dashed)ctx.setLineDash([4,5]);else ctx.setLineDash([]);
    for(const segs of chains){
      if(!segs.length)continue;
      ctx.beginPath();
      ctx.moveTo(segs[0].x1,segs[0].y1);
      segs.forEach(s=>ctx.lineTo(s.x2,s.y2));
      ctx.stroke();
    }
    ctx.restore();
  }

  const GHOST_COLOR='rgba(255,200,80,1)';
  const SOLID_COLOR='rgba(100,220,255,1)';   // non-zero branch
  const DASH_COLOR ='rgba(255,120,120,1)';   // zero branch

  // A path that leaves the slice can't be drawn on it, so it ends in a ring on the cell, labelled with the axis it leaves along
  // (+Z, ±Y ...). Only axes this fungeoid has are offered.
  const leaves=[];
  const out=(d,color,dashed,alpha)=>{
    if(inPlane(d)){ctx.strokeStyle=color;drawTrace(traceRay(H,d),dashed,alpha);}
    else{const ax=d.findIndex(v=>v!==0);if(ax<fungeDims)leaves.push({ax,sg:d[ax],color,dashed,alpha});}
  };

  // ── Outgoing traces ──────────────────────────────────────────
  const code=get(H);
  const dir=_GHOST_DIR[code],br=_GHOST_IF[code];
  if(dir)out(dir,GHOST_COLOR,false,0.55);                                       // > < ^ v h l
  else if(br){                                                                  // _ | m
    out(unit(br.ax,br.nz),SOLID_COLOR,false,0.65);                              // non-zero
    out(unit(br.ax,-br.nz),DASH_COLOR,true,0.65);                               // zero
  }
  else if(code===119){                                                          // w turns in the funge xy plane
    for(const d of[[1,0,0],[-1,0,0],[0,-1,0],[0,1,0]])out(d,GHOST_COLOR,false,0.4);
  }
  if(leaves.length){
    const{px,py}=cellCx(H),both=leaves.some(a=>leaves.some(b=>b.ax===a.ax&&b.sg!==a.sg));
    const labels=[...new Set(leaves.map(l=>both&&leaves.filter(m=>m.ax===l.ax).length>1?'±'+AXIS_NAMES[l.ax]:(l.sg>0?'+':'−')+AXIS_NAMES[l.ax]))];
    ctx.save();
    ctx.globalAlpha=leaves[0].alpha;ctx.strokeStyle=leaves[0].color;ctx.fillStyle=leaves[0].color;ctx.lineWidth=2;
    ctx.setLineDash(leaves[0].dashed?[3,3]:[]);
    ctx.beginPath();ctx.arc(px,py,CELL*0.44,0,Math.PI*2);ctx.stroke();
    ctx.setLineDash([]);
    ctx.font=`bold ${Math.max(8,Math.round(CELL*0.3))}px monospace`;ctx.textAlign='center';
    ctx.fillText(labels.join(' '),px,py+CELL*0.5+Math.max(8,Math.round(CELL*0.3)));
    ctx.restore();
  }

  // ── Incoming traces: look outward along the four in-plane directions ───
  for(const d of[unit(A.h,1),unit(A.h,-1),unit(A.v,1),unit(A.v,-1)]){
    const result=traceIncoming(d);
    if(!result)continue;
    const{chains,hit}=result;
    if(hit.kind==='cardinal'){
      ctx.strokeStyle=GHOST_COLOR;
      drawTrace(chains,true,0.45);
    }
    else{
      ctx.strokeStyle=hit.nonzero?SOLID_COLOR:DASH_COLOR;
      drawTrace(chains,true,0.55);
    }
  }
}

function drawGrid(){
  const CELL=cellSize;
  const space=appMode==='run'&&interp?interp.space:editSpace;
  const ips=appMode==='run'&&interp?interp.ips:[];
  const W=canvas.width,H=canvas.height;
  ctx.fillStyle=TC.bg;ctx.fillRect(0,0,W,H);
  const ipAt=new Map();for(const ip of ips)ipAt.set(`${ip.x}|${ip.y}|${ip.z}`,ip);
  const rW=28,rH=16;
  const rulerFs=Math.max(7,Math.round(CELL*0.45));
  const cellFs=Math.max(8,Math.round(CELL*0.58));
  // Axis labels depend on which plane is being viewed:
  //   XY: horizontal=X, vertical=Y
  //   XZ: horizontal=X, vertical=Z
  //   YZ: horizontal=Y, vertical=Z
  const _a=viewAxes(),_o=_anchor();
  const _axisH = AXIS_NAMES[_a.h];
  const _axisV = AXIS_NAMES[_a.v];

  ctx.font=`${rulerFs}px monospace`;
  for(let c=0;c<cols;c++){const wl=_o[_a.h]+c;if(wl%5===0){ctx.fillStyle=wl%10===0?TC.rulerMaj:TC.rulerMin;ctx.textAlign='center';ctx.fillText(String(wl),rW+c*CELL+CELL/2,12);}}
  for(let r=0;r<rows;r++){const wl=_o[_a.v]+r;if(wl%5===0){ctx.fillStyle=wl%10===0?TC.rulerMaj:TC.rulerMin;ctx.textAlign='right';ctx.fillText(String(wl),rW-3,rH+r*CELL+CELL/2+4);}}

  // Axis name labels sit in the blank corner cell (top-left, rW x rH pixels)
  ctx.fillStyle=TC.rulerMaj;
  ctx.textAlign='center'; ctx.fillText(_axisH, rW/2+2, 12);   // e.g. "X" above horizontal ruler
  ctx.textAlign='right';  ctx.fillText(_axisV, rW-3, rH/2+4); // e.g. "Y" left of vertical ruler
  // Area notes: per frame, the cells of each chunk that fall inside the window (plus a one-cell margin, so the
  // outline knows a chunk carries on past the edge). The size is bounded by the window, not by the chunk.
  const areaNotes=[];
  if(annotations.size){
    const p0=viewCoords(-1,-1),p1=viewCoords(cols,rows);
    const lo=[Math.min(p0.x,p1.x),Math.min(p0.y,p1.y),Math.min(p0.z,p1.z)],hi=[Math.max(p0.x,p1.x),Math.max(p0.y,p1.y),Math.max(p0.z,p1.z)];
    for(const a of annotations.values()){
      if(!a.area)continue;
      let set=null;
      for(const[rx,ry,rz,rw,rh] of a.area){
        if(rz<lo[2]||rz>hi[2])continue;
        const x0=Math.max(rx,lo[0]),x1=Math.min(rx+rw-1,hi[0]),y0=Math.max(ry,lo[1]),y1=Math.min(ry+rh-1,hi[1]);
        if(x0>x1||y0>y1)continue;
        if(!set)set=new Set();
        for(let yy=y0;yy<=y1;yy++)for(let xx=x0;xx<=x1;xx++)set.add(`${xx},${yy},${rz}`);
      }
      if(set)areaNotes.push({set,color:a.color});
    }
  }
  ctx.font=`${cellFs}px monospace`;ctx.textAlign='center';
  for(let r=0;r<rows;r++){
    for(let c=0;c<cols;c++){
      const {x,y,z}=viewCoords(c,r);        // real funge coords for ipAt, sel, cursor
      // Cells this fungeoid doesn't have (every row but y=0 in Unefunge) are left blank and can't be edited
      if(fungeDims<2&&y!==0)continue;
      const ip=ipAt.get(`${x}|${y}|${z}`);
      const code=space.get(x,y,z);
      const isSel=selSet.has(`${x},${y},${z}`);
      const isCur=cursorX===x&&cursorY===y&&cursorZ===z;
      const px=rW+c*CELL,py=rH+r*CELL;
      const sx=isCur?shakeOffset.x:0,sy=isCur?shakeOffset.y:0;
      let bg=TC.cellEmpty;if(code!==32)bg=TC.cellFilled;if(ip)bg=hslAlpha(ip.color,0.14);if(isSel)bg=TC.selBg;if(isCur)bg=TC.cursorBg;
      // Find highlight
      const isFindMatch=findChar!==null&&code===findChar;
      if(isFindMatch)bg='rgba(255,220,0,0.22)';
      // | _ m whose axis differs from what the glyph shows in this view: inverted tile (theme text colour as background)
      const hl=code!==32&&branchDiffers(code);
      if(hl)bg=TC.cellText;
      ctx.fillStyle=bg;ctx.fillRect(px+sx,py+sy,CELL,CELL);
      ctx.strokeStyle=isCur?TC.cursorBorder:isSel?TC.selBorder:isFindMatch?'rgba(255,200,0,0.8)':ip?hslAlpha(ip.color,0.4):TC.cellBorder;
      ctx.lineWidth=isFindMatch?1.5:(hl&&(isCur||isSel))?2:1;ctx.strokeRect(px+sx+.5,py+sy+.5,CELL-1,CELL-1);ctx.lineWidth=1;
      if(code!==32){const dc=viewRemapChar(code);const ch=dc>=33&&dc<127?String.fromCharCode(dc):'·';ctx.fillStyle=hl?TC.bg:ip?ip.color:(code>127||code<32)?TC.cellSpecial:TC.cellText;ctx.fillText(ch,px+sx+CELL/2,py+sy+CELL/2+4);}
      if(ip){ctx.fillStyle=ip.color;ctx.beginPath();ctx.arc(px+sx+CELL-4,py+sy+4,2.5,0,Math.PI*2);ctx.fill();}
      // Breakpoint marker
      const hasBp=breakpoints.some(bp=>bp.x===x&&bp.y===y&&bp.z===z&&bp.enabled);
      if(hasBp){ctx.fillStyle='rgba(255,60,60,0.85)';ctx.beginPath();ctx.arc(px+sx+5,py+sy+CELL-5,3.5,0,Math.PI*2);ctx.fill();}
      // Blueprint Sensitive cell: green outline (dashed for an initial value). See the code map in app-state.js.
      const bsr=cellFlags.size?cellFlags.get(`${x},${y},${z}`):undefined;
      if(bsr){
        if(bsr==='init'){ctx.fillStyle='rgba(60,200,90,0.16)';ctx.fillRect(px+sx+1,py+sy+1,CELL-2,CELL-2);ctx.setLineDash([3,2]);}
        ctx.strokeStyle='rgba(60,210,100,0.95)';ctx.lineWidth=2;ctx.strokeRect(px+sx+1.5,py+sy+1.5,CELL-3,CELL-3);ctx.lineWidth=1;ctx.setLineDash([]);
      }
      const hasNote=annotations.has(`${x},${y},${z}`);
      if(hasNote){const nc=annotations.get(`${x},${y},${z}`).color;ctx.fillStyle=nc;ctx.beginPath();ctx.moveTo(px+sx+CELL-6,py+sy+1);ctx.lineTo(px+sx+CELL-1,py+sy+1);ctx.lineTo(px+sx+CELL-1,py+sy+6);ctx.closePath();ctx.fill();}
      // Current find match indicator
      if(isFindMatch&&findMatches.length>0&&findMatches[findIdx]===`${x},${y},${z}`){
        ctx.strokeStyle='rgba(255,180,0,1)';ctx.lineWidth=2;ctx.strokeRect(px+sx+1,py+sy+1,CELL-2,CELL-2);ctx.lineWidth=1;
      }
    }
  }
  // ── Note areas: a light outline round the outer edge of each chunk ──
  // Drawn after the cells, centred on the grid lines, as one path per note so crossings don't double up.
  if(areaNotes.length){
    ctx.save();
    ctx.globalAlpha=NOTE_EDGE_ALPHA;ctx.lineWidth=NOTE_EDGE_PX;ctx.lineCap='square';
    for(const an of areaNotes){
      ctx.strokeStyle=an.color;ctx.beginPath();
      for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
        const p=viewCoords(c,r);
        if(!an.set.has(`${p.x},${p.y},${p.z}`))continue;
        const inSet=(dc,dr)=>{const q=viewCoords(c+dc,r+dr);return an.set.has(`${q.x},${q.y},${q.z}`);};
        const px=rW+c*CELL,py=rH+r*CELL;
        if(!inSet(0,-1)){ctx.moveTo(px,py);ctx.lineTo(px+CELL,py);}
        if(!inSet(0,1)){ctx.moveTo(px,py+CELL);ctx.lineTo(px+CELL,py+CELL);}
        if(!inSet(-1,0)){ctx.moveTo(px,py);ctx.lineTo(px,py+CELL);}
        if(!inSet(1,0)){ctx.moveTo(px+CELL,py);ctx.lineTo(px+CELL,py+CELL);}
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  // ── Hotpath heatmap overlay ───────────────────────────────
  if(showHotpath&&appMode==='run'&&interp&&interp.heatmap.size){
    let maxVisits=0;
    interp.heatmap.forEach(ipMap=>ipMap.forEach(v=>{if(v>maxVisits)maxVisits=v;}));
    const logMax=Math.log1p(maxVisits);
    const allIps=[...interp.ips,...interp.deadIps];
    for(let r=0;r<rows;r++){for(let c=0;c<cols;c++){
      const {x,y,z}=viewCoords(c,r);
      const ipMap=interp.heatmap.get(`${x}|${y}|${z}`);
      if(!ipMap||!ipMap.size)continue;
      const px=rW+c*CELL,py=rH+r*CELL;
      if(hotpathIpColor){
        ipMap.forEach((visits,ipId)=>{
          const alpha=Math.min(0.45,0.04+0.41*(Math.log1p(visits)/logMax));
          const ip=allIps.find(i=>i.id===ipId);
          const h=ip?ip.hue:20;
          ctx.fillStyle=`hsla(${h},70%,55%,${alpha.toFixed(3)})`;
          ctx.fillRect(px,py,CELL,CELL);
        });
      }else{
        const total=[...ipMap.values()].reduce((s,v)=>s+v,0);
        const alpha=Math.min(0.45,0.04+0.41*(Math.log1p(total)/logMax));
        ctx.fillStyle=`rgba(255,80,20,${alpha.toFixed(3)})`;
        ctx.fillRect(px,py,CELL,CELL);
      }
    }}
  }
  // ── p/g flash overlay ────────────────────────────────────
  if(showPgFlash&&appMode==='run'&&interp&&interp.pgFlash.length){
    interp.pgFlash.forEach(f=>{
      const sc=screenFromFunge(f.x,f.y,f.z);
      if(!sc)return;
      const{c,r}=sc;
      const px=rW+c*CELL,py=rH+r*CELL;
      const alpha=(f.ttl/8)*0.7;
      ctx.fillStyle=f.type==='p'?`rgba(100,200,255,${alpha})`:`rgba(255,220,50,${alpha})`;
      ctx.fillRect(px,py,CELL,CELL);
      ctx.strokeStyle=f.type==='p'?`rgba(100,200,255,${alpha+0.2})`:`rgba(255,220,50,${alpha+0.2})`;
      ctx.lineWidth=1.5;ctx.strokeRect(px+1,py+1,CELL-2,CELL-2);ctx.lineWidth=1;
    });
  }
// ── Flow ghost overlay ──────────────────────────────────────
  // Works in every view: the paths are worked out in funge coordinates from what the stored characters do (not from how the
  // display remap draws them) and then drawn on the cells of the current slice.
  if(showFlowGhost&&appMode==='edit'&&_hoverCell){
    const H=[_hoverCell.x,_hoverCell.y,_hoverCell.z],A=viewAxes();
    if(H[A.s]===_anchor()[A.s])drawFlowGhost(space,H);
  }
  drawPointerCrosshair();
}
// ── Context menu ─────────────────────────────────────────────────
const ctxMenu = document.getElementById('ctxmenu');
let _ctxCell = null; // {x,y,z} of the cell that was right-clicked

function showCtxMenu(e) {
  const {cx, cy, cz} = canvasCell(e);
  if (cx === null) return;
  _ctxCell = {x: cx, y: cy, z: cz};
  // Capture the cell now: ctxItem's onclick calls hideCtxMenu() (which nulls _ctxCell) before the item's fn runs.
  const cell = _ctxCell;
  ctxMenu.innerHTML = '<div style="padding:2px 10px;color:var(--text-muted);font-size:0.78em">'+fmtCoord(cx,cy,cz)+'</div><hr style="border-color:var(--border);margin:3px 0">';
  // items  go here
  ctxItem('Add/Edit Note  Ctrl+M', () => openNoteEditor(cell.x, cell.y, cell.z));
  ctxItem('Toggle Breakpoint  Ctrl+B', () => toggleBreakpoint(cell.x, cell.y, cell.z));
  ctxItem('Edit Breakpoint  Ctrl+⇧B', () => {
    const bp=breakpoints.find(b=>b.x===cell.x&&b.y===cell.y&&b.z===cell.z);
    if(bp)openBpConfig(bp);
  });
  // Blueprint Sensitive: with the cell inside a multi-cell selection, the choice applies to the whole selection.
  {
    const key=`${cell.x},${cell.y},${cell.z}`,keys=(selSet.size>1&&selSet.has(key))?[...selSet]:[key];
    const rule=cellFlags.get(key),suffix=keys.length>1?`  (${keys.length} cells)`:'';
    const setRule=r=>{for(const k of keys){if(r)cellFlags.set(k,r);else cellFlags.delete(k);}refresh();};
    ctxItem((rule?'☑ ':'☐ ')+'Blueprint Sensitive'+suffix,()=>setRule(rule?null:'both'));
    if(rule)for(const r of ['both','mirror','init'])ctxItem('      '+(rule===r?'● ':'○ ')+BS_RULE_TEXT[r],()=>setRule(r));
  }
  if(selSet.size>1){
    ctxMenu.appendChild(Object.assign(document.createElement('hr'),{style:'border-color:var(--border);margin:3px 0'}));
    ctxItem('Copy Selection  Ctrl+C',()=>copySelection());
    ctxItem('Cut Selection  Ctrl+X',()=>cutSelection());
    ctxItem('Delete Selection  Del',()=>deleteSelection());
    ctxItem('Delete + Metadata  Shift+Del',()=>eraseSelection());
  }
  if(_clipboard){
    ctxMenu.appendChild(Object.assign(document.createElement('hr'),{style:'border-color:var(--border);margin:3px 0'}));
    ctxItem('Paste  Ctrl+V',()=>pasteLastBlueprint());
  }
  ctxMenu.style.display = 'block';
  // keep menu inside window
  const mw = 160, mh = ctxMenu.offsetHeight;
  ctxMenu.style.left = Math.min(e.clientX, window.innerWidth  - mw) + 'px';
  ctxMenu.style.top  = Math.min(e.clientY, window.innerHeight - mh) + 'px';
  e.preventDefault();
}

function hideCtxMenu() {
  ctxMenu.style.display = 'none';
  _ctxCell = null;
}

// helper to add an item
function ctxItem(label, fn, danger=false) {
  const d = document.createElement('div');
  d.style.cssText = 'padding:4px 14px;cursor:pointer;color:'+(danger?'var(--danger-text)':'var(--text)')+';white-space:nowrap';
  d.textContent = label;
  d.onmouseenter = () => d.style.background = 'var(--btn-hover)';
  d.onmouseleave = () => d.style.background = '';
  d.onclick = () => { hideCtxMenu(); fn(); };
  ctxMenu.appendChild(d);
}

canvas.addEventListener('contextmenu', showCtxMenu);
document.addEventListener('mousedown', e => {
  if (!ctxMenu.contains(e.target)) hideCtxMenu();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') hideCtxMenu();
});

/* canvas input */
let dragAnchor=null;
canvas.addEventListener('mousedown',e=>{
  if(e.button!==0)return;const{cx,cy,cz,c,r}=canvasCell(e);if(cx==null)return;
  if(e.ctrlKey||e.metaKey||e.shiftKey){const k=`${cx},${cy},${cz}`;if(selSet.has(k))selSet.delete(k);else selSet.add(k);refresh();}
  else if(appMode==='edit'){
    _flushBurst();if(!e.shiftKey)selSet=new Set();cursorX=cx;cursorY=cy;cursorZ=cz;dragAnchor={x:cx,y:cy,z:cz};canvas.focus();
    // Only scroll to follow cursor if click is in the safe interior (not in the edge-pan border)
    const inBorder=c<EDGE_PAD||c>cols-1-EDGE_PAD||r<EDGE_PAD||r>rows-1-EDGE_PAD;
    if(!inBorder)followCursor();
    refresh();
  }
});
canvas.addEventListener('mousemove',e=>{
  if(!dragAnchor||!(e.buttons&1))return;const{cx,cy,cz}=canvasCell(e);if(cx==null)return;
  // A rectangle in the view's plane, in the slice the drag started in
  const a=viewAxes(),A=[dragAnchor.x,dragAnchor.y,dragAnchor.z],B=[cx,cy,cz],sl=A[a.s];
  const h0=Math.min(A[a.h],B[a.h]),h1=Math.max(A[a.h],B[a.h]),v0=Math.min(A[a.v],B[a.v]),v1=Math.max(A[a.v],B[a.v]);
  // Remove only cells from THIS slice that were in the previous drag, then re-add current rect
  for(const k of [...selSet])if(Number(k.split(',')[a.s])===sl)selSet.delete(k);
  for(let v=v0;v<=v1;v++)for(let h=h0;h<=h1;h++){const p=[0,0,0];p[a.h]=h;p[a.v]=v;p[a.s]=sl;selSet.add(p.join(','));}
  refresh();
});
canvas.addEventListener('mouseup',()=>dragAnchor=null);
// Double-click: centre viewport on that cell
canvas.addEventListener('dblclick',e=>{
  const{cx,cy,cz}=canvasCell(e);if(cx==null)return;
  centerOn(cx,cy,cz);
  refresh();
});
canvas.addEventListener('click',()=>{
  _gridFocused=true;canvas.focus();
  if(document.getElementById('chkPointerLock')?.checked)canvas.requestPointerLock();
});
canvas.addEventListener('blur',()=>{_gridFocused=false;});
// ── Pointer lock + custom cursor ─────────────────────────

document.addEventListener('pointerlockchange', () => {
  if(document.pointerLockElement === canvas) {
    canvas.style.cursor = 'none';
  } else {
    canvas.style.cursor = '';
    // reset to center so it doesn't jump on re-lock
    _plX = canvas.width/2;
    _plY = canvas.height/2;
  }
  drawGrid(); // show / clear the crosshair
});
// Coalesce crosshair redraws to one per animation frame.
let _plRedrawQueued=false;
function _schedulePointerRedraw(){
  if(_plRedrawQueued)return;_plRedrawQueued=true;
  requestAnimationFrame(()=>{_plRedrawQueued=false;if(document.pointerLockElement===canvas)drawGrid();});
}

// Tooltip for non-printing characters + annotation notes (after NOTE_HOVER_MS of hover) + flow ghost hover tracking
const _tt=document.getElementById('celltooltip');
function _resetNoteHover(){clearTimeout(_noteTimer);_noteTimer=null;_hoverKey=null;_noteReady=false;}
// Recomputes the tooltip for whichever cell is under _mouseClient. Called from mousemove AND from the 2s
// note timer; the timer is what lets a motionless mouse get the note, since mousemove stops firing.
// A note covering a chunk answers for every cell of it, and moving around inside the chunk keeps its tooltip up.
function _updateCellTip(){
  const{cx,cy,cz}=canvasCell({clientX:_mouseClient.x,clientY:_mouseClient.y});
  if(cx==null){_tt.style.display='none';_resetNoteHover();return;}
  const S=appMode==='run'&&interp?interp.space:editSpace;
  const c=S.get(cx,cy,cz);
  const key=`${cx},${cy},${cz}`;
  const hit=noteAt(cx,cy,cz),annot=hit&&hit.a,nkey=hit&&hit.key;
  // Restart the clock whenever the hovered note changes or its note has gone away
  if(nkey!==_hoverKey||!annot){
    _resetNoteHover();
    if(annot){_hoverKey=nkey;_noteTimer=setTimeout(()=>{_noteTimer=null;_noteReady=true;_updateCellTip();},NOTE_HOVER_MS);}
  }
  if(annot&&_noteReady){
    // Notes are free text (often multi-line): keep newlines, wrap at a max width. The #celltooltip
    // markup is white-space:nowrap, which suits the short control-char info but not notes.
    _tt.textContent=annot.note;
    _tt.style.borderLeft=`3px solid ${annot.color}`;
    _tt.style.whiteSpace='pre-wrap';_tt.style.maxWidth='320px';_tt.style.overflowWrap='anywhere';
  }else if(c!==32&&(c<32||c===127||c>127)){
    const name=c<32?` ${CTRL_NAMES[c]}`:c===127?' DEL':c>127?` (ext)`:'';
    _tt.textContent=`(${fmtCoord(cx,cy,cz)}) #${c}${name}`;
    _tt.style.borderLeft='';
    _tt.style.whiteSpace='nowrap';_tt.style.maxWidth='';
  }else{_tt.style.display='none';return;}
  _tt.style.display='block';
  // Park at 0,0 first so a stale position can't squeeze the box's shrink-to-fit width, then measure and
  // place it beside the pointer: flipped to the pointer's left / clamped upward if it would leave the window.
  _tt.style.left='0px';_tt.style.top='0px';
  const tw=_tt.offsetWidth,th=_tt.offsetHeight,mx=_mouseClient.x,my=_mouseClient.y;
  _tt.style.left=(mx+14+tw>innerWidth-4?Math.max(4,mx-14-tw):mx+14)+'px';
  _tt.style.top=Math.max(4,Math.min(my-8,innerHeight-4-th))+'px';
}
canvas.addEventListener('mousemove',e=>{
  const r=canvas.getBoundingClientRect();
  if(document.pointerLockElement===canvas){
    // Locked: integrate the movement deltas (viewport px, so divide by uiScale to get canvas px) into a virtual cursor.
    _plX=Math.max(0,Math.min(canvas.width,_plX+e.movementX/uiScale));
    _plY=Math.max(0,Math.min(canvas.height,_plY+e.movementY/uiScale));
    _mouseClient={x:r.left+_plX*uiScale,y:r.top+_plY*uiScale};
    _schedulePointerRedraw();
  }else{
    _plX=(e.clientX-r.left)/uiScale;
    _plY=(e.clientY-r.top)/uiScale;
    _mouseClient={x:e.clientX,y:e.clientY};
  }
  const{cx,cy,cz}=canvasCell(e);
  if(cx==null){_updateCellTip();if(_hoverCell){_hoverCell=null;if(showFlowGhost)drawGrid();}return;}
  // Update hover cell for flow ghost (funge coordinates, any view)
  if(showFlowGhost&&appMode==='edit'){
    const prev=_hoverCell;
    _hoverCell={x:cx,y:cy,z:cz};
    if(!prev||prev.x!==cx||prev.y!==cy||prev.z!==cz)drawGrid();
  }
  _updateCellTip();
});
canvas.addEventListener('mouseleave',()=>{_tt.style.display='none';_resetNoteHover();if(_hoverCell){_hoverCell=null;if(showFlowGhost)drawGrid();}});
document.addEventListener('keydown',e=>{
  if(!_gridFocused)return;
  e.preventDefault();
  e.stopPropagation();
  if(appMode!=='edit'||cursorX===null)return;
  if(e.ctrlKey&&e.key==='Escape'){_gridFocused=false;canvas.blur();return;}
  if(e.ctrlKey||e.metaKey){
    // Undo/redo are performed by the global Ctrl+Z/Y handler in ui.js. Doing it here as well ran it twice per keypress.
    if((e.key==='z'&&!e.shiftKey)||e.key==='y'||e.key==='Z')return;
    if(e.key==='c'){copySelection();e.preventDefault();return;}
    if(e.key==='x'){cutSelection();e.preventDefault();return;}
    if(e.key==='v'){pasteLastBlueprint();e.preventDefault();return;}
    if(e.key==='f'||e.key==='F'){openFindBar();e.preventDefault();return;}
    if((e.key==='b'||e.key==='B')&&!e.shiftKey){if(cursorX!==null)toggleBreakpoint(cursorX,cursorY,cursorZ);e.preventDefault();return;}
    if((e.key==='b'||e.key==='B')&&e.shiftKey){if(cursorX!==null){const bp=breakpoints.find(b=>b.x===cursorX&&b.y===cursorY&&b.z===cursorZ);if(bp)openBpConfig(bp);}e.preventDefault();return;}
    if(e.key==='m'||e.key==='M'){if(cursorX!==null)openNoteEditor(cursorX,cursorY,cursorZ);e.preventDefault();return;}
  }
  const x=cursorX,y=cursorY,z=cursorZ;
  switch(e.key){
    case 'Escape':_flushBurst();cursorX=null;break;
    case 'ArrowRight':cursorStep(1,0,0);break;case 'ArrowLeft':cursorStep(-1,0,0);break;
    case 'ArrowDown':cursorStep(0,1,0);break;case 'ArrowUp':cursorStep(0,-1,0);break;
    case 'PageUp':stepSlice(1);break;
    case 'PageDown':stepSlice(-1);break;
    case 'Delete':if(e.shiftKey){if(negSpace||selSet.size||(x>=0&&y>=0&&z>=0)){eraseSelection();cursorX+=wDir.dx;cursorY+=wDir.dy;cursorZ+=wDir.dz;}break;}if(selSet.size){deleteSelection();break;}if(negSpace||(x>=0&&y>=0&&z>=0))undoableSet(x,y,z,32,false);cursorX+=wDir.dx;cursorY+=wDir.dy;cursorZ+=wDir.dz;break;
    case 'Backspace':if(negSpace||(x>=0&&y>=0&&z>=0))undoableSet(x,y,z,32,false);cursorX-=wDir.dx;cursorY-=wDir.dy;cursorZ-=wDir.dz;break;
    default:
      if(e.key.length===1){
        if(negSpace||(x>=0&&y>=0&&z>=0)){
          const code=e.key.charCodeAt(0);
          const wasAlready=editSpace.get(x,y,z)===code;
          undoableSet(x,y,z,code,true);
          if(autoDir){
            if(code===34&&!wasAlready){autoDirStringPaused=!autoDirStringPaused;renderWriteDirs();}
            else if(code===39&&!autoDirStringPaused){autoDirSkipNext=true;renderWriteDirs();}
            else if(!autoDirStringPaused){
              if(autoDirSkipNext){autoDirSkipNext=false;renderWriteDirs();}
              else if(AUTO_DIR_MAP[code]){wDir=_autoDirVec(AUTO_DIR_MAP[code])||wDir;renderWriteDirs();}
            }
          }
        }
        cursorX+=wDir.dx;cursorY+=wDir.dy;cursorZ+=wDir.dz;
      }
  }
  clampCursorDims();
  let hw=false;
  if(!negSpace){
    if(cursorX<0){cursorX=0;hw=true;}
    if(cursorY<0){cursorY=0;hw=true;}
    if(cursorZ<0){cursorZ=0;hw=true;}
  }
  if(hw)triggerShake();
  followCursor();refresh();
});
function canvasCell(e){const r=canvas.getBoundingClientRect();
  // Under pointer lock the OS pointer is frozen (clientX/Y never change), so read the virtual cursor instead.
  const locked=document.pointerLockElement===canvas;
  const mx=(locked?_plX:(e.clientX-r.left)/uiScale)-28,my=(locked?_plY:(e.clientY-r.top)/uiScale)-16;
  const none={cx:null,cy:null,cz:null,c:null,r:null};
  if(mx<0||my<0)return none;
  // c,r = screen column/row; cx,cy,cz = the FUNGE cell shown there (everything the editor stores is keyed by funge coords)
  const c=Math.floor(mx/cellSize),rr=Math.floor(my/cellSize),f=viewCoords(c,rr);
  if((fungeDims<2&&f.y!==0)||(fungeDims<3&&f.z!==0))return none;   // not a cell of this fungeoid
  return{cx:f.x,cy:f.y,cz:f.z,c,r:rr};
}
function pasteCharAtCursor(code){
  if(appMode!=='edit')return;
  const x=cursorX!==null?cursorX:vx,y=cursorY!==null?cursorY:vy,z=cursorZ!==null?cursorZ:vz;
  if(negSpace||(x>=0&&y>=0&&z>=0))undoableSet(x,y,z,code,false);
  if(cursorX!==null){
    cursorX+=wDir.dx;cursorY+=wDir.dy;cursorZ+=wDir.dz;clampCursorDims();
    if(!negSpace){if(cursorX<0)cursorX=0;if(cursorY<0)cursorY=0;if(cursorZ<0)cursorZ=0;}
    followCursor();
  }
  refresh();
}
// ── Custom cursor (pointer-lock crosshair) ───────────────────
// Drawn at the end of drawGrid(), and only while the pointer is actually locked (otherwise the OS cursor is visible).
function drawPointerCrosshair(){
  if(document.pointerLockElement === canvas) {
    const cx = _plX, cy = _plY;
    const isRun = appMode === 'run';
    const color = isRun ? TC.accent || '#4488ff' : '#ffffff';
    const size = 12;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.85;
    // crosshair lines
    ctx.beginPath();
    ctx.moveTo(cx - size, cy); ctx.lineTo(cx - 3, cy);
    ctx.moveTo(cx + 3,    cy); ctx.lineTo(cx + size, cy);
    ctx.moveTo(cx, cy - size); ctx.lineTo(cx, cy - 3);
    ctx.moveTo(cx, cy + 3);    ctx.lineTo(cx, cy + size);
    ctx.stroke();
    // center dot
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, 1.5, 0, Math.PI*2);
    ctx.fill();
    // edit mode: small square bracket corners
    if(!isRun) {
      const b = 5;
      ctx.beginPath();
      ctx.moveTo(cx-size, cy-b); ctx.lineTo(cx-size, cy-size); ctx.lineTo(cx-b, cy-size);
      ctx.moveTo(cx+b, cy-size); ctx.lineTo(cx+size, cy-size); ctx.lineTo(cx+size, cy-b);
      ctx.moveTo(cx-size, cy+b); ctx.lineTo(cx-size, cy+size); ctx.lineTo(cx-b, cy+size);
      ctx.moveTo(cx+b, cy+size); ctx.lineTo(cx+size, cy+size); ctx.lineTo(cx+size, cy+b);
      ctx.stroke();
    }
    ctx.restore();
  }
}
