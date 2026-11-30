/* Appearance comes from the live sidebar menu. Some versions mount items only
   after the first open, so keep the last observed row classes for that session. */
function organizerMenuSkin(surface, sidebar) {
  const source=sidebar?.querySelector('[data-native-menu-surface]');
  surface.className=source?.className ||
    'min-w-[180px] rounded-2xl bg-surface-elevated-secondary p-[var(--app-menu-gutter,var(--spacing))] text-default shadow-lg ring-[0.5px] ring-border';
  Object.assign(surface.style,{position:'fixed',inset:'auto',margin:'0'});
  const list=document.createElement('div');
  list.className=source?.querySelector('[role=menu]')?.className || 'flex flex-col overflow-y-auto overscroll-contain';
  surface.replaceChildren(list);
  return list;
}
// Copy presentation only. Native commands and IDs always belong to their original row.
function organizerMenuItem(text,symbol,action,icon,template){
  const sample=template || document.querySelector('[data-native-menu-surface] button[role=menuitem]:not([aria-haspopup]):not([data-cgo-organizer-option])');
  const row=document.createElement('button');
  row.type='button';row.setAttribute('role','menuitem');
  row.className=sample?.className || 'no-drag rounded-xl text-start select-none itemBase-Uk8vyp itemInteractive-A3p9wI text-default';
  const original=sample?.querySelector('[data-menu-row-content]');
  const content=original?.cloneNode(true) || document.createElement('div');
  if(!original){
    content.dataset.menuRowContent='true';content.className='flex w-full min-w-0 items-center gap-1.5';
  }
  let lead=content.querySelector('[data-leading-icon-slot]');
  if(!lead){lead=document.createElement('span');lead.dataset.leadingIconSlot='menu';content.prepend(lead)}
  const source=lead.querySelector('svg');
  // The native move trigger already has the folder-with-arrow and trailing chevron.
  if(!(template?.getAttribute('aria-haspopup')==='menu' && source && symbol==='folder')){
    lead.replaceChildren();icon(lead,symbol);
    const svg=lead.firstElementChild;
    for(const attr of ['width','height'])svg.setAttribute(attr,source?.getAttribute(attr)||'16');
    if(source?.hasAttribute('class'))svg.setAttribute('class',source.getAttribute('class'));
  }
  let label=[...content.querySelectorAll('.truncate')].find(n=>!n.childElementCount);
  if(!label){label=document.createElement('span');label.className='truncate';lead.after(label)}
  label.textContent=text;
  // Keep only the paths to the icon, label and native submenu chevron.
  // Shortcut text may be a plain span nested inside the label wrapper.
  const keep=[lead,label];
  const arrow=template?.hasAttribute('aria-haspopup') && content.querySelector(':scope > svg');
  if(arrow)keep.push(arrow);
  function prune(parent){
    for(const child of [...parent.childNodes]){
      if(keep.includes(child))continue;
      if(child.nodeType===1 && keep.some(node=>child.contains(node)))prune(child);
      else child.remove();
    }
  }
  prune(content);
  row.classList.remove('text-danger','text-error');
  row.append(content);row.onclick=action;return row;
}

// Retain the composer's responsive icon slots, label layout and keyboard-list marker.
function composerFolderOption(sample) {
  const item=sample.cloneNode(true);
  for(const node of [item,...item.querySelectorAll('*')]){
    for(const attr of [...node.attributes]){
      if(/^(id|command|commandfor|interestfor|title|aria-controls|aria-label|aria-labelledby|aria-describedby|aria-selected|data-state)$/.test(attr.name))node.removeAttribute(attr.name);
    }
  }
  item.type='button';
  item.dataset.cgoMenuEntry='';
  const content=item.querySelector('[data-menu-row-content]')||item;
  const label=content.querySelector('span.truncate.shrink-0');
  if(label){
    label.textContent='在文件夹中创建';
    label.parentElement.querySelector('.text-codex-description')?.remove();
  } else {
    const leading=content.querySelector('[data-leading-icon-slot]');
    content.replaceChildren(...(leading?[leading]:[]),document.createTextNode('在文件夹中创建'));
  }
  for(const use of content.querySelectorAll('svg use')){
    const ref=use.getAttribute('href')||'';
    if(ref.includes('#codex-icon-'))use.setAttribute('href',ref.replace(/#codex-icon-[^#]+-(16|20)$/, '#codex-icon-folder-badge-plus-light-$1'));
  }
  function highlight(on){
    item.classList.toggle('bg-secondary-ghost-hover',on);
    item.classList.toggle('opacity-100',on);
    item.classList.toggle('menu-row-opacity',!on);
  }
  highlight(false);
  item.onpointerenter=()=>highlight(true);
  item.onpointerleave=()=>highlight(item.matches(':focus-visible'));
  item.onfocus=()=>highlight(true);
  item.onblur=()=>highlight(item.matches(':hover'));
  return item;
}
// The site's More tooltip is a browser interest target with a CSS anchor.
const organizerActionHint=(()=>{
  let host,surface,active,timer;
  function ensureHost(){
    if(!host){
      host=document.createElement('div');host.id='cgo-action-hint';host.popover='hint';
      surface=document.createElement('div');host.append(surface);document.body.append(host);
    }
  }
  function prepare(button){
    if(active===button)return;
    if(host.matches(':popover-open'))host.hidePopover();
    active?.style.removeProperty('anchor-name');active=button;
    const sample=document.querySelector('#app-shell-sidebar button[aria-haspopup=menu][interestfor]:not([data-cgo-hint])');
    const native=document.getElementById(sample?.getAttribute('interestfor')||'');
    host.className=native?.className || 'anchorHost-Owt6x_';
    surface.className=native?.firstElementChild?.className || 'surface-tkBoA3 tooltip-Mybt3y';
    surface.dataset.placement='top';surface.dataset.anchorPositioning='native';
    surface.style.positionAnchor='--cgo-action-hint';button.style.anchorName='--cgo-action-hint';
    surface.textContent=button.dataset.cgoHint;host.style.pointerEvents='none';
  }
  function dismiss(){
    clearTimeout(timer);
    if(host?.matches(':popover-open'))host.hidePopover();
  }
  return function(button,label){
    if(!CSS.supports('interest-delay-start','200ms')){button.title=label;return}
    ensureHost();button.dataset.cgoHint=label;button.setAttribute('interestfor','cgo-action-hint');
    button.style.setProperty('interest-delay-start','var(--native-tooltip-open-delay, 200ms)');
    button.style.setProperty('interest-delay-end','150ms');
    function enter(){
      clearTimeout(timer);prepare(button);
      // Slotted sidebar actions can receive pointerenter without activating Chromium's interest target.
      const delay=getComputedStyle(button).getPropertyValue('interest-delay-start').trim();
      timer=setTimeout(()=>{
        if(active===button && button.isConnected && button.getClientRects().length &&
           button.getAttribute('aria-expanded')!=='true' && !host.matches(':popover-open'))host.showPopover({source:button});
      },delay.endsWith('ms')?parseFloat(delay):parseFloat(delay)*1000||200);
    }
    function leave(){if(active===button)dismiss()}
    button.addEventListener('pointerenter',enter);
    button.addEventListener('pointerleave',leave);
    button.addEventListener('focus',()=>{if(button.matches(':focus-visible'))enter()});
    button.addEventListener('blur',leave);
    button.addEventListener('interest',event=>{
      if(button.getAttribute('aria-expanded')==='true')event.preventDefault();
      else prepare(button);
    });
    button.addEventListener('click',dismiss);
  };
})();
