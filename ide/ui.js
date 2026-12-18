function ensureInterp(){
  if(interp&&!interp.halted)return interp;
  if(!runReset&&interp){interp.ips=[new IP()];interp.deadIps=[];interp.tick=0;interp.halted=false;interp.output='';interp.exec=new InstructionExecutor(interp);}
  else{interp=new Interpreter();interp.dims=fungeDims;interp.allowNeg=negSpace;interp.fileIO=typeof FileStore!=='undefined'?FileStore.io:null;interp.traceGlobal=traceGlobal;interp.breakpoints=breakpoints.filter(bp=>bp.enabled).map(bp=>({...bp}));interp.onBreak=(ip,bp)=>{stopInterval();execMode='idle';refresh();};interp.space=editSpace.clone();interp.init();interp.inputBuf=document.getElementById('inline').value;}
  interp.onOut=null;
  _lastOutputLen=0;
  interp.onHalt=()=>{stopInterval();execMode='idle';refresh();};
  appMode='run';document.getElementById('outpre').textContent='';_lastOutputLen=0;return interp;
}
// itvId comes from setInterval OR requestAnimationFrame. Those id spaces are separate, so cancel with the matching call only:
// clearInterval(rafId) can kill an unrelated timer that shares the number (autosave, undo-burst), and cancelAnimationFrame(timerId) an unrelated frame callback.
let itvIsRaf=false;
function stopInterval(){if(itvId){if(itvIsRaf)cancelAnimationFrame(itvId);else clearInterval(itvId);itvId=null;}if(window._museStop)window._museStop();}
function doStep(){ensureInterp();if(interp.paused)interp.paused=false;interp.step();refresh();}
function doWalk(){
  if(execMode==='walking'){stopInterval();execMode='idle';refresh();return;}
  clearTimeout(_autosaveTimer);_autosaveTimer=null;
  stopInterval();ensureInterp();if(interp.paused)interp.paused=false;execMode='walking';
  if(speed<=60){
    itvId=setInterval(()=>{if(!interp||interp.halted){stopInterval();execMode='idle';refresh();return;}if(interp.paused){stopInterval();execMode='idle';refresh();return;}interp.step();refresh();},1000/speed);itvIsRaf=false;
  }else{
    let acc=0,last=performance.now();
    const tick=()=>{
      if(execMode!=='walking')return;
      if(!interp||interp.halted||interp.paused){stopInterval();execMode='idle';refresh();return;}
      const now=performance.now(),dt=Math.min(now-last,100);last=now;
      acc+=dt*speed/1000;const steps=Math.floor(acc);acc-=steps;
      for(let i=0;i<steps;i++){interp.step();if(interp.halted||interp.paused)break;}
      if(interp.paused){stopInterval();execMode='idle';refresh();return;}
      refresh();itvId=requestAnimationFrame(tick);itvIsRaf=true;
    };
    itvId=requestAnimationFrame(tick);itvIsRaf=true;
  }
}
// Run reads the clock once per batch of ticks, not once per tick (a clock read costs about as much as a tick). The batch size adjusts
// itself so a read comes about every millisecond, whatever one tick costs, so the 13 ms slice still ends on time with heavy ticks.
let _runBatch=64;
function doRun(){
  if(execMode==='running'){stopInterval();execMode='idle';refresh();return;}
  clearTimeout(_autosaveTimer);_autosaveTimer=null;
  stopInterval();ensureInterp();if(interp.paused)interp.paused=false;execMode='running';
  itvId=setInterval(()=>{
    if(!interp||interp.halted){stopInterval();execMode='idle';refresh();return;}
    let t=performance.now();const deadline=t+13;
    do{
      for(let i=0;i<_runBatch&&!interp.halted&&!interp.paused;i++)interp.step();
      const t2=performance.now(),dt=t2-t;t=t2;
      if(dt<0.3)_runBatch=Math.min(_runBatch*2,1024);else if(dt>1.2)_runBatch=Math.max(_runBatch>>1,1);
    }while(!interp.halted&&!interp.paused&&t<deadline);
    if(interp.paused){stopInterval();execMode='idle';}
    refresh();
  },16);itvIsRaf=false;
}
function doReset(){stopInterval();interp=null;execMode='idle';appMode='edit';tabs[activeTabIdx].interp=null;tabs[activeTabIdx].execMode='idle';tabs[activeTabIdx].appMode='edit';refresh();}

// A .tf126 records the options it was saved under (dimensions, negative coordinates); opening one puts them back.
// Saves from before this have none and leave the current settings alone.
function applySaveOptions(o){
  if(!o||typeof o!=='object')return;
  if(typeof o.negSpace==='boolean'){negSpace=o.negSpace;document.getElementById('chkNegSpace').checked=negSpace;}
  if(o.dims===1||o.dims===2||o.dims===3)setDims(o.dims);
}
function loadFileText(text){
  try{if(text.trimStart().startsWith('{')){const obj=JSON.parse(text);if(FungeSpace.isSave(obj)){applySaveOptions(obj.options);undoableReplace(()=>{editSpace.data.clear();editSpace._b=null;editSpace.loadSaveObject(obj);});annotations=new Map();if(obj.annotations)obj.annotations.forEach(a=>annotations.set(`${a.x},${a.y},${a.z}`,noteFromJSON(a)));cellFlags=cellFlagsFromJSON(obj.cellflags);if(Array.isArray(obj.breakpoints)){breakpoints=breakpointsFromJSON(obj.breakpoints);_syncBps();}cursorX=null;selSet=new Set();refresh();return;}}}catch(e){}
  undoableLoad(text,fungeDims);cursorX=null;selSet=new Set();refresh();
}

/* ═══════════════════════════════════════════════════════════
   REFRESH / RENDER
   ═══════════════════════════════════════════════════════════ */
