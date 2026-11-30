function animateFolderContents(region,row,closing){
  const frames=[{height:'0px',opacity:0},{height:region.scrollHeight+'px',opacity:1}];
  region.style.overflow='hidden';
  return region.animate(closing?frames.reverse():frames,{
    duration:160,easing:getComputedStyle(row).getPropertyValue('--ease-enter-snappy').trim()||'ease-out',fill:'both'
  });
}

/* Build the folder's presentation from the current site's project row. Keep only
   inert layout and appearance: native project IDs, commands and menus belong to ChatGPT. */
function folderPresentation(sample, name, open, toggle, menu, compose, makeIcon, config={}) {
  const row=document.createElement('div');
  row.className=sample?.className || 'group sidebar-item flex items-center text-sm hover:bg-secondary-ghost-hover';
  row.dataset.cgoFolderRow='';
  row.setAttribute('role','button');row.tabIndex=0;
  row.setAttribute('aria-label',name);row.setAttribute('aria-expanded',String(open));
  const originalLabel=sample?.querySelector('[data-marquee-content]');
  const originalIcon=sample?.querySelector('[data-sidebar-project-container-id]');
  const originalLeading=originalIcon?.closest('.icon-leading-slot') ?? originalIcon;
  const sourceSvg=originalIcon?.querySelector('svg');
  const sourceChevron=originalLeading?.querySelector('button[aria-expanded] svg:has(use[href*="chevron-right"])');
  const size=sourceSvg && parseFloat(getComputedStyle(sourceSvg).width);
  if(size>0)row.style.setProperty('--cgo-project-icon-size',size+'px');
  const left=sample?.firstElementChild;
  function shell(node, fallback='div') {
    const el=document.createElement(node?.localName || fallback);
    if(node)el.className=node.className;
    return el;
  }
  function leading(node){
    const cell=shell(node,'span');
    if(!node)cell.className='icon-leading-slot shrink-0';
    cell.dataset.cgoFolderLeading='';cell.setAttribute('aria-hidden','true');
    if(config.leadingIcon){
      const glyph=shell(null,'span');glyph.dataset.cgoFolderGlyph='folder';
      makeIcon(glyph,config.leadingIcon);cell.append(glyph);return cell;
    }
    for(const symbol of ['folder','opened']){
      const glyph=shell(null,'span');glyph.dataset.cgoFolderGlyph=symbol;
      makeIcon(glyph,symbol);cell.append(glyph);
    }
    const disclosure=shell(null,'span');disclosure.dataset.cgoFolderDisclosure='';
    if(sourceChevron)disclosure.append(sourceChevron.cloneNode(true));else makeIcon(disclosure,'arrow');
    cell.append(disclosure);
    return cell;
  }
  function branch(node) {
    if(node===originalLabel){const label=shell(node);label.textContent=name;return label}
    if(node===originalLeading)return leading(node);
    const el=shell(node);
    for(const child of node.children)if(child.contains(originalLabel)||child.contains(originalLeading))el.append(branch(child));
    return el;
  }
  if(left && originalLabel && originalLeading && left.contains(originalLabel)&&left.contains(originalLeading))row.append(branch(left));
  else {
    const title=document.createElement('span');
    title.className='flex flex-1 min-w-0 items-center gap-2';
    title.style.paddingInlineStart='var(--padding-row-cell-x,var(--padding-row-x,8px))';
    const lead=leading();
    const label=document.createElement('span');label.className='truncate';label.textContent=name;
    title.append(lead,label);row.append(title);
  }
  const bar=document.createElement('div');bar.className='cgo-folder-actions';
  for(const [symbol,label,callback] of [['options',config.menuLabel??'文件夹操作',menu],[config.addLabel?'add':'compose',config.addLabel??'在文件夹中新建聊天',compose]]){
    if(!callback)continue;
    const native=sample?.querySelector(symbol==='options'?'button[aria-haspopup=menu]': 'button[aria-label*="新聊天"],button[aria-label*="new chat" i]' );
    const b=shell(native,'button');b.type='button';organizerActionHint(b,symbol==='options'?'More':label);b.setAttribute('aria-label',label);
    if(symbol==='options')b.setAttribute('aria-haspopup','menu');
    for(const attr of ['data-color','data-variant','data-pill','data-uniform','data-size'])if(native?.hasAttribute(attr))b.setAttribute(attr,native.getAttribute(attr));
    const inner=shell(native?.firstElementChild,'span');const glyph=native?.querySelector('svg');
    if(glyph&&symbol!=='add')inner.append(glyph.cloneNode(true));else makeIcon(inner,symbol);
    b.append(inner);
    b.onclick=e=>{e.stopPropagation();callback(b)};bar.append(b);
  }
  row.append(bar);row.onclick=toggle;
  row.onkeydown=e=>{if(e.target===row && ['Enter',' '].includes(e.key)){e.preventDefault();toggle();}};
  return row;
}
