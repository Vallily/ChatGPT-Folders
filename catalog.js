function confirmHostChatRecords(items,idOf=row=>row.id){
  return items.every(row=>row && (row.source==='codex'||row.is_temporary_chat||row.is_archived===true||
    (/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(idOf(row)) && typeof row.title==='string')));
}
function incompatibleCatalog(code,message){
  reportHostCompatibility(code);
  return Error(message);
}
async function catalogCursors(request,path,params,visit){
    const seen=new Set();let cursor;
    do{
      const query=new URLSearchParams(params);if(cursor)query.set('cursor',cursor);
      const page=await request(path+'?'+query);
      if(!Array.isArray(page?.items) || (page.cursor!=null && typeof page.cursor!=='string'))
      throw incompatibleCatalog('PROJECT_FORMAT','项目目录结构已变化');
      await visit(page.items);
      cursor=page.cursor;
      if(cursor&&seen.has(cursor))throw incompatibleCatalog('PROJECT_FORMAT','项目分页游标重复，请稍后重试');
      seen.add(cursor);
    }while(cursor);
  }

// Metadata only; requests use the current signed-in workspace and never save credentials.
async function catalogPages(request, accept, progress) {
  const size=50;
  async function activeChats(){
    let offset=0;
    const seen=new Set();
    while(true){
      const data=await request('/backend-api/conversations?'+new URLSearchParams({offset,limit:size,order:'updated',is_archived:false}));
      if(!Array.isArray(data?.items)||!confirmHostChatRecords(data.items))
        throw incompatibleCatalog('HISTORY_FORMAT','聊天目录结构已变化，已保留原缓存');
      if(!data.items.length)return;
      const signature=data.items.map(i=>i.id).join(',');
      if(seen.has(signature))throw incompatibleCatalog('HISTORY_PAGING','官网重复返回同一页，请稍后重试');
      seen.add(signature);
      accept(data.items,null,false);offset+=data.items.length;progress();
    }
  }
  await activeChats();
  const projects=new Set();
  await catalogCursors(request,'/backend-api/gizmos/snorlax/sidebar',{limit:20,conversations_per_gizmo:1},async items=>{
    for(const item of items){
      const id=item?.gizmo?.gizmo?.id??item?.gizmo?.id??item?.id;
      if(typeof id!=='string')throw incompatibleCatalog('PROJECT_FORMAT','官网项目标识无法识别');
      if(/^g-p-[\w-]+$/.test(id))projects.add(id);
    }
  });
  for(const project of projects){
    await catalogCursors(request,'/backend-api/gizmos/'+project+'/conversations',{limit:size},async items=>{
      if(!confirmHostChatRecords(items,row=>row.id??row.conversation_id))
        throw incompatibleCatalog('PROJECT_FORMAT','官网项目成员格式无法识别');
      accept(items,project);progress();
    });
  }
}
