function folderFeatures({openManager,icon,getTree,getScope,getMode,loadScope,write,moveChat,successNotice,apiSession,lookup,parsePath,notify,selectedBatch,moveSelected,archiveSelected,inSidebarScope}){
  let homePanelOpen=false,popScope='',moveSpace;
  let sidebar,railButton,lastRevision=-1,visibilityOpen=false,menuFrame=0,generation=0;
  const surface=document.createElement('div');surface.popover='auto';surface.id='cgo-root-folder-visibility';document.body.append(surface);
  let visibilityAnchor,visibilityEvents;
  let moveOwner,moveSurface,moveWatch,closeTimer,moveTemplate;
  const copyMenu=document.createElement('div');copyMenu.popover='auto';document.body.append(copyMenu);
  function parentMenu(owner){
    return owner.closest('[popover]')??owner.closest('[role=menu][data-state=open]');
  }
  function menuIsOpen(menu){
    return menu?.isConnected&&menu.matches(':popover-open,[role=menu][data-state=open]');
  }
  function closeMove(){
    clearTimeout(closeTimer);
    moveWatch?.disconnect();moveWatch=null;
    if(moveOwner){moveOwner.setAttribute('aria-expanded','false');moveOwner.removeAttribute('aria-controls')}
    moveSurface?.remove();moveOwner=null;moveSurface=null;
  }
  let railIntent=0;
  function hideRail(){
    railIntent++;
    if(surface.matches(':popover-open'))surface.hidePopover();
  }
  async function openRail(anchor,signal){
    const intent=++railIntent,gen=generation;
    if(!getTree())await loadScope();
    if(intent!==railIntent||gen!==generation||!anchor?.isConnected||!getTree()||signal?.aborted)return;
    visibilityAnchor=anchor;
    visibilityEvents?.abort();
    visibilityEvents=signal?new AbortController():null;
    if(signal)signal.addEventListener('abort',hideRail,{once:true,signal:visibilityEvents.signal});
    closeMove();visibilityOpen=true;showVisibility();
    surface.showPopover({source:anchor});popScope=getScope();positionRail();
    surface.querySelector('[role=menuitemcheckbox]')?.focus();
  }
  window.addEventListener('resize',()=>{if(surface.matches(':popover-open'))positionRail()});
  const pendingProjects=new Set();
  const marker='data-cgo-organizer-option';
  function deactivate(){
    if(!sidebar)return;
    railIntent++;closeMove();copyMenu.hidePopover();generation++;sidebar=null;visibilityOpen=false;surface.hidePopover();
    for(const node of document.querySelectorAll('['+marker+']'))node.remove();
  }
  function mount(shell,panelOpen=true){
    sidebar=shell;homePanelOpen=panelOpen;
    if(moveOwner&&moveSpace!==activeOrganizerSpace(getTree())?.id)closeMove();
    if(moveOwner && (!moveOwner.isConnected || !menuIsOpen(parentMenu(moveOwner))))closeMove();
    if(popScope && popScope!==getScope()){
      closeMove();copyMenu.hidePopover();surface.hidePopover();visibilityOpen=false;popScope='';
    }
    if(getTree()?.revision!==lastRevision){
      lastRevision=getTree()?.revision;
      if(visibilityOpen && surface.matches(':popover-open'))showVisibility();
      inspectMenus();
    }
  }
  function mountRail(shell){
    const rail=shell?.querySelector('[data-app-navigation-rail]')??document.querySelector('[data-app-navigation-rail]');
    if(!rail){railButton?.remove();railButton=null;return}
    if(railButton&&rail.contains(railButton)&&railButton.getClientRects().length)return;
    const refs=rail.querySelectorAll('button[data-slot="popover-trigger"],button[data-sidebar-destination]');
    const ref=[...refs].find(b=>b.dataset.sidebarDestination!=='builtin:home'&&b.getClientRects().length) ??
      [...refs].find(b=>b.getClientRects().length) ?? refs[0];
    if(ref && (!railButton?.isConnected || railButton.parentElement!==ref.parentElement)){
      railButton?.remove();
      railButton=document.createElement('button');railButton.type='button';railButton.className=ref.className;
      for(const a of ['data-color','data-variant','data-size','data-uniform','data-pill','data-icon-size','data-suppress-active-style'])if(ref.hasAttribute(a))railButton.setAttribute(a,ref.getAttribute(a));
      railButton.setAttribute('aria-label','工作区管理');
      const inner=ref.firstElementChild?.tagName==='SPAN'?ref.firstElementChild.cloneNode(false):document.createElement('span');
      const glyph=ref.querySelector('svg');
      icon(inner,'workspace');
      for(const attr of ['width','height','class','focusable','data-no-autosize']){
        if(glyph?.hasAttribute(attr))inner.firstElementChild.setAttribute(attr,glyph.getAttribute(attr));
      }
      const caption=document.createElement('span');caption.className=ref.querySelector('.sr-only')?.className||'sr-only';
      caption.textContent=railButton.getAttribute('aria-label');inner.append(caption);railButton.append(inner);
      railButton.setAttribute('aria-haspopup','dialog');
      railButton.setAttribute('aria-controls','cgo-space-manager');
      ref.parentElement.append(railButton);
      railButton.onclick=openManager;
    }
  }
  function positionRail(){
    if(!visibilityAnchor?.isConnected)return;
    const rect=visibilityAnchor.getBoundingClientRect(),gap=5,fromTab=visibilityAnchor!==railButton;
    const x=fromTab?rect.right-surface.offsetWidth:
      rect.right+gap+surface.offsetWidth<=innerWidth-4?rect.right+gap:rect.left-gap-surface.offsetWidth;
    const y=fromTab?rect.top-surface.offsetHeight-gap:rect.top;
    surface.style.left=Math.max(4,Math.min(innerWidth-surface.offsetWidth-4,x))+'px';
    surface.style.top=Math.max(4,Math.min(innerHeight-surface.offsetHeight-4,y))+'px';
  }
  function showVisibility(){
    const scope=getScope(),roots=orderedRoots(getTree());
    let list=surface.firstElementChild;
    if(!list || surface.dataset.scope!==scope){
      list=organizerMenuSkin(surface,sidebar);
      surface.dataset.scope=scope;surface.setAttribute('role','dialog');surface.setAttribute('aria-label','文件夹显示与隐藏');
      const native=document.querySelector('[data-slot=popover-content][role=dialog][data-side=right]');
      surface.className=native?.className || 'text-default z-50 flex flex-col outline-hidden overflow-y-auto bg-surface-elevated-secondary shadow-(--shadow-dropdown-overlay) rounded-2xl p-2 select-none [--color-surface-elevated-secondary:var(--app-shell-sidebar-popover-background)]';
      surface.style.width='min(14.25rem, calc(100vw - 16px))';
      surface.style.maxHeight='min(var(--app-menu-rail-max-height, 60dvh), calc(100dvh - 16px))';
      list.setAttribute('role','menu');list.setAttribute('focusgroup','menu block wrap');
    }
    const existing=new Map([...list.children].map(row=>[row.dataset.folderId,row]));
    for(const [index,f] of roots.entries()){
      let b=existing.get(f.id);existing.delete(f.id);
      if(!b || b.dataset.name!==f.name){
        b?.remove();
        b=organizerMenuItem(f.name,'folder',async()=>{
          const current=getTree()?.folders.find(item=>item.id===f.id);
          if(scope!==getScope()||!current||current.parent!==null)return;
          const space=activeOrganizerSpace(getTree())?.id;
          if(await write({kind:'visibility',id:f.id,space,hidden:!folderHidden(current,space)}) && visibilityOpen)showVisibility();
        },icon);
        b.dataset.folderId=f.id;b.dataset.name=f.name;b.setAttribute('role','menuitemcheckbox');
      }
      const hidden=folderHidden(f,activeOrganizerSpace(getTree())?.id);
      b.setAttribute('aria-checked',String(!hidden));
      b.classList.toggle('text-default',!hidden);b.classList.toggle('text-tertiary',hidden);
      if(list.children[index]!==b)list.insertBefore(b,list.children[index]||null);
    }
    for(const row of existing.values())row.remove();
    if(!roots.length)list.textContent='暂无根目录文件夹';
    else if(list.firstChild?.nodeType===Node.TEXT_NODE)list.firstChild.remove();
    if(surface.matches(':popover-open'))positionRail();
  }
  surface.addEventListener('toggle',()=>{
    visibilityOpen=surface.matches(':popover-open');
    if(!visibilityOpen){visibilityEvents?.abort();visibilityEvents=null;visibilityAnchor=null;}
  });
  function moveMenu(owner,chat,focus,batch,sourceTrigger){
    clearTimeout(closeTimer);
    if(moveOwner===owner && moveSurface?.matches(':popover-open')){
      if(focus)moveSurface.querySelector('[role=menuitem]')?.focus();
      return;
    }
    closeMove();
    const root=parentMenu(owner);if(!menuIsOpen(root))return;
    const nativeList=owner.closest('[role=menu]');
    const scope=getScope(),tree=getTree();
    moveSpace=activeOrganizerSpace(tree)?.id;
    const children=new Map();
    for(const folder of tree.folders){
      if(folder.parent===null)continue;
      if(!children.has(folder.parent))children.set(folder.parent,[]);
      children.get(folder.parent).push(folder);
    }
    children.set(null,orderedRoots(tree,moveSpace).filter(folder=>inSidebarScope(folder,moveSpace)));
    const ids=batch??[chat.id];
    function isCurrent(parent){return ids.every(id=>(getTree()?.chats[id]?.parent??null)===parent)}
    async function move(parent){
      if(scope!==getScope() || moveSpace!==activeOrganizerSpace(getTree())?.id || isCurrent(parent))return;
      const moved=await (batch?moveSelected(batch,parent):moveChat(chat,parent));
      if(moved && moveOwner===owner){
        closeMove();
        if(menuIsOpen(root))closeNative(root,sourceTrigger??owner);
      }
    }
    function level(trigger,parent,host,keyboard,preferred='right'){
      const panel=document.createElement('div');
      panel.popover='auto';panel.id=parent?'cgo-folder-submenu-'+parent:'cgo-folder-submenu';
      host.append(panel);trigger.setAttribute('aria-controls',panel.id);trigger.setAttribute('aria-expanded','true');
      const list=organizerMenuSkin(panel,root);
      panel.className=root.className;
      panel.style.pointerEvents='auto';
      // The header's role=menu is itself the framed surface.
      if(nativeList===root)panel.style.minWidth='min(180px, calc(100vw - 8px))';
      else if(nativeList?.className)list.className=nativeList.className;
      list.setAttribute('role','menu');list.setAttribute('aria-label',trigger.textContent);
      list.setAttribute('focusgroup','menu block wrap');list.style.maxHeight='min(350px, calc(100dvh - 16px))';
      let child=null;
      function close(){
        if(parent===null){closeMove();return}
        panel.remove();trigger.removeAttribute('aria-controls');trigger.setAttribute('aria-expanded','false');
      }
      function closeChild(){child?.close();child=null}
      panel.onpointerenter=()=>clearTimeout(closeTimer);
      panel.onpointerleave=()=>{clearTimeout(closeTimer);closeTimer=setTimeout(()=>{if(moveOwner===owner)closeMove()},200)};
      panel.addEventListener('toggle',()=>{if(panel.isConnected && !panel.matches(':popover-open'))close()});
      panel.onkeydown=e=>{
        if(e.key==='Escape'||e.key==='ArrowLeft'){
          e.preventDefault();e.stopPropagation();close();trigger.focus({preventScroll:true});
        }
      };
      if(!parent&&!isCurrent(null)){
        const back=organizerMenuItem('移出文件夹','folder',()=>move(null),icon);
        back.onpointerenter=closeChild;list.append(back);
      }
      for(const f of children.get(parent)??[]){
        const row=organizerMenuItem(f.name,'folder',()=>move(f.id),icon);
        const expandable=children.has(f.id);
        if(isCurrent(f.id)){
          row.setAttribute('aria-disabled','true');
          row.classList.remove('text-default');row.classList.add('text-tertiary');
          row.setAttribute('aria-description',batch?'所有已选聊天都在此文件夹':'聊天当前所在的文件夹');
          if(!expandable)row.disabled=true;
          else row.style.pointerEvents='auto';
        }
        if(expandable){
          row.setAttribute('aria-haspopup','menu');row.setAttribute('aria-expanded','false');addChevron(row);
        }
        function enter(focus){
          clearTimeout(closeTimer);
          if(child?.trigger===row && child.panel.isConnected){
            if(focus)child.panel.querySelector('[role=menuitem]')?.focus();
            return;
          }
          closeChild();if(expandable)child=level(row,f.id,panel,focus,panel.dataset.cgoFolderSide);
        }
        row.onpointerenter=e=>{if(e.pointerType!=='touch')enter(false)};
        row.onkeydown=e=>{
          if(e.key==='ArrowRight' && expandable){e.preventDefault();e.stopPropagation();enter(true)}
        };
        if(expandable)row.lastElementChild.lastElementChild.addEventListener('click',e=>{
          e.stopPropagation();enter(true);
        });
        list.append(row);
      }
      if(!list.childElementCount)list.textContent='暂无文件夹';
      panel.showPopover({source:trigger});
      const r=trigger.getBoundingClientRect(),box=host.getBoundingClientRect();
      const leftSpace=box.left-4,rightSpace=innerWidth-box.right-4;
      const available=preferred==='left'?leftSpace:rightSpace;
      const other=preferred==='left'?rightSpace:leftSpace;
      const side=available<panel.offsetWidth&&other>available?(preferred==='left'?'right':'left'):preferred;
      panel.dataset.cgoFolderSide=side;trigger.dataset.cgoFolderSide=side;
      const left=side==='left'?box.left-panel.offsetWidth:box.right;
      panel.style.left=Math.max(4,Math.min(innerWidth-panel.offsetWidth-4,left))+'px';
      panel.style.top=Math.max(4,Math.min(innerHeight-panel.offsetHeight-4,r.top))+'px';
      if(keyboard)list.querySelector('[role=menuitem]')?.focus();
      return {panel,trigger,close};
    }
    popScope=scope;moveOwner=owner;moveSurface=level(owner,null,root,focus).panel;
    if(!root.hasAttribute('popover')){
      moveWatch=new MutationObserver(()=>{if(!menuIsOpen(root))closeMove()});
      moveWatch.observe(root,{attributes:true,attributeFilter:['data-state']});
      const portal=root.closest('[data-radix-popper-content-wrapper]')?.parentElement;
      if(portal&&portal!==root)moveWatch.observe(portal,{childList:true});
    }
  }
  function addChevron(row){
    const original=moveTemplate?.querySelector('[data-menu-row-content] > svg');
    const holder=document.createElement('span');
    if(!original)icon(holder,'arrow');
    const arrow=original?.cloneNode(true)??holder.firstElementChild;
    if(!original){arrow.setAttribute('width','16');arrow.setAttribute('height','16')}
    arrow.setAttribute('data-cgo-folder-chevron','');
    row.firstElementChild.append(arrow);
  }
  function moveTrigger(chat,anchor,batch=false,sourceTrigger){
    if(anchor)moveTemplate=anchor.cloneNode(true);
    const row=organizerMenuItem(batch?'批量移至文件夹':'移至文件夹','folder',null,icon,anchor||moveTemplate);
    row.toggleAttribute('data-cgo-batch-move',batch);
    row.setAttribute('aria-haspopup','menu');row.setAttribute('aria-expanded','false');
    const arrow=row.querySelector('[data-menu-row-content] > svg');
    if(arrow)arrow.setAttribute('data-cgo-folder-chevron','');else addChevron(row);
    function open(focus){
      if(!row.isConnected||row.disabled)return;
      const openForChat=()=>{
        const target=chat();
        if(!target)return;
        const ids=batch?selectedBatch(target.id):null;
        if(!batch||ids)moveMenu(row,target,focus,ids,sourceTrigger);
      };
      if(getTree())openForChat();
      else void loadScope().then(()=>{if(row.isConnected&&getTree()&&row.matches(':hover,:focus'))openForChat()});
    }
    row.onpointerenter=e=>{if(e.pointerType!=='touch')open(false)};
    row.onpointerleave=()=>{clearTimeout(closeTimer);closeTimer=setTimeout(()=>{if(moveOwner===row)closeMove()},200)};
    row.onclick=e=>{e.preventDefault();e.stopPropagation();open(e.detail===0)};
    row.onkeydown=e=>{
      if(['ArrowRight','Enter',' '].includes(e.key)){
        e.preventDefault();e.stopPropagation();open(true);
      }
    };
    return row;
  }
  document.addEventListener('cgo:native-row-unavailable',e=>{
    const button=e.target,row=button.closest?.('[data-cgo-chat-copy]');
    if(!row || !sidebar?.contains(row) || getMode()!=='聊天' || popScope!==getScope())return;
    const chat=lookup(row.dataset.chat);
    if(chat && (!chat.archived || getTree()?.chats[chat.id]?.parent))showCopyMenu(button,chat);
  });
  function copiedChatMenu(button,chat,prepared){
    closeMove();copyMenu.hidePopover();popScope=getScope();
    if(button.dispatchEvent(new CustomEvent('cgo:open-native-row',{
      bubbles:true,composed:true,cancelable:true,detail:JSON.stringify({id:chat.id,prepared})
    })))showCopyMenu(button,chat);
  }
  function showCopyMenu(button,chat){
    const list=organizerMenuSkin(copyMenu,sidebar);list.setAttribute('role','menu');list.setAttribute('focusgroup','menu block wrap');
    const batch=!!selectedBatch(chat.id);
    list.append(moveTrigger(()=>chat,null,batch,button));
    copyMenu.toggleAttribute('data-cgo-selection-menu',batch);
    if(batch)addBatchArchive(list,button,chat.id);
    copyMenu.showPopover({source:button});
    const rect=button.getBoundingClientRect();
    copyMenu.style.left=Math.max(4,Math.min(rect.left,innerWidth-copyMenu.offsetWidth-4))+'px';
    copyMenu.style.top=Math.max(4,Math.min(rect.bottom,innerHeight-copyMenu.offsetHeight-4))+'px';
    list.firstElementChild.focus({preventScroll:true});
  }
  async function importProject(id,name){
    const scope=getScope(),space=activeOrganizerSpace(getTree())?.id,job=scope+'/'+space+'/'+id;
    if(pendingProjects.has(job))return;
    pendingProjects.add(job);
    const progress=notify({text:'正在读取项目聊天…',pinToBottom:true,duration:Infinity,dismissOnClick:false});
    try{
      const request=await apiSession(),items=new Map();
      await catalogCursors(request,'/backend-api/gizmos/'+id+'/conversations',{limit:50},async page=>{
        for(const item of page){
          if(!item)throw incompatibleCatalog('PROJECT_FORMAT','项目聊天数据不完整，尚未创建文件夹');
          if(item.is_archived===true)continue;
          const cid=item.conversation_id??item.id,path='/g/'+id+'/c/'+cid;
          if(item.is_archived!==false && lookup(cid)?.archived)continue;
          if(!parsePath(path)||!item.title)throw incompatibleCatalog('PROJECT_FORMAT','项目聊天数据不完整，尚未创建文件夹');
          items.set(cid,{id:cid,title:item.title,path,updated:item.update_time,archived:item.is_archived===true});
        }
      });
      if(scope!==getScope())throw Error('工作区已切换');
      if(await write({kind:'projectFolder',space,name,items:[...items.values()]}))successNotice('已创建「'+name+'」，收纳 '+items.size+' 条聊天');
    }catch(e){notify({text:e.message||'无法读取项目聊天',tone:'error'})}
    finally{progress.dismiss();pendingProjects.delete(job);inspectMenus()}
  }
  function closeNative(menu,trigger){
    const pop=menu.closest('[popover]');
    if(pop?.matches(':popover-open'))pop.hidePopover();
    else trigger.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}));
  }
  const batchArchiveActions=new WeakMap();
  function addBatchArchive(menu,trigger,id,nativeArchive,template){
    if(nativeArchive)nativeArchive.setAttribute('data-cgo-archive-replaced','');
    const existing=menu.querySelector(':scope > [data-cgo-batch-archive]');
    if(existing?.dataset.owner===id){
      if(nativeArchive&&existing.nextElementSibling!==nativeArchive)nativeArchive.before(existing);
      return;
    }
    existing?.remove();
    function confirmBatch(){
      const ids=selectedBatch(id);
      if(!ids)return;
      closeMove();closeNative(menu,trigger);archiveSelected(ids);
    }
    const item=organizerMenuItem('批量归档','archive',event=>{
      if(event.isTrusted)confirmBatch();
    },icon,nativeArchive||template);
    item.setAttribute('data-cgo-batch-archive','');item.dataset.owner=id;
    item.setAttribute('aria-keyshortcuts','A');batchArchiveActions.set(item,confirmBatch);
    const shortcut=document.createElement('span');
    const nativeHint=[...nativeArchive?.querySelectorAll('[aria-hidden=true]')??[]]
      .find(node=>!node.childElementCount&&node.textContent.trim()==='A');
    shortcut.className=nativeHint?.className||'text-xs text-tertiary';
    shortcut.setAttribute('data-cgo-menu-shortcut','');shortcut.setAttribute('aria-hidden','true');
    shortcut.textContent='A';item.querySelector('[data-menu-row-content]')?.append(shortcut);
    if(nativeArchive)nativeArchive.before(item);else menu.append(item);
  }
  function restoreSelectionMenu(root){
    root.removeAttribute('data-cgo-selection-menu');
    for(const item of root.querySelectorAll('[data-cgo-batch-archive],[data-cgo-batch-move]'))item.remove();
    for(const item of root.querySelectorAll('[data-cgo-archive-replaced]'))item.removeAttribute('data-cgo-archive-replaced');
  }
  function selectionChanged(){
    closeMove();copyMenu.hidePopover();
    for(const root of document.querySelectorAll('[data-cgo-selection-menu]'))restoreSelectionMenu(root);
    inspectMenus();
  }
  window.addEventListener('keydown',event=>{
    if(!event.isTrusted||event.isComposing||event.defaultPrevented||event.key.toLowerCase()!=='a'||
       event.ctrlKey||event.metaKey||event.altKey)return;
    const target=event.composedPath()[0];
    if(!(target instanceof Element)||target.closest('input,textarea,select,[contenteditable=true]'))return;
    const root=target.closest('[data-cgo-selection-menu]')??
      document.querySelector('[data-cgo-selection-menu]:popover-open,[role=menu][data-state=open][data-cgo-selection-menu]');
    if(!menuIsOpen(root))return;
    // In a batch menu, the original single-chat shortcut must not run.
    event.preventDefault();event.stopImmediatePropagation();
    if(event.repeat||menuIsOpen(moveSurface))return;
    const item=root.querySelector('[data-cgo-batch-archive]');
    batchArchiveActions.get(item)?.();
  },true);
  function attach(menu,trigger){
    const container=trigger.closest('[data-app-action-sidebar-project-row]');
    const group=trigger.closest('[role=group],[role=listitem]');
    const project=group?.querySelector('a[href*="/c/"]') && container?.contains(group) && group!==container?null:container;
    if(project && (getMode()==='聊天'||!trigger.matches('[aria-haspopup=menu]')))return;
    const isProject=project && getMode()!=='聊天';
    const nativeRow=trigger.closest('[role=group], [role=listitem]');
    const href=nativeRow?.querySelector('a[href*="/c/"]')?.pathname;
    const id=isProject?project.dataset.appActionSidebarProjectId:trigger.closest('[data-cgo-native-row]')?.dataset.cgoNativeRow??parsePath(href??(trigger.closest('header')?location.pathname:''));
    if(!id || (isProject&&!/^g-p-[\w-]+$/i.test(id)))return;
    const name=project?.dataset.appActionSidebarProjectLabel?.trim();
    if(isProject&&!name)return;
    const label=isProject?'创建同名文件夹':'移至文件夹';
    const batch=!isProject&&!!trigger.closest('#app-shell-sidebar')&&!!selectedBatch(id);
    const root=menu.closest('[popover]')??menu;
    if(batch)root.setAttribute('data-cgo-selection-menu','');
    else if(root.hasAttribute('data-cgo-selection-menu'))restoreSelectionMenu(root);
    let b=menu.querySelector(':scope > ['+marker+']');
    if(b?.dataset.owner!==id||!!b?.hasAttribute('data-cgo-batch-move')!==batch){b?.remove();b=null}
    const entries=[...menu.children].filter(n=>n.matches('[role=menuitem]') && !n.hasAttribute(marker) && !n.hasAttribute('data-cgo-batch-archive'));
    if(!entries.length)return; // Native items arrive after the empty menu container mounts.
    const anchor=entries.find(n=>/^(移至项目|Move to project)/i.test(n.textContent.trim()));
    if(batch){
      const archive=entries.find(n=>/^(归档|Archive)(?:\s*A)?$/i.test(n.textContent.trim()));
      addBatchArchive(menu,trigger,id,archive,entries.find(n=>!n.hasAttribute('aria-haspopup')));
    }
    if(!b || (anchor && !isProject && !b.hasAttribute('data-native-template'))){
      if(moveOwner===b)closeMove();
      b?.remove();
      if(isProject){
        b=organizerMenuItem(label,'folderPlus',async e=>{
          if(!e.isTrusted||!sidebar)return;
          closeNative(menu,trigger);await importProject(id,name);
        },icon,entries.find(n=>!n.hasAttribute('aria-haspopup')));
      }else{
        b=moveTrigger(()=>lookup(id)??{id,title:nativeRow?.querySelector('a')?.textContent.trim()||document.title,path:href||location.pathname},anchor,batch,trigger);
        if(anchor)b.dataset.nativeTemplate='';
      }
      b.setAttribute(marker,'');b.dataset.owner=id;
      if(!anchor)menu.append(b);
    }
    // React can recreate or move its own siblings while keeping our node mounted.
    if(anchor && anchor.nextElementSibling!==b){
      b.style.order=getComputedStyle(anchor).order;anchor.after(b);
    }
    const check=()=>{
      if(!b.isConnected)return;
      const tree=getTree();
      b.disabled=!tree || !!(isProject&&(!activeOrganizerSpace(tree)||pendingProjects.has(getScope()+'/'+activeOrganizerSpace(tree)?.id+'/'+id)||tree.folders.some(f=>f.parent===null&&f.name.normalize()===name.normalize())));
      b.setAttribute('aria-disabled',String(b.disabled));
    };
    check();
    if(!getTree())void loadScope().then(check);
  }
  const pendingMenuChecks=new WeakSet();
  function menuFor(trigger){
    const target=document.getElementById(trigger.getAttribute('aria-controls'));
    return target?.matches('[role=menu]')?target:target?.querySelector('[role=menu]');
  }
  function inspectMenus(){
    if(!sidebar||!homePanelOpen||menuFrame)return;
    menuFrame=requestAnimationFrame(()=>{
      menuFrame=0;if(!sidebar)return;
      const triggers=document.querySelectorAll('#app-shell-sidebar button[aria-haspopup=menu][aria-expanded=true],header button[aria-haspopup=menu][aria-expanded=true]');
      for(const trigger of triggers){
        if(trigger===railButton||trigger.closest('[role=menu]'))continue;
        const menu=menuFor(trigger);
        if(menu?.getBoundingClientRect().width)attach(menu,trigger);
        else if(trigger.closest('[data-sidebar-chatgpt-conversation-key],[data-app-action-sidebar-project-row],[data-cgo-native-row]') &&
                !pendingMenuChecks.has(trigger)){
          pendingMenuChecks.add(trigger);
          setTimeout(()=>{
            pendingMenuChecks.delete(trigger);
            if(sidebar?.contains(trigger)&&homePanelOpen&&trigger.getAttribute('aria-expanded')==='true'&&
               !menuFor(trigger)?.getBoundingClientRect().width)reportHostCompatibility('NATIVE_MENU_ATTACH');
          },600);
        }
      }
    });
  }
  return {
    mount,mountRail,deactivate,inspectMenus,copiedChatMenu,selectionChanged,closeMove,
    openVisibility:(tab,signal)=>openRail(tab,signal),
    watchTabVisibility:dock=>dock.watchPopover(surface,()=>!!visibilityAnchor&&visibilityAnchor!==railButton)
  };
}
