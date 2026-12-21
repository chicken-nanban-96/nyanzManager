// Live-test bundle v0.2.5: public identifiers only; same OAuth security checks.
(()=>{
"use strict";
// P02b synthetic-only live authentication test. Public identifiers only.
const API_URL="https://script.google.com/macros/s/AKfycbxqwqaFZiQn1AaP2_szMhChtJQiY6ltMTvOJC5X6RcjNnR5SXT31yLIIcbqtXLGEgUC/exec";
const CLIENT_ID="698192215817-j8hmc6kirf669ecebp9niscl0i65d3uk.apps.googleusercontent.com";

// Configure only after explicit review; never accept endpoint via query/form.

const $=id=>document.getElementById(id),status=s=>$("status").textContent=s,results=s=>$("result").textContent=s;
const KEY="nyanz-p02b-pending",REDIRECT=location.origin+"/nyanzManager-test/p02b/";
const PREF="nyanz-p02b-launch-pref-v1",standalone=()=>matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
const loadPref=()=>{try{const p=JSON.parse(localStorage.getItem(PREF)||"null");return p&&typeof p.hint==="string"&&/^[a-zA-Z0-9._+%-]+@gmail\.com$/.test(p.hint)&&typeof p.auto==="boolean"?p:null}catch{return null}};
const clearPref=()=>{try{localStorage.removeItem(PREF)}catch{}};
const pausePref=()=>{try{const p=loadPref();if(p)localStorage.setItem(PREF,JSON.stringify({...p,auto:false}))}catch{clearPref()}};
let session=null,busy=false,role=null;
const b64=b=>btoa(String.fromCharCode(...b)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const digest=async s=>b64(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))));
const configured=!!CLIENT_ID&&/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(API_URL)&&location.origin==="https://chicken-nanban-96.github.io"&&["/nyanzManager-test/p02b/","/nyanzManager-test/p02b/index.html","/nyanzManager-test/p02b/check-v021.html","/nyanzManager-test/p02b/check-v022.html"].includes(location.pathname);
let lastPolicy=null;
function buttons(){ $("login").disabled=!configured||busy||!!session;$("negative").disabled=!configured||busy||!!session;$("verify").disabled=busy||!session;$("batch").disabled=busy||!session;$("logout").disabled=busy||!session; }
async function rpc(action,payload={},token){
 const requestId=random(),controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
 try{const r=await fetch(API_URL,{method:"POST",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",headers:{"Content-Type":"text/plain;charset=UTF-8"},signal:controller.signal,body:JSON.stringify({apiVersion:1,requestId,action,payload,...(token?{auth:token}:{})})});
 if(!r.ok)throw Error("NETWORK_ERROR");const j=await r.json();if(j.apiVersion!==1||j.requestId!==requestId||typeof j.ok!=="boolean")throw Error("INVALID_RESPONSE");return j;}finally{clearTimeout(timer)}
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
async function verifyAndLogout(call,token,expectedRole){
 const lines=[];let pass=0,fail=0,unknown=0;
 const safeCode=x=>["OK","FORBIDDEN","UNAUTHENTICATED","SESSION_EXPIRED","VALIDATION_ERROR","NOT_IMPLEMENTED","RATE_LIMIT","BUSY","MAINTENANCE"].includes(x)?x:"OTHER";
 async function check(label,action,payload,auth,expect){
  try{const r=await call(action,payload,auth);const yes=expect(r);lines.push(label+": "+(yes?"OK":"NG")+" ("+safeCode(r.code)+")");if(yes)pass++;else fail++;return r}catch{lines.push(label+": 未確認（通信失敗）");unknown++;return null}
 }
 const same=(r,code)=>r&&r.ok===(code==="OK")&&r.code===code;
 await check("本人・役割","session.me",{},token,r=>same(r,"OK")&&r.data?.user?.role===expectedRole);
 await check("本人設定","settings.get",{},token,r=>same(r,"OK")&&r.data?.theme===(expectedRole==="admin"?"sage":"dark"));
 await check("共有記録","record.list",{},token,r=>same(r,"OK")&&Array.isArray(r.data?.items)&&r.data.items.some(x=>x.id==="synthetic-record"));
 await check("管理者専用操作","admin.members",{},token,r=>same(r,expectedRole==="admin"?"OK":"FORBIDDEN"));
 await check("他人の設定指定","settings.get",{userId:"other"},token,r=>same(r,"VALIDATION_ERROR"));
 await check("役割偽装","admin.members",{role:"admin"},token,r=>same(r,"VALIDATION_ERROR"));
 await check("偽セッション","record.list",{},random(),r=>same(r,"SESSION_EXPIRED"));
 await check("未実装の完全削除","trash.purge",{},token,r=>same(r,"NOT_IMPLEMENTED"));
 await check("未認証","record.list",{},undefined,r=>same(r,"UNAUTHENTICATED"));
 await check("ログアウト","session.logout",{},token,r=>same(r,"OK")&&r.data?.revoked===true);
 await check("旧セッション","session.me",{},token,r=>same(r,"SESSION_EXPIRED"));
 return {lines,pass,fail,unknown};
}
$("batch").onclick=()=>run(async()=>{
 const t=session,expected=role;if(!t||!["admin","member"].includes(expected))return;
 clearPref();status("一括確認中…（権限・拒否・ログアウト）");
 const b=await verifyAndLogout(rpc,t,expected);
 session=null;role=null;
 results($("result").textContent+"\n一括試験: "+b.pass+"/11 OK, NG "+b.fail+", 未確認 "+b.unknown+"\n"+b.lines.join("\n"));
 status(b.pass===11?"一括確認完了・ログアウト済み":"一括確認完了・要確認項目あり");
});
$("verify").onclick=()=>run(async()=>{
 const t=session;if(!t)return;status("権限確認中…");const out=[];
 for(const action of ["session.me","settings.get","record.list","admin.members"]){const r=await rpc(action,{},t);out.push(action+": "+(r.ok?"OK":r.code));if(action==="session.me"&&r.ok)out.push("役割: "+r.data.user.role);if(action==="settings.get"&&r.ok)out.push("本人設定: "+r.data.theme)}
 const bad=await rpc("settings.get",{userId:"other"},t);out.push("他人の設定指定: "+(!bad.ok?"拒否":"異常"));
 const spoof=await rpc("admin.members",{role:"admin"},t);out.push("役割偽装: "+(!spoof.ok?"拒否":"異常"));
 const fake=await rpc("record.list",{},random());out.push("偽セッション: "+(!fake.ok?"拒否":"異常"));
 const destructive=await rpc("trash.purge",{},t);out.push("未実装の完全削除: "+(!destructive.ok?"拒否":"異常"));
 const unauth=await rpc("record.list");out.push("認証なし: "+(!unauth.ok?"拒否":"異常"));results($("result").textContent+"\n"+out.join("\n"));status("権限確認完了");
});
$("logout").onclick=()=>run(async()=>{clearPref();const t=session;session=null;role=null;status("ログアウト確認中…");try{const r=await rpc("session.logout",{},t),again=await rpc("session.me",{},t);status(r.ok&&!again.ok?"ログアウトと再アクセス拒否を確認":"サーバー失効の確認に失敗");results($("result").textContent+"\nログアウト: "+(r.ok&&!again.ok?"OK（旧セッション拒否）":"要確認"))}catch{status("端末内認証を消去。サーバー失効は未確認。")}});
$("copy").onclick=async()=>{const t="P02b v0.2.5 認証試験\n"+$("status").textContent+"\n"+$("result").textContent;try{await navigator.clipboard.writeText(t);$("copy").textContent="コピーしました"}catch{const el=document.createElement("textarea");el.value=t;document.querySelector("main").append(el);el.select()}};
window.addEventListener("pagehide",()=>{session=null;results("")});
window.addEventListener("pageshow",e=>{if(e.persisted){session=null;buttons();status("再ログインしてください")}});
function callbackFailure(pending,code,state,error,now){
 if(!pending||typeof pending!=="object")return "PENDING_MISSING";
 if(typeof pending.state!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(pending.state)||typeof state!=="string"||state!==pending.state)return "STATE_MISMATCH";
 if(!Number.isSafeInteger(pending.expiresAt)||now>=pending.expiresAt)return "CHALLENGE_EXPIRED";
 if(error){return ["login_required","interaction_required","account_selection_required","consent_required","access_denied","invalid_request","temporarily_unavailable","server_error","unauthorized_client","unsupported_response_type","invalid_scope"].includes(error)?"GOOGLE_"+error.toUpperCase():"GOOGLE_OTHER_ERROR";}
 if(!code)return "CODE_MISSING";
 if(typeof pending.verifier!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(pending.verifier))return "VERIFIER_MISSING";
 return null;
}
const query=new URLSearchParams(location.search),code=query.get("code"),state=query.get("state"),error=query.get("error");
if(code||state||error){try{history.replaceState(null,"",REDIRECT)}catch{status("URLの整理に失敗。ログインを中止してください。");throw Error("history")}}
if(!configured){try{sessionStorage.removeItem(KEY)}catch{}status("未設定。実Google認証はまだ有効化していません。");buttons()}
else if(code||state||error){run(async()=>{status("認証応答を確認中…");let pending;try{pending=JSON.parse(sessionStorage.getItem(KEY)||"null");sessionStorage.removeItem(KEY)}catch{status("認証引き継ぎ失敗: STORAGE_ERROR");results("診断: STORAGE_ERROR");return}const launch=!!pending?.launch;if(launch||standalone())pausePref();const failure=callbackFailure(pending,code,state,error,Math.floor(Date.now()/1000));if(failure){status("再認証またはログイン失敗: "+failure);results("診断: "+failure);return}status("GASで本人確認中…");let r;try{r=await rpc("session.login",{state,code,verifier:pending.verifier})}catch{status("GASとの認証通信に失敗");results("診断: GAS_LOGIN_COMMUNICATION");return}if(pending.negative){if(r.ok){try{await rpc("session.logout",{},r.data.session)}catch{}status("異常：PKCE不一致なのにログイン成功。試験を停止");results("PKCE拒否試験: NG")}else{status("PKCE不一致のログイン拒否: "+r.code);results("PKCE拒否試験: 拒否（正常ログインとの対照確認が必要）")}return}if(!r.ok){const reason=["UNAUTHENTICATED","FORBIDDEN","RATE_LIMIT","BUSY","MAINTENANCE","VALIDATION_ERROR"].includes(r.code)?r.code:"OTHER";status("ログイン拒否: "+reason);results("診断: GAS_"+reason);return}if(pending.expectedRole==="admin"&&r.data.user.role!=="admin"){let revoked=false;try{revoked=(await rpc("session.logout",{},r.data.session)).ok}catch{}status("想定外の利用者のため再認証を停止");results("診断: ROLE_MISMATCH\nサーバー失効: "+(revoked?"OK":"未確認"));return}session=r.data.session;role=r.data.user.role;status("本人確認成功。再送防止試験中…");let launchResult="";if(launch){const p=loadPref();if(standalone()&&p){try{localStorage.setItem(PREF,JSON.stringify({...p,auto:true}));launchResult="起動試験: "+(pending.launch==="auto"?"自動再認証":"初回再認証")+" OK\nホーム画面アプリ: YES\n端末設定: 保存済み\n"}catch{launchResult="起動試験: 端末保存失敗\n"}}else{launchResult="起動試験: アプリ外へ移動または端末設定なし\nホーム画面アプリ: "+(standalone()?"YES":"NO")+"\n"}}lastPolicy=r.data.sessionPolicy;
 const policy=lastPolicy&&lastPolicy.version==="P02b-v0.3.1"&&Number.isInteger(lastPolicy.ownActive)&&lastPolicy.ownActive>=1&&lastPolicy.ownActive<=3&&Number.isInteger(lastPolicy.evicted)&&lastPolicy.evicted>=0?"GAS: P02b-v0.3.1\n本人セッション数: "+lastPolicy.ownActive+"\n旧セッション整理: "+lastPolicy.evicted+"件\n":"GAS: 旧版または修正版未確認\n";
 results(launchResult+policy+(pending.expectedRole==="admin"?"再認証: OK\n":"")+"役割: "+role);try{const replay=await rpc("session.login",{state,code,verifier:pending.verifier});results($("result").textContent+"\n同一認可コード再送: "+(!replay.ok?"拒否":"異常"));}catch{results($("result").textContent+"\n同一認可コード再送: 通信失敗・未確認")}status("本人確認成功（架空データ専用）");})}
else{try{sessionStorage.removeItem(KEY)}catch{}if(standalone()&&loadPref()?.auto){location.replace(REDIRECT+"launch-v01.html")}else{status("v0.2.5 準備完了：Googleログインを開始できます");buttons()}}

})();