function refresh(){drawGrid();renderStack();renderBPs();renderNav();renderTopbar();renderInputPanel();renderOutput();if(_traceViewerIpId!==null&&document.getElementById('traceViewer').classList.contains('open'))renderTraceViewer();if(appMode==='edit')triggerAutosave();}
let _lastOutputLen=0;
function renderOutput(){
  if(!interp)return;
  const out=interp.output;
  if(out.length===_lastOutputLen)return;
  _lastOutputLen=out.length;
  const p=document.getElementById('outpre');
  let s=out;
  while(/[^\x08]\x08/.test(s))s=s.replace(/[^\x08]\x08/g,'');
  s=s.replace(/^\x08+/,'');
  p.textContent=s;
  p.parentElement.scrollTop=99999;
}
function renderTopbar(){
  const badge=document.getElementById('modebadge');
  const t=THEMES[currentThemeKey];
  badge.textContent=appMode.toUpperCase();
  if(appMode==='edit'){badge.style.background='color-mix(in srgb,'+t.vars['--out-color']+' 15%,transparent)';badge.style.color=t.vars['--out-color'];badge.style.border='1px solid color-mix(in srgb,'+t.vars['--out-color']+' 40%,transparent)';}
  else{badge.style.background='color-mix(in srgb,'+t.vars['--danger-text']+' 15%,transparent)';badge.style.color=t.vars['--danger-text'];badge.style.border='1px solid color-mix(in srgb,'+t.vars['--danger-text']+' 40%,transparent)';}
  document.getElementById('btnWalk').textContent=execMode==='walking'?'⏸ Pause':'▶ Walk';document.getElementById('btnWalk').className=execMode==='walking'?'active':'';
  document.getElementById('btnRun').textContent=execMode==='running'?'⏸ Pause':'⏩ Run';document.getElementById('btnRun').className=execMode==='running'?'active':'';
  const st=document.getElementById('statustext');const ips=appMode==='run'&&interp?interp.ips:[];
  st.textContent=`tick:${interp?interp.tick:0} | ips:${ips.length}`;if(interp&&interp.halted)st.innerHTML+=` <span style="color:var(--out-color)">HALTED</span>`;
  document.getElementById('edittools').style.display=appMode==='edit'?'flex':'none';
  document.getElementById('btnLoad').disabled=appMode!=='edit';   // Load sits in the Files tab now, so it is no longer hidden with the edit tools
}
function renderNav(){
  const _a=viewAxes(),_o=_anchor();
  document.getElementById('vzlabel').textContent=_o[_a.s];
  const _sal=document.getElementById('scrollAxisLabel');if(_sal)_sal.textContent=AXIS_NAMES[_a.s];
  document.getElementById('btnZm').title=`${AXIS_NAMES[_a.s]} slice −1 (PageDown)`;
  document.getElementById('btnZp').title=`${AXIS_NAMES[_a.s]} slice +1 (PageUp)`;
  // Unefunge has no vertical axis to scroll
  ['btnY10m','btnY1m','btnY1p','btnY10p'].forEach(id=>{const el=document.getElementById(id);if(el)el.style.display=fungeDims<2?'none':'';});
  const _xyl=document.getElementById('xylabel');
  _xyl.textContent=fungeDims<2?`${_o[_a.h]}`:`${_o[_a.h]},${_o[_a.v]}`;
  _xyl.title=`Viewport origin (${AXIS_NAMES[_a.h]}${fungeDims<2?'':','+AXIS_NAMES[_a.v]})`;
  const hasSel=selSet.size>0;document.getElementById('sellabel').textContent=hasSel?`${selSet.size} sel`:'';
  document.getElementById('btnCopyBP').disabled=!hasSel;document.getElementById('btnDelSel').disabled=!hasSel||appMode!=='edit';
}
function renderStack(){
  const ips=appMode==='run'&&interp?interp.ips:[];const dead=appMode==='run'&&interp?interp.deadIps.slice(-5):[];
  const cont=document.getElementById('stackcontent');
  if(!ips.length&&!dead.length){cont.innerHTML='<div style="color:var(--text-muted);font-size:0.78em">No IPs</div>';return;}
  let h='';
  const render=(ip,isDead)=>{
    const col=isDead?'var(--text-muted)':ip.color;
    h+=`<div class="ipblock" style="border-left-color:${col};opacity:${isDead?0.5:1}">`;
    // Clickable title — homes viewport on this IP
    const gotoFn=isDead?'':`onclick="gotoIP(${ip.x},${ip.y},${ip.z})"`;
    h+=`<div class="iptitle"><button class="iptitle-btn" ${gotoFn} style="color:${col}" title="${isDead?'Dead IP':'Click to home viewport on this IP'}">IP #${ip.id}${isDead?' [DEAD]':''}</button><span style="color:var(--text-dim)">pos </span>${ip.x},${ip.y},${ip.z}<br><span style="color:var(--text-dim)">vel </span>${ip.dx},${ip.dy},${ip.dz}${ip.stringMode?'<span style="color:var(--ref-char)"> STR</span>':''}</div>`;
    h+=`<div style="display:flex;gap:3px;margin:2px 0">`;
    h+=`<button class="small" style="font-size:0.7em;padding:1px 4px" onclick="openTraceViewer(${ip.id})" title="View trace log for this IP">📜 Log(${ip.traceLog.length})</button>`;
    if(!isDead)h+=`<button class="small" style="font-size:0.7em;padding:1px 4px;${ip.tracing?'background:color-mix(in srgb,var(--active-bg) 60%,transparent)':''}" onclick="toggleIpTrace(${ip.id})" title="Toggle trace for this IP">${ip.tracing?'●':'○'} Trace</button>`;
    h+=`</div>`;
    h+=`<div class="stacklabel">TOSS [${ip.toss.len}]</div>`;
    [...ip.toss.d].reverse().slice(0,14).forEach((v,i)=>{const ch=v>=32&&v<127?`<span class="stackch">'${escHtml(String.fromCharCode(v))}'</span>`:'';h+=`<div class="stackrow"><span class="stackidx">${ip.toss.len-1-i}</span>${v}${ch}</div>`;});
    if(ip.toss.len>14)h+=`<div style="font-size:0.69em;color:var(--text-muted);padding-left:4px">…+${ip.toss.len-14}</div>`;
    if(ip.soss.length){h+=`<div class="stacklabel" style="margin-top:4px">SOSS (${ip.soss.length})</div>`;ip.soss.slice().reverse().forEach((s,i)=>{h+=`<div style="font-size:0.69em;color:var(--text-muted);padding-left:4px">[${i}] len:${s.len}</div>`;});}
    h+='</div>';
  };
  ips.forEach(ip=>render(ip,false));dead.forEach(ip=>render(ip,true));cont.innerHTML=h;
}
// Rotate / mirror a blueprint. All four transforms (and the clipboard's) go through bpXform in app-state.js,
// which also changes the glyph of cells flagged Blueprint Sensitive. Rotation is on screen: y points down.
function rotateBP(i, cw){bpXform(blueprints[i].cells,cw?'cw':'ccw');renderBPs();}
function flipBP(i, axis){bpXform(blueprints[i].cells,axis==='x'?'fx':'fy');renderBPs();}
function bpCountText(cells){
  const code=cells.filter(c=>c.code!=null).length,fl=cells.filter(c=>c.bs).length,md=cells.filter(c=>c.note||c.bp).length;
  return`${code} cells`+(fl?` · ${fl} flagged`:'')+(md?` · ${md} notes/bps`:'');
}
// One cell of a blueprint preview: the filled square, plus a green mark when the cell is Blueprint Sensitive.
function bpPrevCell(pc,c,px,py,w,h){
  if(c.code!=null){pc.fillStyle=TC.cellFilled;pc.fillRect(px,py,w,h);}
  if(c.bs){pc.fillStyle=c.bs==='init'?'rgba(60,200,90,0.45)':'rgba(60,200,90,0.18)';pc.fillRect(px,py,w,h);pc.strokeStyle='#3cc55a';pc.lineWidth=1;pc.strokeRect(px+.5,py+.5,Math.max(1,w-1),Math.max(1,h-1));}
}
function renderBPs(){
  if(!panels.bp.open)return;
  const pLabel=cursorX!==null?fmtCoord(cursorX,cursorY,cursorZ):fmtCoord(vx,vy,vz);
  const cont=document.getElementById('bpcontent');const W=panels.bp.width;
  cont.innerHTML='';
  // ── Clipboard slot ────────────────────────────────────────
  const clipDiv=document.createElement('div');
  clipDiv.className='bpcard';
  clipDiv.style.cssText='margin-bottom:8px;border:1px solid var(--accent);border-radius:var(--btn-radius,3px);padding:6px;opacity:'+ (_clipboard?'1':'0.45')+';';
  if(_clipboard){
    // header row
    const hrow=document.createElement('div');hrow.className='bprow';
    const title=document.createElement('span');title.className='bpname';title.textContent='Clipboard';
    const saveBtn=document.createElement('button');saveBtn.className='small';saveBtn.textContent='💾';
    saveBtn.title='Save to blueprints';
    saveBtn.onclick=()=>{
      // reuse bpPasteModal with description field
      document.getElementById('bpPasteNameIn').value='Blueprint '+(blueprints.length+1);
      document.getElementById('bpPasteTA').value='';  // repurpose as description
      document.getElementById('bpPasteTA').placeholder='Description (optional)';
      document.getElementById('bpPasteTA').style.height='48px';
      document.getElementById('bpPasteModal').dataset.mode='clipboard';
      document.getElementById('bpPasteModal').classList.add('open');
      setTimeout(()=>document.getElementById('bpPasteNameIn').focus(),50);
    };
    const clrBtn=document.createElement('button');clrBtn.className='small danger';clrBtn.textContent='✕';
    clrBtn.title='Clear clipboard';clrBtn.onclick=()=>{_clipboard=null;renderBPs();};
    hrow.append(title,saveBtn,clrBtn);

    // transform buttons — same as blueprint cards, operate on _clipboard directly
    const xrow=document.createElement('div');xrow.style.cssText='display:flex;gap:2px;margin-bottom:3px;flex-wrap:wrap;';
    const mkXBtn=(label,title,fn)=>{const b=document.createElement('button');b.className='small';b.textContent=label;b.title=title;b.style.cssText='padding:1px 5px;font-size:0.8em;';b.onclick=fn;return b;};
    const rotateClip=(cw)=>{bpXform(_clipboard.cells,cw?'cw':'ccw');renderBPs();};
    const flipClip=(axis)=>{bpXform(_clipboard.cells,axis==='x'?'fx':'fy');renderBPs();};
    xrow.append(
      mkXBtn('↺','Rotate 90° CCW',()=>rotateClip(false)),
      mkXBtn('↻','Rotate 90° CW', ()=>rotateClip(true)),
      mkXBtn('↔','Flip horizontal',()=>flipClip('x')),
      mkXBtn('↕','Flip vertical',  ()=>flipClip('y')),
    );

    // cell count
    const cnt=document.createElement('div');cnt.className='bpcount';cnt.textContent=bpCountText(_clipboard.cells);

    // mini canvas preview
    const zLevels=new Map();
    _clipboard.cells.forEach(c=>{if(!zLevels.has(c.dz))zLevels.set(c.dz,[]);zLevels.get(c.dz).push(c);});
    const mxDx=Math.max(0,..._clipboard.cells.map(c=>c.dx)),mxDy=Math.max(0,..._clipboard.cells.map(c=>c.dy));
    const CW=Math.max(2,Math.min(12,Math.floor((W-20)/(mxDx+1)))),CH=Math.max(2,Math.min(12,Math.floor(80/(mxDy+1))));
    const previewH=Math.min(80,(mxDy+1)*CH);
    const previewWrap=document.createElement('div');previewWrap.style.cssText='display:flex;flex-direction:column;gap:2px;margin-bottom:3px;';
    [...zLevels.keys()].sort((a,b)=>a-b).forEach(dz=>{
      const prevc=document.createElement('canvas');prevc.className='bpcanvas';
      prevc.width=(mxDx+1)*CW;prevc.height=previewH;
      const pc=prevc.getContext('2d');pc.fillStyle=TC.cellEmpty;pc.fillRect(0,0,prevc.width,prevc.height);
      zLevels.get(dz).forEach(c=>{bpPrevCell(pc,c,c.dx*CW,c.dy*CH,CW,CH);if(CW>=7&&c.code>=32&&c.code<127){pc.fillStyle=TC.cellText;pc.font=`${Math.min(CW-2,9)}px monospace`;pc.textAlign='center';pc.fillText(String.fromCharCode(c.code),c.dx*CW+CW/2,c.dy*CH+CH/2+3);}});
      previewWrap.appendChild(prevc);
    });

    // paste button
    const pasteBtn=document.createElement('button');pasteBtn.className='bppaste';
    pasteBtn.textContent=`⬇ Paste @ ${pLabel}`;
    pasteBtn.onclick=()=>pasteLastBlueprint();

    clipDiv.append(hrow,xrow,cnt,previewWrap,pasteBtn);
  } else {
    const empty=document.createElement('div');
    empty.style.cssText='color:var(--text-muted);font-size:0.78em;padding:2px 0';
    empty.textContent='Clipboard — empty';
    clipDiv.appendChild(empty);
  }
  cont.appendChild(clipDiv);
  if(!blueprints.length)return;
  const hr=document.createElement('hr');hr.style.cssText='border-color:var(--border);margin:4px 0 8px';
  cont.appendChild(hr);

  blueprints.forEach((bp,i)=>{
    if(!bp.description)bp.description='';
    const div=document.createElement('div');div.className='bpcard';
    const row=document.createElement('div');row.className='bprow';
    const name=document.createElement('span');name.className='bpname';name.textContent=bp.name;
    const renBtn=document.createElement('button');renBtn.className='small';renBtn.textContent='✎';renBtn.onclick=()=>{const n=prompt('Rename:',bp.name);if(n){blueprints[i].name=n;renderBPs();}};
    const delBtn=document.createElement('button');delBtn.className='small danger';delBtn.textContent='✕';delBtn.onclick=()=>{blueprints.splice(i,1);hideBPPopup();renderBPs();};
    row.append(name,renBtn,delBtn);
    // Transform controls row
    const xrow=document.createElement('div');xrow.style.cssText='display:flex;gap:2px;margin-bottom:3px;flex-wrap:wrap;';
    const mkXBtn=(label,title,fn)=>{const b=document.createElement('button');b.className='small';b.textContent=label;b.title=title;b.style.cssText='padding:1px 5px;font-size:0.8em;';b.onclick=fn;return b;};
    xrow.append(
      mkXBtn('↺','Rotate 90° CCW',()=>rotateBP(i,false)),
      mkXBtn('↻','Rotate 90° CW', ()=>rotateBP(i,true)),
      mkXBtn('↔','Flip horizontal (mirror X)',()=>flipBP(i,'x')),
      mkXBtn('↕','Flip vertical (mirror Y)',  ()=>flipBP(i,'y')),
    );
    const cnt=document.createElement('div');cnt.className='bpcount';cnt.textContent=bpCountText(bp.cells);
    // Group cells by dz level, render a mini-canvas per level
    const zLevels=new Map();
    bp.cells.forEach(c=>{if(!zLevels.has(c.dz))zLevels.set(c.dz,[]);zLevels.get(c.dz).push(c);});
    const mxDx=Math.max(0,...bp.cells.map(c=>c.dx)),mxDy=Math.max(0,...bp.cells.map(c=>c.dy));
    const CW=Math.max(2,Math.min(12,Math.floor((W-20)/(mxDx+1)))),CH=Math.max(2,Math.min(12,Math.floor(80/(mxDy+1))));
    const previewH=Math.min(80,(mxDy+1)*CH);
    const previewWrap=document.createElement('div');previewWrap.style.cssText='display:flex;flex-direction:column;gap:2px;margin-bottom:3px;cursor:default;';
    const isMultiZ=zLevels.size>1;
    [...zLevels.keys()].sort((a,b)=>a-b).forEach(dz=>{
      const levelCells=zLevels.get(dz);
      if(isMultiZ){
        const zlabel=document.createElement('div');zlabel.style.cssText='font-size:0.68em;color:var(--text-muted);';zlabel.textContent=`z+${dz}`;
        previewWrap.appendChild(zlabel);
      }
      const prevc=document.createElement('canvas');prevc.className='bpcanvas';
      prevc.width=(mxDx+1)*CW;prevc.height=previewH;
      const pc=prevc.getContext('2d');pc.fillStyle=TC.cellEmpty;pc.fillRect(0,0,prevc.width,prevc.height);
      levelCells.forEach(c=>{bpPrevCell(pc,c,c.dx*CW,c.dy*CH,CW,CH);if(CW>=7&&c.code>=32&&c.code<127){pc.fillStyle=TC.cellText;pc.font=`${Math.min(CW-2,9)}px monospace`;pc.textAlign='center';pc.fillText(String.fromCharCode(c.code),c.dx*CW+CW/2,c.dy*CH+CH/2+3);}});
      previewWrap.appendChild(prevc);
    });
    // Hover popup
    let popupTimer=null;
    previewWrap.addEventListener('mouseenter',e=>{popupTimer=setTimeout(()=>showBPPopup(bp,i,e),300);});
    previewWrap.addEventListener('mouseleave',()=>{clearTimeout(popupTimer);});
    const pasteBtn=document.createElement('button');pasteBtn.className='bppaste';pasteBtn.textContent=`⬇ Paste @ ${pLabel}`;
    pasteBtn.onclick=()=>{if(appMode!=='edit')return;const ox=cursorX!==null?cursorX:vx,oy=cursorY!==null?cursorY:vy,oz=cursorZ!==null?cursorZ:vz;pasteCellsAsk(bp.cells,ox,oy,oz);};
    div.append(row,xrow,cnt,previewWrap,pasteBtn);cont.appendChild(div);
  });
}

