// SPDX-License-Identifier: GPL-3.0-only
import { readChunks, writeChunks } from '../lib/chunks.mjs';
export const MAP_LIMIT = 256;
const encMap = new TextEncoder(), decMap = new TextDecoder('utf-8', { fatal: true });
const checkInt = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const requireMap = (ok, message) => { if (!ok) throw new Error(message); };
export const mapMod = (n, m) => ((n % m) + m) % m;
export function makeLayer() {
  return { name: 'Layer', enabled: true, priority: 0, bank: 0, wrapX: true, wrapY: true,
    width: 40, height: 24, tw: 8, th: 8, factorX: 1, factorY: 1, x: 0, y: 0,
    graphics: '', image: '', ordinal: 0, cells: new Uint32Array(40 * 24) };
}
// RLAY uses the common container NAME, limited to 64 UTF-8 bytes.
export function fitLayerName(name) {
  let result = '', bytes = 0;
  for (const char of name) {
    const length = encMap.encode(char).length;
    if (bytes + length > 64) break;
    result += char; bytes += length;
  }
  return result;
}
export function makeLayerFile(name = 'Untitled') {
  return { name: fitLayerName(name), layer: makeLayer() };
}
export function tileEntry(frame, { h = false, v = false, rotate = false, priority = 0, bank = 0 } = {}) {
  requireMap(checkInt(frame, 0, 65535) && checkInt(priority, 0, 3) && checkInt(bank, 0, 15), 'Invalid tile entry');
  return frame ? (frame | (+h << 16) | (+v << 17) | (priority << 18) | (bank << 20) | (+rotate << 24)) >>> 0 : 0;
}
export function resizeMapLayer(l, width, height) {
  requireMap(checkInt(width, 1, MAP_LIMIT) && checkInt(height, 1, MAP_LIMIT), 'Map size must be 1–256 cells per side');
  const cells = new Uint32Array(width * height);
  for (let y = 0; y < Math.min(height, l.height); y++) cells.set(l.cells.subarray(y * l.width, y * l.width + Math.min(width, l.width)), y * width);
  Object.assign(l, { width, height, cells });
}
export function rawLayer(l) {
  const out = new Uint8Array(l.cells.length * 4), d = new DataView(out.buffer);
  l.cells.forEach((v, i) => d.setUint32(i * 4, v, true));
  return out;
}
function encodeLayer(l, slot) {
  requireMap(checkInt(l.width, 1, MAP_LIMIT) && checkInt(l.height, 1, MAP_LIMIT) && checkInt(l.tw, 1, 256) && checkInt(l.th, 1, 256), 'Invalid dimensions');
  requireMap(l.cells instanceof Uint32Array && l.cells.length === l.width * l.height && !l.cells.some(v => v & 0xfe000000), 'Invalid cell data');
  requireMap(l.priority === 0 && checkInt(l.bank, 0, 15) && checkInt(l.ordinal, 0, 65535) && checkInt(l.x, -32768, 32767) && checkInt(l.y, -32768, 32767), 'Invalid layer settings');
  requireMap([l.factorX, l.factorY].every(n => Number.isFinite(n) && n >= -32768 && n <= 32767.99998474121), 'Invalid parallax');
  const strings = [l.name, l.graphics, l.image].map(s => encMap.encode(s));
  requireMap(strings.every(s => s.length <= 65535), 'Layer reference too long');
  const bytes = new Uint8Array(32 + strings.reduce((n, s) => n + s.length, 0) + l.cells.length * 4), d = new DataView(bytes.buffer);
  const flags=(+l.enabled) | (!l.wrapX&&!l.wrapY?2:(!l.wrapX?4:0)|(!l.wrapY?8:0));
  bytes.set([slot, flags, l.priority, l.bank]);
  [l.width,l.height,l.tw,l.th].forEach((v,i) => d.setUint16(4+i*2,v,true));
  d.setInt32(12, Math.round(l.factorX*65536), true); d.setInt32(16, Math.round(l.factorY*65536), true);
  d.setInt16(20,l.x,true); d.setInt16(22,l.y,true);
  strings.forEach((s,i) => d.setUint16(24+i*2,s.length,true)); d.setUint16(30,l.ordinal,true);
  let at = 32; for (const s of strings) { bytes.set(s,at); at += s.length; } bytes.set(rawLayer(l),at);
  return bytes;
}
// xLNK is editor metadata. LAYR always contains the baked, ordinary map,
// so games can load it without opening any of the source RLAY files.
export function validateLinks(links) {
  requireMap(links && ['horizontal','vertical'].includes(links.axis) &&
    Array.isArray(links.sources) && links.sources.length>=2 && links.sources.length<=64 &&
    links.sources.every(f=>typeof f==='string' && f.length<=255 && /\.rlay$/i.test(f) && !/[\\/\x00-\x1f]/.test(f)), 'Invalid linked layer sources');
  return {axis:links.axis,sources:[...links.sources]};
}
export function writeRlay(map) {
  const l=map.layer, version=l.wrapX!==l.wrapY?2:1;
  const chunks=[{tag:'DVER',data:Uint8Array.of(version,0,0,0)}, {tag:'NAME',data:encMap.encode(fitLayerName(map.name))}, {tag:'LAYR',data:encodeLayer(l,0)}];
  if(map.links)chunks.push({tag:'xLNK',data:encMap.encode(JSON.stringify(validateLinks(map.links)))});
  return writeChunks('RLAY',chunks);
}
export function readRlay(bytes) {
  const chunks = readChunks(bytes,'RLAY'), versions = chunks.filter(c=>c.tag==='DVER'), names = chunks.filter(c=>c.tag==='NAME');
  const version=versions.length===1&&versions[0].data.length===4?new DataView(versions[0].data.buffer,versions[0].data.byteOffset,4).getUint32(0,true):0;
  requireMap(version===1||version===2,'Unsupported RLAY version');
  requireMap(names.length === 1, 'RLAY requires one NAME');
  const body = chunks.findIndex(c=>c.tag==='LAYR');
  requireMap(body>chunks.indexOf(names[0]) && body>chunks.indexOf(versions[0]), 'Layer metadata must precede LAYR');
  const map = { name: fitLayerName(decMap.decode(names[0].data)), layer: null };
  for (const {tag,data:b} of chunks) {
    if (tag !== 'LAYR') continue;
    requireMap(b.length >= 32 && b[0] === 0 && !map.layer && b[1] < (version===1?4:16) && b[2] === 0, 'Invalid or duplicate layer');
    const d = new DataView(b.buffer,b.byteOffset,b.length), u = offset => d.getUint16(offset,true);
    const l = { enabled: !!(b[1]&1), wrapX: !(b[1]&6), wrapY: !(b[1]&10), priority:b[2], bank:b[3], width:u(4), height:u(6), tw:u(8), th:u(10),
      factorX:d.getInt32(12,true)/65536, factorY:d.getInt32(16,true)/65536, x:d.getInt16(20,true), y:d.getInt16(22,true), ordinal:u(30) };
    requireMap(checkInt(l.width,1,MAP_LIMIT) && checkInt(l.height,1,MAP_LIMIT) && checkInt(l.tw,1,256) && checkInt(l.th,1,256) && l.bank < 16, 'Invalid layer dimensions or bank');
    let at=32; for (const [i,key] of ['name','graphics','image'].entries()) { const n=u(24+i*2); requireMap(at+n<=b.length,'Truncated layer reference'); l[key]=decMap.decode(b.subarray(at,at+n)); at+=n; }
    requireMap(at+l.width*l.height*4===b.length,'Invalid cell data length');
    l.cells=Uint32Array.from({length:l.width*l.height},(_,i)=>d.getUint32(at+4*i,true));
    requireMap(!l.cells.some(v=>v&0xfe000000),'Reserved tile bits are set'); map.layer=l;
  }
  const links=chunks.filter(c=>c.tag==='xLNK');requireMap(links.length<=1,'Duplicate linked layer metadata');
  if(links.length){requireMap(links[0].data.length<=65536,'Linked layer metadata is too large');map.links=validateLinks(JSON.parse(decMap.decode(links[0].data)));}
  requireMap(map.layer,'RLAY requires exactly one layer'); return map;
}
export function resolveImage(l, assets) {
  const files=assets.filter(a=>a.fileName===l.graphics && a.graphics);
  if(files.length!==1) return null;
  const a=files[0], images=a.graphics.images;
  let index=l.ordinal;
  if(images[index]?.name!==l.image) {
    const matches=images.map((im,i)=>im.name===l.image?i:-1).filter(i=>i>=0);
    if(matches.length!==1) return null; index=matches[0];
  }
  const image=images[index]; return image && image.w===l.tw && image.h===l.th ? {a,image,index} : null;
}
export function cellAt(l, x, y) {
  if(l.wrapX) x=mapMod(x,l.width); if(l.wrapY) y=mapMod(y,l.height);
  return x>=0 && y>=0 && x<l.width && y<l.height ? y*l.width+x : -1;
}


