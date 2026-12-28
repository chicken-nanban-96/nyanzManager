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
   return ok({state,nonce,expiresAt:t+ttl,clientId:config.clientId,redirectUri:config.redirectUri,...(env.driveGrants?{unifiedDriveLogin:true}:{})})});
 }
 function validate(c,challenge,t){return plain(c)&&["accounts.google.com","https://accounts.google.com"].includes(c.iss)&&c.aud===config.clientId&&(c.azp===undefined||c.azp===config.clientId)&&Number.isSafeInteger(c.exp)&&c.exp>t&&Number.isSafeInteger(c.iat)&&c.iat<=t+60&&c.iat>=t-600&&c.exp>c.iat&&c.nonce===challenge.nonce&&typeof c.sub==="string"&&/^[A-Za-z0-9_-]{1,255}$/.test(c.sub)&&c.email_verified===true&&typeof c.email==="string"&&c.email.length<=254}
 function finish(p){
  if(!exact(p,["state","code","verifier"])||!opaque(p.state)||!opaque(p.verifier)||typeof p.code!=="string"||p.code.length<1||p.code.length>2048||/[\x00-\x20\x7f]/.test(p.code))return no("UNAUTHENTICATED");
  const reserved=env.tx(s=>{const t=env.now();clean(s,t);const i=s.challenges.findIndex(c=>env.equal(c.stateHash,env.hash(p.state)));if(i<0)return null;const c=s.challenges[i];if(!env.equal(c.codeChallenge,env.hash(p.verifier)))return null;s.challenges.splice(i,1);return c});
  if(!reserved)return no("UNAUTHENTICATED");
  // Only this server-controlled fixed HTTPS token exchange may supply claims.
  // Never accept a browser-supplied ID token. No tokeninfo or fallback.
  let c;try{c=env.exchange(p.code,p.verifier)}catch{return no("UNAUTHENTICATED")}
  const result=env.tx(s=>{const t=env.now();clean(s,t);if(reserved.expires<=t||!validate(c,reserved,t))return no("UNAUTHENTICATED");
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
  // Save only the grant from the same verified Google exchange and only after
  // the authorized member session has actually been committed.
  if(result.ok&&env.driveGrants)try{env.driveGrants.save(result.data.session,c.driveGrant,result.data.expiresAt)}catch{}
  return result;
 }
 function authenticated(action,p,auth){
  if(!exact(p,[]))return no("VALIDATION_ERROR");if(!opaque(auth))return no("UNAUTHENTICATED");
  return env.tx(s=>{const t=env.now();clean(s,t);const tokenHash=env.hash(auth),i=s.sessions.findIndex(x=>env.equal(x.tokenHash,tokenHash));if(i<0)return no("SESSION_EXPIRED");const ss=s.sessions[i],u=s.members.find(x=>x.userId===ss.userId);
   if(!u||u.state!=="active"||!["admin","member"].includes(u.role)){s.sessions.splice(i,1);return no("FORBIDDEN")}
   if(action==="admin.members"&&u.role!=="admin")return no("FORBIDDEN");
   if(action==="session.logout"){s.sessions.splice(i,1);return ok({revoked:true})}
   if(t-ss.last>=touchInterval)ss.last=t;
   if(action==="session.me"||action==="session.driveToken")return ok({user:own(u),expiresAt:ss.expires});
   if(action==="settings.get")return ok({userId:u.userId,theme:u.theme});
   if(action==="admin.members")return ok({members:s.members.map(x=>({...own(x),state:x.state}))});
   return ok({items:[{id:"synthetic-record",title:"架空の記録のみ"}]});
  });
 }
 function dispatch(r){
  if(!plain(r)||r.apiVersion!==1||typeof r.action!=="string"||!plain(r.payload)||Object.keys(r).some(k=>!["apiVersion","action","payload","auth","requestId"].includes(k)))return no("VALIDATION_ERROR");
  if(r.action==="session.challenge"||r.action==="session.login"){if(r.auth!==undefined)return no("VALIDATION_ERROR");return r.action==="session.challenge"?start(r.payload):finish(r.payload)}
  if(!["session.me","session.logout","settings.get","admin.members","record.list","session.driveToken"].includes(r.action))return no("NOT_IMPLEMENTED");
  if(r.action==="session.driveToken"&&!env.driveGrants)return no("NOT_IMPLEMENTED");
  const result=authenticated(r.action,r.payload,r.auth);
  if(!result.ok)return result;
  if(r.action==="session.logout"&&env.driveGrants)try{env.driveGrants.remove(r.auth)}catch{}
  if(r.action==="session.driveToken"){try{return env.driveGrants.get(r.auth,result.data.expiresAt)}catch{return no("DIRECT_AUTH_UNAVAILABLE")}}
  return result;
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

export {createP02b,directExchange};
