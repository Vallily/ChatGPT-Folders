(() => {
  // The runtime chunk keeps its ID across builds, while its content hash changes.
  // Import only the same-origin runtime this document loaded or preloaded.
  const modules={request:'Kwur',row:'aDgv',react:'zd8w',renderer:'i5yi',flush:'v7qY'};
  const marqueeModule='yf2D';
  const inlineEditor=':is(input:not([type=hidden]),[contenteditable=true]):not([popover] *,[role=dialog] *,dialog *)';
  const runtimePattern=/^\/cdn\/assets\/633146\.[\da-f]{10}\.js$/i;
  function isHostRuntime(value){
    const url=new URL(value);
    return url.origin===location.origin && runtimePattern.test(url.pathname) && !url.search && !url.hash;
  }
  let runtime,mounted,hostRuntime,attempt=0;
  const resources=new PerformanceObserver(records=>{
    runtime=records.getEntries().find(e=>isHostRuntime(e.name))?.name;
    if(runtime)resources.disconnect();
  });
  resources.observe({type:'resource',buffered:true});
  async function hostModules(){
    runtime??=performance.getEntriesByType('resource').find(e=>isHostRuntime(e.name))?.name ??
      [...document.querySelectorAll('link[rel=modulepreload][href],script[type=module][src]')]
        .map(el=>el.href||el.src).find(isHostRuntime);
    if(!runtime)throw Error('RUNTIME_MISSING');
    resources.disconnect();
    hostRuntime??=import(runtime);
    const requireHost=(await hostRuntime).__webpack_require__;
    if(typeof requireHost!=='function')throw Error('NATIVE_MENU_MODULES');
    return requireHost;
  }
  document.addEventListener('cgo:check-host-compatibility',async()=>{
    try{
      const requireHost=await hostModules(),registry=requireHost.m;
      // Check registered factories when exposed, without evaluating a row module.
      if(registry && Object.keys(registry).length &&
         Object.values(modules).some(id=>!Object.hasOwn(registry,id)))report('NATIVE_MENU_MODULES');
    }catch(error){
      report(['RUNTIME_MISSING','NATIVE_MENU_MODULES'].includes(error?.message)?error.message:'RUNTIME_IMPORT');
    }
  },{once:true});
  function fiberFor(element){
    const key=Object.getOwnPropertyNames(element).find(k=>k.startsWith('__reactFiber$'));
    return element[key];
  }
  function inHostProviders(React,content,ancestor){
    for(let node=ancestor;node;node=node.return){
      if(node.tag===10 && node.type?.Provider)
        content=React.createElement(node.type.Provider,{value:node.memoizedProps.value},content);
    }
    return content;
  }
  function report(code){
    if(code)document.dispatchEvent(new CustomEvent('cgo:host-compatibility',{detail:code}));
  }
  let refreshPins=false,pinLookup;
  document.addEventListener('cgo:pins-changed',()=>{refreshPins=true;pinLookup=null});
  async function currentPin(requireHost,record){
    if(!refreshPins)return record.is_starred===true;
    const lookup=pinLookup??=Promise.resolve().then(async()=>{
      const items=await requireHost(modules.request).Request.safeGet('/pins',{parameters:{query:{item_type:'conversation'}}});
      if(!Array.isArray(items))throw Error('置顶目录格式无效');
      return new Set(items.filter(item=>item?.item_type==='conversation' && item.item?.id).map(item=>item.item.id));
    });
    try{
      const ids=await lookup;
      if(lookup===pinLookup)return ids.has(record.id);
    }catch{if(lookup===pinLookup)pinLookup=null}
    return record.is_starred===true;
  }
  function clear(){
    if(!mounted)return;
    const row=mounted;mounted=null;row.events.abort();row.watch.disconnect();row.root.unmount();row.host.remove();
    if(row.editing)document.dispatchEvent(new Event('cgo:native-row-editor-end'));
  }
  let activeTitle,pendingTitle;
  function clearTitle(){
    if(!activeTitle)return;
    const {slot,mount,root,watch}=activeTitle;activeTitle=null;
    watch.disconnect();delete slot.dataset.cgoNativeTitleReady;
    root.unmount();mount.remove();
  }
  document.addEventListener('cgo:hide-native-title',event=>{
    if(pendingTitle?.slot===event.target)pendingTitle=null;
    if(activeTitle?.slot===event.target)clearTitle();
  });
  document.addEventListener('cgo:show-native-title',async event=>{
    const slot=event.target;
    if(!(slot instanceof HTMLElement)||!slot.matches('[data-cgo-chat-title]'))return;
    const row=slot.closest('[data-cgo-chat-copy]'),sidebar=row?.closest('#app-shell-sidebar');
    if(!sidebar||activeTitle?.slot===slot||pendingTitle?.slot===slot)return;
    const request={slot};pendingTitle=request;
    try{
      const requireHost=await hostModules();
      if(pendingTitle!==request||!row.isConnected)return;
      const Marquee=requireHost(marqueeModule)?.a,React=requireHost(modules.react);
      const createRoot=requireHost(modules.renderer)?.createRoot,flushSync=requireHost(modules.flush)?.flushSync;
      if(typeof Marquee!=='function'||typeof createRoot!=='function'||typeof flushSync!=='function')
        throw Error('缺少官网标题组件');
      const text=slot.querySelector('[data-cgo-chat-title-text]');
      if(!text?.textContent)return;
      const source=sidebar.querySelector('section [data-marquee-content]:not([data-cgo-chat-copy] *)');
      let ancestor;
      if(source){
        for(let node=fiberFor(source);node;node=node.return){
          if(node.type===Marquee||node.elementType===Marquee){ancestor=node.return;break}
        }
      }
      const content=inHostProviders(React,React.createElement(Marquee,{
        className:'min-w-0 select-none flex-1',animate:true,children:text.textContent
      }),ancestor);
      clearTitle();
      const mount=document.createElement('span');mount.dataset.cgoNativeTitle='';
      const root=createRoot(mount,{onUncaughtError:()=>{}});
      const watch=new MutationObserver(()=>{if(!slot.isConnected)clearTitle()});
      activeTitle={slot,mount,root,watch};slot.append(mount);
      slot.dataset.cgoNativeTitleReady='';
      watch.observe(sidebar,{childList:true,subtree:true});
      flushSync(()=>root.render(content));
      if(!mount.querySelector('[data-marquee-content]'))throw Error('官网标题组件未生成文本');
    }catch{
      if(pendingTitle===request && row.isConnected){
        if(activeTitle?.slot===slot)clearTitle();
        report('NATIVE_TITLE_UNAVAILABLE');
      }
    }finally{
      if(pendingTitle===request)pendingTitle=null;
    }
  });
  addEventListener('pagehide',()=>{clear();clearTitle()},{once:true});
  document.addEventListener('pointerdown',()=>{attempt++},true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')attempt++},true);
  document.addEventListener('cgo:open-native-row',async event=>{
    const button=event.target;
    if(!(button instanceof HTMLButtonElement)||!button.closest('#app-shell-sidebar [data-cgo-chat-copy]'))return;
    event.preventDefault();
    const turn=++attempt;let record,requireHost,problem;
    try{
      clear();
      const {id,prepared:ready}=JSON.parse(event.detail),copy=button.closest('[data-cgo-chat-copy]');
      if(!copy || !/^[\da-f-]{36}$/i.test(id) || copy.dataset.chat!==id || !copy.isConnected)
        throw Error('目标行已变化');
      const route=copy.querySelector('a')?.pathname;
      if(!route?.endsWith('/'+id))throw Error('目标链接不匹配');
      const clickStart=performance.now();
      problem='RUNTIME_IMPORT';
      requireHost=await hostModules();
      problem='NATIVE_MENU_RECORD';
      const checkedAt=performance.timeOrigin+performance.now();
      if(ready?.id===id){
        record=ready;
      }else{
        const items=await requireHost(modules.request).Request.safePost('/conversations/batch',{
          requestBody:{conversation_ids:[id],include_full_history:false}
        });
        record=items.find(item=>item.id===id);
      }
      if(attempt!==turn||!copy.isConnected)return;
      if(!record)throw Error('批量元数据查询未返回此 ID');
      problem=undefined;
      if(record.is_archived===true){
        document.dispatchEvent(new CustomEvent('cgo:archive',{detail:JSON.stringify({
          items:[{id,archived:true,at:checkedAt}]
        })}));
        throw Error('官网确认此聊天已归档');
      }
      if(record.is_temporary_chat||record.context_scopes?.some(s=>['LOCKED_CHATS','HEALTH'].includes(s)))
        throw Error('跳过临时或受保护的聊天');
      if(record.gizmo_id && !/^g-p-[\w-]+$/.test(record.gizmo_id))throw Error('跳过非项目 GPT 会话');
      problem='NATIVE_MENU_MODULES';
      const React=requireHost(modules.react),Row=requireHost(modules.row)?.a;
      const createRoot=requireHost(modules.renderer)?.createRoot,flushSync=requireHost(modules.flush)?.flushSync;
      if(!Row||typeof React?.createElement!=='function'||typeof createRoot!=='function'||typeof flushSync!=='function')
        throw Error('官网菜单模块未通过验证');
      problem='NATIVE_MENU_CONTEXT';
      const candidates=document.querySelectorAll('#app-shell-sidebar [data-sidebar-chatgpt-conversation-key] a[href]');
      let ancestor;
      for(const link of candidates){
        if(link.closest('[data-cgo-chat-copy]'))continue;
        if(link.pathname.endsWith('/'+record.id)&&!link.closest('[data-app-action-sidebar-section-collapsed=true]')){problem=undefined;throw Error('目标已有原生行')}
        if(ancestor)continue;
        for(let node=fiberFor(link);node;node=node.return){
          if(node.type===Row || node.elementType===Row){ancestor=node.return;break}
        }
      }
      if(!ancestor){
        const nav=document.querySelector('#app-shell-sidebar nav[aria-label="首页"],#app-shell-sidebar nav[aria-label="Home"]');
        ancestor=nav && fiberFor(nav)?.return;
      }
      if(!ancestor)throw Error('没有找到官网侧栏上下文');
      if(!copy.isConnected)throw Error('目标已离开列表');
      problem='NATIVE_MENU_MODULES';
      // Only inherit providers outside the source row. Its ID, callbacks and hook state stay behind.
      const isPinned=await currentPin(requireHost,record);
      if(attempt!==turn||!copy.isConnected)return;
      const content=inHostProviders(React,React.createElement(Row,{conversation:record,route,isPinned}),ancestor);
      const host=document.createElement('div');
      host.dataset.cgoNativeRow=record.id;host.dataset.cgoMenuData=ready?.id===id?'prepared':'requested';
      // Anchor to the actual target row so scrolling cannot leave a clickable
      // copy over the next conversation. Never register this surface as a real chat.
      host.style.cssText='position:absolute;inset:0;z-index:2';
      if(getComputedStyle(copy).position==='static')copy.style.position='relative';
      let renderError='';
      const root=createRoot(host,{onUncaughtError:e=>{renderError=e.message}});
      function modalVisible(){return [...document.querySelectorAll('dialog[open],[role=alertdialog],[role=dialog]')]
        .some(el=>el.getClientRects().length)}
      function keepActive(){
        if(mounted?.host!==host)return;
        if(!host.isConnected){clear();return}
        // The menu closes before the native row finishes its inline edit.
        if(host.querySelector(inlineEditor)){mounted.editing=true;return}
        if(mounted.closed && !modalVisible())clear();
      }
      const watch=new MutationObserver(keepActive);
      mounted={host,root,events:new AbortController(),watch,closed:false,opened:false,editing:false};
      watch.observe(document.body,{childList:true,subtree:true});
      copy.append(host);
      flushSync(()=>root.render(content));
      if(renderError)throw Error(renderError);
      problem='NATIVE_MENU_TRIGGER';
      const trigger=host.querySelector('button[aria-haspopup=menu]');
      if(!trigger)throw Error('原生行未提供菜单触发器');
      const bound=host.querySelector('a[href]');
      if(!bound?.pathname.endsWith('/'+record.id))throw Error('组件生成的会话链接不匹配');
      const menuId=trigger.getAttribute('commandfor');
      if(!menuId)throw Error('缺少原生菜单定位信息');
      document.addEventListener('toggle',e=>{
        if(e.target.id!==menuId || e.newState!=='closed')return;
        requestAnimationFrame(()=>{
          if(mounted?.host!==host || e.target.matches(':popover-open'))return;
          mounted.closed=true;
          keepActive();
        });
      },{capture:true,signal:mounted.events.signal});
      document.addEventListener('toggle',e=>{
        if(e.target.id===menuId && e.newState==='open'){
          mounted.opened=true;host.dataset.cgoMenuOpenMs=String(Math.round(performance.now()-clickStart));
        }
      },{capture:true,signal:mounted.events.signal});
      problem='NATIVE_MENU_OPEN';
      trigger.focus({preventScroll:true});trigger.click();
      setTimeout(()=>{
        if(mounted?.host===host && !mounted.opened && turn===attempt && trigger.getAttribute('aria-expanded')!=='true' && !document.getElementById(menuId)?.matches(':popover-open')){
          report('NATIVE_MENU_OPEN');clear();button.dispatchEvent(new Event('cgo:native-row-unavailable',{bubbles:true,composed:true}));
        }
      },1500);
    }catch(error){
      if(turn===attempt&&button.isConnected){
        report(['RUNTIME_MISSING','NATIVE_MENU_MODULES'].includes(error?.message)?error.message:problem);
        clear();button.dispatchEvent(new Event('cgo:native-row-unavailable',{bubbles:true,composed:true}));
      }
    }
  });
})();
