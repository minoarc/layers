// SPDX-License-Identifier: GPL-3.0-only
import test from 'node:test';
import assert from 'node:assert/strict';
import L from '../src/index.js';
import { newGraphics, newImage, newAnim } from '../src/rgfx.js';
import { readChunks, writeChunks } from '../lib/chunks.mjs';

test('presentation orders cells, selects animation frames and floors negative scroll',()=>{
  const graphics = newGraphics();
  graphics.images = [newImage('lamp',{w:2,h:2,frames:3,format:1})];
  graphics.images[0].frames[2].set([1,2,3,4].map(x=>0xff000000+x));
  graphics.anims = [newAnim('flame',0,[{frame:1,ticks:3},{frame:2,ticks:3}],1,1)];
  const l = L.makeLayerFile().layer;
  L.resizeMapLayer(l,1,1);
  Object.assign(l,{image:'lamp',graphics:'lamp.rgfx',tw:2,th:2,wrapX:false,wrapY:false,factorX:0.25,bank:15});
  l.cells[0] = L.tileEntry(1,{priority:3,bank:2,rotate:true});
  const front = {...l,cells:Uint32Array.of(L.tileEntry(2))};
  const calls = [];
  L.presentLayers([l,front],[{fileName:l.graphics,graphics}],-1,0,4,(...args)=>calls.push(args));
  assert.deepEqual(calls.map(a=>a.slice(1,6)),[[2,15,0,1,0],[2,1,4,1,0]]);
  const [res,frame,bank,orientation] = calls[1];
  assert.deepEqual([...L.tilePixels(res,frame,bank,orientation)].map(c=>c&255),[3,1,4,2]);
});

test('read offset views and reject metadata after map data',()=>{
  const bytes = L.writeRlay(L.makeLayerFile('Moon'));
  const view = Buffer.concat([Buffer.of(0),bytes]).subarray(1);
  assert.equal(L.readRlay(view).name,'Moon');
  const [version,title,map] = readChunks(bytes,'RLAY');
  assert.throws(()=>L.readRlay(writeChunks('RLAY',[version,map,title])),/metadata/);
});