// Join source maps in order, preserving tile entry flags and adjusting relative
// palette banks to the result's base bank. Offsets/repeat belong to the output.
export function composeLinkedMap(map, sources) {
  const links=validateLinks(map.links);
  requireMap(sources.length===links.sources.length,'Missing linked source');
  requireMap(sources.every(m=>m&&!m.links),'Linked sections must be independent layers (no nested links)');
  const first=sources[0].layer,horizontal=links.axis==='horizontal';
  requireMap(first.graphics&&first.image,'Bind the source sections to an RGFX image first');
  for(const {layer:l} of sources){
    requireMap(l.graphics===first.graphics&&l.image===first.image&&l.ordinal===first.ordinal&&l.tw===first.tw&&l.th===first.th,'Linked sections must use the same RGFX image and tile dimensions');
    requireMap(horizontal?l.height===first.height:l.width===first.width,'Linked sections must share the perpendicular map dimension');
  }
  const width=horizontal?sources.reduce((n,m)=>n+m.layer.width,0):first.width;
  const height=horizontal?first.height:sources.reduce((n,m)=>n+m.layer.height,0);
  requireMap(width<=MAP_LIMIT&&height<=MAP_LIMIT,'Combined layer exceeds 256 cells on an axis');
  const target={...map.layer,graphics:first.graphics,image:first.image,ordinal:first.ordinal,tw:first.tw,th:first.th,width,height,cells:new Uint32Array(width*height)};
  let offset=0;
  for(const {layer:l} of sources){
    for(let y=0;y<l.height;y++)for(let x=0;x<l.width;x++){
      const e=l.cells[y*l.width+x],bank=(((e>>>20)&15)+l.bank-target.bank)&15;
      target.cells[(y+(horizontal?0:offset))*width+x+(horizontal?offset:0)]=e&65535?((e&~0x00f00000)|(bank<<20))>>>0:0;
    }
    offset+=horizontal?l.width:l.height;
  }
  return {...map,links,layer:target};
}
