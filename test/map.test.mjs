// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitLayerName, makeLayerFile, readRlay, writeRlay, resizeMapLayer, tileEntry, rawLayer, resolveImage, cellAt } from '../src/map.js';
import { newGraphics, newImage, newAnim, readRgfx, writeRgfx, animEntryAt } from '../src/rgfx.js';
import { KINDS, appUrl, kindOfFileName } from '../lib/kinds.mjs';

test('a file holds exactly one portable tile layer',()=>{
 const m=makeLayerFile('Forest 🌲'),l=m.layer;Object.assign(l,{graphics:'forest.rgfx',image:'trees',ordinal:2,tw:13,th:19,factorX:0.25,factorY:-0.5,x:-12,y:40,wrapX:false,wrapY:false});
 l.cells[0]=tileEntry(65,{h:true,v:true,rotate:true,priority:3,bank:15});assert.deepEqual(readRlay(writeRlay(m)),m);
 assert.equal(new DataView(rawLayer(l).buffer).getUint32(0,true),0x01ff0041);
 assert.equal(tileEntry(0,{h:true,priority:3}),0);
});
test('resize preserves coordinates and checks bounds',()=>{
 const l=makeLayerFile().layer;l.cells[41]=7;resizeMapLayer(l,3,2);assert.equal(l.cells[4],7);assert.equal(l.cells.length,6);assert.throws(()=>resizeMapLayer(l,257,1));
 assert.equal(cellAt(l,-1,-1),5);l.wrapX=l.wrapY=false;assert.equal(cellAt(l,-1,0),-1);
});
test('corruption and invalid entries are refused',()=>{
 const m=makeLayerFile(),b=writeRlay(m);b[25]^=1;assert.throws(()=>readRlay(b));m.layer.cells[0]=0x80000000;assert.throws(()=>writeRlay(m));assert.throws(()=>tileEntry(65536));
});
test('unified pixels, rectangular images, animation, and file references',()=>{
 const g=newGraphics();g.images=[newImage('trees',{w:13,h:19,frames:3})];g.anims=[newAnim('wind',0,[{frame:1,ticks:3},{frame:2,ticks:3}],1,1)];
 const graphics=readRgfx(writeRgfx(g)),a={fileName:'forest.rgfx',graphics};const l=makeLayerFile().layer;
 Object.assign(l,{graphics:a.fileName,image:'trees',ordinal:0,tw:13,th:19});
 assert.equal(resolveImage(l,[a]).image.w,13);assert.equal(animEntryAt(graphics.anims[0],4).entry,1);
 assert.equal(resolveImage(l,[a,a]),null);l.tw=8;assert.equal(resolveImage(l,[a]),null);
});
test('Studio registry uses the same file kind',()=>{assert.equal(KINDS.layer.folder,'layers');assert.equal(kindOfFileName('tree.RLAY'),'layer');assert.equal(appUrl('layer',{project:'p',file:'f'}),'https://minoarc.com/layers/?project=p&layer=f');});

test('standalone classic-script bundle round trips without module loading', async()=>{
 const { bundle }=await import('../lib/build-tools.mjs');
 const { runInNewContext }=await import('node:vm');
 const { fileURLToPath }=await import('node:url');
 const context={ TextEncoder, TextDecoder, Uint8Array, Uint32Array, DataView };
 runInNewContext(bundle(fileURLToPath(new URL('..',import.meta.url)),'LAYERS'),context);
 const api=context.LAYERS;
 assert.equal(api.readRlay(api.writeRlay(api.makeLayerFile('Trees'))).name,'Trees');
});

test('container name length is measured in UTF-8 bytes without splitting characters',()=>{
 const name='a'.repeat(63)+'🌲';
 assert.equal(fitLayerName(name),'a'.repeat(63));
 const map=makeLayerFile('🌲'.repeat(20));
 assert.equal(map.name,'🌲'.repeat(16));
 map.name=name;
 assert.equal(readRlay(writeRlay(map)).name,'a'.repeat(63));
});

test('all four repeat modes round-trip and preserve v1 compatibility',()=>{
 for(const wrapX of [true,false])for(const wrapY of [true,false]){
   const map=makeLayerFile('Repeat');Object.assign(map.layer,{wrapX,wrapY});resizeMapLayer(map.layer,2,3);
   const bytes=writeRlay(map),l=readRlay(bytes).layer;
   assert.equal(l.wrapX,wrapX);assert.equal(l.wrapY,wrapY);
   assert.equal(cellAt(l,-1,0),wrapX?1:-1);assert.equal(cellAt(l,0,-1),wrapY?4:-1);
 }
});
