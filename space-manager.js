function organizerSpaceManager({getTree,loadScope,getScope,getSample,write,reorderFolder,naming,confirmation,openMenu,icon,errorText}){
  const modal=document.createElement('dialog');
  modal.id='cgo-space-manager';modal.setAttribute('aria-label','工作区管理');
  modal.innerHTML='<div class="cgo-manager-columns"><div class="cgo-spaces-column"><div class="cgo-space-list"></div><button class="cgo-new-space" type="button">新建工作区</button></div><div class="cgo-contents-column"><div class="cgo-manager-heading"><h2></h2><button type="button" aria-label="新建根文件夹"></button></div><div class="cgo-folder-list"></div></div></div>';
  document.body.append(modal);
  const spacesPane=modal.querySelector('.cgo-space-list'),foldersPane=modal.querySelector('.cgo-folder-list');
  const heading=modal.querySelector('h2'),addSpace=modal.querySelector('.cgo-new-space');
  icon(addSpace,'add');addSpace.onclick=()=>named('','工作区',{kind:'createSpace'});
  let viewing,scope,lastTree,drag,mark,outside=false,signature;
  const closedFolders=new Set();
  const addRoot=modal.querySelector('.cgo-manager-heading button');
  icon(addRoot,'add');organizerActionHint(addRoot,'新建根文件夹');
  let includeOtherSpaces=true;
  const filter=document.createElement('button');
  filter.type='button';filter.setAttribute('aria-label','显示其他工作区的文件夹');
  filter.className='cgo-space-filter';organizerActionHint(filter,'显示其他工作区的文件夹');
  addRoot.before(filter);
  filter.onclick=()=>{
    includeOtherSpaces=!includeOtherSpaces;lastTree=null;draw();
  };
  addRoot.onclick=()=>{
    const space=viewing;if(space)named('','文件夹',{kind:'emptyFolder',space,parent:null});
  };
  function backdrop(e){
    const r=modal.getBoundingClientRect();
    return e.target===modal&&(e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom);
  }
  modal.onpointerdown=e=>{outside=e.button===0&&backdrop(e)};
  modal.onclick=e=>{if(outside&&backdrop(e))modal.close();outside=false};
  modal.onclose=()=>{outside=false;spacesPane.replaceChildren();foldersPane.replaceChildren();signature=null};
  async function save(op){
    const ok=await write(op);
    status.textContent=ok?'':errorText()||'目录已变更';
    if(ok)draw();
    return ok;
  }
  function named(initial,object,op){naming(initial,name=>save({...op,name}),!initial,object)}
  async function checkedWrite(op){if(!await save(op))throw Error(errorText()||'目录已变更')}
  function actions(anchor,target,isSpace,occupied){
    const object=isSpace?'工作区':'文件夹';
    const rename=isSpace?{kind:'renameSpace',space:target.id}:{kind:'rename',id:target.id};
    const remove=isSpace?{kind:'deleteSpace',space:target.id}:{kind:'deleteEmptyFolder',id:target.id};
    const fixed=isSpace&&target.id==='default';
    const items=[['重命名','edit',()=>named(target.name,object,rename),false,fixed],
      ['删除','trash',()=>confirmation('删除「'+target.name+'」？','将删除这个空'+object+'。','删除',()=>checkedWrite(remove)),false,occupied||fixed]];
    if(!isSpace){
      const hidden=!!anchor.closest('[data-manager-hidden]');
      const space=viewing;
      items.push([hidden?'显示':'隐藏','folder',()=>save({kind:'visibility',space,id:target.id,hidden:!hidden}),false,target.parent!==null]);
    }
    openMenu(anchor,items);
  }
  function draw(){
    if(!modal.open)return;
    if(scope!==getScope()){modal.close();return}
    const tree=getTree();if(!tree||lastTree===tree||drag)return;
    lastTree=tree;
    const spaces=organizerSpaces(tree),current=spaces.find(s=>s.id===viewing)??activeOrganizerSpace(tree);
    viewing=current?.id;
    const occupied=new Set(Object.values(tree.chats).map(c=>c.parent));
    const next=JSON.stringify([spaces.map(s=>[s.id,s.name]),viewing,includeOtherSpaces,
      tree.folders.map(f=>[f.id,f.name,f.parent,f.space,folderHidden(f,viewing),f.spaceRank]),[...occupied],[...closedFolders]]);
    if(signature===next)return;
    signature=next;
    const sample=getSample(),focus=document.activeElement;
    const focusId=focus?.closest('[data-manager-id]')?.dataset.managerId,label=focus?.getAttribute('aria-label');
    const offset=foldersPane.scrollTop,leftOffset=spacesPane.scrollTop;
    const oldRows=new Map([...foldersPane.querySelectorAll('[data-manager-folder]')].map(r=>[r.dataset.managerFolder,r]));
    modal.querySelector('[data-cgo-folder-menu]:popover-open')?.hidePopover();
    spacesPane.replaceChildren();foldersPane.replaceChildren();
    const children=new Map();
    for(const f of tree.folders){
      if(!children.has(f.parent))children.set(f.parent,[]);
      children.get(f.parent).push(f);
    }
    const roots=children.get(null)??[];
    for(const s of spaces){
      const row=folderPresentation(sample,s.name,false,()=>{
        if(viewing===s.id)return;
        viewing=s.id;lastTree=null;draw();foldersPane.scrollTop=0;
      },b=>actions(b,s,true,roots.some(f=>rootSpace(f)===s.id)),
      null,icon,{menuLabel:'工作区操作',leadingIcon:'workspace'});
      row.dataset.managerId=s.id;row.dataset.managerSpace=s.id;
      row.removeAttribute('aria-expanded');row.setAttribute('aria-pressed',String(s.id===viewing));
      spacesPane.append(row);
    }
    heading.textContent=current?.name??'暂无工作区';
    addRoot.disabled=!current;
    filter.hidden=viewing!==initialOrganizerSpace.id;
    filter.setAttribute('aria-pressed',String(includeOtherSpaces));
    filter.textContent=includeOtherSpaces?'全部文件夹':'仅默认工作区';
    icon(filter,includeOtherSpaces?'eye':'eyeOff');
    function level(parent,folders){
      for(const f of folders){
        const region=document.createElement('div');region.dataset.folderRegion=f.id;
        region.toggleAttribute('data-manager-hidden',folderHidden(f,viewing));
        const closed=closedFolders.has(f.id);
        const row=folderPresentation(sample,f.name,!closed,
          ()=>{if(closed)closedFolders.delete(f.id);else closedFolders.add(f.id);lastTree=null;draw()},
          b=>actions(b,f,false,occupied.has(f.id)||children.has(f.id)),
          ()=>named('','文件夹',{kind:'emptyFolder',space:current.id,parent:f.id}),icon,{addLabel:'新建子文件夹'});
        row.dataset.managerId=f.id;row.dataset.managerFolder=f.id;
        region.append(row);parent.append(region);
        let branch;
        const previous=oldRows.get(f.id);
        const animate=previous&&previous.getAttribute('aria-expanded')!==String(!closed)&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
        if(!closed&&children.has(f.id)){
          branch=document.createElement('div');branch.className='cgo-manager-children';
          region.append(branch);level(branch,children.get(f.id));
        }else if(animate&&closed){
          branch=previous.nextElementSibling;
          if(branch){branch.inert=true;region.append(branch)}
        }
        if(animate&&branch){
          const motion=animateFolderContents(branch,row,closed);
          motion.onfinish=()=>{motion.cancel();branch.style.removeProperty('overflow');if(closed)branch.remove()};
        }
      }
    }
    const defaultOnly=viewing===initialOrganizerSpace.id&&!includeOtherSpaces;
    if(current)level(foldersPane,orderedRoots(tree,viewing).filter(f=>!defaultOnly||rootSpace(f)===viewing));
    if(current&&!foldersPane.childElementCount){const empty=document.createElement('p');empty.textContent=defaultOnly?'暂无仅属于默认工作区的文件夹':'暂无文件夹';foldersPane.append(empty)}
    spacesPane.scrollTop=leftOffset;foldersPane.scrollTop=offset;
    if(focusId){
      const row=[...modal.querySelectorAll('[data-manager-id]')].find(r=>r.dataset.managerId===focusId);
      (row&&([...row.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')===label)??row))?.focus({preventScroll:true});
    }
  }
  function destination(hit,x,y){
    if(!drag||scope!==getScope()||!modal.open||!hit||!modal.contains(hit))return null;
    const tree=getTree(),s=hit.closest('[data-manager-space]');
    if(s){
      const space=s.dataset.managerSpace;
      if(drag.space){
        if(drag.space===space)return null;
        const spaces=organizerSpaces(tree),r=s.getBoundingClientRect(),after=y>r.top+r.height/2;
        const before=after?spaces[spaces.findIndex(i=>i.id===space)+1]?.id:space;
        return {node:s,zone:after?'after':'before',op:{kind:'reorderSpace',space:drag.space,before}};
      }
      const from=folderSpace(tree,drag.folder);
      if(from&&space!==from)return {node:s,zone:'inside',op:{kind:'transferFolder',id:drag.folder,space:from,to:space}};
      return null;
    }
    if(drag.space||!foldersPane.contains(hit))return null;
    const moving=tree.folders.find(f=>f.id===drag.folder);if(!moving)return null;
    const region=hit.closest('[data-folder-region]')??foldersPane;
    const d=folderDropDestination(tree,viewing,moving,region,region.querySelector(':scope > [data-manager-folder]'),x,y);
    return d&&{...d,op:{kind:'reorder',id:moving.id,space:viewing,parent:d.parent,before:d.before}};
  }
  function indicate(d){if(mark)delete mark.dataset.drop;mark=d?.node;if(mark)mark.dataset.drop=d.zone}
  enableRowDrag(modal,{
    source:el=>!el.closest('button')&&el.closest('[data-manager-id]'),
    start:row=>{drag={folder:row.dataset.managerFolder,space:row.dataset.managerSpace}},
    hitTest:(x,y)=>document.elementFromPoint(x,y),scroller:hit=>hit?.closest('.cgo-folder-list,.cgo-space-list'),
    hover:(hit,y,x)=>indicate(destination(hit,x,y)),end:()=>{drag=null;indicate(null);draw()},
    drop(hit,y,x){
      const d=destination(hit,x,y);if(!d)return;
      const op=d.op;
      if(op.kind==='transferFolder'){
        const tree=getTree(),name=tree.folders.find(f=>f.id===op.id)?.name,to=organizerSpaces(tree).find(s=>s.id===op.to)?.name;
        confirmation('移至「'+to+'」？','文件夹「'+name+'」及其子文件夹和聊天将一起移到目标工作区。','移动',()=>checkedWrite(op));
      }else if(op.kind==='reorder')reorderFolder(op,save);
      else void save(op);
    }
  });
  const status=document.createElement('div');status.setAttribute('role','status');modal.querySelector('.cgo-contents-column').append(status);
  return {draw,isOpen:()=>modal.open,async open(){
    if(!getTree())await loadScope();if(!getTree()||modal.open)return;
    if(scope!==getScope()){viewing=activeOrganizerSpace(getTree())?.id;closedFolders.clear();includeOtherSpaces=true}
    scope=getScope();lastTree=null;status.textContent='';modal.showModal();draw();
  }};
}

// Copy the native layout paths to the three controls without copying native commands or IDs.
function organizerSpaceHeading(sample,space,{icon,fold,choose,create,includeOthers,filter}){
  const toggle=sample?.cloneNode(true)??document.createElement('button');
  // The site's sortable registration and command IDs belong to the native section.
  for(const attr of [...toggle.attributes]){
    if(!['class','dir','type','aria-expanded'].includes(attr.name))toggle.removeAttribute(attr.name);
  }
  const select=document.createElement('button'),add=document.createElement('button');
  const name=toggle.querySelector('span')??document.createElement('span');
  name.textContent=space?.name??'工作区';
  toggle.type=select.type=add.type='button';
  toggle.dataset.cgoSpaceToggle='';
  if(!name.parentNode){
    for(const n of [...toggle.childNodes])if(n.nodeType===Node.TEXT_NODE)n.remove();
    toggle.prepend(name);
  }
  const arrow=toggle.querySelector('svg');
  if(!arrow){
    icon(toggle,'arrow');const fallback=toggle.firstElementChild;
    fallback.dataset.cgoFallbackChevron='';toggle.append(fallback);
  }
  toggle.setAttribute('aria-expanded',String(!space?.collapsed));toggle.disabled=!space;
  toggle.onclick=fold;select.onclick=()=>choose(select);add.onclick=create;add.disabled=!space;
  const frame=sample?.closest('.group\\/nav-section-title');
  const plus=frame?.querySelector('button[data-app-action-sidebar-project-create]');
  const options=[...frame?.querySelectorAll('button')??[]].find(b=>b!==sample&&b!==plus&&!b.closest('[popover],[role=menu]'));
  function action(button,ref,label,symbol){
    button.className=ref?.className??'';
    for(const key of ['data-color','data-variant','data-uniform','data-size','data-icon-size']){
      if(ref?.hasAttribute(key))button.setAttribute(key,ref.getAttribute(key));
    }
    const inner=document.createElement('span');inner.className=ref?.firstElementChild?.className??'';
    if(symbol==='add'&&ref?.querySelector('svg'))inner.append(ref.querySelector('svg').cloneNode(true));else icon(inner,symbol);
    button.append(inner);button.setAttribute('aria-label',label);organizerActionHint(button,label);
  }
  action(select,options,'选择工作区','workspace');action(add,plus,'新建根文件夹','add');
  select.setAttribute('aria-haspopup','menu');
  const head=document.createElement('div');head.dataset.cgoSpaceHeading='';
  head.className=frame?.className??'';
  function copyPaths(out,node,pairs){
    for(const child of node.children){
      const matches=pairs.filter(([ref])=>child.contains(ref));
      if(!matches.length)continue;
      if(matches[0][0]===child){out.append(matches[0][1]);continue}
      const wrap=document.createElement(child.localName);wrap.className=child.className;
      out.append(wrap);copyPaths(wrap,child,matches);
    }
  }
  if(frame){
    const controls=[[sample,toggle]];
    if(options)controls.push([options,select]);
    if(plus)controls.push([plus,add]);
    copyPaths(head,frame,controls);
    if(!options||!plus){
      const actions=document.createElement('div');actions.className='flex items-center gap-1';
      if(!options)actions.append(select);if(!plus)actions.append(add);
      head.append(actions);
    }
  }else{head.dataset.cgoFallbackHeading='';head.append(toggle,select,add)}
  if(space?.id===initialOrganizerSpace.id){
    const eye=document.createElement('button');eye.type='button';
    action(eye,options??plus,'显示其他工作区的文件夹',includeOthers?'eye':'eyeOff');
    eye.setAttribute('aria-pressed',String(includeOthers));
    eye.onclick=()=>{
      const all=filter();
      eye.setAttribute('aria-pressed',String(all));
      const inner=eye.firstElementChild;inner.replaceChildren();icon(inner,all?'eye':'eyeOff');
    };
    select.before(eye);
  }
  if(arrow){
    arrow.classList.remove('rotate-0','-rotate-90','opacity-100');
    arrow.classList.add('opacity-0');
    arrow.dataset.cgoDisclosure='';
  }
  return head;
}
