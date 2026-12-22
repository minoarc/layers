// SPDX-License-Identifier: GPL-3.0-only
(() => {
'use strict';
const $=id=>document.getElementById(id), S=MinoarcStore, L=LAYERS, K=MinoarcKinds;
const screen=$('screen'), ctx=screen.getContext('2d'); ctx.imageSmoothingEnabled=false;
let project, record, map, presentation=false, slots=['','','',''], previewLayers=new Map(), assets=[], maps=[], brush=1, tool='paint', page=0, history=[], redo=[], timer, pending=false, saving=Promise.resolve(), generation=0, conflict=false, sourceFile='', cache=new Map(), stroke=null, tick=0, linkError='', linkEditing=false;
const status=(s,error=false)=>{$('status').textContent=s;$('status').classList.toggle('warn',error);};
const layer=()=>map.layer, num=(id,min,max)=>Math.min(max,Math.max(min,Number($(id).value)||0)), option=(value,name)=>new Option(name,value);
const safe=fn=>async (...args)=>{try{await fn(...args);}catch(e){status(e.message,true);}};
function snapshot(){history.push(L.writeRlay(map));if(history.length>32)history.shift();redo=[]; }
function changed(){pending=true;clearTimeout(timer);timer=setTimeout(()=>save().catch(e=>status(e.message,true)),250);status('Saving to this browser…');}
function bakeFromFiles(m,files=maps){
 if(!m.links)return m;
 const sources=m.links.sources.map(name=>{const matches=files.filter(f=>f.fileName===name);if(matches.length!==1)throw Error('Missing or ambiguous section: '+name);return L.readRlay(matches[0].bytes);});
 return L.composeLinkedMap(m,sources);
}
function save(){
 clearTimeout(timer);if(!pending||!record||conflict)return saving;pending=false;
 const g=generation;let bytes;try{map=bakeFromFiles(map);linkError='';}catch(e){linkError=e.message;}bytes=L.writeRlay(map);const f={...record,name:map.name,bytes,dirty:true,view:{slots:[...slots], presentation, cx:+$('cx').value, cy:+$('cy').value, zoom:+$('zoom').value}};
 saving=saving.catch(()=>{}).then(async()=>{try{
   if(g!==generation||conflict)return;
   const latest=await S.getFile(f.id);
   if(!latest||latest.updated!==record.updated){conflict=true;pending=true;status('This layer changed in another tab. Export your copy, then reopen it.',true);return;}
   const saved=await S.putFile({...f,updated:latest.updated}); if(g===generation){record=saved;const m=maps.find(x=>x.id===saved.id);if(m)Object.assign(m,saved);const opt=[...$('maps').options].find(o=>o.value===saved.id);if(opt)opt.textContent=saved.name;if(!pending)status('Saved in this browser');}
   if(g===generation&&!L.readRlay(saved.bytes).links&&(!latest.bytes||latest.bytes.length!==bytes.length||!latest.bytes.every((v,i)=>v===bytes[i]))){
     const host=L.browserLayerHost(S,()=>project).forCall(),result=await L.refreshLinkedDependents(host,saved.fileName);
     if(g===generation){if(result.refreshed.length)await refreshMaps();if(result.warnings.length)status(result.warnings.join(' · '),true);}
   }
 }catch(e){pending=true;throw e;}});return saving;
}
async function refreshAssets(){const p=project.id;const list=await S.listFiles(p,'graphics');if(project.id!==p)return;
 assets=list.map(f=>{try{return {...f,graphics:L.readRgfx(f.bytes)};}catch(e){return {...f,error:e.message};}});cache.clear();if(map)renderInspector();}
async function refreshMaps(){maps=await S.listFiles(project.id,'layer');$('maps').replaceChildren(...maps.map(f=>option(f.id,f.name)));if(record)$('maps').value=record.id;previewLayers=new Map();for(const f of maps){try{previewLayers.set(f.fileName,maps.filter(m=>m.fileName===f.fileName).length===1?bakeFromFiles(L.readRlay(f.bytes)).layer:null);}catch{try{previewLayers.set(f.fileName,L.readRlay(f.bytes).layer);}catch{}}}
 if(map){linkError='';try{map=bakeFromFiles(map);}catch(e){linkError=e.message;}renderLayers();renderInspector();}}

async function openRecord(f){await save();if(pending&&conflict&&!confirm('Discard unsaved local changes? Export first to keep them.'))return;f=await S.getFile(f.id)||f;const decoded=L.readRlay(f.bytes);generation++;conflict=false;pending=false;record=f;map=decoded;slots=Array.isArray(f.view?.slots)&&f.view.slots.length===4?[...f.view.slots]:[f.fileName,'','',''];presentation=!!f.view?.presentation;history=[];redo=[];page=0;brush=1;
 $('cx').value=f.view?.cx||0;$('cy').value=f.view?.cy||0;$('zoom').value=f.view?.zoom||2;applyZoom();historyAddress();await refreshMaps();renderAll();status(linkError?'Linked source problem: '+linkError:'Saved in this browser',!!linkError);}
function historyAddress(){try{window.history.replaceState(null,'',K.fileAddress('layer',project.id,record.id,location.search));}catch{}}
async function createMap(name='Untitled',contents=L.makeLayerFile(name),fileName=name+'.rlay'){await save();const existing=await S.listFiles(project.id,'layer');fileName=fileName.replace(/[\\/:*?"<>|]/g,'_');const base=fileName.replace(/\.rlay$/i,'');for(let i=2;existing.some(f=>f.fileName===fileName);i++)fileName=base+' ('+i+').rlay';if(conflict&&pending)throw new Error('Export and reopen the conflicting layer before creating a new one.');const f=await S.putFile({project:project.id,kind:'layer',name:contents.name,fileName,bytes:L.writeRlay(contents),dirty:true});await openRecord(f);}
async function openProject(p,file){await save();project=p;$('project').textContent=p.name;$('studio').href=new URL('studio/?project='+encodeURIComponent(p.id),K.MINOARC_SITE);record=null;map=null;generation++;await refreshAssets();await refreshMaps();const f=maps.find(f=>f.id===file)||maps[0];if(f)await openRecord(f);else await createMap();}
function renderLayers(){$('mapname').value=map.name;$('present').classList.toggle('sel',presentation);$('present').textContent=presentation?'Back to editing':'Presentation';screen.style.cursor=presentation?'default':'crosshair';
 $('layerlist').replaceChildren(...slots.map((id,i)=>{const row=document.createElement('div');row.className='layerrow';const label=document.createElement('label');label.textContent=String(i+1)+(i===0?' · back':i===3?' · front':'');const sel=document.createElement('select');sel.setAttribute('aria-label','Presentation slot '+(i+1));sel.replaceChildren(option('','Empty'),...maps.filter(f=>maps.filter(m=>m.fileName===f.fileName).length===1).map(f=>option(f.fileName,f.name)));if(id&&!maps.some(f=>f.fileName===id))sel.add(option(id,'Missing layer'));sel.value=id;sel.onchange=()=>{slots[i]=sel.value;changed();};row.append(label,sel);return row;}));}
function imageOptions(asset) {
 const images=asset?.graphics?.images||[];
 $('image').replaceChildren(option('','Choose image…'),...images.map((im,i)=>
   option(i,`#${i} · “${im.name || 'Untitled'}” · ${im.w}×${im.h} px · ${im.frames.length} frame${im.frames.length===1?'':'s'}`)));
 $('assetinfo').textContent=images.length?'Each frame sets the cell size. Any image can supply tiles.':'Choose a Pixels file containing images.';
}
function renderInspector(){const l=layer(),linked=!!map.links;for(const id of ['width','height','factorX','factorY','x','y','bank'])$(id).value=l[id];$('wrapX').checked=l.wrapX;$('wrapY').checked=l.wrapY;
 const select=$('graphics');select.replaceChildren(option('','Choose graphics…'),...assets.map(a=>option(a.id,a.fileName+(a.error?' (unreadable)':''))));const matches=assets.filter(a=>a.fileName===l.graphics);select.value=matches.length===1?matches[0].id:'';if(l.graphics&&matches.length!==1)select.add(option('missing','Missing or ambiguous: '+l.graphics)),select.value='missing';
 const a=assets.find(a=>a.id===select.value);sourceFile=a?.id||'';imageOptions(a);
 const resolved=L.resolveImage(l,assets);
 if(resolved){
   $('image').value=resolved.index;
   const n=resolved.image.frames.length-1;
   $('assetinfo').textContent=n ? `Cell size ${l.tw}×${l.th} px · ${n===1?'Frame 1':'Frames 1–'+n} available. Frame 0 is empty.`
     : 'Only frame 0 exists. Layers treats it as empty. Add frame 1 in Pixels to paint with this image.';
 }
 $('warning').textContent=linkError?'Linked layer: '+linkError+' (showing last baked map)':(l.graphics&&!L.resolveImage(l,assets)?'Source missing, ambiguous or resized. Rebind the image to fix.':'');
 for(const id of ['width','height','resize','graphics','image','paint','erase','pick','fill'])$(id).disabled=linked;
 $('editlink').hidden=$('refreshlink').hidden=!linked;
 $('linkinfo').textContent=linked?map.links.sources.length+' '+map.links.axis+' sections · edit source maps to paint': 'Join independent maps into one layer.';

 $('rot').disabled=l.tw!==l.th;if(l.tw!==l.th)$('rot').checked=false;renderTiles();}
function renderAll(){renderLayers();renderInspector();$('undo').disabled=!history.length;$('redo').disabled=!redo.length;}
function bindImage(a,index){const im=a?.graphics?.images[index];if(!im)return;if(layer().cells.some(Boolean)&&(layer().graphics!==a.fileName||layer().image!==im.name||layer().tw!==im.w||layer().th!==im.h)&&!confirm('Keep existing tile indices when changing graphics? They may show different artwork.')){renderInspector();return;}
 if(assets.filter(f=>f.fileName===a.fileName).length!==1){status('Rename duplicate graphics files in Studio before using them.',true);renderInspector();return;}
 snapshot();Object.assign(layer(),{graphics:a.fileName,image:im.name,ordinal:index,tw:im.w,th:im.h,bank:im.bank});brush=1;page=0;cache.clear();changed();renderAll();}
function tileCanvas(res,frame,bank,orientation=0){const key=[res.a.id,res.index,frame,bank,orientation].join(':');if(cache.has(key))return cache.get(key);const im=res.image,p=L.rasterTile(res,frame,bank,orientation);if(!p)return null;
 const c=document.createElement('canvas');c.width=im.w;c.height=im.h;const cx=c.getContext('2d'),d=cx.createImageData(im.w,im.h);d.data.set(L.layerRgba(p));cx.putImageData(d,0,0);if(cache.size>=256)cache.delete(cache.keys().next().value);cache.set(key,c);return c;}
function renderTiles(){const l=layer(),res=L.resolveImage(l,assets),n=res?.image.frames.length||1;page=Math.min(page,Math.floor((n-1)/60));brush=Math.min(Math.max(0,brush),n-1);$('frame').max=n-1;$('frame').value=brush;const start=page*60,end=Math.min(start+60,n);$('range').textContent=start+'–'+(end-1)+' / '+(n-1);$('prev').disabled=!page;$('next').disabled=end>=n;
 $('tiles').replaceChildren(...Array.from({length:end-start},(_,i)=>{const f=start+i,b=document.createElement('button');b.className='tile'+(f===brush?' sel':'');b.title=f?'Frame '+f:'Empty tile';const c=document.createElement('canvas');c.width=c.height=32;const tc=f&&res?tileCanvas(res,f,(l.bank+num('brushbank',0,15))&15):null;if(tc){const cctx=c.getContext('2d');cctx.imageSmoothingEnabled=false;const scale=Math.min(32/tc.width,32/tc.height);cctx.drawImage(tc,(32-tc.width*scale)/2,(32-tc.height*scale)/2,tc.width*scale,tc.height*scale);}b.append(c,document.createTextNode(String(f)));b.onclick=()=>{brush=f;setTool('paint');renderTiles();};return b;}));}
function offsets(l){return L.layerOffsets(l,num('cx',-1000000,1000000),num('cy',-1000000,1000000));}
function bounds(l){const [ox,oy]=offsets(l);return [ox,oy,Math.floor(ox/l.tw),Math.floor(oy/l.th),Math.ceil((ox+320)/l.tw),Math.ceil((oy+180)/l.th)];}
function draw(){if(!map)return;
 const active=presentation?slots.map(id=>id===record.fileName?layer():previewLayers.get(id)):[layer()];
 const result=L.renderLayers(active,assets,{cx:num('cx',-1000000,1000000),cy:num('cy',-1000000,1000000),tick,animate:$('animate').checked,showDisabled:!presentation});
 const d=ctx.createImageData(320,180);d.data.set(L.layerRgba(result.argb));ctx.putImageData(d,0,0);
 if(!presentation&&$('grid').checked){const l=layer(),[ox,oy,x0,y0,x1,y1]=bounds(l);if(l.tw>=4&&l.th>=4){ctx.strokeStyle='rgba(160,160,220,.28)';ctx.beginPath();for(let x=x0;x<=x1;x++){const xx=x*l.tw-ox+.5;ctx.moveTo(xx,0);ctx.lineTo(xx,180);}for(let y=y0;y<=y1;y++){const yy=y*l.th-oy+.5;ctx.moveTo(0,yy);ctx.lineTo(320,yy);}ctx.stroke();}}
}
function setTool(t){tool=t;for(const k of ['paint','erase','pick','fill'])$(k).classList.toggle('sel',k===t);}
function entry(){return tool==='erase'?0:L.tileEntry(brush,{h:$('hflip').checked,v:$('vflip').checked,rotate:$('rot').checked&&!$('rot').disabled,priority:num('brushprio',0,3),bank:num('brushbank',0,15)});}
function point(e){const r=screen.getBoundingClientRect(),l=layer(),[ox,oy]=offsets(l);return [Math.floor(((e.clientX-r.left)*320/r.width+ox)/l.tw),Math.floor(((e.clientY-r.top)*180/r.height+oy)/l.th)];}
function paintAt(x,y){const l=layer(),i=L.cellAt(l,x,y);if(i<0)return;const v=entry();if(l.cells[i]!==v){l.cells[i]=v;changed();}}
function flood(x,y){const l=layer(),i=L.cellAt(l,x,y);if(i<0)return;const old=l.cells[i],v=entry();if(old===v)return;l.cells[i]=v;const stack=[i];while(stack.length){const j=stack.pop(),x=j%l.width,y=Math.floor(j/l.width);for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const k=L.cellAt(l,x+dx,y+dy);if(k>=0&&l.cells[k]===old){l.cells[k]=v;stack.push(k);}}}changed();}
screen.onpointerdown=e=>{if(!map||!record||conflict||presentation||map.links)return;const [x,y]=point(e),i=L.cellAt(layer(),x,y);if(i<0)return;
 if(tool==='pick'){const v=layer().cells[i];brush=v&65535;$('hflip').checked=!!(v&65536);$('vflip').checked=!!(v&131072);$('rot').checked=!!(v&16777216);$('brushprio').value=(v>>>18)&3;$('brushbank').value=(v>>>20)&15;page=Math.floor(brush/60);setTool('paint');renderTiles();return;}
 if(tool!=='erase'&&!L.resolveImage(layer(),assets)){status('Choose a graphics image before painting.',true);return;} snapshot();if(tool==='fill')flood(x,y);else{screen.setPointerCapture(e.pointerId);stroke=[x,y];paintAt(x,y);}$('undo').disabled=false;$('redo').disabled=true;};
screen.onpointermove=e=>{if(!map)return;const [x,y]=point(e);$('coords').textContent=x+', '+y;if(!stroke)return;let [a,b]=stroke;const dx=Math.abs(x-a),dy=-Math.abs(y-b),sx=a<x?1:-1,sy=b<y?1:-1;let err=dx+dy;for(let n=0;n<10000;n++){paintAt(a,b);if(a===x&&b===y)break;const z=2*err;if(z>=dy){err+=dy;a+=sx;}if(z<=dx){err+=dx;b+=sy;}}stroke=[x,y];};
screen.onpointerup=screen.onpointercancel=screen.onlostpointercapture=()=>{stroke=null;};
function restore(from,to){if(!from.length)return;to.push(L.writeRlay(map));map=L.readRlay(from.pop());changed();renderAll();}
function applyZoom(){const z=num('zoom',1,4);screen.style.width=320*z+'px';screen.style.height=180*z+'px';}
for(const key of ['factorX','factorY','x','y','bank','wrapX','wrapY'])$(key).onchange=()=>{if(!map)return;snapshot();layer()[key]=key==='name'?$(key).value:key.startsWith('wrap')?$(key).checked:num(key,+$(key).min,+$(key).max);if(map.links){try{map=bakeFromFiles(map);linkError='';}catch(e){linkError=e.message;}}changed();renderAll();};
$('mapname').onchange=()=>{snapshot();map.name=L.fitLayerName($('mapname').value.trim()||'Untitled');changed();renderAll();};
$('resize').onclick=safe(()=>{const l=layer(),w=num('width',1,256)|0,h=num('height',1,256)|0;if((w<l.width||h<l.height)&&!confirm('Crop cells outside the new dimensions?'))return;snapshot();L.resizeMapLayer(l,w,h);changed();renderAll();});
$('graphics').onchange=()=>{const a=assets.find(a=>a.id===$('graphics').value);sourceFile=a?.id||'';imageOptions(a);};
$('image').onchange=()=>{if($('image').value!=='')bindImage(assets.find(a=>a.id===sourceFile),+$('image').value);};
$('present').onclick=()=>{presentation=!presentation;renderLayers();changed();};
for(const t of ['paint','erase','pick','fill'])$(t).onclick=()=>setTool(t);
$('undo').onclick=()=>restore(history,redo);$('redo').onclick=()=>restore(redo,history);$('zoom').onchange=()=>{applyZoom();if(map)changed();};for(const k of ['cx','cy'])$(k).onchange=()=>{if(map)changed();};
$('frame').onchange=()=>{brush=num('frame',0,+$('frame').max)|0;page=Math.floor(brush/60);renderTiles();};$('brushbank').onchange=renderTiles;$('prev').onclick=()=>{page--;renderTiles();};$('next').onclick=()=>{page++;renderTiles();};
$('new').onclick=safe(async()=>{const n=prompt('Layer name','Untitled');if(n?.trim())await createMap(n.trim());});
$('maps').onchange=safe(async()=>{const f=await S.getFile($('maps').value);if(f)await openRecord(f);});
$('project').onclick=safe(async()=>{await save();if(conflict&&pending)throw new Error('Export and reopen the conflicting layer first.');await openProject(await MinoarcPicker.ask({kind:'layer',one:'layer',many:'layers'}));});
$('export').onclick=safe(async()=>{map=bakeFromFiles(map);const bytes=L.writeRlay(map);MinoarcFiles.download(bytes,record.fileName);await save();if(conflict||pending)return;const latest=await S.getFile(record.id);if(latest?.updated===record.updated){record=await S.putFile({...record,dirty:false});status('Layer exported; saved in this browser');}});$('raw').onclick=safe(()=>{map=bakeFromFiles(map);MinoarcFiles.download(L.rawLayer(layer()),record.fileName.replace(/\.rlay$/i,'.bin'));});
async function importFiles(files){for(const f of files){const bytes=new Uint8Array(await f.arrayBuffer());if(/\.rgfx$/i.test(f.name)){const gfx=L.readRgfx(bytes);await S.putFile({project:project.id,kind:'graphics',name:gfx.name||f.name,fileName:f.name,bytes});}else if(/\.rlay$/i.test(f.name)){const m=L.readRlay(bytes);await createMap(m.name,m,f.name);}else throw new Error('Choose an .rlay or .rgfx file');}await refreshAssets();}
$('disk').onchange=safe(async()=>{await importFiles([...$('disk').files]);$('disk').value='';});$('import').onclick=()=>{$('disk').accept='.rlay,.rgfx';$('disk').click();};$('importgfx').onclick=()=>{$('disk').accept='.rgfx';$('disk').click();};MinoarcFiles.onDrop(safe(importFiles));
S.listen(safe(async msg=>{if(!project||msg.project!==project.id)return;if(msg.type==='project-deleted'){conflict=true;status('Project deleted in Studio. Export your map to keep a copy.',true);return;}if(msg.file===record?.id){if(pending||stroke){conflict=true;status('Layer changed in another tab. Export this copy before reopening.',true);return;}const f=await S.getFile(msg.file);if(f)await openRecord(f);else{conflict=true;status('Layer deleted in Studio. Export to keep a copy.',true);}}else{await refreshAssets();await refreshMaps();}}));
document.addEventListener('visibilitychange',()=>{if(document.hidden)save().catch(e=>status(e.message,true));});window.addEventListener('beforeunload',e=>{if(pending){e.preventDefault();e.returnValue='';}});
function appendLinkRow(value=''){
 const row=document.createElement('div');row.className='layerrow';const sel=document.createElement('select');
 sel.setAttribute('aria-label','Source section');
 sel.replaceChildren(option('','Choose source…'),...maps.filter(f=>{
   try{return !L.readRlay(f.bytes).links&&maps.filter(m=>m.fileName===f.fileName).length===1;}catch{return false;}
 }).map(f=>option(f.fileName,f.name+' ('+f.fileName+')')));
 if(value&&!Array.from(sel.options).some(o=>o.value===value))sel.add(option(value,'Missing: '+value));sel.value=value;
 const remove=document.createElement('button');remove.textContent='Remove';remove.onclick=()=>row.remove();
 const up=document.createElement('button');up.textContent='↑';up.title='Move section earlier';up.onclick=()=>{if(row.previousElementSibling)row.parentElement.insertBefore(row,row.previousElementSibling);};
 row.append(sel,up,remove);$('linkrows').append(row);
}
function showLinkDialog(edit){
 linkEditing=edit;$('linktitle').textContent=edit?'Edit linked sections':'Link maps';$('linkname').value=edit?map.name:'Linked background';
 $('linkaxis').value=edit?map.links.axis:'horizontal';$('linkrows').replaceChildren();
 for(const name of edit?map.links.sources:[map.links?'':record.fileName,''])appendLinkRow(name);
 $('linkstatus').textContent='';$('linkdialog').showModal();
}
$('newlink').onclick=()=>showLinkDialog(false);$('editlink').onclick=()=>showLinkDialog(true);
$('addlinkrow').onclick=()=>{if($('linkrows').children.length<64)appendLinkRow();};
$('cancellink').onclick=()=>$('linkdialog').close();
$('applylink').onclick=async()=>{
 try{
   const sources=Array.from($('linkrows').querySelectorAll('select')).map(s=>s.value),name=L.fitLayerName($('linkname').value.trim()||'Linked background');
   if(sources.length<2||sources.some(s=>!s))throw Error('Choose at least two source sections.');
   let path=linkEditing?record.fileName:name.replace(/[\\/:*?"<>|]/g,'_')+'.rlay';
   if(!linkEditing){const base=path.slice(0,-5);for(let i=2;maps.some(m=>m.fileName===path);i++)path=base+' ('+i+').rlay';}
   $('applylink').disabled=true;
   await layerApi.linkLayers({path,name,axis:$('linkaxis').value,sources,replace:linkEditing});
   await refreshMaps();const f=maps.find(m=>m.fileName===path);if(f&&f.id!==record?.id)await openRecord(f);
   $('linkdialog').close();status('Linked layer saved');
 }catch(e){$('linkstatus').textContent=e.message;}finally{$('applylink').disabled=false;}
};
$('refreshlink').onclick=safe(async()=>{await layerApi.refreshLinkedLayer({path:record.fileName});await refreshMaps();status('Linked layer refreshed');});
const webHost=L.browserLayerHost(S,()=>project,{
 async flush(){if(stroke)throw Error('Finish the current paint stroke first');await save();if(conflict||pending)throw Error('Resolve unsaved layer changes before using tools');},
 async writeActive(previous,bytes){
   if(record?.id!==previous.id)return false;
   if(stroke||pending||conflict||record.updated!==previous.updated)throw Error('Active layer changed since it was read');
   snapshot();map=L.readRlay(bytes);cache.clear();changed();renderAll();await save();if(conflict||pending)throw Error('Layer could not be saved');await refreshMaps();return true;
 },
 async afterWrite(){await refreshMaps();renderAll();}
});
const layerApi=L.makeLayerApi(webHost);
document.minoarc={layers:{...layerApi,getLayer:input=>input===undefined?L.readRlay(L.writeRlay(map)):layerApi.getLayer(input),save,exportLayer:()=>L.writeRlay(map),getProject:()=>project}};
async function boot(){await S.open();S.persist();const a=K.readAddress('layer',location.search),p=a.project&&await S.getProject(a.project);await openProject(p||await MinoarcPicker.ask({kind:'layer',one:'layer',many:'layers',unknown:a.project}),a.file);L.registerWebMcp(layerApi,{window,document,navigator});setInterval(()=>{tick=Math.floor(performance.now()*0.06);draw();},50);}
boot().catch(e=>status(e.message,true));
})();
