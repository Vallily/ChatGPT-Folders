/* Observe conversation metadata. Native requests run untouched. */
(() => {
  function reportRouter(){
    document.dispatchEvent(new CustomEvent('cgo:host-compatibility',{detail:'ROUTER_UNAVAILABLE'}));
  }
  document.addEventListener('cgo:check-host-compatibility',()=>{
    if(typeof window.__reactRouterDataRouter?.navigate!=='function')reportRouter();
  },{once:true});
  // Verified in the host's public React Router bundle. Use its own SPA transition.
  document.addEventListener('cgo:navigate', event => {
    const path=event.detail;
    if(typeof path!=='string'||!/^\/(?:g\/g-p-[\w-]+\/)?c\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(path))return;
    const failed=()=>{
      reportRouter();
      document.dispatchEvent(new Event('cgo:navigation-unavailable'));
    };
    const router=window.__reactRouterDataRouter;
    if(typeof router?.navigate!=='function'){failed();return}
    try{Promise.resolve(router.navigate(path)).catch(failed)}catch{failed()}
  });
  // The live toast viewport owns the registered Sonner service. Use its success
  // action only; a host update without this component falls back to sidebar text.
  document.addEventListener('cgo:toast-success',event=>{
    if(typeof event.detail!=='string' || !event.detail || !event.cancelable)return;
    const host=document.querySelector('.codex-toast-area');
    if(!host)return;
    const key=Object.getOwnPropertyNames(host).find(k=>k.startsWith('__reactFiber$'));
    for(let node=host[key],depth=0;node&&depth<12;node=node.return,depth++){
      const props=node.memoizedProps;
      if(typeof props?.toasterId!=='string'||typeof props.toaster?.success!=='function')continue;
      try{
        props.toaster.success(event.detail,{variant:'chatgptSuccess'});
        event.preventDefault();
      }catch{}
      return;
    }
  });
  const nativeFetch = window.fetch;
  const endpoint = '/backend-api/conversations';
  let workspace = '';
  let rows = new Map();
  let sequence = 0;
  let firstSend=0;
  const archiveStates=new Map();
  function publishArchive(items){
    const changes=[];
    for(const item of items){
      const prev=archiveStates.get(item.id);
      if(prev && prev.at>item.at)continue;
      archiveStates.set(item.id,item);
      changes.push(item);
      if(item.archived)rows.delete(item.id);
    }
    if(changes.length)emitArchive(changes);
  }
  function emitArchive(items){
    document.dispatchEvent(new CustomEvent('cgo:archive',{detail:JSON.stringify({workspace,items})}));
  }
  const emit = detail => document.dispatchEvent(new CustomEvent('cgo:index',{detail:JSON.stringify(detail)}));
  function snapshot() { emit({workspace,rows:[...rows.values()]});emitArchive([...archiveStates.values()]); }
  document.addEventListener('cgo:read-index',snapshot);
  window.fetch = function(input,init) {
    const method=(init?.method ?? input?.method ?? 'GET').toUpperCase();
    const at=performance.timeOrigin+performance.now();
    let patchBody;
    if(method==='PATCH'){
      try{
        const target=new URL(input instanceof Request?input.url:input,location.href);
        if(target.origin===location.origin && /^\/backend-api\/conversation\/(?:id\/)?[\da-f-]{36}$/.test(target.pathname)){
          if(typeof init?.body==='string')patchBody=init.body;
          else if(input instanceof Request && !init?.body)patchBody=input.clone().text().catch(()=>null);
        }
      }catch{}
    }
    const result = nativeFetch.apply(this,arguments);
    try {
      const url = new URL(input instanceof Request ? input.url : input, location.href);
      if (url.origin !== location.origin || !url.pathname.startsWith('/backend-api/')) return result;
      const headers = init?.headers ?? (input instanceof Request ? input.headers : null);
      const account = headers && new Headers(headers).get('ChatGPT-Account-Id');
      if (account && account !== workspace) {
        if(workspace)document.dispatchEvent(new Event('cgo:pins-changed'));
        workspace = account;
        rows.clear();archiveStates.clear();
        sequence++;
        snapshot();
      }
      if(method==='POST' && /^\/backend-api\/(?:f\/)?conversation\/?$/.test(url.pathname) &&
          new URLSearchParams(location.search).get('temporary-chat')!=='true'){
        const token=++firstSend,scope=sequence;
        document.dispatchEvent(new CustomEvent('cgo:first-send',{detail:String(token)}));
        const complete=ok=>{
          if(scope===sequence)document.dispatchEvent(new CustomEvent('cgo:first-send-result',{detail:JSON.stringify({token,ok})}));
        };
        result.then(response=>complete(response.ok),()=>complete(false));
      }
      if(/^(POST|PUT|PATCH|DELETE)$/.test(method) && /^\/backend-api\/pins(?:\/[^/]+)?\/?$/.test(url.pathname)){
        const scope=sequence;
        result.then(async response=>{
          if(!response.ok||scope!==sequence)return;
          const ack=response.status===204?null:await response.clone().json().catch(()=>null);
          if(scope===sequence&&ack?.success!==false&&!ack?.error)document.dispatchEvent(new Event('cgo:pins-changed'));
        }).catch(()=>{});
      }
      const detail=url.pathname.match(/^\/backend-api\/conversation\/(?:id\/)?([\da-f-]{36})$/i);
      if(detail){
        const scope=sequence;
        result.then(async response=>{
          if(scope!==sequence)return;
          let status;
          if(response.ok && method==='PATCH' && patchBody){
            const patch=JSON.parse(await patchBody);
            const archived=patch?.is_archived;
            const title=typeof patch?.title==='string'?patch.title.trim():'';
            const project=Object.hasOwn(patch??{},'gizmo_id')?patch.gizmo_id:patch?.project_id;
            const hasProject=project===null||typeof project==='string'&&/^g-p-[\w-]+$/.test(project);
            const deleted=patch?.is_visible===false;
            const starred=typeof patch?.is_starred==='boolean';
            if((typeof archived==='boolean'||title||hasProject||deleted||starred) && scope===sequence){
              const ack=response.status===204?null:await response.clone().json().catch(()=>null);
              if(scope===sequence && ack?.success!==false && !ack?.error){
                const id=detail[1];
                if(typeof archived==='boolean')publishArchive([{id,archived,at}]);
                if(title){
                  const row=rows.get(id);
                  if(row)rows.set(id,{...row,title});
                  document.dispatchEvent(new CustomEvent('cgo:title',{detail:JSON.stringify({id,title,workspace,at})}));
                }
                if(hasProject){
                  const row=rows.get(id);
                  if(row)rows.set(id,{...row,project});
                  document.dispatchEvent(new CustomEvent('cgo:project',{detail:JSON.stringify({id,project,workspace,at})}));
                }
                if(deleted)status='deleted';
                if(starred)document.dispatchEvent(new Event('cgo:pins-changed'));
              }
            }
          }
          if(response.ok && method==='DELETE')status='deleted';
          else if(response.ok && method==='GET')status='available';
          else if(response.status===403)status='unavailable';
          else if([404,410].includes(response.status)){
            const body=await response.clone().json().catch(()=>({}));
            status=body.detail?.code==='conversation_deleted'?'deleted':'unavailable';
          }
          if(status && scope===sequence){
            if(status==='deleted')rows.delete(detail[1]);
            document.dispatchEvent(new CustomEvent('cgo:availability',{detail:JSON.stringify({id:detail[1],workspace,status})}));
          }
        }).catch(()=>{});
      }
      if (url.pathname !== endpoint || (init?.method ?? input?.method ?? 'GET').toUpperCase() !== 'GET') return result;
      const epoch = sequence;
      result.then(async response => {
        if (!response.ok || epoch !== sequence) return;
        const data = await response.clone().json();
        if (epoch !== sequence || !Array.isArray(data.items)) return;
        const archiveFilter=url.searchParams.get('is_archived');
        const archivedPage=archiveFilter==='true';
        publishArchive(data.items.filter(item=>item?.id && !item.is_temporary_chat && item.source!=='codex' &&
          (typeof item.is_archived==='boolean'||archiveFilter==='true'||archiveFilter==='false'))
          .map(item=>({id:item.id,archived:archivedPage||item.is_archived===true,at})));
        if(archivedPage)return;
        const changed=[];
        for (const item of data.items) {
          if (!item?.id || archiveStates.get(item.id)?.archived || !item.title || item.is_temporary_chat || item.source === 'codex') continue;
          const project = item.gizmo_id ?? item.project_id;
          const next={id:item.id,title:item.title,updated:item.update_time,
            archived:item.is_archived===true,project:typeof project==='string'?project:null};
          const prev=rows.get(item.id);
          if(prev&&prev.title===next.title&&prev.updated===next.updated&&prev.archived===next.archived&&prev.project===next.project)continue;
          rows.set(item.id,next);changed.push(next);
        }
        if(changed.length)emit({workspace,rows:changed});
      }).catch(()=>{});
    } catch { /* A change in host request shape must not interrupt ChatGPT. */ }
    return result;
  };
})();
