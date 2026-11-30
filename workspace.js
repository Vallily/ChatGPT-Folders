(async () => {
  const uuid=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
  let accountHint='', key='', epoch=0, tree=null, scopeError='', identityJob;
  const views = ['默认','项目','聊天'];
  const inlineEditor=':is(input:not([type=hidden]),[contenteditable=true]):not([popover] *,[role=dialog] *,dialog *)';
  const prefs=await chrome.storage.local.get(['rememberView','lastView','startupView','autoHideTabBar','showArchivedInFolders']);
  let showArchivedInFolders=prefs.showArchivedInFolders===true;
  const reload=performance.getEntriesByType('navigation')[0]?.type;
  const localView=reload==='reload'||reload==='back_forward'?sessionStorage.getItem('cgo.sidebar.view.v1'):null;
  const savedView=localView || (prefs.rememberView!==false?prefs.lastView:prefs.startupView);
  const offsets=new Map();let restoreScroll=false;
  let mode=views.includes(savedView)?savedView:'默认', wrapper, shell, frame=0, layoutKey='', dragItem, mark, dataVersion=0;
  let enteredChatAt=mode==='聊天'?0:null;
  const firstTurns=new Map();
  let selection;
  let renderedIds = new Set();
  let folderMotion=null,catalogGroups;
  const branches=new Map(), chatNodes=new Map(), markers=new Map(), slots=new Map(), iconTemplates=new Map();
  let mountLimit=50, geometryCache=null, nativeDirty=true, lastPath='';
  let moreRows=false,cachedHit;
  let includeOtherSidebarSpaces=true;
  function inSidebarScope(folder,space){
    return visibleRoot(folder,space)&&(space!=='default'||includeOtherSidebarSpaces||rootSpace(folder)==='default');
  }
  function sidebarRootVisible(folder,space){
    return inSidebarScope(folder,space)&&!folderHidden(folder,space);
  }
  const sentinel=document.createElement('div');sentinel.style.height='1px';
  let pagingObserver;
  function pageRoot(scroller){
    pagingObserver?.disconnect();
    pagingObserver=new IntersectionObserver(entries=>{
      if(mode!=='聊天'||!moreRows||!entries.some(e=>e.isIntersecting))return;
      mountLimit+=50;layoutKey='';schedule();
    },{root:scroller,rootMargin:'240px 0px'});
    pagingObserver.observe(sentinel);
  }
  function arrange(parent,desired){
    let cursor=parent.firstElementChild;
    for(const node of desired){
      if(node===cursor){cursor=cursor.nextElementSibling;continue}
      if(node.parentElement===parent&&parent.moveBefore&&parent.isConnected)parent.moveBefore(node,cursor);
      else parent.insertBefore(node,cursor);
    }
    while(cursor){const next=cursor.nextElementSibling;cursor.remove();cursor=next}
  }
  const indexSeen=new Map(),indexed=new Map(), known=new Map(), collapsed=new Set();
  const titleEdits=new Map(), projectEdits=new Map();
  sessionStorage.setItem('cgo.sidebar.view.v1',mode);
  const archiveStates=new Map();
  let rootCheck={done:new Set(),pending:new Set(),running:false};
  let feed=null;
  const pendingFolds=new Map();
  let order=[], metadataTimer=0;
  let syncing=false;let serverOrder=[];const overrides=new Map();
  const host=document.createElement('div');
  host.id='chat-organizer-sidebar';
  host.style.cssText='display:flex;flex-direction:column;min-height:0;flex:0 0 auto';
  const shadow=host.attachShadow({mode:'open'});
  const style=document.createElement('style');
  style.textContent=`
    :host{font:inherit;color:inherit}
    .tab-dock{--bar-height:45px;--edge-height:16px;position:relative;z-index:2;height:var(--bar-height)}
    .tab-dock[data-auto-hide]{height:var(--edge-height)}
    .tab-bar-viewport{position:absolute;inset:auto 0 0;height:calc(var(--bar-height) + 14px);overflow:clip;pointer-events:none}
    .tab-bar,.tab-edge{position:absolute;inset:auto 0 0;background:var(--app-shell-sidebar-background,var(--sidebar-surface-primary,var(--bg-elevated-secondary,Canvas)))}
    .tab-bar{box-sizing:border-box;display:flex;align-items:center;gap:4px;height:var(--bar-height);padding:0 8px 0 0;border-top:1px solid #8883;pointer-events:auto;
      transition:transform 170ms cubic-bezier(.22,.75,.25,1),opacity 120ms,visibility 170ms}
    .tab-bar[inert]{transform:translateY(100%);opacity:0;visibility:hidden;pointer-events:none}
    .tab-dock[data-auto-hide] .tab-bar:not([inert]){box-shadow:0 -5px 14px #0001}
    .tabs{flex:1;min-width:0;display:flex;padding:6px 0 6px 8px;gap:3px}
    button,a,input{font:inherit;color:inherit}button{background:none;border:0;cursor:pointer}
    .tabs button{flex:1;min-width:0;border-radius:7px;padding:6px 2px;white-space:nowrap}
    .tabs [aria-selected=true],button:hover,.line:hover{background:#8882}
    .tab-dock-action{display:grid;place-items:center;flex:none;width:30px;height:32px;padding:0;border-radius:7px;color:var(--text-secondary,inherit)}
    .tab-dock-action svg{width:16px;height:16px}
    .tab-dock:not([data-auto-hide]) .tab-dock-action svg{transform:rotate(90deg)}
    .tab-edge,.tab-edge:hover{width:100%;height:var(--edge-height);padding:0;display:grid;place-items:center;background:transparent}
    .tab-edge::after{content:'';width:26px;height:3px;border-radius:3px;background:currentColor;opacity:.25}
    .tab-edge:is(:hover,:focus-visible)::after{opacity:.55}
    .tab-dock button:focus-visible{outline-offset:-2px}
    @media (pointer:coarse){.tab-dock{--edge-height:36px}}
    @media (prefers-reduced-motion:reduce){.tab-bar{transition:none}}
    .items{padding:0 8px}.line{position:relative;display:flex;align-items:center;gap:5px;height:36px;border-radius:8px;padding:0 8px;margin-bottom:1px}
    .line>a,.line>.toggle{flex:1;min-width:0;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;text-decoration:none;text-align:start}
    .toggle{display:flex;align-items:center;gap:7px;padding:0}.line svg{width:16px;height:16px;fill:currentColor;flex:none}
    .action{opacity:0;display:grid;place-items:center;padding:4px}.line:hover .action,.line:focus-within .action{opacity:1}
    .children{padding-inline-start:15px}.line[aria-current=page]{background:#8882}
    .note{font-size:13px;padding:7px 12px}.note:empty,[hidden]{display:none!important}
    [data-folder-region][data-drop=inside]{border-radius:var(--radius-token-row,8px);outline:1px solid var(--border-heavy,currentColor);outline-offset:-1px;background:var(--bg-secondary)}
    [data-drop=before]{box-shadow:inset 0 2px #75889e}[data-drop=after]{box-shadow:inset 0 -2px #75889e}
    .drag-source{opacity:.5}.row-drag-preview{pointer-events:none;position:fixed;top:0;left:0;z-index:9999;background:Canvas;color:CanvasText;border:1px solid #8885;padding:6px 10px;border-radius:7px}
    .name{min-width:0;width:100%;background:Canvas;color:CanvasText;border-radius:6px;border:1px solid #888;padding:4px}
  `;
  function element(tag,cls){const el=document.createElement(tag);if(cls)el.className=cls;return el}
  function icon(el,name){
    if(!iconTemplates.has(name)){
      const svg=new DOMParser().parseFromString(officialIcons[name].replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '),'image/svg+xml').documentElement;
      iconTemplates.set(name,document.importNode(svg,true));
    }
    el.prepend(iconTemplates.get(name).cloneNode(true));
  }
  function button(label,cls,run){const b=element('button',cls);b.type='button';b.textContent=label;b.onclick=run;return b}
  function action(label,symbol,run){const b=button('','action',run);organizerActionHint(b,label);b.setAttribute('aria-label',label);icon(b,symbol);return b}
  const folderHost=element('div'), extraHost=element('div');
  const folderRoot=folderHost.attachShadow({mode:'open'}), extraRoot=extraHost.attachShadow({mode:'open'});
  const scroll=element('div','items'), extraRows=element('div','items');
  const headingSlot=element('slot');headingSlot.name='space-heading';
  folderRoot.append(style.cloneNode(true),headingSlot,scroll);
  extraHost.setAttribute('data-cgo-root-host','');
  extraRoot.append(style.cloneNode(true),extraRows);
  let recentSection, nativeScroller, rootList, recentClosed=false;
  const originals=new Map();
  const note=element('div','note');note.setAttribute('role','status');
  const emptyState=element('p','text-sm text-tertiary text-center');
  emptyState.setAttribute('role','status');
  emptyState.style.cssText='margin:0;padding:20px var(--padding-row-x,8px)';
  let emptyTimer,emptyLabel='',emptyScroller;
  function showEmpty(label='',scroller){
    if(label===emptyLabel && scroller===emptyScroller && (!label||emptyTimer||emptyState.isConnected))return;
    clearTimeout(emptyTimer);emptyState.remove();emptyLabel=label;emptyScroller=scroller;
    if(label)emptyTimer=setTimeout(()=>{
      emptyTimer=0;
      if(scroller.isConnected){emptyState.textContent=label;scroller.append(emptyState)}
    },450);
  }
  function nativeEmptyText(sections){
    return sections.some(section=>Array.from(section.querySelectorAll('[data-empty-state],[role=status],p'))
      .some(el=>el!==emptyState && el.textContent.trim() && el.getClientRects().length));
  }
  const tabs=element('div','tabs');tabs.setAttribute('aria-label','侧栏视图');
  const tabDock=createSidebarTabDock(tabs,{
    autoHide:prefs.autoHideTabBar===true,icon,
    async onChange(autoHideTabBar){
      try{await chrome.storage.local.set({autoHideTabBar})}
      catch{tabInterface.notify({text:'页签栏设置保存失败，请重试',tone:'error'})}
    }
  });
  shadow.append(style,note,tabDock.element);
  let catalogStatus='';
  chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
    if(sender.url?.split('#')[0]!==chrome.runtime.getURL('options.html'))return;
    if(msg.type==='catalog-tab'){reply(true);return}
    if(!['catalog-status','catalog-start'].includes(msg.type))return;
    (async()=>{
      if(!key)await loadScope();
      if(!key)throw Error(scopeError||'请先登录 ChatGPT');
      if(msg.type==='catalog-start'&&!syncing)void syncCatalog();
      const previous=tree?.syncedAt ? '上次补全 '+Object.keys(tree.catalog??{}).length+' 条聊天' : '';
      return {busy:syncing,text:catalogStatus||previous};
    })().then(reply,e=>reply({busy:false,text:e.message}));
    return true;
  });
  async function syncCatalog(){
    if(syncing||!key)return;
    const version=epoch;
    syncing=true;catalogStatus='正在读取目录…';schedule();
    const found=new Set(),activeList=new Set(),startedAt=Date.now();
    try{
      const request=await apiSession();
      await catalogPages(request,(items,project,archived)=>{
        if(epoch!==version)return;
        for(const item of items){
          if(item.is_archived===true)continue;
          const id=item.id??item.conversation_id;
          if(!uuid.test(id)||!item.title||item.source==='codex'||item.is_temporary_chat)continue;
          if(project && !found.has(id) && item.is_archived!==false && record(id).archived)continue;
          if(!project)activeList.add(id);
          found.add(id);indexed.set(id,{id,title:item.title,project:project??item.gizmo_id??indexed.get(id)?.project,
            updated:item.update_time,archived:item.is_archived??archived??indexed.get(id)?.archived});
        }
        dataVersion++;schedule();scheduleMetadata();
      },()=>{catalogStatus='已读取 '+found.size+' 条聊天…'});
      if(epoch===version){
        serverOrder=[...found];dataVersion++;schedule();
        const items=serverOrder.map((id,i)=>{
          const chat=record(id);
          if(activeList.has(id)){chat.recentRank=i;chat.rankedAt=chat.updated}
          return {...chat,archived:false,unlisted:false,archiveAt:startedAt};
        });
        if(!await write({kind:'catalog',items,startedAt},true))throw Error('本次目录已读取，本地缓存写入失败');
      }
      if(epoch===version)catalogStatus='本次已读取 '+found.size+' 条聊天';
    }catch(e){if(epoch===version)catalogStatus=e.message}
    finally{if(epoch===version){syncing=false;schedule()}}
  }
  const nativeStyle=element('style');
  // The host's recent-history pager is an unkeyed list item with a one-pixel
  // observer target. During a request it inserts three shimmer rows inside.
  const hostPager='[role=listitem]:not([data-sidebar-chatgpt-conversation-key])';
  const hostTarget='.min-h-px.w-full:only-child';
  const hostShimmer='[data-variant=chatgpt][data-size=lg]';
  nativeStyle.textContent='[data-cgo-hidden],[data-cgo-saved],[data-cgo-pin]{display:none!important} [data-cgo-create]{pointer-events:auto} [data-cgo-create] svg{width:16px;height:16px} [data-cgo-preview]{pointer-events:none;position:fixed;left:0;top:0;z-index:9999} [data-cgo-preview] svg{width:20px;height:20px}';
  nativeStyle.textContent+=`
    [data-cgo-loading] [role=list]{visibility:hidden}
    :where([data-cgo-root-list]:not([hidden]):not([inert]):not([aria-hidden=true])){display:flex;flex-direction:column}
    [data-cgo-root-list]>[role=listitem]{order:var(--cgo-root-order,2147483646)}
    [data-cgo-root-list]>[data-cgo-root-host]{display:contents}
    [data-cgo-stream] > [role=listitem]:has(a[href*="/c/"]):not([data-cgo-root-visible]):not([data-cgo-native-at]){display:none!important}
    [data-cgo-stream] > [data-sidebar-chatgpt-conversation-key]:not([data-cgo-root-visible]):not([data-cgo-native-at]){display:none!important}
    [data-cgo-root-ready] > ${hostPager} > ${hostTarget} > [role=status]:has(${hostShimmer}),
    [data-cgo-root-end] > ${hostPager}:has(> ${hostTarget}:empty),
    [data-cgo-root-end] > ${hostPager}:has(> ${hostTarget} > [role=status]:only-child ${hostShimmer}){display:none!important}
    [data-cgo-native-row]:not(:has(${inlineEditor})){visibility:hidden;pointer-events:none}
    [data-cgo-chat-copy]:has(>[data-cgo-native-row] ${inlineEditor})>:not([data-cgo-native-row]){visibility:hidden;pointer-events:none}
    [data-cgo-native-row]:not(:has(${inlineEditor})) button[aria-haspopup=menu]:not([role=menuitem]){visibility:visible;pointer-events:auto;opacity:0}
    [data-cgo-native-row] [data-native-menu-surface],[data-cgo-native-row] [role=dialog]{visibility:visible;pointer-events:auto}
    #cgo-root-folder-visibility:not(:popover-open){display:none!important}
    [data-cgo-chat-copy] svg{width:16px;height:16px;fill:currentColor}
    [data-cgo-chat-copy]{margin-bottom:1px}
    #app-shell-sidebar [data-cgo-chat-selected]{
      background:color-mix(in srgb,var(--border-ring,#5c8fc5) 16%,var(--bg-secondary,Canvas))!important;
      box-shadow:inset 3px 0 var(--border-ring,#5c8fc5);
    }
    [data-cgo-archive-replaced]{display:none!important}
    [data-cgo-menu-shortcut]{margin-inline-start:auto;flex:none}
    [role=menuitem][data-cgo-folder-side=left] [data-cgo-folder-chevron]{scale:-1 1}
    [data-cgo-chat-title],[data-cgo-native-title]{display:contents}
    [data-cgo-chat-title]>[data-cgo-chat-title-text]{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    [data-cgo-native-title-ready]>:not([data-cgo-native-title]){display:none}
    [data-cgo-fold-hidden],[data-cgo-fold-parked]{visibility:hidden!important;pointer-events:none!important}
    [data-cgo-native-at]{position:absolute!important;inset:auto!important;top:var(--cgo-top,0px)!important;left:var(--cgo-left,0px)!important;width:var(--cgo-width,100%)!important;z-index:1}
    [data-cgo-unclip]{overflow:visible!important;contain:none!important;content-visibility:visible!important}
    [data-cgo-folder-row]{margin-bottom:1px;cursor:pointer;border-radius:var(--radius-md,8px);min-height:var(--height-token-row,36px);padding-inline:0}
    [data-cgo-folder-row] svg,[data-cgo-draft-tag] svg,[data-cgo-folder-menu] svg{width:16px;height:16px;fill:currentColor;flex:none}
    [data-cgo-folder-row] .icon-leading-slot svg{width:var(--cgo-project-icon-size,20px);height:var(--cgo-project-icon-size,20px)}
    [data-cgo-folder-leading]{display:grid;place-items:center}
    [data-cgo-folder-leading]>span{grid-area:1/1;line-height:0}
    [data-cgo-folder-disclosure],[data-cgo-folder-row][aria-expanded=false] [data-cgo-folder-glyph=opened],
    [data-cgo-folder-row][aria-expanded=true] [data-cgo-folder-glyph=folder]{display:none}
    [data-cgo-folder-row]:is(:hover,:focus-visible) [data-cgo-folder-glyph]{display:none}
    [data-cgo-folder-row]:is(:hover,:focus-visible) [data-cgo-folder-disclosure]{display:block}
    [data-cgo-folder-row][aria-expanded=true] [data-cgo-folder-disclosure] svg{transform:rotate(90deg)}
    .cgo-folder-actions{display:flex;align-items:center;gap:6px;padding-inline-end:8px;opacity:0;pointer-events:none}
    [data-cgo-folder-row]:is(:hover,:focus-within) .cgo-folder-actions{opacity:1;pointer-events:auto}
    @media(hover:none){.cgo-folder-actions{opacity:1;pointer-events:auto}}
    #app-shell-sidebar [data-drop=root]{outline:1px dashed var(--border-heavy,currentColor);outline-offset:-2px}
    [data-cgo-folder-row][data-drop=inside]{background:var(--bg-secondary);outline:1px solid var(--border-default,currentColor);outline-offset:-1px}
    [data-cgo-folder-row]:is([data-drop=before],[data-drop=after]){overflow:visible;content-visibility:visible}
    [data-cgo-folder-row]:is([data-drop=before],[data-drop=after])::before,
    [data-cgo-folder-row]:is([data-drop=before],[data-drop=after])::after{content:'';position:absolute;z-index:1;pointer-events:none;border-radius:9999px;top:var(--cgo-insert-y,0)}
    [data-cgo-folder-row][data-drop=after]{--cgo-insert-y:100%}
    [data-cgo-folder-row]:is([data-drop=before],[data-drop=after])::before{height:2px;inset-inline:8px;background:var(--color-ring,currentColor);transform:translateY(-50%)}
    [data-cgo-folder-row]:is([data-drop=before],[data-drop=after])::after{width:8px;height:8px;inset-inline-start:4px;border:2px solid var(--color-ring,currentColor);background:var(--bg-secondary,Canvas);transform:translateY(-50%)}
    [data-cgo-name-dialog]::backdrop{background:var(--modal-backdrop-background,#0005)}
    [data-cgo-single-section]{--sidebar-section-gap:0px!important;row-gap:0!important}
    [data-cgo-chat-sections] div:has(>section[data-cgo-hidden]):not(:has(>:not(section[data-cgo-hidden]))){display:none!important}
    [data-cgo-folder-picker]{width:min(300px,90vw);height:min(240px,35dvh);overflow:auto;overscroll-behavior:contain}
    [data-cgo-folder-picker] svg{width:var(--icon-leading-size,18px);height:var(--icon-leading-size,18px)}
    [data-cgo-picker-drop]{outline:1px dashed var(--border-heavy,currentColor);outline-offset:-4px}
    [data-cgo-draft-tag]{display:inline-flex;align-items:center;align-self:flex-start;gap:var(--spacing-menu-item-content,6px);width:max-content;max-width:calc(100% - 16px);margin:0 8px 4px;padding-inline:var(--padding-row-x,8px);border-color:var(--border-light,#8883)}
    [data-cgo-folder-picker] [data-pick-id]:not(:hover):not(:focus-visible){background-color:transparent}
    [data-cgo-draft-tag]>span{direction:rtl;text-align:left;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    [data-mention-section-items]:has([data-cgo-menu-entry]:is(:hover,:focus-visible)) button.bg-secondary-ghost-hover:not([data-cgo-menu-entry]){background-color:transparent}
  `;
  document.head.append(nativeStyle);
  function schedule(){if(!frame) frame=requestAnimationFrame(reconcile)}
  function hostChanged(records){
    if(shell&&!host.isConnected){nativeDirty=true;schedule();return}
    for(const r of records){
      if(host.contains(r.target)||folderHost.contains(r.target)||extraHost.contains(r.target))continue;
      if(r.type==='childList'&&[...r.addedNodes,...r.removedNodes].every(n=>n===host||n===folderHost||n===extraHost||n.nodeType===1&&n.hasAttribute('data-cgo-create')))continue;
      nativeDirty=true;geometryCache=null;schedule();break;
    }
  }
  const structure=new MutationObserver(hostChanged), ancestors=new MutationObserver(hostChanged);
  let sidebarCheck;
  function checkMissingSidebar(){
    const home=location.pathname==='/'||!!parsePath(location.pathname);
    const rail=shell?.querySelector('[data-app-navigation-rail]');
    const destination=rail?.querySelector('[data-sidebar-destination][aria-current=page]')?.dataset.sidebarDestination;
    const nav=shell?.querySelector('nav[aria-label="首页"],nav[aria-label="Home" i]');
    const collapsed=nav?.querySelector('button[aria-expanded=false][aria-label*="侧边栏"],button[aria-expanded=false][aria-label*="sidebar" i]');
    if(!home || (destination&&destination!=='builtin:home') || collapsed) return;
    if(shell && (shell.closest('[inert],[hidden],[aria-hidden=true]') || !shell.getBoundingClientRect().width))return;
    if(nav && (nav.closest('[inert],[hidden],[aria-hidden=true]') || !nav.getBoundingClientRect().width))return;
    reportHostCompatibility('SIDEBAR_LAYOUT');
  }
  function homeRailActive(shell){
    const rail=shell?.querySelector('[data-app-navigation-rail]');
    const selected=rail?.querySelector('[data-sidebar-destination][aria-current=page]');
    const nav=shell?.querySelector('nav[aria-label="首页"],nav[aria-label="Home" i]');
    return !!nav && selected?.dataset.sidebarDestination==='builtin:home';
  }
  function find() {
    const next=document.getElementById('app-shell-sidebar');
    if(shell!==next){
      shell=next;structure.disconnect();ancestors.disconnect();
      if(shell){
        structure.observe(shell,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['href','aria-expanded','aria-label','inert','aria-hidden','aria-current','data-selected','aria-busy','data-app-action-sidebar-section-collapsed']});
        for(let n=shell.parentElement;n;n=n.parentElement) ancestors.observe(n,{childList:true,attributes:true,attributeFilter:['aria-hidden','inert','hidden']});
      } else ancestors.observe(document.documentElement,{subtree:true,childList:true});
    }
    // A modal masks its background for accessibility. The layout and native
    // ownership stay in place; real hidden sections and collapsed navs still count.
    const mask='[inert],[aria-hidden=true]';
    let modalOpen;
    function excluded(el){
      if(el.closest('[hidden]'))return true;
      const blocker=el.closest(mask);
      if(!blocker)return false;
      if(!blocker.contains(shell) && !blocker.hasAttribute('data-aria-hidden'))return true;
      modalOpen??=Array.from(document.querySelectorAll('dialog:modal,[aria-modal=true],[role=dialog],[role=alertdialog]'))
        .some(d=>!d.closest('[hidden],[aria-hidden=true],[inert]') && d.getClientRects().length>0);
      return !modalOpen || !el.getClientRects().length;
    }
    const hits=[];
    for(const n of shell?.querySelectorAll('nav')??[]){
      if(excluded(n))continue;
      const rail=shell.querySelector('[data-app-navigation-rail]');
      if(rail && (!/^(首页|home)$/i.test(n.getAttribute('aria-label')||'') ||
         rail.querySelector('[data-sidebar-destination][aria-current=page]')?.dataset.sidebarDestination!=='builtin:home'))continue;
      const sections=[...n.querySelectorAll('section')].filter(s=>s.closest('nav')===n&&!excluded(s));if(!sections.length){
        // Empty accounts may still have the home header and its scroll area but no sections.
        if(!/^(首页|home)$/i.test(n.getAttribute('aria-label')||''))continue;
        const scrollAreas=[...n.querySelectorAll('div')].filter(el=>el.closest('nav')===n &&
          (el.className?.includes?.('threadScroller') || el.style.overflow==='auto' || el.style.overflowY==='auto') && !excluded(el));
        if(scrollAreas.length===1){
          const scroller=scrollAreas[0];let w=scroller;
          while(w.parentElement!==n)w=w.parentElement;
          if(w.previousElementSibling)hits.push({n,w,scroller,sections});
        }
        continue;
      }
      let w=sections[0],scroller;
      while(w && w!==n){
        if(['scroll','auto'].includes(getComputedStyle(w).overflowY))scroller=w;
        if(w.parentElement===n)break;
        w=w.parentElement;
      }
      if(scroller && w.previousElementSibling && sections.every(s=>scroller.contains(s)))hits.push({n,w,scroller,sections});
    }
    return hits.length===1?hits[0]:null;
  }
  function sectionType(s){
    const heading=s.getAttribute('data-app-action-sidebar-section-heading');
    if(/^projects?$/i.test(heading))return 'projects';
    if(/^recents?$/i.test(heading))return 'recent';
    const title=s.firstElementChild?.firstElementChild;
    const text=(title?.classList.contains('group/nav-section-title')?title:s).textContent.trim();
    if(/^(项目|Projects?\b)/i.test(text))return 'projects';
    if(/^(最近|Recents?\b)/i.test(text))return 'recent';
    return '';
  }
  function parsePath(path){
    const match=path?.match(/^\/(?:g\/g-p-[\w-]+\/)?c\/([\da-f-]+)\/?$/i);
    return match&&uuid.test(match[1])?match[1]:null;
  }
  function displayNativeTitle(link,oldTitle,title){
    const label=link.querySelector('[data-marquee-content]')??link;
    const texts=document.createTreeWalker(label,NodeFilter.SHOW_TEXT);
    for(let node=texts.nextNode();node;node=texts.nextNode()){
      if(node.data.trim()!==oldTitle)continue;
      node.data=title;
      break;
    }
    for(const attribute of ['aria-label','title']){
      if(link.getAttribute(attribute)===oldTitle)link.setAttribute(attribute,title);
    }
  }
  function observeChats(sections){
    const recent=[], fresh=new Map(),editing=new Map();
    for(const [id,item] of projected){
      if(item.isConnected&&known.has(id)&&item.querySelector(inlineEditor))editing.set(item,id);
    }
    const selector=editing.size?'a[href*="/c/"],[data-cgo-native-at]':'a[href*="/c/"]';
    for(const s of sections){
      const isRecent=sectionType(s)==='recent';
      for(const node of s.querySelectorAll(selector)){
        // The native editor temporarily replaces the link, but keeps its place in the list.
        const editingId=editing.get(node);
        if(editingId){
          fresh.set(editingId,known.get(editingId));if(isRecent)recent.push(editingId);
          continue;
        }
        if(!(node instanceof HTMLAnchorElement)||node.closest('[data-cgo-chat-copy],[data-cgo-marker]')||
           (editing.size&&editing.has(node.closest('[data-cgo-native-at]'))))continue;
        const id=parsePath(node.pathname);
        let title=(node.getAttribute('aria-label')||node.textContent).trim();
        if(!id||!title||node.origin!==location.origin)continue;
        const edit=titleEdits.get(id);
        if(edit && title!==edit.title){
          if(title===edit.original || title===known.get(id)?.title){
            displayNativeTitle(node,title,edit.title);title=edit.title;
          }else if(known.has(id)){
            // A later native edit changed this row again.
            titleEdits.delete(id);
          }
        }
        fresh.set(id,{id,title,path:node.pathname.replace(/\/$/,'')});if(isRecent)recent.push(id);
      }
    }
    let changed=false;
    for(const [id,c] of fresh){
      const prev=known.get(id);
      if(prev?.title!==c.title || prev?.path!==c.path){known.set(id,c);changed=true;}
    }
    if(renderedIds.size!==fresh.size || [...fresh.keys()].some(id=>!renderedIds.has(id)))changed=true;
    renderedIds=new Set(fresh.keys());
    if(recent.join()!==order.join()){order=recent;changed=true;}
    if(changed){dataVersion++;scheduleMetadata();}
  }
  function record(id){
    const saved=tree?.chats[id]??tree?.catalog?.[id], catalog=tree?.catalog?.[id], net=indexed.get(id), dom=known.get(id);
    const path=projectEdits.get(id)?.path ?? dom?.path ?? (net?.project?'/g/'+net.project+'/c/'+id:saved?.path??'/c/'+id);
    const first=firstTurns.get(id);
    const title=titleEdits.get(id)?.title ?? (renderedIds.has(id)?dom.title:net?.title??dom?.title??saved?.title)??first?.title;
    const state=archiveStates.get(id);
    const savedAt=saved?.archiveAt??0,catalogAt=catalog?.archiveAt??0;
    const cachedArchive=savedAt===catalogAt?(saved?.archived || catalog?.archived || net?.archived):
      (savedAt>catalogAt?saved?.archived:catalog?.archived);
    const fresh=state && state.at>=Math.max(savedAt,catalogAt);
    const archived=fresh?state.archived:cachedArchive;
    const missing=!first && tree?.activeCatalogAt && !saved && !renderedIds.has(id) && !feed?.rank.has(id) && !feed?.updates.has(id);
    const unlisted=!first && (saved?.unlisted || missing) && !(state && !state.archived &&
      state.at>=(saved?.archiveAt??tree?.activeCatalogAt??0));
    return {id,title,path,unlisted,updated:net?.updated??saved?.updated??catalog?.updated??first?.at,archived,availability:saved?.availability,...overrides.get(id)};
  }
  function scheduleMetadata(){
    clearTimeout(metadataTimer);
    metadataTimer=setTimeout(async()=>{
      if(!tree||!key)return;
      const items=Object.values(tree.chats).map(c=>record(c.id)).filter(c=>['title','path','updated','availability'].some(k=>c[k]!=null&&c[k]!==tree.chats[c.id][k]));
      if(items.length)await write({kind:'metadata',items});
    },350);
  }
  async function sessionInfo(){
    let response,session;
    try{
      response=await fetch('/api/auth/session',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(9000)});
      if(!response.ok)throw Error('无法核实登录状态');
      session=await response.json();
    }catch(error){reportHostCompatibility('SESSION_REQUEST',response?.status);throw error}
    const user=session?.user?.id, workspace=accountHint||session?.account?.id;
    if(typeof user!=='string'||!user||typeof workspace!=='string'||!workspace){
      reportHostCompatibility('SESSION_FORMAT');
      throw Error('尚未识别账号和工作区，请刷新后重试');
    }
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([user,workspace])));
    return {key:'cgo:v1:'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''),workspace,token:session.accessToken};
  }
  async function identity(){return (await sessionInfo()).key}
  async function apiSession(session){
    const current=session??await sessionInfo(),version=epoch;
    if(!current.token||current.key!==key){
      if(!current.token)reportHostCompatibility('SESSION_TOKEN');
      throw Error('当前工作区验证失败，请刷新后重试');
    }
    return async(path,method='GET',payload)=>{
      const batchRead=method==='POST' && path==='/backend-api/conversations/batch' && payload?.include_full_history===false;
      if(version!==epoch || key!==current.key || (method!=='GET' && !batchRead && await identity()!==current.key))throw Error('工作区已切换');
      const code=batchRead?'MEMBERS_REQUEST':method!=='GET'?'ARCHIVE_REQUEST':
        path.startsWith('/backend-api/gizmos/')?'PROJECT_REQUEST':'HISTORY_REQUEST';
      let response;
      try{
        response=await fetch(path,{method,credentials:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000),
          headers:{Authorization:'Bearer '+current.token,'ChatGPT-Account-Id':current.workspace,...(payload?{'Content-Type':'application/json'}:{})},
          ...(payload?{body:JSON.stringify(payload)}:{})});
        if(version!==epoch||key!==current.key)throw Error('工作区已切换');
        if(!response.ok)throw Error(response.status===429?'官网请求过于频繁，请稍后重试':'官网请求失败（'+response.status+'）');
        if(method==='GET'||batchRead)return await response.json();
        if(response.status!==204 && response.headers.get('content-type')?.includes('application/json')){
          const result=await response.json();
          if(result?.success===false || result?.error)throw Error('官网未确认操作成功');
        }
        return null;
      }catch(error){
        if(version===epoch&&key===current.key)reportHostCompatibility(code,response?.status);
        throw error;
      }
    };
  }
  function resetScope(){
    firstTurns.clear();
    includeOtherSidebarSpaces=true;
    exitSelection();endFolderMotion();
    if(shell)cleanNative(shell);folderHost.replaceChildren();extraHost.replaceChildren();extraRows.replaceChildren();
    catalogGroups=null;branches.clear();chatNodes.clear();markers.clear();slots.clear();mountLimit=50;geometryCache=null;nativeDirty=true;
    rootCheck={done:new Set(),pending:new Set(),running:false};
    feed=null;epoch++;catalogStatus='';serverOrder=[];overrides.clear();archiveStates.clear();titleEdits.clear();projectEdits.clear();
    syncing=false;key='';tree=null;identityJob=null;known.clear();indexed.clear();indexSeen.clear();renderedIds.clear();order=[];collapsed.clear();pendingFolds.clear();headerEdit=null;dataVersion++;
    note.textContent='';scroll.replaceChildren();layoutKey='';
  }
  function acceptTree(next){
    if(tree && next.revision<=tree.revision)return false;
    const switched=tree && selection && activeOrganizerSpace(tree)?.id!==activeOrganizerSpace(next)?.id;
    tree=next;
    if(switched)exitSelection();
    return true;
  }
  async function loadScope(){
    if(identityJob)return identityJob;
    const version=epoch;
    const job=(async()=>{
      try{
        const session=await sessionInfo(),id=session.key;if(version!==epoch)return;
        if(key && key!==id){resetScope();return loadScope()}
        const result=await chrome.runtime.sendMessage({key:id});if(version!==epoch)return;
        if(!result.tree)throw Error(result.error||'无法打开本地目录');
        key=id;acceptTree(result.tree);
        if(mode==='聊天' && !feed)startFeed(session);
        scopeError='';persistArchive([...archiveStates.values()]);schedule();scheduleMetadata();
      }catch(e){if(version===epoch){key='';tree=null;scopeError=e.message;layoutKey='';schedule();}}
    })();identityJob=job;
    try{await job}finally{if(identityJob===job)identityJob=null}
  }
  function dispatchSuccess(message){
    return !document.dispatchEvent(new CustomEvent('cgo:toast-success',{detail:message,cancelable:true}));
  }
  function successNotice(message){
    if(tabDock.element.getClientRects().length){tabInterface.notify({text:message,tone:'success'});return}
    if(!dispatchSuccess(message)){reportHostCompatibility('TOAST_UNAVAILABLE');note.textContent=message}
  }
  async function moveChat(chat,parent){
    return write({kind:'move',chat,parent},false,true);
  }
  function reorderFolder(op,commit=write){
    const from=folderSpace(tree,op.id);
    const to=op.parent?folderSpace(tree,op.parent):from;
    op.space??=activeOrganizerSpace(tree)?.id;
    if(from===to)return commit(op);
    const target=organizerSpaces(tree).find(s=>s.id===to);
    if(target)confirmation('移至「'+target.name+'」？','这个文件夹及其内容将继承目标目录的工作区归属。','移动',async()=>{
      if(!await commit({...op,from,to}))throw Error(note.textContent||'目录已变更');
    });
  }
  async function write(op,quiet=false,announceMove=false){
    const expected=key,version=epoch;if(!expected)return false;
    if(!op.space&&['projectFolder','emptyFolder','folder','reorder'].includes(op.kind))op.space=activeOrganizerSpace(tree)?.id;
    try {
      if(await identity()!==expected){resetScope();await loadScope();throw Error('工作区已切换，请重新操作')}
      if(version!==epoch)return false;
      const result=await chrome.runtime.sendMessage({key:expected,op});
      if(version!==epoch)return false;
      if(result.error)throw Error(result.error);
      acceptTree(result.tree);
      if(!quiet)note.textContent='';
      if(announceMove && result.changed){
        const path=folderPath(op.parent);
        successNotice(path?'已移至「'+path+'」':'已移出文件夹');
      }
      schedule();return true;
    }catch(e){if(!quiet)note.textContent=e.message;return false}
  }
  document.addEventListener('cgo:index',event=>{
    let data;try{data=JSON.parse(event.detail)}catch{return}
    if(!Array.isArray(data.rows))return;
    if(data.workspace && data.workspace!==accountHint){accountHint=data.workspace;resetScope();if(mode==='聊天')void loadScope();}
    for(const item of data.rows){
      if(!uuid.test(item.id)||typeof item.title!=='string')continue;
      indexSeen.set(item.id,performance.timeOrigin+performance.now());
      if(feed && !feed.records.has(item.id))feed.updates.add(item.id);
      indexed.set(item.id,{...indexed.get(item.id),...item,
        ...(Object.hasOwn(item,'project')?{project:/^g-p-[\w-]+$/.test(item.project)?item.project:null}:{})});
    }
    dataVersion++;schedule();scheduleMetadata();
  });
  // The ordered history alone publishes the root prefix. Folder lookups can
  // complete independently without exposing later root rows ahead of it.
  function startFeed(session){
    const startedAt=Date.now();
    const job={updates:new Set(),records:new Map(),rank:new Map(),attempted:new Set(),offset:0,end:false,
      failed:false,finished:false,started:performance.now(),rootReady:null,firstReady:null,folderReady:null};
    feed=job;delete host.dataset.cgoFirstMs;delete host.dataset.cgoReadyMs;dataVersion++;nativeDirty=true;
    function publish(rows,at,history){
      if(feed!==job)return;
      const fresh=[];
      for(const raw of rows){
        if(!uuid.test(raw?.id)||!raw.title||raw.source==='codex'||raw.is_temporary_chat)continue;
        if(history && !raw.is_archived && !job.rank.has(raw.id))
          job.rank.set(raw.id,{index:job.rank.size,updated:raw.update_time});
        if((job.records.get(raw.id)?.at??0)>at)continue;
        job.records.set(raw.id,{raw,at});
        if((indexSeen.get(raw.id)??0)<=at)indexed.set(raw.id,{id:raw.id,title:raw.title,updated:raw.update_time,
          project:raw.gizmo_id??raw.project_id,archived:raw.is_archived===true});
        if((archiveStates.get(raw.id)?.at??0)<=at && (history||typeof raw.is_archived==='boolean')){
          const state={id:raw.id,archived:raw.is_archived===true,at};
          archiveStates.set(raw.id,state);fresh.push(state);
        }
      }
      persistArchive(fresh);scheduleMetadata();dataVersion++;nativeDirty=true;schedule();
    }
    function tierIds(tier){
      const folders=new Map(tree.folders.map(f=>[f.id,f])),tiers=new Map();
      const space=activeOrganizerSpace(tree);
      for(const folder of tree.folders){
        let priority=spaceClosed(space)?3:1;
        for(let f=folder;f;f=folders.get(f.parent)){
          if(f.parent===null&&!sidebarRootVisible(f,space.id)){priority=5;break}
          if(pendingFolds.get(f.id)?.closed??f.collapsed)priority=3;
        }
        tiers.set(folder.id,priority);
      }
      return Object.values(tree.chats).filter(c=>tiers.get(c.parent)<=tier &&
        !job.records.has(c.id)&&!job.attempted.has(c.id)).sort((a,b)=>tiers.get(a.parent)-tiers.get(b.parent)).slice(0,10).map(c=>c.id);
    }
    async function load(){
      try{
        const request=await apiSession(session);
        async function members(tier){
          while(feed===job){
            const ids=tierIds(tier);if(!ids.length)return;
            ids.forEach(id=>job.attempted.add(id));
            const at=performance.timeOrigin+performance.now();
            try{
              const rows=await request('/backend-api/conversations/batch','POST',{conversation_ids:ids,include_full_history:false});
              if(!Array.isArray(rows)||rows.some(row=>!uuid.test(row?.id)))
                throw incompatibleCatalog('MEMBERS_FORMAT','成员目录格式已变化');
              publish(rows.filter(r=>ids.includes(r.id)),at,false);
            }catch{job.memberError=true;return}
          }
        }
        async function history(goal){
          let roots=0;
          while(feed===job && !job.end && roots<goal){
            const at=performance.timeOrigin+performance.now();
            const page=await request('/backend-api/conversations?'+new URLSearchParams({
              offset:job.offset,limit:100,order:'updated',is_archived:false,hide_snorlax:false}));
            if(feed!==job)return;
            if(!Array.isArray(page?.items)||!confirmHostChatRecords(page.items))
              throw incompatibleCatalog('HISTORY_FORMAT','聊天目录格式已变化，已保留原缓存');
            if(!page.items.length){job.end=true;job.firstReady??=performance.now()-job.started;break}
            if(job.offset>0 && job.lastPage===page.items[0].id)throw incompatibleCatalog('HISTORY_PAGING','官网重复返回同一页');
            job.lastPage=page.items[0].id;job.offset+=page.items.length;
            publish(page.items,at,true);
            roots=0;for(const id of job.rank.keys())if(!tree.chats[id]?.parent)roots++;
            if(roots>=50 && job.firstReady===null)job.firstReady=performance.now()-job.started;
            if(roots>=100 && job.rootReady===null)job.rootReady=performance.now()-job.started;
          }
        }
        job.promote=()=>{
          if(!job.finished&&!job.promotion)job.promotion=members(1).finally(()=>{job.promotion=null});
        };
        const [result]=await Promise.allSettled([history(100),members(1).then(()=>{job.folderReady=performance.now()-job.started})]);
        if(result.status==='rejected')throw result.reason;
        if(feed!==job)return;
        job.rootReady??=performance.now()-job.started;
        const [tail]=await Promise.allSettled([history(Infinity),members(3)]);
        if(tail.status==='rejected')throw tail.reason;
        if(feed!==job)return;
        await members(5);await job.promotion;
        if(feed!==job||job.memberError)return;
        const items=[];
        for(const [id,{raw,at}] of job.records){
          const c=record(id);if(c.archived||!c.title)continue;
          const rank=job.rank.get(id);
          if(rank){c.recentRank=rank.index;c.rankedAt=rank.updated}
          items.push({...c,archiveAt:at,unlisted:false});
        }
        await write({kind:'catalog',items,startedAt},true);
      }catch{
        if(feed===job)job.failed=true;
      }finally{
        if(feed===job){job.finished=true;nativeDirty=true;dataVersion++;schedule()}
      }
    }
    void load();
  }
  function menuRecord(id){
    const entry=feed?.records.get(id);
    if(!entry)return;
    const current=record(id),raw=entry.raw;
    if((archiveStates.get(id)?.at??0)>entry.at && !!current.archived!==!!raw.is_archived)return;
    if(current.updated!==raw.update_time || current.title!==raw.title)return;
    if(projectEdits.has(id)){
      const project=raw.gizmo_id??raw.project_id;
      if(current.path!==(project?'/g/'+project:'')+'/c/'+id)return;
    }
    return raw;
  }
  function orderedFeed(){return feed && !(feed.failed && !feed.rank.size)}
  function rootKnown(id){
    return firstTurns.has(id)||!orderedFeed() || feed.rank.has(id) || (feed.end && (feed.records.has(id)||feed.updates.has(id)));
  }
  function displayParent(id){
    const filed=tree?.chats[id];
    if(filed)return filed.parent;
    const pending=firstTurns.get(id)?.parent??(draftFolder?.sent&&draftFolder.expected===id?draftFolder.folder:null);
    return pending&&tree?.folders.some(f=>f.id===pending)?pending:null;
  }
  // A cached root row may have been archived elsewhere since the last catalog sync.
  // Check only the candidate render batch, once per workspace/page, before mounting it.
  async function checkRootBatch(){
    const job=rootCheck;
    if(job.running||!job.pending.size)return;
    job.running=true;
    const ids=[...job.pending];job.pending.clear();
    let start=0;
    function finish(ids){
      for(const id of ids){job.done.add(id);job.pending.delete(id)}
      dataVersion++;nativeDirty=true;schedule();
    }
    try{
      const request=await apiSession();
      for(;start<ids.length;start+=10){
        if(job!==rootCheck || mode!=='聊天')return;
        const batch=ids.slice(start,start+10),at=performance.timeOrigin+performance.now();
        const records=await request('/backend-api/conversations/batch','POST',{conversation_ids:batch,include_full_history:false});
        if(job!==rootCheck)return;
        if(!Array.isArray(records)||records.some(row=>!uuid.test(row?.id)))
          throw incompatibleCatalog('MEMBERS_FORMAT','目录状态未知');
        const fresh=[];
        for(const c of records){
          if(!batch.includes(c?.id) || typeof c.is_archived!=='boolean' || (archiveStates.get(c.id)?.at??0)>at)continue;
          const state={id:c.id,archived:c.is_archived,at};
          archiveStates.set(c.id,state);fresh.push(state);
        }
        persistArchive(fresh);finish(batch);
      }
    }catch{
      // A failed read cannot establish that a conversation is archived.
      if(job===rootCheck)finish(ids.slice(start));
    }finally{
      if(job===rootCheck){job.running=false;layoutKey='';schedule()}
    }
  }
  function persistArchive(items){
    const updates=items.filter(s=>[tree?.chats[s.id],tree?.catalog?.[s.id]].some(c=>c && (c.archiveAt??0)<=s.at &&
      (!!c.archived!==s.archived || (c.unlisted && !s.archived))));
    if(key && updates.length)void write({kind:'archiveStates',items:updates},true);
  }
  document.addEventListener('cgo:archive',event=>{
    let data;try{data=JSON.parse(event.detail)}catch{return}
    if(!Array.isArray(data.items))return;
    if(data.workspace && data.workspace!==accountHint){accountHint=data.workspace;resetScope()}
    const updates=data.items.filter(s=>uuid.test(s.id)&&Number.isFinite(s.at)&&typeof s.archived==='boolean'&&s.at>=(archiveStates.get(s.id)?.at??0));
    if(!updates.length)return;
    for(const s of updates)archiveStates.set(s.id,s);
    dataVersion++;nativeDirty=true;schedule();
    if(!tree)void loadScope();else persistArchive(updates);
  });
  document.addEventListener('cgo:availability',event=>{
    let data;try{data=JSON.parse(event.detail)}catch{return}
    if(!uuid.test(data.id)||data.workspace!==accountHint||!['deleted','available','unavailable'].includes(data.status))return;
    if(record(data.id).availability==='deleted')return;
    localChange(data.id,{availability:data.status});
  });
  function recordEdit(id,patch,at){
    indexed.set(id,{...indexed.get(id),id,...patch});
    const entry=feed?.records.get(id);
    if(entry && entry.at<=at){
      const raw={...entry.raw};
      if('title' in patch)raw.title=patch.title;
      if('project' in patch)raw.gizmo_id=raw.project_id=patch.project;
      feed.records.set(id,{raw,at});
    }
    dataVersion++;nativeDirty=true;schedule();scheduleMetadata();
    if(tree?.catalog?.[id]&&!tree.chats[id])void write({kind:'metadata',items:[record(id)]},true);
  }
  function syncTitle(id,title,at,original){
    const previous=titleEdits.get(id);
    if(typeof title!=='string'||!title.trim()||!Number.isFinite(at)||at<(previous?.at??0))return;
    const before=record(id).title;
    titleEdits.set(id,{title,at,original:known.get(id)?.title??previous?.original??original??before});
    if(title!==before)recordEdit(id,{title},at);
  }
  document.addEventListener('cgo:title',event=>{
    let data;try{data=JSON.parse(event.detail)}catch{return}
    const {id,title,at}=data;
    if(data.workspace===accountHint&&uuid.test(id))syncTitle(id,title,at);
  });
  function syncProject(id,project,at){
    if((project!==null && !/^g-p-[\w-]+$/.test(project))||!Number.isFinite(at)||
       at<(projectEdits.get(id)?.at??0))return;
    const path=(project?'/g/'+project:'')+'/c/'+id;
    const previous=record(id).path;
    projectEdits.set(id,{path,at});
    if(path!==previous)recordEdit(id,{project},at);
  }
  document.addEventListener('cgo:project',event=>{
    let data;try{data=JSON.parse(event.detail)}catch{return}
    const {id,project,at}=data;
    if(data.workspace===accountHint&&uuid.test(id))syncProject(id,project,at);
  });
  const pageHeader='[data-app-shell-main-titlebar] [data-app-shell-page-header]';
  let watchedHeader, watchedPath, headerEdit;
  const titleWatcher=new MutationObserver(readHeaderTitle);
  function watchHeader(){
    const path=location.pathname.replace(/\/$/,''), id=parsePath(path);
    if(path!==watchedPath){
      if(id && parsePath(watchedPath)===id)syncProject(id,path.split('/')[1]==='g'?path.split('/')[2]:null,performance.timeOrigin+performance.now());
      watchedPath=path;headerEdit=null;
    }
    const header=id?document.querySelector(pageHeader):null;
    if(header===watchedHeader)return;
    titleWatcher.disconnect();watchedHeader=header;
    if(header){titleWatcher.observe(header,{childList:true,subtree:true,characterData:true});readHeaderTitle()}
  }
  function readHeaderTitle(){
    const id=parsePath(location.pathname);
    if(!id||id!==parsePath(watchedPath)||!watchedHeader?.isConnected)return;
    const editor=watchedHeader.querySelector('input[data-inline-rename-input]');
    if(editor){
      if(headerEdit?.editor!==editor)headerEdit={editor,title:editor.value.trim()};
      return;
    }
    if(!headerEdit)return;
    const title=watchedHeader.querySelector('.text-conversation-title')?.textContent.trim();
    if(title && title!==headerEdit.title){
      const previous=headerEdit.title;
      headerEdit.title=title;
      syncTitle(id,title,performance.timeOrigin+performance.now(),previous);
    }
  }
  document.addEventListener('cgo:native-row-editor-end',schedule);
  document.dispatchEvent(new Event('cgo:read-index'));
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&changes.autoHideTabBar)tabDock.setAutoHide(changes.autoHideTabBar.newValue===true);
    if(area==='local' && changes.showArchivedInFolders){
      showArchivedInFolders=changes.showArchivedInFolders.newValue===true;
      dataVersion++;schedule();
    }
    const value=changes[key]?.newValue;
    if(area==='local'&&value&&acceptTree(value))schedule();
  });
  window.addEventListener('focus',()=>{if(mode==='聊天')void loadScope();});
  for(const label of views){
    const tab=element('button');tab.type='button';tab.textContent=label;tab.dataset.view=label;
    tab.setAttribute('role','tab');tabs.append(tab);
  }
  tabs.setAttribute('role','tablist');
  const tabInterface=createSidebarTabMenu(tabs,{
    activeView:mode,readingArea:()=>document.querySelector('main'),tabDock,
    itemsFor(view){
      return view==='聊天'?[
        {label:selection?.kind==='mode'?'退出多选模式':'开启多选模式',run:()=>{
          if(selection?.kind==='mode')exitSelection();
          else{exitSelection();beginSelection('mode')}
        }},
        {label:'文件夹显示与隐藏',run:({tab,signal})=>features.openVisibility(tab,signal)}
      ]:[];
    },
    onSelect(label){
      if(label!==mode)exitSelection();
      if(nativeScroller)offsets.set(mode,nativeScroller.scrollTop);
      restoreScroll=true;nativeDirty=true;
      if(label!==mode)void chrome.storage.local.set({lastView:label});
      if(label==='聊天' && mode!=='聊天')enteredChatAt=performance.now();
      if(label==='聊天' && (feed?.failed||feed?.memberError))feed=null;
      mode=label;sessionStorage.setItem('cgo.sidebar.view.v1',label);note.textContent='';layoutKey='';if(mode==='聊天')void loadScope();schedule();
    }
  });
  let lastWrapper,lastNativeTree;
  function reconcile(){
    frame=0;
    manager.draw();watchHeader();
    const hit=!nativeDirty && cachedHit?.w.isConnected && lastPath===location.pathname ? cachedHit : find();
    cachedHit=hit;
    features.mountRail(shell);
    if(!hit){
      sidebarCheck??=setTimeout(()=>{sidebarCheck=undefined;if(!cachedHit)checkMissingSidebar()},6000);
      showEmpty();
      // A peek panel becomes inert when the pointer enters our top-layer
      // popover. The home rail is still active and owns that popover.
      if(homeRailActive(shell))features.mount(shell,false);else {exitSelection();features.deactivate()}
      layoutKey='';
      if(picker.matches(':popover-open'))picker.hidePopover();
      if(popup.matches(':popover-open')&&!popup.closest('#cgo-space-manager'))popup.hidePopover();
      if(dialog.open&&!manager.isOpen())dialog.close();
      if(location.pathname!=='/' && !parsePath(location.pathname))stopDraft();
      nativeDirty=true;nativeScroller?.removeAttribute('data-cgo-single-section');nativeScroller?.removeAttribute('data-cgo-chat-sections');
      cleanNative(shell);folderHost.remove();extraHost.remove();
      if(wrapper)wrapper.removeAttribute('data-cgo-hidden');
      for(const s of shell?.querySelectorAll('section[data-cgo-hidden],section[data-cgo-project],section[data-cgo-loading]')??[]){
        s.removeAttribute('data-cgo-hidden');s.removeAttribute('data-cgo-project');s.removeAttribute('data-cgo-loading');
      }
      tabInterface.closeMenu();tabDock.reset();host.remove();tabInterface.refresh();return;
    }
    clearTimeout(sidebarCheck);sidebarCheck=undefined;
    features.mount(shell);
    wrapper=hit.w;
    if(wrapper.nextElementSibling!==host)wrapper.after(host);
    tabInterface.refresh();checkHostCompatibility();
    const scan=nativeDirty||lastPath!==location.pathname||wrapper!==lastWrapper;
    nativeDirty=false;lastPath=location.pathname;lastWrapper=wrapper;
    if(scan)observeChats(hit.sections);
    const project=hit.sections.find(s=>sectionType(s)==='projects');
    if(scan && !project && hit.sections.some(s=>s.querySelector('[data-app-action-sidebar-project-row]')))
      reportHostCompatibility('SIDEBAR_PROJECTS');
    recentSection=hit.sections.find(s=>sectionType(s)==='recent');
    if(nativeScroller!==hit.scroller){nativeScroller?.removeAttribute('data-cgo-single-section');nativeScroller?.removeAttribute('data-cgo-chat-sections');pageRoot(hit.scroller);geometryCache=null}
    nativeScroller=hit.scroller;nativeScroller.toggleAttribute('data-cgo-single-section',mode==='项目');
    nativeScroller.toggleAttribute('data-cgo-chat-sections',mode==='聊天');
    for(const section of hit.sections){
      if(mode!=='聊天')section.removeAttribute('data-cgo-loading');
      const hide = mode==='项目' && section!==project ||
        mode==='聊天' && section!==recentSection;
      section.toggleAttribute('data-cgo-hidden',Boolean(hide));
    }
    if(restoreScroll && (mode!=='聊天'||tree)){
      restoreScroll=false;const targetMode=mode;
      requestAnimationFrame(()=>{if(mode===targetMode&&nativeScroller)nativeScroller.scrollTop=offsets.get(mode)||0});
    }
    const busy=hit.n.matches('[aria-busy=true]') || [...hit.n.querySelectorAll('[aria-busy=true]:not(button),[role=progressbar],.animate-pulse')].some(el=>el.getClientRects().length);
    if(mode!=='聊天'){
      const sections=mode==='项目'?(project?[project]:[]):hit.sections;
      const occupied=sections.some(s=>s.querySelector('[data-app-action-sidebar-project-row],a[href*="/c/"]:not([data-cgo-root-host] a)') ||
        s.getAttribute('data-app-action-sidebar-section-collapsed')==='true');
      const nativeHint=nativeEmptyText(sections) || (!hit.sections.length && nativeEmptyText([hit.scroller]));
      showEmpty(busy||occupied||nativeHint?'':mode==='项目'?'暂无项目':'暂无聊天或项目',hit.scroller);
      layoutKey='';folderHost.remove();extraHost.remove();cleanNative(shell);originals.clear();return;
    }
    const around=recentSection||hit.sections[0];
    if(around){if(around.previousElementSibling!==folderHost)around.before(folderHost)}
    else if(folderHost.parentElement!==hit.scroller)hit.scroller.prepend(folderHost);
    const list=recentSection?.querySelector('[role=list]');
    const closed=recentSection?.getAttribute('data-app-action-sidebar-section-collapsed')==='true';
    if(closed!==recentClosed){recentClosed=closed;layoutKey=''}
    const nextList=list??null;
    if(rootList!==nextList){releaseRootList();rootList=nextList;layoutKey=''}
    if(rootList){
      rootList.setAttribute('data-cgo-root-list','');
      extraRows.style.display='contents';
      if(extraHost.parentElement!==rootList)rootList.append(extraHost);
    }else if(recentSection){
      // The native collapse can unmount its content. Do not mount children outside that boundary.
      extraHost.remove();
    }else{
      extraRows.style.removeProperty('display');
      const anchor=around||folderHost;
      if(anchor.nextElementSibling!==extraHost)anchor.after(extraHost);
    }
    const template=recentSection?.querySelector('a[href*="/c/"] span') ?? hit.n;
    const computed=getComputedStyle(template);
    for(const el of [host,folderHost,extraHost]){
      el.style.fontFamily=computed.fontFamily;el.style.fontSize=computed.fontSize;
      el.style.lineHeight=computed.lineHeight;el.style.fontWeight=computed.fontWeight;el.style.color=computed.color;
    }
    if(!tree){if(recentSection)recentSection.setAttribute('data-cgo-loading','');showEmpty();cleanNative(shell);scroll.replaceChildren();extraRows.replaceChildren();note.textContent=scopeError||'正在识别工作区…';return}
    recentSection?.removeAttribute('data-cgo-loading');
    if(!feed&&!identityJob)void loadScope();
    rootList?.toggleAttribute('data-cgo-stream',Boolean(orderedFeed()));
    if(scan||layoutKey===''||lastNativeTree!==tree){syncNativeRows();positionRows();lastNativeTree=tree;}
    if(!dragItem && !folderRoot.querySelector('input') && !extraRoot.querySelector('input') &&
       !shell.querySelector('[data-cgo-editor]') && !shell.querySelector('[data-cgo-native-row]')?.querySelector(inlineEditor))render();
    if(selection)paintSelection();
    const groups=groupedCatalog();
    const hasItems=groups.chats.get(null)?.length || groups.folders.get(null)?.length;
    const source=recentSection?[recentSection]:[hit.scroller];
    showEmpty(hasItems||busy||syncing||(feed&&!feed.finished)||nativeEmptyText(source)?'':'暂无可显示的聊天',hit.scroller);
  }
  const projected=new Map();
  function restorePlacement(item){
    item.removeAttribute('data-cgo-fold-hidden');item.removeAttribute('data-cgo-fold-parked');item.removeAttribute('data-cgo-native-at');for(const prop of ['--cgo-top','--cgo-left','--cgo-width'])item.style.removeProperty(prop);
  }
  function placeOriginals(){
    const clips=new Set();
    for(const [id,item] of projected){
      if(!item.isConnected||!markers.get(id)){
        // Remove a collapsed row from the native list before measuring the others.
        const status=record(id);
        item.toggleAttribute('data-cgo-saved',!!displayParent(id) || !!status.archived || status.availability==='deleted');
        restorePlacement(item);projected.delete(id);continue;
      }
      for(let n=item.parentElement;n&&n!==nativeScroller;n=n.parentElement)clips.add(n);
    }
    for(const n of shell?.querySelectorAll('[data-cgo-unclip]')??[])if(!clips.has(n))n.removeAttribute('data-cgo-unclip');
    for(const n of clips)n.setAttribute('data-cgo-unclip','');
    positionRows();
  }
  function positionRows(){
    geometryCache=null;
    if(folderMotion)return;
    const changes=[];
    for(const [id,item] of projected){
      const marker=markers.get(id);
      if(!marker||!item.isConnected)continue;
      const goal=marker.getBoundingClientRect(),at=item.getBoundingClientRect();
      if(!goal.width){item.setAttribute('data-cgo-fold-hidden','');continue}
      item.removeAttribute('data-cgo-fold-hidden');
      const scale=goal.width/(parseFloat(getComputedStyle(marker).width)||goal.width);
      for(const [prop,diff] of [['--cgo-left',goal.left-at.left],['--cgo-top',goal.top-at.top]]){
        if(Math.abs(diff)>.5)changes.push([item,prop,(parseFloat(item.style.getPropertyValue(prop))||0)+diff/scale]);
      }
      if(Math.abs(goal.width-at.width)>.5)changes.push([item,'--cgo-width',goal.width/scale]);
    }
    for(const [item,prop,value] of changes)item.style.setProperty(prop,value+'px');
  }
  const rowResize=new ResizeObserver(()=>positionRows());
  rowResize.observe(folderHost);rowResize.observe(extraHost);
  function releaseRootList(){
    if(!rootList)return;
    rootList.removeAttribute('data-cgo-root-list');rootList.removeAttribute('data-cgo-stream');
    rootList.removeAttribute('data-cgo-root-ready');rootList.removeAttribute('data-cgo-root-end');
    for(const item of rootList.children){item.style.removeProperty('--cgo-root-order');item.removeAttribute('data-cgo-root-visible')}
    rootList=null;
  }
  function cleanNative(area){
    releaseRootList();
    endFolderMotion();
    for(const item of projected.values())restorePlacement(item);
    projected.clear();
    for(const el of area?.querySelectorAll('[data-cgo-unclip]')??[])el.removeAttribute('data-cgo-unclip');
    if(!area)return;
    for(const el of area.querySelectorAll('[data-cgo-create],[data-cgo-editor]'))el.remove();
    for(const attr of ['data-cgo-saved','data-cgo-pin','data-cgo-chat']){
      for(const el of area.querySelectorAll('['+attr+']'))el.removeAttribute(attr);
    }
  }
  function syncNativeRows(){
    const next=new Map();
    for(const a of recentSection?.querySelectorAll('a[href*="/c/"]')??[]){
      const id=parsePath(a.pathname), row=a.closest('[role="group"]'),item=a.closest('[role="listitem"]');
      if(!id||!row||!item||a.closest('[data-cgo-chat-copy]'))continue;
      next.set(id,a);row.dataset.cgoChat=id;
      const status=record(id);
      item.toggleAttribute('data-cgo-saved',!item.hasAttribute('data-cgo-native-at') && (!!displayParent(id) || !rootKnown(id) || status.archived===true || status.unlisted || status.deleted===true || status.availability==='deleted'));
      const pin=row.querySelector('button[aria-label="置顶聊天"],button[aria-label="取消置顶聊天"],button[aria-label="Pin chat"],button[aria-label="Unpin chat"]');
      if(!pin)continue;
      pin.setAttribute('data-cgo-pin','');
      if(row.querySelector('[data-cgo-create]'))continue;
      const add=action('新建文件夹','folderPlus',event=>{
        event.preventDefault();event.stopPropagation();
        const chat=record(row.dataset.cgoChat),parent=tree.chats[chat.id]?.parent??null;
        createFolderForChat(chat,parent);
      });
      add.dataset.cgoCreate='';add.className=pin.className;
      for(const attr of ['data-color','data-variant','data-uniform','data-size'])if(pin.hasAttribute(attr))add.setAttribute(attr,pin.getAttribute(attr));
      pin.before(add);
    }
    for(const [id,item] of projected){
      if(!next.has(id)&&item.isConnected&&item.querySelector(inlineEditor)&&originals.has(id))next.set(id,originals.get(id));
    }
    if(next.size!==originals.size||[...next].some(([id,a])=>originals.get(id)!==a))layoutKey='';
    originals.clear();for(const [id,a] of next)originals.set(id,a);
  }
  const composerSelector='#prompt-textarea,form [contenteditable=true][role=textbox]';
  function currentComposer(){
    return [...document.querySelectorAll(composerSelector)].find(e=>e.getBoundingClientRect().width>0);
  }
  const pendingKey='cgo.pending-first-turn.v1';
  const turnMarker='[data-conversation-role="user"],[data-message-author-role="user"],[data-conversation-role="assistant"],[data-message-author-role="assistant"]';
  let draftFolder=null;
  let sendWatch,composerCheck,replyCheck;
  function stopDraft(){
    clearTimeout(composerCheck);clearTimeout(replyCheck);replyCheck=undefined;
    sessionStorage.removeItem(pendingKey);picker.hidePopover();draftFolder=null;sendWatch?.disconnect();document.querySelector('[data-cgo-draft-tag]')?.remove();
  }
  let lastBadgeTree,lastBadgeId;
  function folderPath(id){
    const names=[], seen=new Set();
    let current=id;
    while(current && !seen.has(current)){
      const folder=tree?.folders.find(f=>f.id===current);
      if(!folder)break;
      names.unshift(folder.name);
      if(folder.parent===null&&organizerSpaces(tree).length>1){
        const s=organizerSpaces(tree).find(s=>s.id===rootSpace(folder));if(s)names.unshift(s.name);
      }
      seen.add(current);current=folder.parent;
    }
    return names.join(' / ');
  }
  function updateDraftPath(badge){
    const id=draftFolder?.folder;
    if(lastBadgeTree===tree && lastBadgeId===id && badge.title)return;
    const path=folderPath(id) || '选择文件夹';
    // Isolate the path's natural reading order inside the left-ellipsis container.
    badge.querySelector('bdi').textContent=path;
    badge.title=path;badge.setAttribute('aria-label',path);
    lastBadgeTree=tree;lastBadgeId=id;
  }
  function startDraft(f,launchNew=true,resume=null,trackingOnly=false){
    const launch=launchNew&&[...shell.querySelectorAll('nav button')].find(b=>
      !b.closest('section') && /^(新聊天|New chat)$/i.test((b.getAttribute('aria-label')||b.textContent).trim()));
    if(launchNew&&!launch){reportHostCompatibility('COMPOSER_NEW_CHAT');note.textContent='请先在首页侧栏打开新聊天。';return}
    stopDraft();
    const draft={folder:f?.id??null,key,trackingOnly,ready:!!resume||trackingOnly,sent:!!resume,expected:resume?.id,accepted:resume?.accepted===true,
      at:resume?.at??Date.now(),known:new Set(resume?(resume.known??[]):[...known.keys(),...indexed.keys(),...Object.keys(tree?.catalog??{}),...Object.keys(tree?.chats??{})])};
    function persist(){
      if(draft.folder)sessionStorage.setItem(pendingKey,JSON.stringify({folder:draft.folder,key:draft.key,id:draft.expected,
        known:draft.expected?undefined:[...draft.known],at:draft.at,accepted:draft.accepted}));
    }
    draft.persist=persist;if(resume)persist();
    if(launchNew)launch.click();draftFolder=draft;
    function check(){
      if(draftFolder!==draft)return;
      if(draft.key&&!key){
        if(!draft.awaitingScope){
          draft.awaitingScope=true;
          void loadScope().then(()=>{draft.awaitingScope=false;if(key)check()});
        }
        return;
      }
      if(draft.key&&draft.key!==key){stopDraft();return}
      const id=parsePath(location.pathname);
      if(!id && location.pathname==='/'){
        const input=currentComposer(),form=input?.closest('form');
        if(form&&!trackingOnly){
          draft.ready=true;
          const existing=document.querySelector('[data-cgo-draft-tag]');
          if(existing && existing.nextElementSibling!==form)form.before(existing);
          if(!document.querySelector('[data-cgo-draft-tag]')){
            const nativePlus=form.querySelector('button[aria-label="添加文件等内容"],button[aria-label="Add files and more"]');
            const classes=[...(nativePlus?.classList??[])].filter(c=>!['aspect-square','!px-0'].includes(c)).join(' ');
            const badge=button('',classes||'inline-flex items-center gap-1 rounded-full border text-sm hover:bg-secondary-ghost-hover',()=>openPicker(badge));badge.dataset.cgoDraftTag='';badge.setAttribute('aria-haspopup','true');icon(badge,'folder');
            const clip=element('span'),path=element('bdi');path.dir='auto';clip.append(path);badge.append(clip);form.before(badge);
          }
          updateDraftPath(document.querySelector('[data-cgo-draft-tag]'));
        }
      }else if(draft.ready && id){
        if(draft.known.has(id) || (draft.expected && draft.expected!==id)){stopDraft();return}
        // Some tool composers assign the route before starting the send request.
        if(!draft.sent){draft.expected=id;return}
        if(!draft.expected){draft.expected=id;persist();dataVersion++;schedule()}
        const created=draft.accepted||(!draft.request&&(document.querySelector(turnMarker)||renderedIds.has(id)||indexed.has(id)));
        if(!draft.binding && created){
          clearTimeout(replyCheck);
          const parent=draft.folder;
          firstTurns.set(id,{at:draft.at,title:'新聊天',parent});
          dataVersion++;nativeDirty=true;schedule();
          if(!parent){stopDraft();return}
          const chat=record(id);chat.path=location.pathname;chat.archiveAt=draft.at;
          draft.binding=true;
          void write({kind:'move',chat,parent}).then(ok=>{
            if(ok){const entry=firstTurns.get(id);if(entry)entry.parent=null}
            if(draftFolder!==draft)return;
            if(ok)stopDraft();else note.textContent='归属保存失败，刷新后会重试。';
          });
        }else if(!draft.binding && draft.folder && replyCheck===undefined){
          replyCheck=setTimeout(()=>{
            if(draftFolder===draft && !draft.binding && parsePath(location.pathname)===id)
              reportHostCompatibility('COMPOSER_REPLY');
          },30_000);
        }
      }
    }
    draft.check=check;
    sendWatch=new MutationObserver(check);sendWatch.observe(document.body,{childList:true,subtree:true});check();
    if(!draft.ready)composerCheck=setTimeout(()=>{
      if(draftFolder===draft && location.pathname==='/' && !draft.ready)reportHostCompatibility('COMPOSER_INPUT');
    },6000);
  }
  const picker=element('div');picker.popover='auto';picker.dataset.cgoFolderPicker='';document.body.append(picker);
  const expandedPicker=new Set();
  function openPicker(badge){
    if(picker.matches(':popover-open')){picker.hidePopover();return}
    const list=organizerMenuSkin(picker,shell);
    function draw(){
      const pos=picker.scrollTop;list.replaceChildren();
      function level(parent,depth){
        for(const f of parent===null&&tree?orderedRoots(tree):tree?.folders??[]){
          if(f.parent!==parent)continue;
          const open=expandedPicker.has(f.id);
          const row=organizerMenuItem(f.name,open?'opened':'folder',event=>{
            if(open)expandedPicker.delete(f.id);else expandedPicker.add(f.id);
            draw();
            if(event.detail===0)list.querySelector('[data-pick-id="'+f.id+'"]')?.focus({preventScroll:true});
          },icon);
          for(const token of [...row.classList])if(token.startsWith('aria-expanded:') || token.startsWith('data-[state=open]:'))row.classList.remove(token);
          row.setAttribute('role','button');row.setAttribute('aria-expanded',String(open));row.dataset.pickId=f.id;
          row.style.paddingInlineStart='calc(var(--padding-row-x,8px) + '+depth*16+'px)';
          list.append(row);if(open)level(f.id,depth+1);
        }
      }
      level(null,0);if(!list.childElementCount)list.textContent='还没有文件夹';picker.scrollTop=pos;
    }
    draw();picker.showPopover();
    const rect=badge.getBoundingClientRect();picker.style.left=Math.max(4,Math.min(innerWidth-picker.offsetWidth-4,rect.left))+'px';
    picker.style.top=Math.max(4,rect.top-picker.offsetHeight-4)+'px';
  }
  let picking=null;
  function chatArea(hit){
    if(!hit||picker.contains(hit)||shell?.contains(hit)||hit.closest('nav,dialog'))return null;
    const form=currentComposer()?.closest('form');
    const area=form?.closest('main,[role=main]') || form?.closest('#root');
    return area?.contains(hit)?area:null;
  }
  let dropArea=null;
  enableRowDrag(picker,{
    source:target=>target.closest('[data-pick-id]'),start:row=>{picking=row.dataset.pickId},
    hitTest:(x,y)=>document.elementFromPoint(x,y),scroller:hit=>picker.contains(hit)?picker:null,
    hover(hit){const a=chatArea(hit);if(a!==dropArea){dropArea?.removeAttribute('data-cgo-picker-drop');a?.setAttribute('data-cgo-picker-drop','');dropArea=a}},
    drop(hit){if(draftFolder && chatArea(hit) && tree?.folders.some(f=>f.id===picking)){draftFolder.folder=picking;updateDraftPath(document.querySelector('[data-cgo-draft-tag]'));picker.hidePopover();currentComposer()?.focus();}},
    end(){dropArea?.removeAttribute('data-cgo-picker-drop');dropArea=null;picking=null}
  });
  function injectComposerOption(){
    if(location.pathname!=='/'||!host.isConnected)return;
    const lists=document.querySelectorAll('[data-mention-section-id="chatgpt-primary"] [data-mention-section-items]');
    for(const list of lists){
      if(list.querySelector('[data-cgo-menu-entry]'))continue;
      const sample=[...list.querySelectorAll('button')].find(b=>/在项目中工作|Work in a project/i.test(b.textContent)) || list.querySelector('button');
      if(!sample)continue;
      const activate=async event=>{
        event.preventDefault();event.stopImmediatePropagation();
        const plus=document.querySelector('form button[aria-label="添加文件等内容"],form button[aria-label="Add files and more"],form button[aria-expanded=true][aria-haspopup]');
        if(plus)plus.click();
        if(!tree||!key)await loadScope();
        if(!tree||!key||location.pathname!=='/')return;
        if(!draftFolder||draftFolder.trackingOnly)startDraft(null,false);
        const badge=document.querySelector('[data-cgo-draft-tag]');
        // The native suggestion list closes on pointer-down. Open our popover after
        // the corresponding pointer-up so native light-dismiss cannot close it.
        if(badge)requestAnimationFrame(()=>{if(badge.isConnected&&!picker.matches(':popover-open'))openPicker(badge)});
      };
      const item=composerFolderOption(sample);
      item.onclick=activate;
      item.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation()};
      item.onmousedown=e=>{e.preventDefault();e.stopPropagation()};
      item.onpointerup=e=>{if(e.button===0)void activate(e)};
      item.onkeydown=e=>{if(['Enter',' '].includes(e.key))void activate(e)};
      sample.after(item);
    }
  }
  let menuFrame=0;
  const menus=new MutationObserver(records=>{
    if(location.pathname!=='/'||menuFrame||!records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1 && (n.matches('[data-mention-section-items], [data-mention-section-id],button')||n.querySelector('[data-mention-section-items]')))))return;
    menuFrame=requestAnimationFrame(()=>{menuFrame=0;injectComposerOption()});
  });
  menus.observe(document.body,{subtree:true,childList:true});injectComposerOption();
  document.addEventListener('click',event=>{
    const plus=event.target.closest?.('form button[aria-label="添加文件等内容"],form button[aria-label="Add files and more"]');
    if(!plus||location.pathname!=='/'||!host.isConnected)return;
    setTimeout(()=>{
      if(plus.isConnected && plus.getAttribute('aria-expanded')==='true' && location.pathname==='/' &&
         !document.querySelector('[data-cgo-menu-entry]'))reportHostCompatibility('COMPOSER_OPTION');
    },600);
  },true);
  function markSubmit(e){
    if(location.pathname!=='/'||new URLSearchParams(location.search).get('temporary-chat')==='true')return;
    if(e.type==='submit' && e.target.querySelector(composerSelector) ||
       e.type==='click' && e.target.closest('[data-testid="send-button"],#composer-submit-button,form button[type=submit],form button[aria-label*="发送"],form button[aria-label^="Send"]') ||
       e.type==='keydown' && e.key==='Enter' && !e.shiftKey && !e.isComposing && e.target.closest(composerSelector))armFirstTurn();
  }
  function armFirstTurn(){
    if(!draftFolder)startDraft(null,false,null,true);
    if(!draftFolder.sent){draftFolder.ready=true;draftFolder.sent=true;draftFolder.at=Date.now();draftFolder.persist()}
    return draftFolder;
  }
  document.addEventListener('cgo:first-send',e=>{
    const token=Number(e.detail);
    if(!Number.isSafeInteger(token)||token<=0)return;
    if(location.pathname!=='/'){
      const id=parsePath(location.pathname);
      if(!id||!draftFolder?.ready||draftFolder.binding||draftFolder.known.has(id)||
         (draftFolder.expected&&draftFolder.expected!==id))return;
    }
    const draft=armFirstTurn();draft.request=token;draft.accepted=false;
  });
  document.addEventListener('cgo:first-send-result',e=>{
    let result;try{result=JSON.parse(e.detail)}catch{return}
    const draft=draftFolder;
    if(!draft||draft.request!==result.token)return;
    if(result.ok===true){draft.accepted=true;draft.persist();draft.check()}
    else if(!draft.binding){
      draft.sent=false;draft.request=null;draft.expected=null;sessionStorage.removeItem(pendingKey);
      if(!draft.folder)stopDraft();
    }
  });
  for(const event of ['click','submit','keydown'])document.addEventListener(event,markSubmit,true);
  document.addEventListener('click',e=>{
    if(draftFolder&&!draftFolder.binding&&e.target.closest('a[href*="/c/"],#app-shell-sidebar nav button') &&
      !e.target.closest('[data-cgo-folder-row]'))stopDraft();
  },true);
  const dialog=element('dialog');dialog.dataset.cgoNameDialog='';document.body.append(dialog);
  function naming(initial,submit,creating,object="文件夹"){
    if(dialog.open)return;
    const scope=key;
    const form=element('form'),heading=element('h2'),field=element('input'),error=element('p'),buttons=element('div');
    heading.textContent=(creating?'新建':'重命名')+object;heading.id='cgo-name-title';dialog.setAttribute('aria-labelledby',heading.id);
    field.setAttribute('aria-label',object+'名称');field.value=initial;
    const cancel=button('取消','',()=>dialog.close());
    const save=element('button');save.textContent=creating?'创建':'保存';save.type='submit';error.setAttribute('role','alert');
    buttons.append(cancel,save);form.append(heading,field,error,buttons);dialog.replaceChildren(form);
    form.onsubmit=async e=>{
      e.preventDefault();if(!e.isTrusted||save.disabled||!field.value.trim())return;
      if(scope!==key){dialog.close();return}
      save.disabled=true;const ok=await submit(field.value.trim());save.disabled=false;
      if(ok)dialog.close();else{error.textContent=note.textContent;field.focus();}
    };
    organizeDialog(dialog,form,heading,field,buttons,save,cancel);dialog.showModal();field.focus();field.select();
  }
  const popup=element('div');popup.popover='auto';popup.dataset.cgoFolderMenu='';document.body.append(popup);
  function openMenu(anchor,items){
    const container=anchor.closest('dialog')??document.body;
    if(popup.parentElement!==container)container.append(popup);
    const list=organizerMenuSkin(popup,shell);list.setAttribute('role','menu');list.setAttribute('focusgroup','block');
    for(const [label,symbol,fn,current,disabled] of items){
      const item=organizerMenuItem(label,symbol,e=>{
        if(!e.isTrusted)return;popup.hidePopover();void fn();
      },icon);
      if(current)item.setAttribute('aria-current','true');
      item.disabled=!!disabled;
      list.append(item);
    }
    const rect=anchor.getBoundingClientRect();popup.showPopover();
    popup.style.left=Math.max(4,Math.min(innerWidth-popup.offsetWidth-6,rect.left))+'px';
    popup.style.top=(rect.bottom+popup.offsetHeight+6<innerHeight?rect.bottom+4:Math.max(4,rect.top-popup.offsetHeight-4))+'px';
    anchor.setAttribute('aria-expanded','true');popup.ontoggle=()=>{if(!popup.matches(':popover-open'))anchor.setAttribute('aria-expanded','false')};
  }
  function confirmation(title,detail,verb,run){
    if(dialog.open)return;
    const h=element('h2'),p=element('p'),actions=element('div'),form=element('form');
    h.id='cgo-name-title';h.textContent=title;p.textContent=detail;dialog.setAttribute('aria-labelledby',h.id);
    const cancel=button('取消','',()=>dialog.close()),ok=element('button');ok.type='submit';ok.textContent=verb;
    form.onkeydown=e=>{
      if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||!['Enter','Escape'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      if(e.repeat||ok.disabled||!e.isTrusted)return;
      if(e.key==='Escape')dialog.close();else form.requestSubmit(ok);
    };
    actions.append(cancel,ok);form.append(h,p,actions);dialog.replaceChildren(form);
    const scope=key;
    form.onsubmit=async e=>{
      e.preventDefault();if(!e.isTrusted||ok.disabled)return;
      ok.disabled=cancel.disabled=true;dialog.oncancel=event=>event.preventDefault();
      try{if(key!==scope)throw Error('工作区已切换');await run(text=>p.textContent=text);dialog.close()}
      catch(error){p.textContent=error.message+'。目录已保留，可取消后检查或重试。'}
      finally{dialog.oncancel=null;ok.disabled=cancel.disabled=false}
    };
    organizeDialog(dialog,form,h,null,actions,ok,cancel);dialog.showModal();ok.focus();
    return form;
  }
  function validBatch(ids){
    const chats=ids.map(record);
    if(chats.some(c=>!c.title||parsePath(c.path)!==c.id||c.deleted||c.unlisted||
      c.availability==='deleted'||c.availability==='unavailable'))throw Error('有已选聊天不可用，请重新选择');
    return chats;
  }
  async function moveSelected(ids,parent){
    try{
      const chats=validBatch(ids).filter(c=>(tree.chats[c.id]?.parent??null)!==parent);
      if(!chats.length)return true;
      if(!await write({kind:'moveMany',chats,parent}))return false;
      const target=folderPath(parent);
      successNotice(target?'已将 '+chats.length+' 条聊天移至「'+target+'」':'已将 '+chats.length+' 条聊天移出文件夹');
      return true;
    }catch(error){tabInterface.notify({text:error.message,tone:'error'});return false}
  }
  async function archiveChat(api,id){
    if(!record(id).archived){
      await api('/backend-api/conversation/'+id,'PATCH',{is_archived:true});
      archiveStates.set(id,{id,archived:true,at:Date.now()});
      dataVersion++;schedule();
    }
    const state=archiveStates.get(id);
    if(state?.archived&&!await write({kind:'archiveStates',items:[state]},true))throw Error('归档进度保存失败');
  }
  function archiveSelected(ids){
    const owner=selection,scope=key;
    let targets;
    try{
      targets=validBatch(ids).filter(c=>!c.archived).map(c=>c.id);
      if(targets.some(id=>feed?.records.get(id)?.raw.context_scopes?.some(scope=>['LOCKED_CHATS','HEALTH'].includes(scope))))
        throw Error('已选聊天中有受保护的聊天，请重新选择');
    }
    catch(error){tabInterface.notify({text:error.message,tone:'error'});return}
    if(!targets.length){tabInterface.notify({text:'已选聊天都已归档',tone:'info'});return}
    const done=new Set();
    owner.archiveForm=confirmation('批量归档聊天？','将归档 '+targets.length+' 条已选聊天。','批量归档',async progress=>{
      try{
        const api=await apiSession();
        for(const id of targets){
          if(done.has(id))continue;
          if(key!==scope)throw Error('工作区已切换');
          progress('正在归档 '+(done.size+1)+' / '+targets.length);
          if(!record(id).archived)validBatch([id]);
          await archiveChat(api,id);
          done.add(id);
          if(selection===owner){selection.ids.delete(id);updateSelection()}
        }
      }catch(error){
        throw Error('已归档 '+done.size+' 条，剩余 '+(targets.length-done.size)+' 条。'+error.message);
      }
      successNotice('已归档 '+done.size+' 条聊天');
    });
  }
  function localChange(id,patch){
    overrides.set(id,{...overrides.get(id),...patch});dataVersion++;nativeDirty=true;schedule();scheduleMetadata();
    if(tree?.catalog?.[id]&&!tree.chats[id])void write({kind:'metadata',items:[record(id)]});
  }
  function descendants(id){
    const folders=new Set([id]);
    for(let last=-1;last!==folders.size;){
      last=folders.size;for(const f of tree.folders)if(folders.has(f.parent))folders.add(f.id);
    }
    return {folders:[...folders],members:Object.values(tree.chats).filter(c=>folders.has(c.parent))};
  }
  function deleteFolder(f){
    const snapshot=descendants(f.id);
    confirmation('删除文件夹？','将移除「'+f.name+'」及其子目录，归档其中 '+snapshot.members.length+' 条聊天。','删除',async progress=>{
      const api=await apiSession(),done=[];
      for(const c of snapshot.members){
        if(!tree || !descendants(f.id).members.some(member=>member.id===c.id))throw Error('目录成员已变更，请重新确认');
        progress('正在归档 '+(done.length+1)+' / '+snapshot.members.length);
        if(!record(c.id).archived && record(c.id).availability!=='deleted' && !record(c.id).deleted){
          await archiveChat(api,c.id);
        }
        done.push(c.id);
      }
      if(!await write({kind:'deleteFolder',id:f.id,done,folders:snapshot.folders}))throw Error(note.textContent||'目录已变更');
    });
  }
  function showActions(anchor,f){
    openMenu(anchor,[
      ['重命名','edit',()=>naming(f.name,name=>write({kind:'rename',id:f.id,name}),false)],
      ['解散','dissolve',()=>write({kind:'dissolve',id:f.id})],
      ['删除','trash',()=>deleteFolder(f)]
    ]);
  }
  function freshName(parent){
    let name='新建文件夹',i=2;
    while(tree.folders.some(f=>f.parent===parent&&f.name===name))name='新建文件夹 '+i++;
    return name;
  }
  function createFolderForChat(chat,parent){
    const space=activeOrganizerSpace(tree)?.id;
    if(!space){void manager.open();return}
    naming(freshName(parent),name=>write({kind:'folder',chat,name,parent,space}),true);
  }
  function navigate(event,c){
    if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    navigateTo(c);
  }
  function navigateTo(c){
    const original=originals.get(c.id) ?? [...(shell?.querySelectorAll('section a[href*="/c/"]')??[])].find(link=>!link.closest('[data-cgo-chat-copy]') && parsePath(link.pathname)===c.id);
    if(original && !original.closest('[data-cgo-chat-copy]')){original.click();return}
    document.dispatchEvent(new CustomEvent('cgo:navigate',{detail:c.path}));
  }
  document.addEventListener('cgo:navigation-unavailable',()=>{note.textContent='官网导航暂不可用，可从链接菜单在新标签页打开。';});
  const chatRowSelector='[data-cgo-chat],[data-cgo-chat-copy]';
  const originalDescriptions=new WeakMap();
  function rowId(row){return row.dataset.cgoChat??row.dataset.chat}
  function paintSelection(){
    for(const row of shell?.querySelectorAll('[data-cgo-chat-selected],'+chatRowSelector)??[]){
      const picked=selection?.ids.has(rowId(row))===true;
      row.toggleAttribute('data-cgo-chat-selected',picked);
      const link=row.querySelector('a[href]');
      if(!link)continue;
      if(picked&&!originalDescriptions.has(link)){
        originalDescriptions.set(link,link.getAttribute('aria-description'));
        link.setAttribute('aria-description','已选中');
      }else if(!picked&&originalDescriptions.has(link)){
        const description=originalDescriptions.get(link);
        if(description===null)link.removeAttribute('aria-description');else link.setAttribute('aria-description',description);
        originalDescriptions.delete(link);
      }
    }
  }
  function selectionText(){
    return (selection.kind==='mode'?'多选模式':'临时多选')+' · 已选 '+selection.ids.size+' 条聊天';
  }
  function beginSelection(kind){
    selection={kind,ids:new Set(),anchor:null};
    selection.notice=tabInterface.notify({text:selectionText(),pinToBottom:true,duration:Infinity,dismissOnClick:false});
  }
  function exitSelection(){
    if(!selection)return;
    const form=selection.archiveForm;
    if(dialog.open && form?.parentElement===dialog && !form.querySelector('[type=submit]').disabled)dialog.close();
    selection.notice.dismiss();selection=null;paintSelection();features.selectionChanged();
  }
  function updateSelection(){
    if(selection.kind==='temporary'&&!selection.ids.size){exitSelection();return}
    selection.notice.updateText(selectionText());paintSelection();features.selectionChanged();
  }
  function selectedBatch(id){
    return mode==='聊天'&&selection?.ids.has(id)?[...selection.ids]:null;
  }
  function linkFromEvent(event){
    const link=event.composedPath().find(node=>node instanceof HTMLAnchorElement);
    if(!link||!shell?.contains(link)||!link.closest(chatRowSelector)||link.closest('[data-cgo-native-row],[data-cgo-marker]'))return null;
    return parsePath(link.pathname)===rowId(link.closest(chatRowSelector))?link:null;
  }
  function visualChatOrder(){
    const rows=[];
    for(const row of shell.querySelectorAll(chatRowSelector)){
      if(row.closest('[data-cgo-saved],[data-cgo-fold-hidden],[data-cgo-fold-parked],[data-cgo-marker]'))continue;
      const {width,height,top}=row.getBoundingClientRect();
      if(width&&height)rows.push({id:rowId(row),top});
    }
    rows.sort((a,b)=>a.top-b.top);
    return [...new Set(rows.map(row=>row.id))];
  }
  function isModified(event){return event.ctrlKey||event.metaKey||event.shiftKey}
  document.addEventListener('pointerdown',event=>{
    if(selection?.kind!=='temporary')return;
    const origin=event.composedPath()[0];
    if(!(origin instanceof Element))return;
    if(event.button===0&&isModified(event)&&linkFromEvent(event))return;
    if(origin.closest('[data-cgo-selection-menu]')||dialog.open&&dialog.contains(origin))return;
    const trigger=origin.closest('button[aria-haspopup=menu]');
    const row=trigger?.closest(chatRowSelector);
    if(row&&selection.ids.has(rowId(row)))return;
    exitSelection();
  },true);
  window.addEventListener('blur',()=>{if(selection?.kind==='temporary')exitSelection()});
  document.addEventListener('click',event=>{
    if(!event.isTrusted||mode!=='聊天'||!key||event.button!==0||event.altKey)return;
    const link=linkFromEvent(event);
    if(!link)return;
    const id=parsePath(link.pathname),explicit=selection?.kind==='mode';
    if(!explicit&&!isModified(event)){if(selection?.kind==='temporary')exitSelection();return}
    event.preventDefault();event.stopImmediatePropagation();
    if(!selection){
      beginSelection('temporary');selection.anchor=parsePath(location.pathname);
    }
    if(!explicit&&event.shiftKey){
      const visible=visualChatOrder();
      const a=visible.indexOf(selection.anchor),b=visible.indexOf(id);
      for(const current of a<0||b<0?[id]:visible.slice(Math.min(a,b),Math.max(a,b)+1))selection.ids.add(current);
      selection.anchor??=id;
    }else{
      if(selection.ids.has(id))selection.ids.delete(id);else selection.ids.add(id);
      selection.anchor=id;
    }
    updateSelection();
    if(!explicit)navigateTo(record(id));
  },true);
  function endFolderMotion(){
    const motion=folderMotion;
    if(!motion)return;
    folderMotion=null;
    motion.animation.onfinish=null;
    motion.animation.cancel();
    motion.region.style.removeProperty('overflow');

    for(const [item,mirror] of motion.parked){
      mirror.remove();item.removeAttribute('data-cgo-fold-parked');
    }
    if(motion.id)applyFold(motion.id,motion.closing);
  }
  function applyFold(id,closing){
    const branch=branches.get(id);if(!branch)return;
    if(closing)collapsed.add(id);else collapsed.delete(id);
    branch.children.hidden=closing;
    branch.row.setAttribute('aria-expanded',String(!closing));
    positionRows();
  }
  function rememberFold(id,closed){
    const scope=key, intent={closed};
    pendingFolds.set(id,intent);
    // Send in click order, including animation reversals, before a possible reload.
    chrome.runtime.sendMessage({key:scope,op:{kind:'fold',id,collapsed:closed}}).then(result=>{
      if(scope!==key)return;
      if(result.error)throw Error(result.error);
      acceptTree(result.tree);
    }).catch(()=>{if(key===scope)note.textContent='文件夹展开状态保存失败'}).finally(()=>{
      if(key===scope && pendingFolds.get(id)===intent){
        pendingFolds.delete(id);layoutKey='';schedule();
      }
    });
  }
  function toggleFolder(id){
    if(folderMotion?.id===id){
      folderMotion.closing=!folderMotion.closing;
      folderMotion.row.setAttribute('aria-expanded',String(!folderMotion.closing));
      rememberFold(id,folderMotion.closing);folderMotion.animation.reverse();
      return;
    }
    const closing=!collapsed.has(id);
    if(folderMotion){endFolderMotion();render()}
    rememberFold(id,closing);
    if(!closing){applyFold(id,false);if(!branches.get(id)?.populated){layoutKey='';render()}}
    const branch=branches.get(id);if(!branch)return;
    const {row,children:region}=branch;
    function settle(){
      applyFold(id,closing);row.focus({preventScroll:true});
    }
    if(!region?.scrollHeight||matchMedia('(prefers-reduced-motion: reduce)').matches){settle();return}
    animateBranch(id,row,region,closing);
  }
  function animateBranch(id,row,region,closing){
    // The real rows live outside the animated subtree. During the transition
    // paint inert, in-flow copies so parent clipping and opacity apply to them.
    const parked=[];
    for(const [chatId,item] of projected){
      const marker=markers.get(chatId);
      const link=item.querySelector('a[href]');
      if(!marker||!link||!folderHost.contains(marker)||!marker.getClientRects().length)continue;
      const mirror=chatPresentation(link,record(chatId),{icon});
      mirror.inert=true;mirror.setAttribute('aria-hidden','true');
      if(parsePath(location.pathname)===chatId)mirror.setAttribute('aria-current','page');
      marker.append(mirror);item.setAttribute('data-cgo-fold-parked','');
      parked.push([item,mirror]);
    }
    const animation=animateFolderContents(region,row,closing);
    folderMotion={id,row,region,animation,closing,parked};
    row.setAttribute('aria-expanded',String(!closing));
    animation.onfinish=()=>{
      if(folderMotion?.animation!==animation)return;
      const restoreFocus=document.activeElement===row;
      endFolderMotion();if(mode==='聊天'&&tree){
        if(!id)layoutKey='';
        render();if(restoreFocus)folderHost.querySelector(id?'[data-folder="'+id+'"]':'[data-cgo-space-heading] button')?.focus({preventScroll:true});
      }
    };
  }
  function groupedCatalog(){
    if(catalogGroups?.tree===tree && catalogGroups.version===dataVersion)return catalogGroups;
    for(const [id,first] of firstTurns){
      if(!first.parent && indexed.get(id)?.updated && (feed?.rank.has(id)||feed?.end&&feed.updates.has(id)))
        firstTurns.delete(id);
    }
    const ids=[...new Set([...order,...Object.keys(tree.catalog??{}),...indexed.keys(),...renderedIds,...Object.keys(tree.chats),...firstTurns.keys()])];
    const ranks=new Map((serverOrder.length?serverOrder:Object.keys(tree.catalog??{})).map((id,i)=>[id,i]));
    // Keep the server sequence for older rows and the site's current order for the visible block.
    const at=new Map(order.map((id,i)=>[id,i]));
    function timestamp(value){
      if(typeof value==='number')return value<1e12?value*1000:value;
      return Date.parse(value)||0;
    }
    const sorted=ids.map(record).filter(c=>c.title && !c.deleted && c.availability!=='deleted' && (c.archived
      ? showArchivedInFolders && tree.chats[c.id]?.parent
      : !c.unlisted)).sort((a,b)=>
      (at.get(a.id)??Infinity)-(at.get(b.id)??Infinity) || (ranks.get(a.id)??Infinity)-(ranks.get(b.id)??Infinity) || timestamp(b.updated)-timestamp(a.updated) || a.id.localeCompare(b.id));
    const chats=new Map(),folders=new Map();
    function group(map,parent,item){if(!map.has(parent))map.set(parent,[]);map.get(parent).push(item)}
    for(const c of sorted)group(chats,displayParent(c.id),c);
    const root=chats.get(null);
    if(root){
      // Keep unchanged active-list entries in API order, merging updated chats
      // and entries discovered through projects at their timestamp position.
      const api=[],insert=[];
      const fallback=new Map([...new Set([...Object.keys(tree.catalog??{}),...indexed.keys(),...known.keys(),...Object.keys(tree.chats)])].map((id,i)=>[id,i]));
      const rank=id=>feed?.rank.get(id)?.index??tree.catalog?.[id]?.recentRank??(ids.length+(fallback.get(id)??Infinity));
      const byTime=(a,b)=>timestamp(b.updated)-timestamp(a.updated) || rank(a.id)-rank(b.id) || a.id.localeCompare(b.id);
      for(const c of root){
        if(!rootKnown(c.id))continue;
        if(orderedFeed()){
          const position=feed.rank.get(c.id);
          if(position && timestamp(position.updated)===timestamp(c.updated))api.push(c);else insert.push(c);
          continue;
        }
        const cached=tree.catalog?.[c.id];
        if(Number.isInteger(cached?.recentRank) && timestamp(cached.rankedAt)===timestamp(c.updated))api.push(c);
        else insert.push(c);
      }
      api.sort((a,b)=>rank(a.id)-rank(b.id));insert.sort(byTime);
      let i=0;const merged=[];
      for(const c of api){
        while(i<insert.length && byTime(insert[i],c)<0)merged.push(insert[i++]);
        merged.push(c);
      }
      chats.set(null,merged.concat(insert.slice(i)));
    }
    for(const f of tree.folders)if(f.parent!==null)group(folders,f.parent,f);
    const space=activeOrganizerSpace(tree);
    if(!spaceClosed(space))folders.set(null,orderedRoots(tree).filter(f=>sidebarRootVisible(f,space.id)));
    catalogGroups={tree,version:dataVersion,chats,folders};return catalogGroups;
  }
  let sampleChat,lastProjectSample,lastProjectGlyph,lastProjectLabel,lastProjectDisclosure;
  let spaceHeading,spaceHeadingKey,spaceHeadingSample,renderedSpace,renderedCollapsed;
  const pendingSpaceFolds=new Map();
  function spaceClosed(space){return pendingSpaceFolds.get(key+'/'+space?.id)?.closed??!!space?.collapsed}
  function foldSpace(id){
    const space=activeOrganizerSpace(tree);
    if(!space||id!==space.id)return;
    const scope=key,token=scope+'/'+space.id,intent={closed:!spaceClosed(space)};
    pendingSpaceFolds.set(token,intent);dataVersion++;layoutKey='';
    if(folderMotion&&folderMotion.id===null){
      folderMotion.closing=intent.closed;folderMotion.animation.reverse();
      folderMotion.row.setAttribute('aria-expanded',String(!intent.closed));
      renderedCollapsed=intent.closed;
    }
    schedule();
    chrome.runtime.sendMessage({key:scope,op:{kind:'foldSpace',space:space.id,collapsed:intent.closed}}).then(result=>{
      if(result.error)throw Error(result.error);
      if(key===scope)acceptTree(result.tree);
    }).catch(()=>{if(key===scope)note.textContent='工作区折叠状态保存失败'}).finally(()=>{
      if(pendingSpaceFolds.get(token)!==intent)return;
      pendingSpaceFolds.delete(token);if(scope===key){dataVersion++;schedule()}
    });
  }
  function render(){
    if(folderMotion)return;
    const signature=[key,tree.revision,dataVersion,location.pathname,mountLimit].join('|');
    const sample=shell.querySelector('[data-app-action-sidebar-project-row]');
    const glyph=sample?.querySelector('[data-sidebar-project-container-id] svg');
    const label=sample?.querySelector('[data-marquee-content]');
    const disclosure=sample?.querySelector('.icon-leading-slot button[aria-expanded] svg');
    const templateChanged=sample!==lastProjectSample||glyph!==lastProjectGlyph||label!==lastProjectLabel||disclosure!==lastProjectDisclosure;
    const sampleToggle=shell.querySelector('[data-app-action-sidebar-project-create]')?.closest('section')?.querySelector('[data-app-action-sidebar-section-toggle]')??
      shell.querySelector('[data-app-action-sidebar-section-toggle]');
    if(signature===layoutKey && !templateChanged && spaceHeadingSample===sampleToggle)return;
    lastProjectSample=sample;lastProjectGlyph=glyph;lastProjectLabel=label;lastProjectDisclosure=disclosure;
    layoutKey=signature;
    const current=parsePath(location.pathname);
    const {chats,folders}=groupedCatalog();
    const space=activeOrganizerSpace(tree);
    const closedSpace=spaceClosed(space);
    const animateSpace=space&&renderedSpace===space.id&&renderedCollapsed!==closedSpace&&
      !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(space&&renderedSpace===space.id&&renderedCollapsed&&!closedSpace)feed?.promote?.();
    renderedSpace=space?.id;renderedCollapsed=closedSpace;
    if(animateSpace&&closedSpace&&scroll.scrollHeight){
      animateBranch(null,spaceHeading.querySelector('button'),scroll,true);
      return;
    }
    const headingKey=JSON.stringify([key,space?.id,space?.name]);
    if(!spaceHeading||spaceHeadingKey!==headingKey||spaceHeadingSample!==sampleToggle){
      if(spaceHeadingKey!==headingKey){geometryCache=null;if(spaceHeading)feed?.promote?.()}
      spaceHeadingKey=headingKey;spaceHeadingSample=sampleToggle;
      spaceHeading=organizerSpaceHeading(sampleToggle,space,{
        icon,fold:()=>foldSpace(space.id),
        choose:anchor=>openMenu(anchor,organizerSpaces(tree).map(s=>[s.name,'workspace',()=>write({kind:'selectSpace',space:s.id}),s.id===space?.id])),
        includeOthers:includeOtherSidebarSpaces,
        filter:()=>{
          includeOtherSidebarSpaces=!includeOtherSidebarSpaces;
          features.closeMove();
          dataVersion++;schedule();
          if(includeOtherSidebarSpaces&&!spaceClosed(activeOrganizerSpace(tree)))feed?.promote?.();
          return includeOtherSidebarSpaces;
        },
        create:()=>naming('',name=>write({kind:'emptyFolder',name,space:space.id}),true)
      });
      spaceHeading.slot='space-heading';
      const templateList=sampleToggle?.closest('section')?.querySelector('[data-appearance]')??
        recentSection?.querySelector('[data-appearance]');
      scroll.style.setProperty('--cgo-list-start',templateList?getComputedStyle(templateList).paddingBlockStart:'0px');
    }
    const nativeSection=sampleToggle?.closest('section');
    folderHost.className=nativeSection?.className??'';
    scroll.style.paddingInline=nativeSection?'0':'';
    scroll.style.paddingBlockStart=folders.get(null)?.length?'var(--cgo-list-start)':'0';
    spaceHeading.querySelector('[data-cgo-space-toggle]').setAttribute('aria-expanded',String(!closedSpace));
    const light=[spaceHeading],extraLight=[], usedChats=new Set(), usedFolders=new Set(), usedMarkers=new Set();
    const exemplar=originals.values().next().value ?? shell.querySelector('section [role=group] a[href*="/c/"]');
    if(exemplar)sampleChat=exemplar;
    function slotFor(name){
      if(!slots.has(name)){const slot=element('slot');slot.name=name;slots.set(name,slot)}
      return slots.get(name);
    }
    const displayedNative=new Set();
    let tailCount=0,rootPosition=0;moreRows=false;
    function level(parent,box){
      const nodes=[];
      for(const f of folders.get(parent)??[]){
        const closed=pendingFolds.get(f.id)?.closed??Boolean(f.collapsed);
        if(closed)collapsed.add(f.id);else collapsed.delete(f.id);
        usedFolders.add(f.id);
        let branch=branches.get(f.id);
        if(!branch){
          const region=element('div'),children=element('div','children');
          region.dataset.folderRegion=f.id;children.dataset.children=f.id;
          region.append(slotFor('folder-'+f.id),children);
          branch={region,children};branches.set(f.id,branch);
        }
        if(!branch.row||branch.name!==f.name||templateChanged){
          branch.row=folderPresentation(sample,f.name,!collapsed.has(f.id),()=>toggleFolder(f.id),
            anchor=>showActions(anchor,f),()=>startDraft(f),icon);
          branch.name=f.name;
          branch.row.dataset.folder=f.id;branch.row.slot='folder-'+f.id;
        }
        if(branch.row.getAttribute('aria-expanded')!==String(!closed))branch.row.setAttribute('aria-expanded',String(!closed));
        light.push(branch.row);nodes.push(branch.region);
        branch.children.hidden=collapsed.has(f.id);
        branch.populated=!branch.children.hidden;
        if(branch.populated)level(f.id,branch.children);else arrange(branch.children,[]);
      }
      for(const c of chats.get(parent)??[]){
        if(parent && orderedFeed() && !feed.finished && !feed.records.has(c.id) && !originals.has(c.id)&&!firstTurns.has(c.id))continue;
        if(!parent && (orderedFeed() || !originals.has(c.id)) && ++tailCount>mountLimit){moreRows=true;if(c.id!==current)continue}
        if(!orderedFeed() && !parent && !originals.has(c.id) && !archiveStates.has(c.id) && !rootCheck.done.has(c.id)&&!firstTurns.has(c.id)){
          rootCheck.pending.add(c.id);continue;
        }
        const nativeLink=originals.get(c.id);
        const item=projected.get(c.id)?.isConnected && projected.get(c.id).querySelector(inlineEditor) ? projected.get(c.id) : nativeLink?.closest('[role=listitem]');
        const position=parent?0:++rootPosition;
        if(!parent && rootList && item?.parentElement===rootList){
          displayedNative.add(item);item.setAttribute('data-cgo-root-visible','');
          item.style.setProperty('--cgo-root-order',String(position));
          item.removeAttribute('data-cgo-saved');continue;
        }
        const slot=slotFor('chat-'+c.id);nodes.push(slot);
        if(item && !(parent&&recentClosed) && !c.archived && c.availability!=='deleted'){
          usedMarkers.add(c.id);
          let marker=markers.get(c.id);
          if(!marker){
            marker=element('div');marker.dataset.cgoMarker=c.id;marker.slot=slot.name;
            marker.style.cssText='height:var(--height-token-row,36px);margin-bottom:1px';
            markers.set(c.id,marker);
          }
          (parent?light:extraLight).push(marker);projected.set(c.id,item);item.removeAttribute('data-cgo-saved');
          item.setAttribute('data-cgo-native-at','');
        }else{
          usedChats.add(c.id);
          const stamp=JSON.stringify([parent,c.title,c.path,c.availability,c.archived,sampleChat?.className]);
          let entry=chatNodes.get(c.id);
          if(entry?.stamp!==stamp){
            const row=chatPresentation(sampleChat,c,{navigate,icon,
              menu:button=>features.copiedChatMenu(button,record(c.id),menuRecord(c.id)),
              create:()=>createFolderForChat(record(c.id),parent)});
            row.slot=slot.name;entry={row,stamp};chatNodes.set(c.id,entry);
          }
          if(c.id===current)entry.row.setAttribute('aria-current','page');else entry.row.removeAttribute('aria-current');
          if(!parent)entry.row.style.order=String(position);
          (parent?light:extraLight).push(entry.row);
        }
      }
      if(!parent && moreRows && !rootCheck.running && !rootCheck.pending.size){sentinel.style.order='2147483647';nodes.push(sentinel)}
      if(!parent){
        const folderCount=(folders.get(null)??[]).length;
        arrange(scroll,nodes.slice(0,folderCount));arrange(extraRows,nodes.slice(folderCount));
      }else arrange(box,nodes);
    }
    level(null,scroll);arrange(folderHost,light);arrange(extraHost,extraLight);
    const activeHistory=orderedFeed()&&!feed.failed;
    rootList?.toggleAttribute('data-cgo-root-ready',!!activeHistory&&(rootPosition>0||feed.end));
    rootList?.toggleAttribute('data-cgo-root-end',!!activeHistory&&feed.end&&!moreRows);
    for(const el of rootList?.querySelectorAll(':scope > [data-cgo-root-visible]')??[]){
      if(!displayedNative.has(el))el.removeAttribute('data-cgo-root-visible');
    }
    if(orderedFeed() && !feed.firstMeasured && feed.folderReady!==null && feed.firstReady!==null && !feed.memberError){
      const job=feed;job.firstMeasured=true;
      requestAnimationFrame(()=>{if(job===feed && mode==='聊天')host.dataset.cgoFirstMs=String(Math.round(performance.now()-enteredChatAt))});
    }
    if(orderedFeed() && !feed.measured && feed.folderReady!==null && feed.rootReady!==null && !feed.memberError){
      const job=feed;job.measured=true;
      requestAnimationFrame(()=>{if(job===feed && mode==='聊天')host.dataset.cgoReadyMs=String(Math.round(performance.now()-enteredChatAt))});
    }
    if(moreRows && pagingObserver){pagingObserver.unobserve(sentinel);pagingObserver.observe(sentinel)}
    for(const id of branches.keys())if(!usedFolders.has(id)){branches.delete(id);slots.delete('folder-'+id)}
    for(const id of chatNodes.keys())if(!usedChats.has(id))chatNodes.delete(id);
    for(const id of markers.keys())if(!usedMarkers.has(id))markers.delete(id);
    for(const name of slots.keys())if(name.startsWith('chat-')&&!usedChats.has(name.slice(5))&&!usedMarkers.has(name.slice(5)))slots.delete(name);
    void checkRootBatch();
    geometryCache=null;placeOriginals();
    if(animateSpace&&!closedSpace&&scroll.scrollHeight)animateBranch(null,spaceHeading.querySelector('button'),scroll,false);
    if(note.textContent==='正在识别工作区…'||note.textContent==='打开一段官网聊天后即可整理。')note.textContent='';
  }
  function containsPoint(el,x,y){
    const r=el.getBoundingClientRect();
    return x>=r.left && x<r.right && y>=r.top && y<r.bottom;
  }
  // Descend only into the branch under the pointer. The native drag cover
  // can intercept elementFromPoint even when a folder is visibly underneath.
  function targetRegion(x,y){
    if(mode!=='聊天'||!key||!nativeScroller||!containsPoint(nativeScroller,x,y))return null;
    if(!dragItem?.folder&&spaceHeading?.isConnected&&containsPoint(spaceHeading,x,y))return null;
    const base=scroll.getBoundingClientRect();
    if(!geometryCache||folderMotion||base.width!==geometryCache.width||base.height!==geometryCache.height){
      const zones=[];
      for(const region of scroll.querySelectorAll('[data-folder-region]')){
        const r=region.getBoundingClientRect();
        if(r.height&&r.width)zones.push({region,left:r.left-base.left,right:r.right-base.left,top:r.top-base.top,bottom:r.bottom-base.top});
      }
      geometryCache={width:base.width,height:base.height,zones:zones.reverse()};
    }
    const localX=x-base.left,localY=y-base.top;
    return geometryCache.zones.find(z=>localX>=z.left&&localX<z.right&&localY>=z.top&&localY<z.bottom)?.region??nativeScroller;
  }
  function destination(x,y){
    const region=targetRegion(x,y);
    if(!dragItem||!region)return null;
    const owner=region.dataset.folderRegion || null;
    const moving=dragItem.folder && tree.folders.find(f=>f.id===dragItem.folder);
    if(moving){
      const row=region.querySelector(':scope > slot')?.assignedElements()[0];
      return folderDropDestination(tree,activeOrganizerSpace(tree)?.id,moving,region,row,x,y);
    }
    if((tree.chats[dragItem.chat]?.parent??null)===owner)return null;
    return {parent:owner,node:region,zone:owner?'inside':'root'};
  }
  function indicate(node,zone){
    if(mark===node && mark?.dataset.drop===zone)return;
    if(mark)delete mark.dataset.drop;
    mark=node;
    if(mark)mark.dataset.drop=zone;
  }
  let gestureScope,nativeGestureId;
  attachNativeFolderDrop({
    source(el){
      if(mode!=='聊天'||!key||el.closest('button,input,[contenteditable=true]'))return null;
      const row=el.closest('[data-cgo-chat]');geometryCache=null;gestureScope=key;nativeGestureId=row?.dataset.cgoChat;return row;
    },
    targetAt(x,y){
      const region=targetRegion(x,y);
      // A native recent row is already at root. Leave its ordinary drop alone.
      return region===nativeScroller && !tree.chats[nativeGestureId]?.parent?null:region;
    },
    highlight(region){indicate(region,'inside')},
    finish(){indicate(null)},
    commit(id,region){
      const parent=region.dataset.folderRegion??null;
      if(gestureScope===key && mode==='聊天' && (!parent||tree?.folders.some(f=>f.id===parent)))
        void moveChat(record(id),parent);
    }
  });
  enableRowDrag(document,{
    source(target){
      if(mode!=='聊天'||!key||target.closest('input,button:not(.toggle),[contenteditable=true]'))return null;
      if(target.closest('[data-sidebar-chatgpt-conversation-key] [data-cgo-chat]'))return null;
      const row=target.closest('[data-cgo-chat-copy],[data-cgo-chat],[data-cgo-folder-row]');
      return row && (row.getRootNode()===folderRoot||row.getRootNode()===extraRoot||recentSection?.contains(row)||folderHost.contains(row)||extraHost.contains(row)) ? row:null;
    },
    hitTest(x,y){
      const el=document.elementFromPoint(x,y);
      return [folderHost,extraHost,host].includes(el)?el.shadowRoot.elementFromPoint(x,y):el;
    },
    scroller(hit){return hit && (nativeScroller?.contains(hit)||[folderRoot,extraRoot].includes(hit.getRootNode())) ? nativeScroller:null},
    start(row){geometryCache=null;dragItem={...row.dataset,chat:row.dataset.chat??row.dataset.cgoChat}},
    hover(hit,y,x){const dest=destination(x,y);indicate(dest?.node,dest?.zone)},
    drop(hit,y,x){const dest=destination(x,y);if(!dest)return;
      if(dragItem.chat)void moveChat(record(dragItem.chat),dest.parent);
      else void reorderFolder({kind:'reorder',id:dragItem.folder,parent:dest.parent,before:dest.before});
    },
    end(){if(mark)delete mark.dataset.drop;mark=null;dragItem=null;schedule()}
  });
  const manager=organizerSpaceManager({getTree:()=>tree,getScope:()=>key,getSample:()=>shell?.querySelector('[data-app-action-sidebar-project-row]'),loadScope,write,reorderFolder,naming,confirmation,openMenu,icon,errorText:()=>note.textContent});
  const features=folderFeatures({
    inSidebarScope,
    openManager:()=>manager.open(),
    icon,getTree:()=>tree,getScope:()=>key,getMode:()=>mode,loadScope,write,moveChat,successNotice,apiSession,
    lookup:id=>{const c=record(id);return c.title&&parsePath(c.path)===id?c:null},
    parsePath,notify:tabInterface.notify,selectedBatch,moveSelected,archiveSelected
  });
  features.watchTabVisibility(tabDock);
  document.addEventListener('toggle',e=>{if(e.newState==='open')features.inspectMenus()},true);
  const menuChange=new MutationObserver(records=>{
    if(watchedPath!==location.pathname.replace(/\/$/,'') || !watchedHeader?.isConnected &&
       records.some(r=>[...r.addedNodes].some(n=>n instanceof Element &&
         (n.matches(pageHeader)||n.querySelector('[data-app-shell-page-header]')))))watchHeader();
    if(!host.isConnected)return;
    if(records.some(r=>[...r.addedNodes].some(n=>n.nodeType===1 &&
      (n.matches('[role=menu],[role=menuitem],[data-native-menu-surface]')||n.querySelector('[role=menu]')))))features.inspectMenus();
  });
  menuChange.observe(document.body,{childList:true,subtree:true});
  window.navigation?.addEventListener('navigate',e=>{
    if(e.navigationType==='traverse'&&draftFolder&&!draftFolder.binding)stopDraft();
  });
  window.navigation?.addEventListener('navigatesuccess',()=>{draftFolder?.check();schedule()});
  let pending;
  try{pending=JSON.parse(sessionStorage.getItem(pendingKey))}catch{sessionStorage.removeItem(pendingKey)}
  if(pending){
    void loadScope().then(()=>{
      const id=parsePath(location.pathname);
      if(id && (!pending.id||pending.id===id) && key===pending.key && Date.now()-pending.at<600000 && tree?.folders.some(f=>f.id===pending.folder))
        startDraft({id:pending.folder},false,pending);
      else sessionStorage.removeItem(pendingKey);
    });
  }else if(mode==='聊天')void loadScope();
  schedule();
})();
