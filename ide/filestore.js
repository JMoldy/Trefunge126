/* ═══════════════════════════════════════════════════════════
   FILE STORE  (virtual files for the i and o instructions)
   ═══════════════════════════════════════════════════════════
   A web page can't read or write files on the disk by itself, so i and o
   work on a small store of files that lives in the page:

     FileStore.io           the {read, write} backend given to interp.fileIO
     FileStore.put/get/remove/clear/list   the store itself
     references             [{path,url,auto}] the page tries to fetch at startup
     restore dialog         files kept from the last visit that aren't loaded now

   Files are kept in memory and, when the browser allows it, in IndexedDB so a
   reload doesn't lose them. It behaves the same however the page was opened
   and fails quietly:
     - no IndexedDB (private window, storage blocked): memory only, said so in
       the panel.
     - opened from file://: browsers refuse fetch() of other local files, so
       references show "not loaded". Add folder / Add files / drop still work.

   Nothing here goes into .tf126 saves. File contents, reference urls and
   folder names stay in this browser, so sharing a save can't leak them.

   Paths are relative, use "/" and are case-sensitive. ".." and drive letters
   are refused, so a program can only name files inside the store.
   ═══════════════════════════════════════════════════════════ */
const FileStore=(()=>{
  const MAX_TOTAL=64*1024*1024;        // bytes the store will hold
  const DB_NAME='trefunge98-files';
  const files=new Map();               // path -> Uint8Array (what programs see)
  let refs=[];                         // [{path,url,auto,status,msg}]
  let saved=new Map();                 // path -> Uint8Array: kept from an earlier visit, not loaded now
  let total=0,db=null,dbMode='opening',dbMsg='',note='';
  const listeners=new Set();
  const fire=()=>{for(const f of listeners){try{f();}catch(e){}}};

  // ── paths ───────────────────────────────────────────────
  // Returns the cleaned relative path, or null if it isn't allowed.
  function norm(name){
    if(typeof name!=='string')return null;
    const parts=[];
    for(const seg of name.replace(/\\/g,'/').split('/')){
      if(seg===''||seg==='.')continue;
      if(seg==='..')return null;
      parts.push(seg);
    }
    if(!parts.length||/^[A-Za-z]:$/.test(parts[0]))return null;
    const p=parts.join('/');
    return p.length>512||/[\u0000-\u001f]/.test(p)?null:p;
  }

  // ── the store ───────────────────────────────────────────
  // put() takes ownership of `bytes` (a Uint8Array). Returns false if the path
  // isn't allowed or the store would pass MAX_TOTAL.
  function put(path,bytes,persist=true){
    const p=norm(path);if(!p)return false;
    const old=files.get(p),nt=total-(old?old.length:0)+bytes.length;
    if(nt>MAX_TOTAL)return false;
    files.set(p,bytes);total=nt;
    if(persist)dbRun('files','readwrite',s=>s.put({path:p,bytes,t:Date.now()}));
    fire();return true;
  }
  function get(path){const p=norm(path);return p?files.get(p)||null:null;}
  function remove(path){
    const p=norm(path),old=p&&files.get(p);if(!old)return false;
    files.delete(p);total-=old.length;
    dbRun('files','readwrite',s=>s.delete(p));fire();return true;
  }
  function clear(){
    files.clear();total=0;saved.clear();
    dbRun('files','readwrite',s=>s.clear());fire();
  }
  const list=()=>[...files.entries()].map(([path,b])=>({path,size:b.length})).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);

  // The backend for interp.fileIO.
  const io={
    read:name=>get(name),
    write:(name,bytes)=>put(name,bytes),
  };

  // ── persistence (IndexedDB, optional) ───────────────────
  function openDB(){
    return new Promise((res,rej)=>{
      let r;try{r=indexedDB.open(DB_NAME,1);}catch(e){return rej(e);}
      r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('files',{keyPath:'path'});d.createObjectStore('refs',{keyPath:'path'});};
      r.onsuccess=()=>res(r.result);
      r.onerror=()=>rej(r.error||new Error('indexedDB error'));
      r.onblocked=()=>rej(new Error('indexedDB blocked'));
    });
  }
  // Runs fn(objectStore) in a transaction; resolves to the request's result.
  // With no database it does nothing. Any failure switches to memory only.
  function dbRun(store,mode,fn){
    if(!db)return Promise.resolve(undefined);
    return new Promise((res,rej)=>{
      let t,out;
      try{t=db.transaction(store,mode);out=fn(t.objectStore(store));}catch(e){return rej(e);}
      t.oncomplete=()=>res(out&&out.result);
      t.onabort=t.onerror=()=>rej(t.error||new Error('transaction failed'));
    }).catch(memoryOnly);
  }
  function memoryOnly(e){
    if(dbMode==='memory')return;
    dbMode='memory';db=null;
    dbMsg='this browser is not keeping files ('+(e&&e.name||e)+'); they last until the page closes';
    fire();
  }

  // ── references ──────────────────────────────────────────
  // A reference is a name the program uses plus a url to fetch it from.
  async function fetchRef(r){
    r.status='loading';r.msg='';fire();
    try{
      const u=new URL(r.url,location.href);
      if(u.protocol==='file:')throw new Error(location.protocol==='file:'?'the browser blocks fetching local files from a page opened as a file (use Add folder)':'file: urls can\'t be fetched');
      if(!/^https?:$/.test(u.protocol))throw new Error('only http(s) urls');
      const ctl=new AbortController(),tm=setTimeout(()=>ctl.abort(),8000);
      let resp;try{resp=await fetch(u.href,{signal:ctl.signal,cache:'no-cache'});}finally{clearTimeout(tm);}
      if(!resp.ok)throw new Error('HTTP '+resp.status);
      if(!put(r.path,new Uint8Array(await resp.arrayBuffer())))throw new Error('too large or bad name');
      r.status='ok';
    }catch(e){
      r.status='failed';
      r.msg=String(e&&e.message||e);
    }
    fire();
  }
  function addRef(path,url,auto=true){
    const p=norm(path);url=(url||'').trim();if(!p||!url)return false;
    let r=refs.find(x=>x.path===p);
    if(!r){r={path:p,url,auto,status:'idle',msg:''};refs.push(r);}else{r.url=url;r.auto=auto;r.status='idle';r.msg='';}
    dbRun('refs','readwrite',s=>s.put({path:p,url,auto}));
    fire();if(auto)fetchRef(r);return true;
  }
  function removeRef(path){
    refs=refs.filter(x=>x.path!==path);
    dbRun('refs','readwrite',s=>s.delete(path));fire();
  }
  function setAuto(path,auto){
    const r=refs.find(x=>x.path===path);if(!r)return;
    r.auto=auto;dbRun('refs','readwrite',s=>s.put({path,url:r.url,auto}));fire();
  }

  // ── restoring the last visit ────────────────────────────
  const savedSize=()=>{let n=0;for(const b of saved.values())n+=b.length;return n;};
  function restoreSaved(){
    for(const [p,b] of saved)put(p,b,false);   // already in the database
    saved.clear();fire();
  }
  function discardSaved(){
    for(const p of saved.keys())dbRun('files','readwrite',s=>s.delete(p));
    saved.clear();fire();
  }

  // ── adding files from the page ──────────────────────────
  // entries: [{path, file, fromDir}]. Files found inside a folder skip hidden
  // names (.git, .env, …) and node_modules; files named one by one never do.
  async function addEntries(entries){
    let ok=0,skipped=0,failed=0;
    for(const e of entries){
      if(e.fromDir&&e.path.split('/').some(s=>s[0]==='.'||s==='node_modules')){skipped++;continue;}
      try{put(e.path,new Uint8Array(await e.file.arrayBuffer()))?ok++:failed++;}catch(_){failed++;}
    }
    note='added '+ok+(skipped?', skipped '+skipped+' hidden':'')+(failed?', '+failed+' failed (name or size limit)':'');
    fire();return note;
  }
  // From <input type=file webkitdirectory>: drop the picked folder's own name.
  const entriesFromDirInput=fl=>[...fl].map(f=>{
    const rel=f.webkitRelativePath||f.name,i=rel.indexOf('/');
    return{path:i<0?rel:rel.slice(i+1),file:f,fromDir:true};
  });
  const entriesFromFileInput=fl=>[...fl].map(f=>({path:f.name,file:f,fromDir:false}));
  // From a drop: walk dropped folders. One dropped folder acts like Add folder
  // (its name is dropped); several items keep their folder names.
  async function entriesFromDrop(dt){
    const items=[...(dt.items||[])].map(i=>i.webkitGetAsEntry&&i.webkitGetAsEntry()).filter(Boolean);
    if(!items.length)return entriesFromFileInput(dt.files||[]);
    const out=[];
    const readAll=r=>new Promise(res=>{const acc=[];const go=()=>r.readEntries(b=>{if(!b.length)res(acc);else{acc.push(...b);go();}},()=>res(acc));go();});
    const fileOf=en=>new Promise((res,rej)=>en.file(res,rej)).catch(()=>null);
    const walkDir=async(dir,prefix)=>{
      for(const c of await readAll(dir.createReader())){
        if(c.isFile){const f=await fileOf(c);if(f)out.push({path:prefix+c.name,file:f,fromDir:true});}
        else if(c.isDirectory)await walkDir(c,prefix+c.name+'/');
      }
    };
    const single=items.length===1&&items[0].isDirectory;
    for(const en of items){
      if(en.isFile){const f=await fileOf(en);if(f)out.push({path:en.name,file:f,fromDir:false});}
      else if(en.isDirectory)await walkDir(en,single?'':en.name+'/');
    }
    return out;
  }

  // ── startup ─────────────────────────────────────────────
  // Opens the database, loads references, tries the auto-load ones, then
  // tells the UI if files from the last visit are left over to restore.
  async function init(){
    try{
      if(typeof indexedDB==='undefined'||!indexedDB)throw new Error('no IndexedDB');
      db=await openDB();dbMode='saved';
      const f=await dbRun('files','readonly',s=>s.getAll()),r=await dbRun('refs','readonly',s=>s.getAll());
      for(const x of f||[])if(x&&norm(x.path)===x.path&&x.bytes instanceof Uint8Array)saved.set(x.path,x.bytes);
      refs=(r||[]).filter(x=>x&&norm(x.path)===x.path&&typeof x.url==='string').map(x=>({path:x.path,url:x.url,auto:!!x.auto,status:'idle',msg:''}));
    }catch(e){memoryOnly(e);}
    fire();
    await Promise.all(refs.filter(r=>r.auto).map(fetchRef));
    for(const p of [...saved.keys()])if(files.has(p))saved.delete(p);   // a reference just supplied it
    fire();
    if(saved.size&&FileStore.onAskRestore)FileStore.onAskRestore();
  }

  return{io,norm,put,get,remove,clear,list,init,
    addRef,removeRef,setAuto,fetchRef,restoreSaved,discardSaved,
    addEntries,entriesFromDirInput,entriesFromFileInput,entriesFromDrop,
    get refs(){return refs;},get saved(){return saved;},get savedSize(){return savedSize();},
    get total(){return total;},get count(){return files.size;},get dbMode(){return dbMode;},get dbMsg(){return dbMsg;},get note(){return note;},
    get MAX_TOTAL(){return MAX_TOTAL;},
    onChange:f=>listeners.add(f),onAskRestore:null};
})();