let _bpPopupIdx=null;
function showBPPopup(bp,i,e){
  const popup=document.getElementById('bpPopup');
  _bpPopupIdx=i;
  document.getElementById('bpPopupTitle').textContent=bp.name;
  const desc=document.getElementById('bpPopupDesc');
  desc.value=bp.description||'';
  desc.oninput=()=>{blueprints[i].description=desc.value;};
  // Render full-size canvases at 10px cells (~50% of default 20)
  const CELL=10;
  const canvWrap=document.getElementById('bpPopupCanvases');canvWrap.innerHTML='';
  const zLevels=new Map();
  bp.cells.forEach(c=>{if(!zLevels.has(c.dz))zLevels.set(c.dz,[]);zLevels.get(c.dz).push(c);});
  const mxDx=Math.max(0,...bp.cells.map(c=>c.dx)),mxDy=Math.max(0,...bp.cells.map(c=>c.dy));
  const isMultiZ=zLevels.size>1;
  [...zLevels.keys()].sort((a,b)=>a-b).forEach(dz=>{
    if(isMultiZ){const lbl=document.createElement('div');lbl.style.cssText='font-size:0.72em;color:var(--text-muted);';lbl.textContent=`z+${dz}`;canvWrap.appendChild(lbl);}
    const cv=document.createElement('canvas');
    cv.width=(mxDx+1)*CELL;cv.height=(mxDy+1)*CELL;
    cv.style.cssText='display:block;border:1px solid var(--border);max-width:100%;';
    const pc=cv.getContext('2d');pc.fillStyle=TC.cellEmpty;pc.fillRect(0,0,cv.width,cv.height);
    zLevels.get(dz).forEach(c=>{
      bpPrevCell(pc,c,c.dx*CELL,c.dy*CELL,CELL,CELL);
      if(c.code>=32&&c.code<127){pc.fillStyle=TC.cellText;pc.font='8px monospace';pc.textAlign='center';pc.fillText(String.fromCharCode(c.code),c.dx*CELL+CELL/2,c.dy*CELL+CELL/2+3);}
    });
    canvWrap.appendChild(cv);
  });
  // Position to the left of the panel
  const panelEl=document.getElementById('panel-bp');
  const pr=panelEl.getBoundingClientRect();
  popup.style.right=(window.innerWidth-pr.left+8)+'px';
  popup.style.top=Math.min(e.clientY-20,window.innerHeight-100)+'px';
  popup.style.left='';
  popup.classList.add('open');
}
function hideBPPopup(){
  document.getElementById('bpPopup').classList.remove('open');
  _bpPopupIdx=null;
}
function renderInputPanel(){}
function renderWriteDirs(){
  const cont=document.getElementById('writedirs');cont.innerHTML='';
  const _wa=viewAxes();
  // Only the directions this fungeoid has: 1D → ←, 2D adds ↓↑ and the diagonals, 3D adds ⊕/⊖ (out of / into the screen).
  const _shown=fungeDims>=3?WRITE_DIRS:fungeDims>=2?WRITE_DIRS.filter(d=>!d.ds):WRITE_DIRS.filter(d=>!d.ds&&!d.dv);
  _shown.forEach(d=>{
    const v=viewVec(d.dh,d.dv,d.ds);
    const b=document.createElement('button');b.className='small';
    b.textContent=d.ds?(d.ds>0?'⊕':'⊖')+AXIS_NAMES[_wa.s].toLowerCase():d.label;
    if(v.dx===wDir.dx&&v.dy===wDir.dy&&v.dz===wDir.dz)b.classList.add('active');
    b.style.padding='2px 5px';b.style.fontSize='0.85em';
    b.onclick=()=>{wDir=v;renderWriteDirs();canvas.focus();};
    cont.appendChild(b);
  });
  const ab=document.getElementById('btnAuto');
  if(!autoDir){ab.className='small';ab.style.cssText='';ab.title='Auto write direction: off';}
  else if(autoDirStringPaused){ab.className='small';ab.style.cssText='background:color-mix(in srgb,var(--ref-char) 15%,var(--btn-bg));color:color-mix(in srgb,var(--ref-char) 60%,transparent);border:1px dashed color-mix(in srgb,var(--ref-char) 50%,transparent);';ab.title='AUTO paused — inside " string. Type " to resume.';}
  else if(autoDirSkipNext){ab.className='small';ab.style.cssText='background:color-mix(in srgb,var(--in-color) 10%,var(--btn-bg));color:color-mix(in srgb,var(--in-color) 60%,transparent);border:1px dashed color-mix(in srgb,var(--in-color) 50%,transparent);';ab.title='AUTO: skipping one char (after \').';}
  else{ab.className='small active';ab.style.cssText='';ab.title='Auto write direction: on';}
}

