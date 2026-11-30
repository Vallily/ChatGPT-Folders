function createSidebarNotices(anchor, readingArea){
  const stack=document.createElement('div');
  stack.dataset.cgoTabNoticeStack='';stack.hidden=true;
  stack.setAttribute('aria-live','polite');stack.setAttribute('aria-relevant','additions text');
  const regular=document.createElement('div'),pinned=document.createElement('div');
  regular.dataset.cgoTabNoticeRegular='';regular.hidden=true;
  pinned.dataset.cgoTabNoticePinned='';pinned.hidden=true;
  pinned.setAttribute('role','group');pinned.setAttribute('aria-label','置底消息');
  stack.append(regular,pinned);document.body.append(stack);
  const tones={info:'提示',success:'成功',warning:'提醒',error:'错误'};
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const entries=[];
  let frame=0,events,boundary;
  const boundsObserver=new ResizeObserver(refresh);

  function refresh(){
    if(entries.length&&!frame)frame=requestAnimationFrame(layout);
  }
  function start(){
    if(events)return;
    events=new AbortController();
    const {signal}=events;
    boundsObserver.observe(anchor);
    window.addEventListener('resize',refresh,{signal});
    window.addEventListener('scroll',refresh,{capture:true,passive:true,signal});
    reducedMotion.addEventListener('change',refresh,{signal});
  }
  function remove(entry){
    const index=entries.indexOf(entry);
    if(index<0)return;
    entries.splice(index,1);
    entry.marquee?.cancel();entry.card.remove();
    if(entries.length){refresh();return}
    cancelAnimationFrame(frame);frame=0;stack.hidden=true;
    boundsObserver.disconnect();boundary=null;events?.abort();events=null;
  }
  function dismiss(entry){
    if(entry.closing)return;
    entry.closing=true;
    clearTimeout(entry.timer);entry.abort.abort();
    const {card}=entry;
    if(!card.isConnected||stack.hidden||reducedMotion.matches){remove(entry);return}
    card.inert=true;card.setAttribute('aria-hidden','true');
    entry.marquee?.pause();
    const currentClip=getComputedStyle(card).clipPath;
    for(const animation of card.getAnimations())animation.cancel();
    const retract=card.animate([
      {clipPath:currentClip==='none'?'inset(0 0% 0 0)':currentClip},
      {clipPath:'inset(0 100% 0 0)'}
    ],{duration:155,easing:'cubic-bezier(.4,0,.65,1)',fill:'forwards'});
    const finish=()=>{retract.cancel();remove(entry)};
    void retract.finished.then(finish,finish);
  }
  function expire(entry,ms){
    clearTimeout(entry.timer);
    if(!Number.isFinite(ms))return;
    function tick(){
      const remaining=entry.started+ms-performance.now();
      if(remaining<=0){dismiss(entry);return}
      entry.timer=setTimeout(tick,Math.min(remaining,2147483647));
    }
    tick();
  }
  function setMarquee(entry){
    const excess=entry.text.getBoundingClientRect().width-entry.clip.getBoundingClientRect().width;
    const overflow=excess>1?Math.ceil(excess):0;
    const distance=reducedMotion.matches?0:overflow;
    entry.card.toggleAttribute('data-cgo-static-overflow',!distance&&overflow>0);
    if(distance===entry.distance)return;
    entry.distance=distance;entry.marquee?.cancel();
    if(!distance)return;
    const leg=Math.max(700,distance/56*1000), dwell=650, cycle=2*(leg+dwell);
    const end='translateX(-'+distance+'px)';
    entry.marquee=entry.text.animate([
      {transform:'none',offset:0},{transform:'none',offset:dwell/cycle},
      {transform:end,offset:.5},{transform:end,offset:.5+dwell/cycle},{transform:'none',offset:1}
    ],{duration:cycle,iterations:Infinity});
    if(entry.auto&&cycle>entry.lifetime){
      entry.lifetime=cycle;expire(entry,cycle);
    }
  }
  function visibleRegularEntries(){
    const ordinary=entries.filter(entry=>!entry.pinToBottom);
    const active=ordinary.filter(entry=>!entry.closing);
    const wanted=active.slice(-3);
    for(const entry of active.slice(0,-3)){
      if(!entry.retained)dismiss(entry);
    }
    // A retracting strip occupies its layer until the animation finishes.
    const visible=new Set(ordinary.filter(entry=>entry.closing&&entry.card.isConnected));
    for(const entry of wanted)if(entry.card.isConnected)visible.add(entry);
    for(let index=wanted.length-1;visible.size<3&&index>=0;index--)visible.add(wanted[index]);
    for(const entry of ordinary){
      if(entry.card.isConnected&&!visible.has(entry)){
        entry.marquee?.pause();
        entry.card.remove();
      }
    }
    return ordinary.filter(entry=>visible.has(entry));
  }
  function arrangeNotices(group,visible){
    group.hidden=!visible.length;
    let cursor=group.firstElementChild;
    for(const entry of visible){
      if(entry.card===cursor)cursor=cursor.nextElementSibling;
      else group.insertBefore(entry.card,cursor);
    }
  }
  function layout(){
    frame=0;
    if(!entries.length)return;
    const area=readingArea?.()??null;
    if(area!==boundary){
      if(boundary)boundsObserver.unobserve(boundary);
      boundary=area;
      if(boundary)boundsObserver.observe(boundary);
    }
    const anchorBox=anchor.getBoundingClientRect(), readerBox=area?.getBoundingClientRect();
    const right=readerBox?.width?Math.min(innerWidth,readerBox.right):innerWidth;
    const width=Math.max(0,Math.min(right-anchorBox.right,readerBox?.width||innerWidth));
    stack.hidden=!anchorBox.width||!anchorBox.height||width<1||
      anchorBox.bottom<=0||anchorBox.top>=innerHeight;
    if(stack.hidden)return;
    stack.style.left=anchorBox.right+'px';
    stack.style.width=width+'px';
    const bottom=Math.max(0,innerHeight-anchorBox.bottom+(anchorBox.height-34)/2);
    stack.style.bottom=bottom+'px';
    stack.style.maxHeight=Math.max(0,innerHeight-bottom-4)+'px';
    const normal=visibleRegularEntries(),bottomRows=entries.filter(entry=>entry.pinToBottom);
    arrangeNotices(regular,normal);arrangeNotices(pinned,bottomRows);
    // Reversed flex items overflow upward, which scrollHeight omits before scrolling is enabled.
    const pinnedHeight=bottomRows.length?pinned.firstElementChild.getBoundingClientRect().bottom-
      pinned.lastElementChild.getBoundingClientRect().top:0;
    const scrollable=pinnedHeight>pinned.clientHeight+1;
    pinned.toggleAttribute('data-cgo-notice-overflow',scrollable);
    if(scrollable)pinned.tabIndex=0;else pinned.removeAttribute('tabindex');
    for(const entry of [...normal,...bottomRows]){
      if(entry.closing)continue;
      setMarquee(entry);
      if(entry.marquee?.playState==='paused')entry.marquee.play();
      if(!entry.shown){
        entry.shown=true;
        if(!reducedMotion.matches)entry.card.animate([
          {clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0 0 0 0)'}
        ],{duration:190,easing:'cubic-bezier(.2,.75,.3,1)'});
      }
    }
  }
  function show({text,tone='info',duration,signal,dismissOnClick=true,onClick,pinToBottom=false}){
    const value=String(text??'').trim();
    if(!value||signal?.aborted)return {dismiss(){},updateText(){}};
    if(duration!==undefined&&duration!==Infinity&&(!Number.isFinite(duration)||duration<0))
      throw new RangeError('消息时长须为非负毫秒数或 Infinity');
    if(!Object.hasOwn(tones,tone))tone='info';
    const interactive=dismissOnClick||typeof onClick==='function';
    const card=document.createElement(interactive?'button':'div');
    if(interactive)card.type='button';
    card.dataset.cgoTabNotice=tone;card.title=value;
    card.setAttribute('aria-label',tones[tone]+'。'+value);
    const clip=document.createElement('span');clip.dataset.cgoTabNoticeClip='';
    const label=document.createElement('span');label.dataset.cgoTabNoticeText='';label.textContent=value;
    clip.append(label);card.append(clip);
    const auto=duration===undefined&&!signal;
    const lifetime=duration??(signal?Infinity:Math.max(2500,1100+Array.from(value).length*115));
    const entry={card,clip,text:label,auto,lifetime,pinToBottom,retained:!!signal||lifetime===Infinity,
      started:performance.now(),abort:new AbortController()};
    const close=()=>dismiss(entry);
    if(interactive)card.onclick=()=>{
      if(entry.closing)return;
      if(dismissOnClick)close();
      onClick?.();
    };
    entries.push(entry);
    signal?.addEventListener('abort',close,{once:true,signal:entry.abort.signal});
    start();expire(entry,lifetime);refresh();
    return {dismiss:close,updateText(text){
      const next=String(text??'').trim();
      if(entry.closing||!next||label.textContent===next)return;
      label.textContent=next;card.title=next;card.setAttribute('aria-label',tones[tone]+'。'+next);refresh();
    }};
  }
  return {show,refresh};
}