/* ═══════════════════════════════════════════════════════════
   FILES PANEL  (right sidebar, id "files")
   ═══════════════════════════════════════════════════════════ */
(function filesPanel(){
  const $=id=>document.getElementById(id);
  if(!$('fsList'))return;   // markup missing: the store still works for i/o
  const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
  const btn=(label,title,fn,cls)=>{const b=el('button','small'+(cls?' '+cls:''),label);b.title=title;b.onclick=fn;return b;};
  const fmt=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB';

  function download(path){
    const b=FileStore.get(path);if(!b)return;
    const a=el('a');a.href=URL.createObjectURL(new Blob([b]));a.download=path.split('/').pop();
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  }

  function render(){
    // status line
    const mode=FileStore.dbMode;
    $('fsStatus').textContent=FileStore.count+' file'+(FileStore.count===1?'':'s')+', '+fmt(FileStore.total)+' of '+fmt(FileStore.MAX_TOTAL)+' · '+
      (mode==='saved'?'kept in this browser':mode==='memory'?'memory only: '+FileStore.dbMsg:'opening storage…')+(FileStore.note?' · '+FileStore.note:'');
    // files left from the last visit
    const bn=$('fsBanner');bn.textContent='';
    if(FileStore.saved.size){
      const row=el('div','fs-banner');
      row.appendChild(el('span',null,FileStore.saved.size+' saved file'+(FileStore.saved.size===1?'':'s')+' ('+fmt(FileStore.savedSize)+') from your last visit not loaded '));
      row.appendChild(btn('Restore','Load them into the store',()=>FileStore.restoreSaved()));
      row.appendChild(btn('Discard','Delete them from this browser',()=>FileStore.discardSaved(),'danger'));
      bn.appendChild(row);
    }
    // files
    const ls=$('fsList');ls.textContent='';
    const items=FileStore.list();
    if(!items.length)ls.appendChild(el('div','opt-note','No files yet. Programs can write one with o.'));
    for(const f of items){
      const row=el('div','fs-row');
      const nm=el('span','fs-name',f.path);nm.title=f.path;
      row.append(nm,el('span','fs-size',fmt(f.size)),
        btn('⬇','Download this file',()=>download(f.path)),
        btn('✕','Remove from the store',()=>FileStore.remove(f.path)));
      ls.appendChild(row);
    }
    // references
    const rs=$('fsRefs');rs.textContent='';
    for(const r of FileStore.refs){
      const row=el('div','fs-row');
      const cb=el('input');cb.type='checkbox';cb.checked=r.auto;cb.title='Fetch at startup';cb.onchange=()=>FileStore.setAuto(r.path,cb.checked);
      const nm=el('span','fs-name',r.path+' ← '+r.url);nm.title=r.path+' ← '+r.url+(r.msg?'\n'+r.msg:'');
      const st=el('span','fs-ref-'+r.status,r.status==='ok'?'✓':r.status==='failed'?'✗':r.status==='loading'?'…':'');
      if(r.msg)st.title=r.msg;
      row.append(cb,nm,st,btn('↻','Fetch now',()=>FileStore.fetchRef(r)),btn('✕','Remove reference',()=>FileStore.removeRef(r.path)));
      rs.appendChild(row);
      if(r.status==='failed'&&r.msg){rs.appendChild(el('div','opt-note',r.msg));}
    }
  }
  let pending=false;
  FileStore.onChange(()=>{if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;render();});});

  // buttons and inputs
  $('btnFsAdd').onclick=()=>$('fsFileInput').click();
  $('btnFsFolder').onclick=()=>$('fsDirInput').click();
  $('btnFsClear').onclick=()=>{if(FileStore.count||FileStore.saved.size){if(confirm('Remove every file from the store, including the copy kept in this browser?'))FileStore.clear();}};
  $('fsFileInput').onchange=e=>{FileStore.addEntries(FileStore.entriesFromFileInput(e.target.files));e.target.value='';};
  $('fsDirInput').onchange=e=>{FileStore.addEntries(FileStore.entriesFromDirInput(e.target.files));e.target.value='';};
  $('btnFsRefAdd').onclick=()=>{
    const p=$('fsRefPath'),u=$('fsRefUrl');
    if(FileStore.addRef(p.value,u.value,true)){p.value='';u.value='';}
    else{p.style.outline='1px solid var(--danger,#d44)';setTimeout(()=>{p.style.outline='';},1200);}
  };
  const drop=$('fsDrop');
  ['dragenter','dragover'].forEach(t=>$('panel-files').addEventListener(t,e=>{e.preventDefault();drop.classList.add('over');}));
  $('panel-files').addEventListener('dragleave',e=>{if(!e.relatedTarget||!$('panel-files').contains(e.relatedTarget))drop.classList.remove('over');});
  $('panel-files').addEventListener('drop',async e=>{
    e.preventDefault();drop.classList.remove('over');
    const dt=e.dataTransfer;if(!dt)return;
    FileStore.addEntries(await FileStore.entriesFromDrop(dt));   // read the entries before the event data goes away
  });

  // the restore dialog
  FileStore.onAskRestore=()=>{
    if($('fsModal'))return;
    const ov=el('div');ov.id='fsModal';
    const box=el('div','fs-box');
    box.appendChild(el('div','fs-title','Restore saved files?'));
    const names=[...FileStore.saved.keys()].sort();
    box.appendChild(el('div',null,'Your last visit left '+names.length+' file'+(names.length===1?'':'s')+' ('+fmt(FileStore.savedSize)+') in this browser that aren\'t loaded now:'));
    const ul=el('div','fs-names');ul.textContent=names.slice(0,8).join('\n')+(names.length>8?'\n… and '+(names.length-8)+' more':'');
    box.appendChild(ul);
    const close=()=>{ov.remove();document.removeEventListener('keydown',onKey,true);};
    const onKey=e=>{if(e.key==='Escape'){e.stopPropagation();close();}};
    document.addEventListener('keydown',onKey,true);
    const row=el('div','fs-btns');
    row.append(btn('Restore','Load them into the store',()=>{FileStore.restoreSaved();close();}),
               btn('Discard','Delete them from this browser',()=>{FileStore.discardSaved();close();},'danger'),
               btn('Not now','Ask again next time',close));
    box.appendChild(row);ov.appendChild(box);document.body.appendChild(ov);
  };

  render();
  FileStore.init();
})();
