/* Recreate only the presentation of an unmounted row. Never copy conversation
   identifiers, native commands, React state, or an existing chat's listeners. */
function chatPresentation(sample,chat,{navigate,create,menu,icon}){
  const row=document.createElement('div');
  row.dataset.cgoChatCopy='';row.dataset.chat=chat.id;
  const original=sample?.closest('[role=group]');
  row.className=original?.className || 'group sidebar-item relative flex items-center text-sm hover:bg-secondary-ghost-hover h-[var(--height-token-row)]';
  row.setAttribute('role','group');
  const link=document.createElement('a');
  link.className=sample?.className || 'flex flex-1 min-w-0 truncate';
  link.draggable=false;link.href=chat.path;
  let title=chat.title;
  if(chat.availability==='deleted'){title+='（已删除）';link.removeAttribute('href')}
  else{
    link.onclick=e=>navigate(e,chat);
    if(chat.availability==='unavailable')title+='（暂不可访问）';
    else if(chat.archived)title+='（已归档）';
  }
  link.setAttribute('aria-label',title);link.title=title;
  function hull(el,to){
    const copy=document.createElement(el.localName);
    copy.className=el.className;to.append(copy);return copy;
  }
  function path(parent,leaf,out){
    const trail=[];for(let n=leaf;n&&n!==parent;n=n.parentElement)trail.unshift(n);
    for(const n of trail)out=hull(n,out);
    return out;
  }
  const titleSlot=document.createElement('span');titleSlot.dataset.cgoChatTitle='';
  const titleLeaf=sample?.querySelector('[data-marquee-content]') || sample?.firstElementChild;
  const text=titleLeaf?path(sample,titleLeaf,titleSlot):hull(document.createElement('span'),titleSlot);
  text.dataset.cgoChatTitleText='';text.textContent=title;link.append(titleSlot);
  if(menu){
    let hovered=false,focused=false,requested=false;
    function updateMarquee(){
      if(!hovered&&!focused){
        if(requested)titleSlot.dispatchEvent(new Event('cgo:hide-native-title',{bubbles:true,composed:true}));
        requested=false;return;
      }
      if(requested)return;
      const viewport=Math.min(link.getBoundingClientRect().width,titleSlot.firstElementChild.getBoundingClientRect().width);
      const width=Math.max(text.scrollWidth,text.getBoundingClientRect().width);
      if(viewport>0 && width>viewport+1){
        requested=true;
        titleSlot.dispatchEvent(new Event('cgo:show-native-title',{bubbles:true,composed:true}));
      }
    }
    row.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch'){hovered=true;updateMarquee()}});
    row.addEventListener('pointerleave',()=>{hovered=false;updateMarquee()});
    link.addEventListener('focus',()=>{focused=link.matches(':focus-visible');updateMarquee()});
    link.addEventListener('blur',()=>{focused=false;updateMarquee()});
  }
  const menuSource=original?.querySelector('button[aria-haspopup=menu]');
  const pin=original?.querySelector('button[data-cgo-pin],button:not([aria-haspopup]):not([data-cgo-create])');
  const rail=pin?.parentElement ?? menuSource?.parentElement;
  function actions(parent){
    for(const [source,symbol,label,fn] of [[pin||menuSource,'folderPlus','新建文件夹',create],[menuSource,'options','聊天操作',menu]]){
      const b=document.createElement('button');b.type='button';if(fn)organizerActionHint(b,symbol==='options'?'More':label);b.setAttribute('aria-label',label);
      if(symbol==='options')b.setAttribute('aria-haspopup','menu');
      b.className=source?.className||'rounded-md hover:bg-secondary-ghost-hover';
      for(const attr of ['data-color','data-variant','data-size','data-uniform','data-pill'])if(source?.hasAttribute(attr))b.setAttribute(attr,source.getAttribute(attr));
      const inner=document.createElement('span');inner.className=source?.firstElementChild?.className||'';icon(inner,symbol);b.append(inner);b.onclick=e=>{e.stopPropagation();fn(b)};
      parent.append(b);
    }
  }
  function build(node,out){
    for(const child of node.children){
      if(child===sample)out.append(link);
      else if(child===rail)actions(hull(child,out));
      else if(child.contains(sample)||(rail&&child.contains(rail)))build(child,hull(child,out));
    }
  }
  if(original){build(original,row);if(!row.querySelector('button'))actions(row)}
  else {row.append(link);actions(row)}
  return row;
}
/* Layout tokens observed in the website's project dialog. Controls only run
   local callbacks; creating a folder must never submit a native project form. */
function organizeDialog(dialog,form,title,field,actions,save,cancel){
  const native=document.querySelector('[role=dialog].codex-dialog');
  const frame=native?.className || 'codex-dialog fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 outline-none text-default ring-[0.5px] ring-border shadow-lg bg-surface-elevated-secondary/90 backdrop-blur-xl rounded-2xl max-w-[92vw] overflow-hidden w-lg';
  dialog.className=frame;
  dialog.style.cssText='margin:0;padding:0;border:0;inset-inline-end:auto;bottom:auto';
  form.className='flex flex-col text-base leading-normal tracking-normal gap-0 overflow-y-auto';
  const header=document.createElement('div');
  header.className='flex min-h-13 shrink-0 items-center py-2 ps-4 pe-13 select-none pointer-coarse:min-h-14';
  title.className=native?.querySelector('h2')?.className||'text-heading-sm leading-7 font-normal text-default';
  header.append(title);
  const body=document.createElement('div');body.className='flex min-h-0 flex-col gap-2 overflow-y-auto px-4 pt-2';
  if(field){
    const wrap=document.createElement('div');wrap.className='min-w-0 border border-default text-default w-full h-10 overflow-hidden rounded-xl bg-primary-soft text-sm px-3 flex items-center focus-within:border-ring';
    field.className='min-w-0 bg-transparent outline-none placeholder:text-tertiary focus:!outline-none flex-1 h-full';
    wrap.append(field);body.append(wrap);
  }
  const detail=form.querySelector('p');if(detail)body.append(detail);
  actions.className='flex shrink-0 flex-wrap items-center justify-end gap-2 p-4 select-none';
  const base='no-drag cursor-interaction items-center select-none disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-ring whitespace-nowrap flex border gap-1 rounded-full min-h-9 px-3 text-sm font-medium';
  save.className=base+(field?' border-default bg-primary-solid not-disabled:hover:bg-primary-solid-hover text-primary-solid':' border-transparent bg-red-600 hover:bg-red-700 text-white');
  cancel.className=base+' border-default text-default hover:bg-secondary-ghost-hover';
  form.replaceChildren(header,body,actions);
}
