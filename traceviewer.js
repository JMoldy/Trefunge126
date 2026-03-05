/* ═══ TRACE VIEWER ═══ */
function toggleIpTrace(ipId){
  if(!interp)return;
  const ip=interp.ips.find(i=>i.id===ipId)||interp.deadIps.find(i=>i.id===ipId);
  if(ip)ip.tracing=!ip.tracing;
  renderStack();
}
function openTraceViewer(ipId){
  _traceViewerIpId=ipId;
  const el=document.getElementById('traceViewer');
  el.style.top='80px';el.style.left='260px';
  el.classList.add('open');
  renderTraceViewer();
}
function renderTraceViewer(){
  if(_traceViewerIpId===null)return;
  const allIps=interp?[...interp.ips,...interp.deadIps]:[];
  const ip=allIps.find(i=>i.id===_traceViewerIpId);
  document.getElementById('traceViewerTitle').textContent=`Trace — IP #${_traceViewerIpId}${ip?' ('+ip.traceLog.length+' entries)':'(gone)'}`;
  const tbody=document.getElementById('traceBody');
  tbody.innerHTML='';
  const log=ip?ip.traceLog:[];
  const fmtVal=v=>{const s=v>=32&&v<127?` <span style="color:var(--stack-ch)">'${escHtml(String.fromCharCode(v))}'</span>`:'';return`${v}${s}`;};
  const fmtList=arr=>arr.map(fmtVal).join(' ');
  log.slice(-500).forEach(e=>{
    const tr=document.createElement('tr');
    const instrCh=e.code>=32&&e.code<127?escHtml(String.fromCharCode(e.code)):`#${e.code}`;
    const popStr=e.popped.length?`<span class="trc-pop">↑ ${fmtList(e.popped)}</span>`:'';
    const pushStr=e.pushed.length?`<span class="trc-push">↓ ${fmtList(e.pushed)}</span>`:'';
    const dirStr=e.dir?`<span class="trc-dir">${e.dir.by}: (${e.dir.from.dx},${e.dir.from.dy},${e.dir.from.dz})→(${e.dir.to.dx},${e.dir.to.dy},${e.dir.to.dz})</span>`:'';
    const fullStr=e.fullStack?`<br><span class="trc-full">[${e.fullStack.map(fmtVal).join(' ')}]</span>`:'';
    tr.innerHTML=`<td>${e.tick}</td><td>${e.x},${e.y},${e.z}</td><td style="color:var(--ref-char)">${instrCh}</td><td>${popStr}</td><td>${pushStr}</td><td>${dirStr}${fullStr}</td>`;
    tbody.appendChild(tr);
  });
  // Auto-scroll to bottom
  const tbl=document.getElementById('traceTable');tbl.scrollTop=tbl.scrollHeight;
}
document.getElementById('btnTraceClose').onclick=()=>{document.getElementById('traceViewer').classList.remove('open');_traceViewerIpId=null;};
document.getElementById('btnTraceClear').onclick=()=>{
  if(!interp)return;
  const ip=[...interp.ips,...interp.deadIps].find(i=>i.id===_traceViewerIpId);
  if(ip)ip.traceLog=[];renderTraceViewer();
};
document.getElementById('btnTraceDump').onclick=()=>openTraceDumpModal([_traceViewerIpId].filter(x=>x!==null));

// Make trace viewer draggable
{
  const hdr=document.getElementById('traceViewerHdr');const tv=document.getElementById('traceViewer');
  let drag=false,ox=0,oy=0,ex=0,ey=0;
  hdr.addEventListener('mousedown',e=>{if(e.button!==0)return;drag=true;const r=tv.getBoundingClientRect();ex=r.left;ey=r.top;ox=e.clientX;oy=e.clientY;});
  document.addEventListener('mousemove',e=>{if(!drag)return;tv.style.left=(ex+(e.clientX-ox))+'px';tv.style.top=(ey+(e.clientY-oy))+'px';});
  document.addEventListener('mouseup',()=>drag=false);
}

