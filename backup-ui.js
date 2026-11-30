const exportButton=document.querySelector('#export-backup');
const importButton=document.querySelector('#import-backup');
const fileInput=document.querySelector('#backup-file');
const feedback=document.querySelector('#backup-feedback');
const review=document.querySelector('#backup-review');
let pending=null;
function busy(value){exportButton.disabled=importButton.disabled=value}
exportButton.onclick=async()=>{
  busy(true);
  try{
    const stored=await chrome.storage.local.get(null);
    const backup=checkedBackup({format:'chatgpt-chat-organizer',version:5,
      settings:{
        showArchivedInFolders:stored.showArchivedInFolders??false,
        rememberView:stored.rememberView??true,lastView:stored.lastView??'默认',startupView:stored.startupView??'默认',autoHideTabBar:stored.autoHideTabBar??false
      },
      workspaces:Object.fromEntries(Object.entries(stored).filter(([k])=>backupScope.test(k)))});
    const date=new Date();
    const url=URL.createObjectURL(new Blob([JSON.stringify({...backup,exportedAt:date.toISOString()})],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;link.download='ChatGPT聊天整理-'+date.toISOString().replace(/[:.]/g,'-')+'.json';
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    feedback.textContent='已请求下载备份文件。';
  }catch(e){feedback.textContent=e.message}finally{busy(false)}
};
importButton.onclick=()=>fileInput.click();
fileInput.onchange=async()=>{
  const file=fileInput.files[0];fileInput.value='';if(!file)return;
  busy(true);
  try{
    pending=checkedBackup(JSON.parse((await file.text()).replace(/^\uFEFF/,'')));
    const trees=Object.values(pending.workspaces);
    const existing=await chrome.storage.local.get(Object.keys(pending.workspaces));
    const folders=trees.reduce((sum,t)=>sum+t.folders.length,0);
    const members=trees.reduce((sum,t)=>sum+Object.values(t.chats).filter(c=>c.parent!==null).length,0);
    const spaces=trees.reduce((sum,t)=>sum+organizerSpaces(t).length,0);
    review.querySelector('p').textContent='包含 '+spaces+' 个整理工作区、'+folders+' 个文件夹、'+members+' 条已归类聊天。将替换 '+Object.keys(existing).length+' 份已有的账号工作区数据，并恢复扩展设置。';
    review.showModal();
  }catch(e){pending=null;feedback.textContent=e instanceof SyntaxError?'文件不是有效的 JSON。':e.message;busy(false)}
};
review.querySelector('[value=cancel]').onclick=()=>review.close();
review.onclose=()=>{pending=null;busy(false)};
review.querySelector('[value=restore]').onclick=async()=>{
  if(!pending)return;
  const restore=review.querySelector('[value=restore]');
  restore.disabled=true;review.querySelector('[value=cancel]').disabled=true;review.oncancel=e=>e.preventDefault();
  try{
    const response=await chrome.runtime.sendMessage({type:'restore-backup',backup:pending});
    if(!response?.ok)throw Error(response?.error||'导入未完成。');
    feedback.textContent='备份已导入。';review.close();
  }catch(e){feedback.textContent='导入失败：'+e.message;review.close()}
  finally{restore.disabled=false;review.querySelector('[value=cancel]').disabled=false;review.oncancel=null}
};