function escHtml(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function downloadData(data,fn,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=fn;a.click();URL.revokeObjectURL(a.href);}
function downloadText(text,fn){downloadData(text,fn,'text/plain');}

// gzip, for .tf126 (CompressionStream is built into current Chrome, Edge, Firefox and Waterfox; without it a save is just left uncompressed, and a load of either works).
async function gzipBytes(text){
  const raw=new TextEncoder().encode(text);
  if(typeof CompressionStream!=='function')return raw;
  try{const cs=new CompressionStream('gzip'),w=cs.writable.getWriter();w.write(raw).catch(()=>{});w.close().catch(()=>{});return new Uint8Array(await new Response(cs.readable).arrayBuffer());}catch(e){return raw;}
}
async function gunzipBytes(bytes){
  const ds=new DecompressionStream('gzip'),w=ds.writable.getWriter();w.write(bytes).catch(()=>{});w.close().catch(()=>{});
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}

/* ═══════════════════════════════════════════════════════════
   SAVE LOCATION
   .b98 and .tf126 saves open a save dialog where the browser has one (Chrome, Edge: showSaveFilePicker) when
   "Ask where to save" is on. Firefox and Waterfox give pages no such call, so there a save is still a download
   (after the name prompt); the browser's own "Always ask you where to save files" setting is how to get a dialog.
   The default folder is a folder handle kept in IndexedDB; it only says where the dialog starts.
   ═══════════════════════════════════════════════════════════ */
const SavePrefs=(()=>{
  const KEY='trefunge98-savepref';
  const P={ask:true,gz:true,dir:null,
    canPick:typeof window.showSaveFilePicker==='function',canDir:typeof window.showDirectoryPicker==='function',
    setAsk(v){P.ask=!!v;P.store();},setGz(v){P.gz=!!v;P.store();},
    store(){try{localStorage.setItem(KEY,JSON.stringify({ask:P.ask,gz:P.gz}));}catch(e){}},
    async setDir(h){P.dir=h||null;try{await kv('readwrite',s=>h?s.put(h,'saveDir'):s.delete('saveDir'));}catch(e){}},
    load(){return kv('readonly',s=>s.get('saveDir')).then(h=>{P.dir=h||null;}).catch(()=>{});}};
  try{const s=JSON.parse(localStorage.getItem(KEY)||'{}');if(s.ask===false)P.ask=false;if(s.gz===false)P.gz=false;}catch(e){}
  const db=()=>new Promise((res,rej)=>{try{const r=indexedDB.open('trefunge98-prefs',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);}catch(e){rej(e);}});
  const kv=async(mode,fn)=>{const d=await db();try{return await new Promise((res,rej)=>{const tx=d.transaction('kv',mode),rq=fn(tx.objectStore('kv'));tx.oncomplete=()=>res(rq&&rq.result);tx.onerror=tx.onabort=()=>rej(tx.error);});}finally{d.close();}};
  return P;
})();
// Save a file under a suggested name: true once it is saved or handed to the browser, false if the person cancelled the dialog.
// data is text, bytes, or a promise of either (the dialog opens straight away, while the data is still being made).
async function saveFile(data,fn,what,mime){
  if(SavePrefs.ask&&SavePrefs.canPick){
    try{
      const ext=(/\.[A-Za-z0-9]{1,15}$/.exec(fn)||['.txt'])[0].toLowerCase();
      const o={suggestedName:fn,types:[{description:what,accept:{[mime]:[ext]}}]};
      if(SavePrefs.dir)o.startIn=SavePrefs.dir;else o.id='trefunge-save';   // no default folder: the browser reopens where the last save went
      const [h,d]=await Promise.all([window.showSaveFilePicker(o),data]);
      const w=await h.createWritable();await w.write(d);await w.close();
      return true;
    }catch(e){if(e&&e.name==='AbortError')return false;}   // anything else (not allowed here, can't write): fall back to a download
  }
  downloadData(await data,fn,mime);return true;
}
(function(){   // Files panel: Saving
  const chk=document.getElementById('chkAskSave'),gzc=document.getElementById('chkGzSave'),note=document.getElementById('saveNote'),row=document.getElementById('saveDirRow'),nm=document.getElementById('saveDirName');
  if(!chk)return;
  const show=()=>{
    chk.disabled=!SavePrefs.canPick;chk.checked=SavePrefs.canPick&&SavePrefs.ask;gzc.checked=SavePrefs.gz;
    note.textContent=SavePrefs.canPick
      ?'Opens the browser\'s save dialog. It starts in the default folder below, or where you saved last.'
      :'This browser gives pages no save dialog, so saves go to the downloads folder. In Firefox or Waterfox, turn on "Always ask you where to save files" in Settings > General > Downloads.';
    row.style.display=(SavePrefs.canPick&&SavePrefs.canDir)?'flex':'none';
    nm.textContent=SavePrefs.dir?(SavePrefs.dir.name||'(chosen folder)'):'none (last used)';
  };
  chk.onchange=()=>SavePrefs.setAsk(chk.checked);
  gzc.onchange=()=>SavePrefs.setGz(gzc.checked);
  document.getElementById('btnSaveDir').onclick=async()=>{try{await SavePrefs.setDir(await window.showDirectoryPicker({id:'trefunge-savedir'}));}catch(e){}show();};
  document.getElementById('btnSaveDirClear').onclick=async()=>{await SavePrefs.setDir(null);show();};
  show();SavePrefs.load().then(show);
})();

/* ═══════════════════════════════════════════════════════════
   ASCII CHART
   ═══════════════════════════════════════════════════════════ */
const CTRL_NAMES=['NUL','SOH','STX','ETX','EOT','ENQ','ACK','BEL','BS','HT','LF','VT','FF','CR','SO','SI','DLE','DC1','DC2','DC3','DC4','NAK','SYN','ETB','CAN','EM','SUB','ESC','FS','GS','RS','US'];
function buildAsciiPanel(){
  const cont=document.getElementById('asciicontent');
  const inp='<div style="margin-bottom:8px;display:flex;gap:4px;align-items:center">'+
    '<span style="font-size:0.78em;color:var(--text-dim)">Value:</span>'+
    '<input id="asciiNumIn" type="number" min="0" max="2147483647" placeholder="0 to 2147483647" style="flex:1;background:var(--input-bg);border:1px solid var(--border);color:var(--text);padding:2px 5px;border-radius:var(--btn-radius,3px);font-size:0.78em;outline:none">'+
    '<span id="asciiNumPreview" style="font-size:0.78em;color:var(--text-muted);min-width:2.5em;text-align:center"></span>'+
    '<button class="small" id="asciiNumPaste">⬇ Paste</button>'+
    '</div>';
  let h=inp;
  h+='<div style="font-size:0.78em;color:var(--text-dim);letter-spacing:1px;text-transform:uppercase;margin-bottom:5px">Control 0–31, 127 — click ⬇ to paste</div><div class="ctrl-grid">';
  h+='<div class="ctrl-cell"><div class="ctrl-info"><div class="ctrl-dec">0 / 0x00</div><div class="ctrl-name">NUL</div></div><button class="small" onclick="pasteCharAtCursor(0)">⬇</button></div>';
  for(let i=1;i<=31;i++)h+='<div class="ctrl-cell"><div class="ctrl-info"><div class="ctrl-dec">'+i+' / 0x'+i.toString(16).padStart(2,'0')+'</div><div class="ctrl-name">'+CTRL_NAMES[i]+'</div></div><button class="small" onclick="pasteCharAtCursor('+i+')">⬇</button></div>';
  h+='<div class="ctrl-cell"><div class="ctrl-info"><div class="ctrl-dec">127 / 0x7F</div><div class="ctrl-name">DEL</div></div><button class="small" onclick="pasteCharAtCursor(127)">⬇</button></div></div>';
  h+='<div style="font-size:0.78em;color:var(--text-dim);letter-spacing:1px;text-transform:uppercase;margin:8px 0 5px">Printable 32–126 — click to paste</div><div class="ascii-grid">';
  for(let i=32;i<=126;i++){const ch=i===32?'SP':escHtml(String.fromCharCode(i));h+='<div class="ascii-cell printable" onclick="pasteCharAtCursor('+i+')" title="'+i+'"><span class="acode">'+i+'</span><span class="achar">'+ch+'</span></div>';}
  h+='</div>';
  cont.innerHTML=h;
  document.getElementById('asciiNumIn').addEventListener('input',function(){
    const v=parseInt(this.value);
    const el=document.getElementById('asciiNumPreview');
    if(!isNaN(v)&&v>=32&&v<127)el.textContent=String.fromCharCode(v);
    else if(!isNaN(v))el.textContent='#'+v.toString(16).padStart(2,'0').toUpperCase();
    else el.textContent='';
  });
  document.getElementById('asciiNumIn').addEventListener('keydown',function(e){
    if(e.key==='Enter')pasteCharAtCursor(parseInt(this.value)||0);
  });
  document.getElementById('asciiNumPaste').addEventListener('click',function(){
    pasteCharAtCursor(parseInt(document.getElementById('asciiNumIn').value)||0);
  });
}

/* ═══════════════════════════════════════════════════════════
   QUICK REFERENCE
   ═══════════════════════════════════════════════════════════ */
const REF=[
  {title:'Movement',rows:[['>','Go right (east)'],['<','Go left (west)'],['v','Go down (south)'],['^','Go up (north)'],['h','Go high (+z)'],['l','Go low (−z)'],['?','Random direction (6-way)'],['r','Reflect (reverse delta)'],['z','No-op'],['x','(z,y,x) → set delta to vector']]},
  {title:'Conditionals',rows:[['_','(v) → right if 0, left otherwise'],['|','(v) → down if 0, up otherwise'],['m','(v) → high if 0, low otherwise'],['w','(b,a) → turn left/right/straight based on a vs b']]},
  {title:'Turns',rows:[['[','Turn 90° left (CCW)'],[']','Turn 90° right (CW)']]},
  {title:'Arithmetic',rows:[['+','(b,a) → a+b'],['-','(b,a) → a−b'],['*','(b,a) → a×b'],['/','(b,a) → a÷b (trunc)'],['%','(b,a) → a mod b'],['`','(b,a) → 1 if a>b, else 0'],['!','(v) → logical NOT']]},
  {title:'Stack',rows:[['0–9','Push digit'],['a–f','Push 10–15'],['$','Pop and discard'],[':','Duplicate top'],['\\','Swap top two'],['n','Clear stack']]},
  {title:'I/O',rows:[['.','(v) → output as integer'],[',','(v) → output as ASCII char'],['~','→ read one char (reflect if empty)'],['&','→ read integer (reflect if empty)']]},
  {title:'String Mode',rows:[['"','Toggle string mode — push char codes until next "'],[`'`,'Fetch — push code of next cell, skip it'],['s','Store — write to next cell, skip it']]},
  {title:'Flow',rows:[['#','Trampoline — skip next cell'],[';','Jump — skip until next ;'],['j','(n) → jump n cells'],['k','(n) → execute next instruction n times']]},
  {title:'Storage',rows:[['g','(z,y,x) → get cell value'],['p','(z,y,x,v) → put value in cell'],['{','(n) → open stack frame'],['}',' (n) → close stack frame'],['u','(n) → transfer between TOSS/SOSS']]},
  {title:'Concurrency & System',rows:[['t','Fork IP (reversed delta)'],['@','Kill this IP'],['q','(rc) → quit program'],['y','(n) → push system info'],['(','(n,…) → load fingerprint'],[')',  '(n,…) → unload fingerprint']]},
];
function buildRefPanel(){
  const cont=document.getElementById('refcontent');let h='';
  for(const sec of REF){h+=`<div class="ref-section"><div class="ref-title">${sec.title}</div>`;for(const[ch,desc]of sec.rows)h+=`<div class="ref-row"><span class="ref-char">${escHtml(ch)}</span><span class="ref-desc">${escHtml(desc)}</span></div>`;h+='</div>';}
  cont.innerHTML=h;
}

/* ═══════════════════════════════════════════════════════════
   THEME GRID IN OPTIONS
   ═══════════════════════════════════════════════════════════ */
function buildThemeGrid(){
  const grid=document.getElementById('themeGrid');
  grid.innerHTML='';
  for(const[key,t]of Object.entries(THEMES)){
    const btn=document.createElement('div');btn.className='theme-btn';btn.dataset.themeKey=key;
    if(key===currentThemeKey)btn.classList.add('active');
    btn.textContent=t.name;
    // give each button a preview feel using the theme's own colors
    btn.style.background=t.vars['--btn-bg'];
    btn.style.color=t.vars['--text'];
    btn.style.border=`1px solid ${t.vars['--border']}`;
    btn.onclick=()=>applyTheme(key);
    grid.appendChild(btn);
  }
}

/* ═══════════════════════════════════════════════════════════
   BLUEPRINT IMPORT / EXPORT
   ═══════════════════════════════════════════════════════════ */
document.getElementById('btnBPExport').onclick=()=>{if(!blueprints.length){alert('No blueprints to export.');return;}const fn=prompt('Save blueprints as:','blueprints.json');if(fn)downloadText(JSON.stringify({format:'trefunge98-blueprints',blueprints},null,2),fn);};
document.getElementById('btnBPPaste').onclick=()=>{
  const modal=document.getElementById('bpPasteModal');
  document.getElementById('bpPasteNameIn').value=`Blueprint ${blueprints.length+1}`;
  document.getElementById('bpPasteTA').value='';
  modal.classList.add('open');
  setTimeout(()=>document.getElementById('bpPasteTA').focus(),50);
};
document.getElementById('btnBPPasteCancel').onclick=()=>document.getElementById('bpPasteModal').classList.remove('open');
document.getElementById('bpPasteModal').addEventListener('mousedown',e=>{if(e.target===document.getElementById('bpPasteModal'))document.getElementById('bpPasteModal').classList.remove('open');});
document.getElementById('btnBPPasteOK').onclick=()=>{
  const text=document.getElementById('bpPasteTA').value;
  const name=document.getElementById('bpPasteNameIn').value.trim()||`Blueprint ${blueprints.length+1}`;
  const cells=[];
  if(document.getElementById('bpPasteModal').dataset.mode==='clipboard'){
    const name=document.getElementById('bpPasteNameIn').value.trim()||`Blueprint ${blueprints.length+1}`;
    const desc=document.getElementById('bpPasteTA').value.trim();
    blueprints.push({name,description:desc,cells:cloneClipCells(_clipboard.cells,true)});   // keeps only the metadata flagged blueprint sensitive
    document.getElementById('bpPasteModal').dataset.mode='';
    document.getElementById('bpPasteTA').placeholder='Paste code here…';
    document.getElementById('bpPasteTA').style.height='';
    if(!panels.bp.open){panels.bp.open=true;applyPanelStates();resizeCanvas();}
    refresh();
    document.getElementById('bpPasteModal').classList.remove('open');
    return;
  }
  text.split('\n').forEach((line,row)=>{
    // strip \r if present
    const l=line.endsWith('\r')?line.slice(0,-1):line;
    for(let col=0;col<l.length;col++){
      const code=l.charCodeAt(col);
      if(code!==32)cells.push({dx:col,dy:row,dz:0,code});
    }
  });
  if(!cells.length){alert('No non-space cells found.');return;}
  blueprints.push({name,cells});
  if(!panels.bp.open){panels.bp.open=true;applyPanelStates();resizeCanvas();}
  refresh();
  document.getElementById('bpPasteModal').classList.remove('open');
};
document.getElementById('btnBPImport').onclick=()=>document.getElementById('bpFileInput').click();
document.getElementById('bpFileInput').onchange=e=>{
  const file=e.target.files[0];if(!file)return;
  const reader=new FileReader();reader.onload=ev=>{try{const obj=JSON.parse(ev.target.result);if(obj.format==='trefunge98-blueprints'&&Array.isArray(obj.blueprints)){blueprints.push(...obj.blueprints);if(!panels.bp.open){panels.bp.open=true;applyPanelStates();resizeCanvas();}refresh();}else alert('Not a valid blueprint file.');}catch(err){alert('Could not parse: '+err.message);}};
  reader.readAsText(file);e.target.value='';
};

/* ═══════════════════════════════════════════════════════════
   BUTTON WIRING
   ═══════════════════════════════════════════════════════════ */
// Fungeoid dims selector
const DIMS_NOTES={
  1:'<b>1D — Unefunge-98:</b> g/p pop (x) only; { } save 1-component offset; h/l/|/m reflect; ? picks ±x only.',
  2:'<b>2D — Befunge-98:</b> g/p pop (y,x); { } save 2-component offset; h/l reflect; ? picks from 4 dirs; \\f treated as cell char on load.',
  3:'<b>3D — Trefunge-98:</b> g/p pop (z,y,x); { } save 3-component offset; h/l work; ? picks from 6 dirs; \\f separates z-planes on load.',
};
function setDims(d){
  fungeDims=d;
  [1,2,3].forEach(n=>{document.getElementById('btnDims'+n).className='small'+(n===d?' active':'');});
  document.getElementById('dimsNote').innerHTML=DIMS_NOTES[d];
  // (doesn't change data, only affects future loads and execution)
  // Fewer than 3 dimensions: no XZ/YZ views, no slice axis, no Z (or Y) jump field.
  enforceDims();
  const g3=document.getElementById('grp3d');if(g3)g3.style.display=d>=3?'flex':'none';
  const jz=document.getElementById('jumpZ');if(jz)jz.style.display=d>=3?'':'none';
  const jy=document.getElementById('jumpY');if(jy)jy.style.display=d>=2?'':'none';
  setViewMode(viewMode);
}
document.getElementById('btnDims1').onclick=()=>setDims(1);
document.getElementById('btnDims2').onclick=()=>setDims(2);
document.getElementById('btnDims3').onclick=()=>setDims(3);

document.getElementById('chkNegSpace').onchange=e=>{negSpace=e.target.checked;};
document.getElementById('chkFlowGhost').onchange=e=>{showFlowGhost=e.target.checked;_toggleBtn('btnFlowGhost',showFlowGhost);if(!showFlowGhost){_hoverCell=null;drawGrid();}};
document.getElementById('chkHotpath').onchange=e=>{showHotpath=e.target.checked;_toggleBtn('btnHotpath',showHotpath);drawGrid();};
document.getElementById('hpMono').onchange=()=>{hotpathIpColor=false;drawGrid();};
document.getElementById('hpIpColor').onchange=()=>{hotpathIpColor=true;drawGrid();};
document.getElementById('chkPgFlash').onchange=e=>{showPgFlash=e.target.checked;_toggleBtn('btnPgFlash',showPgFlash);drawGrid();};
document.getElementById('chkRunReset').onchange=e=>{runReset=e.target.checked;};
document.getElementById('btnStep').onclick=doStep;
document.getElementById('btnWalk').onclick=doWalk;
document.getElementById('btnRun').onclick=doRun;
document.getElementById('btnReset').onclick=doReset;
document.getElementById('speedInput').oninput=e=>{speed=Math.max(1,Math.min(9999,parseInt(e.target.value)||1));if(execMode==='walking'){doWalk();doWalk();}};
document.getElementById('speedInput').onblur=e=>{const v=Math.max(1,Math.min(9999,parseInt(e.target.value)||1));speed=v;e.target.value=v;};
document.getElementById('btnAuto').onclick=()=>{autoDir=!autoDir;autoDirStringPaused=false;autoDirSkipNext=false;renderWriteDirs();canvas.focus();};
document.getElementById('btnLoad').onclick=()=>document.getElementById('fileInput').click();
document.getElementById('fileInput').onchange=e=>{const file=e.target.files[0];if(!file)return;const r=new FileReader();r.onload=async ev=>{let bytes=new Uint8Array(ev.target.result);let s=null;
  if(bytes[0]===0x1f&&bytes[1]===0x8b){try{bytes=await gunzipBytes(bytes);}catch(err){}}   // a .tf126 is gzip; if that fails, read the bytes as they are
  // Our saves (.tf126, JSON text inside, gzipped; older uncompressed saves and .json saves still load, they are just not listed in the file picker) are UTF-8 (notes can hold any text).
  // Programs are raw bytes (one byte = one cell), so those are read byte-per-char.
  try{const u=new TextDecoder('utf-8',{fatal:true}).decode(bytes);if(u.trimStart().startsWith('{')){const o=JSON.parse(u);if(o&&o.format==='trefunge98')s=u;}}catch(err){}
  if(s===null){s='';for(const b of bytes)s+=String.fromCharCode(b);}
  loadFileText(s);tabs[activeTabIdx].name=file.name.replace(/\.(b98|tf126|json|txt)$/i,'');_markExported();renderTabBar();};r.readAsArrayBuffer(file);e.target.value='';};
document.getElementById('btnClear').onclick=()=>{document.getElementById('btnClear').style.display='none';document.getElementById('clearconfirm').style.display='flex';};
document.getElementById('btnClearYes').onclick=()=>{undoableClear();cursorX=null;selSet=new Set();document.getElementById('btnClear').style.display='';document.getElementById('clearconfirm').style.display='none';refresh();};
document.getElementById('btnClearNo').onclick=()=>{document.getElementById('btnClear').style.display='';document.getElementById('clearconfirm').style.display='none';};
document.getElementById('btnExportB98').onclick=async()=>{const base=tabs[activeTabIdx].name.replace(/\.b98$/i,'').replace(/[\\/:*?"<>|]/g,'_');const fn=(SavePrefs.ask&&SavePrefs.canPick)?base+'.b98':prompt('Save as:',base+'.b98');if(fn&&await saveFile(editSpace.exportB98(),fn,'Befunge-98 source','text/plain'))_markExported();};
document.getElementById('btnExportJSON').onclick=async()=>{const base=tabs[activeTabIdx].name.replace(/\.(tf126|json)$/i,'').replace(/[\\/:*?"<>|]/g,'_');const fn=(SavePrefs.ask&&SavePrefs.canPick)?base+'.tf126':prompt('Save as:',base+'.tf126');if(fn){const obj=editSpace.saveObject();obj.options={dims:fungeDims,negSpace};obj.annotations=[...annotations.entries()].map(([k,v])=>{const[x,y,z]=k.split(',').map(Number);return{x,y,z,...v};});obj.cellflags=cellFlagsToJSON(cellFlags);obj.breakpoints=breakpointsToJSON(breakpoints);const text=FungeSpace.saveText(obj),gz=SavePrefs.gz;if(await(gz?saveFile(gzipBytes(text),fn,'Trefunge-98 save (gzip)','application/gzip'):saveFile(text,fn,'Trefunge-98 save (text)','text/plain')))_markExported();}};
document.getElementById('btnZm').onclick=()=>{stepSlice(-1);refresh();};
document.getElementById('btnZp').onclick=()=>{stepSlice(1);refresh();};
document.getElementById('btnX10m').onclick=()=>{scrollView(-10,0);refresh();};
document.getElementById('btnX1m').onclick=()=>{scrollView(-1,0);refresh();};
document.getElementById('btnX1p').onclick=()=>{scrollView(1,0);refresh();};
document.getElementById('btnX10p').onclick=()=>{scrollView(10,0);refresh();};
document.getElementById('btnY10m').onclick=()=>{scrollView(0,-10);refresh();};
document.getElementById('btnY1m').onclick=()=>{scrollView(0,-1);refresh();};
document.getElementById('btnY1p').onclick=()=>{scrollView(0,1);refresh();};
document.getElementById('btnY10p').onclick=()=>{scrollView(0,10);refresh();};
document.getElementById('btnHome').onclick=()=>{vx=0;vy=0;vz=0;refresh();};
function _toggleBtn(id,state){document.getElementById(id).style.background=state?'color-mix(in srgb,var(--active-bg) 80%,transparent)':'';}
document.getElementById('btnFlowGhost').onclick=()=>{showFlowGhost=!showFlowGhost;_toggleBtn('btnFlowGhost',showFlowGhost);document.getElementById('chkFlowGhost').checked=showFlowGhost;if(!showFlowGhost){_hoverCell=null;}drawGrid();};
document.getElementById('btnHotpath').onclick=()=>{showHotpath=!showHotpath;_toggleBtn('btnHotpath',showHotpath);document.getElementById('chkHotpath').checked=showHotpath;drawGrid();};
document.getElementById('btnPgFlash').onclick=()=>{showPgFlash=!showPgFlash;_toggleBtn('btnPgFlash',showPgFlash);document.getElementById('chkPgFlash').checked=showPgFlash;drawGrid();};
document.getElementById('btnUndo').onclick=doUndo;
document.getElementById('btnRedo').onclick=doRedo;
document.getElementById('btnGoto').onclick=()=>openFindBar();
// Global Ctrl+Z/Y and Ctrl+F
document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey))return;
  if(e.key==='f'||e.key==='F'){openFindBar();e.preventDefault();return;}
  if(document.activeElement&&['INPUT','TEXTAREA'].includes(document.activeElement.tagName))return;
  if(appMode==='edit'&&e.key==='z'&&!e.shiftKey){doUndo();e.preventDefault();}
  else if(appMode==='edit'&&(e.key==='y'||e.key==='Z')){doRedo();e.preventDefault();}
});

/* ═══ FIND / JUMP BAR ═══ */
function openFindBar(){
  document.getElementById('findbar').classList.add('open');
  document.getElementById('findCharIn').focus();
}
function closeFindBar(){
  document.getElementById('findbar').classList.remove('open');
  findChar=null;findMatches=[];findIdx=0;
  document.getElementById('findMatchCount').textContent='no matches';
  drawGrid();
}
function runFind(){
  const v=document.getElementById('findCharIn').value;
  findChar=v.length?v.charCodeAt(0):null;
  findMatches=[];findIdx=0;
  if(findChar===null){document.getElementById('findMatchCount').textContent='no matches';drawGrid();return;}
  const space=appMode==='run'&&interp?interp.space:editSpace;
  // Collect all matches across all z levels
  for (const [k, code] of space.data) {
    if (code === findChar) {
     const [x = 0, y = 0, z = 0] = k.split('|').map(Number);
    if (!isNaN(x) && !isNaN(y) && !isNaN(z)) {
      findMatches.push(`${x},${y},${z}`);
      } else {
      console.warn('Skipping malformed key:', k);
      }
    }
  }
  // Cells outside this fungeoid (z≠0 in 2D, y or z≠0 in 1D) can't be shown, so don't offer them
  if(fungeDims<3)findMatches=findMatches.filter(k=>{const p=k.split(',').map(Number);return p[2]===0&&(fungeDims>1||p[1]===0);});
  // Sort by z,y,x
  findMatches.sort((a,b)=>{const[ax,ay,az]=a.split(',').map(Number);const[bx,by,bz]=b.split(',').map(Number);return az!==bz?az-bz:ay!==by?ay-by:ax-bx;});
  document.getElementById('findMatchCount').textContent=findMatches.length?`${findIdx+1}/${findMatches.length}`:'no matches';
  if(findMatches.length)gotoFindMatch();
  refresh();
}
function gotoFindMatch(){
  if(!findMatches.length)return;
  const[x,y,z]=findMatches[findIdx].split(',').map(Number);
  centerOn(x,y,z);
  document.getElementById('findMatchCount').textContent=`${findIdx+1}/${findMatches.length}`;
  drawGrid();
}
document.getElementById('findCharIn').oninput=runFind;
document.getElementById('btnFindPrev').onclick=()=>{if(!findMatches.length)return;findIdx=(findIdx-1+findMatches.length)%findMatches.length;gotoFindMatch();};
document.getElementById('btnFindNext').onclick=()=>{if(!findMatches.length)return;findIdx=(findIdx+1)%findMatches.length;gotoFindMatch();};
document.getElementById('btnFindClose').onclick=closeFindBar;
document.getElementById('fmFind').onchange=()=>{document.getElementById('findCharGroup').style.display='flex';document.getElementById('findJumpGroup').style.display='none';};
document.getElementById('fmJump').onchange=()=>{document.getElementById('findCharGroup').style.display='none';document.getElementById('findJumpGroup').style.display='flex';};
document.getElementById('btnJumpGo').onclick=()=>{
  const x=parseInt(document.getElementById('jumpX').value)||0;
  const y=parseInt(document.getElementById('jumpY').value)||0;
  const z=parseInt(document.getElementById('jumpZ').value)||(cursorZ!==null?cursorZ:vz);
  cursorX=_clampV(x);cursorY=_clampV(y);cursorZ=_clampV(z);clampCursorDims();followCursor();canvas.focus();refresh();
};
// Close findbar on Escape
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.getElementById('findbar').classList.contains('open')){closeFindBar();}});