function createSidebarTabDock(tablist,{autoHide,icon,onChange}){
  const dock=document.createElement('div');
  dock.className='tab-dock';
  const viewport=document.createElement('div');
  viewport.className='tab-bar-viewport';
  const bar=document.createElement('div');
  bar.className='tab-bar';bar.id='cgo-tab-bar';
  function control(label,className,symbol){
    const button=document.createElement('button');
    button.type='button';button.className=className;button.setAttribute('aria-label',label);
    if(symbol){icon(button,symbol);organizerActionHint(button,label)}
    return button;
  }
  const edge=control('展开页签栏','tab-edge');
  edge.setAttribute('aria-controls',bar.id);
  const collapse=control('自动收起页签栏','tab-dock-action','arrow');
  const pin=control('固定页签栏','tab-dock-action','pin');
  bar.append(tablist,collapse,pin);viewport.append(bar);dock.append(viewport,edge);
  const popovers=new Map();
  let expanded,inside=false,timer;
  function sync(){
    dock.toggleAttribute('data-auto-hide',autoHide);
    bar.inert=!expanded;edge.hidden=expanded;
    edge.setAttribute('aria-expanded',String(expanded));
    collapse.hidden=autoHide;pin.hidden=!autoHide;
  }
  function setExpanded(value,focusEdge=false){
    clearTimeout(timer);
    expanded=value;
    if(!expanded){
      if(focusEdge||bar.matches(':focus-within')){
        edge.hidden=false;
        edge.focus({preventScroll:true});
      }
      for(const [surface,owns] of popovers){
        if(owns()&&surface.matches(':popover-open'))surface.hidePopover();
      }
    }
    sync();
  }
  function closeAfterLeave(){
    clearTimeout(timer);
    if(!autoHide||!expanded||inside||bar.querySelector(':focus-visible')||
       [...popovers].some(([surface,owns])=>owns()&&surface.matches(':popover-open')))return;
    timer=setTimeout(()=>setExpanded(false),220);
  }
  function setAutoHide(value){
    if(value===autoHide)return;
    const restoreFocus=pin.matches(':focus-visible');
    autoHide=value;setExpanded(!value);
    if(!value&&restoreFocus)collapse.focus({preventScroll:true});
  }
  dock.addEventListener('pointerenter',event=>{
    if(event.pointerType==='touch')return;
    inside=true;clearTimeout(timer);
    if(autoHide&&!expanded&&event.buttons===0)timer=setTimeout(()=>setExpanded(true),95);
  });
  dock.addEventListener('pointerleave',()=>{inside=false;closeAfterLeave()});
  bar.addEventListener('focusin',()=>clearTimeout(timer));
  bar.addEventListener('focusout',()=>queueMicrotask(closeAfterLeave));
  edge.onclick=event=>{
    setExpanded(true);
    if(event.detail===0)tablist.querySelector('[aria-selected=true]')?.focus({preventScroll:true});
  };
  collapse.onclick=()=>onChange(true);
  pin.onclick=()=>onChange(false);
  bar.addEventListener('keydown',event=>{
    if(event.key!=='Escape'||!autoHide||event.defaultPrevented)return;
    event.preventDefault();setExpanded(false,true);
  });
  document.addEventListener('pointerdown',event=>{
    if(!autoHide||!expanded||!dock.isConnected||event.composedPath().includes(dock))return;
    if([...popovers].some(([surface,owns])=>owns()&&event.composedPath().includes(surface)))return;
    setExpanded(false);
  });
  setExpanded(!autoHide);
  return {
    element:dock,setAutoHide,
    reset(){inside=false;setExpanded(!autoHide)},
    watchPopover(surface,owns=()=>true){
      popovers.set(surface,owns);
      surface.addEventListener('beforetoggle',event=>{
        if(owns()&&event.newState==='open')clearTimeout(timer);
      });
      surface.addEventListener('toggle',()=>{
        if(expanded)closeAfterLeave();
      });
    }
  };
}

