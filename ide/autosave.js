/* ═══════════════════════════════════════════════════════════
   AUTOSAVE  (localStorage)
   Saves: tab code+names+notes+breakpoints+viewport, blueprints,
          theme, options. Skips: runtime interpreter state,
          undo history, trace logs.
   Key: 'trefunge98_autosave'
   ═══════════════════════════════════════════════════════════ */
const AUTOSAVE_KEY='trefunge98_autosave';
let _autosaveTimer=null;
let _autosaveDirty=false;
let _autosaveEnabled=true;
// "Unsaved changes" tracking for the beforeunload prompt. Compares the CONTENT (cells, notes, tab names)
// against a snapshot taken at the last export / file open / startup restore, so scrolling, cursor moves
// and other refresh()es no longer count as changes.
let _exportedSig=null;
function _contentSig(){
  return tabs.map((t,i)=>{
    const sp=i===activeTabIdx?editSpace:t.editSpace,an=i===activeTabIdx?annotations:t.annotations,cf=i===activeTabIdx?cellFlags:t.cellFlags;
    const cells=[...sp.data.entries()].map(([k,v])=>k+'='+v).sort().join(';');
    const notes=[...an.entries()].map(([k,a])=>k+'='+a.color+'|'+a.note+'|'+(a.cp?1:0)+(a.bps?1:0)).sort().join(';');
    const flags=[...cf.entries()].map(([k,r])=>k+'='+r).sort().join(';');
    return t.name+'\n'+cells+'\n'+notes+'\n'+flags;
  }).join('\n--\n');
}
function _markExported(){_exportedSig=_contentSig();}
function _hasUnsavedChanges(){return _exportedSig!==_contentSig();}

function autosaveSerialize(){
  // Flush active tab state into its Tab object first
  _saveTab(activeTabIdx);
  const tabData=tabs.map(t=>({
    name:t.name,
    ...(({origin,grid,extra})=>({origin,grid,extra}))(t.editSpace.saveObject()),   // the cells, in the same grid layout as a .tf126 (about 20x smaller than one object per cell)
    vx:t.vx,vy:t.vy,vz:t.vz,
    cursorX:t.cursorX,cursorY:t.cursorY,cursorZ:t.cursorZ,
    annotations:[...t.annotations.entries()].map(([k,a])=>{const[x,y,z=0]=k.split(',').map(Number);return{x,y,z,...a};}),
    cellflags:cellFlagsToJSON(t.cellFlags),
    breakpoints:t.breakpoints,
    traceGlobal:t.traceGlobal,
    inputLine:t.inputLine,
    outputText:t.outputText||'',
  }));
  const shared={
    activeTabIdx,
    blueprints,
    theme:currentThemeKey,
    cellSize,uiScale,
    negSpace,fungeDims,
    showFlowGhost,showHotpath,hotpathIpColor,showPgFlash,hlBranchChars,
    panels:{
      bp:{open:panels.bp.open,width:panels.bp.width},
      ascii:{open:panels.ascii.open,width:panels.ascii.width},
      ref:{open:panels.ref.open,width:panels.ref.width},
      opts:{open:panels.opts.open,width:panels.opts.width},
    },
  };
  return JSON.stringify({format:'trefunge98_autosave',v:2,saved:Date.now(),tabs:tabData,shared});
}

function autosaveRestore(json){
  let data;
  try{data=JSON.parse(json);}catch(e){return false;}
  if(!data||data.format!=='trefunge98_autosave')return false;
  const{shared,tabs:tabData}=data;
  // Restore shared
  if(shared.theme)applyTheme(shared.theme);
  if(shared.cellSize){cellSize=shared.cellSize;document.getElementById('optCellSize').value=cellSize;document.getElementById('optCellSizeLabel').textContent=cellSize;}
  if(shared.uiScale){ // saved as a fraction (1.3); applyUIScale and the slider take percent
    const pct=Math.round(shared.uiScale*100);
    applyUIScale(pct);
    const sl=document.getElementById('optUIScale'),lb=document.getElementById('optUIScaleLabel');
    if(sl)sl.value=pct;if(lb)lb.textContent=pct+'%';
  }
  if(typeof shared.negSpace==='boolean'){negSpace=shared.negSpace;document.getElementById('chkNegSpace').checked=negSpace;}
  if(shared.fungeDims){setDims(shared.fungeDims);}
  if(typeof shared.showFlowGhost==='boolean'){showFlowGhost=shared.showFlowGhost;document.getElementById('chkFlowGhost').checked=showFlowGhost;_toggleBtn('btnFlowGhost',showFlowGhost);}
  if(typeof shared.showHotpath==='boolean'){showHotpath=shared.showHotpath;document.getElementById('chkHotpath').checked=showHotpath;_toggleBtn('btnHotpath',showHotpath);}
  if(typeof shared.hotpathIpColor==='boolean'){hotpathIpColor=shared.hotpathIpColor;document.getElementById(hotpathIpColor?'hpIpColor':'hpMono').checked=true;}
  if(typeof shared.showPgFlash==='boolean'){showPgFlash=shared.showPgFlash;document.getElementById('chkPgFlash').checked=showPgFlash;_toggleBtn('btnPgFlash',showPgFlash);}
  if(typeof shared.hlBranchChars==='boolean'){hlBranchChars=shared.hlBranchChars;const _h=document.getElementById('chkHlBranch');if(_h)_h.checked=hlBranchChars;}
  if(shared.panels){Object.entries(shared.panels).forEach(([k,v])=>{if(panels[k]){panels[k].open=v.open;panels[k].width=v.width;}});}
  if(shared.blueprints)blueprints=shared.blueprints;
  // Restore tabs
  tabs=tabData.map(td=>{
    const t=new Tab(td.name);
    t.editSpace.loadSaveObject(td);   // grid + extra; an autosave from before has a cells list instead, which this reads too
    t.vx=td.vx??0;t.vy=td.vy??0;t.vz=td.vz??0;
    t.cursorX=td.cursorX??null;t.cursorY=td.cursorY??null;t.cursorZ=td.cursorZ??null;
    if(td.annotations)td.annotations.forEach(a=>t.annotations.set(`${a.x},${a.y},${a.z??0}`,noteFromJSON(a)));
    t.cellFlags=cellFlagsFromJSON(td.cellflags);
    t.breakpoints=td.breakpoints??[];
    t._bpNextId=t.breakpoints.reduce((m,b)=>Math.max(m,(b.id??-1)+1),0);   // ids must not repeat after a reload
    t.traceGlobal=td.traceGlobal??false;
    t.inputLine=td.inputLine??'';
    t.outputText=td.outputText??'';
    return t;
  });
  if(!tabs.length)tabs=[new Tab()];
  activeTabIdx=Math.min(shared.activeTabIdx??0,tabs.length-1);
  _loadTab(activeTabIdx);
  return true;
}