/* ═══ MOUSEWHEEL ZOOM ═══ */
canvas.addEventListener('wheel',e=>{
  e.preventDefault();
  const delta=e.deltaY>0?-1:1;
  cellSize=Math.max(4,Math.min(40,cellSize+delta));
  document.getElementById('optCellSize').value=cellSize;
  document.getElementById('optCellSizeLabel').textContent=cellSize;
  resizeCanvas();
},{passive:false});

/* ═══ BREAKPOINTS ═══ */
function toggleBreakpoint(x,y,z){
  const idx=breakpoints.findIndex(bp=>bp.x===x&&bp.y===y&&bp.z===z);
  if(idx>=0){breakpoints.splice(idx,1);}
  else{breakpoints.push({id:_bpNextId++,x,y,z,enabled:true,cond:{vel:false,dx:0,dy:0,dz:0,top:null,tick:null},act:{break:true,logOnly:false,fullDump:false,trace:false,traceTarget:'hit',traceOn:true,inject:''}});}
  if(interp)interp.breakpoints=breakpoints.filter(bp=>bp.enabled).map(bp=>({...bp}));
  drawGrid();
}
function openBpConfig(bp){
  const el=document.getElementById('bpConfig');
  document.getElementById('bpConfigTitle').textContent=`Breakpoint @ ${bp.x},${bp.y},${bp.z}`;
  el._bp=bp;
  // Fill conditions
  document.getElementById('bpCondVel').checked=bp.cond.vel;
  document.getElementById('bpVelDx').value=bp.cond.dx??0;
  document.getElementById('bpVelDy').value=bp.cond.dy??0;
  document.getElementById('bpVelDz').value=bp.cond.dz??0;
  document.getElementById('bpCondTop').checked=bp.cond.top!==null;
  document.getElementById('bpTopVal').value=bp.cond.top??0;
  document.getElementById('bpCondTick').checked=bp.cond.tick!==null;
  document.getElementById('bpTickOp').value=bp.cond.tick?.op??'<';
  document.getElementById('bpTickVal').value=bp.cond.tick?.n??0;
  // Fill actions
  document.getElementById('bpActBreak').checked=bp.act.break;
  document.getElementById('bpActLog').checked=bp.act.logOnly;
  document.getElementById('bpActFullDump').checked=bp.act.fullDump;
  document.getElementById('bpActTrace').checked=bp.act.trace;
  document.getElementById('bpTraceTarget').value=bp.act.traceTarget;
  document.getElementById('bpTraceDir').value=bp.act.traceOn?'1':'0';
  document.getElementById('bpCpChk').checked=!!bp.cp;
  document.getElementById('bpBpChk').checked=!!bp.bps;
  document.getElementById('bpActInject').checked=!!bp.act.inject;
  document.getElementById('bpInjectVals').value=bp.act.inject||'';
  // Position near cursor
  const r=canvas.getBoundingClientRect();
  el.style.left=Math.min(r.left+80,window.innerWidth-330)+'px';
  el.style.top=Math.min(r.top+40,window.innerHeight-350)+'px';
  el.classList.add('open');
}
function saveBpConfig(){
  const el=document.getElementById('bpConfig');const bp=el._bp;if(!bp)return;
  bp.cond.vel=document.getElementById('bpCondVel').checked;
  bp.cond.dx=parseInt(document.getElementById('bpVelDx').value)||0;
  bp.cond.dy=parseInt(document.getElementById('bpVelDy').value)||0;
  bp.cond.dz=parseInt(document.getElementById('bpVelDz').value)||0;
  bp.cond.top=document.getElementById('bpCondTop').checked?parseInt(document.getElementById('bpTopVal').value)||0:null;
  bp.cond.tick=document.getElementById('bpCondTick').checked?{op:document.getElementById('bpTickOp').value,n:parseInt(document.getElementById('bpTickVal').value)||0}:null;
  bp.act.break=document.getElementById('bpActBreak').checked;
  bp.act.logOnly=document.getElementById('bpActLog').checked;
  bp.act.fullDump=document.getElementById('bpActFullDump').checked;
  bp.act.trace=document.getElementById('bpActTrace').checked;
  bp.act.traceTarget=document.getElementById('bpTraceTarget').value;
  bp.act.traceOn=document.getElementById('bpTraceDir').value==='1';
  bp.act.inject=document.getElementById('bpActInject').checked?document.getElementById('bpInjectVals').value:'';
  bp.cp=document.getElementById('bpCpChk').checked;
  bp.bps=document.getElementById('bpBpChk').checked;
  if(interp)interp.breakpoints=breakpoints.filter(b=>b.enabled).map(b=>({...b}));
}
document.getElementById('btnBpClose').onclick=()=>{saveBpConfig();document.getElementById('bpConfig').classList.remove('open');};
document.getElementById('btnBpDelete').onclick=()=>{
  const bp=document.getElementById('bpConfig')._bp;
  if(bp)breakpoints.splice(breakpoints.indexOf(bp),1);
  document.getElementById('bpConfig').classList.remove('open');
  if(interp)interp.breakpoints=breakpoints.filter(b=>b.enabled).map(b=>({...b}));
  drawGrid();
};
document.getElementById('btnBpDisable').onclick=()=>{
  const bp=document.getElementById('bpConfig')._bp;
  if(bp){bp.enabled=!bp.enabled;document.getElementById('btnBpDisable').textContent=bp.enabled?'Disable':'Enable';}
  if(interp)interp.breakpoints=breakpoints.filter(b=>b.enabled).map(b=>({...b}));
  drawGrid();
};
document.addEventListener('mousedown',e=>{
  const bp=document.getElementById('bpConfig');
  if(bp.classList.contains('open')&&!bp.contains(e.target))saveBpConfig();
});