function createSidebarTabMenu(tablist,{activeView,onSelect,readingArea,itemsFor,tabDock}){
  const tabs=[...tablist.querySelectorAll('[role=tab]')];
  const menu=document.createElement('div');
  menu.dataset.cgoTabContextMenu='';menu.popover='auto';menu.setAttribute('role','menu');
  document.body.append(menu);
  tabDock?.watchPopover(menu);
  const notices=createSidebarNotices(tabDock?.element??tablist,readingArea);
  let current=activeView, scope=new AbortController(), owner;
  function syncSelection(){
    for(const tab of tabs){
      const selected=tab.dataset.view===current;
      tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;
      if(itemsFor(tab.dataset.view).length)tab.setAttribute('aria-haspopup','menu');
      else tab.removeAttribute('aria-haspopup');
    }
  }
  function closeMenu(restoreFocus=false){
    if(!menu.matches(':popover-open'))return;
    const trigger=owner;menu.hidePopover();
    if(restoreFocus&&trigger?.isConnected)trigger.focus({preventScroll:true});
  }
  function select(view){
    closeMenu();
    if(view!==current){scope.abort();scope=new AbortController();current=view;}
    syncSelection();onSelect(view);
  }
  function openMenu(event,tab,keyboard=false){
    const view=tab.dataset.view;
    if(!itemsFor(view).length)return;
    event.preventDefault();
    select(view);
    const context={view,tab,signal:scope.signal,notify:notices.show};
    const items=itemsFor(view);
    menu.replaceChildren();
    menu.setAttribute('aria-label',view+'页签操作');
    for(const item of items){
      const control=document.createElement('button');
      control.type='button';control.setAttribute('role','menuitem');
      control.textContent=item.label;control.tabIndex=-1;control.disabled=!!item.disabled;
      control.onclick=()=>{
        closeMenu(true);
        if(!context.signal.aborted)item.run(context);
      };
      menu.append(control);
    }
    const rect=tab.getBoundingClientRect();
    const x=keyboard?rect.left:event.clientX,y=keyboard?rect.top:event.clientY;
    owner=tab;
    menu.showPopover({source:tab});
    menu.style.left=Math.max(4,Math.min(x,innerWidth-menu.offsetWidth-4))+'px';
    menu.style.top=Math.max(4,y+menu.offsetHeight+5<innerHeight?y:Math.min(y-menu.offsetHeight,innerHeight-menu.offsetHeight-4))+'px';
    menu.querySelector('button:enabled')?.focus({preventScroll:true});
  }
  for(const tab of tabs){
    const view=tab.dataset.view;
    tab.addEventListener('click',()=>select(view));
    tab.addEventListener('contextmenu',event=>openMenu(event,tab,!event.clientX&&!event.clientY));
  }
  tablist.addEventListener('keydown',event=>{
    const index=tabs.indexOf(event.target);
    if(index<0)return;
    if(event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10')){
      openMenu(event,event.target,true);return;
    }
    const next={ArrowRight:(index+1)%tabs.length,ArrowLeft:(index+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1}[event.key];
    if(next===undefined)return;
    event.preventDefault();tabs[next].focus();select(tabs[next].dataset.view);
  });
  menu.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();closeMenu(true);return}
    if(event.key==='Tab'){closeMenu(true);return}
    const choices=[...menu.querySelectorAll('button:enabled')];
    const index=choices.indexOf(event.target);
    const next={ArrowDown:(index+1)%choices.length,ArrowUp:(index+choices.length-1)%choices.length,Home:0,End:choices.length-1}[event.key];
    if(next!==undefined){event.preventDefault();choices[next]?.focus()}
  });
  syncSelection();
  return {closeMenu,refresh:notices.refresh,notify:notices.show};
}
