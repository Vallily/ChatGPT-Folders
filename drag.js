/* The public sidebar bundle renders this shell around its DragOverlay label. */
function sidebarDragPreview(row) {
  const node=(cls)=>{const el=document.createElement('div');el.className=cls;return el};
  const preview=node('sidebar-navigation pointer-events-none fixed left-0 top-0');
  preview.dataset.cgoPreview='';preview.setAttribute('aria-hidden','true');
  const box=node('relative flex w-fit max-w-80 flex-col gap-1');
  const surface=node('overflow-hidden sidebar-item border border-default bg-surface-secondary opacity-70 shadow-lg');
  const content=node('flex h-[var(--height-token-row)] max-w-80 items-center gap-2 px-2 text-base text-default');
  const label=document.createElement('span');label.className='min-w-0 truncate';
  label.textContent=row.getAttribute('aria-label')||row.querySelector('a')?.textContent||row.textContent;
  const leading=node('flex size-5 shrink-0 items-center justify-center');
  const glyph=row.getAttribute('aria-expanded')==='true'?'opened':'folder';
  const image=row.matches('[data-cgo-folder-row]')?row.querySelector('[data-cgo-folder-glyph='+glyph+'] svg'):
    row.matches('[data-pick-id]')?row.querySelector('svg'):null;
  if(image)leading.append(image.cloneNode(true));
  else{
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 20 20');svg.setAttribute('class','size-5');
    const use=document.createElementNS(svg.namespaceURI,'use');
    const ref=document.querySelector('#app-shell-sidebar use[href*="#codex-icon-"]')?.getAttribute('href');
    svg.setAttribute('viewBox','0 0 16 16');
    use.setAttribute('href',(ref?.split('#')[0]??'')+'#codex-icon-chat-bubble-light-16');
    use.setAttribute('fill','currentColor');svg.append(use);leading.append(svg);
  }
  content.append(leading,label);surface.append(content);box.append(surface);preview.append(box);
  preview.style.setProperty('--height-token-row',getComputedStyle(row).getPropertyValue('--height-token-row')||row.getBoundingClientRect().height+'px');
  return preview;
}

function enableRowDrag(area,{source,start,hover,drop,end,hitTest,scroller:findScroller}) {
  area.addEventListener('dragstart',e=>{if(source(e.composedPath()[0]))e.preventDefault()});
  area.addEventListener('pointerdown',down=>{
    if(!down.isPrimary||down.button!==0)return;
    const row=source(down.composedPath()[0]);if(!row)return;
    const listeners=new AbortController(),options={signal:listeners.signal,capture:true};
    const touch=down.pointerType==='touch',bounds=row.getBoundingClientRect();
    let active=false,x=down.clientX,y=down.clientY,frame=0,timer,preview;
    function update(){
      const hit=hitTest(x,y);
      preview.style.transform='translate('+ (bounds.left+x-down.clientX)+'px,'+(bounds.top+y-down.clientY)+'px)';
      hover(hit,y,x);
      const scroller=findScroller(hit);if(!scroller)return;
      const rect=scroller.getBoundingClientRect(),edge=28;
      const delta=Math.max(0,y-rect.bottom+edge)-Math.max(0,rect.top+edge-y);
      const was=scroller.scrollTop;scroller.scrollTop+=Math.sign(delta)*Math.ceil(Math.abs(delta)/3);
      if(was!==scroller.scrollTop)frame=requestAnimationFrame(update);
    }
    function activate(){
      if(active||!row.isConnected)return;
      active=true;start(row);row.setPointerCapture(down.pointerId);
      row.classList.add('opacity-20');preview=sidebarDragPreview(row);(row.closest('dialog')??document.body).append(preview);update();
    }
    function move(e){
      if(e.pointerId!==down.pointerId)return;
      x=e.clientX;y=e.clientY;
      const distance=Math.hypot(x-down.clientX,y-down.clientY);
      if(!active){
        if(touch){if(distance>5)finish(false,e);return}
        if(distance<=6)return;
        activate();return;
      }
      cancelAnimationFrame(frame);update();
    }
    function finish(commit,e){
      if(e.pointerId!==undefined&&e.pointerId!==down.pointerId)return;
      listeners.abort();clearTimeout(timer);cancelAnimationFrame(frame);
      if(!active)return;
      const guard=new AbortController();
      window.addEventListener('click',click=>{if(click.detail){click.preventDefault();click.stopImmediatePropagation()}guard.abort()},{capture:true,signal:guard.signal});
      window.addEventListener('pointerdown',()=>guard.abort(),{capture:true,once:true,signal:guard.signal});
      if(row.hasPointerCapture(down.pointerId))row.releasePointerCapture(down.pointerId);
      try{if(commit)drop(hitTest(e.clientX,e.clientY),e.clientY,e.clientX)}
      finally{row.classList.remove('opacity-20');preview.remove();end()}
    }
    if(touch){
      timer=setTimeout(activate,250);
      row.addEventListener('touchmove',e=>{if(active && e.cancelable)e.preventDefault()},{passive:false,signal:listeners.signal});
    }
    window.addEventListener('pointermove',move,options);
    window.addEventListener('pointerup',e=>finish(true,e),options);
    window.addEventListener('pointercancel',e=>finish(false,e),options);
    window.addEventListener('blur',e=>finish(false,e),{signal:listeners.signal});
    window.addEventListener('keydown',e=>{if(active&&e.key==='Escape'){e.preventDefault();finish(false,e)}},options);
  });
}
// The middle of a branch accepts children; the upper/lower edges of its row reorder siblings.
function folderDropDestination(tree,space,moving,region,row,x,y){
  const owner=region.dataset.folderRegion??null;
  if(owner===moving.id)return null;
  let parent=owner,node=region,zone=owner?'inside':'root',before;
  const r=row?.getBoundingClientRect();
  if(r&&x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom){
    const fraction=(y-r.top)/r.height;
    if(fraction<.24||fraction>.76){
      const target=tree.folders.find(f=>f.id===owner);if(!target)return null;
      parent=target.parent;node=row;zone=fraction<.24?'before':'after';
      const siblings=parent===null?orderedRoots(tree,space):tree.folders.filter(f=>f.parent===parent);
      before=zone==='before'?owner:siblings[siblings.indexOf(target)+1]?.id;
    }
  }
  for(let id=parent;id;id=tree.folders.find(f=>f.id===id)?.parent)if(id===moving.id)return null;
  if(parent===moving.parent&&(zone==='root'||zone==='inside'))return null;
  return {parent,node,zone,before};
}
/* Observe an already-active host gesture. The site owns pickup, preview,
   scroll and cancellation; only an explicit local folder is a new destination. */