/* ═══ TRACE DUMP MODAL ═══ */
function openTraceDumpModal(preselect=[]){
  const modal=document.getElementById('traceDumpModal');
  const selDiv=document.getElementById('traceDumpIpSel');
  selDiv.innerHTML='';
  const allIps=interp?[...interp.ips,...interp.deadIps]:[];
  allIps.forEach(ip=>{
    const lbl=document.createElement('label');lbl.style.cssText='display:flex;align-items:center;gap:4px;';
    const cb=document.createElement('input');cb.type='checkbox';cb.value=ip.id;cb.checked=preselect.includes(ip.id)||preselect.length===0;
    cb.onchange=buildDumpText;
    lbl.append(cb,`IP #${ip.id} (${ip.traceLog.length} entries)`);
    selDiv.appendChild(lbl);
  });
  buildDumpText();
  modal.classList.add('open');
}
function buildDumpText(){
  const allIps=interp?[...interp.ips,...interp.deadIps]:[];
  const checked=[...document.querySelectorAll('#traceDumpIpSel input:checked')].map(cb=>parseInt(cb.value));
  const chOf=c=>c>=32&&c<127?String.fromCharCode(c):`#${c}`;
  const ips=allIps.filter(ip=>checked.includes(ip.id)).map(ip=>({
    id:ip.id,color:ip.color,
    log:ip.traceLog.map(e=>({
      tick:e.tick,ipId:e.ipId,
      x:e.x,y:e.y,z:e.z,
      instr:chOf(e.code),code:e.code,
      popped:e.popped,pushed:e.pushed,
      dir:e.dir||null,
      fullStack:e.fullStack||null,
      stringMode:!!e.stringMode
    }))
  }));
  const out=JSON.stringify({format:'trefunge98-trace',exported:new Date().toISOString(),ips},null,2);
  document.getElementById('traceDumpTA').value=out;
}
document.getElementById('btnTraceDumpCopy').onclick=()=>navigator.clipboard.writeText(document.getElementById('traceDumpTA').value);
document.getElementById('btnTraceDumpClose').onclick=()=>document.getElementById('traceDumpModal').classList.remove('open');
document.getElementById('btnTraceDumpOpen').onclick=()=>openTraceDumpModal([]);
// Download JSON button
document.getElementById('btnTraceDumpSave').onclick=()=>{
  const text=document.getElementById('traceDumpTA').value;if(!text)return;
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));
  a.download=`trace-${tabs[activeTabIdx].name.replace(/[\\/:*?"<>|]/g,'_')}.json`;
  a.click();URL.revokeObjectURL(a.href);
};
document.getElementById('btnDesel').onclick=()=>{selSet=new Set();refresh();};
document.getElementById('btnCopyBP').onclick=()=>copySelection();
document.getElementById('btnDelSel').onclick=()=>deleteSelection();

