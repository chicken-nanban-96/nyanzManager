import {config} from "./connected-google-config.mjs";
import {REDIRECT,validGoogleConfig,createGasTransport,createGoogleFlow,isGoogleCallback} from "./google-connected-auth.mjs";
import {createCommandClient} from "./command-client.mjs";
import {mountConnectedApp} from "./connected-start.mjs";
const $=id=>document.getElementById(id),notice=$("notice"),view=$("view"),login=$("google-login"),logout=$("google-logout");
let token=null,model=null,busy=false;
const msg=s=>{notice.textContent=s},clear=()=>{model?.disconnect();model=null;token=null;logout.hidden=true};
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
 async function run(fn){if(busy)return;busy=true;login.disabled=true;logout.disabled=true;try{await fn()}catch{clear();msg("認証または通信を確認できませんでした。")}finally{busy=false;login.disabled=!!token;logout.disabled=false}}
 login.addEventListener("click",()=>run(async()=>{msg("認証を開始します。");const r=await flow.begin();if(!r.ok){msg("認証を開始できませんでした。");return}location.assign(r.url)}));
 logout.addEventListener("click",()=>run(async()=>{
  const r=await client.call("session.logout",{});clear();flow.clear();
  view.textContent=r.ok?"ログアウトしました。":"端末の認証情報を消去しました。サーバー側の失効は未確認です。";
  const b=document.createElement("button");b.type="button";b.textContent="ログイン画面に戻る";b.addEventListener("click",()=>location.replace(REDIRECT));view.append(b);
 }));
 window.addEventListener("pagehide",()=>{clear()});
 window.addEventListener("pageshow",e=>{if(e.persisted)location.replace(REDIRECT)});
 if(callback)run(async()=>{
  msg("認証応答を確認しています。");const r=await flow.complete(search);
  if(!r.ok){msg("ログインが拒否されたか、認証の有効期限が切れました。");return}
  token=r.session;msg("本人確認が完了しました。データを読み込んでいます。");const z=await mountConnectedApp({client,initialView:r.view??null,onChange:s=>{if(s.phase==="disconnected"){token=null;logout.hidden=true}}});
  if(!z.ok){if(token)await client.call("session.logout",{});clear();msg("保存サーバーへ接続できませんでした。");return}
  model=z.data;logout.hidden=false;msg("本人確認・架空データ接続に成功しました。");
 });
 else{flow.clear();login.disabled=false;msg("架空データ専用のGoogleログイン試験です。")}
}
