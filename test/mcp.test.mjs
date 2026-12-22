// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { decodePng } from '../lib/png.mjs';
import { base64ToBytes } from '../lib/base64.mjs';
import { registerWebMcp } from '../lib/webmcp.mjs';
import { newGraphics,newImage,newAnim,writeRgfx } from '../src/rgfx.js';
import { makeLayerFile,readRlay,writeRlay,tileEntry,resizeMapLayer } from '../src/map.js';
import { renderLayers } from '../src/render.js';
import { makeLayerApi } from '../src/api.js';
import { browserLayerHost } from '../src/browser-host.js';
import { makeServer } from '../mcp/server.mjs';

function fixture(){
 const g=newGraphics();g.images=[newImage('Tiles',{w:2,h:2,format:1,frames:3})];
 g.images[0].frames[1].set([0xffff0000,0xff00ff00,0xff0000ff,0xffffffff]);
 g.images[0].frames[2].fill(0xffffff00);g.anims=[newAnim('cycle',0,[{frame:1,ticks:2},{frame:2,ticks:2}],1,1)];
 return g;
}
const png=r=>decodePng(base64ToBytes(r.dataUrl));
function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'layers-mcp-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(path.join(root,'graphics'));fs.writeFileSync(path.join(root,'graphics','tiles.rgfx'),writeRgfx(fixture()));
 return {root,...makeServer(root)};
}
async function makeMap(api,file='a.rlay'){
 await api.createLayer({path:file,name:'Test',width:2,height:2});
 await api.bindImage({path:file,graphics:'graphics/tiles.rgfx',image:0});
 await api.configureLayer({path:file,wrapX:false,wrapY:false});
}
test('local tools create, edit, inspect, render, persist and reject bad changes',async t=>{
 const {api,root,handle}=setup(t);await makeMap(api);
 await api.paintCells({path:'a.rlay',cells:[{x:0,y:0,frame:1},{x:1,y:1,frame:2}]});
 const before=fs.readFileSync(path.join(root,'a.rlay'));await assert.rejects(api.paintCells({path:'a.rlay',cells:[{x:0,y:0,frame:2},{x:1,y:0,frame:99}]}));assert.deepEqual(fs.readFileSync(path.join(root,'a.rlay')),before);
 await api.fillArea({path:'a.rlay',x:0,y:1,width:1,height:1,frame:2});
 await api.floodFill({path:'a.rlay',x:0,y:1,frame:1});
 assert.deepEqual((await api.getLayer({path:'a.rlay',cells:true})).layer.cells,[1,0,1,1]);
 const render=await api.renderPng({layers:['a.rlay'],width:4,height:4,scale:1,tick:2,transparent:true});
 assert.equal(png(render).argb[0],0xffffff00);assert.equal(png(render).argb[2],0);
 const reply=await handle({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'renderPng',arguments:{layers:['a.rlay'],width:4,height:4,scale:1}}});
 assert.equal(reply.result.content[0].type,'image');assert.equal(reply.result.content[0].mimeType,'image/png');
 assert.equal(decodePng(base64ToBytes(reply.result.content[0].data)).width,4);
 const sheet=await api.renderTilesPng({path:'graphics/tiles.rgfx',image:0,count:3});assert.equal(sheet.count,3);assert.equal(png(sheet).width,6);
 await assert.rejects(api.createLayer({path:'a.rlay',name:'Overwrite'}));await assert.rejects(api.createLayer({path:'../outside.rlay',name:'Escape'}));
 const listed=await api.listFiles();assert.deepEqual(listed.files.map(f=>f.path),['a.rlay','graphics/tiles.rgfx']);
});
test('pixel rendering handles animation, clipping, wrap, priority, offsets, and orientation',()=>{
 const g=fixture(),asset={fileName:'tiles.rgfx',graphics:g},l=makeLayerFile().layer;
 resizeMapLayer(l,1,1);Object.assign(l,{graphics:asset.fileName,image:'Tiles',tw:2,th:2,wrapX:false,wrapY:false});l.cells[0]=tileEntry(1,{h:true});
 const options={width:2,height:2,animate:false,background:0};
 assert.deepEqual([...renderLayers([l],[asset],options).argb],[0xff00ff00,0xffff0000,0xffffffff,0xff0000ff]);
 assert.deepEqual([...renderLayers([l],[asset],{...options,cx:-1}).argb],[0,0xff00ff00,0,0xffffffff]);
 l.wrapX=l.wrapY=true;assert.equal(renderLayers([l],[asset],{...options,cx:-1}).argb[0],0xffff0000);
 assert.equal(renderLayers([l],[asset],{...options,animate:true,tick:2}).argb[0],0xffffff00);
 const top={...l,cells:Uint32Array.of(tileEntry(2))};l.cells[0]=tileEntry(1,{priority:3});assert.equal(renderLayers([l,top],[asset],options).argb[0],0xffff0000);
 l.enabled=false;assert.equal(renderLayers([l],[asset],options).argb[0],0);assert.equal(renderLayers([l],[asset],{...options,showDisabled:true}).argb[0],0xffff0000);
});
test('transformRegion turns the tile artwork as well as cell positions',async t=>{
 const {api}=setup(t);await makeMap(api);await api.paintCells({path:'a.rlay',cells:[{x:0,y:0,frame:1}]});
 const opt={layers:['a.rlay'],width:4,height:4,scale:1,animate:false,transparent:true};
 const b=png(await api.renderPng(opt)).argb;await api.transformArea({path:'a.rlay',x:0,y:0,width:2,height:2,transform:'rotate90'});const a=png(await api.renderPng(opt)).argb;
 for(let y=0;y<4;y++)for(let x=0;x<4;x++)assert.equal(a[y*4+x],b[(3-x)*4+y]);
});
test('stdio advertises tools and responds in MCP JSON-RPC',t=>{
 const {root}=setup(t),req=[{jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25'}},{jsonrpc:'2.0',id:2,method:'tools/list'}];
 const r=spawnSync(process.execPath,['mcp/server.mjs','--root',root],{input:req.map(v=>JSON.stringify(v)).join('\n')+'\n',encoding:'utf8'});assert.equal(r.status,0,r.stderr);
 const rows=r.stdout.trim().split('\n').map(JSON.parse);assert.equal(rows[0].result.serverInfo.name,'minoarc-layers');assert(rows[1].result.tools.some(t=>t.name==='renderPng'));
});
test('browser host uses project files, persists edits and exposes WebMCP image results',async()=>{
 let updated=1;const files=[{id:'g',project:'p',kind:'graphics',fileName:'tiles.rgfx',bytes:writeRgfx(fixture()),updated}];
 const store={listFiles:async p=>files.filter(f=>f.project===p),getProject:async()=>({id:'p'}),putFile:async f=>{const out={...f,id:f.id||'new',updated:++updated};const i=files.findIndex(x=>x.id===out.id);if(i<0)files.push(out);else files[i]=out;return out;}};
 const api=makeLayerApi(browserLayerHost(store,()=>({id:'p'})));
 await api.createLayer({path:'test.rlay',name:'Test',width:1,height:1});
 await api.bindImage({path:'test.rlay',graphics:'tiles.rgfx',image:0});
 await api.paintCells({path:'test.rlay',cells:[{x:0,y:0,frame:1}]});
 assert.equal(readRlay(files[1].bytes).layer.cells[0],1);assert.equal(files[1].dirty,true);
 const registered=[];const registration=registerWebMcp(api,{navigator:{modelContext:{registerTool:t=>registered.push(t)}}});await registration.ready;
 assert.equal(registered.length,api.tools.length);const result=await registered.find(t=>t.name==='renderPng').execute({layers:['test.rlay'],width:2,height:2,scale:1});
 assert.equal(result.content[0].type,'image');assert.equal(decodePng(base64ToBytes(result.content[0].data)).width,2);
 await assert.rejects(api.createLayer({path:'../bad.rlay',name:'Bad'}));await assert.rejects(api.createLayer({path:'test.rlay',name:'Duplicate'}));
});
test('classic browser bundle and local MCP produce byte-identical PNGs',async t=>{
 const {api}=setup(t);await makeMap(api);await api.paintCells({path:'a.rlay',cells:[{x:0,y:0,frame:1}]});
 const opts={layers:['a.rlay'],width:4,height:4,tick:3,scale:2};
 const expected=await api.renderPng(opts);
 const {bundle}=await import('../lib/build-tools.mjs'),{runInNewContext}=await import('node:vm'),{fileURLToPath}=await import('node:url');
 const vm={TextEncoder,TextDecoder,Uint8Array,Uint32Array,Uint8ClampedArray,DataView,ArrayBuffer,AbortController};
 runInNewContext(bundle(fileURLToPath(new URL('..',import.meta.url)),'LAYERS'),vm);
 const map=makeLayerFile('Test');resizeMapLayer(map.layer,2,2);Object.assign(map.layer,{graphics:'tiles.rgfx',image:'Tiles',tw:2,th:2,wrapX:false,wrapY:false});map.layer.cells[0]=1;
 const files=[{id:'g',kind:'graphics',fileName:'tiles.rgfx',bytes:writeRgfx(fixture())},{id:'l',kind:'layer',fileName:'a.rlay',bytes:writeRlay(map)}];
 const store={listFiles:async()=>files};
 const browserApi=vm.LAYERS.makeLayerApi(vm.LAYERS.browserLayerHost(store,()=>({id:'project'})));
 const registered=[];await vm.LAYERS.registerWebMcp(browserApi,{window:{toolManager:{registerTool:t=>registered.push(t)}}}).ready;
 const actual=await registered.find(t=>t.name==='renderPng').execute(opts);
 assert.equal(actual.dataUrl,expected.dataUrl);
});

test('four horizontal linked sections occupy one baked map and repeat as a whole',async t=>{
 const {api,root}=setup(t);
 for(let i=0;i<4;i++){await makeMap(api,'section'+i+'.rlay');await api.paintCells({path:'section'+i+'.rlay',cells:[{x:0,y:0,frame:i%2+1}]});}
 const sources=Array.from({length:4},(_,i)=>'section'+i+'.rlay');
 await api.linkLayers({path:'long.rlay',axis:'horizontal',sources,name:'Skyline'});
 await api.configureLayer({path:'long.rlay',wrapX:true,wrapY:false});
 const l=await api.getLayer({path:'long.rlay',cells:true});
 assert.equal(l.layer.width,8);assert.equal(l.layer.height,2);assert.deepEqual(l.links.sources,sources);
 assert.deepEqual(l.layer.cells.slice(0,8),[1,0,2,0,1,0,2,0]);
 const image=png(await api.renderPng({layers:['long.rlay'],width:20,height:8,scale:1,animate:false,transparent:true}));
 assert.equal(image.argb[0],0xffff0000);assert.equal(image.argb[4],0xffffff00);assert.equal(image.argb[16],0xffff0000);assert.equal(image.argb[4*20],0);
 const edit=await api.paintCells({path:'section0.rlay',cells:[{x:0,y:0,frame:2}]});assert.deepEqual(edit.refreshed,['long.rlay']);
 const baked=readRlay(new Uint8Array(fs.readFileSync(path.join(root,'long.rlay'))));assert.equal(baked.layer.cells[0],2);
 await assert.rejects(api.paintCells({path:'long.rlay',cells:[{x:0,y:0,frame:1}]}),/source sections/);
 await assert.rejects(api.linkLayers({path:'nested.rlay',axis:'horizontal',sources:['long.rlay','section0.rlay']}),/nested/);
 await api.linkLayers({path:'vertical.rlay',axis:'vertical',sources:['section0.rlay','section1.rlay']});
 assert.equal((await api.getLayer({path:'vertical.rlay'})).layer.height,4);
 const resized=await api.configureLayer({path:'section0.rlay',height:3});assert(resized.warnings.some(w=>w.includes('long.rlay')));
 await assert.rejects(api.refreshLinkedLayer({path:'long.rlay'}),/perpendicular/);
 assert.equal(readRlay(new Uint8Array(fs.readFileSync(path.join(root,'long.rlay')))).layer.width,8);
});
test('linked sources preserve absolute palette banks despite different base banks',async t=>{
 const {api}=setup(t);
 await makeMap(api,'a.rlay');await makeMap(api,'b.rlay');
 await api.configureLayer({path:'a.rlay',bank:2});await api.configureLayer({path:'b.rlay',bank:5});
 await api.paintCells({path:'a.rlay',cells:[{x:0,y:0,frame:1,bank:3}]});await api.paintCells({path:'b.rlay',cells:[{x:0,y:0,frame:2,bank:6}]});
 await api.linkLayers({path:'combined.rlay',axis:'horizontal',sources:['a.rlay','b.rlay']});
 await api.configureLayer({path:'combined.rlay',bank:7});
 const l=(await api.getLayer({path:'combined.rlay',cells:true})).layer;
 assert.equal((l.bank+((l.cells[0]>>>20)&15))&15,5);assert.equal((l.bank+((l.cells[2]>>>20)&15))&15,11);
});
