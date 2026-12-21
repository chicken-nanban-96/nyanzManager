// Live-test bundle v0.2.1: public identifiers only; same OAuth security checks.
(()=>{
"use strict";
// P02b synthetic-only live authentication test. Public identifiers only.
const API_URL="https://script.google.com/macros/s/AKfycbxdPdLpXTupsyGfDHdUErSJT0GwMBMaGcBXr2_vgXmHMC37qKAKPr5KFDS_VTrQnY_h/exec";
const CLIENT_ID="698192215817-j8hmc6kirf669ecebp9niscl0i65d3uk.apps.googleusercontent.com";

// Configure only after explicit review; never accept endpoint via query/form.

const $=id=>document.getElementById(id),status=s=>$("status").textContent=s,results=s=>$("result").textContent=s;
const KEY="nyanz-p02b-pending",REDIRECT=location.origin+"/nyanzManager-test/p02b/";
let session=null,busy=false,role=null;
const b64=b=>btoa(String.fromCharCode(...b)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const digest=async s=>b64(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))));
const configured=!!CLIENT_ID&&/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(API_URL)&&location.origin==="https://chicken-nanban-96.github.io"&&["/nyanzManager-test/p02b/","/nyanzManager-test/p02b/index.html","/nyanzManager-test/p02b/check-v021.html"].includes(location.pathname);
function buttons(){ $("login").disabled=!configured||busy||!!session;$("negative").disabled=!configured||busy||!!session;$("verify").disabled=busy||!session;$("logout").disabled=busy||!session; }
async function rpc(action,payload={},token){
 const r=await fetch(API_URL,{method:"POST",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",headers:{"Content-Type":"text/plain;charset=UTF-8"},body:JSON.stringify({apiVersion:1,requestId:random(),action,payload,...(token?{auth:token}:{})})});
 if(!r.ok)throw Error("NETWORK_ERROR");const j=await r.json();if(j.apiVersion!==1||typeof j.ok!=="boolean")throw Error("INVALID_RESPONSE");return j;
}
async function run(fn){if(busy)return;busy=true;buttons();try{await fn()}catch{status("試験通信または認証に失敗。最初からやり直せます。")}finally{busy=false;buttons()}}
function begin(negative=false){return run(async()=>{
 const verifier=random(),r=await rpc("session.challenge",{codeChallenge:await digest(verifier)});
 if(!r.ok){status("GASの応答: "+(/^[A-Z_]+$/.test(r.code)?r.code:"INVALID_RESPONSE"));return}if(r.data.clientId!==CLIENT_ID||r.data.redirectUri!==REDIRECT){status("認証設定が一致しません。");return}
 sessionStorage.setItem(KEY,JSON.stringify({state:r.data.state,verifier,expiresAt:r.data.expiresAt,negative}));
 const q=new URLSearchParams({client_id:CLIENT_ID,redirect_uri:REDIRECT,response_type:"code",scope:"openid email profile",state:r.data.state,nonce:r.data.nonce,code_challenge:await digest(negative?random():verifier),code_challenge_method:"S256",access_type:"online",prompt:"select_account"});
 location.assign("https://accounts.google.com/o/oauth2/v2/auth?"+q);
})}
$("login").onclick=()=>begin(false);
$("negative").onclick=()=>begin(true);
$("verify").onclick=()=>run(async()=>{
 const t=session;if(!t)return;const out=[];
 for(const action of ["session.me","settings.get","record.list","admin.members"]){const r=await rpc(action,{},t);out.push(action+": "+(r.ok?"OK":r.code));if(action==="session.me"&&r.ok)out.push("役割: "+r.data.user.role);if(action==="settings.get"&&r.ok)out.push("本人設定: "+r.data.theme)}
 const bad=await rpc("settings.get",{userId:"other"},t);out.push("他人の設定指定: "+(!bad.ok?"拒否":"異常"));
 const spoof=await rpc("admin.members",{role:"admin"},t);out.push("役割偽装: "+(!spoof.ok?"拒否":"異常"));
 const fake=await rpc("record.list",{},random());out.push("偽セッション: "+(!fake.ok?"拒否":"異常"));
 const destructive=await rpc("trash.purge",{},t);out.push("未実装の完全削除: "+(!destructive.ok?"拒否":"異常"));
 const unauth=await rpc("record.list");out.push("認証なし: "+(!unauth.ok?"拒否":"異常"));results($("result").textContent+"\n"+out.join("\n"));
});
$("logout").onclick=()=>run(async()=>{const t=session;session=null;role=null;try{const r=await rpc("session.logout",{},t),again=await rpc("session.me",{},t);status(r.ok&&!again.ok?"ログアウトと再アクセス拒否を確認":"サーバー失効の確認に失敗");results($("result").textContent+"\nログアウト: "+(r.ok&&!again.ok?"OK（旧セッション拒否）":"要確認"))}catch{status("端末内認証を消去。サーバー失効は未確認。")}});
$("copy").onclick=async()=>{const t="P02b v0.2 認証試験\n"+$("status").textContent+"\n"+$("result").textContent;try{await navigator.clipboard.writeText(t);status("結果をコピーしました")}catch{const el=document.createElement("textarea");el.value=t;document.querySelector("main").append(el);el.select()}};
window.addEventListener("pagehide",()=>{session=null;results("")});
window.addEventListener("pageshow",e=>{if(e.persisted){session=null;buttons();status("再ログインしてください")}});
const query=new URLSearchParams(location.search),code=query.get("code"),state=query.get("state"),error=query.get("error");
if(code||state||error){try{history.replaceState(null,"",REDIRECT)}catch{status("URLの整理に失敗。ログインを中止してください。");throw Error("history")}}
if(!configured){try{sessionStorage.removeItem(KEY)}catch{}status("未設定。実Google認証はまだ有効化していません。");buttons()}
else if(code||state||error){run(async()=>{const pending=JSON.parse(sessionStorage.getItem(KEY)||"null");sessionStorage.removeItem(KEY);if(error||!pending||!code||state!==pending.state||Date.now()/1000>=pending.expiresAt)throw Error("callback");const r=await rpc("session.login",{state,code,verifier:pending.verifier});if(pending.negative){if(r.ok){try{await rpc("session.logout",{},r.data.session)}catch{}status("異常：PKCE不一致なのにログイン成功。試験を停止");results("PKCE拒否試験: NG")}else{status("PKCE不一致のログイン拒否: "+r.code);results("PKCE拒否試験: 拒否（正常ログインとの対照確認が必要）")}return}if(!r.ok){status("ログイン拒否: "+r.code);return}session=r.data.session;role=r.data.user.role;status("本人確認成功（架空データ専用）");results("役割: "+role);const replay=await rpc("session.login",{state,code,verifier:pending.verifier});results($("result").textContent+"\n同一認可コード再送: "+(!replay.ok?"拒否":"異常"));})}
else{try{sessionStorage.removeItem(KEY)}catch{}status("v0.2.1 準備完了：Googleログインを開始できます");buttons()}

})();
