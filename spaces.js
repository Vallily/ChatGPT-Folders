// Only root folders carry a workspace ID. Descendants inherit it from their parent.
const initialOrganizerSpace={id:'default',name:'默认工作区'};
function organizerSpaces(tree){
  const spaces=tree?.spaces??[initialOrganizerSpace];
  if(!Array.isArray(spaces))throw Error('工作区列表格式无效');
  const builtin=spaces.find(s=>s?.id==='default');
  if(builtin?.name===initialOrganizerSpace.name&&!spaces.some(s=>s.id!=='default'&&s.name===initialOrganizerSpace.name))return spaces;
  const names=new Set(spaces.map(s=>s.name));
  const fixed=spaces.map(s=>{
    if(s.id==='default')return {...s,name:initialOrganizerSpace.name};
    if(s.name!==initialOrganizerSpace.name)return s;
    let i=2;while(names.has('默认工作区 '+i))i++;
    const name='默认工作区 '+i;names.add(name);return {...s,name};
  });
  return builtin?fixed:[initialOrganizerSpace,...fixed];
}
function activeOrganizerSpace(tree){
  const spaces=organizerSpaces(tree);
  return spaces.find(s=>s.id===tree?.activeSpace)??spaces.find(s=>s.id==='default');
}
function rootSpace(folder){return folder.space??initialOrganizerSpace.id}
function visibleRoot(folder,space){return folder.parent===null&&(space==='default'||rootSpace(folder)===space)}
function activeRoot(tree,folder){return visibleRoot(folder,activeOrganizerSpace(tree)?.id)}
function hiddenSpaces(folder){
  if(folder.parent!==null)return [];
  if(folder.hiddenIn)return folder.hiddenIn;
  if(!folder.hidden)return [];
  const owner=rootSpace(folder);
  return owner==='default'?['default']:['default',owner];
}
function folderHidden(folder,space){return hiddenSpaces(folder).includes(space)}
function orderedRoots(tree,space=activeOrganizerSpace(tree)?.id){
  const roots=tree.folders.filter(f=>visibleRoot(f,space));
  if(space!=='default')roots.sort((a,b)=>(a.spaceRank??Infinity)-(b.spaceRank??Infinity));
  return roots;
}
function folderSpace(tree,id){
  let folder=tree.folders.find(f=>f.id===id);
  while(folder?.parent)folder=tree.folders.find(f=>f.id===folder.parent);
  return folder&&rootSpace(folder);
}
