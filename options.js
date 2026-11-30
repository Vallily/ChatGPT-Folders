const switches={
  autoHideTabBar:document.querySelector('#auto-hide-tab-bar'),
  showArchivedInFolders:document.querySelector('#archived-in-folders')
};
const status=document.querySelector('[role=status]');
const startup=document.querySelector('#startup-view');
const preferenceKeys=['startupView','rememberView',...Object.keys(switches)];
async function read(){
  const prefs=await chrome.storage.local.get(preferenceKeys);
  startup.value=prefs.rememberView!==false?'last':backupViews.includes(prefs.startupView)?prefs.startupView:'默认';
  startup.disabled=false;
  for(const [key,input] of Object.entries(switches)){
    input.checked=prefs[key]===true;input.disabled=false;
  }
}
startup.onchange=async()=>{
  const rememberView=startup.value==='last';
  startup.disabled=true;
  try{
    await chrome.storage.local.set({rememberView,startupView:rememberView?'默认':startup.value});
    status.textContent='已保存';
  }catch{await read();status.textContent='保存失败，请重试'}
  startup.disabled=false;
};
for(const [key,input] of Object.entries(switches)){
  input.onchange=async()=>{
    input.disabled=true;
    try{
      await chrome.storage.local.set({[key]:input.checked});
      status.textContent='已保存';
    }catch{await read();status.textContent='保存失败，请重试'}
    input.disabled=false;
  };
}
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local' && preferenceKeys.some(key=>key in changes))void read();
});
void read();

const sync=document.querySelector('#sync');
const result=document.querySelector('#catalog-result');
let target;
async function updateCatalog(start=false){
  sync.disabled=true;
  try{
    const state=await chrome.tabs.sendMessage(target,{type:start?'catalog-start':'catalog-status'});
    if(!state)throw Error();
    result.textContent=state.text;
    if(state.busy)setTimeout(()=>updateCatalog(),600);
    else sync.disabled=false;
  }catch{
    result.textContent='请在已登录的 ChatGPT 标签页点击扩展图标，打开该工作区的设置。';
  }
}
async function connectCatalog(){
  if(/^#\d+$/.test(location.hash))target=Number(location.hash.slice(1));
  else{
    const tabs=await chrome.tabs.query({currentWindow:true});
    const matches=await Promise.all(tabs.map(async tab=>{
      try{return await chrome.tabs.sendMessage(tab.id,{type:'catalog-tab'})?tab.id:null}catch{return null}
    }));
    const candidates=matches.filter(id=>id!==null);
    if(candidates.length===1)target=candidates[0];
  }
  await updateCatalog();
}
sync.onclick=()=>updateCatalog(true);
void connectCatalog();

const hostBuild=document.querySelector('#host-build');
const hostLog=document.querySelector('#host-log');
function assetNames(build){return [build?.runtime,build?.stylesheet].filter(Boolean).join(' · ')}
function showHostCompatibility(stored){
  hostBuild.textContent='最近识别的官网构建：'+(assetNames(stored?.build)||'尚未识别');
  hostLog.textContent=stored?.entries?.slice().reverse().map(entry=>{
    const status=entry.status?' · HTTP '+entry.status:'';
    const transition=[assetNames(entry.previous),assetNames(entry.build)].filter(Boolean).join(' → ');
    return new Date(entry.at).toLocaleString()+' ['+entry.code+'] '+hostCompatibilityMessages[entry.code]+status+
      (entry.extension?' · 扩展 '+entry.extension:'')+
      (transition?'\n'+transition:'');
  }).join('\n\n')||'暂无兼容性日志。';
}
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local' && changes[hostCompatibilityKey])showHostCompatibility(changes[hostCompatibilityKey].newValue);
});
void chrome.storage.local.get(hostCompatibilityKey).then(stored=>showHostCompatibility(stored[hostCompatibilityKey]));