/* ═══ Note editor ═══ */
const NOTE_COLORS=[
  {hex:'#f0c040',label:'Note'},
  {hex:'#f08030',label:'Warning'},
  {hex:'#e04040',label:'Bug'},
  {hex:'#44cc88',label:'Entry'},
  {hex:'#4488ff',label:'Data'},
  {hex:'#aa66ff',label:'Fingerprint'},
  {hex:'#33cccc',label:'Todo'},
  {hex:'#888899',label:'Dead'},
];

// A note can cover a chunk of cells (see NOTE AREAS in app-state.js). With the cursor cell inside a multi-cell
// selection, the editor offers to cover the whole selection. Opened on a cell that is covered by an area note
// (and has no note of its own), it edits that note, and offers to keep or drop its outline.
let _noteRects=null;   // the area the checkbox in the open editor stands for, or null
function openNoteEditor(x,y,z){
  let key=`${x},${y},${z}`;
  let found=annotations.get(key);
  const row=document.getElementById('noteAreaRow'),chk=document.getElementById('noteAreaChk'),txt=document.getElementById('noteAreaTxt');
  _noteRects=null;chk.disabled=false;chk.checked=true;row.style.display='none';
  if(selSet.size>1&&selSet.has(key)){
    const rs=noteAreaFromKeys(selSet);
    row.style.display='flex';
    if(rs.length<=NOTE_MAX_RECTS){_noteRects=rs;txt.textContent=`Cover the selection (${selSet.size} cells) and outline it`;}
    else{chk.disabled=true;chk.checked=false;txt.textContent='Selection is too scattered to outline';}
  }else{
    if(!found){const f=noteAt(x,y,z);if(f){key=f.key;found=f.a;}}
    if(found&&found.area){_noteRects=found.area;row.style.display='flex';txt.textContent=`Keep the outlined area (${noteAreaCount(found.area)} cells)`;}
  }
  const existing=found||{note:'',color:'#f0c040'};
  const setTitle=()=>{document.getElementById('noteTitle').textContent=(_noteRects&&chk.checked)?'Area Note':'Cell Note';};
  chk.onchange=setTitle;setTitle();
  const modal=document.getElementById('noteModal');
  modal.dataset.key=key;
  document.getElementById('noteTA').value=existing.note;
  document.getElementById('noteCpChk').checked=!!existing.cp;
  document.getElementById('noteBpChk').checked=!!existing.bps;
  // set active color
  document.querySelectorAll('.note-color-swatch').forEach(s=>{
    s.classList.toggle('active',s.dataset.color===existing.color);
  });
  document.getElementById('noteModal').classList.add('open');
  setTimeout(()=>document.getElementById('noteTA').focus(),50);
}