function triggerAutosave(){
  if(!_autosaveEnabled)return;
  _autosaveDirty=true;
  clearTimeout(_autosaveTimer);
  _autosaveTimer=setTimeout(()=>{
    if(!_autosaveDirty)return;
    try{
      localStorage.setItem(AUTOSAVE_KEY,autosaveSerialize());
      _autosaveDirty=false;
      _showAutosaveFlash();
    }catch(e){console.warn('Autosave failed:',e);}
  },1500);
}

function _showAutosaveFlash(){
  let el=document.getElementById('autosaveFlash');
  if(!el){
    el=document.createElement('span');el.id='autosaveFlash';
    el.style.cssText='position:fixed;bottom:8px;right:14px;font-size:0.72em;color:var(--text-muted);pointer-events:none;opacity:0;transition:opacity 0.4s;z-index:9999;font-family:monospace';
    document.body.appendChild(el);
  }
  el.textContent='autosaved ✓';
  el.style.opacity='1';
  clearTimeout(el._t);
  el._t=setTimeout(()=>el.style.opacity='0',2000);
}

// Hook autosave into every write path — done directly in refresh() below
// and via beforeunload
window.addEventListener('beforeunload',e=>{
  // Always do a final save attempt first
  try{localStorage.setItem(AUTOSAVE_KEY,autosaveSerialize());_autosaveDirty=false;}catch(err){}
  // Warn if there are unsaved changes (i.e. edits since last explicit export)
  if(_hasUnsavedChanges()){
    e.preventDefault();
    e.returnValue='You have unsaved changes. Are you sure you want to close?';
    return e.returnValue;
  }
});

function clearAutosave(){
  try{localStorage.removeItem(AUTOSAVE_KEY);}catch(e){}
}

function autosaveStatus(){
  try{
    const raw=localStorage.getItem(AUTOSAVE_KEY);
    if(!raw)return null;
    const d=JSON.parse(raw);
    return d.saved?new Date(d.saved):null;
  }catch(e){return null;}
}

buildAsciiPanel();
buildRefPanel();
buildThemeGrid();
applyTheme('ocean');

// ── Autosave restore ──────────────────────────────────────
{
  let restored=false;
  try{const saved=localStorage.getItem(AUTOSAVE_KEY);if(saved)restored=autosaveRestore(saved);}catch(e){console.warn('Autosave restore failed:',e);}
  if(restored){
    applyPanelStates();
    const savedAt=autosaveStatus();
    if(savedAt){
      const ago=Math.round((Date.now()-savedAt)/1000);
      const label=ago<60?`${ago}s ago`:ago<3600?`${Math.round(ago/60)}m ago`:`${Math.round(ago/3600)}h ago`;
      // Show briefly in status bar after first refresh
      setTimeout(()=>{const st=document.getElementById('statustext');const prev=st.textContent;st.textContent=`↩ Restored autosave (${label})`;setTimeout(()=>{if(st.textContent.startsWith('↩'))st.textContent=prev||'';},3000);},200);
    }
  }
}

_markExported(); // baseline for the unsaved-changes prompt: whatever was just restored (or the blank start)
renderTabBar();
applyUIScale(Math.round(uiScale*100)); // uiScale is 1.15 unless autosaveRestore changed it
if(!document.body.dataset.restored)applyPanelStates();
new ResizeObserver(()=>resizeCanvas()).observe(document.getElementById('gridwrap'));
renderWriteDirs();
resizeCanvas();
refresh();