function attachNativeFolderDrop({source,targetAt,highlight,commit,finish}) {
  window.addEventListener('pointerdown',down=>{
    if(down.button!==0 || !down.isPrimary)return;
    const sourceRow=source(down.composedPath()[0]);
    if(!sourceRow)return;
    const item=sourceRow.closest('[data-sidebar-chatgpt-conversation-key]');
    if(!item)return;
    const id=sourceRow.dataset.cgoChat;
    const events=new AbortController(),opts={capture:true,signal:events.signal};
    let active=false,x=down.clientX,y=down.clientY,frame=0,over=null,closing=false;
    function hostActive(){
      return item.hasAttribute('inert') && item.getAttribute('aria-pressed')==='true' ||
        !!document.querySelector('[data-sidebar-drag-cover]') &&
        !!document.querySelector('.sidebar-navigation .sidebar-item.opacity-70.shadow-lg,[data-sidebar-thread-drag-overlay]');
    }
    function update(){
      frame=0;
      if(!active)active=hostActive();
      if(!active)return;
      const next=targetAt(x,y);
      if(over!==next){over=next;highlight(over)}
    }
    function cleanup(){
      events.abort();cancelAnimationFrame(frame);finish();
    }
    window.addEventListener('pointermove',e=>{
      if(e.pointerId!==down.pointerId)return;
      x=e.clientX;y=e.clientY;if(!frame)frame=requestAnimationFrame(update);
    },opts);
    window.addEventListener('pointerup',e=>{
      if(e.pointerId!==down.pointerId)return;
      const target=targetAt(e.clientX,e.clientY);
      const picked=hostActive();
      if(picked && target){
        closing=true;
        // The host PointerSensor detaches its pointer-up handler on Escape.
        document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}));
        // React may flush the visual overlay at the end of this event turn.
        requestAnimationFrame(()=>{
          const cleared=!hostActive();
          if(cleared && target.isConnected)commit(id,target);
          else if(!cleared)reportHostCompatibility('DRAG_CANCEL');
        });
      }else{
        if(target && sourceRow.isConnected && Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)>=10)
          reportHostCompatibility('DRAG_SIGNAL');
      }
      cleanup();
    },opts);
    window.addEventListener('pointercancel',e=>{if(e.pointerId===down.pointerId)cleanup()},opts);
    window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!closing)cleanup()},opts);
    window.addEventListener('blur',cleanup,{signal:events.signal});
  },true);
}
