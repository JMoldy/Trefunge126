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
  const coords=[...selSet].map(k=>{const[x,y,z]=k.split(',').map(Number);return{x,y,z};});
  if(!coords.length)return;
  const bx=Math.min(...coords.map(c=>c.x)),by=Math.min(...coords.map(c=>c.y)),bz=Math.min(...coords.map(c=>c.z));
  // A blank cell is copied as code:null (nothing to write on paste) and only when it carries something else:
  // a cell flag, or a note / breakpoint marked copy-paste sensitive. See the code map in app-state.js.
  const cells=[];
  for(const c of coords){
    const key=`${c.x},${c.y},${c.z}`,code=space.get(c.x,c.y,c.z);
    const e={dx:c.x-bx,dy:c.y-by,dz:c.z-bz,code:code!==32?code:null};
    const rule=cellFlags.get(key);
    if(rule){
      e.bs=rule;
      if(rule==='init'){const f=noteAt(c.x,c.y,c.z);if(f&&f.a.note)e.label=f.a.note;}   // the note says what the value is for
    }
    const an=annotations.get(key);
    if(an&&an.cp){
      e.note={note:an.note,color:an.color,cp:true,bps:!!an.bps};
      if(an.area)e.note.area=an.area.map(r=>[r[0]-bx,r[1]-by,r[2]-bz,r[3],r[4]]);
    }
    const b=breakpoints.find(q=>q.x===c.x&&q.y===c.y&&q.z===c.z&&q.cp);
    if(b){const{id,x,y,z,...rest}=b;e.bp=JSON.parse(JSON.stringify(rest));}
    if(e.code!==null||e.bs||e.note||e.bp)cells.push(e);
  }
  if(!cells.length)return;
  _clipboard={name:'Clipboard',cells};
  refresh();
}
// Cut = copy, then take off the grid what the copy took: the cell values (deleteSelection), every cell flag in the
// selection, and each note / breakpoint marked copy-paste sensitive. One undo step puts it all back.
function cutSelection(){
  copySelection();
  deleteSelection(_takeMeta(selSet,true));
}
// Shift+Delete: clear the cells AND everything attached to them: all notes, all breakpoints, all cell flags.
// With no selection it acts on the cell at the cursor (the caller moves the cursor on, as plain Delete does).
function eraseSelection(){
  if(!selSet.size){if(cursorX==null)return;selSet=new Set([`${cursorX},${cursorY},${cursorZ}`]);}
  deleteSelection(_takeMeta(selSet,false));
}
// Removes the metadata on the given cells ("x,y,z" keys) and returns it as an undo meta (see _applyMeta).
// onlyCopied=true takes just what copySelection takes: flags, copy-paste-sensitive notes, the first such breakpoint.
function _takeMeta(keys,onlyCopied){
  const meta={an:[],cf:[],bpDel:[],bpAdd:[]};
  for(const k of keys){
    const[x,y,z]=k.split(',').map(Number);
    const an=annotations.get(k);
    if(an&&(!onlyCopied||an.cp)){meta.an.push([k,an,undefined]);annotations.delete(k);}
    if(cellFlags.has(k)){meta.cf.push([k,cellFlags.get(k),undefined]);cellFlags.delete(k);}
    const here=breakpoints.filter(q=>q.x===x&&q.y===y&&q.z===z&&(!onlyCopied||q.cp));
    for(const b of onlyCopied?here.slice(0,1):here){meta.bpDel.push(b);breakpoints.splice(breakpoints.indexOf(b),1);}
  }
  return meta;
}
function deleteSelection(meta){
  _flushBurst();
  const deltas=[];
  for(const k of selSet){
    const[x,y,z]=k.split(',').map(Number);
    const from=editSpace.get(x,y,z);
    if(from!==32){editSpace.set(x,y,z,32);deltas.push({x,y,z,from,to:32});}
  }
  const any=meta&&(meta.an.length||meta.cf.length||meta.bpDel.length);
  if(any)_syncBps();
  if(deltas.length||any)_pushToStack(deltas,any?meta:undefined); // whole selection = one undo step
  selSet=new Set();refresh();
}
// Writes blueprint/clipboard cells at (ox,oy,oz) as ONE undo step: cell values, and the notes, cell flags and
// breakpoints they carry (these overwrite what the target cell had). A cell with code null writes no value.
function pasteCells(cells,ox,oy,oz){
  _flushBurst();
  const deltas=[],meta={an:[],cf:[],bpDel:[],bpAdd:[]};
  cells.forEach(c=>{
    const tx=ox+c.dx,ty=oy+c.dy,tz=oz+c.dz;
    if(!(negSpace||(tx>=0&&ty>=0&&tz>=0)))return;
    if(c.code!=null){
      const from=editSpace.get(tx,ty,tz);
      if(from!==c.code){editSpace.set(tx,ty,tz,c.code);deltas.push({x:tx,y:ty,z:tz,from,to:c.code});}
    }
    const key=`${tx},${ty},${tz}`;
    if(c.note){
      const to={...c.note};
      if(c.note.area)to.area=c.note.area.map(r=>[ox+r[0],oy+r[1],oz+r[2],r[3],r[4]]);
      meta.an.push([key,annotations.get(key),to]);annotations.set(key,to);
    }
    if(c.bs){meta.cf.push([key,cellFlags.get(key),c.bs]);cellFlags.set(key,c.bs);}
    if(c.bp){
      for(const old of breakpoints.filter(q=>q.x===tx&&q.y===ty&&q.z===tz)){meta.bpDel.push(old);breakpoints.splice(breakpoints.indexOf(old),1);}
      const nb={...JSON.parse(JSON.stringify(c.bp)),id:_bpNextId++,x:tx,y:ty,z:tz};
      breakpoints.push(nb);meta.bpAdd.push(nb);
    }
  });
  const any=meta.an.length||meta.cf.length||meta.bpDel.length||meta.bpAdd.length;
  if(any)_syncBps();
  if(deltas.length||any)_pushToStack(deltas,any?meta:undefined);
}
// Paste, first asking for the value of every initial-value cell (the dialog is openInitDialog in ui.js).
function pasteCellsAsk(cells,ox,oy,oz){
  const ini=cells.filter(c=>c.bs==='init');
  if(!ini.length){pasteCells(cells,ox,oy,oz);refresh();return;}
  openInitDialog(ini,ox,oy,oz,vals=>{
    pasteCells(cells.map(c=>c.bs==='init'?{...c,code:vals.get(c)}:c),ox,oy,oz);
    refresh();
  });
}
function pasteLastBlueprint(){
  if(!_clipboard)return;
  const ox=cursorX!==null?cursorX:vx,oy=cursorY!==null?cursorY:vy,oz=cursorZ!==null?cursorZ:vz;
  pasteCellsAsk(_clipboard.cells,ox,oy,oz);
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
// Input is a plain textarea — no Send/Clear handlers needed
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
