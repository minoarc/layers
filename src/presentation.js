// SPDX-License-Identifier: GPL-3.0-only
import { resolveImage, cellAt } from './map.js';
import { bankColours, animEntryAt } from './rgfx.js';
import { valueToArgb } from './pixels.js';

export function layerOffsets(l, cx, cy) {
  return [Math.floor(cx*l.factorX)+l.x, Math.floor(cy*l.factorY)+l.y];
}

export function layerBounds(l, cx, cy, width=320, height=180) {
  const [ox,oy] = layerOffsets(l,cx,cy);
  return [ox,oy,Math.floor(ox/l.tw),Math.floor(oy/l.th),Math.ceil((ox+width)/l.tw),Math.ceil((oy+height)/l.th)];
}

// Shared by the brush, the presentation and the host compositor comparison.
export function tilePixels(res, frame, bank, orientation = 0) {
  const im = res.image, p = im.frames[frame], pal = bankColours(res.a.graphics,bank);
  if (!p || (im.format === 2 && !pal)) return null;
  const pixels = new Uint32Array(im.w*im.h);
  for (let y=0; y<im.h; y++) for (let x=0; x<im.w; x++) {
    let sx = orientation&1 ? im.w-1-x : x, sy = orientation&2 ? im.h-1-y : y;
    if (orientation&4 && im.w===im.h) [sx,sy] = [sy,im.h-1-sx];
    pixels[y*im.w+x] = valueToArgb(im.format,p[sy*im.w+sx],pal);
  }
  return pixels;
}

// Emit visible tiles in paint order. A null tick freezes the original bank.
export function presentLayers(active, assets, cx, cy, tick, paint, {width=320,height=180,warnings=[],showDisabled=false}={}) {
  const ordered = [];
  for (const [slot,l] of active.entries()) {
    if (!l || (!l.enabled && !showDisabled)) continue;
    const res = resolveImage(l,assets);
    if (!res) {
      warnings.push('Slot '+(slot+1)+': unresolved graphics/image '+l.graphics+' / '+l.image);
      continue;
    }
    const animations = new Map();
    if (tick !== null) for (const a of res.a.graphics.anims) {
      if (a.image===res.index && a.tile) animations.set(a.tile,a.entries[animEntryAt(a,tick).entry].frame);
    }
    ordered.push({l,res,animations,bounds:layerBounds(l,cx,cy,width,height),slot});
  }
  for (let priority=0; priority<4; priority++) for (const {l,res,animations,bounds,slot} of ordered) {
    const [ox,oy,x0,y0,x1,y1] = bounds;
    for (let y=y0; y<y1; y++) for (let x=x0; x<x1; x++) {
      const i = cellAt(l,x,y), e = i<0 ? 0 : l.cells[i], f = e&65535;
      if (!f || ((e>>>18)&3)!==priority) continue;
      paint(res,animations.get(f)??f,(l.bank+((e>>>20)&15))&15,
        ((e>>>16)&3)|((e>>>22)&4),x*l.tw-ox,y*l.th-oy,slot);
    }
  }
}
