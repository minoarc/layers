// SPDX-License-Identifier: GPL-3.0-only
// Shared tool table. Hosts provide project files; all file formats and edits
// are the same in Node and the browser. Mutations persist only after validation.
import { schema, makeToolApi } from '../lib/tools.mjs';
import { makeLayerFile, readRlay, writeRlay, fitLayerName, resizeMapLayer, tileEntry, resolveImage, composeLinkedMap } from './map.js';
import { readRgfx } from './rgfx.js';
import { renderLayers, layerPng, rasterTile } from './render.js';

const layerSchema=schema, layerPath=layerSchema.str('Layer file path (.rlay), as returned by listFiles', {maxLength:1024});
const graphicsPath=layerSchema.str('Graphics file path (.rgfx), as returned by listFiles',{maxLength:1024});
const coordinate=layerSchema.int('Zero-based map cell coordinate',0,255);
const dim=layerSchema.int('Map size in cells',1,256);
const frame=layerSchema.int('Image frame; 0 erases',0,65535);
const layerBrush={frame,h:layerSchema.bool('Horizontal flip',false),v:layerSchema.bool('Vertical flip',false),rotate:layerSchema.bool('Quarter-turn clockwise (square tiles only)',false),priority:layerSchema.int('Cell priority',0,3,0),bank:layerSchema.int('Relative palette bank',0,15,0)};
const layerSettings={name:layerSchema.str('Display name'),enabled:layerSchema.bool('Visible in presentation'),wrap:layerSchema.bool('Compatibility: set both repeat axes'),wrapX:layerSchema.bool('Repeat horizontally'),wrapY:layerSchema.bool('Repeat vertically'),bank:layerSchema.int('Base palette bank',0,15),factorX:layerSchema.num('Horizontal parallax',-32768,32767.99998474121),factorY:layerSchema.num('Vertical parallax',-32768,32767.99998474121),x:layerSchema.int('Horizontal offset in pixels',-32768,32767),y:layerSchema.int('Vertical offset in pixels',-32768,32767),width:dim,height:dim};
const previewOptions={width:layerSchema.int('Viewport width in pixels',1,1024,320),height:layerSchema.int('Viewport height in pixels',1,1024,180),cx:layerSchema.int('Camera X in pixels',-1000000,1000000,0),cy:layerSchema.int('Camera Y in pixels',-1000000,1000000,0),tick:layerSchema.int('Animation time in 1/60 second ticks',0,2147483647,0),animate:layerSchema.bool('Apply tile animations',true),scale:layerSchema.int('Nearest-neighbor output scale',1,4,2),transparent:layerSchema.bool('Transparent background',false),showDisabled:layerSchema.bool('Show disabled maps too (editing preview)',false)};
const layerBaseName=p=>p.split(/[\\/]/).pop();
function fileKind(p,extension){if(!p.toLowerCase().endsWith(extension))throw Error('Expected '+extension+' file');}
async function fetchLayer(host,path){fileKind(path,'.rlay');const file=await host.read(path,'layer');return {file,map:readRlay(file.bytes)};}
async function fetchGraphics(host,path){fileKind(path,'.rgfx');const file=await host.read(path,'graphics');return {fileName:file.fileName||layerBaseName(path),graphics:readRgfx(file.bytes)};}
async function layerAssets(host,layers){
  const files=await host.list(),names=new Set(layers.filter(Boolean).map(l=>l.graphics)),out=[];
  for(const name of names){
    const matches=files.filter(f=>f.kind==='graphics'&&f.fileName===name);
    if(matches.length===1)out.push(await fetchGraphics(host,matches[0].path));
    else if(matches.length>1)for(const f of matches)out.push({fileName:f.fileName,graphics:{images:[]}});
  }
  return out;
}
function describeLayer(map,includeCells=false){
  const {cells,...l}=map.layer;return {name:map.name,...(map.links?{links:map.links}:{}),layer:{...l,cellCount:cells.length,usedCells:cells.reduce((a,c)=>a+!!(c&65535),0),...(includeCells?{cells:Array.from(cells)}:{})}};
}
function sameLayerBytes(a,b){return a.length===b.length&&a.every((v,i)=>v===b[i]);}
async function resolveLinkedSources(host,links){
  const list=await host.list();
  return Promise.all(links.sources.map(async name=>{
    const matches=list.filter(f=>f.kind==='layer'&&f.fileName===name);
    if(matches.length!==1)throw Error('Missing or ambiguous linked section: '+name);
    return (await fetchLayer(host,matches[0].path)).map;
  }));
}
export async function rebuildLinkedMap(host,map){
  return map.links?composeLinkedMap(map,await resolveLinkedSources(host,map.links)):map;
}
// Re-bake every directly dependent layer after a section edit. If a source
// becomes incompatible, keep its last good bake and report the error.
export async function refreshLinkedDependents(host,source){
  const refreshed=[],warnings=[],list=await host.list();
  for(const f of list.filter(f=>f.kind==='layer')){
    try{
      const {file,map}=await fetchLayer(host,f.path);
      if(!map.links?.sources.includes(source))continue;
      const next=writeRlay(await rebuildLinkedMap(host,map));
      if(!sameLayerBytes(file.bytes,next)){await host.write(f.path,next,file);refreshed.push(f.path);}
    }catch(e){warnings.push(f.path+': '+e.message);}
  }
  return {refreshed,warnings};
}
async function editLayer(host,path,fn,{settings=false}={}){
  const {map,file}=await fetchLayer(host,path);
  if(map.links&&!settings)throw Error('This is a linked layer. Edit its source sections instead.');
  const result=await fn(map),next=await rebuildLinkedMap(host,map);
  await host.write(path,writeRlay(next),file);
  const dependents=next.links?{}:await refreshLinkedDependents(host,file.fileName||layerBaseName(path));
  return {...describeLayer(next),...result,...dependents,path};
}
async function layerBrushFor(host,l,brush){
  if(!brush.frame)return 0;
  const res=resolveImage(l,await layerAssets(host,[l]));
  if(!res||brush.frame>=res.image.frames.length)throw Error('Bind a unique graphics image and choose a valid frame first');
  if(brush.rotate&&l.tw!==l.th)throw Error('Rotation requires square tiles');
  return tileEntry(brush.frame,brush);
}
function checkedCell(l,x,y){if(x>=l.width||y>=l.height||x<0||y<0)throw Error('Cell outside map: '+x+','+y);return y*l.width+x;}
function layerTool(name,title,description,properties,required,readOnly,run){return {name,title,description,inputSchema:layerSchema.obj(properties,required),readOnly,run};}
export const LAYER_TOOLS=[
  layerTool('listFiles','List project files','List .rlay and .rgfx files available to this project or local root.',{},[],true,async(_,h)=>({files:await h.list()})),
  layerTool('getLayer','Inspect layer','Get independent layer settings, graphics reference and optionally the row-major raw uint32 tile words.',{path:layerPath,cells:layerSchema.bool('Include raw cell words',false)},['path'],true,async(a,h)=>describeLayer(await rebuildLinkedMap(h,(await fetchLayer(h,a.path)).map),a.cells)),
  layerTool('getGraphics','Inspect graphics','Inspect unified images and tile animations in a Pixels bundle; frame 0 is empty for tile layers.',{path:graphicsPath},['path'],true,async(a,h)=>{
    const {graphics:g}=await fetchGraphics(h,a.path);return {name:g.name,paletteBanks:g.banks.map((_,i)=>g.palFirst+i),images:g.images.map(({frames,...im},index)=>({...im,index,frames:frames.length})),animations:g.anims};
  }),
  layerTool('createLayer','Create layer','Create an empty independent .rlay file. Refuses an existing file.',{path:layerPath,name:layerSchema.str('Display name'),width:layerSchema.int('Width in cells',1,256,40),height:layerSchema.int('Height in cells',1,256,24)},['path','name'],false,async(a,h)=>{
    fileKind(a.path,'.rlay');const map=makeLayerFile(a.name);resizeMapLayer(map.layer,a.width,a.height);await h.write(a.path,writeRlay(map),null);return {path:a.path,...describeLayer(map)};
  }),
  layerTool('configureLayer','Configure layer','Set any supplied properties; resizing preserves overlapping cells and crops outside cells.',{path:layerPath,...layerSettings},['path'],false,async(a,h)=>editLayer(h,a.path,map=>{
    const {path,name,width,height,wrap,...settings}=a;
    if(wrap!==undefined)Object.assign(map.layer,{wrapX:wrap,wrapY:wrap});if(name!==undefined)map.name=fitLayerName(name);
    if(map.links&&(width!==undefined||height!==undefined))throw Error('Resize the source sections instead');
    Object.assign(map.layer,settings);if(!map.links)resizeMapLayer(map.layer,width??map.layer.width,height??map.layer.height);
  },{settings:true})),
  layerTool('linkLayers','Link sections','Join two or more independent layer files edge-to-edge in one repeating hardware layer. Sources must share an RGFX image and perpendicular dimension. Output is a baked layer with reusable source links.',{path:layerPath,name:layerSchema.str('Output display name'),axis:layerSchema.str('Join direction',{enum:['horizontal','vertical']}),sources:layerSchema.list(layerPath,'Ordered source paths (left-to-right or top-to-bottom)',{minItems:2,maxItems:64}),replace:layerSchema.bool('Update an existing linked layer',false)},['path','axis','sources'],false,async(a,h)=>{
    fileKind(a.path,'.rlay');const list=await h.list(),name=layerBaseName(a.path);
    const existing=list.filter(f=>f.kind==='layer'&&f.fileName===name);
    if(existing.length>1||existing.length&&!a.replace)throw Error('Output filename already exists or is ambiguous');
    const names=a.sources.map(p=>{const found=list.filter(f=>f.kind==='layer'&&f.path===p);if(found.length!==1)throw Error('Unknown or ambiguous source path: '+p);return found[0].fileName;});if(names.includes(name))throw Error('A linked layer cannot reference itself');
    const links={axis:a.axis,sources:names},sources=await resolveLinkedSources(h,links);
    const previous=existing.length?await fetchLayer(h,existing[0].path):null;
    if(previous&&(!previous.map.links||existing[0].path!==a.path))throw Error('Only an existing linked layer at the exact output path can be replaced');
    const base=previous?.map||{name:fitLayerName(a.name||name.replace(/\.rlay$/i,'')),layer:{...sources[0].layer}};
    if(a.name!==undefined)base.name=fitLayerName(a.name);
    base.links=links;
    const map=composeLinkedMap(base,sources);await h.write(a.path,writeRlay(map),previous?.file||null);
    return {path:a.path,...describeLayer(map)};
  }),
  layerTool('refreshLinkedLayer','Refresh linked layer','Rebuild the baked tile map from its current source files without changing settings.',{path:layerPath},['path'],false,async(a,h)=>{
    const {file,map}=await fetchLayer(h,a.path);if(!map.links)throw Error('Not a linked layer');
    const next=await rebuildLinkedMap(h,map);await h.write(a.path,writeRlay(next),file);return {path:a.path,...describeLayer(next)};
  }),
  layerTool('bindImage','Bind graphics image','Bind an image by ordinal; existing indices are kept only when valid. Use clear=true to replace all cells with empty cells.',{path:layerPath,graphics:graphicsPath,image:layerSchema.int('Image ordinal',0,65535),clear:layerSchema.bool('Clear existing cells',false)},['path','graphics','image'],false,async(a,h)=>editLayer(h,a.path,async map=>{
    const asset=await fetchGraphics(h,a.graphics),im=asset.graphics.images[a.image];if(!im)throw Error('Invalid image ordinal');
    const matches=(await h.list()).filter(f=>f.kind==='graphics'&&f.fileName===asset.fileName);if(matches.length!==1)throw Error('Graphics filename must be unique');
    const l=map.layer;if(a.clear)l.cells.fill(0);else if(l.cells.some(c=>(c&65535)>=im.frames.length))throw Error('Existing cells refer to missing frames; clear or erase them first');
    Object.assign(l,{graphics:asset.fileName,image:im.name,ordinal:a.image,tw:im.w,th:im.h,bank:im.bank});
  })),
  layerTool('paintCells','Paint cells','Set a batch of explicit map cells. All are validated before the file is saved. Frame 0 erases.',{path:layerPath,cells:layerSchema.list(layerSchema.obj({x:coordinate,y:coordinate,...layerBrush},['x','y','frame']),'Cells to edit',{minItems:1,maxItems:65536})},['path','cells'],false,async(a,h)=>editLayer(h,a.path,async map=>{
    const l=map.layer,assets=await layerAssets(h,[l]),res=resolveImage(l,assets);
    for(const c of a.cells){const i=checkedCell(l,c.x,c.y);if(c.frame&&(!res||c.frame>=res.image.frames.length))throw Error('Invalid frame '+c.frame);if(c.frame&&c.rotate&&l.tw!==l.th)throw Error('Rotation requires square tiles');l.cells[i]=tileEntry(c.frame,c);}
    return {painted:a.cells.length};
  })),
  layerTool('fillArea','Fill rectangle','Paint or erase a rectangular region, with no wrap beyond the map boundary.',{path:layerPath,x:coordinate,y:coordinate,width:dim,height:dim,...layerBrush},['path','x','y','width','height','frame'],false,async(a,h)=>editLayer(h,a.path,async map=>{
    const l=map.layer;checkedCell(l,a.x,a.y);checkedCell(l,a.x+a.width-1,a.y+a.height-1);const v=await layerBrushFor(h,l,a);
    for(let y=a.y;y<a.y+a.height;y++)l.cells.fill(v,y*l.width+a.x,y*l.width+a.x+a.width);return {painted:a.width*a.height};
  })),
  layerTool('floodFill','Flood fill','Replace connected cells with the same raw entry (four neighbors; respects the map wrap setting).',{path:layerPath,x:coordinate,y:coordinate,...layerBrush},['path','x','y','frame'],false,async(a,h)=>editLayer(h,a.path,async map=>{
    const l=map.layer,i=checkedCell(l,a.x,a.y),old=l.cells[i],v=await layerBrushFor(h,l,a);if(old===v)return {painted:0};
    const todo=[i];l.cells[i]=v;let count=0;while(todo.length){const j=todo.pop(),x=j%l.width,y=Math.floor(j/l.width);count++;
      for(let [nx,ny] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]){if(l.wrapX)nx=(nx+l.width)%l.width;if(l.wrapY)ny=(ny+l.height)%l.height;if(nx<0||ny<0||nx>=l.width||ny>=l.height)continue;const k=ny*l.width+nx;if(l.cells[k]===old){l.cells[k]=v;todo.push(k);}}
    }return {painted:count};
  })),
  layerTool('transformArea','Transform region','Mirror a rectangular region or rotate a square region of square tiles clockwise; moves cells and their artwork orientation.',{path:layerPath,x:coordinate,y:coordinate,width:dim,height:dim,transform:layerSchema.str('Transform',{enum:['flipX','flipY','rotate90']})},['path','x','y','width','height','transform'],false,async(a,h)=>editLayer(h,a.path,map=>{
    const l=map.layer;checkedCell(l,a.x,a.y);checkedCell(l,a.x+a.width-1,a.y+a.height-1);
    const rot=a.transform==='rotate90';if(rot&&(a.width!==a.height||l.tw!==l.th))throw Error('Rotation requires a square region and square tiles');
    const original=l.cells.slice();
    for(let y=0;y<a.height;y++)for(let x=0;x<a.width;x++){
      let sx=x,sy=y;if(a.transform==='flipX')sx=a.width-1-x;else if(a.transform==='flipY')sy=a.height-1-y;else [sx,sy]=[y,a.width-1-x];
      let e=original[(a.y+sy)*l.width+a.x+sx];
      if(e&65535){
        if(a.transform==='flipX')e^=1<<16;else if(a.transform==='flipY')e^=1<<17;
        else {const hf=(e>>>16)&1,vf=(e>>>17)&1,r=(e>>>24)&1;e=(e&~0x01030000)|((vf^r)<<16)|((hf^r)<<17)|((r^1)<<24);}
      }
      l.cells[(a.y+y)*l.width+a.x+x]=e;
    }return {transformed:a.width*a.height};
  })),
  layerTool('renderPng','Render layers','Render one to four layers from back to front as an actual PNG image at a chosen camera position and animation tick. Empty strings leave slots empty.',{layers:layerSchema.list(layerSchema.str('Layer path or empty slot'),'Back-to-front slots',{minItems:1,maxItems:4}),...previewOptions},['layers'],true,async(a,h)=>{
    const layers=await Promise.all(a.layers.map(async p=>p?(await rebuildLinkedMap(h,(await fetchLayer(h,p)).map)).layer:null));
    return layerPng(renderLayers(layers,await layerAssets(h,layers),{...a,background:a.transparent?0:0xff080715}),a.scale);
  }),
  layerTool('renderTilesPng','Render tile sheet','View a numbered range of consecutive frame indices in row-major order as a PNG sheet. Frame 0 is empty.',{path:graphicsPath,image:layerSchema.int('Image ordinal',0,65535),start:layerSchema.int('First frame',0,65534,0),count:layerSchema.int('Number of frames',1,256,32),columns:layerSchema.int('Sheet columns',1,32,8),bank:layerSchema.int('Palette bank override',0,15),scale:layerSchema.int('Nearest-neighbor scale',1,4,1)},['path','image'],true,async(a,h)=>{
    const asset=await fetchGraphics(h,a.path),im=asset.graphics.images[a.image];if(!im||a.start>=im.frames.length)throw Error('Invalid image or start frame');
    const count=Math.min(a.count,im.frames.length-a.start),columns=Math.min(a.columns,count),width=columns*im.w,height=Math.ceil(count/columns)*im.h;
    if(width*a.scale>2048||height*a.scale>2048)throw Error('Sheet too large; reduce columns, count or scale');
    const argb=new Uint32Array(width*height).fill(0xff080715),res={a:asset,image:im,index:a.image};
    for(let n=0;n<count;n++){if(a.start+n===0)continue;const tile=rasterTile(res,a.start+n,a.bank??im.bank);if(!tile)throw Error('Missing palette bank');const x=(n%columns)*im.w,y=Math.floor(n/columns)*im.h;for(let j=0;j<im.h;j++)for(let i=0;i<im.w;i++)if(tile[j*im.w+i]>>>24)argb[(y+j)*width+x+i]=tile[j*im.w+i];}
    return {...layerPng({width,height,argb},a.scale),start:a.start,count,columns,tileWidth:im.w*a.scale,tileHeight:im.h*a.scale};
  })
];
export function makeLayerApi(host){
  const api=makeToolApi({tools:LAYER_TOOLS,version:'1',app:'layers',context:()=>host.forCall?host.forCall():host});
  // Serialize async tool calls so edits cannot race other MCP edits.
  const call=api.call;let queue=Promise.resolve();
  api.call=(name,input)=>{const next=queue.then(()=>call(name,input));queue=next.catch(()=>{});return next;};
  return api;
}
