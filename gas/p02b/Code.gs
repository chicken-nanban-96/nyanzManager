// P02b OIDC direct-token transport candidate. TEST ONLY.
function createP02b(env){
 const ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code});
 const opaque=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{43}$/.test(x);
 const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
 const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(x,k));
 const own=u=>({userId:u.userId,displayName:u.displayName,role:u.role});
 const config=env.config,ttl=300,touchInterval=Number.isInteger(env.sessionTouchInterval)&&env.sessionTouchInterval>=0&&env.sessionTouchInterval<=300?env.sessionTouchInterval:0,idle=1800+touchInterval,absolute=28800;
 function clean(s,t){s.challenges=s.challenges.filter(c=>c.expires>t);s.sessions=s.sessions.filter(c=>c.expires>t&&c.last+idle>t)}
 function gen(s,purpose){if(!Number.isSafeInteger(s.seq)||s.seq<0||s.seq>=Number.MAX_SAFE_INTEGER-1)throw Error("STATE");return env.derive(purpose+"|"+(++s.seq)+"|"+env.uuid())}
 function start(p){
  if(!exact(p,["codeChallenge"])||!opaque(p.codeChallenge))return no("VALIDATION_ERROR");
  return env.tx(s=>{const t=env.now();clean(s,t);if(s.challenges.length>=8)return no("RATE_LIMIT");
   if(!s.window||s.window.start+60<=t)s.window={start:t,count:0};
   if(s.window.count>=12)return no("RATE_LIMIT");s.window.count++;
   const state=gen(s,"state"),nonce=gen(s,"nonce");s.challenges.push({stateHash:env.hash(state),nonce,codeChallenge:p.codeChallenge,expires:t+ttl});
   return ok({state,nonce,expiresAt:t+ttl,clientId:config.clientId,redirectUri:config.redirectUri})});
 }
 function validate(c,challenge,t){return plain(c)&&["accounts.google.com","https://accounts.google.com"].includes(c.iss)&&c.aud===config.clientId&&(c.azp===undefined||c.azp===config.clientId)&&Number.isSafeInteger(c.exp)&&c.exp>t&&Number.isSafeInteger(c.iat)&&c.iat<=t+60&&c.iat>=t-600&&c.exp>c.iat&&c.nonce===challenge.nonce&&typeof c.sub==="string"&&/^[A-Za-z0-9_-]{1,255}$/.test(c.sub)&&c.email_verified===true&&typeof c.email==="string"&&c.email.length<=254}
 function finish(p){
  if(!exact(p,["state","code","verifier"])||!opaque(p.state)||!opaque(p.verifier)||typeof p.code!=="string"||p.code.length<1||p.code.length>2048||/[\x00-\x20\x7f]/.test(p.code))return no("UNAUTHENTICATED");
  const reserved=env.tx(s=>{const t=env.now();clean(s,t);const i=s.challenges.findIndex(c=>env.equal(c.stateHash,env.hash(p.state)));if(i<0)return null;const c=s.challenges[i];if(!env.equal(c.codeChallenge,env.hash(p.verifier)))return null;s.challenges.splice(i,1);return c});
  if(!reserved)return no("UNAUTHENTICATED");
  // Only this server-controlled fixed HTTPS token exchange may supply claims.
  // Never accept a browser-supplied ID token. No tokeninfo or fallback.
  let c;try{c=env.exchange(p.code,p.verifier)}catch{return no("UNAUTHENTICATED")}
  return env.tx(s=>{const t=env.now();clean(s,t);if(reserved.expires<=t||!validate(c,reserved,t))return no("UNAUTHENTICATED");
   let u=s.members.find(m=>m.subject===c.sub);
   if(u&&u.state!=="active")return no("FORBIDDEN");
   if(!u){const email=c.email.toLowerCase();if(!/^[a-z0-9._+%-]+@gmail\.com$/.test(email))return no("FORBIDDEN");
     u=s.members.find(m=>m.state==="invited"&&!m.subject&&m.email===email&&m.inviteExpires>t);
     if(!u)return no("FORBIDDEN");
   }
   // Only after verified Google claims and member authorization, retain up to
   // two of this user's most recently used sessions, then issue the third.
   // Never evict another user's live session. Existing v0.2 sessions belonging
   // to the other user may temporarily exceed the new per-user cap; they expire
   // normally or are trimmed on that user's next verified login.
   const mine=s.sessions.map((session,index)=>({session,index})).filter(x=>x.session.userId===u.userId);
   mine.sort((a,b)=>b.session.last-a.session.last||b.index-a.index);
   const remove=new Set(mine.slice(2).map(x=>x.index));
   s.sessions=s.sessions.filter((session,index)=>!remove.has(index));
   if(u.state==="invited"){u.subject=c.sub;u.state="active";delete u.email;delete u.inviteExpires}
   if(env.retainVerifiedEmail===true){const verified=c.email.toLowerCase();if(!/^[a-z0-9._+%-]+@gmail\.com$/.test(verified))return no("FORBIDDEN");u.verifiedEmail=verified}
   const token=gen(s,"session");s.sessions.push({tokenHash:env.hash(token),userId:u.userId,last:t,expires:t+absolute});
   return ok({user:own(u),session:token,expiresAt:t+absolute,sessionPolicy:{version:"P02b-v0.3.1",ownActive:s.sessions.filter(x=>x.userId===u.userId).length,evicted:remove.size}});
  });
 }
 function authenticated(action,p,auth){
  if(!exact(p,[]))return no("VALIDATION_ERROR");if(!opaque(auth))return no("UNAUTHENTICATED");
  return env.tx(s=>{const t=env.now();clean(s,t);const tokenHash=env.hash(auth),i=s.sessions.findIndex(x=>env.equal(x.tokenHash,tokenHash));if(i<0)return no("SESSION_EXPIRED");const ss=s.sessions[i],u=s.members.find(x=>x.userId===ss.userId);
   if(!u||u.state!=="active"||!["admin","member"].includes(u.role)){s.sessions.splice(i,1);return no("FORBIDDEN")}
   if(action==="admin.members"&&u.role!=="admin")return no("FORBIDDEN");
   if(action==="session.logout"){s.sessions.splice(i,1);return ok({revoked:true})}
   if(t-ss.last>=touchInterval)ss.last=t;
   if(action==="session.me")return ok({user:own(u),expiresAt:ss.expires});
   if(action==="settings.get")return ok({userId:u.userId,theme:u.theme});
   if(action==="admin.members")return ok({members:s.members.map(x=>({...own(x),state:x.state}))});
   return ok({items:[{id:"synthetic-record",title:"架空の記録のみ"}]});
  });
 }
 function dispatch(r){
  if(!plain(r)||r.apiVersion!==1||typeof r.action!=="string"||!plain(r.payload)||Object.keys(r).some(k=>!["apiVersion","action","payload","auth","requestId"].includes(k)))return no("VALIDATION_ERROR");
  if(r.action==="session.challenge"||r.action==="session.login"){if(r.auth!==undefined)return no("VALIDATION_ERROR");return r.action==="session.challenge"?start(r.payload):finish(r.payload)}
  if(!["session.me","session.logout","settings.get","admin.members","record.list"].includes(r.action))return no("NOT_IMPLEMENTED");
  return authenticated(r.action,r.payload,r.auth);
 }
 return {dispatch};
}
function directExchange(deps,config,code,verifier){
 const response=deps.fetch("https://oauth2.googleapis.com/token",{method:"post",contentType:"application/x-www-form-urlencoded",payload:{code,code_verifier:verifier,client_id:config.clientId,client_secret:config.clientSecret,redirect_uri:config.redirectUri,grant_type:"authorization_code"},followRedirects:false,validateHttpsCertificates:true,muteHttpExceptions:true});
 if(response.getResponseCode()!==200)throw Error("TOKEN_EXCHANGE");
 const raw=response.getContentText();if(typeof raw!=="string"||raw.length>32000)throw Error("TOKEN_EXCHANGE");
 const body=JSON.parse(raw),jwt=body.id_token;
 if(!body||body.error||typeof jwt!=="string"||jwt.length>12000)throw Error("TOKEN_EXCHANGE");
 const parts=jwt.split(".");if(parts.length!==3||parts.some(p=>!p||!/^[A-Za-z0-9_-]+$/.test(p)))throw Error("TOKEN_FORMAT");
 const header=JSON.parse(deps.decode(parts[0]));if(header.alg!=="RS256"||typeof header.kid!=="string"||Object.keys(header).some(k=>!["alg","kid","typ"].includes(k))||(header.typ!==undefined&&header.typ!=="JWT"))throw Error("TOKEN_FORMAT");
 // OIDC Core 3.1.3.7: direct TLS token endpoint response only. No signature verification here.
 // This is a candidate requiring formal review and live verification before production.
 return JSON.parse(deps.decode(parts[1]));
}