function copySelection(){
  const space=appMode==='run'&&interp?interp.space:editSpace;
  const coords=[...selSet].map(k=>{const[x,y,z]=k.split(',').map(Number);return{x,y,z};});if(!coords.length)return;
  const bx=Math.min(...coords.map(c=>c.x)),by=Math.min(...coords.map(c=>c.y)),bz=Math.min(...coords.map(c=>c.z));
  const cells=coords.map(c=>({dx:c.x-bx,dy:c.y-by,dz:c.z-bz,code:space.get(c.x,c.y,c.z)})).filter(c=>c.code!==32);
  if(!cells.length)return;
  blueprints.push({name:`Blueprint ${blueprints.length+1}`,cells});
  if(!panels.bp.open){panels.bp.open=true;applyPanelStates();resizeCanvas();}refresh();
}
function deleteSelection(){
  _flushBurst();
  for(const k of selSet){const[x,y,z]=k.split(',').map(Number);editSpace.set(x,y,z,32);}
  _commitPending();
  selSet=new Set();refresh();
}
function pasteLastBlueprint(){
  if(!blueprints.length)return;
  const bp=blueprints[blueprints.length-1];
  const ox=cursorX!==null?cursorX:vx,oy=cursorY!==null?cursorY:vy,oz=cursorZ!==null?cursorZ:vz;
  _flushBurst();
  bp.cells.forEach(c=>{const tx=ox+c.dx,ty=oy+c.dy,tz=oz+c.dz;if(negSpace||(tx>=0&&ty>=0&&tz>=0)){const from=editSpace.get(tx,ty,tz);editSpace.set(tx,ty,tz,c.code);if(from!==c.code){if(!_pendingDeltas)_pendingDeltas=[];_pendingDeltas.push({x:tx,y:ty,z:tz,from,to:c.code});}}});
  _commitPending();
  refresh();
}
// Dismiss blueprint popup on outside click
document.addEventListener('mousedown',e=>{
  const popup=document.getElementById('bpPopup');
  if(popup.classList.contains('open')&&!popup.contains(e.target))hideBPPopup();
});
// Bottom panel resize
{
  const bottomEl=document.getElementById('bottom');
  const handle=document.getElementById('bottomhandle');
  let resizing=false,startY=0,startH=0;
  handle.addEventListener('mousedown',e=>{resizing=true;startY=e.clientY;startH=bottomEl.offsetHeight;handle.classList.add('dragging');e.preventDefault();});
  document.addEventListener('mousemove',e=>{if(!resizing)return;const newH=Math.max(60,Math.min(500,startH-(e.clientY-startY)));bottomEl.style.height=newH+'px';resizeCanvas();});
  document.addEventListener('mouseup',()=>{if(resizing){resizing=false;handle.classList.remove('dragging');}});
}
document.getElementById('btnClearOut').onclick=()=>{if(interp)interp.output='';_lastOutputLen=0;document.getElementById('outpre').textContent='';};
document.getElementById('btnCopyOut').onclick=()=>{const txt=document.getElementById('outpre').textContent;navigator.clipboard.writeText(txt).catch(()=>{const ta=document.createElement('textarea');ta.value=txt;document.body.appendChild(ta);ta.select();document.execCommand('copy');document.body.removeChild(ta);});};
document.getElementById('btnClearIn').onclick=()=>{if(interp)interp.clearInput();refresh();};
document.getElementById('btnSend').onclick=()=>{const v=document.getElementById('inline').value;if(interp){interp.feedInput(v);document.getElementById('inline').value='';refresh();}};
document.getElementById('inline').addEventListener('keydown',e=>{if(e.key==='Enter')document.getElementById('btnSend').click();});
document.getElementById('optCellSize').oninput=e=>{cellSize=+e.target.value;document.getElementById('optCellSizeLabel').textContent=cellSize;resizeCanvas();};
document.getElementById('optUIScale').oninput=e=>{const pct=+e.target.value;document.getElementById('optUIScaleLabel').textContent=pct+'%';applyUIScale(pct);};


// ── TURT panel controls ──
document.getElementById('btnTurtClose').onclick=()=>document.getElementById('turtPanel').classList.remove('open');
document.getElementById('btnTurtClear').onclick=()=>{
  const ctx=document.getElementById('turtCanvas').getContext('2d');
  ctx.clearRect(0,0,500,400);
};
// Make TURT panel draggable
{
  const hdr=document.getElementById('turtHdr');const tv=document.getElementById('turtPanel');
  let drag=false,ox=0,oy=0,ex=0,ey=0;
  hdr.addEventListener('mousedown',e=>{if(e.button!==0)return;drag=true;const r=tv.getBoundingClientRect();ex=r.left;ey=r.top;ox=e.clientX;oy=e.clientY;});
  document.addEventListener('mousemove',e=>{if(!drag)return;tv.style.left=(ex+(e.clientX-ox))+'px';tv.style.top=(ey+(e.clientY-oy))+'px';tv.style.right='auto';});
  document.addEventListener('mouseup',()=>drag=false);
}
