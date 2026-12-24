import {config} from "./connected-google-config.mjs";
import {REDIRECT,validGoogleConfig,createGasTransport,createGoogleFlow,isGoogleCallback,createTabSession,sessionRejected} from "./google-connected-auth.mjs";
import {createCommandClient} from "./command-client.mjs";
import {mountConnectedApp} from "./connected-start.mjs";
const $=id=>document.getElementById(id),notice=$("notice"),view=$("view"),login=$("google-login"),logout=$("google-logout");
let token=null,model=null,busy=false,leaving=false;
const msg=s=>{notice.textContent=s};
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
 const clear=()=>{tab.clear();model?.disconnect();model=null;token=null;logout.hidden=true};
 async function run(fn){if(busy)return;busy=true;document.body.dataset.authBusy="true";login.disabled=true;logout.disabled=true;try{await fn()}catch{token=null;msg("通信を確認できませんでした。保存済みの認証があれば更新で再接続できます。")}finally{busy=false;delete document.body.dataset.authBusy;login.disabled=!!model;logout.disabled=false}}
 async function connect(initialView=null){
  msg("保存サーバーに接続しています。");
  const z=await mountConnectedApp({client,initialView,onChange:s=>{if(s.phase==="disconnected"){if(!leaving)tab.clear();token=null;logout.hidden=true}}});
  if(leaving)return;
  if(!z.ok){if(sessionRejected(z))clear();else token=null;msg(sessionRejected(z)?"認証の期限が切れました。再ログインしてください。":"接続できませんでした（"+z.code+"）。認証情報を保持しています。更新で再試行できます。");return}
  model=z.data;logout.hidden=false;msg("本人確認・架空データ接続に成功しました。");
 }
 login.addEventListener("click",()=>run(async()=>{msg("認証を開始します。");const prior=tab.read();if(prior){token=prior.session;const retired=await client.call("session.logout",{});if(!retired.ok&&!sessionRejected(retired)){token=null;msg("接続を確認できませんでした。更新で再試行してください。");return}clear()}const r=await flow.begin();if(!r.ok){msg("認証を開始できませんでした。");return}location.assign(r.url)}));
 logout.addEventListener("click",()=>run(async()=>{
  const r=await client.call("session.logout",{});clear();flow.clear();
  view.textContent=r.ok?"ログアウトしました。":"端末の認証情報を消去しました。サーバー側の失効は未確認です。";
  const b=document.createElement("button");b.type="button";b.textContent="ログイン画面に戻る";b.addEventListener("click",()=>location.replace(REDIRECT));view.append(b);
 }));
 window.addEventListener("pagehide",()=>{leaving=true;model?.disconnect();model=null;token=null;logout.hidden=true});
 window.addEventListener("pageshow",e=>{if(e.persisted)location.replace(REDIRECT)});
 if(callback)run(async()=>{
  msg("認証応答を確認しています。");const r=await flow.complete(search);
  if(!r.ok){msg("ログインが拒否されたか、認証の有効期限が切れました。");return}
  if(leaving)return;token=r.session;tab.save(r);await connect(r.view??null);
 });
 else{flow.clear();const saved=tab.read();if(saved){token=saved.session;run(()=>connect())}else{login.disabled=false;msg("架空データ専用のGoogleログイン試験です。")}}
}
