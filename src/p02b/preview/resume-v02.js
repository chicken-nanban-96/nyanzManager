"use strict";
(()=> {
// P02b synthetic-only live authentication test. Public identifiers only.
const API_URL="https://script.google.com/macros/s/AKfycbxdPdLpXTupsyGfDHdUErSJT0GwMBMaGcBXr2_vgXmHMC37qKAKPr5KFDS_VTrQnY_h/exec";
const CLIENT_ID="698192215817-j8hmc6kirf669ecebp9niscl0i65d3uk.apps.googleusercontent.com";

const REDIRECT="https://chicken-nanban-96.github.io/nyanzManager-test/p02b/",KEY="nyanz-p02b-pending";
const btn=document.getElementById("start"),status=document.getElementById("status");
const b64=b=>btoa(String.fromCharCode(...b)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const opaque=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{43}$/.test(s);
const valid=location.href.split(/[?#]/)[0]===REDIRECT+"resume-v02.html"&&isSecureContext&&!!globalThis.crypto?.subtle;
if(!valid){status.textContent="試験環境を確認できません";return;}
status.textContent="準備完了。通常のGoogle認証を済ませた端末で試してください。";btn.disabled=false;
let busy=false;
btn.onclick=async()=>{
 if(busy)return;busy=true;btn.disabled=true;status.textContent="再認証の準備中…";
 const input=document.getElementById("hint"),hint=input.value.trim();if(hint&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hint)){status.textContent="メールアドレスの形式を確認してください";busy=false;btn.disabled=false;return}input.value="";let navigating=false;const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 try{
  const verifier=random(),codeChallenge=b64(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier)))),requestId=random();
  const response=await fetch(API_URL,{method:"POST",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",headers:{"Content-Type":"text/plain;charset=UTF-8"},signal:controller.signal,body:JSON.stringify({apiVersion:1,requestId,action:"session.challenge",payload:{codeChallenge}})});
  if(!response.ok)throw Error("network");
  const j=await response.json(),d=j.data;
  if(j.apiVersion!==1||j.requestId!==requestId||j.ok!==true||!d||d.clientId!==CLIENT_ID||d.redirectUri!==REDIRECT||!opaque(d.state)||!opaque(d.nonce)||!Number.isSafeInteger(d.expiresAt)||d.expiresAt<=Date.now()/1000)throw Error("challenge");
  sessionStorage.setItem(KEY,JSON.stringify({state:d.state,verifier,expiresAt:d.expiresAt,negative:false,expectedRole:"admin"}));
  const q=new URLSearchParams({client_id:CLIENT_ID,redirect_uri:REDIRECT,response_type:"code",scope:"openid email profile",state:d.state,nonce:d.nonce,code_challenge:codeChallenge,code_challenge_method:"S256",access_type:"online",prompt:"none"});
  if(hint)q.set("login_hint",hint);status.textContent="Googleで再認証中…";location.assign("https://accounts.google.com/o/oauth2/v2/auth?"+q);navigating=true;
 }catch{try{sessionStorage.removeItem(KEY)}catch{}status.textContent="再認証の準備に失敗しました。通常のログインを試すか、再試行してください。";}
 finally{clearTimeout(timer);if(!navigating){busy=false;btn.disabled=false;}}
};
window.addEventListener("pageshow",e=>{if(e.persisted){try{sessionStorage.removeItem(KEY)}catch{}busy=false;btn.disabled=false;status.textContent="再認証を試せます。";}});
})();
