// Configure only after explicit review; never accept endpoint via query/form.
import {API_URL,CLIENT_ID} from "./config.js";
const $=id=>document.getElementById(id),status=s=>$("status").textContent=s,results=s=>$("result").textContent=s;
const KEY="nyanz-p02b-pending",REDIRECT=location.origin+"/nyanzManager-test/p02b/";
let session=null,busy=false;
const b64=b=>btoa(String.fromCharCode(...b)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const digest=async s=>b64(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))));
const configured=!!CLIENT_ID&&/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(API_URL)&&location.href.startsWith(REDIRECT);
function buttons(){ $("login").disabled=!configured||busy||!!session;$("verify").disabled=busy||!session;$("logout").disabled=busy||!session; }
async function rpc(action,payload={},token){
 const r=await fetch(API_URL,{method:"POST",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",headers:{"Content-Type":"text/plain;charset=UTF-8"},body:JSON.stringify({apiVersion:1,requestId:random(),action,payload,...(token?{auth:token}:{})})});
 if(!r.ok)throw Error("NETWORK_ERROR");const j=await r.json();if(j.apiVersion!==1||typeof j.ok!=="boolean")throw Error("INVALID_RESPONSE");return j;
}
async function run(fn){if(busy)return;busy=true;buttons();try{await fn()}catch{status("試験通信または認証に失敗。最初からやり直せます。")}finally{busy=false;buttons()}}
$("login").onclick=()=>run(async()=>{
 const verifier=random(),r=await rpc("session.challenge",{codeChallenge:await digest(verifier)});
 if(!r.ok||r.data.clientId!==CLIENT_ID||r.data.redirectUri!==REDIRECT)throw Error("challenge");
 sessionStorage.setItem(KEY,JSON.stringify({state:r.data.state,verifier,expiresAt:r.data.expiresAt}));
 const q=new URLSearchParams({client_id:CLIENT_ID,redirect_uri:REDIRECT,response_type:"code",scope:"openid email profile",state:r.data.state,nonce:r.data.nonce,code_challenge:await digest(verifier),code_challenge_method:"S256",access_type:"online",prompt:"select_account"});
 location.assign("https://accounts.google.com/o/oauth2/v2/auth?"+q);
});
$("verify").onclick=()=>run(async()=>{
 const t=session;if(!t)return;const out=[];
 for(const action of ["session.me","settings.get","record.list","admin.members"]){const r=await rpc(action,{},t);out.push(action+": "+(r.ok?"OK":r.code));if(action==="session.me"&&r.ok)out.push("役割: "+r.data.user.role);if(action==="settings.get"&&r.ok)out.push("本人設定: "+r.data.theme)}
 const bad=await rpc("settings.get",{userId:"other"},t);out.push("他人の設定指定: "+(!bad.ok?"拒否":"異常"));
 const unauth=await rpc("record.list");out.push("認証なし: "+(!unauth.ok?"拒否":"異常"));results(out.join("\n"));
});
$("logout").onclick=()=>run(async()=>{const t=session;session=null;results("");try{const r=await rpc("session.logout",{},t);status(r.ok?"ログアウト完了":"端末内認証を消去。サーバー失効は未確認。")}catch{status("端末内認証を消去。サーバー失効は未確認。")}});
window.addEventListener("pagehide",()=>{session=null;results("")});
window.addEventListener("pageshow",e=>{if(e.persisted){session=null;buttons();status("再ログインしてください")}});
const query=new URLSearchParams(location.search),code=query.get("code"),state=query.get("state"),error=query.get("error");
if(location.search||location.hash)history.replaceState(null,"",REDIRECT);
if(!configured){try{sessionStorage.removeItem(KEY)}catch{}status("未設定。実Google認証はまだ有効化していません。");buttons()}
else if(code||state||error){run(async()=>{const pending=JSON.parse(sessionStorage.getItem(KEY)||"null");sessionStorage.removeItem(KEY);if(error||!pending||!code||state!==pending.state||Date.now()/1000>=pending.expiresAt)throw Error("callback");const r=await rpc("session.login",{state,code,verifier:pending.verifier});if(!r.ok){status("ログイン拒否: "+r.code);return}session=r.data.session;status("本人確認成功（架空データ専用）");results("役割: "+r.data.user.role)})}
else{try{sessionStorage.removeItem(KEY)}catch{}status("Googleログインを開始できます");buttons()}