// ── Initial-value dialog (pasting cells flagged "Initial value"; see the code map in app-state.js) ──
// Text a box starts with for a cell value, and the value a box's text means (one character, or #n for a number).
function _initText(code){return code==null||code===32?'':(code>32&&code<127)?String.fromCharCode(code):'#'+code;}
// What a box means. Empty: the blueprint's own value. One character: that character (so "5" is the character 5).
// A number of two or more digits, or negative (65, -3): that value. #n: the value n, which is how to write a single
// digit as a value (#5), or a value with no key to type. Anything else is refused (the box turns red).
function _initParse(s,def){
  if(s==='')return{ok:true,code:def};
  const m=/^#(-?\d+)$/.exec(s),n=m?m[1]:/^(-\d+|\d{2,})$/.test(s)?s:null;
  if(n!==null){const v=parseInt(n,10);return(v>=-2147483648&&v<=2147483647)?{ok:true,code:v}:{ok:false};}
  return[...s].length===1?{ok:true,code:s.codePointAt(0)}:{ok:false};
}
function _initShow(code){return code==null?'nothing':code+(code>32&&code<127?'  ('+String.fromCharCode(code)+')':'');}
let _initDone=null;
function openInitDialog(cells,ox,oy,oz,done){
  const list=document.getElementById('initList');list.innerHTML='';
  const boxes=[];
  cells.forEach(c=>{
    const row=document.createElement('div');row.style.cssText='display:flex;flex-direction:column;gap:2px;';
    const head=document.createElement('div');head.style.cssText='font-size:0.78em;color:var(--text);display:flex;gap:8px;align-items:center';
    const where=document.createElement('span');where.style.cssText='color:var(--text-dim);white-space:nowrap';where.textContent=fmtCoord(ox+c.dx,oy+c.dy,oz+c.dz);
    const inp=document.createElement('input');inp.type='text';inp.value=_initText(c.code);inp.style.cssText='width:90px;background:var(--input-bg);border:1px solid var(--border);color:var(--text);font-family:monospace;padding:2px 4px;border-radius:3px';
    inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();document.getElementById('btnInitOK').click();}else if(e.key==='Escape'){e.preventDefault();document.getElementById('btnInitCancel').click();}e.stopPropagation();};
    const show=document.createElement('span');show.style.cssText='color:var(--text-muted);font-size:0.9em;white-space:nowrap';
    const upd=()=>{const r=_initParse(inp.value,c.code);inp.style.borderColor=r.ok?'':'#d44';show.textContent=r.ok?'= '+_initShow(r.code):'not a value';};
    inp.oninput=upd;upd();
    head.append(where,inp,show);
    const what=document.createElement('div');what.style.cssText='font-size:0.75em;color:var(--text-muted);white-space:pre-wrap';what.textContent=c.label||'(no note on this cell)';
    row.append(head,what);list.appendChild(row);boxes.push([c,inp]);
  });
  _initDone=()=>{
    const vals=new Map();let bad=false;
    for(const[c,inp] of boxes){const r=_initParse(inp.value,c.code);if(r.ok)vals.set(c,r.code);else{bad=true;inp.style.borderColor='#d44';}}
    if(bad)return false;
    done(vals);return true;
  };
  document.getElementById('initModal').classList.add('open');
  setTimeout(()=>boxes[0][1].select(),50);
}
document.getElementById('btnInitOK').onclick=()=>{const d=_initDone;if(!d||d()===false)return;_initDone=null;document.getElementById('initModal').classList.remove('open');};
document.getElementById('btnInitCancel').onclick=()=>{_initDone=null;document.getElementById('initModal').classList.remove('open');};
document.getElementById('initModal').addEventListener('mousedown',e=>{if(e.target===document.getElementById('initModal'))document.getElementById('btnInitCancel').click();});

