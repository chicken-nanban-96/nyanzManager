// The proven UX06 local notification method, limited to the connected PWA.
// No push subscription, network requests, caching or private content.
function createLocalNotifications({location=globalThis.location,navigator=globalThis.navigator,Notification=globalThis.Notification}={}){
 const scope=()=>{try{const u=new URL(location.href);return u.protocol==="https:"&&u.origin==="https://chicken-nanban-96.github.io"&&["/nyanzManager-test/connected/","/nyanzManager-test/connected/index.html"].includes(u.pathname)?new URL("./",u).href:null}catch{return null}};
 let registration=null,seen=null,active=true,actor=null;
 const supported=()=>!!(scope()&&navigator?.serviceWorker&&Notification);
 async function prepare(){
  if(!supported()||!active)return null;
  if(!registration){const root=scope();registration=await navigator.serviceWorker.register(new URL("sw.js",root).href,{scope:root});}
  return registration;
 }
 async function test(){
  if(!supported())return {ok:false,code:"UNSUPPORTED"};
  // Ask directly in the click's user-activation context, before any registration await.
  try{
   const permission=Notification.permission==="granted"?"granted":await Notification.requestPermission();
   if(permission!=="granted")return {ok:false,code:"PERMISSION"};
   await prepare();const r=await navigator.serviceWorker.ready;
   if(!active||r.scope!==scope())return {ok:false,code:"SCOPE"};
   await r.showNotification("にゃんまね",{body:"端末内のテスト通知です。",tag:"nyanz-local-test",icon:new URL("icon-192.png",scope()).href});
   return {ok:true};
  }catch{return {ok:false,code:"DISPLAY_FAILED"}}
 }
 function observe(user,rows){
  if(!active||!supported()||!Array.isArray(rows))return;
  const keys=new Set(rows.map(r=>r.id));
  if(actor!==user||seen===null){actor=user;seen=keys;return}
  const added=rows.some(r=>!seen.has(r.id)&&r.enabled===true&&r.unread===true);
  seen=keys;if(!added||Notification.permission!=="granted")return;
  // Only an already received notification while the application is running.
  const owner=user;void (async()=>{try{await prepare();const r=await navigator.serviceWorker.ready;if(!active||actor!==owner||r.scope!==scope())return;await r.showNotification("にゃんまね",{body:"新しいお知らせがあります。アプリで確認してください。",tag:"nyanz-local-update",icon:new URL("icon-192.png",scope()).href})}catch{}})();
 }
 function clear(){active=false;seen=null;actor=null}
 return {supported,prepare,test,observe,clear};
}
export {createLocalNotifications};
