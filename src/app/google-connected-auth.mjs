// P03g synthetic-only OAuth client candidate. Never accepts arbitrary endpoints.
const REDIRECT="https://chicken-nanban-96.github.io/nyanzManager-test/connected/";
const KEY="nyanz-p03g-oauth-pending-v1",opaque=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{43}$/.test(x),no=code=>({ok:false,code});
const endpoint=x=>typeof x==="string"&&/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(x);
const clientId=x=>typeof x==="string"&&/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(x);
const b64=b=>btoa(String.fromCharCode(...b)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
function validGoogleConfig(c){return !!c&&c.enabled===true&&endpoint(c.apiUrl)&&clientId(c.clientId)}
function createGasTransport({apiUrl,fetcher=fetch,timeoutMs=45000}){
 if(!endpoint(apiUrl)||typeof fetcher!=="function"||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>120000)throw Error("INVALID_CONFIG");
 return async body=>{
  let action;try{action=JSON.parse(body)?.action}catch{}const native=action==="media.upload"||action==="media.readNative";
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),native?120000:timeoutMs),max=(action==="media.readNative"?34:16)*1024*1024;
  try{
   if(typeof body!=="string"||new TextEncoder().encode(body).length>(action==="media.upload"?34*1024*1024:524288))throw Error("PAYLOAD_TOO_LARGE");
   const r=await fetcher(apiUrl,{method:"POST",headers:{"Content-Type":"text/plain;charset=UTF-8"},credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",redirect:"follow",signal:abort.signal,body});
   const url=new URL(r.url);
   if(!r.ok||!(r.url===apiUrl||url.origin==="https://script.googleusercontent.com"&&url.pathname==="/macros/echo")||!/^application\/json(?:;|$)/i.test(r.headers.get("content-type")||""))throw Error("INVALID_RESPONSE");
   const n=Number(r.headers.get("content-length"));if(n>max)throw Error("RESPONSE_LIMIT");
   if(!r.body?.getReader){const text=await r.text();if(new TextEncoder().encode(text).length>max)throw Error("RESPONSE_LIMIT");return text}
   const reader=r.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let size=0,out="";
   try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw Error("RESPONSE_LIMIT");out+=decoder.decode(value,{stream:true})}out+=decoder.decode();return out}
   finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
  }finally{clearTimeout(timer)}
 };
}
function createGoogleFlow({config,client,storage,random=()=>b64(crypto.getRandomValues(new Uint8Array(32))),digest=async s=>b64(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))),now=()=>Math.floor(Date.now()/1000)}){
 if(!validGoogleConfig(config)||typeof client?.call!=="function"||!storage)throw Error("INVALID_CONFIG");
 function clear(){try{storage.removeItem(KEY)}catch{}}
 async function begin(){
  clear();
  try{
   const verifier=random();if(!opaque(verifier))return no("RANDOM_FAILED");
   const codeChallenge=await digest(verifier);if(!opaque(codeChallenge))return no("DIGEST_FAILED");
   const r=await client.call("session.challenge",{codeChallenge});if(!r.ok)return r;
   const c=r.data,t=now();
   if(!c||c.clientId!==config.clientId||c.redirectUri!==REDIRECT||!opaque(c.state)||!opaque(c.nonce)||!Number.isSafeInteger(c.expiresAt)||c.expiresAt<=t||c.expiresAt>t+360)return no("INVALID_CHALLENGE");
   storage.setItem(KEY,JSON.stringify({state:c.state,verifier,expiresAt:c.expiresAt,...(c.inlineView===true?{inlineView:true,...(c.pagedHistory===true?{pagedHistory:true}:{})}:{})}));
   const q=new URLSearchParams({client_id:config.clientId,redirect_uri:REDIRECT,response_type:"code",scope:"openid email",state:c.state,nonce:c.nonce,code_challenge:codeChallenge,code_challenge_method:"S256",access_type:"online",prompt:"select_account"});
   return {ok:true,url:"https://accounts.google.com/o/oauth2/v2/auth?"+q};
  }catch{clear();return no("LOGIN_START_FAILED")}
 }
 async function complete(search){
  let p;
  try{p=JSON.parse(storage.getItem(KEY)||"null");storage.removeItem(KEY)}catch{clear();return no("PENDING_MISSING")}
  try{
   const q=new URLSearchParams(search),state=q.get("state"),code=q.get("code"),error=q.get("error"),t=now();
   if(!p||!opaque(p.state)||!opaque(p.verifier)||!Number.isSafeInteger(p.expiresAt)||p.expiresAt<=t||q.getAll("state").length!==1||!opaque(state)||state!==p.state)return no("STATE_MISMATCH");
   if(error||q.getAll("code").length!==1||typeof code!=="string"||!code||code.length>2048||/[\x00-\x20\x7f]/.test(code))return no("LOGIN_REJECTED");
   const r=await client.call("session.login",{state,code,verifier:p.verifier},p.inlineView===true?{includeView:true,...(p.pagedHistory===true?{historyMode:"paged"}:{})}:{});if(!r.ok)return r;
   const d=r.data,u=d?.user;
   if(!opaque(d?.session)||!Number.isSafeInteger(d.expiresAt)||d.expiresAt<=t||!((u?.userId==="fixture-admin"&&u.role==="admin")||(u?.userId==="fixture-member"&&u.role==="member")))return no("INVALID_SESSION");
   return {ok:true,session:d.session,user:{userId:u.userId,role:u.role},...(p.inlineView===true&&r.view?.actor===u.userId?{view:r.view}:{})};
  }catch{return no("LOGIN_FAILED")}
 }
 return {begin,complete,clear};
}
export {REDIRECT,validGoogleConfig,createGasTransport,createGoogleFlow};
