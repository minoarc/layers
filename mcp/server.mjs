#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
// Local Layers MCP over stdio. Only .rlay/.rgfx files beneath --root.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import L from '../src/index.js';
import { makeMcpHandler, serveMcpLines } from '../lib/mcp.mjs';
import { rootFiles } from '../lib/root-files.mjs';
import { createHash } from 'node:crypto';

const version=JSON.parse(fs.readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
const digest=b=>createHash('sha256').update(b).digest('hex');
export function diskLayerHost(dir){
  const files=rootFiles(dir);
  const kind=p=>/\.rlay$/i.test(p)?'layer':/\.rgfx$/i.test(p)?'graphics':null;
  return {
    list(){
      const result=[],todo=[files.root];let visited=0;
      while(todo.length){
        const folder=todo.pop();
        for(const e of fs.readdirSync(folder,{withFileTypes:true})){
          if(++visited>20000)throw Error('Too many entries; select a smaller project root');
          if(e.name.startsWith('.')||e.name==='node_modules'||e.isSymbolicLink())continue;
          const full=path.join(folder,e.name);
          if(e.isDirectory())todo.push(full);
          else if(e.isFile()&&kind(e.name))result.push({path:path.relative(files.root,full).split(path.sep).join('/'),fileName:e.name,kind:kind(e.name)});
        }
      }
      return result.sort((a,b)=>a.path.localeCompare(b.path));
    },
    read(p,k){
      const f=files.read(p,k==='layer'?'.rlay':'.rgfx');return {...f,fileName:path.basename(f.path),revision:digest(f.bytes)};
    },
    write(p,bytes,previous){
      const real=files.resolve(p,{exts:'.rlay',write:true});
      if(previous===null){
        if(fs.existsSync(real))throw Error('File already exists: '+p);
        fs.writeFileSync(real,bytes,{flag:'wx'});
      }else{
        if(digest(files.read(p,'.rlay').bytes)!==previous.revision)throw Error('File changed since it was read: '+p);
        files.write(p,bytes,'.rlay');
      }
    }
  };
}
export function makeServer(rootDir){
  const host=diskLayerHost(rootDir),api=L.makeLayerApi(host);
  const handle=makeMcpHandler({api,name:'minoarc-layers',title:'Minoarc Layers',version,
    instructions:'Minoarc Layers: design independent .rlay tile maps referencing .rgfx images. Use listFiles, getGraphics and renderTilesPng to inspect artwork; createLayer, bindImage, configureLayer, paintCells, fillArea and floodFill save directly to disk. linkLayers joins sections into one repeating map; refreshLinkedLayer rebakes it after external source edits. configureLayer supports independent wrapX/wrapY. renderPng returns a real PNG of up to four maps back-to-front. Camera pixels, zero-based cells, 60 Hz animation ticks. Frame 0 means empty. All paths stay inside the project root. Graphics filenames must be unique. No network or shell.',
    annotations:t=>({title:t.title,readOnlyHint:t.readOnly,destructiveHint:!t.readOnly,idempotentHint:t.readOnly,openWorldHint:false})});
  return {handle,tools:handle.tools,host,api};
}
function serve(){
  let root=process.cwd();const args=process.argv.slice(2);
  for(let i=0;i<args.length;i++){
    if(args[i]==='--root'&&args[i+1]!==undefined)root=args[++i];
    else if(args[i].startsWith('--root='))root=args[i].slice(7);
    else if(args[i]==='--help'||args[i]==='-h'){process.stderr.write('usage: node mcp/server.mjs [--root DIR]\n');return;}
    else throw Error('Unknown argument: '+args[i]);
  }
  const server=makeServer(root);const log=(...a)=>process.stderr.write('minoarc-layers-mcp: '+a.join(' ')+'\n');
  log('serving '+server.tools.length+' tools');
  serveMcpLines(server.handle,{input:process.stdin,write:t=>process.stdout.write(t),log,onEnd:()=>process.exit(0)});
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{serve();}catch(e){process.stderr.write(e.message+'\n');process.exitCode=1;}}