const P02B_KEY="P02B_STATE_V1";
const P02B_REDIRECT="https://chicken-nanban-96.github.io/nyanzManager-test/p02b/";
function p02bEnv_(){
 const p=PropertiesService.getScriptProperties(),clientId=p.getProperty("P02B_CLIENT_ID"),clientSecret=p.getProperty("P02B_CLIENT_SECRET"),seed=p.getProperty("P02B_SEED");
 if(p.getProperty("P02B_ENABLE")!=="SYNTHETIC_ONLY"||!clientId||!clientSecret||!seed||!/^[A-Za-z0-9_-]{43}$/.test(seed))throw Error("NOT_CONFIGURED");
 const config={clientId,clientSecret,redirectUri:P02B_REDIRECT};
 const b64=bytes=>Utilities.base64EncodeWebSafe(bytes).replace(/=+$/,"");
 const hash=v=>b64(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,v,Utilities.Charset.UTF_8));
 const equal=(a,b)=>{if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0};
 return {config,now:()=>Math.floor(Date.now()/1000),uuid:()=>Utilities.getUuid(),hash,equal,
  derive:v=>b64(Utilities.computeHmacSha256Signature(v,seed,Utilities.Charset.UTF_8)),
  tx:fn=>{const lock=LockService.getScriptLock();if(!lock.tryLock(3000))throw Error("BUSY");try{
   if(p.getProperty("P02B_ENABLE")!=="SYNTHETIC_ONLY")throw Error("DISABLED");
   const raw=p.getProperty(P02B_KEY);if(!raw)throw Error("NOT_INITIALIZED");const s=JSON.parse(raw);
   if(!Number.isSafeInteger(s.seq)||!Array.isArray(s.members)||!Array.isArray(s.challenges)||!Array.isArray(s.sessions)||s.members.length>2||!s.members.length)throw Error("STATE");
   const r=fn(s),next=JSON.stringify(s);if(Utilities.newBlob(next).getBytes().length>8000)throw Error("STATE_LIMIT");
   p.setProperty(P02B_KEY,next);return r;
  }finally{lock.releaseLock()}},
  exchange:(code,verifier)=>directExchange({fetch:(url,options)=>UrlFetchApp.fetch(url,options),decode:s=>Utilities.newBlob(Utilities.base64DecodeWebSafe(s+"=".repeat((4-s.length%4)%4))).getDataAsString("UTF-8")},config,code,verifier)};
}
// Dedicated NEW test Apps Script project only. Do not paste into the v0.5 project.
// No Drive scopes, no actual records. Enable only after review.
function doGet(){return p02bJson_({ok:true,code:"P02B_SYNTHETIC_ONLY",apiVersion:1,revision:"P02b-v0.3.1"})}
function p02bJson_(x){return ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON)}
function doPost(e){
 let requestId=null;
 try{
  const body=e&&e.postData&&e.postData.contents;
  if(typeof body!=="string"||body.length>16000||Utilities.newBlob(body).getBytes().length>16000)return p02bJson_({apiVersion:1,requestId,ok:false,code:"PAYLOAD_TOO_LARGE"});
  const r=JSON.parse(body);
  if(typeof r.requestId==="string"&&/^[a-zA-Z0-9_-]{1,64}$/.test(r.requestId))requestId=r.requestId;
  const result=createP02b(p02bEnv_()).dispatch(r);return p02bJson_({apiVersion:1,requestId,...result});
 }catch(err){return p02bJson_({apiVersion:1,requestId,ok:false,code:err.message==="BUSY"?"BUSY":"MAINTENANCE"})}
}
// Run manually as script owner once AFTER setting properties. Never web-dispatched.
// Initial two Gmail invitations set in the script properties, not source.
// Re-running must never reset member bindings, sessions or the derivation counter.
function initializeP02b(){
 const p=PropertiesService.getScriptProperties(),lock=LockService.getScriptLock();lock.waitLock(5000);
 try{
  if(p.getProperty(P02B_KEY))throw Error("Already initialized");
  const a=(p.getProperty("P02B_ADMIN_EMAIL")||"").trim().toLowerCase(),b=(p.getProperty("P02B_MEMBER_EMAIL")||"").trim().toLowerCase();
  if(!/^[a-z0-9._+%-]+@gmail\.com$/.test(a)||!/^[a-z0-9._+%-]+@gmail\.com$/.test(b)||a===b)throw Error("Two distinct invited Gmail addresses required");
  if(!/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(p.getProperty("P02B_CLIENT_ID")||"")||!p.getProperty("P02B_CLIENT_SECRET")||!/^[A-Za-z0-9_-]{43}$/.test(p.getProperty("P02B_SEED")||""))throw Error("Private configuration missing");
  const expires=Math.floor(Date.now()/1000)+7*86400;
  p.setProperty(P02B_KEY,JSON.stringify({seq:0,challenges:[],sessions:[],members:[{userId:"test-admin",displayName:"試験管理者",role:"admin",state:"invited",email:a,inviteExpires:expires,theme:"sage"},{userId:"test-member",displayName:"試験メンバー",role:"member",state:"invited",email:b,inviteExpires:expires,theme:"dark"}]}));
  p.deleteProperty("P02B_ADMIN_EMAIL");p.deleteProperty("P02B_MEMBER_EMAIL");
  console.log("P02b initialized. No secrets printed. Enable explicitly after review.");
 }finally{lock.releaseLock()}
}

// Owner-only editor actions. Never added to dispatch().
function authorizeP02b(){
 const response=UrlFetchApp.fetch("https://accounts.google.com/.well-known/openid-configuration",{followRedirects:false,validateHttpsCertificates:true,muteHttpExceptions:true});
 if(response.getResponseCode()!==200)throw Error("Google discovery unavailable");
 const d=JSON.parse(response.getContentText());
 if(d.issuer!=="https://accounts.google.com"||d.token_endpoint!=="https://oauth2.googleapis.com/token")throw Error("Unexpected Google metadata");
 console.log("Google discovery OK; PKCE metadata S256: "+(Array.isArray(d.code_challenge_methods_supported)&&d.code_challenge_methods_supported.includes("S256")));
}
function disableP02b(){
 const p=PropertiesService.getScriptProperties(),lock=LockService.getScriptLock();lock.waitLock(5000);
 try{
  p.deleteProperty("P02B_ENABLE");const raw=p.getProperty(P02B_KEY);
  if(raw){const s=JSON.parse(raw);s.challenges=[];s.sessions=[];p.setProperty(P02B_KEY,JSON.stringify(s))}
  console.log("P02b disabled; challenges and sessions cleared.");
 }finally{lock.releaseLock()}
}
