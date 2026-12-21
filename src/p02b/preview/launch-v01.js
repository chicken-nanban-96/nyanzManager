"use strict";
(()=> {
// P02b synthetic-only live authentication test. Public identifiers only.
const API_URL="https://script.google.com/macros/s/AKfycbxdPdLpXTupsyGfDHdUErSJT0GwMBMaGcBXr2_vgXmHMC37qKAKPr5KFDS_VTrQnY_h/exec";
const CLIENT_ID="698192215817-j8hmc6kirf669ecebp9niscl0i65d3uk.apps.googleusercontent.com";

const REDIRECT="https://chicken-nanban-96.github.io/nyanzManager-test/p02b/",KEY="nyanz-p02b-pending";
const btn=document.getElementById("start"),interactive=document.getElementById("interactive"),status=document.getElementById("status"),input=document.getElementById("hint"),consent=document.getElementById("consent");
const PREF="nyanz-p02b-launch-pref-v1",standalone=()=>matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
const loadPref=()=>{try{const p=JSON.parse(localStorage.getItem(PREF)||"null");return p&&typeof p.hint==="string"&&/^[a-zA-Z0-9._+%-]+@gmail\.com$/.test(p.hint)&&typeof p.auto==="boolean"?p:null}catch{return null}};
const clearPref=()=>{try{localStorage.removeItem(PREF)}catch{}};
const pausePref=()=>{try{const p=loadPref();if(p)localStorage.setItem(PREF,JSON.stringify({...p,auto:false}))}catch{clearPref()}};

const b64=b=>btoa(String.fromCharCode(...b)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const opaque=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{43}$/.test(s);
const valid=location.href.split(/[?#]/)[0]===REDIRECT+"launch-v01.html"&&isSecureContext&&!!globalThis.crypto?.subtle;
if(!valid){status.textContent="試験環境を確認できません";return;}
let busy=false;
function available(){btn.disabled=interactive.disabled=busy||!standalone()}
document.getElementById("clear").onclick=()=>{if(busy)return;clearPref();input.value="";consent.checked=false;status.textContent="端末設定を消去しました。";available()};
if(!standalone()){status.textContent="Safariで表示中。ホーム画面に追加してから試験します。";return}
document.getElementById("install").hidden=true;document.getElementById("setup").hidden=false;available();
async function begin(mode){
 if(busy||!standalone())return;busy=true;available();status.textContent="再認証の準備中…";
 const existing=loadPref(),hint=input.value.trim()||existing?.hint||"";if(!/^[a-zA-Z0-9._+%-]+@gmail\.com$/.test(hint)||(!existing&&!consent.checked)||(input.value.trim()&&input.value.trim()!==existing?.hint&&!consent.checked)){status.textContent="Gmailと端末保存の同意を確認してください";busy=false;available();return}try{localStorage.setItem(PREF,JSON.stringify({hint,auto:false}));}catch{status.textContent="端末内への設定保存に失敗";busy=false;available();return}input.value="";consent.checked=false;let navigating=false;const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 try{
  const verifier=random(),codeChallenge=b64(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier)))),requestId=random();
  const response=await fetch(API_URL,{method:"POST",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",headers:{"Content-Type":"text/plain;charset=UTF-8"},signal:controller.signal,body:JSON.stringify({apiVersion:1,requestId,action:"session.challenge",payload:{codeChallenge}})});
  if(!response.ok)throw Error("network");
  const j=await response.json(),d=j.data;
  if(j.apiVersion!==1||j.requestId!==requestId||j.ok!==true||!d||d.clientId!==CLIENT_ID||d.redirectUri!==REDIRECT||!opaque(d.state)||!opaque(d.nonce)||!Number.isSafeInteger(d.expiresAt)||d.expiresAt<=Date.now()/1000)throw Error("challenge");
  sessionStorage.setItem(KEY,JSON.stringify({state:d.state,verifier,expiresAt:d.expiresAt,negative:false,expectedRole:"admin",launch:mode}));
  const q=new URLSearchParams({client_id:CLIENT_ID,redirect_uri:REDIRECT,response_type:"code",scope:"openid email profile",state:d.state,nonce:d.nonce,code_challenge:codeChallenge,code_challenge_method:"S256",access_type:"online",prompt:mode==="interactive"?"select_account":"none"});
  if(hint)q.set("login_hint",hint);status.textContent="Googleで再認証中…";location.assign("https://accounts.google.com/o/oauth2/v2/auth?"+q);navigating=true;
 }catch{try{sessionStorage.removeItem(KEY)}catch{}status.textContent="再認証の準備に失敗しました。通常のログインを試すか、再試行してください。";}
 finally{clearTimeout(timer);if(!navigating){busy=false;available();}}
}
btn.onclick=()=>begin("initial");interactive.onclick=()=>begin("interactive");const saved=loadPref();status.textContent=saved?"端末設定あり。再認証を試せます。":"初回設定を行ってください。";if(saved?.auto)begin("auto");
window.addEventListener("pageshow",e=>{if(e.persisted){try{sessionStorage.removeItem(KEY)}catch{}busy=false;available();status.textContent="再認証を試せます。";}});
})();