document.getElementById('btnNoteSave').onclick=()=>{
  const key=document.getElementById('noteModal').dataset.key;
  const note=document.getElementById('noteTA').value.trim();
  const active=document.querySelector('.note-color-swatch.active');
  const color=active?active.dataset.color:'#f0c040';
  const entry={note,color};
  if(document.getElementById('noteCpChk').checked)entry.cp=true;
  if(document.getElementById('noteBpChk').checked)entry.bps=true;
  if(_noteRects&&document.getElementById('noteAreaChk').checked)entry.area=_noteRects;
  if(note)annotations.set(key,entry);
  else annotations.delete(key);
  document.getElementById('noteModal').classList.remove('open');
  refresh();
};

document.getElementById('btnNoteDelete').onclick=()=>{
  annotations.delete(document.getElementById('noteModal').dataset.key);
  document.getElementById('noteModal').classList.remove('open');
  refresh();
};

document.getElementById('btnNoteCancel').onclick=()=>document.getElementById('noteModal').classList.remove('open');
document.getElementById('noteModal').addEventListener('mousedown',e=>{if(e.target===document.getElementById('noteModal'))document.getElementById('noteModal').classList.remove('open');});

document.querySelectorAll('.note-color-swatch').forEach(s=>{
  s.onclick=()=>{
    document.querySelectorAll('.note-color-swatch').forEach(x=>x.classList.remove('active'));
    s.classList.add('active');
  };
});

/* ═══ TRACE CHECKBOX ═══ */
document.getElementById('chkTrace').onchange=e=>{
  traceGlobal=e.target.checked;
  if(interp)interp.traceGlobal=traceGlobal;
};

// ── View mode buttons ──────────────────────────────────────
function setViewMode(m){
  if(fungeDims<3)m='xy';
  viewMode=m;_hoverCell=null;
  ['XY','XZ','YZ'].forEach(v=>{const el=document.getElementById('btnView'+v);if(el)el.classList.toggle('active',v.toLowerCase()===m);});
  // Keep the cursor in view: its coordinate on the new slice axis becomes the slice, and the plane axes scroll to it.
  if(cursorX!==null)followCursor();
  renderWriteDirs();
  refresh();
}
['XY','XZ','YZ'].forEach(v=>{const el=document.getElementById('btnView'+v);if(el)el.onclick=()=>setViewMode(v.toLowerCase());});

// ── Auto-switch direction chars ───────────────────────────────
const _chkAsc=document.getElementById('chkAutoSwitchChars');
if(_chkAsc)_chkAsc.onchange=e=>{autoSwitchChars=e.target.checked;refresh();};
const _chkHlb=document.getElementById('chkHlBranch');
if(_chkHlb)_chkHlb.onchange=e=>{hlBranchChars=e.target.checked;refresh();};
