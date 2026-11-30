// Store only fixed messages, public asset names and HTTP status codes.
const hostCompatibilityKey='hostCompatibilityLog';
const hostCompatibilityMessages=Object.freeze({
  BUILD_OBSERVED:'已识别当前网页构建',
  BUILD_CHANGED:'检测到官网网页构建变化',
  SIDEBAR_LAYOUT:'未识别当前首页侧栏结构，扩展页签可能不可见',
  SIDEBAR_PROJECTS:'发现项目行，但无法识别所属的官网项目分组',
  SESSION_REQUEST:'无法读取官网登录会话',
  SESSION_FORMAT:'官网会话未提供账号或工作区标识',
  SESSION_TOKEN:'官网会话未提供可用的目录请求凭据',
  HISTORY_REQUEST:'官网聊天目录请求失败',
  HISTORY_FORMAT:'官网聊天目录的列表或记录格式无法识别，保留已有目录缓存',
  HISTORY_PAGING:'官网聊天目录重复返回同一页，停止此次同步',
  MEMBERS_REQUEST:'官网按 ID 读取聊天记录失败',
  MEMBERS_FORMAT:'官网按 ID 返回的聊天记录格式无法识别，保留已有目录缓存',
  PROJECT_REQUEST:'官网项目目录请求失败',
  PROJECT_FORMAT:'官网项目目录的列表、分页或成员记录无法识别',
  ARCHIVE_REQUEST:'官网未确认归档请求成功',
  RUNTIME_MISSING:'未识别页面加载的官网运行时，补充行使用简化菜单',
  RUNTIME_IMPORT:'无法读取官网当前运行时，补充行使用简化菜单',
  NATIVE_MENU_MODULES:'官网菜单组件或 React 接口无法使用，补充行使用简化菜单',
  NATIVE_MENU_CONTEXT:'未识别官网侧栏上下文，补充行使用简化菜单',
  NATIVE_MENU_TRIGGER:'官网侧栏菜单触发器或目标链接无法核对，补充行使用简化菜单',
  NATIVE_MENU_OPEN:'官网侧栏菜单未打开，补充行使用简化菜单',
  NATIVE_MENU_ATTACH:'官网菜单已展开，扩展未能识别用于插入选项的菜单容器',
  NATIVE_MENU_RECORD:'未拿到可用于官网菜单的聊天记录',
  NATIVE_TITLE_UNAVAILABLE:'官网长标题组件不可用，保留普通聊天标题',
  ROUTER_UNAVAILABLE:'官网的会话页面路由不可用，可在新标签页打开聊天',
  TOAST_UNAVAILABLE:'官网通知组件不可用，已使用侧栏反馈',
  COMPOSER_NEW_CHAT:'未识别官网的新聊天按钮',
  COMPOSER_INPUT:'启动文件夹新聊天后未识别到官网输入框',
  COMPOSER_OPTION:'官网输入工具菜单已打开，未能插入「在文件夹中创建」',
  COMPOSER_REPLY:'已进入新聊天，但尚未收到首次发送确认或原生会话记录',
  DRAG_SIGNAL:'拖到文件夹时未识别官网的拖动激活信号',
  DRAG_CANCEL:'未能确认官网已结束原生拖动，本次未写入文件夹归属'
});
const hostAssetPatterns={runtime:/^633146\.[a-f0-9]{10}\.js$/i,stylesheet:/^[a-f0-9]{12,}\.css$/i};

const {report:reportHostCompatibility,check:checkHostCompatibility}=(()=>{
  if(typeof document==='undefined' || location.origin!=='https://chatgpt.com')return {};
  const build={},seen=new Set();
  let checked=false,checkTimer;
  function observe(value){
    const url=new URL(value);
    if(url.origin!==location.origin || url.search || url.hash)return;
    const [,name]=url.pathname.match(/^\/cdn\/assets\/([^/]+)$/)||[];
    if(!name)return;
    for(const [key,pattern] of Object.entries(hostAssetPatterns)){
      if(!build[key] && pattern.test(name))build[key]=name;
    }
  }
  function report(code,status=0){
    if(!Object.hasOwn(hostCompatibilityMessages,code)||code==='BUILD_CHANGED')return;
    const signature=JSON.stringify([code,status,build.runtime,build.stylesheet]);
    if(seen.has(signature))return;
    seen.add(signature);
    if(code!=='BUILD_OBSERVED')console.warn('[ChatGPT 聊天整理]['+code+']',hostCompatibilityMessages[code],{...build,status:status||undefined});
    void chrome.runtime.sendMessage({type:'host-compatibility',code,status,build:{...build}}).catch(()=>{});
  }
  function check(){
    if(checked||checkTimer||!(build.runtime||build.stylesheet)||
       !document.getElementById('chat-organizer-sidebar')?.isConnected)return;
    checkTimer=setTimeout(()=>{
      checkTimer=undefined;
      if(!document.getElementById('chat-organizer-sidebar')?.isConnected)return;
      checked=true;document.dispatchEvent(new Event('cgo:check-host-compatibility'));
    },4500);
  }
  function reportBuild(){
    if(build.runtime||build.stylesheet){report('BUILD_OBSERVED');check()}
    if(build.runtime&&build.stylesheet)observer.disconnect();
  }
  const observer=new PerformanceObserver(records=>{
    for(const entry of records.getEntries())observe(entry.name);
    reportBuild();
  });
  for(const entry of performance.getEntriesByType('resource'))observe(entry.name);
  for(const link of document.querySelectorAll('link[rel=modulepreload][href],link[rel=stylesheet][href],script[type=module][src]'))observe(link.href||link.src);
  if(!(build.runtime&&build.stylesheet)){
    observer.observe({type:'resource',buffered:true});
    setTimeout(()=>observer.disconnect(),15000);
  }
  reportBuild();
  document.addEventListener('cgo:host-compatibility',event=>report(event.detail));
  return {report,check};
})();
