// SPDX-License-Identifier: GPL-3.0-only
// Shared, DOM-independent tiled preview (ARGB8888).
import { valueToArgb } from './pixels.js';
import { bankColours, animEntryAt } from './rgfx.js';
import { resolveImage, cellAt } from './map.js';
import { encodePng } from '../lib/png.mjs';
import { bytesToBase64 } from '../lib/base64.mjs';

export function layerOffsets(l, cx, cy) {
  return [Math.floor(cx*l.factorX)+l.x, Math.floor(cy*l.factorY)+l.y];
}
export function rasterTile(res, frame, bank, orientation=0) {
  const im=res.image, p=im.frames[frame], pal=bankColours(res.a.graphics,bank);
  if(!p || (im.format===2&&!pal))return null;
  const out=new Uint32Array(im.w*im.h);
  for(let y=0;y<im.h;y++)for(let x=0;x<im.w;x++){
    let sx=orientation&1?im.w-1-x:x,sy=orientation&2?im.h-1-y:y;
    if(orientation&4&&im.w===im.h)[sx,sy]=[sy,im.h-1-sx];
    out[y*im.w+x]=valueToArgb(im.format,p[sy*im.w+sx],pal);
  }
  return out;
}
function layerOver(dst,src){
  const a=src>>>24;if(a===255)return src;if(!a)return dst;
  const b=dst>>>24, denom=a*255+b*(255-a);if(!denom)return 0;
  const ch=s=>Math.round((((src>>>s)&255)*a*255+((dst>>>s)&255)*b*(255-a))/denom);
  return ((Math.round(denom/255)<<24)|(ch(16)<<16)|(ch(8)<<8)|ch(0))>>>0;
}
export function renderLayers(layers, assets, {width=320,height=180,cx=0,cy=0,tick=0,animate=true,background=0xff080715,showDisabled=false}={}){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>2048||height>2048||width*height>4194304)throw Error('Preview dimensions must be 1–2048 pixels');
  const argb=new Uint32Array(width*height).fill(background),warnings=[];
  const ordered=layers.flatMap((l,slot)=>{
    if(!l||(!l.enabled&&!showDisabled))return [];
    const res=resolveImage(l,assets);
    if(!res){warnings.push('Slot '+(slot+1)+': unresolved graphics/image '+l.graphics+' / '+l.image);return [];}
    const animations=new Map();
    if(animate)for(const a of res.a.graphics.anims)if(a.image===res.index&&a.tile)animations.set(a.tile,a.entries[animEntryAt(a,tick).entry].frame);
    return [{l,res,animations,offset:layerOffsets(l,cx,cy),cache:new Map(),bad:new Set(),slot}];
  });
  for(let priority=0;priority<4;priority++)for(const {l,res,animations,offset:[ox,oy],cache,bad,slot} of ordered){
    for(let y=Math.floor(oy/l.th);y<Math.ceil((oy+height)/l.th);y++)for(let x=Math.floor(ox/l.tw);x<Math.ceil((ox+width)/l.tw);x++){
      const i=cellAt(l,x,y),e=i<0?0:l.cells[i],f=e&65535;
      if(!f||((e>>>18)&3)!==priority)continue;
      const frame=animations.get(f)??f,bank=(l.bank+((e>>>20)&15))&15,orientation=((e>>>16)&3)|((e>>>22)&4),key=frame+':'+bank+':'+orientation;
      if(!cache.has(key)){
        if(cache.size>=64)cache.delete(cache.keys().next().value);
        cache.set(key,rasterTile(res,frame,bank,orientation));
      }
      const tile=cache.get(key);if(!tile){if(!bad.has(key)&&bad.size<20){bad.add(key);warnings.push('Slot '+(slot+1)+': missing frame '+frame+' or palette bank '+bank);}continue;}
      const dx=x*l.tw-ox,dy=y*l.th-oy;
      for(let sy=Math.max(0,-dy);sy<Math.min(l.th,height-dy);sy++){
        const row=(dy+sy)*width+dx;
        for(let sx=Math.max(0,-dx);sx<Math.min(l.tw,width-dx);sx++){
          const c=tile[sy*l.tw+sx];if(c>>>24)argb[row+sx]=layerOver(argb[row+sx],c);
        }
      }
    }
  }
  return {width,height,argb,warnings};
}
export function layerRgba(argb){
  const rgba=new Uint8ClampedArray(argb.length*4);
  for(let i=0;i<argb.length;i++){const c=argb[i];rgba[i*4]=c>>>16&255;rgba[i*4+1]=c>>>8&255;rgba[i*4+2]=c&255;rgba[i*4+3]=c>>>24;}
  return rgba;
}
export function layerPng(picture,scale=1){
  let {width,height,argb}=picture;
  if(!Number.isInteger(scale)||scale<1||scale>4||width*scale>2048||height*scale>2048)throw Error('Scaled PNG dimensions must not exceed 2048 pixels');
  if(scale!==1){
    const w=width*scale,h=height*scale,out=new Uint32Array(w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)out[y*w+x]=argb[Math.floor(y/scale)*width+Math.floor(x/scale)];
    width=w;height=h;argb=out;
  }
  return {width,height,dataUrl:'data:image/png;base64,'+bytesToBase64(encodePng({width,height,argb})),warnings:picture.warnings||[]};
}
