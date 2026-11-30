importScripts('spaces.js','backup-format.js','compatibility.js');
chrome.action.onClicked.addListener(tab=>chrome.tabs.create({
  url:chrome.runtime.getURL('options.html')+'#'+tab.id
}));
// One writer per extension. Simultaneous tabs submit operations instead of replacing the whole tree.
let queue = Promise.resolve();
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function apply(tree, op) {
  const folder = id => tree.folders.find(f=>f.id===id);
  const destination = op.parent || null;
  if (destination && !folder(destination)) throw Error('目标文件夹已变更，请重试');
  const spaces=organizerSpaces(tree);
  const spaceId=op.space??activeOrganizerSpace(tree)?.id;
  const targetSpace=spaces.find(s=>s.id===spaceId);
  const owner=id=>folderSpace(tree,id);
  if(destination&&['emptyFolder','folder','reorder'].includes(op.kind)&&spaceId!=='default'&&owner(destination)!==spaceId)
    throw Error('目标文件夹的工作区已变更');
  const same = (name,parent,except) => tree.folders.some(f=>f.parent===parent && f.id!==except && f.name.normalize()===name.normalize());
  if(spaceId==='default' && ['renameSpace','deleteSpace'].includes(op.kind))throw Error('默认工作区不能改名或删除');
  if(op.kind==='createSpace'||op.kind==='renameSpace'){
    const name=op.name.trim();
    if(!name||spaces.some(s=>(op.kind==='createSpace'||s.id!==spaceId)&&s.name.normalize()===name.normalize()))throw Error('请输入唯一的工作区名称');
    if(op.kind==='createSpace'){
      const id=crypto.randomUUID();
      tree.spaces=[...spaces,{id,name}];
    }else{
      if(!targetSpace)throw Error('工作区已变更');
      tree.spaces=spaces.map(s=>s.id===spaceId?{...s,name}:s);
    }
    return true;
  }
  if(['selectSpace','foldSpace','deleteSpace'].includes(op.kind)){
    if(!targetSpace)throw Error('工作区已变更');
    if(op.kind==='deleteSpace'){
      if(tree.folders.some(f=>f.parent===null&&rootSpace(f)===spaceId))throw Error('只能删除全空的工作区');
      tree.spaces=spaces.filter(s=>s.id!==spaceId);
      if(!tree.spaces.some(s=>s.id===tree.activeSpace))tree.activeSpace='default';
    }else if(op.kind==='selectSpace')tree.activeSpace=spaceId;
    else tree.spaces=spaces.map(s=>s.id===spaceId?{...s,collapsed:!!op.collapsed}:s);
    return true;
  }
  if(op.kind==='deleteEmptyFolder'){
    if(!folder(op.id)||tree.folders.some(f=>f.parent===op.id)||Object.values(tree.chats).some(c=>c.parent===op.id))throw Error('只能删除全空的文件夹');
    tree.folders=tree.folders.filter(f=>f.id!==op.id);return true;
  }
  if(!destination&&['projectFolder','folder','emptyFolder','reorder'].includes(op.kind)&&!targetSpace)throw Error('请先创建或选择工作区');
  if(op.kind==='fold'){
    const f=folder(op.id);
    if(!f || typeof op.collapsed!=='boolean' || !!f.collapsed===op.collapsed)return false;
    if(op.collapsed)f.collapsed=true;else delete f.collapsed;
    return true;
  }
  if(op.kind==='visibility'){
    const f=folder(op.id);
    if(!f||!targetSpace||!visibleRoot(f,spaceId)||typeof op.hidden!=='boolean')throw Error('请在该文件夹所属工作区设置根目录显隐');
    const hidden=new Set(hiddenSpaces(f));
    if(hidden.has(spaceId)===op.hidden)return false;
    if(op.hidden)hidden.add(spaceId);else hidden.delete(spaceId);
    f.hiddenIn=[...hidden];delete f.hidden;return true;
  }
  if(op.kind==='projectFolder'){
    const name=op.name.trim();
    if(!name||same(name,null))throw Error('根目录已有同名文件夹');
    if(!Array.isArray(op.items)||op.items.some(c=>!uuid.test(c?.id)||!c.title||!validPath(c.path,c.id)))throw Error('项目聊天数据不完整');
    const id=crypto.randomUUID();tree.folders.push({id,name,parent:null,space:spaceId});
    for(const c of op.items)tree.chats[c.id]={...tree.chats[c.id],...c,parent:id};
    return true;
  }
  if (op.kind==='folder'||op.kind==='emptyFolder') {
    const name=op.name.trim();
    if (!name || same(name,destination)) throw Error('请输入同目录内唯一的文件夹名称');
    const id=crypto.randomUUID();
    tree.folders.push({id,name,parent:destination,...(!destination?{space:spaceId}:{})});
    if(op.kind==='emptyFolder')return true;
    op.parent=id;
  }
  if (op.kind==='move' || op.kind==='folder' || op.kind==='moveMany') {
    const chats=op.kind==='moveMany'?op.chats:[op.chat],parent=op.parent??null;
    if(!Array.isArray(chats)||!chats.length||chats.some(c=>!uuid.test(c?.id)||!c.title||!validPath(c.path,c.id)))
      throw Error('无法识别全部聊天链接');
    let changed=false;
    for(const c of chats){
      const previous=tree.chats[c.id];
      if((previous?.parent??null)===parent)continue;
      const metadata=Object.fromEntries(Object.entries(c).filter(([,v])=>v!=null));
      tree.chats[c.id]={...tree.catalog?.[c.id],...previous,...metadata,parent};
      changed=true;
    }
    return changed;
  }
  if(op.kind==='archiveStates'){
    let changed=false;
    for(const {id,archived,at} of op.items){
      if(!uuid.test(id)||typeof archived!=='boolean'||!Number.isFinite(at))continue;
      for(const c of [tree.chats[id],tree.catalog?.[id]]){
        if(!c || (c.archiveAt??0)>at)continue;
        c.archived=archived;c.archiveAt=at;if(!archived)delete c.unlisted;
        changed=true;
      }
    }
    return changed;
  }
  if(op.kind==='catalog'){
    if(tree.activeCatalogAt>op.startedAt)return false;
    const next={};
    for(const c of op.items){
      if(!uuid.test(c.id)||!validPath(c.path,c.id)||!c.title)continue;
      const previous=tree.catalog?.[c.id];
      next[c.id]=previous?.archiveAt>op.startedAt?{...c,archived:previous.archived,archiveAt:previous.archiveAt}:c;
    }
    for(const c of Object.values(tree.chats)){
      if((c.archiveAt??0)>op.startedAt)continue;
      c.archiveAt=op.startedAt;
      if(next[c.id]){c.archived=false;delete c.unlisted}
      else c.unlisted=true;
    }
    tree.catalog=next;tree.syncedAt=Date.now();tree.activeCatalogAt=op.startedAt;return true;
  }
  if (op.kind==='metadata') {
    let changed=false;
    for (const update of op.items) {
      if(!uuid.test(update.id)||!validPath(update.path,update.id))continue;
      for(const c of [tree.chats[update.id],tree.catalog?.[update.id]]){
        if(!c)continue;
        for(const k of ['path','title','updated','availability']){
          if(update[k]!=null&&update[k]!==c[k]){c[k]=update[k];changed=true;}
        }
      }
    }
    return changed;
  }
  if(op.kind==='reorderSpace'){
    if(!targetSpace||op.before===spaceId)return false;
    const active=activeOrganizerSpace(tree)?.id;
    const ordered=spaces.filter(s=>s!==targetSpace);
    const next=ordered.findIndex(s=>s.id===op.before);
    ordered.splice(next<0?ordered.length:next,0,targetSpace);
    tree.activeSpace=active;tree.spaces=ordered;return true;
  }
  if (op.kind==='reorder'||op.kind==='transferFolder') {
    const f=folder(op.id);
    if (!f) throw Error('文件夹已变更');
    const source=owner(f.id);
    if(source!==spaceId&&!(spaceId==='default'&&op.kind==='reorder'))throw Error('文件夹所在的工作区已变更');
    const to=op.kind==='transferFolder'?op.to:destination?owner(destination):source;
    if(!spaces.some(s=>s.id===to)||op.kind==='transferFolder'&&(destination||op.before||spaceId===to))throw Error('目标工作区已变更');
    if(op.kind==='reorder'&&source!==to&&(op.from!==source||op.to!==to))throw Error('文件夹的工作区已变更，请重新确认移动');
    for(let p=destination;p;p=folder(p)?.parent) if(p===f.id) throw Error('不能移入自身或子目录');
    if((destination!==f.parent||source!==to)&&same(f.name,destination,f.id)) throw Error('目标目录已有同名文件夹');
    if(op.before===f.id)return false;
    const atRoot=f.parent===null;
    const keepDefaultHidden=atRoot&&folderHidden(f,'default')&&to!=='default';
    // Snapshot the secondary order before a change to the underlying default order.
    if(source!=='default' && atRoot)orderedRoots(tree,source).forEach((root,i)=>{root.spaceRank=i});
    const previousRank=f.spaceRank;
    const secondary=!destination&&to!=='default'?orderedRoots(tree,to).filter(root=>root.id!==f.id):[];
    const transfer=op.kind==='transferFolder';
    const localReorder=!destination&&spaceId!=='default'&&!transfer;
    if(!(atRoot&&!destination&&(transfer||localReorder))){
      tree.folders.splice(tree.folders.indexOf(f),1);
      const next=localReorder?null:folder(op.before);
      tree.folders.splice(next&&next.parent===destination?tree.folders.indexOf(next):tree.folders.length,0,f);
    }
    f.parent=destination;delete f.spaceRank;
    if(destination){delete f.hidden;delete f.hiddenIn;delete f.space}
    else{
      f.space=to;
      if(transfer||!atRoot){
        delete f.hidden;
        f.hiddenIn=keepDefaultHidden?['default']:[];
      }
      if(to!=='default'){
        if(transfer||localReorder){
          const index=transfer?0:secondary.findIndex(root=>root.id===op.before);
          secondary.splice(index<0?secondary.length:index,0,f);
          secondary.forEach((root,i)=>{root.spaceRank=i});
        }else if(atRoot){
          // Reordering the default view must keep this folder's previous secondary slot.
          f.spaceRank=previousRank;
        }
      }
    }
    return true;
  }
  if(op.kind==='forget'){
    const exists=!!(tree.chats[op.id]||tree.catalog?.[op.id]);
    delete tree.chats[op.id];if(tree.catalog)delete tree.catalog[op.id];return exists;
  }
  if(op.kind==='deleteFolder'){
    const nested=new Set([op.id]);
    for(let count=-1;count!==nested.size;){
      count=nested.size;
      for(const child of tree.folders)if(nested.has(child.parent))nested.add(child.id);
    }
    const members=Object.values(tree.chats).filter(c=>nested.has(c.parent));
    if(!folder(op.id) || members.some(c=>!op.done.includes(c.id)) ||
       [...nested].some(id=>!op.folders.includes(id)))throw Error('目录成员已变化，请重新确认');
    for(const c of members){delete tree.chats[c.id];if(tree.catalog?.[c.id])tree.catalog[c.id].archived=true;}
    tree.folders=tree.folders.filter(f=>!nested.has(f.id));
    return true;
  }
  if(op.kind==='dissolve'){
    const f=folder(op.id);if(!f)throw Error('文件夹已变更');
    const children=tree.folders.filter(child=>child.parent===f.id);
    if(children.some(child=>same(child.name,f.parent,f.id,rootSpace(f))))throw Error('上一级已有同名文件夹，请先重命名');
    if(f.parent===null&&rootSpace(f)!=='default'){
      const promoted=orderedRoots(tree,rootSpace(f)).flatMap(root=>root===f?children:[root]);
      promoted.forEach((root,i)=>{root.spaceRank=i});
    }
    tree.folders=tree.folders.flatMap(item=>item===f?children.map(child=>({...child,parent:f.parent,...(!f.parent?{space:rootSpace(f)}:{})})):item.parent===f.id?[]:[item]);
    for(const c of Object.values(tree.chats))if(c.parent===f.id)c.parent=f.parent;
    return true;
  }
  if(op.kind==='rename') {
    const f=folder(op.id),name=op.name.trim();
    if(!f || !name || same(name,f.parent,f.id,rootSpace(f))) throw Error('请输入同目录内唯一的文件夹名称');
    f.name=name;
    return true;
  }
  return false;
}
function validPath(path,id) {
  return typeof path==='string' && /^\/(?:g\/g-p-[\w-]+\/)?c\/[\da-f-]+$/i.test(path) && path.endsWith('/'+id);
}
let diagnosticsQueue=Promise.resolve();
async function saveHostCompatibility({code,status,build}){
  if(!Object.hasOwn(hostCompatibilityMessages,code)||code==='BUILD_CHANGED')return;
  const assets={};
  for(const [key,pattern] of Object.entries(hostAssetPatterns)){
    if(typeof build?.[key]==='string' && pattern.test(build[key]))assets[key]=build[key];
  }
  const observed=code==='BUILD_OBSERVED';
  if(observed&&!Object.keys(assets).length)return;
  const at=Date.now(),http=Number.isInteger(status)&&status>=100&&status<=599?status:0;
  const extension=chrome.runtime.getManifest().version;
  const { [hostCompatibilityKey]: stored }=await chrome.storage.local.get(hostCompatibilityKey);
  const entries=stored?.entries??[];
  const previous=stored?.build??{};
  const keys=Object.keys(hostAssetPatterns);
  if(observed){
    const changed=keys.some(key=>previous[key]&&assets[key]&&previous[key]!==assets[key]);
    const next=changed?assets:{...previous,...assets};
    if(keys.every(key=>next[key]===previous[key]))return;
    const entry={at,code:changed?'BUILD_CHANGED':code,build:next,extension};
    if(changed)entry.previous=previous;
    await chrome.storage.local.set({[hostCompatibilityKey]:{build:next,entries:[...entries,entry].slice(-40)}});
    return;
  }
  if(entries.some(entry=>at-entry.at<30*60_000 && entry.code===code && entry.status===http &&
    keys.every(key=>entry.build[key]===assets[key])))return;
  await chrome.storage.local.set({[hostCompatibilityKey]:{build:previous,entries:[...entries,{at,code,status:http,build:assets,extension}].slice(-40)}});
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if(message.type==='host-compatibility'){
    if(!sender.tab || sender.frameId!==0 || !sender.url?.startsWith('https://chatgpt.com/'))return;
    const work=diagnosticsQueue.then(()=>saveHostCompatibility(message));
    diagnosticsQueue=work.catch(()=>{});
    work.then(()=>reply({ok:true}),()=>reply({ok:false}));
    return true;
  }
  if(message.type==='restore-backup' && sender.url?.split('#')[0]===chrome.runtime.getURL('options.html')){
    const work=queue.then(async()=>{
      const backup=checkedBackup(message.backup);
      const current=await chrome.storage.local.get(Object.keys(backup.workspaces));
      const updates={...backup.settings};
      for(const [scope,tree] of Object.entries(backup.workspaces)){
        updates[scope]={...tree,revision:(current[scope]?.revision??0)+1};
      }
      await chrome.storage.local.set(updates);
    });
    queue=work.catch(()=>{});
    work.then(()=>reply({ok:true}),e=>reply({error:e.message}));
    return true;
  }
  if (!sender.tab || !sender.url?.startsWith('https://chatgpt.com/') || !/^cgo:v1:[a-f0-9]{64}$/.test(message.key)) return;
  const work=queue.then(async()=>{
    const key=message.key;
    const tree=(await chrome.storage.local.get(key))[key] ?? {folders:[],chats:{},revision:0};
    const spaces=organizerSpaces(tree),migrated=tree.spaces!==undefined&&spaces!==tree.spaces;
    if(migrated)tree.spaces=spaces;
    const changed=Boolean(message.op && apply(tree,message.op))||migrated;
    if (changed) {
      tree.revision++;
      await chrome.storage.local.set({[key]:tree});
    }
    return {tree,changed};
  });
  queue=work.catch(()=>{});
  work.then(result=>reply(result),e=>reply({error:e.message}));
  return true;
});
