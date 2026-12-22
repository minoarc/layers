// SPDX-License-Identifier: GPL-3.0-only
// IndexedDB adapter. The UI supplies hooks for its active draft/undo history;
// all other files are persisted via the shared Studio store (and broadcasts).
import { readRlay } from './map.js';
export function browserLayerHost(store,getProject,hooks={}){
  return {forCall(){
    const project=getProject()?.id;
    if(!project)throw Error('Open a Studio project first');
    const guard=()=>{if(getProject()?.id!==project)throw Error('Project changed during tool call');};
    async function records(){guard();const result=await store.listFiles(project);guard();return result.filter(f=>f.kind==='layer'||f.kind==='graphics');}
    function valid(p){if(!p||p==='.'||p==='..'||/[\\/:*?"<>|\x00-\x1f]/.test(p))throw Error('Use an exact project filename, not a directory path');}
    async function matches(p,kind){valid(p);return (await records()).filter(f=>f.fileName===p&&f.kind===kind);}
    return {
      async list(){return (await records()).map(f=>({path:f.fileName,fileName:f.fileName,kind:f.kind}));},
      async read(p,kind){
        await hooks.flush?.();guard();
        const list=await matches(p,kind);if(list.length!==1)throw Error('Missing or ambiguous '+kind+': '+p);
        return list[0];
      },
      async write(p,bytes,previous){
        await hooks.flush?.();guard();const list=await matches(p,'layer'),name=readRlay(bytes).name;
        if(!await store.getProject(project))throw Error('Project no longer exists');guard();
        if(previous===null){
          if(list.length)throw Error('File already exists: '+p);
          await store.putFile({project,kind:'layer',name,fileName:p,bytes,dirty:true});
        }else{
          if(list.length!==1||list[0].id!==previous.id||list[0].updated!==previous.updated)throw Error('Layer changed since it was read: '+p);
          if(await hooks.writeActive?.(list[0],bytes))return;
          guard();await store.putFile({...list[0],name,bytes,dirty:true});
        }
        guard();await hooks.afterWrite?.();
      }
    };
  }};
}
