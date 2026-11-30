const backupScope = /^cgo:v1:[a-f0-9]{64}$/;
const backupUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const backupViews = ['默认','项目','聊天'];
const isRecord = value => value !== null && typeof value==='object' && !Array.isArray(value);

function checkedBackup(data) {
  function check(ok,message){if(!ok)throw Error(message)}
  check(isRecord(data) && data.format==='chatgpt-chat-organizer','这不是聊天整理扩展的备份文件。');
  check([1,2,3,4,5].includes(data.version),'此备份格式版本暂不支持。');
  const prefs=data.settings;
  check(isRecord(prefs) && typeof prefs.rememberView==='boolean' && backupViews.includes(prefs.lastView),'备份设置无效。');
  check(prefs.startupView===undefined||backupViews.includes(prefs.startupView),'新标签页的侧栏页签无效。');
  check(prefs.autoHideTabBar===undefined || typeof prefs.autoHideTabBar==='boolean','页签栏自动收起设置无效。');
  check(prefs.showArchivedInFolders===undefined || typeof prefs.showArchivedInFolders==='boolean','归档聊天显示设置无效。');
  check(isRecord(data.workspaces),'缺少工作区数据。');
  const workspaces={};
  for(const [scope,tree] of Object.entries(data.workspaces)){
    check(backupScope.test(scope) && isRecord(tree) && Array.isArray(tree.folders),'工作区格式无效。');
    const spaces=organizerSpaces(tree),spaceIds=new Set(),spaceNames=new Set();
    check(Array.isArray(spaces),'整理工作区列表无效。');
    for(const s of spaces){
      check(isRecord(s)&&(s.id==='default'||backupUuid.test(s.id))&&!spaceIds.has(s.id)&&
        typeof s.name==='string'&&s.name.trim()&&!spaceNames.has(s.name.trim().normalize())&&
        (s.collapsed===undefined||typeof s.collapsed==='boolean'),'整理工作区名称或标识无效。');
      spaceIds.add(s.id);spaceNames.add(s.name.trim().normalize());
    }
    check(tree.activeSpace==null||spaceIds.has(tree.activeSpace),'选中的工作区不存在。');
    const parents=new Map(),names=new Map();
    const folders=tree.folders.map(f=>{
      check(isRecord(f)&&backupUuid.test(f.id)&&!parents.has(f.id)&&typeof f.name==='string'&&f.name.trim()&&
        (f.parent===null||backupUuid.test(f.parent)),'文件夹名称、标识或父目录无效。');
      const group=f.parent??('space:'+rootSpace(f));
      check(f.parent!==null||spaceIds.has(rootSpace(f)),'文件夹引用了缺失的工作区。');
      const name=f.name.trim(), siblingNames=names.get(group)??new Set();
      check(!siblingNames.has(name.normalize()),'备份中有同目录重名的文件夹。');
      siblingNames.add(name.normalize());names.set(group,siblingNames);parents.set(f.id,f.parent);
      check(f.hidden===undefined || typeof f.hidden==='boolean','文件夹显示状态无效。');
      check(f.hiddenIn===undefined||f.parent===null&&Array.isArray(f.hiddenIn)&&
        f.hiddenIn.every(id=>spaceIds.has(id)&&visibleRoot(f,id))&&new Set(f.hiddenIn).size===f.hiddenIn.length,'文件夹工作区显隐状态无效。');
      check(f.collapsed===undefined || typeof f.collapsed==='boolean','文件夹展开状态无效。');
      check(f.spaceRank===undefined||f.parent===null&&rootSpace(f)!=='default'&&Number.isSafeInteger(f.spaceRank)&&f.spaceRank>=0,'工作区根目录顺序无效。');
      return {id:f.id,name,parent:f.parent,...(f.parent===null?{space:rootSpace(f)}:{}),
        ...(f.spaceRank===undefined?{}:{spaceRank:f.spaceRank}),...(f.collapsed?{collapsed:true}:{}),
        ...(hiddenSpaces(f).length?{hiddenIn:hiddenSpaces(f)}:{})};
    });
    const visited=new Set();
    for(const id of parents.keys()){
      const path=new Set();
      for(let current=id;current!==null&&!visited.has(current);current=parents.get(current)){
        check(parents.has(current)&&!path.has(current),'备份中的文件夹层级有循环或父目录缺失。');
        path.add(current);
      }
      for(const item of path)visited.add(item);
    }
    function chats(entries,filed){
      check(isRecord(entries),'聊天目录数据无效。');
      const result={};
      for(const [id,chat] of Object.entries(entries)){
        check(backupUuid.test(id)&&isRecord(chat)&&chat.id===id&&typeof chat.title==='string'&&chat.title.trim()&&
          typeof chat.path==='string'&&/^\/(?:g\/g-p-[\w-]+\/)?c\/[\da-f-]+$/i.test(chat.path)&&chat.path.endsWith('/'+id),'聊天标识、标题或站内链接无效。');
        const clean={id,title:chat.title,path:chat.path};
        if(!filed && chat.recentRank!==undefined){
          check(Number.isSafeInteger(chat.recentRank)&&chat.recentRank>=0,'聊天排序位置无效。');
          clean.recentRank=chat.recentRank;
          if(typeof chat.rankedAt==='string'||Number.isFinite(chat.rankedAt))clean.rankedAt=chat.rankedAt;
        }
        if(filed){
          check(chat.parent===null||parents.has(chat.parent),'聊天引用了缺失的文件夹。');
          clean.parent=chat.parent;
        }
        if(chat.updated!=null){
          check(typeof chat.updated==='string'||Number.isFinite(chat.updated),'聊天时间无效。');
          clean.updated=chat.updated;
        }
        for(const k of ['archived','deleted','unlisted'])if(chat[k]!=null){
          check(typeof chat[k]==='boolean','聊天状态无效。');clean[k]=chat[k];
        }
        if(chat.availability!=null){
          check(['available','unavailable','deleted'].includes(chat.availability),'聊天可用状态无效。');clean.availability=chat.availability;
        }
        result[id]=clean;
      }
      return result;
    }
    const value={folders,chats:chats(tree.chats,true),spaces:spaces.map(s=>({id:s.id,name:s.name.trim(),collapsed:!!s.collapsed})),activeSpace:activeOrganizerSpace(tree)?.id??null};
    if(tree.catalog!==undefined)value.catalog=chats(tree.catalog,false);
    if(tree.syncedAt!==undefined){
      check(Number.isFinite(tree.syncedAt)&&tree.syncedAt>=0,'目录更新时间无效。');value.syncedAt=tree.syncedAt;
    }
    workspaces[scope]=value;
  }
  return {format:data.format,version:5,settings:{
    showArchivedInFolders:prefs.showArchivedInFolders??false,
    rememberView:prefs.rememberView,lastView:prefs.lastView,startupView:prefs.startupView??'默认',autoHideTabBar:prefs.autoHideTabBar??false
  },workspaces};
}
