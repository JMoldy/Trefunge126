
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
  const _axisH = viewMode==='yz' ? 'Y' : 'X';
  const _axisV = viewMode==='xy' ? 'Y' : 'Z';

  ctx.font=`${rulerFs}px monospace`;
  for(let c=0;c<cols;c++){const wx=viewCoords(c,0).x;const wl=viewMode==='yz'?viewCoords(c,0).y:wx;if(wl%5===0){ctx.fillStyle=wl%10===0?TC.rulerMaj:TC.rulerMin;ctx.textAlign='center';ctx.fillText(String(wl),rW+c*CELL+CELL/2,12);}}
  for(let r=0;r<rows;r++){const wl=viewMode==='xy'?viewCoords(0,r).y:viewCoords(0,r).z;if(wl%5===0){ctx.fillStyle=wl%10===0?TC.rulerMaj:TC.rulerMin;ctx.textAlign='right';ctx.fillText(String(wl),rW-3,rH+r*CELL+CELL/2+4);}}

  // Axis name labels sit in the blank corner cell (top-left, rW x rH pixels)
  ctx.fillStyle=TC.rulerMaj;
  ctx.textAlign='center'; ctx.fillText(_axisH, rW/2+2, 12);   // e.g. "X" above horizontal ruler
  ctx.textAlign='right';  ctx.fillText(_axisV, rW-3, rH/2+4); // e.g. "Y" left of vertical ruler
  ctx.font=`${cellFs}px monospace`;ctx.textAlign='center';
  for(let r=0;r<rows;r++){
    for(let c=0;c<cols;c++){
      const {x,y,z}=viewCoords(c,r);        // real funge coords for ipAt, sel, cursor
      const ip=ipAt.get(`${x}|${y}|${z}`);
      const code=viewGet(vx+c,vy+r,vz);     // screen coords — viewGet remaps internally
      const isSel=selSet.has(`${x},${y},${z}`);
      const isCur=cursorX===x&&cursorY===y&&cursorZ===z;
      const px=rW+c*CELL,py=rH+r*CELL;
      const sx=isCur?shakeOffset.x:0,sy=isCur?shakeOffset.y:0;
      let bg=TC.cellEmpty;if(code!==32)bg=TC.cellFilled;if(ip)bg=hslAlpha(ip.color,0.14);if(isSel)bg=TC.selBg;if(isCur)bg=TC.cursorBg;
      // Find highlight
      const isFindMatch=findChar!==null&&code===findChar;
      if(isFindMatch)bg='rgba(255,220,0,0.22)';
      ctx.fillStyle=bg;ctx.fillRect(px+sx,py+sy,CELL,CELL);
      ctx.strokeStyle=isCur?TC.cursorBorder:isSel?TC.selBorder:isFindMatch?'rgba(255,200,0,0.8)':ip?hslAlpha(ip.color,0.4):TC.cellBorder;
      ctx.lineWidth=isFindMatch?1.5:1;ctx.strokeRect(px+sx+.5,py+sy+.5,CELL-1,CELL-1);ctx.lineWidth=1;
      if(code!==32){const dc=viewRemapChar(code);const ch=dc>=33&&dc<127?String.fromCharCode(dc):'·';ctx.fillStyle=ip?ip.color:(code>127||code<32)?TC.cellSpecial:TC.cellText;ctx.fillText(ch,px+sx+CELL/2,py+sy+CELL/2+4);}
      if(ip){ctx.fillStyle=ip.color;ctx.beginPath();ctx.arc(px+sx+CELL-4,py+sy+4,2.5,0,Math.PI*2);ctx.fill();}
      // Breakpoint marker
      const hasBp=breakpoints.some(bp=>bp.x===x&&bp.y===y&&bp.z===z&&bp.enabled);
      if(hasBp){ctx.fillStyle='rgba(255,60,60,0.85)';ctx.beginPath();ctx.arc(px+sx+5,py+sy+CELL-5,3.5,0,Math.PI*2);ctx.fill();}
      const hasNote=annotations.has(`${x},${y},${z}`);
      if(hasNote){const nc=annotations.get(`${x},${y},${z}`).color;ctx.fillStyle=nc;ctx.beginPath();ctx.moveTo(px+sx+CELL-6,py+sy+1);ctx.lineTo(px+sx+CELL-1,py+sy+1);ctx.lineTo(px+sx+CELL-1,py+sy+6);ctx.closePath();ctx.fill();}
      // Current find match indicator
      if(isFindMatch&&findMatches.length>0&&findMatches[findIdx]===`${x},${y},${z}`){
        ctx.strokeStyle='rgba(255,180,0,1)';ctx.lineWidth=2;ctx.strokeRect(px+sx+1,py+sy+1,CELL-2,CELL-2);ctx.lineWidth=1;
      }
    }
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
  if(showFlowGhost&&appMode==='edit'&&_hoverCell){
    const{hx,hy}=_hoverCell;
    const code=viewGet(hx,hy,vz);
    const rW=28,rH=16;

    const TERMINATORS=new Set([62,60,94,118,124,95,109,119,91,93,63,114,64,113,106,120]);

    const cellCx=(x,y)=>({px:rW+(x-vx)*CELL+CELL/2,py:rH+(y-vy)*CELL+CELL/2});

    // Outbound trace: returns array of chains [ [seg,...], ... ]
    // Special cells:
    //   # — end chain on #, skip one cell, recurse (gap in line)
    //   ; — end chain on ;, scan invisibly to closing ;, recurse
    //   " — draw through everything until closing ", then recurse normally
    function traceRay(sx,sy,ddx,ddy,maxSteps=200,depth=0){
      if(depth>50)return[];
      const segs=[];let cx=sx,cy=sy;
      for(let i=0;i<maxSteps;i++){
        const nx=cx+ddx,ny=cy+ddy;
        const nc=space.get(nx,ny,vz);
        const{px:x1,py:y1}=cellCx(cx,cy);
        const{px:x2,py:y2}=cellCx(nx,ny);

        if(nc===35){
          // Draw to #, gap over skipped cell, recurse
          segs.push({x1,y1,x2,y2});
          const lx=nx+ddx*2,ly=ny+ddy*2;
          const lc=space.get(lx,ly,vz);
          if(TERMINATORS.has(lc)&&lc!==35) return segs.length?[segs]:[];
          const rest=traceRay(lx,ly,ddx,ddy,maxSteps,depth+1);
          return segs.length?[segs,...rest]:rest;
        }

        if(nc===59){
          // Draw to ;, scan invisibly to closing ;, recurse
          segs.push({x1,y1,x2,y2});
          let tx=nx+ddx,ty=ny+ddy;
          for(let j=0;j<maxSteps;j++){
            if(space.get(tx,ty,vz)===59){
              const rest=traceRay(tx+ddx,ty+ddy,ddx,ddy,maxSteps,depth+1);
              return segs.length?[segs,...rest]:rest;
            }
            tx+=ddx; ty+=ddy;
          }
          return segs.length?[segs]:[];
        }

        if(nc===34){
          // Draw to opening ", then draw through string contents to closing ",
          // then recurse normally
          segs.push({x1,y1,x2,y2});
          let tx=nx+ddx,ty=ny+ddy;
          for(let j=0;j<maxSteps;j++){
            const sc=space.get(tx,ty,vz);
            const{px:sx1,py:sy1}=cellCx(tx-ddx,ty-ddy);
            const{px:sx2,py:sy2}=cellCx(tx,ty);
            segs.push({x1:sx1,y1:sy1,x2:sx2,y2:sy2});
            if(sc===34){
              const rest=traceRay(tx+ddx,ty+ddy,ddx,ddy,maxSteps,depth+1);
              return segs.length?[segs,...rest]:rest;
            }
            tx+=ddx; ty+=ddy;
          }
          return segs.length?[segs]:[];
        }

        segs.push({x1,y1,x2,y2});
        cx=nx;cy=ny;
        if(TERMINATORS.has(nc))break;
      }
      return segs.length?[segs]:[];
    }

    // Inbound trace: walks outward from hovered cell looking for things pointing at us.
    // ; toggles "tunnel mode" — inside a tunnel, directors are ignored (we're behind a ;).
    // " toggles "string mode" — inside a string, directors are also ignored.
    // # mid-path is drawn through (provenance tracing). Single # adjacent to us terminates.
    function traceIncoming(ddx,ddy,maxSteps=200){
      const pointsAtUs=nc=>{
        if(ddx=== 1&&nc===60) return'cardinal';
        if(ddx===-1&&nc===62) return'cardinal';
        if(ddy=== 1&&nc===94) return'cardinal';
        if(ddy===-1&&nc===118)return'cardinal';
        if(ddy!==0&&nc===124) return'pipe';
        if(ddx!==0&&nc===95)  return'underscore';
        return null;
      };

      // Single # immediately adjacent: IP skips us, no feed
      // ## immediately adjacent: cancels, IP lands on us, proceed
      const adj=space.get(hx+ddx,hy+ddy,vz);
      if(adj===35){
        if(space.get(hx+ddx*2,hy+ddy*2,vz)!==35) return null;
      }

      const segs=[];
      let cx=hx,cy=hy;
      let tunneled=false; // inside ; ... ; section
      let stringed=false; // inside " ... " section

      for(let i=0;i<maxSteps;i++){
        const nx=cx+ddx,ny=cy+ddy;
        const nc=space.get(nx,ny,vz);
        const{px:x1,py:y1}=cellCx(cx,cy);
        const{px:x2,py:y2}=cellCx(nx,ny);
        segs.push({x1,y1,x2,y2});
        cx=nx; cy=ny;

        if(nc===59){ tunneled=!tunneled; continue; } // ; toggles tunnel mode
        if(nc===34){ stringed=!stringed; continue; } // " toggles string mode

        if(tunneled){ cx=nx; cy=ny; continue; }  // inside tunnel: skip drawing entirely
        if(stringed) continue;                    // inside string: draw but skip checks
        
        const hit=pointsAtUs(nc);
        if(hit) return{chains:[segs],hit};
        if(TERMINATORS.has(nc)) break;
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
    const SOLID_COLOR='rgba(100,220,255,1)';
    const DASH_COLOR ='rgba(255,120,120,1)';

    // ── Outgoing traces ──────────────────────────────────────────
    ctx.strokeStyle=GHOST_COLOR;
    if(code===62) {drawTrace(traceRay(hx,hy, 1, 0),false,0.55);}      // >
    else if(code===60) {drawTrace(traceRay(hx,hy,-1, 0),false,0.55);} // <
    else if(code===94) {drawTrace(traceRay(hx,hy, 0,-1),false,0.55);} // ^
    else if(code===118){drawTrace(traceRay(hx,hy, 0, 1),false,0.55);} // v
    else if(code===124){                                                 // |
      ctx.strokeStyle=SOLID_COLOR;drawTrace(traceRay(hx,hy, 0,-1),false,0.65);
      ctx.strokeStyle=DASH_COLOR; drawTrace(traceRay(hx,hy, 0, 1),true, 0.65);
    }
    else if(code===95){                                                  // _
      ctx.strokeStyle=SOLID_COLOR;drawTrace(traceRay(hx,hy,-1, 0),false,0.65);
      ctx.strokeStyle=DASH_COLOR; drawTrace(traceRay(hx,hy, 1, 0),true, 0.65);
    }
    else if(code===119){                                                 // w
      ctx.strokeStyle=GHOST_COLOR;
      drawTrace(traceRay(hx,hy, 1, 0),false,0.4);
      drawTrace(traceRay(hx,hy,-1, 0),false,0.4);
      drawTrace(traceRay(hx,hy, 0,-1),false,0.4);
      drawTrace(traceRay(hx,hy, 0, 1),false,0.4);
    }

    // ── Incoming traces ──────────────────────────────────────────
    const incomingDirs=[
      {ddx: 1,ddy: 0},
      {ddx:-1,ddy: 0},
      {ddx: 0,ddy: 1},
      {ddx: 0,ddy:-1},
    ];
    for(const{ddx,ddy}of incomingDirs){
      const result=traceIncoming(ddx,ddy);
      if(!result)continue;
      const{chains,hit}=result;
      if(hit==='cardinal'){
        ctx.strokeStyle=GHOST_COLOR;
        drawTrace(chains,true,0.45);
      }
      else if(hit==='pipe'){
        ctx.strokeStyle=(ddy===1)?SOLID_COLOR:DASH_COLOR;
        drawTrace(chains,true,0.55);
      }
      else if(hit==='underscore'){
        ctx.strokeStyle=(ddx===1)?SOLID_COLOR:DASH_COLOR;
        drawTrace(chains,true,0.55);
      }
    }
  }
  drawPointerCrosshair();
}
// ── Context menu ─────────────────────────────────────────────────
const ctxMenu = document.getElementById('ctxmenu');
let _ctxCell = null; // {x,y,z} of the cell that was right-clicked

function showCtxMenu(e) {
  const {cx, cy} = canvasCell(e);
  if (cx === null) return;
  _ctxCell = {x: cx, y: cy, z: vz};
  // Capture the cell now: ctxItem's onclick calls hideCtxMenu() (which nulls _ctxCell) before the item's fn runs.
  const cell = _ctxCell;
  ctxMenu.innerHTML = '<div style="padding:2px 10px;color:var(--text-muted);font-size:0.78em">'+cx+','+cy+','+vz+'</div><hr style="border-color:var(--border);margin:3px 0">';
  // items  go here
  ctxItem('Add/Edit Note  Ctrl+M', () => openNoteEditor(cell.x, cell.y, cell.z));
  ctxItem('Toggle Breakpoint  Ctrl+B', () => toggleBreakpoint(cell.x, cell.y, cell.z));
  ctxItem('Edit Breakpoint  Ctrl+⇧B', () => {
    const bp=breakpoints.find(b=>b.x===cell.x&&b.y===cell.y&&b.z===cell.z);
    if(bp)openBpConfig(bp);
  });
  if(selSet.size>1){
    ctxMenu.appendChild(Object.assign(document.createElement('hr'),{style:'border-color:var(--border);margin:3px 0'}));
    ctxItem('Copy Selection  Ctrl+C',()=>copySelection());
    ctxItem('Cut Selection  Ctrl+X',()=>{copySelection();deleteSelection();});
    ctxItem('Delete Selection  Del',()=>deleteSelection());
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
  if(e.button!==0)return;const{cx,cy}=canvasCell(e);if(cx==null)return;
  if(e.ctrlKey||e.metaKey||e.shiftKey){const k=`${cx},${cy},${vz}`;if(selSet.has(k))selSet.delete(k);else selSet.add(k);refresh();}
  else if(appMode==='edit'){
    _flushBurst();if(!e.shiftKey)selSet=new Set();cursorX=cx;cursorY=cy;cursorZ=vz;dragAnchor={x:cx,y:cy};canvas.focus();
    // Only scroll to follow cursor if click is in the safe interior (not in the edge-pan border)
    const inBorder=cx<vx+EDGE_PAD||cx>vx+cols-1-EDGE_PAD||cy<vy+EDGE_PAD||cy>vy+rows-1-EDGE_PAD;
    if(!inBorder)followCursor();
    refresh();
  }
});
canvas.addEventListener('mousemove',e=>{
  if(!dragAnchor||!(e.buttons&1))return;const{cx,cy}=canvasCell(e);if(cx==null)return;
  const x0=Math.min(dragAnchor.x,cx),x1=Math.max(dragAnchor.x,cx);
  const y0=Math.min(dragAnchor.y,cy),y1=Math.max(dragAnchor.y,cy);
  // Remove only cells from THIS z-level that were in the previous drag, then re-add current rect
  for(const k of [...selSet])if(k.endsWith(`,${vz}`))selSet.delete(k);
  for(let cy2=y0;cy2<=y1;cy2++)for(let cx2=x0;cx2<=x1;cx2++)selSet.add(`${cx2},${cy2},${vz}`);
  refresh();
});
canvas.addEventListener('mouseup',()=>dragAnchor=null);
// Double-click: centre viewport on that cell
canvas.addEventListener('dblclick',e=>{
  const{cx,cy}=canvasCell(e);if(cx==null)return;
  vx=Math.max(negSpace?-1e9:0,cx-Math.floor(cols/2));
  vy=Math.max(negSpace?-1e9:0,cy-Math.floor(rows/2));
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

// Tooltip for non-printing characters + annotation notes (after 2s of hover) + flow ghost hover tracking
const _tt=document.getElementById('celltooltip');
function _resetNoteHover(){clearTimeout(_noteTimer);_noteTimer=null;_hoverKey=null;_noteReady=false;}
// Recomputes the tooltip for whichever cell is under _mouseClient. Called from mousemove AND from the 2s
// note timer; the timer is what lets a motionless mouse get the note, since mousemove stops firing.
function _updateCellTip(){
  const{cx,cy}=canvasCell({clientX:_mouseClient.x,clientY:_mouseClient.y});
  if(cx==null){_tt.style.display='none';_resetNoteHover();return;}
  const S=appMode==='run'&&interp?interp.space:editSpace;
  const c=S.get(cx,cy,vz);
  const key=`${cx},${cy},${vz}`;
  const annot=annotations.get(key);
  // Restart the 2s clock whenever the hovered cell changes or its note has gone away
  if(key!==_hoverKey||!annot){
    _resetNoteHover();
    if(annot){_hoverKey=key;_noteTimer=setTimeout(()=>{_noteTimer=null;_noteReady=true;_updateCellTip();},2000);}
  }
  if(annot&&_noteReady){
    // Notes are free text (often multi-line): keep newlines, wrap at a max width. The #celltooltip
    // markup is white-space:nowrap, which suits the short control-char info but not notes.
    _tt.textContent=annot.note;
    _tt.style.borderLeft=`3px solid ${annot.color}`;
    _tt.style.whiteSpace='pre-wrap';_tt.style.maxWidth='320px';_tt.style.overflowWrap='anywhere';
  }else if(c!==32&&(c<32||c===127||c>127)){
    const name=c<32?` ${CTRL_NAMES[c]}`:c===127?' DEL':c>127?` (ext)`:'';
    _tt.textContent=`(${cx},${cy}) #${c}${name}`;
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
  const{cx,cy}=canvasCell(e);
  if(cx==null){_updateCellTip();if(_hoverCell){_hoverCell=null;if(showFlowGhost)drawGrid();}return;}
  // Update hover cell for flow ghost
  if(showFlowGhost&&appMode==='edit'){
    const prev=_hoverCell;
    _hoverCell={hx:cx,hy:cy};
    if(!prev||prev.hx!==cx||prev.hy!==cy)drawGrid();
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
    if(e.key==='x'){copySelection();deleteSelection();e.preventDefault();return;}
    if(e.key==='v'){pasteLastBlueprint();e.preventDefault();return;}
    if(e.key==='f'||e.key==='F'){openFindBar();e.preventDefault();return;}
    if((e.key==='b'||e.key==='B')&&!e.shiftKey){if(cursorX!==null)toggleBreakpoint(cursorX,cursorY,cursorZ);e.preventDefault();return;}
    if((e.key==='b'||e.key==='B')&&e.shiftKey){if(cursorX!==null){const bp=breakpoints.find(b=>b.x===cursorX&&b.y===cursorY&&b.z===cursorZ);if(bp)openBpConfig(bp);}e.preventDefault();return;}
    if(e.key==='m'||e.key==='M'){if(cursorX!==null)openNoteEditor(cursorX,cursorY,cursorZ);e.preventDefault();return;}
  }
  const x=cursorX,y=cursorY,z=cursorZ;
  switch(e.key){
    case 'Escape':_flushBurst();cursorX=null;break;
    case 'ArrowRight':cursorX++;break;case 'ArrowLeft':cursorX--;break;
    case 'ArrowDown':cursorY++;break;case 'ArrowUp':cursorY--;break;
    case 'PageUp':vz++;cursorZ=vz;break;
    case 'PageDown':vz=negSpace?vz-1:Math.max(0,vz-1);cursorZ=vz;break;
    case 'Delete':if(selSet.size){deleteSelection();break;}if(negSpace||(x>=0&&y>=0&&z>=0))undoableSet(x,y,z,32,false);cursorX+=wDir.dx;cursorY+=wDir.dy;cursorZ+=wDir.dz;break;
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
              else if(AUTO_DIR_MAP[code]){wDir=WRITE_DIRS.find(d=>d.dx===AUTO_DIR_MAP[code].dx&&d.dy===AUTO_DIR_MAP[code].dy&&d.dz===AUTO_DIR_MAP[code].dz)||wDir;renderWriteDirs();}
            }
          }
        }
        cursorX+=wDir.dx;cursorY+=wDir.dy;cursorZ+=wDir.dz;
      }
  }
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
  const mx=(locked?_plX:(e.clientX-r.left)/uiScale)-28,my=(locked?_plY:(e.clientY-r.top)/uiScale)-16;if(mx<0||my<0)return{cx:null,cy:null};return{cx:vx+Math.floor(mx/cellSize),cy:vy+Math.floor(my/cellSize)};}
function pasteCharAtCursor(code){
  if(appMode!=='edit')return;
  const x=cursorX!==null?cursorX:vx,y=cursorY!==null?cursorY:vy,z=cursorZ!==null?cursorZ:vz;
  if(negSpace||(x>=0&&y>=0&&z>=0))undoableSet(x,y,z,code,false);
  if(cursorX!==null){
    cursorX+=wDir.dx;cursorY+=wDir.dy;cursorZ+=wDir.dz;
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
