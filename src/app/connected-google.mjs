import {config} from "./connected-google-config.mjs";
import {REDIRECT,validGoogleConfig,createGasTransport,createGoogleFlow,isGoogleCallback,createTabSession,sessionRejected} from "./google-connected-auth.mjs";
import {createCommandClient} from "./command-client.mjs";
import {mountConnectedApp} from "./connected-start.mjs";
import {createDirectDriveReader} from "./direct-drive-read.mjs";
const $=id=>document.getElementById(id),notice=$("notice"),view=$("view"),login=$("google-login"),logout=$("google-logout");
let token=null,model=null,busy=false,leaving=false;
const msg=s=>{notice.textContent=s};
function showLoggedOut(confirmed){
 document.body.dataset.loggedOut="true";
 for(const id of ["header","nav"]){const el=$(id);if(el)el.hidden=true}
 msg("");
 const panel=document.createElement("section");panel.className="login-panel logout-panel";
 const img=document.createElement("img");img.src=document.body.dataset.liveUi==="true"?"./icon-brand-192.png":"./icon-192.png";img.alt="";
 const title=document.createElement("h1");title.textContent="にゃんまね";
 const subtitle=document.createElement("p");subtitle.className="logout-message";subtitle.textContent=confirmed?"ログアウトしました。":"端末の認証情報を消去しました。サーバー側の失効は未確認です。";
 const farewell=document.createElement("p");farewell.className="login-subtitle";farewell.textContent=confirmed?"またね、でし！":"ログイン画面から再接続できます。";
 const b=document.createElement("button");b.type="button";b.className="primary";b.textContent="ログイン画面に戻る";b.addEventListener("click",()=>location.replace(REDIRECT));
 panel.append(img,title,subtitle,farewell,b);view.replaceChildren(panel);
}
const allowed=location.origin===new URL(REDIRECT).origin&&[new URL(REDIRECT).pathname,new URL(REDIRECT).pathname+"index.html"].includes(location.pathname);
const search=location.search,callback=isGoogleCallback(search);
let cleaned=!callback;
if(allowed&&callback){try{history.replaceState(null,"",REDIRECT);cleaned=true}catch{}}
if(!allowed||!cleaned||!validGoogleConfig(config)){
 try{sessionStorage.removeItem("nyanz-p03g-oauth-pending-v1")}catch{}
 msg("接続試験は未設定または停止中です。");login.disabled=true;
}else{
 const client=createCommandClient({send:createGasTransport({apiUrl:config.apiUrl}),getToken:()=>token,requestId:()=>crypto.randomUUID(),byteSize:s=>new TextEncoder().encode(s).length});
 let continuityStorage=null;try{continuityStorage=localStorage}catch{}
 const flow=createGoogleFlow({config,client,storage:sessionStorage,continuityStorage});
 const tab=createTabSession({config,storage:sessionStorage});
 const directReader=document.body.dataset.liveUi==="true"?createDirectDriveReader({clientId:config.clientId,sessionGrant:signal=>client.call("session.driveToken",{},{signal})}):null;
 if(directReader){const hint=document.createElement("p");hint.className="muted login-version";hint.textContent="Googleログイン時に添付の高速表示に必要なDrive読み取りを許可できます。編集・削除権限は求めません。";login.after(hint)}
 const clear=()=>{tab.clear();directReader?.clear();model?.disconnect();model=null;token=null;logout.hidden=true};
 async function run(fn){if(busy)return;busy=true;document.body.dataset.authBusy="true";login.disabled=true;logout.disabled=true;try{await fn()}catch{token=null;msg("通信を確認できませんでした。保存済みの認証があれば更新で再接続できます。")}finally{busy=false;delete document.body.dataset.authBusy;login.disabled=!!model;logout.disabled=false}}
 async function connect(initialView=null){
  msg("");
  const z=await mountConnectedApp({client,initialView,mediaOptions:{directReader},onChange:s=>{if(s.phase==="disconnected"){if(!leaving)tab.clear();token=null;logout.hidden=true}}});
  if(leaving)return;
  if(!z.ok){if(sessionRejected(z))clear();else token=null;msg(sessionRejected(z)?"認証の期限が切れました。再ログインしてください。":"接続できませんでした（"+z.code+"）。認証情報を保持しています。更新で再試行できます。");return}
  model=z.data;logout.hidden=false;msg("");
 }
 login.addEventListener("click",()=>run(async()=>{msg("");const prior=tab.read();if(prior){token=prior.session;const retired=await client.call("session.logout",{});if(!retired.ok&&!sessionRejected(retired)){token=null;msg("接続を確認できませんでした。更新で再試行してください。");return}clear()}const r=await flow.begin();if(!r.ok){msg("認証を開始できませんでした。");return}location.assign(r.url)}));
 logout.addEventListener("click",()=>run(async()=>{
  const r=await client.call("session.logout",{});clear();flow.clear();
  showLoggedOut(r.ok);
 }));
 window.addEventListener("pagehide",()=>{leaving=true;directReader?.clear();model?.disconnect();model=null;token=null;logout.hidden=true});
 window.addEventListener("pageshow",e=>{if(e.persisted)location.replace(REDIRECT)});
 if(callback)run(async()=>{
  msg("");const r=await flow.complete(search);
  if(!r.ok){msg("ログインが拒否されたか、認証の有効期限が切れました。");return}
  if(leaving)return;token=r.session;tab.save(r);if(r.viewCode==="FIRESTORE_QUOTA"){token=null;msg("Firestoreの利用制限に達しました（FIRESTORE_QUOTA）。認証は保存しました。時間をおいて画面を更新してください。");return}await connect(r.view??null);
 });
 else{flow.clear();const saved=tab.read();if(saved){token=saved.session;run(()=>connect())}else{login.disabled=false;msg("")}}
}
