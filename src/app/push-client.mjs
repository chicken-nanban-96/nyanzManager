// Browser registration is opt-in; Firebase config and device tokens are never logged.
const SDK="https://www.gstatic.com/firebasejs/11.10.0/";
const SCOPE="/nyanzManager-test/connected/live/";
const fail=code=>({ok:false,code});
function createPushClient({api,env=globalThis}){
 const storageKey="nyanz-push-device-v1";
 let deviceId=null;
 function device(){if(deviceId)return deviceId;deviceId=env.localStorage.getItem(storageKey)||env.crypto.randomUUID();env.localStorage.setItem(storageKey,deviceId);return deviceId}
 function supported(){return !!(env.isSecureContext&&env.Notification&&env.navigator?.serviceWorker&&env.PushManager&&env.location.pathname.startsWith(SCOPE))}
 async function status(){try{const z=await api.status(device());if(z.ok)env.localStorage.setItem("nyanz-push-active-v1",String(z.data.registered));return z}catch{return fail("PUSH_STORAGE")}}
 async function enable(config){
  if(!supported())return fail("PUSH_UNSUPPORTED");
  if(!config?.firebase||!config.vapidKey)return fail("PUSH_NOT_CONFIGURED");
  // Permission is requested from the button's user activation before any awaits.
  try{
   const permission=env.Notification.permission==="granted"?"granted":await env.Notification.requestPermission();
   if(permission!=="granted")return fail("PUSH_PERMISSION");
   const registration=await env.navigator.serviceWorker.register(SCOPE+"sw.js",{scope:SCOPE});
   await env.navigator.serviceWorker.ready;
   const [app,messaging]=await Promise.all([import(SDK+"firebase-app.js"),import(SDK+"firebase-messaging.js")]);
   if(!await messaging.isSupported())return fail("PUSH_UNSUPPORTED");
   const f=app.getApps().find(a=>a.name==="nyanz-push")||app.initializeApp(config.firebase,"nyanz-push");
   const token=await messaging.getToken(messaging.getMessaging(f),{vapidKey:config.vapidKey,serviceWorkerRegistration:registration});
   if(!token)return fail("PUSH_TOKEN");const z=await api.register(device(),token);if(z.ok)env.localStorage.setItem("nyanz-push-active-v1","true");return z;
  }catch{return fail("PUSH_REGISTRATION_FAILED")}
 }
 async function disable(){
  try{const z=await api.remove(device());if(z.ok){env.localStorage.removeItem("nyanz-push-active-v1");const r=await env.navigator.serviceWorker?.getRegistration(SCOPE);await (await r?.pushManager?.getSubscription())?.unsubscribe()}return z}catch{return fail("PUSH_REMOVE_FAILED")}
 }
 const test=()=>api.test(device()),savePrefs=prefs=>api.prefs(device(),prefs);
 return {supported,status,enable,disable,test,savePrefs};
}
export {createPushClient};
