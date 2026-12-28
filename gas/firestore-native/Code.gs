// Native Firestore owner-only bundle; no legacy journal or smoke.
// src/p02b/core.mjs
const M1=(()=>{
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


return {createP02b,directExchange};
})();

// src/p03e/snapshot-journal.mjs
const M2=(()=>{
// Offline integration prototype. Trusted server-generated fixture snapshots ONLY.
// No client endpoint, no auth/session state, no Drive calls, no real user records.
const groups={domain:["cat","hospital","visit","chartNumber"],medical:["medicine","examinationType","appointmentPurpose","examination","concern","appointment","membership","examinationPlan","calendarEvent","benefitUse","relation"],notes:["folder","tag","template","note","tagAssignment"]};
const clone=x=>JSON.parse(JSON.stringify(x)),plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x),gen=x=>Number.isSafeInteger(x)&&x>=0,actors=["fixture-admin","fixture-member"],digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
function validateSnapshot(s,mediaIds=new Set()){
 if(!(exact(s,["schemaVersion","mode","domain","medical","notes","notifications"])||exact(s,["schemaVersion","mode","domain","medical","notes","notifications","drafts"]))||s.schemaVersion!==2||s.mode!=="SYNTHETIC_ONLY")throw Error("SCHEMA_MISMATCH");
 if(Object.hasOwn(s,"drafts")){if(!exact(s.drafts,["generation","owners"])||!gen(s.drafts.generation)||!exact(s.drafts.owners,actors))throw Error("INTEGRITY_ERROR");for(const a of actors){const rows=s.drafts.owners[a];if(!plain(rows)||Object.keys(rows).length>30)throw Error("INTEGRITY_ERROR");for(const [key,r] of Object.entries(rows))if(!id(key)||!exact(r,["id","revision","value","updatedAt"])||r.id!==key||!gen(r.revision)||r.revision<1||r.revision>s.drafts.generation||!plain(r.value)||!Number.isFinite(Date.parse(r.updatedAt)))throw Error("INTEGRITY_ERROR")}}
 const map=new Map();
 const n=s.notifications;if(!exact(n,["generation","sequence","settings","inbox"])||!gen(n.generation)||!gen(n.sequence)||!exact(n.settings,actors)||!exact(n.inbox,actors))throw Error("INTEGRITY_ERROR");
 const nids=new Set();for(const a of actors){if(!plain(n.settings[a])||!Array.isArray(n.inbox[a]))throw Error("INTEGRITY_ERROR");for(const [k,p] of Object.entries(n.settings[a])){if(!exact(p,["app","push","leadMinutes"])||typeof p.app!=="boolean"||typeof p.push!=="boolean"||!gen(p.leadMinutes)||p.leadMinutes>525600)throw Error("INTEGRITY_ERROR")}for(const r of n.inbox[a]){if(!plain(r)||r.userId!==a||!id(r.id)||nids.has(r.id)||!id(r.kind)||!plain(r.delivery)||!Number.isFinite(Date.parse(r.createdAt))||r.readAt!==null&&!Number.isFinite(Date.parse(r.readAt)))throw Error("INTEGRITY_ERROR");nids.add(r.id)}}
 for(const [k,types] of Object.entries(groups)){
  const m=s[k],rows=k==="domain"?"shards":"records",ops=k==="domain"?"operations":"ops";
  if(!exact(m,["generation",rows,"history","conflicts",ops,...(k==="notes"?["settings"]:[])])||!gen(m.generation)||!(exact(m[rows],types)||k==="notes"&&exact(m[rows],types.filter(t=>t!=="tagAssignment")))||!Array.isArray(m.history)||!Array.isArray(m.conflicts)||!plain(m[ops]))throw Error("INTEGRITY_ERROR");
  for(const t of types){
   if(k==="notes"&&t==="tagAssignment"&&!Object.hasOwn(m[rows],t))continue;
   if(!Array.isArray(m[rows][t]))throw Error("INTEGRITY_ERROR");
   for(const r of m[rows][t]){if(!plain(r)||r.type!==t||!id(r.id)||map.has(r.id)||!gen(r.revision)||r.revision<1||!actors.includes(r.createdBy)||!actors.includes(r.updatedBy))throw Error("INTEGRITY_ERROR");map.set(r.id,r)}
  }
  for(const [op,entry] of Object.entries(m[ops])){if(!id(op)||!plain(entry)||typeof entry.signature!=="string"||!plain(entry.result))throw Error("INTEGRITY_ERROR");let sig;try{sig=JSON.parse(entry.signature)}catch{throw Error("INTEGRITY_ERROR")}if(!actors.includes(sig.actor))throw Error("INTEGRITY_ERROR")}
 }
 if(!exact(s.notes.settings,actors))throw Error("INTEGRITY_ERROR");
 for(const a of actors){const p=s.notes.settings[a];if(!plain(p)||!gen(p.revision)||!plain(p.appearance)||!Array.isArray(p.favorites)||!Array.isArray(p.notePins))throw Error("INTEGRITY_ERROR")}
 const ref=(v,t)=>{if(v==null)return;if(!id(v)||!map.has(v)||t&&map.get(v).type!==t)throw Error("INVALID_REFERENCE")};
 const assigned=new Set();
 for(const r of map.values()){
  ref(r.catId,"cat");ref(r.hospitalId,"hospital");ref(r.examinationTypeId,"examinationType");ref(r.folderId,"folder");ref(r.parentId,"folder");ref(r.previousMembershipId,"membership");ref(r.membershipId,"membership");
  for(const c of r.cats||[])ref(c.catId,"cat");for(const c of r.scope?.catIds||[])ref(c,"cat");for(const t of r.tagIds||[])ref(t,"tag");for(const p of r.purposes||[])ref(p.purposeId,"appointmentPurpose");for(const b of r.benefits||[])ref(b.examinationTypeId,"examinationType");
  if(r.type==="tagAssignment"){if(!exact(r.target,["type","id"])||!["cat","visit","examination","concern","appointment","membership","examinationPlan","calendarEvent","medicine","hospital"].includes(r.target.type)||assigned.has(r.target.id)||!Array.isArray(r.tagIds)||new Set(r.tagIds).size!==r.tagIds.length)throw Error("INVALID_REFERENCE");ref(r.target.id,r.target.type);assigned.add(r.target.id);if(r.tagIds.some(id=>map.get(id)?.deletedAt))throw Error("INVALID_REFERENCE")}
  if(r.type==="relation"){if(!r.from||!r.to)throw Error("INVALID_REFERENCE");ref(r.from.id,r.from.type);ref(r.to.id,r.to.type)}
  if(r.type==="benefitUse"&&!map.get(r.membershipId)?.benefits.some(b=>b.id===r.benefitId))throw Error("INVALID_REFERENCE");
 }
 for(const k of Object.keys(groups))for(const h of s[k].history){if(!plain(h)||!id(h.recordId)||!map.has(h.recordId)||h.after?.id!==h.recordId||h.after?.type!==map.get(h.recordId).type||h.before&&h.before.id!==h.recordId)throw Error("INTEGRITY_ERROR")}
 // Fixture references are allowed; local originals must be present in the same committed manifest.
 function walk(x){if(!x||typeof x!=="object")return;if(Object.hasOwn(x,"attachmentId")&&!["sample-photo","sample-pdf","sample-video"].includes(x.attachmentId)&&!mediaIds.has(x.attachmentId))throw Error("MEDIA_NOT_CONNECTED");for(const v of Object.values(x))walk(v)}
 walk(s);return true;
}
// Canonical names come from record context, not the phone's filename. Current records take precedence over history and drafts.
function originalNamePlan(snapshot,media,hash){
 const byId=new Map(media.map(m=>[m.id,m])),names=new Map(),cats=new Map((snapshot.domain.shards.cat||[]).map(c=>[c.id,c.name]));
 const types={visit:"診察記録",examination:"検査記録",concern:"気になること",note:"自由メモ",cat:"プロフィール",hospital:"病院",medicine:"薬",appointment:"通院予約",examinationPlan:"検査予定",membership:"会員",calendarEvent:"予定",template:"定型文",examinationType:"検査種類",appointmentPurpose:"診察目的",benefitUse:"特典"};
 const clean=(x,fallback)=>Array.from(String(x||fallback).normalize("NFKC").replace(/[\x00-\x1f\x7f\\/:*?"<>|]+/g,"-").replace(/\s+/g," ").trim()).slice(0,36).join("")||fallback;
 const day=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(x)?x.slice(0,10):null;
 function date(r){return day(r.date?.value??r.date??r.scheduled?.date??r.eventDate??r.plannedDate?.value??r.usedDate??r.joinedDate?.value??r.occurredAt)||(r.importSource?"日付不明":day(r.createdAt)||"日付不明")}
 const catNames=ids=>ids.length?clean([...new Set(ids.map(id=>cats.get(id)||"猫不明"))].join("・"),"猫不明"):"対象なし";
 function collect(value,out){if(!value||typeof value!=="object")return;if(typeof value.attachmentId==="string"){out.push(value.attachmentId);return}for(const v of Object.values(value))collect(v,out)}
 function add(value,r,ids,label,when){
  const found=[];collect(value,found);const counts=new Map();for(const key of found){const m=byId.get(key);if(!m)continue;const kind=m.mime==="application/pdf"?"PDF":m.mime.startsWith("image/")?"画像":m.mime.startsWith("video/")?"動画":m.mime.startsWith("audio/")?"音声":"資料",n=(counts.get(kind)||0)+1;counts.set(kind,n);if(names.has(key))continue;const suffix=hash(key).slice(0,12),detail=r.type==="note"||r.type==="concern"?clean(r.title,"無題"):"";names.set(key,[when||date(r),catNames(ids),clean(label||types[r.type],"資料"),detail,kind+String(n).padStart(2,"0")].filter(Boolean).join("_")+"__"+suffix+"."+m.ext)}
 }
 function record(r){if(!r||!r.type)return;const ids=r.type==="cat"?[r.id]:r.cats?r.cats.map(c=>c.catId):r.catId?[r.catId]:r.scope?.mode==="all"?[...cats.keys()]:r.scope?.catIds||[];
  if(r.type==="visit"){for(const c of r.cats||[])add(c.attachments||[],r,[c.catId],"診察記録");add(r.commonAttachments||[],r,ids,"診察記録_共通");return}
  add(r.attachments||[],r,ids);add(r.photos||[],r,ids,"プロフィール写真");add(r.lineAttachments||[],r,ids,"LINE資料");for(const e of r.entries||[])add(e.attachments||[],r,ids,"気になること_経過",day(e.occurredAt)||day(e.createdAt));
  // Unusual attachment-bearing fields still retain a meaningful record association.
  add(r,r,ids);
 }
 const records=[...Object.values(snapshot.domain.shards),...Object.values(snapshot.medical.records),...Object.values(snapshot.notes.records)].flat().filter(r=>r&&r.type);
 records.sort((a,b)=>Number(!!a.deletedAt)-Number(!!b.deletedAt)||String(a.createdAt||"").localeCompare(String(b.createdAt||""))||a.id.localeCompare(b.id));for(const r of records)record(r);
 for(const group of [snapshot.domain,snapshot.medical,snapshot.notes])for(const h of group.history||[]){record(h.after);record(h.before)}
 for(const m of media)if(!names.has(m.id))names.set(m.id,"日付不明_関連資料_"+(m.mime==="application/pdf"?"PDF":m.mime.startsWith("image/")?"画像":m.mime.startsWith("video/")?"動画":"資料")+"__"+hash(m.id).slice(0,12)+"."+m.ext);
 return names
}

return {validateSnapshot,originalNamePlan};
})();

// src/p03e/command-gateway.mjs
const M3=(()=>{
// Offline authenticated command gateway. Fixture accounts only.
// Not a deployed API. The request lock must also serialize all auth mutations
// (login/revocation/logout) in any future server adapter; journal lock is separate.
const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),own=(x,k)=>Object.hasOwn(x,k),exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>own(x,k));
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x),revision=x=>Number.isSafeInteger(x)&&x>=0;
const core=["cat","hospital","visit","chartNumber"],medical=["medicine","examinationType","appointmentPurpose","examination","concern","appointment","membership","examinationPlan","calendarEvent"],notes=["folder","tag","template","note"],types=[...core,...medical,...notes],actions=["record.list","record.get","record.page","record.searchPage","record.historyPage","record.create","record.update","settings.get","settings.update","operation.status","trash.list","trash.delete","trash.restore","trash.purgePreview","trash.purge","relation.list","relation.link","relation.unlink","tags.get","tags.set","tags.merge","tags.remove","settings.mark","folder.remove","template.remove","concern.append","concern.editEntry","benefit.list","benefit.use","plan.createRecord","appointment.createVisit","notification.list","notification.settings.get","notification.settings.update","notification.settings.reset","notification.mark","notification.markAll","media.begin","media.chunk","media.finish","media.discard","media.info","media.read","media.upload","media.readNative","media.limits","media.thumbnail.get","media.thumbnail.put","storage.usage","storage.auditStatus","backup.status","backup.request","backup.schedule","backup.restoreList","backup.restorePreview","backup.restorePlan","backup.exportManifest","backup.exportSnapshot","backup.exportOriginal","conflict.list","conflict.get","draft.list","draft.get","draft.save","draft.remove","draft.submit","note.duplicate","record.move","settings.moveFavorite","settings.rememberSearch","cat.appearance","view.load"];
const ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code});
const clone=x=>JSON.parse(JSON.stringify(x));
function safe(x,depth=0){if(depth>40)return false;if(x===null||typeof x==="boolean")return true;if(typeof x==="number")return Number.isFinite(x);if(typeof x==="string")return x.length<=262144;if(Array.isArray(x))return x.length<=10000&&x.every(v=>safe(v,depth+1));return plain(x)&&Object.keys(x).length<=1000&&Object.keys(x).every(k=>!["__proto__","prototype","constructor"].includes(k)&&safe(x[k],depth+1))}
function createCommandGateway({auth,journal,makeData,withRequestLock,mode,byteSize,detectMedia,staging=null,now=()=>Date.now(),deferMedia=false,storageQuota=null,deltaViews=false,backupControl=null,thumbnailStore=null,hashBytes=null,binaryTransfer=null,makeNotifications=null,largeMedia=null,maxStageBytes=24*1024*1024}){
 if(mode!=="SYNTHETIC_ONLY"||typeof withRequestLock!=="function")throw Error("DISABLED");
 // Private staging is deliberately volatile until a record commits the original.
 const volatilePending=new Map(),chunkLimit=65536,uploadChunkLimit=131072,fileLimit=journal.mediaLimits?.maxFile??12*1024*1024,stageLimit=maxStageBytes,totalLimit=journal.mediaLimits?.maxCommittedBytes??stageLimit,countLimit=journal.mediaLimits?.maxCommittedCount??100;
 const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
 const meta=m=>({id:m.id,name:m.name,mime:m.mime,ext:m.ext,size:m.size??m.bytes.length});
 function notificationCommand(n,actor,action,p,version){
  if(action==="notification.list"){if(!exact(p,["unreadOnly"])||typeof p.unreadOnly!=="boolean")return no("VALIDATION_ERROR");return n.list(actor,p.unreadOnly)}
  if(action==="notification.settings.get"){if(!exact(p,[]))return no("VALIDATION_ERROR");return n.getSettings(actor)}
  if(action==="notification.mark"){if(!exact(p,["id"])||!id(p.id))return no("VALIDATION_ERROR");return n.mark(actor,p.id)}
  const update=action==="notification.settings.update";
  if(!exact(p,update?["expectedGeneration","patches"]:["expectedGeneration"])||!revision(p.expectedGeneration)||update&&(!plain(p.patches)||!Object.keys(p.patches).length||Object.values(p.patches).some(x=>!plain(x)||!Object.keys(x).length)))return no("VALIDATION_ERROR");
  if(p.expectedGeneration!==version)return no("STALE_NOTIFICATION_GENERATION");
  return update?n.setMany(actor,p.patches):action==="notification.settings.reset"?n.reset(actor):n.markAll(actor)
 }
 function locate(s,op){const a=[["domain",s.domain.operations],["medical",s.medical.ops],["notes",s.notes.ops]].filter(([k,m])=>own(m,op));if(a.length>1)throw Error("INTEGRITY_ERROR");if(!a.length)return null;const [kind,m]=a[0],entry=m[op],sig=JSON.parse(entry.signature);return {kind,entry,sig}}
 function resultOf(entry){const r=entry.result;return r.ok?ok(clone(r.item??r.data??null)):no(r.code==="CONFLICT"?"CONFLICT":r.code||"VALIDATION_ERROR")}
 function target(x){return exact(x,["type","id"])&&[...types,"benefitUse"].includes(x.type)&&id(x.id)}
 function readCommittedMedia(action,p,generation,originalRow,actor){
     if(action==="media.openDrive"){if(!exact(p,["id"]))return no("VALIDATION_ERROR");if(!originalRow)return no("NOT_FOUND");return typeof journal.readOriginalLink==="function"?journal.readOriginalLink(originalRow.id,generation,actor):no("NOT_IMPLEMENTED")}
     if(action==="media.thumbnail.get"||action==="media.thumbnail.put"){
      const put=action==="media.thumbnail.put";
      if(!exact(p,put?["id","hex"]:["id"]))return no("VALIDATION_ERROR");
      const original=originalRow;
      if(!original)return no("NOT_FOUND");
      if(!original.mime.startsWith("image/")&&original.mime!=="application/pdf"&&!original.mime.startsWith("video/"))return no("MEDIA_TYPE");
      if(put&&!original.mime.startsWith("image/")&&!original.mime.startsWith("video/"))return no("MEDIA_TYPE");
      if(!thumbnailStore||!original.sha256)return no("NOT_IMPLEMENTED");
      const validHex=v=>typeof v==="string"&&v.length>=12&&v.length<=98304&&v.length%2===0&&/^[a-f0-9]+$/.test(v);
      const previewType=v=>{const sample=v.length>70?v.slice(0,66)+v.slice(-4):v,b=new Uint8Array(sample.length/2);for(let i=0;i<b.length;i++)b[i]=parseInt(sample.slice(i*2,i*2+2),16);return detectMedia(b)?.mime};
      const jpeg=v=>validHex(v)&&previewType(v)==="image/jpeg";
      try{
       const key=thumbnailStore.hash(JSON.stringify([original.id,original.sha256])),parse=raw=>{
        if(raw===null)return null;const v=JSON.parse(raw);
        if(v?.schema===2){if(!exact(v,["schema","originalId","originalSha","mime","hex","sha256"])||!["image/jpeg","image/png"].includes(v.mime)||typeof v.hex!=="string"||v.hex.length<12||v.hex.length>262144||v.hex.length%2||!/^[a-f0-9]+$/.test(v.hex))throw Error("INTEGRITY_ERROR")}else if(!exact(v,["schema","originalId","originalSha","hex","sha256"])||v.schema!==1||!jpeg(v.hex))throw Error("INTEGRITY_ERROR");if(v.originalId!==original.id||v.originalSha!==original.sha256||previewType(v.hex)!==(v.mime??"image/jpeg")||thumbnailStore.hash(v.hex)!==v.sha256)throw Error("INTEGRITY_ERROR");
        return v;
       };
       let raw=null,v=null,repair=false;
       try{raw=thumbnailStore.read(key)}catch(e){if(e.message!=="INTEGRITY_ERROR"||typeof thumbnailStore.repair!=="function")throw e;repair=true}
       if(!repair)try{v=parse(raw)}catch(e){if(typeof thumbnailStore.repair!=="function")throw e;repair=true}
       const save=proposed=>parse((repair?thumbnailStore.repair:thumbnailStore.write)(key,JSON.stringify(proposed)));
       if(!v&&put){if(!jpeg(p.hex))return no("MEDIA_TYPE");const proposed={schema:1,originalId:original.id,originalSha:original.sha256,hex:p.hex,sha256:thumbnailStore.hash(p.hex)};v=save(proposed)}
       if(!v&&!put&&typeof journal.readOriginalThumbnail==="function"){const z=journal.readOriginalThumbnail(original.id,generation);if(z.ok){const h=hex(z.data.bytes),sha256=thumbnailStore.hash(h),proposed={schema:2,originalId:original.id,originalSha:original.sha256,mime:z.data.mime,hex:h,sha256};if(thumbnailStore.cacheProvider===true)try{save(proposed)}catch{}return ok({id:original.id,mime:z.data.mime,hex:h,sha256})}if(!["THUMBNAIL_NOT_FOUND","NOT_IMPLEMENTED"].includes(z.code))return z}
       if(!v)return no("THUMBNAIL_NOT_FOUND");
       return ok({id:original.id,mime:v.mime??"image/jpeg",hex:v.hex,sha256:v.sha256});
      }catch(e){return no(["NOT_IMPLEMENTED","FIRESTORE_QUOTA","FIRESTORE_ACCESS"].includes(e.message)?e.message:"THUMBNAIL_UNAVAILABLE")}
     }
     if(action==="media.readLarge"){
      if(!largeMedia||!binaryTransfer||!exact(p,["id","offset","length"])||!revision(p.offset)||!Number.isSafeInteger(p.length)||p.length<1||p.length>(journal.mediaLimits?.rangeReadLimit??2*1024*1024))return no("VALIDATION_ERROR");
      const x=originalRow;if(!x)return no("NOT_FOUND");if(p.offset>=x.size||typeof journal.readOriginalRange!=="function")return no("VALIDATION_ERROR");
      const z=journal.readOriginalRange(x.id,generation,p.offset,p.length);if(!z.ok)return z;return ok({...meta(x),sha256:x.sha256,offset:p.offset,base64:binaryTransfer.encode(z.data.bytes),eof:p.offset+z.data.bytes.length===x.size});
     }
     if(action==="media.readNative"){
      if(!binaryTransfer||!journal.mediaLimits?.nativeOriginals)return no("NOT_IMPLEMENTED");if(!exact(p,["id"]))return no("VALIDATION_ERROR");const x=originalRow;if(!x)return no("NOT_FOUND");if(x.size>24*1024*1024)return no("RANGE_REQUIRED");const z=typeof journal.readOriginalForDisplay==="function"?journal.readOriginalForDisplay(x.id,generation):journal.readOriginal(x.id,generation);if(!z.ok)return z;return ok({...meta(x),sha256:x.sha256,base64:binaryTransfer.encode(z.data.bytes)})
     }
     if(action==="media.info"||action==="media.read"){
      // Only committed originals can be read across the two household accounts.
      if(!exact(p,action==="media.info"?["id"]:["id","offset","length"]))return no("VALIDATION_ERROR");
      const x=originalRow;if(!x)return no("NOT_FOUND");
      if(action==="media.info")return ok({...meta(x),...(deferMedia&&x.sha256?{sha256:x.sha256,readChunkLimit:131072}:{})});
      const size=x.size??x.bytes.length;if(!revision(p.offset)||!Number.isInteger(p.length)||p.length<1||p.length>(deferMedia?131072:chunkLimit)||p.offset>=size)return no("VALIDATION_ERROR");
      const end=Math.min(size,p.offset+p.length);if(deferMedia){const r=journal.readOriginalRange(x.id,generation,p.offset,p.length);if(!r.ok)return r;return ok({id:x.id,offset:p.offset,hex:hex(r.data.bytes),eof:end===size})}return ok({id:x.id,offset:p.offset,hex:hex(x.bytes.subarray(p.offset,end)),eof:end===size});
     }
  return no("NOT_IMPLEMENTED");
 }
 function dispatch(r,options={}){
  try{
   const large=!!largeMedia&&["media.large.begin","media.large.chunk","media.large.status","media.large.finish"].includes(r?.action),direct=r?.action==="media.upload"&&binaryTransfer&&staging?.native||large&&r.action==="media.large.chunk";
   if(!exact(r,["apiVersion","requestId","action","auth","payload"])||r.apiVersion!==1||!id(r.requestId)||!plain(r.payload)||!safe(direct?{...r,payload:{...r.payload,base64:""}}:r)||(!direct&&byteSize(JSON.stringify(r))>512*1024))return no("VALIDATION_ERROR");
   if(!actions.includes(r.action)&&!large&&!(largeMedia&&r.action==="media.readLarge")&&!(journal.mediaLimits?.directView===true&&r.action==="media.openDrive")&&!(r.action==="media.preview.batch"&&typeof journal.readMediaItemsCurrent==="function"&&binaryTransfer))return no("NOT_IMPLEMENTED");
   if(typeof r.auth!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(r.auth))return no("UNAUTHENTICATED");
   return withRequestLock(()=>{
    const a=auth.dispatch({apiVersion:1,action:"session.me",auth:r.auth,payload:{}});if(!a.ok)return no(a.code||"UNAUTHENTICATED");
    const u=a.data?.user,actor=u?.userId;
    // No arbitrary user-ID substitution, no role supplied by caller.
    if(!((actor==="fixture-admin"&&u.role==="admin")||(actor==="fixture-member"&&u.role==="member")))return no("FORBIDDEN");
    if(large)return largeMedia.handle(actor,r.action,r.payload);
    let p=r.payload,submitted=null;
    if(options.nativeNotificationOnly||r.action.startsWith("notification.")&&["notification.list","notification.settings.get"].includes(r.action)){
     if(typeof journal.tryNotificationCommand==="function"&&typeof makeNotifications==="function"){
      const read=r.action==="notification.list"||r.action==="notification.settings.get";
      const fast=journal.tryNotificationCommand({actor,action:r.action,payload:p,deltaBase:options.deltaBase??null,notificationPatch:options.notificationPatch===true,prepare:state=>{
       const n=makeNotifications(state),result=notificationCommand(n,actor,r.action,p,state.generation);if(!result.ok)return result;return {ok:true,result:result.data,...(read?{}:{snapshot:n.snapshot()})}
      }});
      if(fast.ok){const x=fast.data,data={generation:x.generation,notificationGeneration:x.notificationGeneration,...(read?(r.action==="notification.list"?x.result:{settings:x.result}):{result:x.result})};return {...ok(data),...(options.deltaBase!==null&&options.deltaBase!==undefined&&x.delta?{viewDelta:x.delta}:{})}}
      if(fast.code!=="NOT_IMPLEMENTED")return fast;
     }
     if(options.nativeNotificationOnly)return no("FAST_PATH_UNAVAILABLE");
    }
    if(options.nativeSettingsOnly){
     if(typeof journal.trySettingsWrite!=="function")return no("FAST_PATH_UNAVAILABLE");
     const op=p.operationId,rev=p.expectedRevision,action=r.action,dependencies=[];
     if(!id(op)||!revision(rev))return no("VALIDATION_ERROR");
     let req;
     if(action==="settings.update"){
      if(!exact(p,["operationId","expectedRevision","patch"])||!plain(p.patch))return no("VALIDATION_ERROR");
      if(own(p.patch,"userProfile"))return no("FAST_PATH_UNAVAILABLE");
      if(own(p.patch,"savedSearches")){if(!Array.isArray(p.patch.savedSearches)||p.patch.savedSearches.length>30)return no("VALIDATION_ERROR");for(const q of p.patch.savedSearches){if(!Array.isArray(q?.catIds)||!Array.isArray(q?.filters?.tagIds))return no("VALIDATION_ERROR");for(const key of q.catIds){if(!id(key))return no("VALIDATION_ERROR");dependencies.push({type:"cat",id:key})}for(const key of q.filters.tagIds){if(!id(key))return no("VALIDATION_ERROR");dependencies.push({type:"tag",id:key})}if(q.filters.hospitalId){if(!id(q.filters.hospitalId))return no("VALIDATION_ERROR");dependencies.push({type:"hospital",id:q.filters.hospitalId})}}}
      req={operationId:op,revision:rev,patch:p.patch};
     }else if(action==="settings.rememberSearch"){
      if(!exact(p,["operationId","expectedRevision","keywords"])||rev<1||typeof p.keywords!=="string"||!p.keywords.trim()||p.keywords.length>1000)return no("VALIDATION_ERROR");req={operationId:op,revision:rev,keywords:p.keywords};
     }else if(action==="settings.mark"){
      if(!exact(p,["operationId","expectedRevision","kind","target","enabled"])||!["favorite","pin"].includes(p.kind)||!target(p.target)||typeof p.enabled!=="boolean")return no("VALIDATION_ERROR");req={operationId:op,revision:rev,kind:p.kind,target:{type:p.target.type,id:p.target.id},enabled:p.enabled};dependencies.push(req.target);
     }else if(action==="settings.moveFavorite"){
      if(!exact(p,["operationId","target","expectedRevision","direction"])||rev<1||!target(p.target)||![-1,1].includes(p.direction))return no("VALIDATION_ERROR");req={operationId:op,revision:rev,target:{type:p.target.type,id:p.target.id},direction:p.direction};dependencies.push(req.target);
     }else return no("FAST_PATH_UNAVAILABLE");
     const fast=journal.trySettingsWrite({actor,req,dependencies,deltaBase:options.deltaBase??null,prepare:snapshot=>{
      const api=makeData(snapshot,actor,()=>null),r=req.target?api.get(req.target.type,req.target.id):null;
      const result=action==="settings.update"?api.updateSettings(req.patch,rev,op):action==="settings.rememberSearch"?api.rememberSearch(req.keywords,op,rev):!r?no("NOT_FOUND"):action==="settings.mark"?api.setMark(r,req.kind,req.enabled,rev,op):api.moveFavorite(r,req.direction,op,rev);
      if(!result.ok)return result;const next=api.snapshot(),entry=locate(next,op);return entry?{ok:true,snapshot:next,entry:entry.entry}:no("INTEGRITY_ERROR");
     }});
     if(fast.code==="NOT_IMPLEMENTED")return no("FAST_PATH_UNAVAILABLE");if(!fast.ok)return fast;
     return {...resultOf(fast.data.entry),...(options.deltaBase!==null&&options.deltaBase!==undefined?{viewDelta:fast.data.delta}:{})};
    }
    if(["trash.delete","trash.restore"].includes(r.action)&&typeof journal.tryTrashWrite==="function"){
     if(!exact(p,["operationId","target","expectedRevision"])||!target(p.target)||!id(p.operationId)||!revision(p.expectedRevision))return no("VALIDATION_ERROR");
     const {type,id:key}=p.target,restore=r.action==="trash.restore",op=p.operationId,t=now();
     const fast=journal.tryTrashWrite({actor,type,key,revision:p.expectedRevision,operationId:op,restore,deltaBase:options.deltaBase??null,prepare:snapshot=>{
      const api=makeData(snapshot,actor,()=>null),row=restore?api.trash().find(x=>x.type===type&&x.id===key):api.get(type,key);if(!row)return no("NOT_FOUND");const result=api.trashChange({...row,revision:p.expectedRevision},restore,op);if(!result.ok)return result;
      const targetType=type==="benefitUse"?"membership":type,targetId=type==="benefitUse"?row.membershipId:key;
      if(api.visible.includes(targetType)&&id(targetId)){const n=api.notifications.generate([{kind:"other_update",occurrenceId:op,at:t,recipients:["fixture-admin","fixture-member"],actor,target:api.get(targetType,targetId)?{type:targetType,id:targetId}:null}]);if(!n.ok)throw Error("INTEGRITY_ERROR")}
      const next=api.snapshot(),entry=locate(next,op);return entry?{ok:true,snapshot:next,entry:entry.entry}:no("INTEGRITY_ERROR")
     }});if(fast.ok)return fast.data.delta?{...resultOf(fast.data.entry),viewDelta:fast.data.delta}:resultOf(fast.data);if(fast.code!=="NOT_IMPLEMENTED")return fast;
    }
    if(options.nativeFastOnly){
     const entryCommand=["concern.append","concern.editEntry"].includes(r.action),create=r.action==="record.create",type=entryCommand?"concern":create?p.type:p.target?.type;
     if(!["visit","examination","note","concern","appointment","examinationPlan","calendarEvent","medicine","examinationType","appointmentPurpose","cat","hospital","chartNumber","membership","folder","tag","template"].includes(type)||!entryCommand&&!create&&r.action!=="record.update"||typeof journal.tryRecordWrite!=="function")return no("FAST_PATH_UNAVAILABLE");
     const initialTags=create&&own(p,"initialTagIds")?p.initialTagIds:null;if(initialTags!==null&&(type==="note"||!["cat","hospital","visit","examination","concern","appointment","membership","examinationPlan","calendarEvent","medicine"].includes(type)||!id(p.operationId)||p.operationId.length>90||!Array.isArray(initialTags)||!initialTags.length||initialTags.length>100||!initialTags.every(id)||new Set(initialTags).size!==initialTags.length))return no("VALIDATION_ERROR");
     if(entryCommand){const edit=r.action==="concern.editEntry";if(!exact(p,["operationId","id","expectedRevision","body","occurredAt",...(edit?["entryId"]:[])])||!id(p.operationId)||!id(p.id)||!revision(p.expectedRevision)||p.expectedRevision<1||edit&&!id(p.entryId)||!(typeof p.body==="string"||plain(p.body))||!(p.occurredAt===null||typeof p.occurredAt==="string"))return no("VALIDATION_ERROR")}
     else if((create?!exact(p,["operationId","type","fields",...(initialTags!==null?["initialTagIds"]:[])]):!exact(p,["operationId","target","expectedRevision","fields"])||!target(p.target)||!revision(p.expectedRevision)||p.expectedRevision<1)||!id(p.operationId)||!plain(p.fields)||own(p.fields,"primaryDoctorSnapshot"))return no("VALIDATION_ERROR");
     const req={type,id:entryCommand?p.id:create?null:p.target.id,revision:create?0:p.expectedRevision,operationId:p.operationId,payload:entryCommand?{body:p.body,occurredAt:p.occurredAt,...(r.action==="concern.editEntry"?{entryId:p.entryId}:{})}:p.fields},t=now();
     let fastPending=null;const resolveStaged=key=>{if(!key.startsWith("local-"+actor+"-"))return null;if(fastPending===null)fastPending=staging?.open().pending??volatilePending;const m=fastPending.get(key);return m?.id===key&&m.actor===actor&&m.ready&&Number.isFinite(m.touched)&&t-m.touched<=3600000?m:null};
     const fast=journal.tryRecordWrite({actor,req,command:entryCommand?r.action:null,deltaBase:options.deltaBase??null,resolveStaged,initialTags,prepare:(snapshot,lookup,recordCounts)=>{
      const api=makeData(snapshot,actor,lookup,recordCounts),old=req.id===null?null:api.get(req.type,req.id);
      if(req.id!==null&&!old)return no("NOT_FOUND");
      const result=entryCommand?(r.action==="concern.append"?api.appendConcern({...old,revision:req.revision},req.payload.body,req.payload.occurredAt,req.operationId):api.editConcernEntry({...old,revision:req.revision},req.payload.entryId,req.payload.body,req.payload.occurredAt,req.operationId)):api.save(req.type,req.payload,old?{...old,revision:req.revision}:null,req.operationId);
      if(!result.ok)return result;
      const record=result.item??result.data;if(initialTags!==null){const assigned=api.setRecordTags(record,initialTags,0,req.operationId+"-tags");if(!assigned.ok)return assigned}if(api.visible.includes(record.type)){const notice=api.notifications.generate([{kind:"other_update",occurrenceId:req.operationId,at:t,recipients:["fixture-admin","fixture-member"],actor,target:{type:record.type,id:record.id}}]);if(!notice.ok)throw Error("INTEGRITY_ERROR")}
      const next=api.snapshot(),entry=locate(next,req.operationId);if(initialTags!==null){const tag=locate(next,req.operationId+"-tags");if(!entry||tag?.kind!=="notes"||tag.sig.actor!==actor||tag.entry.result.data?.target?.id!==record.id)return no("INTEGRITY_ERROR");entry.entry.signature=JSON.stringify({actor,taggedCreate:req,tagIds:initialTags});tag.entry.signature=JSON.stringify({actor,internalFor:req.operationId})}return entry?{ok:true,snapshot:next,entry:entry.entry}:no("INTEGRITY_ERROR");
     }});
     if(["NOT_IMPLEMENTED","INVALID_REFERENCE"].includes(fast.code))return no("FAST_PATH_UNAVAILABLE");if(!fast.ok)return fast;
     return {...resultOf(fast.data.entry),...(options.deltaBase!==null&&options.deltaBase!==undefined?{viewDelta:fast.data.delta}:{})};
    }
    if(["backup.exportManifest","backup.exportSnapshot","backup.exportOriginal"].includes(r.action)){
     if(u.role!=="admin")return no("FORBIDDEN");
     if(typeof backupControl!=="function")return no("NOT_IMPLEMENTED");
     if(r.action==="backup.exportManifest"){if(!exact(p,[]))return no("VALIDATION_ERROR");return backupControl("exportManifest",p)}
     const original=r.action==="backup.exportOriginal";
     if(!exact(p,original?["generation","id","offset"]:["generation","offset"])||!revision(p.generation)||!revision(p.offset)||original&&!id(p.id))return no("VALIDATION_ERROR");
     return backupControl(original?"exportOriginal":"exportSnapshot",p);
    }
    if(["backup.restoreList","backup.restorePreview","backup.restorePlan"].includes(r.action)){
     if(u.role!=="admin")return no("FORBIDDEN");
     if(typeof backupControl!=="function")return no("NOT_IMPLEMENTED");
     const list=r.action==="backup.restoreList";
     if(list){if(!exact(p,["offset","limit","generation"])||!revision(p.offset)||!revision(p.limit)||p.limit<1||p.limit>30||!(p.generation===null||revision(p.generation)))return no("VALIDATION_ERROR")}
     else if(!exact(p,["selection","generation"])||!revision(p.generation)||!(p.selection===null||Array.isArray(p.selection)&&p.selection.length>=1&&p.selection.length<=50&&p.selection.every(id)&&new Set(p.selection).size===p.selection.length))return no("VALIDATION_ERROR");
     return backupControl(list?"restoreList":r.action==="backup.restorePreview"?"restorePreview":"restorePlan",p);
    }
    if(r.action==="backup.schedule"){
     if(u.role!=="admin")return no("FORBIDDEN");
     if(!exact(p,["schedule"])||!["off","daily","weekly","monthly"].includes(p.schedule))return no("VALIDATION_ERROR");
     return typeof backupControl==="function"?backupControl("schedule",p):no("NOT_IMPLEMENTED");
    }
    if(r.action==="backup.status"||r.action==="backup.request"){
     if(!exact(p,[]))return no("VALIDATION_ERROR");
     if(typeof backupControl!=="function")return no("NOT_IMPLEMENTED");
     if(r.action==="backup.request"&&u.role!=="admin")return no("FORBIDDEN");
     return backupControl(r.action==="backup.request"?"request":"status");
    }
    if(r.action==="storage.auditStatus"){
     if(!exact(p,[]))return no("VALIDATION_ERROR");if(typeof backupControl!=="function")return no("NOT_IMPLEMENTED");return backupControl("auditStatus");
    }
    const mediaLimits={limitsOnly:true,...(journal.trashDelta===true?{notificationPatch:true}:{}),...(journal.trashDelta===true?{trashDelta:true}:{}),...(typeof journal.readMediaItemsCurrent==="function"&&binaryTransfer?{batchPreview:true}:{}),...(journal.mediaLimits?.directView===true?{directView:true}:{}),maxFile:fileLimit,maxCommittedBytes:totalLimit,maxCommittedCount:countLimit,maxStageBytes:stageLimit,...(largeMedia?{largeUploads:true,...(largeMedia.directUploads===true?{directUploads:true}:{}),...(journal.mediaLimits?.rangeReadLimit?{rangeReadLimit:journal.mediaLimits.rangeReadLimit}:{})}:{}),...(binaryTransfer&&staging?.native&&journal.mediaLimits?.nativeOriginals?{nativeOriginals:true}:{})};
    if(r.action==="media.limits"){if(!exact(p,[]))return no("VALIDATION_ERROR");return ok({actor,mediaLimits})}
    // A matching committed generation requires no record/history reads.
    if(r.action==="view.load"&&deltaViews&&typeof journal.readGeneration==="function"&&p.includeDrafts===true&&revision(p.knownGeneration)&&(exact(p,["includeDrafts","knownGeneration"])||exact(p,["includeDrafts","knownGeneration","historyMode"])&&p.historyMode==="paged")){
     const g=journal.readGeneration();if(!g.ok)return g;if(g.data===p.knownGeneration)return ok({generation:g.data,actor,notModified:true,mediaLimits,...(p.historyMode==="paged"?{historyMode:"paged"}:{})});
    }
    if(r.action==="media.preview.batch"){
     if(!exact(p,["ids"])||!Array.isArray(p.ids)||p.ids.length<1||p.ids.length>4||new Set(p.ids).size!==p.ids.length||p.ids.some(k=>!id(k)||!k.startsWith("local-")))return no("VALIDATION_ERROR");
     const z=journal.readMediaItemsCurrent(actor,p.ids);if(!z.ok)return z;const byId=new Map(z.data.media.map(m=>[m.id,m]));
     return ok({items:p.ids.map(key=>{const m=byId.get(key);if(!m)return {id:key,...no("NOT_FOUND")};const full=m.mime.startsWith("image/")&&m.size<=1024*1024;return {id:key,original:full,...readCommittedMedia(full?"media.readNative":"media.thumbnail.get",{id:key},z.data.generation,m,actor)}})});
    }
    if(deferMedia&&["media.thumbnail.get","media.thumbnail.put","media.info","media.read","media.readNative","media.readLarge","media.openDrive"].includes(r.action)&&typeof journal.readMediaCurrent==="function"){
     if(typeof detectMedia!=="function")return no("NOT_IMPLEMENTED");if(!id(p.id)||!p.id.startsWith("local-"))return no("VALIDATION_ERROR");
     const z=typeof journal.readMediaItemCurrent==="function"?journal.readMediaItemCurrent(actor,p.id):journal.readMediaCurrent(actor);if(z.ok)return readCommittedMedia(r.action,p,z.data.generation,z.data.media.find(x=>x.id===p.id)??null,actor);if(z.code!=="NOT_IMPLEMENTED")return z;
    }
    if(r.action==="record.get"&&typeof journal.readRecordCurrent==="function"){
     if(!exact(p,["target"])||!target(p.target))return no("VALIDATION_ERROR");
     const z=journal.readRecordCurrent(p.target.type,p.target.id);
     if(z.ok)return z.data.item.deletedAt?no("NOT_FOUND"):ok(z.data);
     if(z.code!=="NOT_IMPLEMENTED"&&z.code!=="VALIDATION_ERROR")return z;
    }
    if(r.action==="trash.list"&&typeof journal.readTrashCurrent==="function"){if(!exact(p,[]))return no("VALIDATION_ERROR");const z=journal.readTrashCurrent();if(z.ok)return ok(z.data);if(z.code!=="NOT_IMPLEMENTED")return z}
    if(r.action==="record.historyPage"&&typeof journal.readHistoryCurrent==="function"){
     if(!exact(p,["offset","limit","generation","target"])||!exact(p.target,["type","id"])||![...types,"benefitUse"].includes(p.target.type)||!id(p.target.id)||!revision(p.offset)||!Number.isSafeInteger(p.limit)||p.limit<1||p.limit>30||!(p.generation===null||revision(p.generation)))return no("VALIDATION_ERROR");
     const z=journal.readHistoryCurrent({type:p.target.type,key:p.target.id,offset:p.offset,limit:p.limit,generation:p.generation});if(z.ok)return ok(z.data);if(z.code!=="NOT_IMPLEMENTED")return z;
    }
    if(r.action==="operation.status"&&typeof journal.readOperationCurrent==="function"){
     if(!exact(p,["operationId"])||!id(p.operationId))return no("VALIDATION_ERROR");
     const z=journal.readOperationCurrent(actor,p.operationId);if(z.ok)return ok({operationId:p.operationId,result:resultOf(z.data.entry),generation:z.data.generation});if(z.code!=="NOT_IMPLEMENTED")return z;
    }
    if(r.action==="settings.get"&&typeof journal.readSettingsCurrent==="function"){if(!exact(p,[]))return no("VALIDATION_ERROR");const z=journal.readSettingsCurrent(actor);return z.ok?ok(z.data):z}
    if(["draft.list","draft.get"].includes(r.action)&&typeof journal.readDraftsCurrent==="function"){const get=r.action==="draft.get";if(get?!exact(p,["id"])||!id(p.id)||["__proto__","constructor","prototype"].includes(p.id):!exact(p,[]))return no("VALIDATION_ERROR");const z=journal.readDraftsCurrent(actor,get?p.id:null);return z.ok?ok(z.data):z}
    if(["record.list","record.page"].includes(r.action)&&typeof journal.readTypeCurrent==="function"){
     const page=r.action==="record.page";if(page?!exact(p,["type","offset","limit","generation"])||!revision(p.offset)||!Number.isSafeInteger(p.limit)||p.limit<1||p.limit>30||!(p.generation===null||revision(p.generation)):!exact(p,["type"]))return no("VALIDATION_ERROR");
     if(!types.includes(p.type))return no("VALIDATION_ERROR");const z=journal.readTypeCurrent(p.type);
     if(z.ok){if(!page)return ok(z.data);const {generation,items:rows}=z.data;if(p.generation!==null&&p.generation!==generation)return no("STALE_GENERATION");let bytes=0;const items=[];for(const row of rows.slice(p.offset,p.offset+p.limit)){const n=byteSize(JSON.stringify(row));if(n>2*1024*1024)return no("PAGE_ITEM_TOO_LARGE");if(items.length&&bytes+n>2*1024*1024)break;items.push(row);bytes+=n}return ok({generation,total:rows.length,offset:p.offset,nextOffset:p.offset+items.length<rows.length?p.offset+items.length:null,items})}
     if(z.code!=="NOT_IMPLEMENTED")return z;
    }
    if(r.action==="relation.list"&&typeof journal.readRelationsCurrent==="function"){if(!exact(p,["target"])||!target(p.target))return no("VALIDATION_ERROR");const z=journal.readRelationsCurrent(p.target.type,p.target.id);if(z.ok)return ok(z.data);if(z.code!=="NOT_IMPLEMENTED")return z}
    const currentOnly=typeof journal.tryRecordWrite==="function"&&["record.list","record.page","record.searchPage","settings.get","trash.list","relation.list","tags.get","benefit.list","notification.list","notification.settings.get","draft.list","draft.get","storage.usage"].includes(r.action);
    const conflictOnly=typeof journal.readConflictsCurrent==="function"&&["conflict.list","conflict.get"].includes(r.action);
    const inventoryOnly=typeof journal.readMediaInventoryCurrent==="function"&&["storage.usage","media.upload","media.begin","media.chunk","media.finish","media.discard"].includes(r.action);
    const scoped=typeof journal.readScopedCommand==="function"?journal.readScopedCommand(actor,r.action,p):null;if(scoped&&!scoped.ok&&scoped.code!=="NOT_IMPLEMENTED")return scoped;
    const read=scoped?.ok?scoped:conflictOnly?journal.readConflictsCurrent(actor):inventoryOnly?journal.readMediaInventoryCurrent({compact:true}):(currentOnly||r.action==="view.load"&&p.historyMode==="paged"&&p.includeDrafts===true)&&typeof journal.readViewCurrent==="function"&&deferMedia?journal.readViewCurrent():journal.readCurrent(deferMedia?{metadataOnly:true}:undefined);if(!read.ok)return read;
    const {snapshot:s,generation,media=[],mediaQuota=null}=read.data,committed=new Map(media.map(m=>[m.id,m])),t=now();
    const draftState=s?.drafts||{generation:0,owners:{"fixture-admin":{},"fixture-member":{}}};
    function refs(x,out){if(!x||typeof x!=="object")return;if(own(x,"attachmentId"))out.add(x.attachmentId);for(const v of Object.values(x))refs(v,out)}
    if(r.action==="view.load"){
     const paged=p.historyMode==="paged",keys=Object.keys(p).filter(k=>k!=="historyMode");if(Object.hasOwn(p,"historyMode")&&(!paged||p.includeDrafts!==true))return no("VALIDATION_ERROR");
     const bare=Object.fromEntries(keys.map(k=>[k,p[k]]));
     if(!exact(bare,[])&&!(exact(bare,["includeDrafts"])&&p.includeDrafts===true)&&!(deltaViews&&exact(bare,["includeDrafts","knownGeneration"])&&p.includeDrafts===true&&revision(p.knownGeneration)))return no("VALIDATION_ERROR");
     if(deltaViews&&p.knownGeneration===generation)return ok({generation,actor,notModified:true,mediaLimits,...(paged?{historyMode:"paged"}:{})});
     // A negotiated lightweight projection preserves the concern status timeline.
     // Full before/after bodies remain in the journal and history page endpoint.
     const part=(x,key)=>({generation:x.generation,[key]:x[key],history:paged?(x===s.medical?x.history.filter(h=>h.type==="concern"&&h.before&&h.before.status!==h.after?.status).map(h=>({type:h.type,recordId:h.recordId,at:h.at,actor:h.actor,before:{status:h.before.status},after:{status:h.after.status,statusReason:h.after.statusReason??""}})):[]):x.history});
     const notification=s.notifications;
     const visibleMedia=new Set(),shared={domain:part(s.domain,"shards"),medical:part(s.medical,"records"),notes:part(s.notes,"records")};
     const publicProfiles=Object.fromEntries(Object.entries(s.notes.settings).map(([id,setting])=>[id,setting.userProfile??null]));
     refs(shared,visibleMedia);refs(publicProfiles,visibleMedia);refs(draftState.owners[actor],visibleMedia);
     return ok(clone({generation,actor,shared,publicProfiles,...(paged?{historyMode:"paged"}:{}),settings:s.notes.settings[actor],notification:{generation:notification.generation,sequence:notification.sequence,settings:notification.settings[actor],inbox:notification.inbox[actor]},media:media.filter(m=>visibleMedia.has(m.id)).map(meta),...(p.includeDrafts===true?{drafts:{generation,items:Object.values(draftState.owners[actor])},inlineView:true,...(journal.localSearchHistory?{localSearchHistory:true}:{}),...(deltaViews?{deltaView:true,mediaLimits,...(typeof journal.tryRecordWrite==="function"?{compactDelta:true}:{})}:{})}:{})}));
    }
    // Conflicts are private to the authenticated author. Shared projections
    // never include either user's attempted payload.
    if(r.action==="conflict.list"||r.action==="conflict.get"){
     const rows=conflictOnly?read.data.conflicts:[...s.domain.conflicts,...s.medical.conflicts,...s.notes.conflicts].filter(c=>(c.actor??c.createdBy)===actor);
     const describe=c=>({id:c.id,type:c.type,recordId:c.recordId??c.current?.id??null,at:c.at??c.createdAt,baseRevision:c.baseRevision??null,currentRevision:c.current?.revision??null});
     if(r.action==="conflict.list"){
      if(!exact(p,["offset","limit"])||!revision(p.offset)||!Number.isSafeInteger(p.limit)||p.limit<1||p.limit>30)return no("VALIDATION_ERROR");
      const sorted=rows.map(describe).sort((a,b)=>String(b.at).localeCompare(String(a.at))||a.id.localeCompare(b.id));
      return ok({generation,total:sorted.length,items:sorted.slice(p.offset,p.offset+p.limit)});
     }
     if(!exact(p,["id"])||!id(p.id))return no("VALIDATION_ERROR");
     const matches=rows.filter(c=>c.id===p.id);if(matches.length!==1)return no("NOT_FOUND");
     const c=matches[0];return ok(clone({...describe(c),current:c.current,draft:c.draft}));
    }
    if(r.action==="storage.usage"){
     if(!exact(p,[]))return no("VALIDATION_ERROR");
     const committedBytes=mediaQuota?.bytes??media.reduce((n,m)=>n+(m.size??m.bytes.length),0);let drive=null;
     if(typeof storageQuota==="function")try{const q=storageQuota();if(Number.isSafeInteger(q?.used)&&q.used>=0&&Number.isSafeInteger(q?.limit)&&q.limit>0)drive={used:q.used,limit:q.limit,free:Math.max(0,q.limit-q.used)}}catch{}
     return ok({committedBytes,committedCount:mediaQuota?.count??media.length,limits:{maxFile:fileLimit,maxCommittedBytes:totalLimit,maxCommittedCount:countLimit,maxStageBytes:stageLimit},drive,checkedAt:new Date(t).toISOString()});
    }
    let staged=null,pending=null;
    function openPending(){if(pending===null){staged=staging?.open();pending=staged?.pending||volatilePending;for(const [key,m] of pending)if(t-m.touched>3600000)pending.delete(key);if(mediaQuota){const keys=[...pending.keys()];if(id(p.uploadId)&&p.uploadId.length<=70)keys.push("local-"+actor+"-"+p.uploadId);else if(id(p.id)&&p.id.startsWith("local-"))keys.push(p.id);const z=journal.readCommittedIdsCurrent([...new Set(keys)],generation);if(!z.ok)throw Error(z.code);for(const m of z.data)committed.set(m.id,m)}for(const key of pending.keys())if(committed.has(key))pending.delete(key)}return pending}
    const persist=()=>{if(staged)staged.save()};
    const sharedRefs=new Set(),ownRefs=new Set();
    // Only formally shared records and their history grant household access.
    // Conflict copies and operation results are not published records.
    if(!inventoryOnly){for(const [k,records] of [["domain","shards"],["medical","records"],["notes","records"]]){
     refs(s[k][records],sharedRefs);refs(s[k].history,sharedRefs);
     for(const c of s[k].conflicts)if((c.actor??c.createdBy)===actor)refs(c,ownRefs);
     for(const e of Object.values(s[k][k==="domain"?"operations":"ops"]))if(JSON.parse(e.signature).actor===actor)refs(e.result,ownRefs);
    }
    for(const setting of Object.values(s.notes.settings))refs(setting.userProfile,sharedRefs);
    refs(draftState.owners[actor],ownRefs);}
    const allowed=key=>sharedRefs.has(key)||ownRefs.has(key);
    const ownPending=key=>{const m=openPending().get(key);return m?.actor===actor?m:null};
    const lookup=key=>(allowed(key)?committed.get(key):null)||(ownPending(key)?.ready?ownPending(key):null);
    if(r.action.startsWith("media.")){
     if(typeof detectMedia!=="function"||!Number.isFinite(t))return no("NOT_IMPLEMENTED");
     if(r.action==="media.upload"){
      if(!binaryTransfer||!staging?.native||typeof hashBytes!=="function")return no("NOT_IMPLEMENTED");
      if(!exact(p,["uploadId","name","mime","size","sha256","base64"])||!id(p.uploadId)||p.uploadId.length>70||typeof p.name!=="string"||p.name.length<1||p.name.length>180||/[\x00-\x1f\x7f\\/]/.test(p.name)||typeof p.mime!=="string"||!Number.isSafeInteger(p.size)||p.size<1||p.size>fileLimit||!/^[a-f0-9]{64}$/.test(p.sha256)||typeof p.base64!=="string"||p.base64.length!==4*Math.ceil(p.size/3)||/[^A-Za-z0-9+/=]/.test(p.base64))return no("VALIDATION_ERROR");
      const key="local-"+actor+"-"+p.uploadId,old=ownPending(key);
      if(committed.has(key))return no("ALREADY_COMMITTED");
      let bytes;try{bytes=binaryTransfer.decode(p.base64)}catch{return no("VALIDATION_ERROR")}
      const type=bytes instanceof Uint8Array&&bytes.length===p.size?detectMedia(bytes,p.mime):null;
      if(!type||type.mime!==p.mime||old&&hashBytes(bytes)!==p.sha256)return no("INTEGRITY_ERROR"); // New input is verified once by createComplete, before Drive write.
      if(old){if(!old.ready||!old.raw||old.name!==p.name||old.mime!==p.mime||old.size!==p.size||old.raw.sha256!==p.sha256)return no("OPERATION_MISMATCH");old.touched=t;persist();return ok(meta(old))}
      const stagedBytes=[...pending.values()].reduce((n,m)=>n+(m.size??m.bytes.length),0),committedBytes=mediaQuota?.bytes??media.reduce((n,m)=>n+(m.size??m.bytes.length),0);
      if(pending.size>=100||stagedBytes+p.size>stageLimit||pending.size+(mediaQuota?.count??committed.size)>=countLimit||stagedBytes+committedBytes+p.size>totalLimit)return no("MEDIA_LIMIT");
      const row=staged.createComplete({id:key,actor,name:p.name,mime:p.mime,size:p.size,touched:t},bytes,p.sha256);persist();return ok(meta(row));
     }
     if(r.action==="media.begin"){
      openPending();
      if(!exact(p,["uploadId","name","mime","size"])||!id(p.uploadId)||p.uploadId.length>70||typeof p.name!=="string"||p.name.length<1||p.name.length>180||/[\x00-\x1f\x7f\\/]/.test(p.name)||!["image/png","image/jpeg","image/gif","image/heic","image/heif","image/avif","application/pdf","video/mp4","video/quicktime","audio/mp4"].includes(p.mime)||!Number.isSafeInteger(p.size)||p.size<1||p.size>fileLimit)return no("VALIDATION_ERROR");
      const key="local-"+actor+"-"+p.uploadId,old=ownPending(key);
      if(committed.has(key))return no("ALREADY_COMMITTED");
      if(old){if(old.name!==p.name||old.mime!==p.mime||(old.size??old.bytes.length)!==p.size)return no("OPERATION_MISMATCH");old.touched=t;persist();return ok({id:key,received:old.received,ready:old.ready,chunkLimit:uploadChunkLimit})}
      const stagedBytes=[...pending.values()].reduce((n,m)=>n+(m.size??m.bytes.length),0),committedBytes=mediaQuota?.bytes??media.reduce((n,m)=>n+(m.size??m.bytes.length),0);
      if(pending.size>=100||stagedBytes+p.size>stageLimit||pending.size+(mediaQuota?.count??committed.size)>=countLimit||stagedBytes+committedBytes+p.size>totalLimit)return no("MEDIA_LIMIT");
      const row={id:key,actor,name:p.name,mime:p.mime,size:p.size,received:0,ready:false,touched:t};if(staged)staged.create(row);else pending.set(key,{...row,bytes:new Uint8Array(p.size)});persist();return ok({id:key,received:0,ready:false,chunkLimit:uploadChunkLimit});
     }
     if(!id(p.id)||!p.id.startsWith("local-"))return no("VALIDATION_ERROR");
     if(["media.thumbnail.get","media.thumbnail.put","media.info","media.read","media.readNative","media.readLarge","media.openDrive"].includes(r.action))return readCommittedMedia(r.action,p,generation,allowed(p.id)?committed.get(p.id):null,actor);
     const m=ownPending(p.id);if(!m)return no("NOT_FOUND");
     if(r.action==="media.discard"){if(!exact(p,["id"]))return no("VALIDATION_ERROR");pending.delete(p.id);persist();return ok({id:p.id})}
     if(r.action==="media.finish"){
      if(!exact(p,["id"]))return no("VALIDATION_ERROR");if(m.received!==(m.size??m.bytes.length))return no("UPLOAD_INCOMPLETE");
      const type=detectMedia(m.bytes);if(!type||type.mime!==m.mime){pending.delete(p.id);persist();return no("MEDIA_TYPE")}
      m.ext=type.ext;m.ready=true;m.touched=t;persist();return ok(meta(m));
     }
     if(!exact(p,["id","offset","hex"])||!revision(p.offset)||typeof p.hex!=="string"||!p.hex.length||p.hex.length>uploadChunkLimit*2||p.hex.length%2||!/^[0-9a-f]+$/.test(p.hex))return no("VALIDATION_ERROR");
     const length=p.hex.length/2,end=p.offset+length;if(end>(m.size??m.bytes.length)||p.offset>m.received)return no("INVALID_OFFSET");
     if(p.offset<m.received){if(end>m.received||(staged?!staged.compare(m,p.offset,p.hex):hex(m.bytes.subarray(p.offset,end))!==p.hex))return no("OPERATION_MISMATCH");m.touched=t;persist();return ok({id:m.id,received:m.received})}
     if(m.ready)return no("UPLOAD_COMPLETE");
     if(staged)staged.append(m,p.offset,p.hex);else{for(let i=0;i<length;i++)m.bytes[p.offset+i]=parseInt(p.hex.slice(i*2,i*2+2),16);m.received=end;}
     m.touched=t;persist();return ok({id:m.id,received:m.received});
    }
    if(r.action.startsWith("draft.")){
     const rows=draftState.owners[actor];
     if(r.action==="draft.list")return exact(p,[])?ok({generation,items:Object.values(rows)}):no("VALIDATION_ERROR");
     if(!id(p.id)||["__proto__","constructor","prototype"].includes(p.id))return no("VALIDATION_ERROR");
     const old=own(rows,p.id)?rows[p.id]:null;
     if(r.action==="draft.get")return !exact(p,["id"])?no("VALIDATION_ERROR"):old?ok(old):no("NOT_FOUND");
     if(r.action==="draft.submit"){
      if(!exact(p,["id","expectedRevision","operationId"])||!revision(p.expectedRevision)||!id(p.operationId))return no("VALIDATION_ERROR");
      if(!old)return no("NOT_FOUND");if(old.revision!==p.expectedRevision)return no("CONFLICT");
      const v=old.value;if(!(exact(v,["action","payload"])||exact(v,["action","payload","form"])&&plain(v.form))||!["record.create","record.update","concern.append","concern.editEntry","benefit.use","plan.createRecord","appointment.createVisit"].includes(v.action)||!plain(v.payload)||v.payload.operationId!==p.operationId)return no("VALIDATION_ERROR");
      if(locate(s,p.operationId))return no("OPERATION_MISMATCH");
      submitted={id:old.id};r={...r,action:v.action,payload:v.payload};p=v.payload;
     }else{
     const save=r.action==="draft.save";
     if(!exact(p,save?["id","expectedRevision","value"]:["id","expectedRevision"])||!revision(p.expectedRevision)||save&&(!plain(p.value)||byteSize(JSON.stringify(p.value))>32768))return no("VALIDATION_ERROR");
     if((old?.revision||0)!==p.expectedRevision)return no("CONFLICT");
     if(!save&&!old)return no("NOT_FOUND");
     if(save&&!old&&Object.keys(rows).length>=30)return no("DRAFT_LIMIT");
     if(save){const ids=new Set();refs(p.value,ids);for(const key of ids)if(!["sample-photo","sample-pdf","sample-video"].includes(key)&&!lookup(key))return no("MEDIA_NOT_CONNECTED")}
     const drafts=clone(draftState),target=drafts.owners[actor];drafts.generation++;
     if(save)target[p.id]={id:p.id,revision:drafts.generation,value:clone(p.value),updatedAt:new Date(t).toISOString()};else delete target[p.id];
     const write=journal.commit({...s,drafts},generation,lookup);
     return write.ok?ok(save?target[p.id]:{id:p.id}):no(write.code);
     }
    }
    const consumeDraft=(next,result)=>{if(submitted&&result.ok){next.drafts=clone(draftState);next.drafts.generation++;delete next.drafts.owners[actor][submitted.id]}};
    // A single-generation, read-only view. Never return operation ledgers,
    // other users' settings, private drafts or conflict payloads.
    const api=makeData(s,actor,lookup);
    // Produce the other household member's update notification only for an
    // authenticated successful shared mutation, in the same journal commit.
    // No drafts, private settings, failed operations or bulk import creations.
    function notifyShared(result,record){
     if(!result.ok||!record||!api.visible.includes(record.type)||!id(record.id)||!id(p.operationId))return;
     const target=api.get(record.type,record.id)?{type:record.type,id:record.id}:null;
     const n=api.notifications.generate([{kind:"other_update",occurrenceId:p.operationId,at:t,recipients:["fixture-admin","fixture-member"],actor,target}]);
     if(!n.ok)throw Error("INTEGRITY_ERROR");
    }
    // Bounded read-only pages, bound to a shared generation to prevent skipped or
    // duplicated rows when the other household member changes the dataset.
    if(["record.page","record.searchPage","record.historyPage"].includes(r.action)){
     const pageKeys=["offset","limit","generation"],validPage=revision(p.offset)&&Number.isSafeInteger(p.limit)&&p.limit>=1&&p.limit<=30&&(p.generation===null||revision(p.generation));
     if(!validPage)return no("VALIDATION_ERROR");
     if(p.generation!==null&&p.generation!==generation)return no("STALE_GENERATION");
     let rows;
     if(r.action==="record.page"){
      if(!exact(p,[...pageKeys,"type"])||!types.includes(p.type))return no("VALIDATION_ERROR");
      rows=api.list(p.type);
     }else if(r.action==="record.historyPage"){
      if(!exact(p,[...pageKeys,"target"])||!exact(p.target,["type","id"])||![...types,"benefitUse"].includes(p.target.type)||!id(p.target.id))return no("VALIDATION_ERROR");
      if(!api.get(p.target.type,p.target.id)&&!api.trash().some(x=>x.type===p.target.type&&x.id===p.target.id))return no("NOT_FOUND");
      rows=api.historyFor(p.target.type,p.target.id);
     }else{
      if(!exact(p,[...pageKeys,"catIds","keywords","filters"])||!Array.isArray(p.catIds)||p.catIds.length>100||!p.catIds.every(id)||new Set(p.catIds).size!==p.catIds.length||typeof p.keywords!=="string"||p.keywords.length>1000||!exact(p.filters,["hospitalId","from","to","type","tagIds"]))return no("VALIDATION_ERROR");
      const q=p.filters,date=x=>typeof x==="string"&&(x===""||/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+"T00:00:00Z"))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x);
      if(!(q.hospitalId===""||id(q.hospitalId))||!date(q.from)||!date(q.to)||q.from&&q.to&&q.from>q.to||!(q.type===""||api.visible.includes(q.type))||!Array.isArray(q.tagIds)||q.tagIds.length>100||!q.tagIds.every(id)||new Set(q.tagIds).size!==q.tagIds.length)return no("VALIDATION_ERROR");
      rows=api.search(p.catIds,p.keywords,q);
     }
     // History rows may include large before/after bodies. Limit response bytes too.
     const items=[];let bytes=0;
     for(const row of rows.slice(p.offset,p.offset+p.limit)){
      const n=byteSize(JSON.stringify(row));if(n>2*1024*1024)return no("PAGE_ITEM_TOO_LARGE");
      if(items.length&&bytes+n>2*1024*1024)break;items.push(row);bytes+=n;
     }
     const nextOffset=p.offset+items.length<rows.length?p.offset+items.length:null;
     return ok({generation,total:rows.length,offset:p.offset,nextOffset,items});
    }
    if(r.action==="record.list"){if(!exact(p,["type"])||!types.includes(p.type))return no("VALIDATION_ERROR");return ok({generation,items:api.list(p.type)})}
    if(r.action==="record.get"){if(!exact(p,["target"])||!target(p.target))return no("VALIDATION_ERROR");const item=api.get(p.target.type,p.target.id);return item?ok({generation,item}):no("NOT_FOUND")}
    if(r.action==="settings.get"){if(!exact(p,[]))return no("VALIDATION_ERROR");return ok({generation,settings:api.settings()})}
    if(r.action==="operation.status"){if(!exact(p,["operationId"])||!id(p.operationId))return no("VALIDATION_ERROR");const prior=locate(s,p.operationId);return prior?.sig.actor===actor&&!prior.sig.internalFor?ok({operationId:p.operationId,result:resultOf(prior.entry),generation}):no("NOT_FOUND")}
    if(r.action==="trash.list"){if(!exact(p,[]))return no("VALIDATION_ERROR");return ok({generation,items:api.trash()})}
    if(r.action==="trash.purgePreview"||r.action==="trash.purge"){
     if(u.role!=="admin")return no("FORBIDDEN");
     const apply=r.action==="trash.purge";
     if(!exact(p,apply?["operationId","targets","expectedGeneration"]:["targets"])||!Array.isArray(p.targets)||p.targets.length<1||p.targets.length>50||p.targets.some(x=>!exact(x,["type","id","revision"])||!api.trashTypes.includes(x.type)||!id(x.id)||!revision(x.revision)||x.revision<1)||new Set(p.targets.map(x=>x.id)).size!==p.targets.length||apply&&(!id(p.operationId)||!revision(p.expectedGeneration)))return no("VALIDATION_ERROR");
     const signature=apply?JSON.stringify({actor,request:{purge:p.targets,generation:p.expectedGeneration}}):null;
     if(apply){const prior=locate(s,p.operationId);if(prior)return prior.kind==="notes"&&prior.entry.signature===signature?resultOf(prior.entry):no("OPERATION_MISMATCH");if(p.expectedGeneration!==generation)return no("STALE_GENERATION")}
     // Production requires a completed independent backup and no incomplete
     // backup capture. Never delete any Drive file or historical generation.
     if(typeof backupControl==="function"){const gate=backupControl("purgeGuard");if(!gate.ok)return gate}
     const trash=api.trash(),chosen=new Set(p.targets.map(x=>x.id));
     if(p.targets.some(x=>!trash.some(y=>x.id===y.id&&x.type===y.type&&x.revision===y.revision)))return no("STALE_REVISION");
     const groups=[["domain","shards","operations"],["medical","records","ops"],["notes","records","ops"]],next=clone(s);
     const contains=(x,ids)=>typeof x==="string"?ids.has(x):!!x&&typeof x==="object"&&Object.values(x).some(v=>contains(v,ids));
     // Inactive relations and tag assignments owned by selected records are
     // removed together. Unrelated active records, histories and drafts block.
     for(const x of next.medical.records.relation){if(chosen.has(x.from?.id)||chosen.has(x.to?.id)){if(!x.deletedAt)return no("DEPENDENCY_EXISTS");chosen.add(x.id)}}
     for(const x of next.notes.records.tagAssignment||[])if(chosen.has(x.target?.id))chosen.add(x.id);
     let histories=0,conflicts=0,ledger=0;
     for(const [k,rows,ops] of groups){const group=next[k];
      for(const key of Object.keys(group[rows])){if(group[rows][key].some(x=>!chosen.has(x.id)&&contains(x,chosen)))return no("DEPENDENCY_EXISTS");group[rows][key]=group[rows][key].filter(x=>!chosen.has(x.id))}
      if(group.history.some(x=>!chosen.has(x.recordId)&&contains(x,chosen)))return no("DEPENDENCY_EXISTS");
      histories+=group.history.filter(x=>chosen.has(x.recordId)).length;group.history=group.history.filter(x=>!chosen.has(x.recordId));
      if(group.conflicts.some(x=>!chosen.has(x.recordId??x.current?.id)&&contains(x,chosen)))return no("DEPENDENCY_EXISTS");
      conflicts+=group.conflicts.filter(x=>chosen.has(x.recordId??x.current?.id)).length;group.conflicts=group.conflicts.filter(x=>!chosen.has(x.recordId??x.current?.id));
      // Preserve replay protection without retaining the removed record body.
      for(const [op,entry] of Object.entries(group[ops])){const old=JSON.parse(entry.signature);if(contains(old,chosen)||contains(entry.result,chosen)){group[ops][op]={signature:JSON.stringify({actor:old.actor,purged:true}),result:{ok:false,code:"PURGED"}};ledger++}}
      group.generation++;
     }
     if(next.drafts&&contains(next.drafts,chosen))return no("DRAFT_DEPENDENCY_EXISTS");
     for(const setting of Object.values(next.notes.settings)){const f=setting.favorites.filter(x=>!chosen.has(x.target?.id)),n=setting.notePins.filter(x=>!chosen.has(x.noteId));if(f.length!==setting.favorites.length||n.length!==setting.notePins.length){setting.favorites=f.map((x,rank)=>({...x,rank}));setting.notePins=n.map((x,rank)=>({...x,rank}));setting.revision++}}
     for(const actorId of Object.keys(next.notifications.inbox))next.notifications.inbox[actorId]=next.notifications.inbox[actorId].filter(x=>!contains(x.target,chosen));
     next.notifications.generation++;
     const retained=new Set();refs(next,retained);const released=media.filter(x=>!retained.has(x.id));
     const result={generation,count:p.targets.length,relatedRows:chosen.size-p.targets.length,histories,conflicts,ledger,unreferencedOriginals:released.length,unreferencedBytes:released.reduce((n,m)=>n+(m.size??m.bytes.length),0),physicalDeletion:false};
     if(!apply)return ok(result);
     next.notes.ops[p.operationId]={signature,result:ok(result)};
     const write=journal.commit(next,generation,lookup);return write.ok?ok(result):no(write.code||"MAINTENANCE");
    }
    const ref=x=>exact(x,["type","id"])&&[...types,"benefitUse"].includes(x.type)&&id(x.id);
    if(r.action==="relation.list"){if(!exact(p,["target"])||!ref(p.target))return no("VALIDATION_ERROR");const record=api.get(p.target.type,p.target.id);return record?ok({generation,items:api.relations(record)}):no("NOT_FOUND")}
    if(r.action==="tags.get"){if(!exact(p,["target"])||!target(p.target)||!api.visible.includes(p.target.type))return no("VALIDATION_ERROR");const record=api.get(p.target.type,p.target.id);if(!record)return no("NOT_FOUND");return ok({generation,tagIds:api.recordTags(record),revision:record.type==="note"?record.revision:api.tagAssignment(record)?.revision??0})}
    if(r.action==="benefit.list"){if(!exact(p,["membershipId"])||!id(p.membershipId))return no("VALIDATION_ERROR");if(!api.get("membership",p.membershipId))return no("NOT_FOUND");return ok({generation,remaining:api.remaining(p.membershipId),uses:api.benefitUses(p.membershipId)})}
    // Notification mutations use explicit desired state or a generation check.
    // Never accept a recipient, event candidate, delivery result or arbitrary inbox from a client.
    if(r.action.startsWith("notification.")){
     const n=api.notifications,version=s.notifications.generation,result=notificationCommand(n,actor,r.action,p,version);
     if(!result.ok)return no(result.code||"VALIDATION_ERROR");
     if(r.action==="notification.list")return ok({generation,notificationGeneration:version,...result.data});
     if(r.action==="notification.settings.get")return ok({generation,notificationGeneration:version,settings:result.data});
     const next=api.snapshot(),write=journal.commit(next,generation,lookup);
     if(!write.ok)return no(write.code||"MAINTENANCE");
     return ok({generation:write.data.generation,notificationGeneration:next.notifications.generation,result:result.data});
    }
    if(r.action==="appointment.createVisit"){
     if(!exact(p,["operationId","appointmentId","expectedRevision","fields"])||!id(p.operationId)||p.operationId.length>90||!id(p.appointmentId)||!revision(p.expectedRevision)||p.expectedRevision<1||!plain(p.fields)||own(p.fields,"primaryDoctorSnapshot"))return no("VALIDATION_ERROR");
     const op=p.operationId,signature=JSON.stringify({actor,request:{appointmentId:p.appointmentId,expectedRevision:p.expectedRevision,fields:p.fields}}),prior=locate(s,op);
     if(prior)return prior.kind==="domain"&&prior.entry.signature===signature?resultOf(prior.entry):no("OPERATION_MISMATCH");
     if(locate(s,op+"-link"))return no("OPERATION_MISMATCH");
     const result=api.visitFromAppointment(p.appointmentId,p.expectedRevision,p.fields,op);if(!result.ok)return no(result.code||"VALIDATION_ERROR");
     notifyShared(result,result.item??result.data);
     const next=api.snapshot(),entry=locate(next,op),link=locate(next,op+"-link");
     if(entry?.kind!=="domain"||link?.kind!=="medical"||entry.sig.actor!==actor||link.sig.actor!==actor||entry.entry.result.item?.id!==result.item?.id||link.entry.result.data?.to?.id!==result.item.id)return no("INTEGRITY_ERROR");
     // Bind the compound operation to the source reservation and prevent
     // its internal link ID from being replayed as an independent command.
     entry.entry.signature=signature;link.entry.signature=JSON.stringify({actor,internalFor:op});
     consumeDraft(next,result);const write=read.data.scoped?journal.commitScopedCommand(next,generation,read.data.scoped,options.deltaBase??null):journal.commit(next,generation,lookup);return write.ok?{...resultOf(entry.entry),...(write.data?.delta?{viewDelta:write.data.delta}:{})}:no(write.code||"MAINTENANCE");
    }
    if(!["record.create","record.update","settings.update"].includes(r.action)){
     if(!id(p.operationId))return no("VALIDATION_ERROR");
     const rev=x=>revision(x)&&x>0,recordAt=(ref,revision)=>{const a=api.get(ref.type,ref.id);return a?{...a,revision}:null};
     let kind,signature,run;
     const op=p.operationId;
     if(["trash.delete","trash.restore"].includes(r.action)){
      if(!exact(p,["operationId","target","expectedRevision"])||!target(p.target)||!api.trashTypes.includes(p.target.type)||!rev(p.expectedRevision))return no("VALIDATION_ERROR");
      const restore=r.action==="trash.restore",type=p.target.type,q={id:p.target.id,revision:p.expectedRevision,operationId:op};
      kind=core.includes(type)?"domain":type==="note"?"notes":"medical";
      signature=JSON.stringify(kind==="domain"?{actor,trash:restore,type,req:q}:{actor,request:{trash:restore,req:kind==="medical"?{...q,type}:q}});
      run=()=>{const a=restore?api.trash().find(x=>x.type===type&&x.id===q.id):api.get(type,q.id);return a?api.trashChange({...a,revision:q.revision},restore,op):no("NOT_FOUND")};
     }else if(r.action==="relation.link"){
      if(!exact(p,["operationId","kind","from","to"])||!own(api.relationKinds,p.kind)||![p.from,p.to].every(x=>exact(x,["type","id","revision"])&&ref({type:x.type,id:x.id})&&rev(x.revision))||api.relationKinds[p.kind][0]!==p.from.type||api.relationKinds[p.kind][1]!==p.to.type)return no("VALIDATION_ERROR");
      const from={type:p.from.type,id:p.from.id,revision:p.from.revision},to={type:p.to.type,id:p.to.id,revision:p.to.revision},req={operationId:op,kind:p.kind,from,to};
      kind="medical";signature=JSON.stringify({actor,request:{link:req}});
      run=()=>{const a=recordAt(from,from.revision),b=recordAt(to,to.revision);return a&&b?api.link(a,b,p.kind,op):no("NOT_FOUND")};
     }else if(r.action==="relation.unlink"){
      if(!exact(p,["operationId","id","expectedRevision"])||!id(p.id)||!rev(p.expectedRevision))return no("VALIDATION_ERROR");
      kind="medical";const req={operationId:op,id:p.id,revision:p.expectedRevision};signature=JSON.stringify({actor,request:{unlink:req}});
      run=()=>{const a=api.allRecords().find(x=>x.type==="relation"&&x.id===p.id&&!x.deletedAt);return a?api.unlink({...a,revision:p.expectedRevision},op):no("NOT_FOUND")};
     }else if(r.action==="tags.set"){
      if(!exact(p,["operationId","target","expectedRevision","tagIds"])||!target(p.target)||p.target.type==="note"||!api.visible.includes(p.target.type)||!revision(p.expectedRevision)||!Array.isArray(p.tagIds)||!p.tagIds.every(id)||new Set(p.tagIds).size!==p.tagIds.length)return no("VALIDATION_ERROR");
      kind="notes";const req={operationId:op,revision:p.expectedRevision,target:{type:p.target.type,id:p.target.id},tagIds:p.tagIds};signature=JSON.stringify({actor,request:req});run=()=>api.setRecordTags(api.get(p.target.type,p.target.id),p.tagIds,p.expectedRevision,op);
     }else if(r.action==="tags.merge"){
      if(!exact(p,["operationId","sourceId","targetId","sourceRevision","targetRevision"])||!id(p.sourceId)||!id(p.targetId)||!rev(p.sourceRevision)||!rev(p.targetRevision)||p.sourceId===p.targetId)return no("VALIDATION_ERROR");
      kind="notes";const req={sourceId:p.sourceId,targetId:p.targetId,sourceRevision:p.sourceRevision,targetRevision:p.targetRevision,operationId:op};signature=JSON.stringify({actor,request:req});
      run=()=>api.mergeTags(recordAt({type:"tag",id:p.sourceId},p.sourceRevision),recordAt({type:"tag",id:p.targetId},p.targetRevision),op);
     }else if(["tags.remove","folder.remove","template.remove"].includes(r.action)){
      if(!exact(p,["operationId","id","expectedRevision"])||!id(p.id)||!rev(p.expectedRevision))return no("VALIDATION_ERROR");
      const [type,method]=({"tags.remove":["tag","removeTag"],"folder.remove":["folder","removeFolder"],"template.remove":["template","removeTemplate"]})[r.action];
      kind="notes";const req={id:p.id,revision:p.expectedRevision,operationId:op};signature=JSON.stringify({actor,request:req});run=()=>api[method](recordAt({type,id:p.id},p.expectedRevision),op);
     }else if(["concern.append","concern.editEntry"].includes(r.action)){
      const edit=r.action==="concern.editEntry";
      if(!exact(p,["operationId","id","expectedRevision","body","occurredAt",...(edit?["entryId"]:[])])||!id(p.id)||!rev(p.expectedRevision)||edit&&!id(p.entryId)||!(typeof p.body==="string"||plain(p.body))||!(p.occurredAt===null||typeof p.occurredAt==="string"))return no("VALIDATION_ERROR");
      kind="medical";const req=edit?{id:p.id,revision:p.expectedRevision,entryId:p.entryId,body:p.body,occurredAt:p.occurredAt,operationId:op}:{id:p.id,revision:p.expectedRevision,body:p.body,occurredAt:p.occurredAt};
      signature=JSON.stringify({actor,request:edit?{editConcernEntry:req}:req});
      run=()=>{const a=recordAt({type:"concern",id:p.id},p.expectedRevision);return !a?no("NOT_FOUND"):edit?api.editConcernEntry(a,p.entryId,p.body,p.occurredAt,op):api.appendConcern(a,p.body,p.occurredAt,op)};
     }else if(r.action==="benefit.use"){
      if(!exact(p,["operationId","membershipId","expectedRevision","benefitIds","usedDate","memo"])||!id(p.membershipId)||!rev(p.expectedRevision)||!Array.isArray(p.benefitIds)||!p.benefitIds.length||!p.benefitIds.every(id)||new Set(p.benefitIds).size!==p.benefitIds.length||typeof p.usedDate!=="string"||typeof p.memo!=="string")return no("VALIDATION_ERROR");
      kind="medical";const req={membershipId:p.membershipId,benefitIds:p.benefitIds,usedDate:p.usedDate,memo:p.memo,expectedRevision:p.expectedRevision};signature=JSON.stringify({actor,request:req});
      run=()=>{const a=api.get("membership",p.membershipId);return a?api.useBenefits(a,p.benefitIds,p.usedDate,p.memo,op,p.expectedRevision):no("NOT_FOUND")};
     }else if(r.action==="plan.createRecord"){
      if(!exact(p,["operationId","planId","expectedRevision","type","fields"])||!id(p.planId)||!rev(p.expectedRevision)||!["appointment","examination"].includes(p.type)||!plain(p.fields))return no("VALIDATION_ERROR");
      kind="medical";const req={operationId:op,planId:p.planId,planRevision:p.expectedRevision,type:p.type,payload:p.fields};signature=JSON.stringify({actor,request:{createFromPlan:req}});
      run=()=>api.createFromPlan(p.planId,p.expectedRevision,p.type,p.fields,op);
     }else if(r.action==="note.duplicate"){
      if(!exact(p,["operationId","id","expectedRevision"])||!id(p.id)||!rev(p.expectedRevision))return no("VALIDATION_ERROR");
      kind="notes";const req={operationId:op,id:p.id,revision:p.expectedRevision};signature=JSON.stringify({actor,request:req});
      run=()=>api.duplicateNote(recordAt({type:"note",id:p.id},p.expectedRevision),op);
     }else if(r.action==="record.move"){
      if(!exact(p,["operationId","target","expectedRevision","direction"])||!target(p.target)||!["folder","tag","template","note","medicine"].includes(p.target.type)||!rev(p.expectedRevision)||![-1,1].includes(p.direction))return no("VALIDATION_ERROR");
      kind=p.target.type==="medicine"?"medical":"notes";const req={type:p.target.type,id:p.target.id,revision:p.expectedRevision,direction:p.direction,operationId:op};signature=JSON.stringify({actor,request:req});
      run=()=>api.moveRecord(recordAt(p.target,p.expectedRevision),p.direction,op);
     }else if(r.action==="settings.moveFavorite"){
      if(!exact(p,["operationId","target","expectedRevision","direction"])||!target(p.target)||!rev(p.expectedRevision)||![-1,1].includes(p.direction))return no("VALIDATION_ERROR");
      kind="notes";const req={operationId:op,revision:p.expectedRevision,target:{type:p.target.type,id:p.target.id},direction:p.direction};signature=JSON.stringify({actor,request:req});
      run=()=>{const a=api.get(p.target.type,p.target.id);return a?api.moveFavorite(a,p.direction,op,p.expectedRevision):no("NOT_FOUND")};
     }else if(r.action==="settings.rememberSearch"){
      if(!exact(p,["operationId","expectedRevision","keywords"])||!rev(p.expectedRevision)||typeof p.keywords!=="string"||!p.keywords.trim()||p.keywords.length>1000)return no("VALIDATION_ERROR");
      kind="notes";const req={operationId:op,revision:p.expectedRevision,keywords:p.keywords};signature=JSON.stringify({actor,request:req});run=()=>api.rememberSearch(p.keywords,op,p.expectedRevision);
     }else if(r.action==="cat.appearance"){
      if(!exact(p,["operationId","id","expectedRevision","color","photoShape","rank"])||!id(p.id)||!rev(p.expectedRevision)||typeof p.color!=="string"||typeof p.photoShape!=="string"||!revision(p.rank))return no("VALIDATION_ERROR");
      kind="domain";const req={id:p.id,revision:p.expectedRevision,operationId:op,color:p.color,photoShape:p.photoShape,rank:p.rank};signature=JSON.stringify({actor,appearance:req});run=()=>api.catAppearance(recordAt({type:"cat",id:p.id},p.expectedRevision),{color:p.color,photoShape:p.photoShape,rank:p.rank},op);
     }else if(r.action==="settings.mark"){
      if(!exact(p,["operationId","expectedRevision","kind","target","enabled"])||!revision(p.expectedRevision)||!["favorite","pin"].includes(p.kind)||!target(p.target)||typeof p.enabled!=="boolean")return no("VALIDATION_ERROR");
      kind="notes";const req={operationId:op,revision:p.expectedRevision,kind:p.kind,target:{type:p.target.type,id:p.target.id},enabled:p.enabled};signature=JSON.stringify({actor,request:req});run=()=>{const a=api.get(p.target.type,p.target.id);return a?api.setMark(a,p.kind,p.enabled,p.expectedRevision,op):no("NOT_FOUND")};
     }else return no("NOT_IMPLEMENTED");
     const prior=locate(s,op);
     if(prior)return prior.kind===kind&&prior.entry.signature===signature?resultOf(prior.entry):no("OPERATION_MISMATCH");
     const result=run();if(!result.ok&&result.code!=="CONFLICT")return no(result.code||"VALIDATION_ERROR");
     if(result.ok){
      let record=null;
      if(["trash.delete","trash.restore","tags.set","record.move"].includes(r.action))record=p.target.type==="benefitUse"?{type:"membership",id:s.medical.records.benefitUse.find(x=>x.id===p.target.id)?.membershipId}:p.target;
      else if(["concern.append","concern.editEntry"].includes(r.action))record={type:"concern",id:p.id};
      else if(r.action==="benefit.use")record={type:"membership",id:p.membershipId};
      else if(r.action==="cat.appearance")record={type:"cat",id:p.id};
      else if(["plan.createRecord","note.duplicate"].includes(r.action))record=result.item??result.data;
      else if(r.action==="relation.link")record=p.from;
      else if(r.action==="relation.unlink")record=s.medical.records.relation?.find(x=>x.id===p.id)?.from;
      notifyShared(result,record);
     }
     const next=api.snapshot(),entry=locate(next,op);
     if(!entry||entry.kind!==kind||entry.entry.signature!==signature)return no("INTEGRITY_ERROR");
     consumeDraft(next,result);const write=read.data.scoped?journal.commitScopedCommand(next,generation,read.data.scoped,options.deltaBase??null):journal.commit(next,generation,lookup);return write.ok?{...resultOf(entry.entry),...(write.data?.delta?{viewDelta:write.data.delta}:{})}:no(write.code||"MAINTENANCE");
    }
    let req,kind,old=null,initialTags=null;
    if(r.action==="settings.update"){
     if(!exact(p,["operationId","expectedRevision","patch"])||!id(p.operationId)||!revision(p.expectedRevision)||!plain(p.patch))return no("VALIDATION_ERROR");
     kind="notes";req={operationId:p.operationId,revision:p.expectedRevision,patch:p.patch};
    }else{
     const create=r.action==="record.create";
     if(create?(!(exact(p,["operationId","type","fields"])||exact(p,["operationId","type","fields","initialTagIds"]))||!types.includes(p.type)):(!exact(p,["operationId","target","expectedRevision","fields"])||!target(p.target)||!revision(p.expectedRevision)||p.expectedRevision<1))return no("VALIDATION_ERROR");
     if(!id(p.operationId)||!plain(p.fields)||own(p.fields,"primaryDoctorSnapshot"))return no("VALIDATION_ERROR");
     const type=create?p.type:p.target.type;
     if(create&&own(p,"initialTagIds")){
      if(type==="note"||!api.visible.includes(type)||p.operationId.length>90||!Array.isArray(p.initialTagIds)||!p.initialTagIds.length||p.initialTagIds.length>100||!p.initialTagIds.every(id)||new Set(p.initialTagIds).size!==p.initialTagIds.length)return no("VALIDATION_ERROR");
      initialTags=p.initialTagIds;
     }
     req={type,id:create?null:p.target.id,revision:create?0:p.expectedRevision,operationId:p.operationId,payload:p.fields};
     kind=core.includes(type)?"domain":medical.includes(type)||type==="benefitUse"?"medical":"notes";
    }
    const prior=locate(s,p.operationId),baseSignature=JSON.stringify(kind==="domain"?{actor,req}:{actor,request:req}),signature=initialTags?JSON.stringify({actor,taggedCreate:req,tagIds:initialTags}):baseSignature;
    if(prior){if(prior.kind!==kind||prior.entry.signature!==signature)return no("OPERATION_MISMATCH");return resultOf(prior.entry)}
    if(initialTags&&(locate(s,p.operationId+"-tags")||initialTags.some(tag=>!api.get("tag",tag))))return no("VALIDATION_ERROR");
    if(r.action==="record.update"){old=api.get(req.type,req.id);if(!old)return no("NOT_FOUND");old={...old,revision:req.revision}}
    const result=r.action==="settings.update"?api.updateSettings(req.patch,req.revision,req.operationId):api.save(req.type,req.payload,old,req.operationId);
    if(initialTags&&result.ok){
     const record=result.item??result.data,assigned=api.setRecordTags(record,initialTags,0,p.operationId+"-tags");
     if(!assigned.ok)return no(assigned.code||"VALIDATION_ERROR");
    }
    if(r.action==="record.update"||r.action==="record.create"&&!req.payload.importSource)notifyShared(result,req.type==="benefitUse"?{type:"membership",id:old?.membershipId}:result.item??result.data);
    const next=api.snapshot(),changed=JSON.stringify(next)!==JSON.stringify(s);
    if(!changed)return result.ok?no("INTEGRITY_ERROR"):no(result.code||"VALIDATION_ERROR");
    if(!result.ok&&result.code!=="CONFLICT")return no(result.code||"VALIDATION_ERROR");
    const entry=locate(next,p.operationId);
    if(!entry||entry.kind!==kind||entry.entry.signature!==baseSignature)return no("INTEGRITY_ERROR");
    if(initialTags){
     const tag=locate(next,p.operationId+"-tags"),tagged=result.item??result.data;
     if(!result.ok||tag?.kind!=="notes"||tag.sig.actor!==actor||tag.entry.result.data?.target?.id!==tagged?.id)return no("INTEGRITY_ERROR");
     entry.entry.signature=signature;tag.entry.signature=JSON.stringify({actor,internalFor:p.operationId});
    }
    consumeDraft(next,result);
    const write=journal.commit(next,generation,lookup);if(!write.ok)return no(write.code||"MAINTENANCE");
    return resultOf(entry.entry);
   })
  }catch(e){return no(["BUSY","INTEGRITY_ERROR","WRITE_FAILED","OUTCOME_UNKNOWN","SIZE_LIMIT","STALE_GENERATION","FIRESTORE_QUOTA","FIRESTORE_ACCESS"].includes(e.message)?e.message:"MAINTENANCE")}
 }
 return {dispatch};
}

return {createCommandGateway};
})();

// src/p03e/staging-store.mjs
const M4=(()=>{
// Private staged originals, independent of the shared-record manifest.
const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x),gen=x=>Number.isSafeInteger(x)&&x>=0,digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const actors=["fixture-admin","fixture-member"],types=["image/png","image/jpeg","image/gif","image/heic","image/heif","image/avif","application/pdf","video/mp4","video/quicktime","audio/mp4"],chunkBytes=65536;
const fail=code=>{throw Error(code)};
function createStagingStore({port,mode,hash,hashBytes,byteSize,detectMedia,maxOriginalBytes=12*1024*1024,maxStageBytes=24*1024*1024}){
 const maxFile=maxOriginalBytes,maxTotal=maxStageBytes;if(!gen(maxTotal)||maxTotal<1||!gen(maxFile)||maxFile<1||maxFile>maxTotal)fail("SIZE_LIMIT");
 if(mode!=="SYNTHETIC_ONLY"||!port||[hash,byteSize,detectMedia,port.readStageHead,port.writeStageHead].some(f=>typeof f!=="function"))fail("DISABLED");
 const native=typeof port.putOriginal==="function"&&typeof port.getOriginal==="function"&&typeof hashBytes==="function";
 const hex=b=>Array.from(b,v=>v.toString(16).padStart(2,"0")).join("");
 function read(ref){
  if(!exact(ref,["key","sha256","bytes"])||!id(ref.key)||!digest(ref.sha256)||!gen(ref.bytes)||ref.bytes>2*1024*1024)fail("INTEGRITY_ERROR");
  const raw=port.getBlob(ref.key);if(typeof raw!=="string"||byteSize(raw)!==ref.bytes||hash(raw)!==ref.sha256)fail("INTEGRITY_ERROR");
  try{return JSON.parse(raw)}catch{fail("INTEGRITY_ERROR")}
 }
 function put(value){
  const raw=JSON.stringify(value),bytes=byteSize(raw),sha256=hash(raw);if(bytes>2*1024*1024||!digest(sha256))fail("SIZE_LIMIT");
  const ref={key:port.putBlob(raw),sha256,bytes};if(JSON.stringify(read(ref))!==raw)fail("INTEGRITY_ERROR");return ref;
 }
 function validate(m){
  if(!plain(m)||!actors.includes(m.actor)||!id(m.id)||!m.id.startsWith("local-"+m.actor+"-")||typeof m.name!=="string"||!m.name.length||m.name.length>180||/[\x00-\x1f\x7f\\/]/.test(m.name)||!types.includes(m.mime)||!gen(m.size)||m.size<1||m.size>maxFile||!gen(m.received)||m.received>m.size||typeof m.ready!=="boolean"||!gen(m.touched)||m.ready&&m.received!==m.size||!m.ready&&m.ext!==null)fail("INTEGRITY_ERROR");
 }
 // The persistent manifest is unchanged. Read old pieces only when their
 // bytes are requested; finish and publication still validate the full original.
 function open(){
  const head=port.readStageHead(),pending=new Map(),parts=new Map();
  function refOK(ref){return exact(ref,["key","sha256","bytes"])&&id(ref.key)&&digest(ref.sha256)&&gen(ref.bytes)&&ref.bytes<=2*1024*1024}
  function addRow(m,refs=[],raw=null){
   const x={id:m.id,actor:m.actor,name:m.name,mime:m.mime,size:m.size,received:m.received,ready:m.ready,touched:m.touched,...(m.ready?{ext:m.ext}:{})},p={refs:[...refs],raw,dirty:new Map(),materialized:null,baseReceived:m.received};
   if(raw)Object.defineProperty(x,"raw",{value:raw,enumerable:false});
   parts.set(x.id,p);pending.set(x.id,x);
   Object.defineProperty(x,"bytes",{enumerable:true,get(){
    if(p.materialized)return p.materialized;
    if(p.raw){if(!native)fail("INTEGRITY_ERROR");const m={id:x.id,name:x.name,mime:x.mime,ext:x.ext,size:x.size,sha256:p.raw.sha256},bytes=port.getOriginal(p.raw,m);if(!(bytes instanceof Uint8Array)||bytes.length!==x.size||hashBytes(bytes)!==p.raw.sha256||detectMedia(bytes,x.mime)?.ext!==x.ext)fail("INTEGRITY_ERROR");p.materialized=bytes;return bytes}
    const bytes=new Uint8Array(x.size);
    for(let i=0;i<Math.ceil(x.received/chunkBytes);i++){const b=piece(x,i),n=Math.min(chunkBytes,x.received-i*chunkBytes);if(b.length!==n)fail("INTEGRITY_ERROR");bytes.set(b,i*chunkBytes)}
    if(x.ready){const t=detectMedia(bytes,x.mime);if(!t||t.mime!==x.mime||t.ext!==x.ext)fail("INTEGRITY_ERROR")}
    p.materialized=bytes;return bytes;
   }});
   if(raw)Object.defineProperty(x,"verifiedOriginal",{enumerable:false,value:()=>{const meta={id:x.id,name:x.name,mime:x.mime,ext:x.ext,size:x.size,sha256:p.raw.sha256};if(typeof port.verifyOriginal==="function"&&port.verifyOriginal(p.raw,meta))return {bytes:null,raw:p.raw,checksumVerified:true};if(x.size>24*1024*1024)fail("ORIGINAL_INTEGRITY");return {bytes:x.bytes,raw:p.raw,checksumVerified:false}}});
   return x;
  }
  function piece(x,index){
   const p=parts.get(x.id);if(!p)fail("INTEGRITY_ERROR");
   if(p.dirty.has(index))return p.dirty.get(index);
   const ref=p.refs[index],offset=index*chunkBytes,n=Math.min(chunkBytes,p.baseReceived-offset);
   if(!ref||n<1)fail("INTEGRITY_ERROR");const c=read(ref);
   if(!exact(c,["id","offset","hex"])||c.id!==x.id||c.offset!==offset||typeof c.hex!=="string"||c.hex.length!==2*n||!/^[0-9a-f]+$/.test(c.hex))fail("INTEGRITY_ERROR");
   const b=new Uint8Array(n);for(let j=0;j<n;j++)b[j]=parseInt(c.hex.slice(2*j,2*j+2),16);return b;
  }
  if(head!==null){
   if(!exact(head,["generation","manifest"])||!gen(head.generation)||head.generation<1)fail("INTEGRITY_ERROR");
   const manifest=read(head.manifest);if(!exact(manifest,["generation","entries"])||manifest.generation!==head.generation||!Array.isArray(manifest.entries)||manifest.entries.length>100)fail("INTEGRITY_ERROR");
   let total=0;
   for(const m of manifest.entries){
    if(!(exact(m,["id","actor","name","mime","size","received","ready","touched","ext","chunks"])||exact(m,["id","actor","name","mime","size","received","ready","touched","ext","raw"])))fail("INTEGRITY_ERROR");validate(m);
    if(pending.has(m.id)||(total+=m.size)>maxTotal)fail("INTEGRITY_ERROR");
    if(m.raw){if(!native||!m.ready||!exact(m.raw,["key","sha256","bytes"])||!id(m.raw.key)||!digest(m.raw.sha256)||m.raw.bytes!==m.size)fail("INTEGRITY_ERROR");addRow(m,[],m.raw)}else{if(!Array.isArray(m.chunks)||m.chunks.length!==Math.ceil(m.received/chunkBytes)||!m.chunks.every(refOK))fail("INTEGRITY_ERROR");addRow(m,m.chunks)}

   }
  }
  function create(m){if(pending.has(m.id))fail("INTEGRITY_ERROR");validate({...m,ext:null});return addRow({...m,ext:null})}
  function createComplete(m,bytes,sha256){
   if(!native||pending.has(m.id)||!(bytes instanceof Uint8Array)||bytes.length!==m.size||!digest(sha256)||hashBytes(bytes)!==sha256)fail("INTEGRITY_ERROR");
   const t=detectMedia(bytes,m.mime);if(!t||t.mime!==m.mime)fail("INTEGRITY_ERROR");const row={...m,received:m.size,ready:true,ext:t.ext};validate(row);
   const meta={id:row.id,name:row.name,mime:row.mime,ext:row.ext,size:row.size,sha256},raw=port.putOriginal(meta,bytes);let back=bytes;if(typeof port.verifyOriginal!=="function"||!port.verifyOriginal(raw,meta)){back=port.getOriginal(raw,meta);if(!(back instanceof Uint8Array)||back.length!==bytes.length||hashBytes(back)!==sha256)fail("INTEGRITY_ERROR")}
   const x=addRow(row,[],raw);parts.get(x.id).materialized=back;return x
  }

  // Private provider-verified original, already uploaded outside GAS memory.
  function adoptVerified(m){
   if(!native||!m.raw||typeof port.verifyOriginal!=="function")fail("MEDIA_NOT_CONNECTED");
   const raw=m.raw,row={id:m.id,actor:m.actor,name:m.name,mime:m.mime,size:m.size,received:m.size,ready:true,touched:m.touched,ext:m.ext};
   validate(row);const meta={id:m.id,name:m.name,mime:m.mime,ext:m.ext,size:m.size,sha256:m.sha256};
   if(!exact(raw,["key","sha256","bytes"])||!id(raw.key)||!digest(raw.sha256)||raw.sha256!==m.sha256||raw.bytes!==m.size||!port.verifyOriginal(raw,meta))fail("ORIGINAL_INTEGRITY");
   const old=pending.get(m.id);if(old){if(old.actor!==m.actor||old.name!==m.name||old.mime!==m.mime||old.size!==m.size||old.ext!==m.ext||JSON.stringify(old.raw)!==JSON.stringify(raw))fail("OPERATION_MISMATCH");old.touched=m.touched;return old}
   return addRow(row,[],raw)
  }
  function compare(x,offset,hexText){
   const end=offset+hexText.length/2;if(offset<0||end>x.received)return false;
   if(parts.get(x.id)?.raw)return hex(x.bytes.subarray(offset,end))===hexText;
   let at=offset;while(at<end){const i=Math.floor(at/chunkBytes),b=piece(x,i),start=at%chunkBytes,n=Math.min(end-at,b.length-start);if(n<1)fail("INTEGRITY_ERROR");if(hex(b.subarray(start,start+n))!==hexText.slice(2*(at-offset),2*(at-offset+n)))return false;at+=n}return true;
  }
  function append(x,offset,hexText){
   const p=parts.get(x.id);if(!p||x.ready||offset!==x.received||offset+hexText.length/2>x.size)fail("INTEGRITY_ERROR");
   const end=offset+hexText.length/2;let at=offset;p.materialized=null;
   while(at<end){const i=Math.floor(at/chunkBytes),start=at%chunkBytes,n=Math.min(end-at,chunkBytes-start),b=new Uint8Array(start+n);if(start){const prior=piece(x,i);if(prior.length!==start)fail("INTEGRITY_ERROR");b.set(prior)}for(let j=0;j<n;j++)b[start+j]=parseInt(hexText.slice(2*(at-offset+j),2*(at-offset+j)+2),16);p.dirty.set(i,b);at+=n}
   x.received=end;
  }
  let saved=false;
  function save(){
   if(saved)fail("INTEGRITY_ERROR");saved=true;
   if(JSON.stringify(port.readStageHead())!==JSON.stringify(head))fail("STALE_GENERATION");
   if(pending.size>100)fail("SIZE_LIMIT");let total=0;const entries=[];
   for(const [key,x] of pending){
    const p=parts.get(key);if(!p||key!==x.id)fail("INTEGRITY_ERROR");
    const m={id:x.id,actor:x.actor,name:x.name,mime:x.mime,size:x.size,received:x.received,ready:x.ready,touched:x.touched,ext:x.ext??null};validate(m);if((total+=m.size)>maxTotal)fail("SIZE_LIMIT");
    if(p.raw){entries.push({...m,raw:p.raw});continue}
    const chunks=[];
    for(let i=0;i<Math.ceil(m.received/chunkBytes);i++){
     const b=p.dirty.get(i),offset=i*chunkBytes,n=Math.min(chunkBytes,m.received-offset);
     if(b){if(b.length!==n)fail("INTEGRITY_ERROR");chunks.push(put({id:key,offset,hex:hex(b)}))}
     else{const ref=p.refs[i];if(!refOK(ref)||n!==Math.min(chunkBytes,p.baseReceived-offset))fail("INTEGRITY_ERROR");chunks.push(ref)}
    }
    entries.push({...m,chunks});
   }
   const generation=(head?.generation??0)+1,next={generation,manifest:put({generation,entries})};
   try{port.writeStageHead(next)}catch{try{if(JSON.stringify(port.readStageHead())===JSON.stringify(next))return}catch{}fail("OUTCOME_UNKNOWN")}
   if(JSON.stringify(port.readStageHead())!==JSON.stringify(next))fail("OUTCOME_UNKNOWN");
  }
  const referenceInventory=()=>({generation:head?.generation??0,refs:head?[head.manifest,...[...parts.values()].flatMap(p=>p.raw?[p.raw]:p.refs)]:[]});
  return {pending,create,compare,append,save,referenceInventory,...(native?{createComplete,adoptVerified}:{})};
 }
 return {open,native};
}

return {createStagingStore};
})();

// src/app/media.mjs
const M7=(()=>{
// Development-only, volatile local media. No network, IndexedDB, or real-data use.
const MiB=1024*1024;
function detectMedia(b,storedMime=null){
 const starts=a=>a.every((v,i)=>b[i]===v),ascii=(at,s)=>[...s].every((c,i)=>b[at+i]===c.charCodeAt(0));
 if(b.length>=33&&starts([137,80,78,71,13,10,26,10])&&ascii(12,"IHDR")){
  const d=new DataView(b.buffer,b.byteOffset,b.byteLength),w=d.getUint32(16),h=d.getUint32(20);if(w&&h&&w<=16000&&h<=16000&&w*h<=40000000)return {mime:"image/png",ext:"png"};
 }
 if(b.length>=4&&starts([255,216,255])&&b[b.length-2]===255&&b[b.length-1]===217)return {mime:"image/jpeg",ext:"jpg"};
 if(b.length>=8&&ascii(0,"%PDF-"))return {mime:"application/pdf",ext:"pdf"};
 if(b.length>=14&&(ascii(0,"GIF87a")||ascii(0,"GIF89a"))){const d=new DataView(b.buffer,b.byteOffset,b.byteLength),w=d.getUint16(6,true),h=d.getUint16(8,true);if(w&&h&&w*h<=40000000&&b.at(-1)===59)return {mime:"image/gif",ext:"gif"}}
 if(b.length>=16&&ascii(4,"ftyp")){
  const n=new DataView(b.buffer,b.byteOffset,b.byteLength).getUint32(0);if(n>=16&&n<=b.length){
   // Existing synthetic manifests may have stored an ISO-BMFF original as
   // video/mp4. Keep those bytes readable without changing their metadata.
   if(storedMime==="video/mp4")return {mime:"video/mp4",ext:"mp4"};
   const major=String.fromCharCode(...b.subarray(8,12)),brands=[major];
   for(let p=16;p+4<=n&&p<4096;p+=4)brands.push(String.fromCharCode(...b.subarray(p,p+4)));
   if(major==="qt  ")return {mime:"video/quicktime",ext:"mov"};
   if(major==="M4A "||major==="M4B ")return {mime:"audio/mp4",ext:"m4a"};
   if(brands.some(x=>["avif","avis"].includes(x)))return {mime:"image/avif",ext:"avif"};
   if(brands.some(x=>["heic","heix","heim","heis","hevc","hevx","hevm","hevs"].includes(x)))return {mime:"image/heic",ext:"heic"};
   if(brands.some(x=>["mif1","msf1"].includes(x)))return {mime:"image/heif",ext:"heif"};
   return {mime:"video/mp4",ext:"mp4"};
  }
 }
 return null;
}
function createLocalMedia({uuid=()=>crypto.randomUUID(),makeURL=(b,mime)=>URL.createObjectURL(new Blob([b],{type:mime})),maxFile=12*MiB,maxTotal=24*MiB,maxCount=100}={}){
 const files=new Map(),urls=new Map();let used=0,reserved=0,reservedCount=0;
 const no=code=>({ok:false,code});
 const meta=x=>({id:x.id,name:x.name,mime:x.mime,ext:x.ext,size:x.bytes.length});
 async function add(file,{imageOnly=false}={}){
  if(!file||!Number.isSafeInteger(file.size)||file.size<1||file.size>maxFile||typeof file.arrayBuffer!=="function")return no("FILE_SIZE");
  if(used+reserved+file.size>maxTotal||files.size+reservedCount>=maxCount)return no("MEDIA_LIMIT");
  reserved+=file.size;reservedCount++;
  try{
   const raw=await file.arrayBuffer(),bytes=new Uint8Array(raw);
   if(bytes.length!==file.size)return no("FILE_SIZE");
   const type=detectMedia(bytes);if(!type||imageOnly&&!type.mime.startsWith("image/"))return no("MEDIA_TYPE");
   if(file.type&&file.type!=="application/octet-stream"&&file.type!==type.mime&&!(type.mime==="image/heic"&&file.type==="image/heif")&&!(type.mime==="audio/mp4"&&file.type==="audio/x-m4a"))return no("MEDIA_TYPE");
   const id="local-"+uuid();if(!/^[A-Za-z0-9_-]{1,100}$/.test(id)||files.has(id))return no("INVALID_ID");
   const name=String(file.name||"sample."+type.ext).replace(/[\x00-\x1f\x7f\\/]/g,"_").slice(0,180)||"sample."+type.ext;
   const x={id,name,...type,bytes:new Uint8Array(bytes)};files.set(id,x);used+=bytes.length;return {ok:true,data:meta(x)};
  }catch{return no("READ_FAILED")}finally{reserved-=file.size;reservedCount--}
 }
 function get(id){const x=files.get(id);return x?meta(x):null}
 function bytes(id){const x=files.get(id);return x?new Uint8Array(x.bytes):null}
 function url(id){const x=files.get(id);if(!x)return null;if(!urls.has(id))urls.set(id,makeURL(x.bytes,x.mime));return urls.get(id)}
 return {add,get,bytes,url,used:()=>used,limits:{maxFile,maxTotal,maxCount}};
}
const mediaStore=createLocalMedia();

return {createLocalMedia,detectMedia,mediaStore};
})();

// src/p06/editor.mjs
const M8=(()=>{
// P06 synthetic RichDoc model. No DOM HTML parsing, file access or production storage.
const clone=x=>JSON.parse(JSON.stringify(x));
const exact=(o,keys,optional=[])=>o&&typeof o==="object"&&!Array.isArray(o)&&keys.every(k=>Object.hasOwn(o,k))&&Object.keys(o).every(k=>keys.includes(k)||optional.includes(k));
const ident=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const color=x=>typeof x==="string"&&/^#[0-9a-fA-F]{6}$/.test(x);
const safeLink=x=>typeof x==="string"&&x.length<=2048&&/^https?:\/\/[^\s\u0000-\u001f\\]+$/i.test(x)&&!/^https?:\/\/[^/]*@/i.test(x);
function validateRich(value,attachments){
 if(!exact(value,["editorSchemaVersion","doc"])||value.editorSchemaVersion!==1||!Array.isArray(attachments)||attachments.length>1000)return false;
 const uses=new Map(),seen=new Set();let count=0,size=0;
 for(const a of attachments){
  if(!exact(a,["id","attachmentId","placement","displayMode","previewSize"],["displayName","description","rank"])||!ident(a.id)||!ident(a.attachmentId)||uses.has(a.id)||!["inline","standalone"].includes(a.placement)||!["preview","card"].includes(a.displayMode)||!["small","medium","large"].includes(a.previewSize)||["displayName","description"].some(k=>a[k]!==undefined&&(typeof a[k]!=="string"||a[k].length>5000))||a.placement==="standalone"&&(!Number.isSafeInteger(a.rank)||a.rank<0))return false;uses.set(a.id,a)
 }
 const standalone=attachments.filter(x=>x.placement==="standalone");if(new Set(standalone.map(x=>x.rank)).size!==standalone.length)return false;
 function mark(m){if(!m||typeof m.type!=="string")return false;if(["bold","italic","underline","strike"].includes(m.type))return exact(m,["type"]);if(["textStyle","highlight"].includes(m.type))return exact(m,["type","attrs"])&&exact(m.attrs,["color"])&&color(m.attrs.color);return m.type==="link"&&exact(m,["type","attrs"])&&exact(m.attrs,["href"])&&safeLink(m.attrs.href)}
 function walk(n,parent,depth){
  if(!n||typeof n.type!=="string"||depth>24||++count>20000)return false;
  const t=n.type,inline=["text","hardBreak","attachment"];
  if(parent==="root"&&t!=="doc"||["paragraph","heading"].includes(parent)&&!inline.includes(t)||parent==="doc"&&!["paragraph","heading","bulletList","orderedList","taskList"].includes(t)||parent==="bulletList"&&t!=="listItem"||parent==="orderedList"&&t!=="listItem"||parent==="taskList"&&t!=="taskItem"||["listItem","taskItem"].includes(parent)&&!["paragraph","bulletList","orderedList","taskList"].includes(t))return false;
  if(t==="text"){if(!exact(n,["type","text"],["marks"])||typeof n.text!=="string"||!n.text.length)return false;size+=n.text.length;if(size>500000)return false;return n.marks===undefined||Array.isArray(n.marks)&&n.marks.every(mark)&&new Set(n.marks.map(m=>m.type)).size===n.marks.length}
  if(t==="hardBreak")return exact(n,["type"]);
  if(t==="attachment"){if(!exact(n,["type","attrs"])||!exact(n.attrs,["useId"])||uses.get(n.attrs.useId)?.placement!=="inline"||seen.has(n.attrs.useId))return false;seen.add(n.attrs.useId);return true}
  if(!exact(n,["type","content"],["attrs"])||!Array.isArray(n.content))return false;
  if(t==="paragraph"){if(n.attrs!==undefined&&(!exact(n.attrs,["indent"])||!Number.isInteger(n.attrs.indent)||n.attrs.indent<0||n.attrs.indent>8))return false}
  else if(t==="heading"){if(!exact(n.attrs,["level"])||![1,2,3].includes(n.attrs.level))return false}
  else if(t==="orderedList"){if(!exact(n.attrs,["start"])||!Number.isSafeInteger(n.attrs.start)||n.attrs.start<1||!n.content.length)return false}
  else if(t==="taskItem"){if(!exact(n.attrs,["checked"])||typeof n.attrs.checked!=="boolean"||n.content[0]?.type!=="paragraph")return false}
  else if(t==="listItem"){if(n.attrs!==undefined||n.content[0]?.type!=="paragraph")return false}
  else if(["doc","bulletList","taskList"].includes(t)){if(n.attrs!==undefined||t!=="doc"&&!n.content.length)return false}
  else return false;
  return n.content.every(c=>walk(c,t,depth+1))
 }
 return walk(value.doc,"root",0)&&attachments.filter(a=>a.placement==="inline").every(a=>seen.has(a.id))
}
function fromText(s){return {editorSchemaVersion:1,doc:{type:"doc",content:String(s).split("\n").map(t=>({type:"paragraph",content:t?[{type:"text",text:t}]:[]}))}}}
function plainText(v){function walk(n){if(n.type==="text")return n.text;if(n.type==="hardBreak")return "\n";if(n.type==="attachment")return "";return (n.content||[]).map(walk).join(["paragraph","heading"].includes(n.type)?"":"\n")}return walk(v.doc)}
function cloneDocument(value,uses,uuid){if(!validateRich(value,uses))throw Error("INVALID_DOCUMENT");const v=clone(value),a=clone(uses),map=new Map(a.map(x=>[x.id,uuid()]));for(const x of a)x.id=map.get(x.id);function walk(n){if(n.type==="attachment")n.attrs.useId=map.get(n.attrs.useId);for(const c of n.content||[])walk(c)}walk(v.doc);if(!validateRich(v,a))throw Error("INVALID_COPY");return {value:v,attachments:a}}
function createEditor({value=fromText(""),attachments=[],uuid=()=>crypto.randomUUID(),baseRevision=0}={}){
 if(!validateRich(value,attachments))throw Error("INVALID_DOCUMENT");let state=clone({value,attachments}),undo=[],redo=[],saved=JSON.stringify(state),pending=null;
 const snapshot=()=>clone(state),dirty=()=>JSON.stringify(state)!==saved;
 function change(next){if(!validateRich(next.value,next.attachments))return false;undo.push(snapshot());if(undo.length>100)undo.shift();redo=[];state=clone(next);return true}
 function edit(fn){const next=snapshot();try{fn(next)}catch{return false}return change(next)}
 function insertAttachment({attachmentId,blockIndex,nodeIndex,placement="inline",displayName=""}){return edit(s=>{const a={id:uuid(),attachmentId,placement,displayMode:"preview",previewSize:"medium",displayName};if(placement==="inline"){const b=s.value.doc.content[blockIndex];if(!b||!["paragraph","heading"].includes(b.type)||!Number.isInteger(nodeIndex)||nodeIndex<0||nodeIndex>b.content.length)throw Error("POSITION");b.content.splice(nodeIndex,0,{type:"attachment",attrs:{useId:a.id}})}else a.rank=Math.max(-1,...s.attachments.filter(x=>x.placement==="standalone").map(x=>x.rank))+1;s.attachments.push(a)})}
 function removeAttachment(id){return edit(s=>{s.attachments=s.attachments.filter(a=>a.id!==id);function walk(n){if(n.content){n.content=n.content.filter(c=>c.type!=="attachment"||c.attrs.useId!==id);n.content.forEach(walk)}}walk(s.value.doc)})}
 function updateAttachment(id,changes){return edit(s=>{const a=s.attachments.find(x=>x.id===id);if(!a||Object.keys(changes).some(k=>!["displayName","description","displayMode","previewSize"].includes(k)))throw Error("FIELDS");Object.assign(a,changes)})}
 function history(from,to){if(!from.length)return false;to.push(snapshot());state=from.pop();return true}
 function prepareSave(operationId){if(!ident(operationId))throw Error("OPERATION");if(pending)return clone(pending);pending={operationId,baseRevision,snapshot:snapshot()};return clone(pending)}
 function confirmSave(operationId,revision){if(!pending||pending.operationId!==operationId||!Number.isSafeInteger(revision)||revision<=baseRevision)return false;saved=JSON.stringify(pending.snapshot);baseRevision=revision;pending=null;return true}
 function failSave(operationId,definite=false){if(!pending||pending.operationId!==operationId)return false;if(definite)pending=null;return true}
 return {snapshot,dirty,change,edit,insertAttachment,removeAttachment,updateAttachment,undo:()=>history(undo,redo),redo:()=>history(redo,undo),prepareSave,confirmSave,failSave,copy:()=>cloneDocument(state.value,state.attachments,uuid)}
}

return {validateRich,fromText,plainText,cloneDocument,createEditor,safeLink};
})();

// src/app/rich.mjs
const M6=(()=>{
const {mediaStore}=M7;

const {validateRich,fromText,plainText}=M8;

const fixtures=Object.freeze({"sample-photo":"サンプル画像","sample-pdf":"サンプルPDF","sample-video":"サンプル動画"});
const marks=["bold","italic","underline","strike"];
const copy=x=>JSON.parse(JSON.stringify(x));
const fixtureName=id=>Object.hasOwn(fixtures,id)?fixtures[id]:mediaStore.get(id)?.name??null;
function validate(v){return !!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===2&&Array.isArray(v.attachments)&&v.attachments.every(a=>fixtureName(a.attachmentId))&&validateRich(v.value,v.attachments)}
function createRichCodec(lookup){
 return {validate:v=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===2&&Array.isArray(v.attachments)&&v.attachments.every(a=>a&& (Object.hasOwn(fixtures,a.attachmentId)||!!lookup(a.attachmentId)))&&validateRich(v.value,v.attachments),plain:plainText,isImage:id=>id==="sample-photo"||!!lookup(id)?.mime.startsWith("image/")}
}
const richCodec=createRichCodec(id=>mediaStore.get(id));
function editableDoc(value,attachments=[],lookup=null){
 const doc=typeof value==="string"?fromText(value):value??fromText("");
 const packet={value:doc,attachments};if(!(lookup?createRichCodec(lookup).validate(packet):validate(packet)))throw Error("未対応の本文形式");
 return copy(packet)
}
function packetFromRows(rows,uuid,lookup=null){
 const attachments=[],content=[];
 function attachment(n,placement){
  const id=n.id||uuid();attachments.push({id,attachmentId:n.attachmentId,placement,displayMode:n.displayMode||"card",previewSize:n.previewSize||"medium",displayName:n.displayName||fixtureName(n.attachmentId),...(n.description?{description:n.description}:{}),...(placement==="standalone"?{rank:attachments.filter(a=>a.placement==="standalone").length}:{})});
  return {type:"attachment",attrs:{useId:id}}
 }
 function block(p){
  if(["bulletList","orderedList","taskList"].includes(p.type)){
   return {type:p.type,...(p.type==="orderedList"?{attrs:{start:p.start??1}}:{}),content:p.items.map(i=>({type:p.type==="taskList"?"taskItem":"listItem",...(p.type==="taskList"?{attrs:{checked:!!i.checked}}:{}),content:i.blocks.map(block)}))}
  }
  const nodes=[];for(const n of p.nodes){
   if(n.kind==="text"){const style=[...n.marks.map(type=>({type})),...(n.extraMarks||[])];if(n.text)nodes.push({type:"text",text:n.text,...(style.length?{marks:style}:{})})}
   else if(n.kind==="hardBreak")nodes.push({type:"hardBreak"});
   else if(n.kind==="attachment")nodes.push(attachment(n,"inline"));
   else throw Error("未対応の本文要素");
  }
  return p.type==="heading"?{type:"heading",attrs:{level:p.level},content:nodes}:{type:"paragraph",...(p.indent!==undefined?{attrs:{indent:p.indent}}:{}),content:nodes}
 }
 for(const p of rows){if(p.type==="standalone"){for(const n of p.nodes)attachment(n,"standalone")}else content.push(block(p))}
 const packet={value:{editorSchemaVersion:1,doc:{type:"doc",content}},attachments};
 if(!(lookup?createRichCodec(lookup).validate(packet):validate(packet)))throw Error("本文または資料の入力内容を確認してください");
 return packet
}

return {createRichCodec,fixtures,fixtureName,marks,richCodec,editableDoc,packetFromRows,mediaStore};
})();

// src/p03/domain-v012.mjs
const M9=(()=>{
// P03a synthetic-only model. No network, Drive, browser storage or production fallback.
function createP03({now=()=>new Date().toISOString(),uuid=()=>crypto.randomUUID(),actor="fixture-admin",initialState=null,richCodec=null}={}){
 const clone=x=>JSON.parse(JSON.stringify(x)),types=["cat","hospital","visit","chartNumber"];
 const date=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
 const partial=p=>{if(p===null)return true;if(!p||typeof p.estimated!=="boolean")return false;return p.precision==="unknown"?p.value===null:p.precision==="day"?date(p.value):p.precision==="month"?typeof p.value==="string"&&date(p.value+"-01"):p.precision==="year"?typeof p.value==="string"&&/^\d{4}$/.test(p.value)&&p.value!=="0000":false};
 const plain=o=>o&&typeof o==="object"&&!Array.isArray(o);
 const exact=(o,keys)=>plain(o)&&Object.keys(o).every(k=>keys.includes(k))&&keys.every(k=>Object.hasOwn(o,k));
 const sourceDate=x=>x===null||typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
 const sourceOK=x=>exact(x,["path","sourceHash","start","end","originalTitle","createdAt","updatedAt","fileModifiedAt"])&&(typeof x.path==="string"&&x.path.length<=1024)&&!!x.path&&!/[\u0000-\u001f\u007f\\:%?#]/.test(x.path)&&x.path.split("/").every(p=>p&&p!=="."&&p!=="..")&&x.path.toLowerCase().endsWith(".md")&&typeof x.sourceHash==="string"&&/^[a-f0-9]{64}$/.test(x.sourceHash)&&Number.isSafeInteger(x.start)&&x.start>=0&&Number.isSafeInteger(x.end)&&x.end>=x.start&&(typeof x.originalTitle==="string"&&x.originalTitle.length<=1024)&&!!x.originalTitle&&!/[\u0000-\u001f\u007f]/.test(x.originalTitle)&&sourceDate(x.createdAt)&&sourceDate(x.updatedAt)&&sourceDate(x.fileModifiedAt)&&(x.createdAt===null||x.updatedAt===null||x.createdAt<=x.updatedAt);
 const name=v=>typeof v==="string"&&v.trim().length>0&&v.length<=200;
 const memo=v=>typeof v==="string"&&v.length<=50000;
 const richInput=v=>!!richCodec&&richCodec.validate(v);
 const bodyOK=v=>typeof v==="string"&&v.length<=50000||richInput(v);
 const bodyText=v=>typeof v==="string"?v:richCodec?.plain(v.value)??"";
 const uses=v=>richInput(v)?clone(v.attachments):[];
 const rich=s=>richInput(s)?clone(s.value):({editorSchemaVersion:1,doc:{type:"doc",content:s.split("\n").map(t=>({type:"paragraph",content:t?[{type:"text",text:t}]:[] }))}});
 const text=r=>r?.doc&&richCodec?richCodec.plain(r):r?.doc?.content?.map(p=>(p.content||[]).map(x=>x.text||"").join("")).join("\n")||"";
 const norm=s=>String(s??"").normalize("NFKC").toLowerCase();
 const alive=r=>!r.deletedAt;
 let state=initialState?clone(initialState):{generation:0,shards:{cat:[],hospital:[],visit:[],chartNumber:[]},history:[],conflicts:[],operations:{}},fault=false;
 if(!Array.isArray(state.shards.chartNumber))state.shards.chartNumber=[];
 const get=(s,type,id)=>s.shards[type]?.find(r=>r.id===id);
 const active=(s,type,id)=>{const r=get(s,type,id);return r&&alive(r)?r:null};
 const fail=code=>({ok:false,code});
 function validate(s,type,p,old){
  if(type==="cat"){
   const base=["name","birth","arrival","death","memo"],optional=["sex","breed","coat","neutered","microchip","medicalHistory","allergies","photos","representativeUseId","photoFraming"];if(!plain(p)||Object.keys(p).some(k=>!base.includes(k)&&!optional.includes(k))||base.some(k=>!Object.hasOwn(p,k))||!name(p.name)||![p.birth,p.arrival,p.death].every(partial)||!memo(p.memo))return null;
   const extra={};for(const k of optional.filter(k=>!["photos","representativeUseId","photoFraming"].includes(k))){if(!Object.hasOwn(p,k)){if(old&&Object.hasOwn(old,k))extra[k]=clone(old[k]);continue}const v=p[k];if(k==="sex"){if(!["male","female","unknown"].includes(v))return null;extra[k]=v}else if(k==="neutered"){if(v!==null&&typeof v!=="boolean")return null;extra[k]=v}else if(k==="medicalHistory"||k==="allergies"){if(!memo(v))return null;extra[k]=rich(v)}else{if(typeof v!=="string"||v.length>200)return null;extra[k]=v.trim()}}const photos=Object.hasOwn(p,"photos")?p.photos:old?.photos||[],representativeUseId=Object.hasOwn(p,"representativeUseId")?p.representativeUseId:old?.representativeUseId??photos?.[0]?.id??null,photoFraming=Object.hasOwn(p,"photoFraming")?p.photoFraming:old?.photoFraming||{mode:"cover",position:"center"};
   if(!Array.isArray(photos)||photos.length&&(!richCodec?.isImage||!photos.every(a=>a?.placement==="standalone"&&richCodec.isImage(a.attachmentId))||!richCodec.validate({value:rich(""),attachments:photos}))||!(photos.length?photos.some(a=>a.id===representativeUseId):representativeUseId===null)||!exact(photoFraming,["mode","position"])||!["cover","contain"].includes(photoFraming.mode)||!["center","top","bottom","left","right"].includes(photoFraming.position))return null;
   return {...p,...extra,name:p.name.trim(),memo:rich(p.memo),color:old?.color||["#6b8975","#ba865c","#8794b2"][s.shards.cat.length%3],rank:old?.rank??s.shards.cat.length,photos:clone(photos),representativeUseId,photoFraming:clone(photoFraming),photoShape:old?.photoShape||"rounded"};
  }
  if(type==="hospital"){
   const base=["name","isPrimary","primaryDoctorName","memo"],optional=["address","phone","officialUrl","reservationUrl","hours","closedDays","reservationInstructions"];if(!plain(p)||Object.keys(p).some(k=>!base.includes(k)&&!optional.includes(k))||base.some(k=>!Object.hasOwn(p,k))||!name(p.name)||typeof p.isPrimary!=="boolean"||typeof p.primaryDoctorName!=="string"||p.primaryDoctorName.length>200||!bodyOK(p.memo)||typeof p.memo==="string"&&(old?.attachments||[]).some(a=>a.placement==="inline"))return null;
   const extra={};for(const k of optional){if(!Object.hasOwn(p,k)){if(old&&Object.hasOwn(old,k))extra[k]=clone(old[k]);continue}const v=p[k];if(k==="reservationInstructions"){if(!memo(v))return null;extra[k]=rich(v);continue}if(typeof v!=="string"||v.length>1000)return null;const t=v.trim();if(["officialUrl","reservationUrl"].includes(k)&&t&&!/^https:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::443)?(?:\/[a-z0-9._~!$&'()*+,;=:@%/-]*)?$/i.test(t))return null;if(k==="phone"&&t&&!/^[0-9+() -]{3,40}$/.test(t))return null;extra[k]=t}
   return {...p,...extra,name:p.name.trim(),primaryDoctorName:p.primaryDoctorName.trim()||null,memo:rich(p.memo),attachments:typeof p.memo==="string"?clone(old?.attachments||[]):uses(p.memo)};
  }
  if(type==="chartNumber"){
   if(!exact(p,["catId","hospitalId","number"])||!active(s,"cat",p.catId)||!active(s,"hospital",p.hospitalId)||typeof p.number!=="string"||!p.number.trim()||p.number.length>200||/[\x00-\x1f\x7f]/.test(p.number)||old&&(old.catId!==p.catId||old.hospitalId!==p.hospitalId)||s.shards.chartNumber.some(x=>alive(x)&&x.id!==old?.id&&x.catId===p.catId&&x.hospitalId===p.hospitalId))return null;
   return {catId:p.catId,hospitalId:p.hospitalId,number:p.number.trim()};
  }
  if(type==="visit"){
   const source=old?.importSource??p?.importSource,keys=["date","hospitalId","doctorKind","doctorName","cats","commonBody",...(Object.hasOwn(p??{},"primaryDoctorSnapshot")?["primaryDoctorSnapshot"]:[]),...(Object.hasOwn(p??{},"importSource")?["importSource"]:[])];
   if(!exact(p,keys)||Object.hasOwn(p,"importSource")&&(!!old||!sourceOK(p.importSource))||(Object.hasOwn(p,"primaryDoctorSnapshot")&&(p.doctorKind!=="primary"||!name(p.primaryDoctorSnapshot)))||!date(p.date)||!["primary","other","none"].includes(p.doctorKind)||typeof p.doctorName!=="string"||p.doctorName.length>200||!bodyOK(p.commonBody)||!Array.isArray(p.cats)||p.cats.length===0||new Set(p.cats.map(c=>c?.catId)).size!==p.cats.length)return null;
   const h=active(s,"hospital",p.hospitalId);if(!h&&!(source&&p.hospitalId===null)||!h&&p.doctorKind==="primary")return null;
   if(p.cats.some(c=>!(exact(c,["catId","weightGrams","body"])||exact(c,["catId","weightGrams","body","regularCheck"]))||Object.hasOwn(c,"regularCheck")&&![null,"爪切り","肛門腺絞り","耳掃除","歯磨き"].includes(c.regularCheck)||!active(s,"cat",c.catId)||!(c.weightGrams===null||Number.isSafeInteger(c.weightGrams)&&c.weightGrams>0)||!bodyOK(c.body)))return null;
   const doctor=p.doctorKind==="none"?null:{kind:p.doctorKind,nameSnapshot:p.doctorKind==="primary"?(old?.hospitalId===h.id&&old?.doctor?.kind==="primary"?old.doctor.nameSnapshot:p.primaryDoctorSnapshot??h.primaryDoctorName):(p.doctorName.trim()||null)};
   if(p.doctorKind==="primary"&&!doctor.nameSnapshot)return null;
   return {date:{value:p.date,precision:"day",estimated:false},hospitalId:h?.id??null,hospitalNameSnapshot:h?(old?.hospitalId===h.id?old.hospitalNameSnapshot:h.name):"病院未特定",...(source?{importSource:clone(source)}:{}),doctor,cats:p.cats.map(c=>({...c,regularCheck:Object.hasOwn(c,"regularCheck")?c.regularCheck:old?.cats?.find(x=>x.catId===c.catId)?.regularCheck??null,body:rich(c.body),attachments:uses(c.body)})),commonBody:rich(p.commonBody),commonAttachments:uses(p.commonBody)};
  }
  return null;
 }
 function save(req){
  if(!exact(req,["operationId","type","id","revision","payload"])||!types.includes(req.type)||typeof req.operationId!=="string"||!/^[a-zA-Z0-9_-]{1,100}$/.test(req.operationId)||!(req.id===null||typeof req.id==="string")||!Number.isSafeInteger(req.revision)||req.revision<0)return fail("VALIDATION_ERROR");
  const signature=JSON.stringify({actor,req}),prior=Object.hasOwn(state.operations,req.operationId)?state.operations[req.operationId]:null;
  if(Object.hasOwn(state.operations,req.operationId))return prior.signature===signature?clone(prior.result):fail("OPERATION_MISMATCH");
  const next=clone(state),old=req.id===null?null:get(next,req.type,req.id);
  if(req.id!==null&&(!old||!alive(old)))return fail("NOT_FOUND");
  if(req.id===null&&req.revision!==0)return fail("VALIDATION_ERROR");
  const fields=validate(next,req.type,req.payload,old);if(!fields)return fail("VALIDATION_ERROR");
  const time=now();let result;
  if(old&&old.revision!==req.revision){
   const conflict={id:uuid(),type:req.type,recordId:old.id,baseRevision:req.revision,current:clone(old),draft:clone(req.payload),createdAt:time,createdBy:actor};
   next.conflicts.push(conflict);result={ok:false,code:"CONFLICT",conflict};
  }else{
   const item={...fields,id:old?.id||uuid(),type:req.type,schemaVersion:1,revision:(old?.revision||0)+1,createdAt:old?.createdAt||time,createdBy:old?.createdBy||actor,updatedAt:time,updatedBy:actor,deletedAt:null,deletedBy:null,tagIds:old?.tagIds||[]};
   if(old)next.history.push({recordId:old.id,type:req.type,before:clone(old),after:clone(item),at:time,actor});
   next.shards[req.type]=next.shards[req.type].filter(r=>r.id!==item.id).concat(item);
   if(req.type==="hospital"&&item.isPrimary)next.shards.hospital=next.shards.hospital.map(r=>{if(r.id===item.id||!r.isPrimary||!alive(r))return r;const changed={...r,isPrimary:false,revision:r.revision+1,updatedAt:time,updatedBy:actor};next.history.push({recordId:r.id,type:"hospital",before:clone(r),after:clone(changed),at:time,actor});return changed});
   result={ok:true,code:"OK",item};
  }
  next.generation++;Object.defineProperty(next.operations,req.operationId,{value:{signature,result},enumerable:true,writable:true,configurable:true});
  if(fault){fault=false;return fail("SIMULATED_WRITE_FAILURE")}
  state=next;return clone(result);
 }
 function catAppearance(req){
  if(!exact(req,["operationId","id","revision","color","photoShape","rank"])||typeof req.operationId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(req.operationId)||!["#6b8975","#ba865c","#8794b2","#b66d79","#977eb4","#498e99","#b49a43","#6b6b6b"].includes(req.color)||!["round","square","rounded"].includes(req.photoShape)||!Number.isSafeInteger(req.rank)||req.rank<0)return fail("VALIDATION_ERROR");
  const signature=JSON.stringify({actor,appearance:req}),prior=Object.hasOwn(state.operations,req.operationId)?state.operations[req.operationId]:null;
  if(prior)return prior.signature===signature?clone(prior.result):fail("OPERATION_MISMATCH");
  const next=clone(state),old=active(next,"cat",req.id),peer=next.shards.cat.find(r=>alive(r)&&r.rank===req.rank);
  if(!old||old.revision!==req.revision||!peer)return fail("STALE_REVISION");
  const at=now(),change=(r,fields)=>{const item={...r,...fields,revision:r.revision+1,updatedAt:at,updatedBy:actor};next.history.push({recordId:r.id,type:"cat",before:clone(r),after:clone(item),at,actor});next.shards.cat=next.shards.cat.map(x=>x.id===r.id?item:x);return item};
  if(peer.id!==old.id)change(peer,{rank:old.rank});const item=change(old,{color:req.color,photoShape:req.photoShape,rank:req.rank});next.generation++;
  const result={ok:true,code:"OK",item};Object.defineProperty(next.operations,req.operationId,{value:{signature,result},enumerable:true,writable:true,configurable:true});if(fault){fault=false;return fail("SIMULATED_WRITE_FAILURE")}state=next;return clone(result)
 }
 function trashChange(req,restore=false,type="visit"){
  if(!["visit","chartNumber"].includes(type))return fail("VALIDATION_ERROR");
  if(!exact(req,["operationId","id","revision"])||!/^[A-Za-z0-9_-]{1,100}$/.test(req.operationId)||typeof req.id!=="string"||!Number.isSafeInteger(req.revision))return fail("VALIDATION_ERROR");
  const signature=JSON.stringify({actor,trash:restore,type,req}),prior=Object.hasOwn(state.operations,req.operationId)?state.operations[req.operationId]:null;
  if(prior)return prior.signature===signature?clone(prior.result):fail("OPERATION_MISMATCH");
  const next=clone(state),old=get(next,type,req.id);if(!old||old.revision!==req.revision||!!old.deletedAt!==restore)return fail("STALE_REVISION");
  if(restore&&(!(type==="visit"&&old.importSource&&old.hospitalId===null)&&!active(next,"hospital",old.hospitalId)||(type==="visit"?old.cats.some(c=>!active(next,"cat",c.catId)):!active(next,"cat",old.catId))))return fail("DEPENDENCY_MISSING");
  if(restore&&type==="chartNumber"&&next.shards.chartNumber.some(x=>alive(x)&&x.id!==old.id&&x.catId===old.catId&&x.hospitalId===old.hospitalId))return fail("DUPLICATE_CHART_NUMBER");
  const at=now(),item={...old,revision:old.revision+1,deletedAt:restore?null:at,deletedBy:restore?null:actor,updatedAt:at,updatedBy:actor};
  next.shards[type]=next.shards[type].map(r=>r.id===item.id?item:r);next.history.push({recordId:item.id,type,before:clone(old),after:clone(item),at,actor});next.generation++;
  const result={ok:true,code:"OK",item};Object.defineProperty(next.operations,req.operationId,{value:{signature,result},enumerable:true,writable:true,configurable:true});if(fault){fault=false;return fail("SIMULATED_WRITE_FAILURE")}state=next;return clone(result)
 }
 const list=type=>types.includes(type)?clone(state.shards[type].filter(alive)):[];
 const visits=(ids=[],q="")=>list("visit").filter(v=>(!ids.length||v.cats.some(c=>ids.includes(c.catId)))&&norm(q).trim().split(/\s+/).filter(Boolean).every(w=>norm([v.date.value,v.hospitalNameSnapshot,v.doctor?.nameSnapshot,text(v.commonBody),...v.cats.flatMap(c=>[get(state,"cat",c.catId)?.name,text(c.body)])].join(" ")).includes(w))).sort((a,b)=>b.date.value.localeCompare(a.date.value)||b.updatedAt.localeCompare(a.updatedAt)||b.id.localeCompare(a.id));
 const latest=id=>{for(const v of visits([id])){const c=v.cats.find(c=>c.catId===id);if(c.weightGrams!==null)return {date:v.date.value,weightGrams:c.weightGrams}}return null};
 const weight=s=>{s=norm(s).trim();if(!s)return null;if(!/^\d+(\.\d{1,3})?$/.test(s))throw Error("体重は小数第3位まで");const g=Math.round(Number(s)*1000);if(!Number.isSafeInteger(g)||g<=0)throw Error("体重は正の数値");return g};
 return {mode:"SYNTHETIC_MEMORY_ONLY",save,catAppearance,trashChange,list,visits,latest,text,weight,partial,snapshot:()=>clone(state),failNext:()=>{fault=true}};
}
function fixture(api){
 const add=(type,payload,n)=>{const r=api.save({operationId:"seed-"+n,type,id:null,revision:0,payload});if(!r.ok)throw Error(r.code);return r.item};
 const pd=(value,precision="day",estimated=false)=>({value,precision,estimated});
 const a=add("cat",{name:"ソラ",birth:pd("2017","year",true),arrival:pd("2018-04","month"),death:null,memo:"架空のプロフィール"},1);
 const b=add("cat",{name:"スミ",birth:null,arrival:null,death:pd("2025-06-10"),memo:"大切な思い出の記録（架空）"},2);
 const c=add("cat",{name:"ムギ",birth:pd("2020-05-01"),arrival:null,death:null,memo:"架空のプロフィール"},3);
 const h=add("hospital",{name:"サンプル動物病院",isPrimary:true,primaryDoctorName:"サンプル先生",memo:"架空の病院"},4);
 add("visit",{date:"2026-12-01",hospitalId:h.id,doctorKind:"primary",doctorName:"",cats:[{catId:a.id,weightGrams:4300,body:"定期診察（架空）"},{catId:c.id,weightGrams:5100,body:"健康相談（架空）"}],commonBody:"2匹で受診"},5);
 add("visit",{date:"2025-05-02",hospitalId:h.id,doctorKind:"other",doctorName:"",cats:[{catId:b.id,weightGrams:3900,body:"過去の診察（架空）"}],commonBody:""},6);
 return {a,b,c,h};
}

return {createP03,fixture};
})();

// src/p04/medical.mjs
const M10=(()=>{
// P04 synthetic medical model; isolated from P03 storage and real authentication.
// All actor IDs, cats, hospitals and records are fixtures. No persistence/network.
function createMedical({uuid=()=>crypto.randomUUID(),now=()=>new Date().toISOString(),cats=[],hospitals=[],richCodec=null,resolveExternal=()=>null,initialState=null,recordCounts=null}={}){
 const clone=x=>JSON.parse(JSON.stringify(x)),ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code});
 const types=["medicine","examinationType","appointmentPurpose","examination","concern","appointment","membership","examinationPlan","calendarEvent","benefitUse","relation"];
 const statuses=["unconfirmed","confirmed","in_progress","observing","resolved","unneeded"];
 const knownCat=id=>cats.some(c=>c.id===id),knownHospital=id=>hospitals.find(h=>h.id===id);
 const plain=o=>o&&typeof o==="object"&&!Array.isArray(o),exact=(o,k)=>plain(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
 const str=(x,max=50000)=>typeof x==="string"&&x.length<=max,required=x=>str(x,200)&&!!x.trim();
 const sourceDate=x=>x===null||typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
 const sourceOK=x=>exact(x,["path","sourceHash","start","end","originalTitle","createdAt","updatedAt","fileModifiedAt"])&&str(x.path,1024)&&!!x.path&&!/[\u0000-\u001f\u007f\\:%?#]/.test(x.path)&&x.path.split("/").every(p=>p&&p!=="."&&p!=="..")&&(x.path.toLowerCase().endsWith(".md")||x.start===0&&x.end===0)&&typeof x.sourceHash==="string"&&/^[a-f0-9]{64}$/.test(x.sourceHash)&&Number.isSafeInteger(x.start)&&x.start>=0&&Number.isSafeInteger(x.end)&&x.end>=x.start&&str(x.originalTitle,1024)&&!!x.originalTitle&&!/[\u0000-\u001f\u007f]/.test(x.originalTitle)&&sourceDate(x.createdAt)&&sourceDate(x.updatedAt)&&sourceDate(x.fileModifiedAt)&&(x.createdAt===null||x.updatedAt===null||x.createdAt<=x.updatedAt);
 const date=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&x.slice(0,4)!=="0000"&&!isNaN(Date.parse(x+"T00:00:00Z"))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
 const time=x=>typeof x==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x);
 const partial=p=>exact(p,["value","precision","estimated"])&&typeof p.estimated==="boolean"&&(p.precision==="day"?date(p.value):p.precision==="month"?date(p.value+"-01"):p.precision==="year"?typeof p.value==="string"&&/^\d{4}$/.test(p.value)&&p.value!=="0000":p.precision==="unknown"&&p.value===null);
 const day=value=>({value,precision:"day",estimated:false});
 const richInput=v=>!!richCodec&&richCodec.validate(v);
 const bodyOK=v=>typeof v==="string"&&v.length<=50000||richInput(v);
 const bodyText=v=>typeof v==="string"?v:richCodec?.plain(v.value)??"";
 const uses=v=>richInput(v)?clone(v.attachments):[];
 const rich=s=>richInput(s)?clone(s.value):({editorSchemaVersion:1,doc:{type:"doc",content:s.split("\n").map(t=>({type:"paragraph",content:t?[{type:"text",text:t}]:[]}))}});
 const text=r=>r?.doc&&richCodec?richCodec.plain(r):r?.doc?.content?.map(p=>(p.content||[]).map(x=>x.text||"").join("")).join("\n")||"";
 const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
 const scope=(p,none=false)=>exact(p,["mode","catIds"])&&unique(p.catIds)&&p.catIds.every(knownCat)&&(p.mode==="selected"?p.catIds.length>0:p.catIds.length===0&&(p.mode==="all"||none&&p.mode==="none"));
 const scopeIds=p=>p.mode==="all"?cats.map(c=>c.id):p.catIds;
 const norm=x=>String(x??"").normalize("NFKC").toLowerCase();
 const actorOK=a=>["fixture-admin","fixture-member"].includes(a);
 let state=initialState?clone(initialState):{generation:0,records:Object.fromEntries(types.map(t=>[t,[]])),history:[],conflicts:[],ops:{}},fault=false;
 const find=(s,t,id)=>s.records[t]?.find(x=>x.id===id&&!x.deletedAt);
 const doctor=(h,p,old)=>{if(!exact(p,["kind","name"])||!["none","primary","other"].includes(p.kind)||!str(p.name,200))return undefined;if(p.kind==="none")return null;if(p.kind==="other")return {kind:"other",nameSnapshot:p.name.trim()||null};const n=old?.hospitalId===h.id&&old.doctor?.kind==="primary"?old.doctor.nameSnapshot:h.primaryDoctorName;if(!n)return undefined;return {kind:"primary",nameSnapshot:n}};
 const hospitalSnapshot=(h,old)=>old?.hospitalId===h.id?old.hospitalNameSnapshot:h.name;
 function fields(s,t,p,old){
  const source=old?.importSource??p?.importSource,imported=source?{importSource:clone(source)}:{};
  if(p&&Object.hasOwn(p,"importSource")){if(old||!["examination","concern","medicine","appointment","examinationPlan"].includes(t)||!sourceOK(p.importSource))return null;p={...p};delete p.importSource}
  let period=old?.importPeriod??null;if(p&&Object.hasOwn(p,"importPeriod")){if(old||t!=="examination"||!source||!exact(p.importPeriod,["start","end"])||!date(p.importPeriod.start)||!date(p.importPeriod.end)||p.importPeriod.start>p.importPeriod.end)return null;period=clone(p.importPeriod);p={...p};delete p.importPeriod}
  if(["medicine","examinationType","appointmentPurpose"].includes(t)){
   if(!exact(p,["name","memo"])||!required(p.name)||!(t==="medicine"?bodyOK(p.memo):str(p.memo))||t==="medicine"&&old?.attachments?.length&&typeof p.memo==="string")return null;
   return {name:p.name.trim(),memo:rich(p.memo),rank:old?.rank??recordCounts?.[t]??s.records[t].length,attachments:uses(p.memo),...imported};
  }
  if(t==="benefitUse"){
   if(!old||!exact(p,["usedDate","memo"])||!date(p.usedDate)||!str(p.memo))return null;
   return {membershipId:old.membershipId,benefitId:old.benefitId,usedDate:p.usedDate,memo:rich(p.memo)};
  }
  if(t==="examination"){
   if(!exact(p,["catId","date","hospitalId","examinationTypeId","title","body"])||!knownCat(p.catId)||!(date(p.date)||source&&p.date===null&&period)||!str(p.title,200)||!bodyOK(p.body))return null;
   const h=knownHospital(p.hospitalId),e=find(s,"examinationType",p.examinationTypeId);if((!h&&!(source&&p.hospitalId===null))||!e)return null;
   return {catId:p.catId,date:p.date===null?{value:null,precision:"unknown",estimated:false}:day(p.date),hospitalId:h?.id??null,hospitalNameSnapshot:h?hospitalSnapshot(h,old):"病院未特定",examinationTypeId:e.id,typeNameSnapshot:old?.examinationTypeId===e.id?old.typeNameSnapshot:e.name,title:p.title,body:rich(p.body),attachments:uses(p.body),...imported,...(period?{importPeriod:period}:{})};
  }
  if(t==="concern"){
   if(!(exact(p,["scope","title","body","status","statusReason","lineSent"])||exact(p,["scope","title","body","status","statusReason","lineSent","lineAttachments"]))||!scope(p.scope,!!source)||!required(p.title)||!bodyOK(p.body)||!statuses.includes(p.status)||!str(p.statusReason)||typeof p.lineSent!=="boolean")return null;
   const line=Object.hasOwn(p,"lineAttachments")?p.lineAttachments:old?.lineAttachments||[];
   if(!Array.isArray(line)||line.some(a=>!a||a.placement!=="standalone")||(Object.hasOwn(p,"lineAttachments")&&line.length&&(!richCodec?.isImage||!line.every(a=>richCodec.isImage(a.attachmentId))||!richCodec.validate({value:rich(""),attachments:line}))))return null;
   return {scope:clone(p.scope),title:p.title.trim(),body:rich(p.body),status:p.status,statusReason:p.statusReason,lineSent:p.lineSent,entries:old?.entries||[],attachments:uses(p.body),lineAttachments:clone(line),...imported};
  }
  if(t==="appointment"){
   if(!exact(p,["scope","hospitalId","date","time","doctor","purposeIds","purposeText","body"])||!scope(p.scope)||!date(p.date)||!time(p.time)||!unique(p.purposeIds)||!str(p.purposeText,200)||!bodyOK(p.body))return null;
   const h=knownHospital(p.hospitalId);if(!h)return null;const d=doctor(h,p.doctor,old);if(d===undefined)return null;
   const ps=p.purposeIds.map(id=>find(s,"appointmentPurpose",id));if(ps.some(x=>!x))return null;
   return {scope:clone(p.scope),hospitalId:h.id,hospitalNameSnapshot:hospitalSnapshot(h,old),scheduled:{date:p.date,time:p.time,timeZone:"Asia/Tokyo"},doctor:d,purposes:ps.map(x=>old?.purposes?.find(y=>y.purposeId===x.id)||{purposeId:x.id,nameSnapshot:x.name}),purposeText:p.purposeText,body:rich(p.body),attachments:uses(p.body),...imported};
  }
  if(t==="examinationPlan"){
   if(!exact(p,["catId","hospitalId","examinationTypeId","plannedDate","title","body"])||!knownCat(p.catId)||!partial(p.plannedDate)||!["day","month","unknown"].includes(p.plannedDate.precision)||!str(p.title,200)||!bodyOK(p.body)||!(p.hospitalId===null||knownHospital(p.hospitalId)))return null;
   const e=find(s,"examinationType",p.examinationTypeId);if(!e)return null;
   return {...p,typeNameSnapshot:old?.examinationTypeId===e.id?old.typeNameSnapshot:e.name,body:rich(p.body),attachments:uses(p.body),...imported};
  }
  if(t==="calendarEvent"){
   if(!exact(p,["scope","title","eventDate","time","body"])||!scope(p.scope,true)||!required(p.title)||!date(p.eventDate)||!(p.time===null||time(p.time))||!bodyOK(p.body))return null;
   return {...p,title:p.title.trim(),body:rich(p.body),attachments:uses(p.body)};
  }
  if(t==="membership"){
   if(!exact(p,["catId","hospitalId","courseName","joinedDate","renewalDate","expiryDate","feeYen","membershipNo","previousMembershipId","benefits","body"])||!knownCat(p.catId)||!str(p.courseName,200)||![p.joinedDate,p.renewalDate,p.expiryDate].every(x=>x===null||partial(x))||!(p.feeYen===null||Number.isSafeInteger(p.feeYen)&&p.feeYen>=0)||!str(p.membershipNo,200)||!bodyOK(p.body)||!Array.isArray(p.benefits)||p.benefits.length>100)return null;
   const h=knownHospital(p.hospitalId);if(!h)return null;
   const prev=p.previousMembershipId===null?null:find(s,"membership",p.previousMembershipId);if(p.previousMembershipId!==null&&(!prev||prev.catId!==p.catId||prev.id===old?.id||prev.hospitalId!==h.id))return null;
   if(old&&old.previousMembershipId!==p.previousMembershipId)return null;
   if(!old&&prev&&s.records.membership.some(x=>!x.deletedAt&&x.previousMembershipId===prev.id))return null;
   if(p.benefits.some(b=>!exact(b,["id","name","examinationTypeId","allowedCount"])||!required(b.name)||!(b.examinationTypeId===null||find(s,"examinationType",b.examinationTypeId))||!Number.isSafeInteger(b.allowedCount)||b.allowedCount<1||!(b.id===null||old?.benefits.some(x=>x.id===b.id))))return null;
   const ids=p.benefits.filter(b=>b.id!==null).map(b=>b.id);if(!unique(ids))return null;
   if(old){for(const u of s.records.benefitUse.filter(u=>!u.deletedAt&&u.membershipId===old.id)){
    const next=p.benefits.find(b=>b.id===u.benefitId);
    if(p.catId!==old.catId||p.hospitalId!==old.hospitalId)return null;
    for(const rel of s.records.relation.filter(r=>!r.deletedAt&&r.kind==="benefit_examination"&&r.from.id===u.id)){
     const e=find(s,"examination",rel.to.id);if(!e||!next||next.examinationTypeId&&next.examinationTypeId!==e.examinationTypeId)return null;
    }
   }}
   if(old&&s.records.benefitUse.filter(u=>u.membershipId===old.id).some(u=>!ids.includes(u.benefitId)))return null;
   if(old&&p.benefits.some(b=>b.id&&s.records.benefitUse.filter(u=>!u.deletedAt&&u.membershipId===old.id&&u.benefitId===b.id).length>b.allowedCount))return null;
   const benefits=p.benefits.map(b=>({id:b.id||uuid(),examinationTypeId:b.examinationTypeId,nameSnapshot:b.name.trim(),allowedCount:b.allowedCount}));
   return {...p,hospitalNameSnapshot:hospitalSnapshot(h,old),benefits,body:rich(p.body),attachments:uses(p.body)};
  }
  return null;
 }
 function record(t,fields,old,actor,at){return {...fields,id:old?.id||uuid(),type:t,schemaVersion:1,revision:(old?.revision||0)+1,createdAt:old?.createdAt||at,createdBy:old?.createdBy||actor,updatedAt:at,updatedBy:actor,deletedAt:null,deletedBy:null,tagIds:old?.tagIds||[]}}
 function apply(actor,op,request,fn){
  if(!actorOK(actor))return no("UNAUTHENTICATED");if(typeof op!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(op))return no("VALIDATION_ERROR");
  const signature=JSON.stringify({actor,request});
  if(Object.hasOwn(state.ops,op)){const x=state.ops[op];return x.signature===signature?clone(x.result):no("OPERATION_MISMATCH")}
  const next=clone(state),r=fn(next,now());if(!r.ok&&r.code!=="CONFLICT")return r;
  next.generation++;Object.defineProperty(next.ops,op,{value:{signature,result:r},enumerable:true,writable:true,configurable:true});
  if(fault){fault=false;return no("WRITE_FAILED")}state=next;return clone(r);
 }
 function put(s,t,item,old,actor,at){s.records[t]=s.records[t].filter(x=>x.id!==item.id).concat(item);s.history.push({type:t,recordId:item.id,before:old?clone(old):null,after:clone(item),actor,at})}
 function save(actor,req){
  if(!exact(req,["type","id","revision","operationId","payload"])||!types.includes(req.type)||req.type==="relation"||req.type==="benefitUse"&&req.id===null||!(req.id===null||typeof req.id==="string")||!Number.isSafeInteger(req.revision)||req.revision<0)return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{
   const t=req.type,old=req.id===null?null:find(s,t,req.id);if(req.id!==null&&!old)return no("NOT_FOUND");if(!old&&req.revision!==0)return no("VALIDATION_ERROR");
   const f=fields(s,t,req.payload,old);if(!f)return no("VALIDATION_ERROR");
   if(old&&old.revision!==req.revision){const c={id:uuid(),type:t,recordId:old.id,current:clone(old),draft:clone(req.payload),actor,at};s.conflicts.push(c);return {ok:false,code:"CONFLICT",data:clone(c)}}
   if(t==="benefitUse"&&old)for(const rel of s.records.relation.filter(r=>!r.deletedAt&&r.kind==="benefit_examination"&&r.from.id===old.id)){
    const e=find(s,"examination",rel.to.id);if(!e||e.date.value!==f.usedDate)return no("LINKED_BENEFIT_MISMATCH");
   }
   if(t==="examination"&&old)for(const rel of s.records.relation.filter(r=>!r.deletedAt&&r.kind==="benefit_examination"&&r.to.id===old.id)){
    const u=find(s,"benefitUse",rel.from.id),m=u&&find(s,"membership",u.membershipId),b=m?.benefits.find(b=>b.id===u.benefitId);
    if(!u||!m||!b||m.catId!==f.catId||m.hospitalId!==f.hospitalId||u.usedDate!==f.date.value||b.examinationTypeId&&b.examinationTypeId!==f.examinationTypeId)return no("LINKED_BENEFIT_MISMATCH");
   }
   const item=record(t,f,old,actor,at);put(s,t,item,old,actor,at);return ok(item);
  });
 }
 function appendConcern(actor,{operationId,id,revision,body,occurredAt}){
  if(!bodyOK(body)||(!bodyText(body).trim()&&!uses(body).length)||!(occurredAt===null||date(occurredAt)))return no("VALIDATION_ERROR");
  return apply(actor,operationId,{id,revision,body,occurredAt},(s,at)=>{
   const old=find(s,"concern",id);if(!old)return no("NOT_FOUND");
   if(old.revision!==revision){const c={id:uuid(),type:"concern",recordId:id,current:clone(old),draft:{body,occurredAt},actor,at};s.conflicts.push(c);return {ok:false,code:"CONFLICT",data:c}}
   const item={...old,revision:old.revision+1,updatedAt:at,updatedBy:actor,entries:[...old.entries,{id:uuid(),body:rich(body),occurredAt,createdAt:at,createdBy:actor,updatedAt:at,updatedBy:actor,attachments:uses(body)}]};
   put(s,"concern",item,old,actor,at);return ok(item);
  });
 }
 function editConcernEntry(actor,req){
  if(!exact(req,["operationId","id","revision","entryId","body","occurredAt"])||typeof req.id!=="string"||typeof req.entryId!=="string"||!Number.isSafeInteger(req.revision)||!bodyOK(req.body)||(!bodyText(req.body).trim()&&!uses(req.body).length)||!(req.occurredAt===null||date(req.occurredAt)))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,{editConcernEntry:req},(s,at)=>{
   const old=find(s,"concern",req.id);if(!old)return no("NOT_FOUND");
   const entry=old.entries.find(x=>x.id===req.entryId);if(!entry)return no("NOT_FOUND");
   if(old.revision!==req.revision){const c={id:uuid(),type:"concern",recordId:old.id,current:clone(old),draft:clone(req),actor,at};s.conflicts.push(c);return {ok:false,code:"CONFLICT",data:clone(c)}}
   const edited={...entry,body:rich(req.body),occurredAt:req.occurredAt,attachments:uses(req.body),updatedAt:at,updatedBy:actor};
   const item={...old,revision:old.revision+1,updatedAt:at,updatedBy:actor,entries:old.entries.map(x=>x.id===entry.id?edited:x)};
   put(s,"concern",item,old,actor,at);return ok(item);
  });
 }
 function useBenefits(actor,{operationId,membershipId,benefitIds,usedDate,memo="",expectedRevision=null}){
  if(!unique(benefitIds)||!benefitIds.length||!date(usedDate)||!str(memo)||expectedRevision!==null&&(!Number.isSafeInteger(expectedRevision)||expectedRevision<1))return no("VALIDATION_ERROR");
  return apply(actor,operationId,{membershipId,benefitIds,usedDate,memo,...(expectedRevision===null?{}:{expectedRevision})},(s,at)=>{
   const m=find(s,"membership",membershipId);if(!m)return no("NOT_FOUND");if(expectedRevision!==null&&m.revision!==expectedRevision)return no("STALE_REVISION");
   if(benefitIds.some(id=>!m.benefits.some(b=>b.id===id)))return no("VALIDATION_ERROR");
   if(benefitIds.some(id=>s.records.benefitUse.filter(u=>!u.deletedAt&&u.membershipId===m.id&&u.benefitId===id).length>=m.benefits.find(b=>b.id===id).allowedCount))return no("BENEFIT_LIMIT");
   const rows=benefitIds.map(benefitId=>record("benefitUse",{membershipId,benefitId,usedDate,memo:rich(memo)},null,actor,at));
   for(const r of rows)put(s,"benefitUse",r,null,actor,at);return ok(rows);
  });
 }
 const relationKinds={appointment_visit:["appointment","visit"],visit_examination:["visit","examination"],visit_concern:["visit","concern"],plan_appointment:["examinationPlan","appointment"],plan_examination:["examinationPlan","examination"],benefit_examination:["benefitUse","examination"]};
 const relationRef=x=>exact(x,["type","id","revision"])&&typeof x.id==="string"&&Number.isSafeInteger(x.revision);
 function link(actor,req){
  if(!exact(req,["operationId","kind","from","to"])||!Object.hasOwn(relationKinds,req.kind)||!relationRef(req.from)||!relationRef(req.to)||relationKinds[req.kind][0]!==req.from.type||relationKinds[req.kind][1]!==req.to.type)return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,{link:req},(s,at)=>{
   const resolve=x=>x.type==="visit"?resolveExternal(x.type,x.id):find(s,x.type,x.id),a=resolve(req.from),b=resolve(req.to);if(!a||!b||a.revision!==req.from.revision||b.revision!==req.to.revision)return no("STALE_REVISION");
   const ids=r=>r.cats?r.cats.map(x=>x.catId):r.catId?[r.catId]:r.scope?.mode==="all"?cats.map(c=>c.id):r.scope?.catIds||[];
   if(req.kind==="benefit_examination"){
    const m=find(s,"membership",a.membershipId),benefit=m?.benefits.find(x=>x.id===a.benefitId);
    if(!m||!benefit)return no("DEPENDENCY_MISSING");
    if(m.catId!==b.catId)return no("CAT_MISMATCH");
    if(m.hospitalId!==b.hospitalId)return no("HOSPITAL_MISMATCH");
    if(benefit.examinationTypeId&&benefit.examinationTypeId!==b.examinationTypeId)return no("EXAMINATION_TYPE_MISMATCH");
    if(a.usedDate!==b.date.value)return no("DATE_MISMATCH");
    if(s.records.relation.some(r=>!r.deletedAt&&r.kind===req.kind&&r.from.id===a.id&&r.to.id!==b.id))return no("UNLINK_FIRST");
   }
   const x=ids(a),y=ids(b);if(x.length&&y.length&&!x.some(id=>y.includes(id)))return no("CAT_MISMATCH");
   if(a.hospitalId&&b.hospitalId&&a.hospitalId!==b.hospitalId)return no("HOSPITAL_MISMATCH");
   if(req.kind==="plan_examination"&&a.examinationTypeId!==b.examinationTypeId)return no("EXAMINATION_TYPE_MISMATCH");
   const existing=s.records.relation.filter(r=>!r.deletedAt&&r.kind===req.kind&&r.from.id===a.id);if(existing.some(r=>r.to.id===b.id))return no("DUPLICATE_RELATION");if((req.kind.startsWith("plan_")||req.kind==="appointment_visit")&&existing.length)return no("UNLINK_FIRST");
   const item=record("relation",{kind:req.kind,from:{type:req.from.type,id:a.id},to:{type:req.to.type,id:b.id}},null,actor,at);put(s,"relation",item,null,actor,at);return ok(item)
  })
 }
 function createFromPlan(actor,req){
  if(!exact(req,["operationId","planId","planRevision","type","payload"])||!["appointment","examination"].includes(req.type)||typeof req.planId!=="string"||!Number.isSafeInteger(req.planRevision))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,{createFromPlan:req},(s,at)=>{
   const plan=find(s,"examinationPlan",req.planId);if(!plan||plan.revision!==req.planRevision)return no("STALE_REVISION");
   const t=req.type,kind=t==="appointment"?"plan_appointment":"plan_examination";
   if(s.records.relation.some(x=>!x.deletedAt&&x.kind===kind&&x.from.id===plan.id))return no("UNLINK_FIRST");
   const f=fields(s,t,req.payload,null);if(!f)return no("VALIDATION_ERROR");
   if(!(t==="appointment"?scopeIds(f.scope).includes(plan.catId):f.catId===plan.catId))return no("CAT_MISMATCH");
   if(plan.hospitalId&&f.hospitalId!==plan.hospitalId)return no("HOSPITAL_MISMATCH");
   if(t==="examination"&&f.examinationTypeId!==plan.examinationTypeId)return no("EXAMINATION_TYPE_MISMATCH");
   const item=record(t,f,null,actor,at),rel=record("relation",{kind,from:{type:"examinationPlan",id:plan.id},to:{type:t,id:item.id}},null,actor,at);
   put(s,t,item,null,actor,at);put(s,"relation",rel,null,actor,at);return ok(item);
  })
 }
 function unlink(actor,req){if(!exact(req,["operationId","id","revision"]))return no("VALIDATION_ERROR");return apply(actor,req.operationId,{unlink:req},(s,at)=>{const r=find(s,"relation",req.id);if(!r||r.revision!==req.revision)return no("STALE_REVISION");const item={...r,revision:r.revision+1,deletedAt:at,deletedBy:actor,updatedAt:at,updatedBy:actor};put(s,"relation",item,r,actor,at);return ok(item)})}
 function trashChange(actor,req,restore=false){
  if(!exact(req,["operationId","type","id","revision"])||!["examination","concern","appointment","examinationPlan","calendarEvent","medicine","benefitUse"].includes(req.type)||typeof req.id!=="string"||!Number.isSafeInteger(req.revision))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,{trash:restore,req},(s,at)=>{
   const r=s.records[req.type].find(x=>x.id===req.id);if(!r||r.revision!==req.revision||!!r.deletedAt!==restore)return no("STALE_REVISION");
   if(s.records.relation.some(x=>!x.deletedAt&&(x.from?.type===req.type&&x.from.id===r.id||x.to?.type===req.type&&x.to.id===r.id)))return no("DEPENDENCY_EXISTS");
   if(restore&&((r.catId&&!knownCat(r.catId))||(r.scope?.catIds||[]).some(id=>!knownCat(id))||(r.hospitalId&&!knownHospital(r.hospitalId))||(r.examinationTypeId&&!find(s,"examinationType",r.examinationTypeId))||(r.purposes||[]).some(x=>!find(s,"appointmentPurpose",x.purposeId))))return no("DEPENDENCY_MISSING");
   if(restore&&req.type==="benefitUse"){const membership=find(s,"membership",r.membershipId),benefit=membership?.benefits.find(b=>b.id===r.benefitId);if(!benefit)return no("DEPENDENCY_MISSING");if(s.records.benefitUse.filter(u=>!u.deletedAt&&u.membershipId===r.membershipId&&u.benefitId===r.benefitId).length>=benefit.allowedCount)return no("BENEFIT_LIMIT")}
   const item={...r,revision:r.revision+1,deletedAt:restore?null:at,deletedBy:restore?null:actor,updatedAt:at,updatedBy:actor};put(s,req.type,item,r,actor,at);return ok(item)
  })
 }
 function moveRecord(actor,req){
  if(!exact(req,["operationId","type","id","revision","direction"])||req.type!=="medicine"||![-1,1].includes(req.direction)||!Number.isSafeInteger(req.revision))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{
   const rows=s.records.medicine.filter(r=>!r.deletedAt).sort((a,b)=>a.rank-b.rank||a.id.localeCompare(b.id)),i=rows.findIndex(r=>r.id===req.id),j=i+req.direction;
   if(i<0)return no("NOT_FOUND");if(rows[i].revision!==req.revision)return no("STALE_REVISION");if(j<0||j>=rows.length)return no("VALIDATION_ERROR");
   [rows[i],rows[j]]=[rows[j],rows[i]];rows.forEach((r,rank)=>{if(r.rank!==rank)put(s,"medicine",{...r,rank,revision:r.revision+1,updatedAt:at,updatedBy:actor},r,actor,at)});return ok({id:req.id});
  })
 }
 function list(t){return clone((state.records[t]||[]).filter(x=>!x.deletedAt))}
 function remaining(id){const m=find(state,"membership",id);if(!m)return [];return m.benefits.map(b=>({...clone(b),usedCount:list("benefitUse").filter(x=>x.membershipId===id&&x.benefitId===b.id).length,remaining:b.allowedCount-list("benefitUse").filter(x=>x.membershipId===id&&x.benefitId===b.id).length}))}
 function calendar(month,selected=[]){
  if(typeof month!=="string"||!date(month+"-01")||!unique(selected)||selected.some(x=>!knownCat(x)))return [];
  const rows=[...list("appointment").map(x=>({id:x.id,type:x.type,date:x.scheduled.date,time:x.scheduled.time,title:x.purposeText||x.purposes.map(p=>p.nameSnapshot).join("・")||x.hospitalNameSnapshot,catIds:scopeIds(x.scope)})),...list("examination").filter(x=>x.date.precision==="day"&&date(x.date.value)).map(x=>({id:x.id,type:x.type,date:x.date.value,time:null,title:x.title||x.typeNameSnapshot,catIds:[x.catId]})),...list("calendarEvent").map(x=>({id:x.id,type:x.type,date:x.eventDate,time:x.time,title:x.title,catIds:scopeIds(x.scope)})),...list("examinationPlan").filter(x=>x.plannedDate.precision==="day").map(x=>({id:x.id,type:x.type,date:x.plannedDate.value,time:null,title:x.title||x.typeNameSnapshot,catIds:[x.catId]})),...list("membership").filter(x=>x.expiryDate?.precision==="day").map(x=>({id:x.id,type:x.type,date:x.expiryDate.value,time:null,title:(x.courseName||"会員")+" 期限",catIds:[x.catId]}))];
  return rows.filter(x=>x.date.startsWith(month)&&(!selected.length||x.catIds.some(id=>selected.includes(id)))).sort((a,b)=>(a.date+(a.time||"")).localeCompare(b.date+(b.time||"")));
 }
 function search(t,q){return list(t).filter(x=>norm(q).trim().split(/\s+/).filter(Boolean).every(w=>norm([x.name,x.title,x.typeNameSnapshot,x.hospitalNameSnapshot,x.purposeText,x.courseName,text(x.body),text(x.memo),...(x.entries||[]).map(e=>text(e.body))].join(" ")).includes(w)))}
 return {mode:"SYNTHETIC_ONLY",save,link,unlink,createFromPlan,trashChange,moveRecord,appendConcern,editConcernEntry,useBenefits,list,remaining,calendar,search,text,statuses,snapshot:()=>clone(state),failNext:()=>{fault=true}};
}
const fixtureCats=[{id:"cat-a",name:"ソラ",color:"#6b8975"},{id:"cat-b",name:"スミ",color:"#8794b2"},{id:"cat-c",name:"ムギ",color:"#ba865c"}];
const fixtureHospitals=[{id:"hospital-a",name:"サンプル動物病院",primaryDoctorName:"サンプル先生"},{id:"hospital-b",name:"架空クリニック",primaryDoctorName:null}];
function seedMedical(api){
 const A="fixture-admin";let n=0;const add=(type,payload)=>{const r=api.save(A,{type,id:null,revision:0,operationId:"seed-"+ ++n,payload});if(!r.ok)throw Error(r.code);return r.data};
 const sc={mode:"selected",catIds:["cat-a"]},pd=(value,precision="day")=>({value,precision,estimated:false});
 const e=add("examinationType",{name:"血液検査",memo:"架空の検査種類"}),p=add("appointmentPurpose",{name:"定期診察",memo:""});add("medicine",{name:"サンプル薬",memo:"薬名マスタのみ"});
 add("examination",{catId:"cat-a",date:"2026-12-01",hospitalId:"hospital-a",examinationTypeId:e.id,title:"定期検査（架空）",body:"結果のメモ（架空）"});
 add("concern",{scope:sc,title:"食事の様子",body:"架空の観察メモ",status:"observing",statusReason:"",lineSent:false});
 add("appointment",{scope:{mode:"selected",catIds:["cat-a","cat-c"]},hospitalId:"hospital-a",date:"2026-12-28",time:"14:05",doctor:{kind:"primary",name:""},purposeIds:[p.id],purposeText:"",body:"架空の予約"});
 add("examinationPlan",{catId:"cat-c",hospitalId:null,examinationTypeId:e.id,plannedDate:pd("2027-01","month"),title:"次回検査",body:""});
 add("membership",{catId:"cat-a",hospitalId:"hospital-a",courseName:"サンプル会員",joinedDate:pd("2026-01-01"),renewalDate:null,expiryDate:pd("2026-12-31"),feeYen:null,membershipNo:"",previousMembershipId:null,benefits:[{id:null,name:"血液検査",examinationTypeId:e.id,allowedCount:2},{id:null,name:"診察特典",examinationTypeId:null,allowedCount:1}],body:""});
 add("calendarEvent",{scope:{mode:"none",catIds:[]},title:"自由予定（架空）",eventDate:"2026-12-25",time:null,body:""});
 return {e,p};
}

return {createMedical,fixtureCats,fixtureHospitals,seedMedical};
})();

// src/p05/notes.mjs
const M11=(()=>{
// P05 synthetic notes, classification and personal settings. No real auth or storage.
function createNotes({uuid=()=>crypto.randomUUID(),now=()=>new Date().toISOString(),catIds=["cat-a","cat-b","cat-c"],hospitalIds=["hospital-a"],sharedRefs=[],richCodec=null,initialState=null,recordCounts=null}={}){
 const clone=x=>JSON.parse(JSON.stringify(x)),ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code});
 const actors=["fixture-admin","fixture-member"],validActor=a=>actors.includes(a);
 const obj=x=>x&&typeof x==="object"&&!Array.isArray(x),exact=(x,k)=>obj(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
 const str=(x,max=50000)=>typeof x==="string"&&x.length<=max,name=x=>str(x,200)&&!!x.trim();
 const unique=x=>Array.isArray(x)&&new Set(x).size===x.length;
 const sourceDate=x=>x===null||typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
 const sourceOK=x=>exact(x,["path","sourceHash","start","end","originalTitle","createdAt","updatedAt","fileModifiedAt"])&&str(x.path,1024)&&!!x.path&&!/[\u0000-\u001f\u007f\\:%?#]/.test(x.path)&&x.path.split("/").every(p=>p&&p!=="."&&p!=="..")&&(x.path.toLowerCase().endsWith(".md")||x.start===0&&x.end===0)&&typeof x.sourceHash==="string"&&/^[a-f0-9]{64}$/.test(x.sourceHash)&&Number.isSafeInteger(x.start)&&x.start>=0&&Number.isSafeInteger(x.end)&&x.end>=x.start&&str(x.originalTitle,1024)&&!!x.originalTitle&&!/[\u0000-\u001f\u007f]/.test(x.originalTitle)&&sourceDate(x.createdAt)&&sourceDate(x.updatedAt)&&sourceDate(x.fileModifiedAt)&&(x.createdAt===null||x.updatedAt===null||x.createdAt<=x.updatedAt);
 const richInput=v=>!!richCodec&&richCodec.validate(v);
 const bodyOK=v=>typeof v==="string"&&v.length<=50000||richInput(v);
 const bodyText=v=>typeof v==="string"?v:richCodec?.plain(v.value)??"";
 const uses=v=>richInput(v)?clone(v.attachments):[];
 const rich=s=>richInput(s)?clone(s.value):({editorSchemaVersion:1,doc:{type:"doc",content:s.split("\n").map(t=>({type:"paragraph",content:t?[{type:"text",text:t}]:[]}))}});
 const text=r=>r?.doc&&richCodec?richCodec.plain(r):r?.doc?.content?.map(p=>(p.content||[]).map(x=>x.text||"").join("")).join("\n")||"";
 const norm=s=>String(s??"").normalize("NFKC").toLowerCase();
 const scope=x=>exact(x,["mode","catIds"])&&unique(x.catIds)&&x.catIds.every(id=>catIds.includes(id))&&(x.mode==="selected"?x.catIds.length>0:["all","none"].includes(x.mode)&&x.catIds.length===0);
 const features=["home","concerns","add","calendar","menu","visits","examinations","notes","appointments","membership","medicine","hospitals","search"];
 const homeKeys=["cats","appointments","concerns","booking","shortcuts","membership","recent"];
 const shortcutKeys=["visits","examinations","notes","membership","medicine","appointments","concerns","calendar","hospitals","plans","events"];
 const profileKeys=["basics","chart","photos","previous","next","concerns","shortcuts","recent","materials"];
 const defaultSettings=()=>({revision:1,bottomNav:["home","concerns","add","calendar","menu"],homeSections:homeKeys.map((key,rank)=>({key,visible:rank<5,rank})),profileSections:profileKeys.map((key,rank)=>({key,visible:true,rank})),recordFormats:{visit:"full",examination:"material"},startMode:"home",lastRoute:"home",appearance:{theme:"natural_simple",colorMode:"system",fontSize:"standard",bodyFontSize:"standard",density:"standard",thumbnailSize:"standard",dateFormat:"slash",weekday:true,relativeDate:true},favorites:[],notePins:[],searchHistory:[],savedSearches:[]});
 let state=initialState?clone(initialState):{generation:0,records:{folder:[],tag:[],template:[],note:[],tagAssignment:[]},settings:Object.fromEntries(actors.map(a=>[a,defaultSettings()])),history:[],conflicts:[],ops:{}},fault=false;
 if(!Object.hasOwn(state.records,"tagAssignment"))state.records.tagAssignment=[];
 const active=(s,t,id)=>s.records[t]?.find(r=>r.id===id&&!r.deletedAt);
 const refs=(s,target)=>exact(target,["type","id"])&&(target.type==="note"?!!active(s,"note",target.id):sharedRefs.some(x=>x.type===target.type&&x.id===target.id));
 const same=(a,b)=>a.type===b.type&&a.id===b.id;
 function apply(actor,op,request,fn){
  if(!validActor(actor))return no("UNAUTHENTICATED");
  if(typeof op!=="string"||!/^[a-zA-Z0-9_-]{1,100}$/.test(op))return no("VALIDATION_ERROR");
  const signature=JSON.stringify({actor,request});
  if(Object.hasOwn(state.ops,op)){const old=state.ops[op];return old.signature===signature?clone(old.result):no("OPERATION_MISMATCH")}
  const next=clone(state),r=fn(next,now());if(!r.ok&&r.code!=="CONFLICT")return r;
  next.generation++;Object.defineProperty(next.ops,op,{value:{signature,result:r},enumerable:true,writable:true,configurable:true});
  if(fault){fault=false;return no("WRITE_FAILED")}state=next;return clone(r);
 }
 function put(s,t,item,old,actor,at){s.records[t]=s.records[t].filter(r=>r.id!==item.id).concat(item);s.history.push({type:t,recordId:item.id,before:old?clone(old):null,after:clone(item),actor,at})}
 function update(s,t,old,fields,actor,at){const item={...old,...fields,revision:old.revision+1,updatedAt:at,updatedBy:actor};put(s,t,item,old,actor,at);return item}
 function fields(s,t,p,old){
  if(t==="folder"){
   if(!exact(p,["name","parentId"])||!name(p.name)||!(p.parentId===null||active(s,"folder",p.parentId)))return null;
   let id=p.parentId;const seen=new Set();while(id!==null){if(id===old?.id||seen.has(id))return null;seen.add(id);const x=active(s,"folder",id);if(!x)return null;id=x.parentId}
   return {name:p.name.trim(),parentId:p.parentId,rank:old?.rank??s.records.folder.length};
  }
  if(t==="tag"){
   if(!exact(p,["name","color"])||!name(p.name)||!(p.color===null||typeof p.color==="string"&&/^#[0-9a-fA-F]{6}$/.test(p.color)))return null;
   return {name:p.name.trim(),color:p.color,rank:old?.rank??s.records.tag.length};
  }
  if(t==="template"){
   if(!exact(p,["name","body"])||!name(p.name)||!bodyOK(p.body))return null;
   return {name:p.name.trim(),body:rich(p.body),attachments:uses(p.body),rank:old?.rank??s.records.template.length};
  }
  if(t==="note"){
   if(!(exact(p,["title","scope","hospitalId","folderId","tagIds","body"])||!old&&exact(p,["title","scope","hospitalId","folderId","tagIds","body","importSource"])&&sourceOK(p.importSource))||!str(p.title,200)||!bodyOK(p.body)||!scope(p.scope)||!(p.hospitalId===null||hospitalIds.includes(p.hospitalId))||!(p.folderId===null||active(s,"folder",p.folderId))||!unique(p.tagIds)||p.tagIds.some(id=>!active(s,"tag",id)))return null;
   // Draft can be title-only or body-only. Empty note creation is a provisional rule.
   if(!p.title.trim()&&!bodyText(p.body).trim()&&!uses(p.body).length)return null;
   return {...clone(p),...(old?.importSource?{importSource:clone(old.importSource)}:{}),body:rich(p.body),attachments:uses(p.body),rank:old?.rank??recordCounts?.note??s.records.note.length};
  }
  return null;
 }
 function save(actor,req){
  if(!exact(req,["type","id","revision","operationId","payload"])||!Object.hasOwn(state.records,req.type)||!(req.id===null||typeof req.id==="string")||!Number.isSafeInteger(req.revision)||req.revision<0)return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{
   const t=req.type,old=req.id===null?null:active(s,t,req.id);if(req.id!==null&&!old)return no("NOT_FOUND");if(!old&&req.revision!==0)return no("VALIDATION_ERROR");
   const f=fields(s,t,req.payload,old);if(!f)return no("VALIDATION_ERROR");
   if(old&&old.revision!==req.revision){const c={id:uuid(),type:t,recordId:old.id,current:clone(old),draft:clone(req.payload),actor,at};s.conflicts.push(c);return {ok:false,code:"CONFLICT",data:c}}
   const item={...f,id:old?.id||uuid(),type:t,schemaVersion:1,revision:(old?.revision||0)+1,createdAt:old?.createdAt||at,createdBy:old?.createdBy||actor,updatedAt:at,updatedBy:actor,deletedAt:null,deletedBy:null};put(s,t,item,old,actor,at);return ok(item);
  });
 }
 function removeFolder(actor,req){
  if(!exact(req,["operationId","id","revision"]))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{
   const f=active(s,"folder",req.id);if(!f)return no("NOT_FOUND");if(f.revision!==req.revision)return no("STALE_REVISION");
   // Provisional: child folders move to the removed folder's parent, direct notes to unclassified.
   for(const child of [...s.records.folder].filter(x=>!x.deletedAt&&x.parentId===f.id))update(s,"folder",child,{parentId:f.parentId},actor,at);
   for(const n of [...s.records.note].filter(x=>!x.deletedAt&&x.folderId===f.id))update(s,"note",n,{folderId:null},actor,at);
   update(s,"folder",f,{deletedAt:at,deletedBy:actor},actor,at);return ok({id:f.id});
  });
 }
 function tagAssignment(actor,target){if(!validActor(actor))return no("UNAUTHENTICATED");return ok(clone(state.records.tagAssignment.find(r=>same(r.target,target))||null))}
 function setRecordTags(actor,req){
  if(!exact(req,["operationId","revision","target","tagIds"])||!Number.isSafeInteger(req.revision)||req.revision<0||!unique(req.tagIds)||!req.target||req.target.type==="note"||!refs(state,req.target))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{
   if(req.tagIds.some(id=>!active(s,"tag",id)))return no("VALIDATION_ERROR");
   const old=s.records.tagAssignment.find(r=>same(r.target,req.target));
   if(req.revision!==(old?.revision??0))return no("STALE_REVISION");
   const item=old?{...old,tagIds:clone(req.tagIds),revision:old.revision+1,updatedAt:at,updatedBy:actor}:{id:uuid(),type:"tagAssignment",schemaVersion:1,target:clone(req.target),tagIds:clone(req.tagIds),revision:1,createdAt:at,createdBy:actor,updatedAt:at,updatedBy:actor,deletedAt:null,deletedBy:null};
   put(s,"tagAssignment",item,old,actor,at);return ok(item);
  })
 }
 function mergeTags(actor,req){
  if(!exact(req,["operationId","sourceId","targetId","sourceRevision","targetRevision"])||req.sourceId===req.targetId)return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{
   const from=active(s,"tag",req.sourceId),to=active(s,"tag",req.targetId);if(!from||!to)return no("NOT_FOUND");if(from.revision!==req.sourceRevision||to.revision!==req.targetRevision)return no("STALE_REVISION");
   if(s.records.tagAssignment.some(x=>x.tagIds.includes(from.id)&&!refs(s,x.target))||s.records.note.some(x=>x.deletedAt&&x.tagIds.includes(from.id)))return no("DEPENDENCY_EXISTS");
   for(const x of s.records.tagAssignment.filter(x=>x.tagIds.includes(from.id)))update(s,"tagAssignment",x,{tagIds:[...new Set(x.tagIds.map(id=>id===from.id?to.id:id))]},actor,at);
   for(const n of [...s.records.note].filter(x=>!x.deletedAt&&x.tagIds.includes(from.id)))update(s,"note",n,{tagIds:[...new Set(n.tagIds.map(id=>id===from.id?to.id:id))]},actor,at);
   for(const p of Object.values(s.settings)){for(const q of p.savedSearches||[])q.filters.tagIds=[...new Set(q.filters.tagIds.map(id=>id===from.id?to.id:id))];p.revision++}update(s,"tag",from,{deletedAt:at,deletedBy:actor},actor,at);return ok({id:to.id});
  });
 }
 function duplicate(actor,req){
  if(!exact(req,["operationId","id","revision"]))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{const n=active(s,"note",req.id);if(!n)return no("NOT_FOUND");if(n.revision!==req.revision)return no("STALE_REVISION");const item={...clone(n),id:uuid(),revision:1,createdAt:at,updatedAt:at,createdBy:actor,updatedBy:actor,rank:s.records.note.length};put(s,"note",item,null,actor,at);return ok(item)});
 }
 function trashChange(actor,req,restore=false){
  if(!exact(req,["operationId","id","revision"])||typeof req.id!=="string"||!Number.isSafeInteger(req.revision))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,{trash:restore,req},(s,at)=>{
   const r=s.records.note.find(x=>x.id===req.id);if(!r||r.revision!==req.revision||!!r.deletedAt!==restore)return no("STALE_REVISION");
   if(restore&&((r.folderId&&!active(s,"folder",r.folderId))||r.tagIds.some(id=>!active(s,"tag",id))||(r.scope.catIds||[]).some(id=>!catIds.includes(id))||(r.hospitalId&&!hospitalIds.includes(r.hospitalId))))return no("DEPENDENCY_MISSING");
   const item={...r,revision:r.revision+1,deletedAt:restore?null:at,deletedBy:restore?null:actor,updatedAt:at,updatedBy:actor};put(s,"note",item,r,actor,at);return ok(item)
  })
 }
 function list(actor,type){return validActor(actor)&&Object.hasOwn(state.records,type)?ok(clone(state.records[type].filter(x=>!x.deletedAt))):no("FORBIDDEN")}
 function settings(actor){return validActor(actor)?ok(clone(state.settings[actor])):no("UNAUTHENTICATED")}
 function changeSettings(actor,req){
  if(!exact(req,["operationId","revision","patch"])||!obj(req.patch))return no("VALIDATION_ERROR");
  const allowed=["bottomNav","homeSections","homeShortcuts","profileSections","recordFormats","startMode","lastRoute","appearance","savedSearches","userProfile"];
  if(Object.keys(req.patch).some(k=>!allowed.includes(k)))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s)=>{
   const old=s.settings[actor];if(req.revision!==old.revision)return no("STALE_REVISION");
   const p=req.patch;
   if(Object.hasOwn(p,"bottomNav")&&(!unique(p.bottomNav)||p.bottomNav.length!==5||p.bottomNav[0]!=="home"||p.bottomNav[4]!=="menu"||p.bottomNav.some(k=>!features.includes(k))))return no("VALIDATION_ERROR");
   if(Object.hasOwn(p,"homeSections")&&(!Array.isArray(p.homeSections)||p.homeSections.length!==homeKeys.length||!unique(p.homeSections.map(x=>x?.key))||!unique(p.homeSections.map(x=>x?.rank))||p.homeSections.some(x=>!exact(x,["key","visible","rank"])||!homeKeys.includes(x.key)||typeof x.visible!=="boolean"||!Number.isInteger(x.rank)||x.rank<0||x.rank>=homeKeys.length)))return no("VALIDATION_ERROR");
   if(Object.hasOwn(p,"homeShortcuts")&&(!Array.isArray(p.homeShortcuts)||p.homeShortcuts.length>shortcutKeys.length||!unique(p.homeShortcuts)||p.homeShortcuts.some(k=>!shortcutKeys.includes(k))))return no("VALIDATION_ERROR");
   if(Object.hasOwn(p,"profileSections")&&(!Array.isArray(p.profileSections)||p.profileSections.length!==profileKeys.length||!unique(p.profileSections.map(x=>x?.key))||!unique(p.profileSections.map(x=>x?.rank))||p.profileSections.some(x=>!exact(x,["key","visible","rank"])||!profileKeys.includes(x.key)||typeof x.visible!=="boolean"||!Number.isInteger(x.rank)||x.rank<0||x.rank>=profileKeys.length)))return no("VALIDATION_ERROR");
   if(Object.hasOwn(p,"recordFormats")&&(!exact(p.recordFormats,["visit","examination"])||!["full","list","card"].includes(p.recordFormats.visit)||!["material","list","full"].includes(p.recordFormats.examination)))return no("VALIDATION_ERROR");
   if(Object.hasOwn(p,"startMode")&&!["home","resume"].includes(p.startMode)||Object.hasOwn(p,"lastRoute")&&!features.includes(p.lastRoute))return no("VALIDATION_ERROR");
   if(Object.hasOwn(p,"userProfile")){
    const u=p.userProfile;
    if(!exact(u,u?.kind==="photo"?["displayName","kind","emoji","attachmentId"]:["displayName","kind","emoji"])||!str(u.displayName,40)||!u.displayName.trim()||/[\x00-\x1f\x7f]/.test(u.displayName)||!["none","emoji","photo"].includes(u.kind)||!str(u.emoji,32)||/[\x00-\x1f\x7f]/.test(u.emoji))return no("VALIDATION_ERROR");
    if(u.kind==="photo"?u.emoji!==""||typeof u.attachmentId!=="string"||!u.attachmentId.startsWith("local-")||!richCodec?.isImage(u.attachmentId):Object.hasOwn(u,"attachmentId")||u.kind==="none"&&u.emoji!==""||u.kind==="emoji"&&(!u.emoji.trim()||Array.from(u.emoji).length>12))return no("VALIDATION_ERROR");
   }
   if(Object.hasOwn(p,"appearance")){
    const a=p.appearance;if(!obj(a)||Object.keys(a).some(k=>!Object.hasOwn(old.appearance,k)))return no("VALIDATION_ERROR");
    const enums={theme:["natural_simple","natural","simple","dark"],colorMode:["system","light","dark"],fontSize:["small","standard","large"],bodyFontSize:["small","standard","large"],density:["compact","standard","comfortable"],thumbnailSize:["small","standard","large"],dateFormat:["slash","hyphen","japanese"]};
    for(const [k,v] of Object.entries(a))if(enums[k]?!enums[k].includes(v):typeof v!=="boolean")return no("VALIDATION_ERROR");
   }
   if(Object.hasOwn(p,"savedSearches")){
    const a=p.savedSearches,keys=["hospitalId","from","to","type","tagIds"];
    if(!Array.isArray(a)||a.length>30||!unique(a.map(x=>x?.id))||a.some(x=>!exact(x,["id","name","keywords","catIds","filters"])||!name(x.id)||!name(x.name)||!str(x.keywords,1000)||!unique(x.catIds)||x.catIds.some(id=>!catIds.includes(id))||!exact(x.filters,keys)||!str(x.filters.hospitalId,100)||x.filters.hospitalId&&!hospitalIds.includes(x.filters.hospitalId)||!str(x.filters.type,100)||!unique(x.filters.tagIds)||x.filters.tagIds.some(id=>!active(s,"tag",id))||!["from","to"].every(k=>x.filters[k]===""||typeof x.filters[k]==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x.filters[k])&&Number.isFinite(Date.parse(x.filters[k]+"T00:00:00Z"))&&new Date(x.filters[k]+"T00:00:00Z").toISOString().slice(0,10)===x.filters[k])||x.filters.from&&x.filters.to&&x.filters.from>x.filters.to))return no("VALIDATION_ERROR");
   }
   const next={...old,...clone(p),appearance:{...old.appearance,...p.appearance},revision:old.revision+1};s.settings[actor]=next;return ok(next);
  });
 }
 function mark(actor,req){
  if(!exact(req,["operationId","revision","kind","target","enabled"])||!["favorite","pin"].includes(req.kind)||typeof req.enabled!=="boolean")return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{
   const old=s.settings[actor];if(req.revision!==old.revision)return no("STALE_REVISION");if(!refs(s,req.target)||req.kind==="pin"&&req.target.type!=="note")return no("VALIDATION_ERROR");
   const next=clone(old);
   if(req.kind==="favorite"){next.favorites=next.favorites.filter(x=>!same(x.target,req.target));if(req.enabled)next.favorites.push({target:clone(req.target),rank:next.favorites.length,addedAt:at});next.favorites.forEach((x,i)=>x.rank=i)}
   else {next.notePins=next.notePins.filter(x=>x.noteId!==req.target.id);if(req.enabled)next.notePins.push({noteId:req.target.id,rank:next.notePins.length});next.notePins.forEach((x,i)=>x.rank=i)}
   next.revision++;s.settings[actor]=next;return ok(next);
  });
 }
 function moveRecord(actor,req){
 if(!exact(req,["operationId","revision","type","id","direction"])||!["folder","note","tag","template"].includes(req.type)||![-1,1].includes(req.direction))return no("VALIDATION_ERROR");
 return apply(actor,req.operationId,req,(s,at)=>{const r=active(s,req.type,req.id);if(!r)return no("NOT_FOUND");if(r.revision!==req.revision)return no("STALE_REVISION");const a=s.records[req.type].filter(x=>!x.deletedAt&&(req.type!=="folder"||x.parentId===r.parentId)).sort((a,b)=>a.rank-b.rank||a.id.localeCompare(b.id)),i=a.findIndex(x=>x.id===r.id),j=i+req.direction;if(j<0||j>=a.length)return no("VALIDATION_ERROR");[a[i],a[j]]=[a[j],a[i]];a.forEach((x,k)=>{if(x.rank!==k)update(s,req.type,x,{rank:k},actor,at)});return ok({id:r.id})})}
 function removeTag(actor,req){if(!exact(req,["operationId","id","revision"]))return no("VALIDATION_ERROR");return apply(actor,req.operationId,req,(s,at)=>{const r=active(s,"tag",req.id);if(!r)return no("NOT_FOUND");if(r.revision!==req.revision)return no("STALE_REVISION");if(s.records.note.some(n=>n.deletedAt&&n.tagIds.includes(r.id))||s.records.tagAssignment.some(x=>x.tagIds.includes(r.id)&&!refs(s,x.target)))return no("DEPENDENCY_EXISTS");for(const x of s.records.tagAssignment.filter(x=>x.tagIds.includes(r.id)))update(s,"tagAssignment",x,{tagIds:x.tagIds.filter(id=>id!==r.id)},actor,at);for(const n of s.records.note.filter(x=>!x.deletedAt&&x.tagIds.includes(r.id)))update(s,"note",n,{tagIds:n.tagIds.filter(id=>id!==r.id)},actor,at);for(const p of Object.values(s.settings)){for(const q of p.savedSearches||[])q.filters.tagIds=q.filters.tagIds.filter(id=>id!==r.id);p.revision++}update(s,"tag",r,{deletedAt:at,deletedBy:actor},actor,at);return ok({id:r.id})})}
 function removeTemplate(actor,req){if(!exact(req,["operationId","id","revision"]))return no("VALIDATION_ERROR");return apply(actor,req.operationId,req,(s,at)=>{const r=active(s,"template",req.id);if(!r)return no("NOT_FOUND");if(r.revision!==req.revision)return no("STALE_REVISION");update(s,"template",r,{deletedAt:at,deletedBy:actor},actor,at);return ok({id:r.id})})}
 function moveFavorite(actor,req){if(!exact(req,["operationId","revision","target","direction"])||![-1,1].includes(req.direction))return no("VALIDATION_ERROR");return apply(actor,req.operationId,req,s=>{const p=s.settings[actor];if(req.revision!==p.revision)return no("STALE_REVISION");if(!refs(s,req.target))return no("NOT_FOUND");const a=p.favorites,i=a.findIndex(x=>same(x.target,req.target)),j=i+req.direction;if(i<0||j<0||j>=a.length)return no("VALIDATION_ERROR");[a[i],a[j]]=[a[j],a[i]];a.forEach((x,k)=>x.rank=k);p.revision++;return ok(p)})}
 function query(actor,{keywords="",folderId,tagIds=[],catFilter=[],tagMode="all",sort="recent"}={}){
  if(!validActor(actor))return no("UNAUTHENTICATED");
  if(!str(keywords,1000)||!unique(tagIds)||!unique(catFilter)||tagIds.some(x=>!active(state,"tag",x))||catFilter.some(x=>!catIds.includes(x))||!["all","any"].includes(tagMode)||!["recent","manual"].includes(sort)||!(folderId===undefined||folderId===null||active(state,"folder",folderId)))return no("VALIDATION_ERROR");
  const pins=state.settings[actor].notePins.map(x=>x.noteId);
  const rows=state.records.note.filter(n=>!n.deletedAt&&(folderId===undefined||n.folderId===folderId)&&(!tagIds.length||(tagMode==="all"?tagIds.every(x=>n.tagIds.includes(x)):tagIds.some(x=>n.tagIds.includes(x))))&&(!catFilter.length||n.scope.mode==="all"||n.scope.mode==="selected"&&catFilter.some(x=>n.scope.catIds.includes(x)))&&norm(keywords).trim().split(/\s+/).filter(Boolean).every(w=>norm([n.title,text(n.body),...n.tagIds.map(id=>active(state,"tag",id)?.name||"")].join(" ")).includes(w)));
  return ok(clone(rows.sort((a,b)=>Number(pins.includes(b.id))-Number(pins.includes(a.id))||(pins.includes(a.id)&&pins.includes(b.id)?pins.indexOf(a.id)-pins.indexOf(b.id):0)||(sort==="manual"?a.rank-b.rank:b.updatedAt.localeCompare(a.updatedAt))||a.rank-b.rank)));
 }
 function rememberSearch(actor,req){
  if(!exact(req,["operationId","revision","keywords"])||!str(req.keywords,1000)||!req.keywords.trim())return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{const x=s.settings[actor];if(x.revision!==req.revision)return no("STALE_REVISION");x.searchHistory=[{keywords:req.keywords,filters:{},usedAt:at},...x.searchHistory.filter(y=>norm(y.keywords)!==norm(req.keywords))].slice(0,30);x.revision++;return ok(x)});
 }
 return {mode:"SYNTHETIC_ONLY",save,trashChange,list,removeFolder,mergeTags,duplicate,settings,changeSettings,mark,moveFavorite,moveRecord,removeTag,removeTemplate,tagAssignment,setRecordTags,query,rememberSearch,text,snapshot:()=>clone(state),failNext:()=>{fault=true}};
}

return {createNotes};
})();

// src/p08/notifications.mjs
const M12=(()=>{
function createNotifications({members=["fixture-admin","fixture-member"],now=()=>Date.now(),initialState=null}={}){
 const kinds={appointment:true,examination_plan:true,membership_expiry:true,unused_benefit:true,concern:false,other_update:true,anniversary:false,backup_success:false,backup_failure:true,storage_warning:true};
 const summaries={appointment:"通院予約があります",examination_plan:"検査予定があります",membership_expiry:"会員期限のお知らせ",unused_benefit:"未利用特典のお知らせ",concern:"気になることを確認してください",other_update:"共有記録が更新されました",anniversary:"記念日のお知らせ",backup_success:"バックアップが完了しました",backup_failure:"バックアップに失敗しました",storage_warning:"保存容量のお知らせ"};
 const timed=new Set(["appointment","examination_plan","membership_expiry","unused_benefit","concern","anniversary"]);
 const clone=x=>JSON.parse(JSON.stringify(x)),ok=data=>({ok:true,data}),fail=code=>({ok:false,code}),valid=id=>typeof id==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(id),has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 if(!Array.isArray(members)||members.some(m=>!valid(m))||new Set(members).size!==members.length)throw Error("INVALID_MEMBERS");
 const defaults=()=>Object.fromEntries(Object.entries(kinds).map(([k,on])=>[k,{app:on,push:false,leadMinutes:0}]));
 const settings=new Map(members.map(m=>[m,defaults()])),inbox=new Map(members.map(m=>[m,new Map()]));let sequence=0,generation=0;
 const snapshot=()=>({generation,sequence,settings:Object.fromEntries([...settings].map(([u,s])=>[u,clone(s)])),inbox:Object.fromEntries([...inbox].map(([u,m])=>[u,clone([...m.values()])]))});
 if(initialState){
  const s=initialState,keys=x=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===members.length&&members.every(m=>has(x,m));
  if(!Number.isSafeInteger(s.generation)||s.generation<0||!Number.isSafeInteger(s.sequence)||s.sequence<0||!keys(s.settings)||!keys(s.inbox))throw Error("INTEGRITY_ERROR");
  const ids=new Set();
  for(const user of members){
   const prefs=s.settings[user],rows=s.inbox[user];
   if(!prefs||Object.keys(prefs).length!==Object.keys(kinds).length||!Object.keys(kinds).every(k=>has(prefs,k))||!setMany(user,prefs).ok||!Array.isArray(rows))throw Error("INTEGRITY_ERROR");
   for(const n of rows){
    if(!n||n.userId!==user||!has(kinds,n.kind)||typeof n.dedupeKey!=="string"||!n.dedupeKey.startsWith(n.kind+":")||!valid(n.dedupeKey.slice(n.kind.length+1))||!/^notification-[1-9][0-9]*$/.test(n.id)||Number(n.id.slice(13))>s.sequence||ids.has(n.id)||inbox.get(user).has(n.dedupeKey)||!Number.isFinite(Date.parse(n.createdAt))||!Number.isFinite(Date.parse(n.scheduledAt))||n.readAt!==null&&!Number.isFinite(Date.parse(n.readAt))||!["available","disabled"].includes(n.delivery?.appState)||!["not_connected","disabled"].includes(n.delivery?.pushState)||n.summary!==summaries[n.kind]||n.target!==null&&(!valid(n.target?.id)||!valid(n.target?.type)))throw Error("INTEGRITY_ERROR");
    ids.add(n.id);inbox.get(user).set(n.dedupeKey,clone(n))
   }
  }
  sequence=s.sequence;generation=s.generation;
 }
 function getSettings(user){return settings.has(user)?ok(clone(settings.get(user))):fail("FORBIDDEN")}
 function set(user,kind,patch){if(!settings.has(user))return fail("FORBIDDEN");if(!has(kinds,kind)||!patch||typeof patch!=="object"||Array.isArray(patch)||Object.keys(patch).some(k=>!["app","push","leadMinutes"].includes(k)))return fail("INVALID_SETTING");
 const next={...settings.get(user)[kind],...patch};if(typeof next.app!=="boolean"||typeof next.push!=="boolean"||!Number.isInteger(next.leadMinutes)||next.leadMinutes<0||next.leadMinutes>525600||(!timed.has(kind)&&next.leadMinutes!==0))return fail("INVALID_SETTING");if(JSON.stringify(settings.get(user)[kind])!==JSON.stringify(next)){settings.get(user)[kind]=next;generation++}return ok(clone(next))}
 function setMany(user,patches){if(!settings.has(user))return fail("FORBIDDEN");if(!patches||typeof patches!=="object"||Array.isArray(patches)||Object.keys(patches).some(k=>!has(kinds,k)))return fail("INVALID_SETTING");const before=clone(settings.get(user)),g=generation;for(const [k,p] of Object.entries(patches)){const r=set(user,k,p);if(!r.ok){settings.set(user,before);generation=g;return r}}return getSettings(user)}
 function reset(user){if(!settings.has(user))return fail("FORBIDDEN");if(JSON.stringify(settings.get(user))!==JSON.stringify(defaults())){settings.set(user,defaults());generation++}return getSettings(user)}
 // Internal scheduler only. Input is synthetic, already-authorized event candidates.
 function generate(events,{daily=false,includeNextDue=false}={}){if(!Array.isArray(events))return fail("INVALID_EVENTS");const t=now();if(!Number.isFinite(t))return fail("INVALID_TIME");
 for(const e of events){if(!e||!has(kinds,e.kind)||!valid(e.occurrenceId)||!Number.isSafeInteger(e.at)||Math.abs(e.at)>8640000000000000||!Array.isArray(e.recipients)||e.recipients.some(m=>!settings.has(m))||(e.kind==="other_update"&&!settings.has(e.actor))||(e.target!=null&&(!valid(e.target.id)||!valid(e.target.type))))return fail("INVALID_EVENT")}
 let count=0,nextDue=null;for(const e of events){for(const user of new Set(e.recipients)){if(e.kind==="other_update"&&user===e.actor)continue;const s=settings.get(user)[e.kind],due=e.at-s.leadMinutes*60000,key=e.kind+":"+e.occurrenceId;
 if(!s.app&&!s.push||inbox.get(user).has(key))continue;
 if(daily&&timed.has(e.kind)?Math.floor((t+9*3600000)/86400000)<Math.floor((due+9*3600000)/86400000):t<due){if(includeNextDue&&timed.has(e.kind)&&(nextDue===null||due<nextDue))nextDue=due;continue;}
 inbox.get(user).set(key,{id:"notification-"+ ++sequence,userId:user,kind:e.kind,dedupeKey:key,target:e.target?{id:e.target.id,type:e.target.type}:null,createdAt:new Date(t).toISOString(),scheduledAt:new Date(due).toISOString(),readAt:null,delivery:{appState:s.app?"available":"disabled",pushState:s.push?"not_connected":"disabled"},summary:summaries[e.kind]});count++}}
 if(count)generation++;return ok({count,...(includeNextDue?{nextDue}:{})})}
 function list(user,unreadOnly=false){if(!inbox.has(user))return fail("FORBIDDEN");const all=[...inbox.get(user).values()].filter(n=>n.delivery.appState==="available");return ok({items:clone(all.filter(n=>!unreadOnly||!n.readAt).reverse()),unreadCount:all.filter(n=>!n.readAt).length})}
 function mark(user,id){if(!inbox.has(user))return fail("FORBIDDEN");const n=[...inbox.get(user).values()].find(n=>n.id===id&&n.delivery.appState==="available");if(!n)return fail("NOT_FOUND");if(!n.readAt){n.readAt=new Date(now()).toISOString();generation++}return ok(clone(n))}
 function markAll(user){if(!inbox.has(user))return fail("FORBIDDEN");for(const n of inbox.get(user).values())if(n.delivery.appState==="available"&&!n.readAt){n.readAt=new Date(now()).toISOString();generation++}return list(user)}
 return {getSettings,set,setMany,reset,generate,list,mark,markAll,snapshot};
}

function calendarIcs({id,title,start,end,allDay=false,stamp="2026-12-21T00:00:00Z"}){
 const fail=code=>({ok:false,code}),validId=typeof id==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(id);
 if(!validId||typeof title!=="string"||!title.trim()||title.length>500||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(title)||typeof allDay!=="boolean")return fail("INVALID_EVENT");
 const utc=s=>{if(typeof s!=="string"||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d)$/.test(s))return null;const m=s.match(/^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d):(\d\d)/);if(!day(m[1])||+m[2]>23||+m[3]>59||+m[4]>59)return null;const d=new Date(s);return Number.isFinite(+d)?d.toISOString().replace(/[-:]/g,"").replace(".000",""):null};
 const day=s=>typeof s==="string"&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s?s.replace(/-/g,""):null;
 const a=allDay?day(start):utc(start),b=allDay?day(end):utc(end),d=utc(stamp);
 if(!a||!b||!d||b<=a)return fail("INVALID_DATE");
 const esc=s=>s.replace(/\\/g,"\\\\").replace(/\r\n|\r|\n/g,"\\n").replace(/;/g,"\\;").replace(/,/g,"\\,");
 function fold(line){let out=[],part="",bytes=0;for(const c of line){const p=c.codePointAt(0),n=p<128?1:p<2048?2:p<65536?3:4;if(bytes+n>75){out.push(part);part=" ";bytes=1}part+=c;bytes+=n}out.push(part);return out.join("\r\n")}
 const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Nyanz Manager//Fixture//JA","CALSCALE:GREGORIAN","BEGIN:VEVENT","UID:"+id+"@nyanzmanager.invalid","DTSTAMP:"+d,(allDay?"DTSTART;VALUE=DATE:":"DTSTART:")+a,(allDay?"DTEND;VALUE=DATE:":"DTEND:")+b,"SUMMARY:"+esc(title),"END:VEVENT","END:VCALENDAR"];
 return {ok:true,data:lines.map(fold).join("\r\n")+"\r\n"};
}

return {createNotifications,calendarIcs};
})();

// src/app/data.mjs
const M5=(()=>{
const {richCodec:defaultRichCodec,createRichCodec}=M6;

const {createP03,fixture:seedP03}=M9;

const {createMedical,seedMedical}=M10;

const {createNotes}=M11;

const {createNotifications,calendarIcs}=M12;

function createAppData({createP03,seedP03,createMedical,seedMedical,createNotes,createNotifications,calendarIcs,uuid,now=()=>new Date().toISOString(),initialState=null,actor="fixture-admin",richCodec=defaultRichCodec,recordCounts=null}){
 if(!["fixture-admin","fixture-member"].includes(actor)||!initialState&&actor!=="fixture-admin")throw Error("DISABLED");
 const A=actor,B=A==="fixture-admin"?"fixture-member":"fixture-admin";let seedIds=initialState?[]:["cat-a","cat-b","cat-c","hospital-a","visit-a","visit-b"];const next=()=>seedIds.shift()||uuid();
 let domain=createP03({uuid:next,now,actor:A,richCodec,initialState:initialState?.domain??null}),stagedDomain=null;if(!initialState)seedP03(domain);
 const cats=[],hospitals=[],catIds=[],hospitalIds=[],sharedRefs=[];
 function sync(){cats.splice(0,cats.length,...domain.list("cat"));hospitals.splice(0,hospitals.length,...domain.list("hospital"));catIds.splice(0,catIds.length,...cats.map(x=>x.id));hospitalIds.splice(0,hospitalIds.length,...hospitals.map(x=>x.id))}
 sync();const medical=createMedical({uuid,now,cats,hospitals,richCodec,resolveExternal:(type,id)=>(stagedDomain||domain).list(type).find(r=>r.id===id),initialState:initialState?.medical??null,recordCounts});if(!initialState)seedMedical(medical);
 const notes=createNotes({uuid,now,catIds,hospitalIds,sharedRefs,richCodec,initialState:initialState?.notes??null,recordCounts}),notifications=createNotifications({now:()=>Date.parse(now()),initialState:initialState?.notifications??null});
 const core=["cat","hospital","visit","chartNumber"],med=["benefitUse","examination","concern","appointment","membership","examinationPlan","calendarEvent","medicine","examinationType","appointmentPurpose"],note=["note","folder","tag","template","tagAssignment"],visible=["cat","visit","examination","concern","appointment","membership","examinationPlan","calendarEvent","note","medicine","hospital"];
 function list(t){return core.includes(t)?domain.list(t).sort((a,b)=>t==="cat"?a.rank-b.rank:0):med.includes(t)?medical.list(t).sort((a,b)=>t==="medicine"?a.rank-b.rank||a.id.localeCompare(b.id):0):note.includes(t)?notes.list(A,t).data.sort((a,b)=>a.rank-b.rank||a.id.localeCompare(b.id)):[]}
 function get(t,id){return list(t).find(x=>x.id===id)}
 function syncRefs(){sharedRefs.splice(0,sharedRefs.length,...visible.filter(t=>t!=="note").flatMap(t=>list(t).map(x=>({type:t,id:x.id}))))}
 syncRefs();
 if(!initialState){const add=(t,p)=>save(t,p);
 const f=add("folder",{name:"サンプルフォルダ",parentId:null}).item;
 add("tag",{name:"日常",color:"#6b8975"});
 add("note",{title:"日々の記録（架空）",scope:{mode:"all",catIds:[]},hospitalId:null,folderId:f.id,tagIds:[],body:"自由に記録を残せます。\nこれは架空のサンプルです。"});}
 function save(type,payload,old=null,operationId=uuid()){
 if(old&&["visit","concern","examination","appointment","examinationPlan"].includes(type)){
  const nextIds=type==="visit"?payload.cats?.map(x=>x.catId):["examination","examinationPlan"].includes(type)?[payload.catId]:payload.scope?.mode==="all"?catIds:payload.scope?.catIds;
  if(Array.isArray(nextIds))for(const rel of relations(old)){
   const ref=rel.from.id===old.id?rel.to:rel.from,other=get(ref.type,ref.id);if(!other)continue;
   if(!ids(other).some(id=>nextIds.includes(id)))return {ok:false,code:"LINKED_CAT_MISMATCH"};
   if(payload.hospitalId&&other.hospitalId&&payload.hospitalId!==other.hospitalId)return {ok:false,code:"LINKED_HOSPITAL_MISMATCH"};
   if(rel.kind==="plan_examination"&&payload.examinationTypeId!==other.examinationTypeId)return {ok:false,code:"LINKED_EXAM_MISMATCH"};
  }
 }
 const req={type,id:old?.id??null,revision:old?.revision??0,operationId,payload};
 const r=core.includes(type)?domain.save(req):med.includes(type)?medical.save(A,req):note.includes(type)?notes.save(A,req):{ok:false,code:"NOT_IMPLEMENTED"};
 if(r.ok){sync();syncRefs();return {ok:true,item:r.item??r.data}}return r}
 const names={tagAssignment:"タグ付与",benefitUse:"特典利用記録",cat:"猫",hospital:"病院",chartNumber:"診察券番号",visit:"診察記録",examination:"検査記録",concern:"気になること",appointment:"通院予約",membership:"健康診断・会員",examinationPlan:"検査予定",calendarEvent:"自由予定",note:"自由メモ",medicine:"お薬",folder:"フォルダ",tag:"タグ",template:"テンプレート",examinationType:"検査種類",appointmentPurpose:"予約目的"};
 const ids=r=>r.type==="benefitUse"?[get("membership",r.membershipId)?.catId].filter(Boolean):r.type==="cat"?[r.id]:r.cats?r.cats.map(c=>c.catId):r.catId?[r.catId]:r.scope?.mode==="all"?[...catIds]:r.scope?.catIds??[];
 const date=r=>r.type==="examination"&&r.importSource&&!r.date?.value?"":r.usedDate??r.date?.value??r.scheduled?.date??r.eventDate??(r.type==="examinationPlan"?(r.plannedDate?.value??"") : r.type==="membership"?(r.expiryDate?.value??""):r.updatedAt?.slice(0,10)??"");
 const title=r=>r.type==="benefitUse"?(get("membership",r.membershipId)?.benefits.find(b=>b.id===r.benefitId)?.nameSnapshot||"特典")+"（"+r.usedDate+"）":r.type==="chartNumber"?(get("hospital",r.hospitalId)?.name??"病院")+" / "+r.number:r.type==="visit"?`${date(r)}　${r.hospitalNameSnapshot}`:r.title||r.name||r.courseName||r.purposeText||r.purposes?.map(p=>p.nameSnapshot).join("・")||r.typeNameSnapshot||r.hospitalNameSnapshot||names[r.type];
 const text=r=>typeof r==="string"?r:domain.text(r);
 const body=r=>[text(r.body??r.memo??r.commonBody),...(r.cats??[]).map(c=>text(c.body)),...(r.entries??[]).map(c=>text(c.body))].filter(Boolean).join("\n");
 const attachmentTexts=r=>[...(r.photos||[]),...(r.attachments||[]),...(r.lineAttachments||[]),...(r.commonAttachments||[]),...(r.cats||[]).flatMap(c=>c.attachments||[]),...(r.entries||[]).flatMap(e=>e.attachments||[])].flatMap(a=>[a.displayName,a.description]);
 const normalize=s=>String(s??"").normalize("NFKC").toLowerCase();
 function tagAssignment(r){return r&&r.type!=="note"&&visible.includes(r.type)?notes.tagAssignment(A,{type:r.type,id:r.id}).data:null}
 function recordTags(r){return r.type==="note"?r.tagIds||[]:tagAssignment(r)?.tagIds||[]}
 function setRecordTags(r,tagIds,revision,operationId=uuid()){if(!r||r.type==="note"||!visible.includes(r.type)||!get(r.type,r.id))return {ok:false,code:"VALIDATION_ERROR"};return notes.setRecordTags(A,{operationId,revision,target:{type:r.type,id:r.id},tagIds})}
 // A short-lived lookup index for a query; never cache across a record mutation.
 const queryTerms=q=>normalize(q).trim().split(/\s+/).filter(Boolean);
 function queryIndex(){return {cat:new Map(list("cat").map(r=>[r.id,r.name])),tag:new Map(list("tag").map(r=>[r.id,r.name])),assigned:new Map(list("tagAssignment").map(r=>[r.target.type+"|"+r.target.id,r.tagIds]))}}
 const indexedTags=(r,index)=>!index?recordTags(r):r.type==="note"?r.tagIds||[]:index.assigned.get(r.type+"|"+r.id)||[];
 function matchesIndexed(r,selected,terms,index){
  const catKeys=ids(r);
  if(selected.length&&!catKeys.some(x=>selected.includes(x)))return false;
  // Empty keyword searches do not need to serialize or normalize any body.
  if(!terms.length)return true;
  const name=(type,id)=>index?index[type].get(id):get(type,id)?.name;
  const haystack=normalize([title(r),date(r),body(r),r.breed,r.coat,text(r.medicalHistory),text(r.allergies),r.address,r.hours,r.closedDays,r.statusReason,r.lineSent?"LINE済み":"",...attachmentTexts(r),r.hospitalNameSnapshot,r.typeNameSnapshot,r.doctor?.nameSnapshot,...indexedTags(r,index).map(id=>name("tag",id)),...catKeys.map(id=>name("cat",id))].join(" "));
  return terms.every(w=>haystack.includes(w));
 }
 function matches(r,selected=[],query=""){return matchesIndexed(r,selected,queryTerms(query),null)}
 function filterRecords(records,selected=[],query=""){const terms=queryTerms(query),index=terms.length?queryIndex():null;return records.filter(r=>matchesIndexed(r,selected,terms,index))}
 function medicalList(type,selected=[],query="",filters={}){if(!["visit","examination"].includes(type))return [];const {from="",to="",hospitalId="",examTypeId=""}=filters;const terms=queryTerms(query),index=terms.length?queryIndex():null;return list(type).filter(r=>matchesIndexed(r,selected,terms,index)&&(!from||(date(r)||r.importPeriod?.end||"")>=from)&&(!to||!!(date(r)||r.importPeriod?.start)&&(date(r)||r.importPeriod.start)<=to)&&(!hospitalId||r.hospitalId===hospitalId)&&(!examTypeId||type==="examination"&&r.examinationTypeId===examTypeId)).sort((a,b)=>date(b).localeCompare(date(a))||b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id))}
 function search(selected=[],q="",filters={}){const {hospitalId="",from="",to="",type="",tagIds=[]}=filters;const terms=queryTerms(q),index=terms.length||tagIds.length?queryIndex():null;return visible.filter(t=>!type||type===t).flatMap(t=>list(t)).filter(r=>{const d=date(r),lo=d.length===4?d+"-01-01":d.length===7?d+"-01":d,hi=d.length===4?d+"-12-31":d.length===7?d+"-31":d;const range=r.type==="examination"&&!d?r.importPeriod:null;return (!hospitalId||r.hospitalId===hospitalId||r.type==="hospital"&&r.id===hospitalId)&&(!from||(hi||range?.end)&&(hi||range.end)>=from)&&(!to||(lo||range?.start)&&(lo||range.start)<=to)&&(!tagIds.length||tagIds.every(id=>indexedTags(r,index).includes(id)))&&matchesIndexed(r,selected,terms,index)}).sort((a,b)=>date(b).localeCompare(date(a)))}
 function rememberSearch(q,operationId=uuid(),expectedRevision=settings().revision){if(!q.trim())return {ok:true};return notes.rememberSearch(A,{operationId,revision:expectedRevision,keywords:q})}
 function saveSearch(name,q,selected,filters){if(filters.type&&!visible.includes(filters.type))return {ok:false,code:"VALIDATION_ERROR"};return updateSettings({savedSearches:[...settings().savedSearches,{id:uuid(),name:name.trim(),keywords:q,catIds:selected,filters}]})}
 function removeSearch(id){return updateSettings({savedSearches:settings().savedSearches.filter(x=>x.id!==id)})}
 function removeTemplate(r,operationId=uuid()){if(!r||r.type!=="template")return {ok:false,code:"NOT_FOUND"};return notes.removeTemplate(A,{id:r.id,revision:r.revision,operationId})}
 function moveRecord(r,direction,operationId=uuid()){if(!r)return {ok:false,code:"NOT_FOUND"};return (r.type==="medicine"?medical:notes).moveRecord(A,{type:r.type,id:r.id,revision:r.revision,direction,operationId})}
 function removeTag(r,operationId=uuid()){if(!r||r.type!=="tag"||tagImpact(r.id).blocked)return {ok:false,code:"DEPENDENCY_EXISTS"};return notes.removeTag(A,{id:r.id,revision:r.revision,operationId})}
 function moveFavorite(r,direction,operationId=uuid(),expectedRevision=settings().revision){return notes.moveFavorite(A,{operationId,revision:expectedRevision,target:{type:r.type,id:r.id},direction})}
 function duplicateNote(r,operationId=uuid()){if(!r||r.type!=="note")return {ok:false,code:"NOT_FOUND"};const z=notes.duplicate(A,{operationId,id:r.id,revision:r.revision});if(z.ok){syncRefs();return {ok:true,item:z.data}}return z}
 function folderName(id){const seen=new Set(),names=[];while(id&&!seen.has(id)){seen.add(id);const f=get("folder",id);if(!f)break;names.unshift(f.name);id=f.parentId}return names.join(" / ")}
 function noteQuery(params={}){const z=notes.query(A,{...params,keywords:""});return z.ok?{...z,data:filterRecords(z.data,[],params.keywords||"")}:z}
 function anniversaries(month,selected=[]){
  if(!/^\d{4}-\d{2}$/.test(month)||!Number.isFinite(Date.parse(month+"-01T00:00:00Z")))return [];
  const year=month.slice(0,4),out=[];for(const c of list("cat").filter(c=>!selected.length||selected.includes(c.id)))for(const [key,label] of [["birth","誕生日"],["arrival","お迎え記念日"],["death","命日"]]){
   const p=c[key];if(p?.precision!=="day"||!p.value||p.value.slice(0,4)>year)continue;
   const d=year+p.value.slice(4),time=Date.parse(d+"T00:00:00Z");if(!d.startsWith(month)||!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==d)continue;
   out.push({id:c.id,type:"cat",kind:"anniversary",date:d,time:null,title:c.name+"の"+label+(p.estimated?"（推定）":""),catIds:[c.id],occurrenceKey:key})
  }return out
 }
 function calendar(month,selected=[],kinds=[]){
  const events=[...medical.calendar(month,selected).map(e=>{const r=get(e.type,e.id),status=e.type==="examinationPlan"?planStatus(r):e.type==="appointment"&&relations(r).some(x=>x.kind==="appointment_visit")?"診察記録あり":"";return {...e,kind:e.type,status}}),...list("visit").filter(r=>date(r).startsWith(month)&&matches(r,selected)).map(r=>({id:r.id,type:"visit",kind:"visit",date:date(r),time:null,title:"診察",catIds:ids(r)})),...anniversaries(month,selected)];
  return events.filter(e=>!kinds.length||kinds.includes(e.kind)).sort((a,b)=>(a.date+(a.time||"")).localeCompare(b.date+(b.time||""))||a.title.localeCompare(b.title))
 }
 function calendarPartial(month,selected=[],kinds=[]){return [...list("examinationPlan").filter(r=>r.plannedDate?.precision==="month"&&r.plannedDate.value===month&&matches(r,selected)&&(!kinds.length||kinds.includes("examinationPlan"))),...list("membership").filter(r=>r.expiryDate?.precision==="month"&&r.expiryDate.value===month&&matches(r,selected)&&(!kinds.length||kinds.includes("membership")))]}

 const trashTypes=["visit","examination","concern","appointment","examinationPlan","calendarEvent","note","chartNumber","medicine","benefitUse"];
 function archiveHistory(){const snapshots=[domain.snapshot(),medical.snapshot(),notes.snapshot()];return {history:snapshots.flatMap(s=>s.history||[]),conflicts:snapshots.flatMap(s=>s.conflicts||[]).map(c=>({...c,recordId:c.recordId??c.current?.id??null}))}}
 function catMaterials(id){const out=[];for(const r of search([id]).filter(x=>x.type!=="cat")){const groups=r.type==="visit"?[...(r.commonAttachments||[]),...(r.cats||[]).filter(c=>c.catId===id).flatMap(c=>c.attachments||[])]:[...(r.attachments||[]),...(r.lineAttachments||[]),...(r.entries||[]).flatMap(e=>e.attachments||[])];for(const a of groups)out.push({record:r,attachment:a})}return out}
 function allRecords(){return [...Object.values(domain.snapshot().shards).flat(),...Object.values(medical.snapshot().records).flat(),...Object.values(notes.snapshot().records).flat()]}
 function trash(){return allRecords().filter(r=>trashTypes.includes(r.type)&&r.deletedAt)}
 function trashChange(r,restore=false,operationId=uuid()){
  if(!r||!trashTypes.includes(r.type))return {ok:false,code:"NOT_IMPLEMENTED"};if(!restore&&relations(r).length)return {ok:false,code:"DEPENDENCY_EXISTS"};
  const q={id:r.id,revision:r.revision,operationId};
  const z=["visit","chartNumber"].includes(r.type)?domain.trashChange(q,restore,r.type):r.type==="note"?notes.trashChange(A,q,restore):medical.trashChange(A,{...q,type:r.type},restore);if(z.ok)syncRefs();return z
 }
 function partialPlans(month,selected=[]){return list("examinationPlan").filter(r=>r.plannedDate?.precision==="month"&&r.plannedDate.value===month&&matches(r,selected))}
 function exportCalendar(r,duration=60){if(!r||!["appointment","calendarEvent","examinationPlan"].includes(r.type))return {ok:false,code:"INVALID_EVENT"};const day=date(r);if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day+"T00:00:00Z")))return {ok:false,code:"DATE_REQUIRED"};const clock=r.scheduled?.time??r.time??null;let start=day,end=new Date(Date.parse(day+"T00:00:00Z")+86400000).toISOString().slice(0,10);
 if(clock){if(!Number.isInteger(duration)||duration<1||duration>1440)return {ok:false,code:"INVALID_DURATION"};start=day+"T"+clock+":00+09:00";if(!Number.isFinite(Date.parse(start)))return {ok:false,code:"INVALID_DATE"};end=new Date(Date.parse(start)+duration*60000).toISOString().replace(/\.\d{3}Z$/,"Z")}
 return calendarIcs({id:r.type+"-"+r.id,title:"にゃんまね（架空） "+title(r),start,end,allDay:!clock,stamp:now().replace(/\.\d{3}Z$/,"Z")})}
 function notificationPreview({daily=false,includeNextDue=false}={}){
 const t=Date.parse(now()),due=[],dayTime=d=>Date.parse(d+"T09:00:00+09:00");
 const add=(kind,r,at,key)=>{if(!Number.isFinite(at)||at<t-86400000)return;const safe=String(key).replace(/[^A-Za-z0-9_-]/g,"-");if(safe.length>100)return;due.push({kind,occurrenceId:safe,at,recipients:[A,B],target:{type:r.type,id:r.id}})};
 for(const r of list("appointment").filter(r=>!relations(r).some(x=>x.kind==="appointment_visit")))add("appointment",r,Date.parse(r.scheduled.date+"T"+r.scheduled.time+":00+09:00"),r.id+"-"+r.scheduled.date+"-"+r.scheduled.time);
 for(const r of list("examinationPlan"))if(r.plannedDate?.precision==="day"&&planStatus(r)!=="実施済み")add("examination_plan",r,dayTime(r.plannedDate.value),r.id+"-"+r.plannedDate.value);
 for(const r of list("membership"))if(r.expiryDate?.precision==="day"){const at=dayTime(r.expiryDate.value);add("membership_expiry",r,at,r.id+"-"+r.expiryDate.value);if(medical.remaining(r.id).some(b=>b.remaining>0))add("unused_benefit",r,at,r.id+"-"+r.expiryDate.value)}
 const localYear=Number(new Date(t+9*3600000).toISOString().slice(0,4));for(const y of [localYear,localYear+1])for(let m=1;m<=12;m++)for(const e of anniversaries(y+"-"+String(m).padStart(2,"0")))add("anniversary",get("cat",e.id),dayTime(e.date),e.id+"-"+e.occurrenceKey+"-"+e.date);
 return notifications.generate(due,{daily,includeNextDue})}
 function catAppearance(r,fields,operationId=uuid()){if(!r||r.type!=="cat")return {ok:false,code:"INVALID_CAT"};const z=domain.catAppearance({id:r.id,revision:r.revision,operationId,...fields});if(z.ok){sync();syncRefs()}return z}
 const relationKinds={appointment_visit:["appointment","visit"],visit_examination:["visit","examination"],visit_concern:["visit","concern"],plan_appointment:["examinationPlan","appointment"],plan_examination:["examinationPlan","examination"],benefit_examination:["benefitUse","examination"]};
 function relations(r){return medical.list("relation").filter(x=>(x.from.type===r.type&&x.from.id===r.id)||(x.to.type===r.type&&x.to.id===r.id))}
 function compatible(r,other,kind){if(!r||!other)return false;const pair=relationKinds[kind],a=r.type===pair?.[0]?r:other,b=a===r?other:r;if(a.type!==pair?.[0]||b.type!==pair?.[1])return false;
  if(kind==="benefit_examination"){const m=get("membership",a.membershipId),benefit=m?.benefits.find(x=>x.id===a.benefitId);return !!m&&!!benefit&&m.catId===b.catId&&m.hospitalId===b.hospitalId&&a.usedDate===b.date.value&&(!benefit.examinationTypeId||benefit.examinationTypeId===b.examinationTypeId)}
  return ids(a).some(id=>ids(b).includes(id))&&(!a.hospitalId||!b.hospitalId||a.hospitalId===b.hospitalId)&&(kind!=="plan_examination"||a.examinationTypeId===b.examinationTypeId)}
 function planStatus(r){const links=relations(r);return links.some(x=>x.kind==="plan_examination")?"実施済み":links.some(x=>x.kind==="plan_appointment")?"予約登録済み":"未実施"}
 function createFromPlan(planId,planRevision,type,payload,operationId=uuid()){const z=medical.createFromPlan(A,{operationId,planId,planRevision,type,payload});if(z.ok){syncRefs();return {ok:true,item:z.data}}return z}
 function visitFromAppointment(sourceId,sourceRevision,payload,operationId=uuid()){
  const a=get("appointment",sourceId);if(!a||a.revision!==sourceRevision)return {ok:false,code:"STALE_REVISION"};
  if(typeof operationId!=="string"||!/^[A-Za-z0-9_-]{1,90}$/.test(operationId))return {ok:false,code:"VALIDATION_ERROR"};
  if(!payload||payload.hospitalId!==a.hospitalId||!Array.isArray(payload.cats)||!payload.cats.some(c=>ids(a).includes(c.catId)))return {ok:false,code:"APPOINTMENT_MISMATCH"};
  if(Object.hasOwn(payload,"primaryDoctorSnapshot"))return {ok:false,code:"VALIDATION_ERROR"};
  const p={...payload};if(p.doctorKind==="primary"&&a.doctor?.kind==="primary"&&a.doctor.nameSnapshot)p.primaryDoctorSnapshot=a.doctor.nameSnapshot;
  const stage=createP03({uuid:next,now,actor:A,richCodec,initialState:domain.snapshot()}),z=stage.save({type:"visit",id:null,revision:0,operationId,payload:p});
  if(!z.ok)return z;
  const existing=relations(a).filter(x=>x.kind==="appointment_visit");
  if(existing.some(x=>x.to.id===z.item.id))return {ok:true,item:get("visit",z.item.id)};
  if(existing.length)return {ok:false,code:"APPOINTMENT_ALREADY_LINKED"};
  stagedDomain=stage;
  try{const l=medical.link(A,{operationId:operationId+"-link",kind:"appointment_visit",from:{type:"appointment",id:a.id,revision:a.revision},to:{type:"visit",id:z.item.id,revision:z.item.revision}});if(!l.ok)return l;domain=stage;sync();syncRefs();return {ok:true,item:z.item}}finally{stagedDomain=null}
 }
 function link(r,other,kind,operationId=uuid()){const pair=relationKinds[kind];if(!r||!other||!pair)return {ok:false,code:"VALIDATION_ERROR"};const [a,b]=r.type===pair[0]?[r,other]:[other,r],ref=x=>({type:x.type,id:x.id,revision:x.revision});return medical.link(A,{operationId,kind,from:ref(a),to:ref(b)})}
 function concernParts(visit,concernId){
  if(!visit||visit.type!=="visit"||!relations(visit).some(x=>x.kind==="visit_concern"&&x.to.id===concernId))return [];
  const c=get("concern",concernId);if(!c||!ids(visit).some(id=>ids(c).includes(id)))return [];
  return [{id:"main",label:"元の記録",text:[c.title,text(c.body)].filter(Boolean).join("\n")},...(c.entries||[]).map(e=>({id:e.id,label:e.occurredAt||"日付未指定",text:text(e.body)}))].filter(x=>x.text.trim());
 }
 function concernExcerpt(visit,concernId,partId){const c=get("concern",concernId),p=concernParts(visit,concernId).find(x=>x.id===partId);return p?{ok:true,data:"【気になること："+c.title+" / "+p.label+"】\n"+p.text}:{ok:false,code:"NOT_FOUND"}}
 function unlink(r,operationId=uuid()){return medical.unlink(A,{operationId,id:r.id,revision:r.revision})}
 function historyFor(type,id){const snapshot=core.includes(type)?domain.snapshot():med.includes(type)?medical.snapshot():note.includes(type)?notes.snapshot():null;return (snapshot?.history||[]).filter(h=>h.type===type&&h.recordId===id).reverse()}
 function folderImpact(id){const r=allRecords();return {notes:r.filter(x=>x.type==="note"&&!x.deletedAt&&x.folderId===id).length,children:r.filter(x=>x.type==="folder"&&!x.deletedAt&&x.parentId===id).length,blocked:r.some(x=>x.type==="note"&&x.deletedAt&&x.folderId===id)}}
 function tagImpact(id){const r=allRecords(),assignments=r.filter(x=>x.type==="tagAssignment"&&x.tagIds.includes(id)),notes=r.filter(x=>x.type==="note"&&!x.deletedAt&&x.tagIds.includes(id)).length;return {notes,records:notes+assignments.filter(x=>get(x.target.type,x.target.id)).length,blocked:r.some(x=>x.type==="note"&&x.deletedAt&&x.tagIds.includes(id))||assignments.some(x=>!get(x.target.type,x.target.id))}}
 function removeFolder(r,operationId=uuid()){if(!r||r.type!=="folder"||folderImpact(r.id).blocked)return {ok:false,code:"DEPENDENCY_EXISTS"};return notes.removeFolder(A,{id:r.id,revision:r.revision,operationId})}
 function mergeTags(from,to,operationId=uuid()){if(!from||!to||from.type!=="tag"||to.type!=="tag"||tagImpact(from.id).blocked)return {ok:false,code:"DEPENDENCY_EXISTS"};return notes.mergeTags(A,{sourceId:from.id,targetId:to.id,sourceRevision:from.revision,targetRevision:to.revision,operationId})}
 function settings(){return notes.settings(A).data}
 function publicProfile(id){return [A,B].includes(id)?notes.settings(id).data.userProfile??null:null}
 function setMark(r,kind,enabled,revision,operationId=uuid()){return notes.mark(A,{operationId,revision,kind,target:{type:r.type,id:r.id},enabled})}
 function mark(r,kind){const s=settings(),enabled=kind==="pin"?!s.notePins.some(x=>x.noteId===r.id):!s.favorites.some(x=>x.target.type===r.type&&x.target.id===r.id);return notes.mark(A,{operationId:uuid(),revision:s.revision,kind,target:{type:r.type,id:r.id},enabled})}
 function updateSettings(patch,revision=settings().revision,operationId=uuid()){return notes.changeSettings(A,{operationId,revision,patch})}
 if(!initialState)notifications.generate([{kind:"other_update",occurrenceId:"fixture-update",at:Date.parse(now()),recipients:[A,B],actor:B,target:{type:"note",id:list("note")[0].id}}]);
 function snapshot(){return {schemaVersion:2,mode:"SYNTHETIC_ONLY",domain:domain.snapshot(),medical:medical.snapshot(),notes:notes.snapshot(),notifications:notifications.snapshot()}}
 return {mode:"SYNTHETIC_ONLY",snapshot,list,get,save,recordTags,tagAssignment,setRecordTags,catAppearance,relationKinds,relations,link,unlink,compatible,planStatus,createFromPlan,visitFromAppointment,concernParts,concernExcerpt,historyFor,folderImpact,tagImpact,removeFolder,mergeTags,partialPlans,exportCalendar,notificationPreview,allRecords,catMaterials,archiveHistory,trash,trashTypes,trashChange,remaining:id=>medical.remaining(id),benefitUses:id=>medical.list("benefitUse").filter(x=>x.membershipId===id),appendConcern:(r,body,occurredAt,operationId)=>medical.appendConcern(A,{id:r.id,revision:r.revision,body,occurredAt,operationId}),editConcernEntry:(r,entryId,body,occurredAt,operationId)=>medical.editConcernEntry(A,{id:r.id,revision:r.revision,entryId,body,occurredAt,operationId}),useBenefits:(r,benefitIds,usedDate,memo,operationId,expectedRevision=null)=>medical.useBenefits(A,{membershipId:r.id,benefitIds,usedDate,memo,operationId,expectedRevision}),names,visible,ids,date,title,text,body,matches,filterRecords,medicalList,search,calendar,calendarPartial,settings,publicProfile,mark,setMark,updateSettings,latest:id=>domain.latest(id),notifications,actor:A,otherActor:B,noteQuery,rememberSearch,saveSearch,removeSearch,moveFavorite,moveRecord,removeTag,removeTemplate,duplicateNote,folderName};
}
function createDemoData({uuid=()=>crypto.randomUUID(),now,initialState=null,actor="fixture-admin",mediaLookup=null,recordCounts=null}={}){if(initialState&&(initialState.schemaVersion!==2||initialState.mode!=="SYNTHETIC_ONLY"))throw Error("SCHEMA_MISMATCH");return createAppData({createP03,seedP03,createMedical,seedMedical,createNotes,createNotifications,calendarIcs,uuid,now,initialState,actor,recordCounts,richCodec:mediaLookup?createRichCodec(mediaLookup):defaultRichCodec})}

return {createDemoData};
})();

// src/p03e/server-runtime.mjs
const M0=(()=>{
// Integration boundary. Synthetic fixtures only; no HTTP deployment or real account mapping.
const {createP02b}=M1;

const {createCommandGateway}=M3;

const {createStagingStore}=M4;

const {createDemoData}=M5;

const {detectMedia}=M7;

const {createNotifications}=M12;

const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
const own=(x,k)=>Object.hasOwn(x,k);
const ident=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const clone=x=>JSON.parse(JSON.stringify(x));
const no=code=>({ok:false,code});
const authActions=["session.challenge","session.login","session.me","session.logout","admin.members","session.driveToken"];
const anonymous=["session.challenge","session.login"];
const volatileMedia=["media.begin","media.chunk","media.finish","media.discard","media.upload"];
const inlineActions=["session.login","record.create","record.update","settings.update","trash.delete","trash.restore","trash.purge","relation.link","relation.unlink","tags.set","tags.merge","tags.remove","settings.mark","folder.remove","template.remove","concern.append","concern.editEntry","benefit.use","plan.createRecord","appointment.createVisit","notification.settings.update","notification.settings.reset","notification.mark","notification.markAll","draft.save","draft.remove","draft.submit","note.duplicate","record.move","settings.moveFavorite","settings.rememberSearch","cat.appearance"];
function createSyntheticServer({mode,port,hash,hashBytes,byteSize,authEnv,uuid,now=()=>Date.now(),allowVolatileMedia=false,authPolicy="FIXTURE",deferMedia=false,cacheAuth=false,maxCommittedBytes=24*1024*1024,maxCommittedCount=100,maxOriginalBytes=12*1024*1024,storageQuota=null,deltaViews=false,backupControl=null,binaryTransfer=null,stagePortFactory=null,journalFactory=()=>{throw Error("NATIVE_JOURNAL_REQUIRED")},largeMediaFactory=null,maxStageBytes=24*1024*1024}){
 if(mode!=="SYNTHETIC_ONLY"||!["FIXTURE","GOOGLE_BOUND"].includes(authPolicy)||!port||!authEnv||[hash,hashBytes,byteSize,uuid,now,authEnv.hash,authEnv.equal].some(f=>typeof f!=="function"))throw Error("DISABLED");
 const dataPort=port;
 let requestHeld=false,journalHeld=false,requestAuth=null,requestToken=null;
 const requireRequest=()=>{if(!requestHeld)throw Error("LOCK_REQUIRED")};
 function withRequest(fn){
  if(requestHeld)throw Error("BUSY");
  return dataPort.withLock(()=>{requestHeld=true;requestToken={};requestAuth=null;try{return fn()}finally{journal.clearRequestCache();requestToken=null;requestAuth=null;requestHeld=false}});
 }
 const backend={
  withLock(fn){requireRequest();if(journalHeld)throw Error("BUSY");journalHeld=true;try{return fn()}finally{journalHeld=false}},
  ...(typeof dataPort.putOriginal==="function"&&typeof dataPort.getOriginal==="function"?{putOriginal(m,b){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.putOriginal(m,b)},getOriginal(r,m){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.getOriginal(r,m)}}:{}),
  ...(typeof dataPort.getOriginalRange==="function"?{...(dataPort.rangeReadLimit?{rangeReadLimit:dataPort.rangeReadLimit}:{}),getOriginalRange(r,m,offset,length){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.getOriginalRange(r,m,offset,length)}}:{}),
  ...(typeof dataPort.getOriginalForDisplay==="function"?{getOriginalForDisplay(r,m){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.getOriginalForDisplay(r,m)}}:{}),
  ...(typeof dataPort.shareOriginal==="function"?{shareOriginal(r,m,readers){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.shareOriginal(r,m,readers)}}:{}),
  ...(typeof dataPort.openOriginal==="function"?{openOriginal(r,m,actor,readers){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.openOriginal(r,m,actor,readers)}}:{}),
  ...(typeof dataPort.getOriginalThumbnail==="function"?{getOriginalThumbnail(r,m){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.getOriginalThumbnail(r,m)}}:{}),
  ...(typeof dataPort.renameOriginal==="function"?{renameOriginal(r,m,n){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.renameOriginal(r,m,n)}}:{}),
 };
 // GOOGLE_BOUND is a dedicated synthetic-only OAuth integration candidate:
 // unlike the owner smoke, every active principal must have a verified subject.
 const bound=authPolicy==="GOOGLE_BOUND",cfg=authEnv.config;
 if(bound&&(!cfg||typeof cfg.clientId!=="string"||!/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(cfg.clientId)||typeof cfg.redirectUri!=="string"||!/^https:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9_./-]+$/.test(cfg.redirectUri)||typeof authEnv.derive!=="function"||typeof authEnv.exchange!=="function"))throw Error("DISABLED");
 const opaque=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{43}$/.test(x),digest=x=>opaque(x)||!bound&&typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
 const subject=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,255}$/.test(x);
 const email=x=>typeof x==="string"&&x.length<=254&&/^[a-z0-9._+%-]+@gmail\.com$/.test(x);
 const ts=x=>Number.isSafeInteger(x)&&x>=0,unique=a=>new Set(a).size===a.length;
 const checkAuth=s=>{
  if(!plain(s)||!ts(s.seq)||!Array.isArray(s.challenges)||s.challenges.length>8||!Array.isArray(s.sessions)||s.sessions.length>32||!Array.isArray(s.members)||s.members.length!==2)throw Error("STATE");
  for(const [id,role] of [["fixture-admin","admin"],["fixture-member","member"]]){
   if(s.members.filter(u=>plain(u)&&u.userId===id&&u.role===role).length!==1)throw Error("STATE");
  }
  for(const u of s.members){
   if(!["invited","active","disabled"].includes(u.state)||typeof u.displayName!=="string"||!u.displayName.trim()||u.displayName.length>100||own(u,"subject")&&!subject(u.subject))throw Error("STATE");
   if(u.state==="invited"&&(own(u,"subject")||!email(u.email)||!ts(u.inviteExpires)))throw Error("STATE");
   if(bound&&u.state==="active"&&(!subject(u.subject)||own(u,"email")||own(u,"inviteExpires")))throw Error("STATE");
   if(own(u,"verifiedEmail")&&(!u.subject||!email(u.verifiedEmail)))throw Error("STATE");
  }
  if(!unique(s.members.filter(u=>u.subject).map(u=>u.subject))||!unique(s.members.filter(u=>u.state==="invited").map(u=>u.email)))throw Error("STATE");
  for(const c of s.challenges)if(!plain(c)||!digest(c.stateHash)||!opaque(c.nonce)||!opaque(c.codeChallenge)||!ts(c.expires))throw Error("STATE");
  if(!unique(s.challenges.map(c=>c.stateHash)))throw Error("STATE");
  for(const x of s.sessions)if(!plain(x)||!digest(x.tokenHash)||!ts(x.last)||!ts(x.expires)||x.last>=x.expires||!s.members.some(u=>u.userId===x.userId&&u.state!=="invited"))throw Error("STATE");
  if(!unique(s.sessions.map(x=>x.tokenHash)))throw Error("STATE");
  if(own(s,"window")&&(!plain(s.window)||!ts(s.window.start)||!ts(s.window.count)||s.window.count>12))throw Error("STATE");
 };
 const auth=createP02b({...authEnv,now:()=>Math.floor(now()/1000),uuid,tx(fn){
  requireRequest();const old=cacheAuth&&requestAuth!==null?requestAuth:port.readAuth();checkAuth(old);const next=clone(old),result=fn(next);checkAuth(next);
  if(JSON.stringify(old)!==JSON.stringify(next))port.writeAuth(next);if(cacheAuth)requestAuth=next;return result;
 }});
 const journal=journalFactory({backend,mode,hash,hashBytes,byteSize,detectMedia,deferMedia,requestScope:()=>requestHeld?requestToken:null,maxCommittedBytes,maxCommittedCount,maxOriginalBytes});
 const baseStaging=typeof port.readStageHead==="function"&&typeof port.writeStageHead==="function"?createStagingStore({port,mode,hash,hashBytes,byteSize,detectMedia,maxOriginalBytes,maxStageBytes}):null;
 const staging=baseStaging&&typeof stagePortFactory==="function"?{native:baseStaging.native,open:()=>createStagingStore({port:stagePortFactory(port),mode,hash,hashBytes,byteSize,detectMedia,maxOriginalBytes,maxStageBytes}).open()}:baseStaging;
 const largeMedia=typeof largeMediaFactory==="function"?largeMediaFactory({staging,journal}):null;
 const gateway=createCommandGateway({auth,journal,largeMedia,maxStageBytes,makeNotifications:initialState=>createNotifications({initialState,now}),mode,byteSize,detectMedia,staging,now,hashBytes,binaryTransfer,deferMedia,storageQuota,deltaViews,backupControl,thumbnailStore:deferMedia&&typeof port.readDerived==="function"&&typeof port.writeDerived==="function"?{hash,read:port.readDerived,write:port.writeDerived,...(typeof port.repairDerived==="function"?{repair:port.repairDerived}:{}),cacheProvider:port.cacheProvider===true}:null,withRequestLock(fn){requireRequest();return fn()},makeData:(initialState,actor,mediaLookup,recordCounts)=>createDemoData({initialState,actor,mediaLookup,recordCounts,uuid,now:()=>new Date(now()).toISOString()})});
 // Owner-only method. Never exposed through the request router.
 function initializeFixtures(){try{return withRequest(()=>{checkAuth(port.readAuth());const data=createDemoData({uuid,now:()=>new Date(now()).toISOString()});return journal.initialize(data.snapshot())})}catch(e){return no(e.message==="BUSY"?"BUSY":"MAINTENANCE")}}
 // Owner-only tick, suitable for a time-driven GAS trigger. No HTTP route.
 function runScheduledNotifications({daily=false,sparse=false}={}){
  try{return withRequest(()=>{
   checkAuth(port.readAuth());let bounded=false,current;if(typeof journal.readScheduledCurrent==="function"&&typeof journal.commitScheduledNotifications==="function"){current=journal.readScheduledCurrent({daily,targetedOnly:sparse});bounded=current.ok;if(!bounded&&current.code!=="NOT_IMPLEMENTED")return current}if(!bounded)current=journal.readCurrent({metadataOnly:deferMedia});if(!current.ok)return current;
   const {snapshot,generation,media,mediaQuota=null}=current.data,originals=new Map(media.map(m=>[m.id,m]));
   const model=createDemoData({initialState:snapshot,actor:"fixture-admin",mediaLookup:id=>originals.get(id),uuid,now:()=>new Date(now()).toISOString()});
   const z=model.notificationPreview({daily,includeNextDue:sparse});if(!z.ok)return z;
   // Operational alerts use the same per-recipient preferences and daily JST deduplication.
   // Optional quota/status failures must not interrupt appointment notifications.
   const at=now(),dayKey=t=>Number.isSafeInteger(t)&&t>=0&&t<=at?new Date(t+9*3600000).toISOString().slice(0,10):null,day=dayKey(at),events=[];
   const add=(kind,occurrenceDay=day)=>events.push({kind,occurrenceId:occurrenceDay,at,recipients:["fixture-admin","fixture-member"],target:null});
   const backupDay=t=>{const key=dayKey(t);return key&&(key===day||(daily||sparse)&&key===new Date(at-86400000+9*3600000).toISOString().slice(0,10))?key:null};
   const bytes=mediaQuota?.bytes??media.reduce((n,m)=>n+(m.size??m.bytes?.length??0),0);
   let warning=bytes>=maxCommittedBytes*0.8||(mediaQuota?.count??media.length)>=maxCommittedCount*0.8;
   if(typeof storageQuota==="function")try{const q=storageQuota();if(Number.isFinite(q?.used)&&Number.isFinite(q?.limit)&&q.limit>0&&q.used>=0)warning=warning||q.used>=q.limit*0.8}catch{}
   if(warning)add("storage_warning");
   if(typeof backupControl==="function")try{
    const r=backupControl("status"),b=r.ok?r.data:null;
    if(b?.configured){
     const completed=backupDay(b.lastCompleteAt);if(completed)add("backup_success",completed);
     const last=b.lastStep,failed=last&&backupDay(last.at);
     if(failed&&!["OK","BUSY","STALE_GENERATION","DISABLED"].includes(last.code))add("backup_failure",failed);
    }
   }catch{}
   const extra=model.notifications.generate(events);if(!extra.ok)return extra;
   const count=z.data.count+extra.data.count;
   if(!count)return {ok:true,code:"OK",data:{created:0,generation,...(sparse?{nextDue:z.data.nextDue}:{})}};
   const next=model.snapshot(),write=bounded?journal.commitScheduledNotifications(next.notifications,generation):journal.commit(next,generation);
   return write.ok?{ok:true,code:"OK",data:{created:write.data.created??count,generation:write.data.generation,...(sparse?{nextDue:z.data.nextDue}:{})}}:write;
  })}catch(e){return no(["BUSY","DISABLED","INTEGRITY_ERROR","SIZE_LIMIT","FIRESTORE_QUOTA","FIRESTORE_ACCESS"].includes(e.message)?e.message:"MAINTENANCE")}
 }
 // Deltas only compare two authorized projections inside the same request lock.
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 function rowDelta(before,after){
  const a=new Map(before.map(r=>[r.id,r])),b=new Map(after.map(r=>[r.id,r]));
  const upsert=after.filter(r=>!a.has(r.id)||!same(a.get(r.id),r)),remove=before.filter(r=>!b.has(r.id)).map(r=>r.id);
  const order=after.map(r=>r.id),prior=before.map(r=>r.id);
  return {upsert,remove,...(!same(order,prior)?{order}:{})};
 }
 function projectionDelta(base,next){
  if(base.actor!==next.actor||base.historyMode!==next.historyMode||next.generation<base.generation)return null;
  const patch={baseGeneration:base.generation,generation:next.generation,actor:next.actor,shared:{}};
  for(const [group,key] of [["domain","shards"],["medical","records"],["notes","records"]]){
   const a=base.shared[group],b=next.shared[group];if(same(a,b))continue;
   if(!same(Object.keys(a[key]),Object.keys(b[key])))return null;
   const rows={};for(const k of Object.keys(b[key]))if(!same(a[key][k],b[key][k]))rows[k]=rowDelta(a[key][k],b[key][k]);
   const prefix=a.history.length<=b.history.length&&a.history.every((x,i)=>same(x,b.history[i]));
   patch.shared[group]={generation:b.generation,rows,history:prefix?{baseLength:a.history.length,append:b.history.slice(a.history.length)}:{replace:b.history}};
  }
  for(const key of ["settings","notification","drafts","mediaLimits","publicProfiles"])if(!same(base[key],next[key]))patch[key]=next[key];
  if(!same(base.media,next.media))patch.media=rowDelta(base.media,next.media);
  return patch;
 }
 function handle(body){
  let requestId=null;
  const reply=result=>JSON.stringify({apiVersion:1,requestId,...result});
  try{
   if(typeof body!=="string")return reply(no("VALIDATION_ERROR"));
   const limit=binaryTransfer?34*1024*1024:524288;if(body.length>limit)return reply(no("PAYLOAD_TOO_LARGE"));
   let r;try{r=JSON.parse(body)}catch{return reply(no("VALIDATION_ERROR"))}
   const payloadLimit=r?.action==="media.upload"&&binaryTransfer?34*1024*1024:r?.action==="media.large.chunk"&&largeMedia?3*1024*1024:524288;if(body.length>payloadLimit||byteSize(body)>payloadLimit)return reply(no("PAYLOAD_TOO_LARGE"));
   if(!plain(r)||!ident(r.requestId))return reply(no("VALIDATION_ERROR"));requestId=r.requestId;
   const unauth=anonymous.includes(r.action),keys=unauth?["apiVersion","requestId","action","payload"]:["apiVersion","requestId","action","auth","payload"];
   const inline=own(r,"includeView");if(inline){if(r.includeView!==true||!inlineActions.includes(r.action))return reply(no("VALIDATION_ERROR"));keys.push("includeView")}
   const paged=own(r,"historyMode");if(paged){if(!inline||r.historyMode!=="paged")return reply(no("VALIDATION_ERROR"));keys.push("historyMode")}
   const delta=own(r,"deltaBase");if(delta){if(!deltaViews||!inline||unauth||!Number.isSafeInteger(r.deltaBase)||r.deltaBase<0)return reply(no("VALIDATION_ERROR"));keys.push("deltaBase")}
   const compactReply=own(r,"compactDelta");if(compactReply){if(!paged||!delta||r.compactDelta!==true||typeof journal.tryRecordWrite!=="function")return reply(no("VALIDATION_ERROR"));keys.push("compactDelta")}
   const notificationPatch=own(r,"notificationPatch");if(notificationPatch){if(!compactReply||r.notificationPatch!==true||!["notification.mark","notification.settings.update","notification.settings.reset"].includes(r.action))return reply(no("VALIDATION_ERROR"));keys.push("notificationPatch")}
   if(r.apiVersion!==1||typeof r.action!=="string"||!plain(r.payload)||Object.keys(r).length!==keys.length||!keys.every(k=>own(r,k)))return reply(no("VALIDATION_ERROR"));
   const deltaBase=delta?r.deltaBase:null;if(delta)delete r.deltaBase;if(inline)delete r.includeView;if(paged)delete r.historyMode;if(compactReply)delete r.compactDelta;if(notificationPatch)delete r.notificationPatch;
   if(!unauth&&(typeof r.auth!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(r.auth)))return reply(no("UNAUTHENTICATED"));
   const result=withRequest(()=>{
    let z,base=null;
    // A different record changing the shared generation is not a conflict. A native bounded mutation can still succeed; refresh only the current projection after it.
    const finishFast=fast=>{if(!compactReply||!inline||fast.viewDelta?.baseGeneration===deltaBase||!fast.ok&&!["STALE_REVISION","STALE_NOTIFICATION_GENERATION","STALE_GENERATION"].includes(fast.code))return fast;const {viewDelta,...result}=fast;try{const view=gateway.dispatch({apiVersion:1,requestId:r.requestId,action:"view.load",auth:r.auth,payload:{includeDrafts:true,historyMode:"paged"}});return view.ok?{...result,view:view.data}:{...result,viewCode:view.code}}catch{return {...result,viewCode:"MAINTENANCE"}}};
    if(typeof journal.trySettingsWrite==="function"&&["settings.update","settings.mark","settings.moveFavorite","settings.rememberSearch"].includes(r.action)&&(!inline||compactReply&&paged&&delta)){
     const fast=gateway.dispatch(r,{nativeSettingsOnly:true,deltaBase:delta?deltaBase:null});if(fast.code!=="FAST_PATH_UNAVAILABLE")return finishFast(fast);
    }
    if(typeof journal.tryNotificationCommand==="function"&&["notification.settings.update","notification.settings.reset","notification.mark","notification.markAll"].includes(r.action)&&(!inline||compactReply&&paged&&delta)){
     const fast=gateway.dispatch(r,{nativeNotificationOnly:true,deltaBase:delta?deltaBase:null,notificationPatch});if(fast.code!=="FAST_PATH_UNAVAILABLE")return finishFast(fast);
    }
    if(typeof journal.tryRecordWrite==="function"&&["record.create","record.update","concern.append","concern.editEntry"].includes(r.action)&&(!inline||compactReply&&paged&&delta)){
     const fast=gateway.dispatch(r,{nativeFastOnly:true,deltaBase:delta?deltaBase:null});if(fast.code!=="FAST_PATH_UNAVAILABLE")return finishFast(fast);
    }
    if(delta){if(!compactReply)try{const authorized=auth.dispatch({apiVersion:1,action:"session.me",auth:r.auth,payload:{}});if(!authorized.ok)return no(authorized.code||"UNAUTHENTICATED");if(typeof journal.prefetchForDelta==="function")journal.prefetchForDelta();const a=gateway.dispatch({apiVersion:1,requestId:r.requestId,action:"view.load",auth:r.auth,payload:{includeDrafts:true,...(paged?{historyMode:"paged"}:{})}});if(a.ok&&a.data.generation===deltaBase)base=a.data}catch{}}
    if(authActions.includes(r.action))z=auth.dispatch(r);
    else if(!staging&&!allowVolatileMedia&&volatileMedia.includes(r.action)){const a=auth.dispatch({apiVersion:1,action:"session.me",auth:r.auth,payload:{}});return a.ok?no("STAGING_NOT_CONNECTED"):a}
    else z=gateway.dispatch(r,compactReply?{deltaBase}:{});
    // Announce optional protocol only after a successful request.
    if(r.action==="session.challenge"&&z.ok)z={...z,data:{...z.data,inlineView:true,pagedHistory:true}};
    if(compactReply&&z.viewDelta?.baseGeneration===deltaBase)return z;
    if(!inline||!(z.ok||["CONFLICT","STALE_REVISION","STALE_NOTIFICATION_GENERATION","STALE_GENERATION"].includes(z.code)))return z;
    // Same physical lock and request-local verified blob cache. Never repeat the mutation.
    // Preserve confirmed mutation/login result even if projection construction fails.
    const token=r.action==="session.login"?z.data?.session:r.auth;
    try{const v=gateway.dispatch({apiVersion:1,requestId:r.requestId,action:"view.load",auth:token,payload:{includeDrafts:true,...(paged?{historyMode:"paged"}:{})}});if(!v.ok)return {...z,viewCode:v.code};const diff=base?projectionDelta(base,v.data):null;return diff&&byteSize(JSON.stringify(diff))<byteSize(JSON.stringify(v.data))?{...z,viewDelta:diff}:{...z,view:v.data}}catch{return {...z,viewCode:"MAINTENANCE"}}
   });
   return reply(result);
  }catch(e){return reply(no(e.message==="BUSY"?"BUSY":"MAINTENANCE"))}
 }
 return {handle,initializeFixtures,runScheduledNotifications};
}

return {createSyntheticServer};
})();

// Dedicated synthetic-only Drive port. No browser entry point. Never use an existing data root.
function createDrivePort({properties,drive,lock,uuid,byteSize,ownerEmail,rootId,mode,keyPrefix="P03F_",expectedRootName="NyanzManager-P03f-SYNTHETIC",filePrefix="p03f-",fastGuard=false,reuseCreatedMeta=false,nativeOriginals=false,lazyDriveRoot=false,reuseVerifiedOriginalMeta=false,allowOriginalReaders=null}){
 if(!/^[A-Z][A-Z0-9_]{2,50}_$/.test(keyPrefix)||!/^NyanzManager-[A-Za-z0-9-]+-SYNTHETIC$/.test(expectedRootName)||!/^p[a-z0-9-]+-$/.test(filePrefix))throw Error("INVALID_CONFIG");
 const KEY=Object.fromEntries(Object.entries({enable:"ENABLE",root:"ROOT_ID",head:"HEAD",auth:"AUTH",initialized:"INITIALIZED",stage:"STAGE_HEAD",stageInitialized:"STAGE_INITIALIZED"}).map(([k,v])=>[k,keyPrefix+v]));
 const validId=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
 const guard=()=>{if(mode!=="SYNTHETIC_ONLY"||properties.get(KEY.enable)!=="SYNTHETIC_ONLY"||properties.get(KEY.root)!==rootId||!validId(rootId)||typeof ownerEmail!=="string"||!ownerEmail)throw Error("DISABLED")};
 const privateOwned=o=>o&&o.owner===ownerEmail&&o.private===true&&Array.isArray(o.editors)&&!o.editors.length&&Array.isArray(o.viewers)&&!o.viewers.length;
 let held=false,root=null,createdMeta=null;
 function requireLock(){if(!held)throw Error("LOCK_REQUIRED");if(!fastGuard)guard()}
 function verifyRoot(){const r=drive.folder(rootId);if(!privateOwned(r)||r.id!==rootId||r.trashed||r.name!==expectedRootName)throw Error("UNSAFE_ROOT");return r}
 function requireDriveRoot(){requireLock();if(!root)root=verifyRoot();return root}
 function withLock(fn){guard();if(held||!lock.tryLock(3000))throw Error("BUSY");held=true;createdMeta=new Map();try{guard();if(!lazyDriveRoot)root=verifyRoot();return fn()}finally{createdMeta.clear();createdMeta=null;root=null;held=false;lock.releaseLock()}}
 function checkFile(f,key){if(!privateOwned(f)||f.trashed||f.id!==key||f.mimeType!=="application/json"||!Array.isArray(f.parents)||f.parents.length!==1||f.parents[0]!==root.id||typeof f.name!=="string"||!f.name.startsWith(filePrefix)||!f.name.endsWith(".json")||!validId(f.name.slice(filePrefix.length,-5)))throw Error("INTEGRITY_ERROR");return f}
 function putBlob(value){requireDriveRoot();if(typeof value!=="string"||byteSize(value)>2*1024*1024)throw Error("SIZE_LIMIT");const id=uuid();if(!validId(id))throw Error("INTEGRITY_ERROR");const f=drive.createJson(root.id,filePrefix+id+".json",value);if(!validId(f.id))throw Error("INTEGRITY_ERROR");checkFile(f,f.id);if(reuseCreatedMeta)createdMeta.set(f.id,f);return f.id}
 function getBlob(key){requireDriveRoot();if(!validId(key))throw Error("INTEGRITY_ERROR");// Only a freshly created file already verified under this lock can reuse metadata. Always read its actual bytes.
 const f=checkFile(createdMeta.get(key)||drive.file(key),key);if(!Number.isSafeInteger(f.bytes)||f.bytes<0||f.bytes>2*1024*1024)throw Error("INTEGRITY_ERROR");const content=drive.readText(key);if(typeof content!=="string"||byteSize(content)!==f.bytes)throw Error("INTEGRITY_ERROR");return content}
 function parse(key){const raw=properties.get(key);if(raw===null)return null;if(typeof raw!=="string"||byteSize(raw)>8000)throw Error("INTEGRITY_ERROR");try{return JSON.parse(raw)}catch{throw Error("INTEGRITY_ERROR")}}
 function store(key,value){const text=JSON.stringify(value);if(byteSize(text)>8000)throw Error("SIZE_LIMIT");properties.set(key,text)}
 function readHead(){requireLock();const h=parse(KEY.head);if(h===null&&properties.get(KEY.initialized)!==null)throw Error("INTEGRITY_ERROR");return h}
 function writeHead(value){requireLock();if(!value||!Number.isSafeInteger(value.generation)||value.generation<0)throw Error("INTEGRITY_ERROR");
 const old=readHead();if(old===null&&value.generation!==0||old!==null&&value.generation!==old.generation+1)throw Error("INTEGRITY_ERROR");
 // Initialization marker first: if publication fails, stop rather than silently recreate.
 if(old===null)properties.set(KEY.initialized,"YES");store(KEY.head,value)}
 function readAuth(){requireLock();const s=parse(KEY.auth);if(!s)throw Error("INTEGRITY_ERROR");return s}
 function writeAuth(s){requireLock();store(KEY.auth,s)}
 function readStageHead(){requireLock();const h=parse(KEY.stage);if(h===null&&properties.get(KEY.stageInitialized)!==null)throw Error("INTEGRITY_ERROR");return h}
 function writeStageHead(value){requireLock();const old=readStageHead();if(!value||!Number.isSafeInteger(value.generation)||value.generation!==(old?old.generation+1:1))throw Error("INTEGRITY_ERROR");if(old===null)properties.set(KEY.stageInitialized,"YES");store(KEY.stage,value)}
 // Derived thumbnails are regenerable private files, not journal generations.
 // A deterministic name binds the derivative to an immutable original.
 function derivedName(key){if(!/^[a-f0-9]{64}$/.test(key))throw Error("VALIDATION_ERROR");return filePrefix+"thumb-"+key+".json"}
 function readDerived(key){
  requireDriveRoot();if(typeof drive.filesByName!=="function")throw Error("NOT_IMPLEMENTED");
  const name=derivedName(key),rows=drive.filesByName(root.id,name);
  if(!Array.isArray(rows)||rows.length>1)throw Error("INTEGRITY_ERROR");
  if(!rows.length)return null;const f=checkFile(rows[0],rows[0].id);
  if(f.name!==name||!Number.isSafeInteger(f.bytes)||f.bytes<1||f.bytes>110000)throw Error("INTEGRITY_ERROR");
  const raw=drive.readText(f.id);if(typeof raw!=="string"||byteSize(raw)!==f.bytes)throw Error("INTEGRITY_ERROR");return raw;
 }
 function writeDerived(key,value){
  requireDriveRoot();if(typeof value!=="string"||byteSize(value)>110000)throw Error("SIZE_LIMIT");
  const old=readDerived(key);if(old!==null)return old;
  const name=derivedName(key),f=drive.createJson(root.id,name,value);checkFile(f,f.id);
  if(f.name!==name||readDerived(key)!==value)throw Error("INTEGRITY_ERROR");return value;
 }
 function inventory(limit=1000){
  requireDriveRoot();if(!Number.isSafeInteger(limit)||limit<1||limit>2000||typeof drive.inventory!=="function")throw Error("NOT_IMPLEMENTED");return drive.inventory(root.id,limit);
 }
 // Raw originals are immutable private Drive files; JSON contains references only.
 function validNamedOriginal(name,ext){return typeof name==="string"&&name.length<=180&&!/[\x00-\x1f\x7f\\/:*?"<>|]/.test(name)&&/__[a-f0-9]{12}\.[a-z0-9]{1,8}$/.test(name)&&name.endsWith("."+ext)}
 function originalFile(f,key,m){
  if(!(privateOwned(f)||typeof allowOriginalReaders==="function"&&allowOriginalReaders(f))||f.trashed||f.id!==key||!Array.isArray(f.parents)||f.parents.length!==1||f.parents[0]!==root.id||f.mimeType!==m.mime||f.bytes!==m.size||typeof f.name!=="string"||!f.name.endsWith("."+m.ext)||!(f.name.startsWith(filePrefix+"raw-")&&validId(f.name.slice((filePrefix+"raw-").length,-m.ext.length-1))||validNamedOriginal(f.name,m.ext)))throw Error("INTEGRITY_ERROR");
  return f
 }
 function verifiedOriginalFile(ref,m){const f=originalFile(createdMeta.get(ref.key)||drive.file(ref.key),ref.key,m);if(reuseVerifiedOriginalMeta)createdMeta.set(ref.key,f);return f}
 function putOriginal(m,bytes){
  requireDriveRoot();if(!m||!Number.isSafeInteger(m.size)||m.size<1||m.size>24*1024*1024||!(bytes instanceof Uint8Array)||bytes.length!==m.size||!/^[a-f0-9]{64}$/.test(m.sha256)||!/^[a-z0-9]{1,8}$/.test(m.ext)||typeof m.mime!=="string")throw Error("INTEGRITY_ERROR");
  const name=filePrefix+"raw-"+uuid()+"."+m.ext,f=drive.createBinary(root.id,name,m.mime,bytes);
  if(!validId(f.id))throw Error("INTEGRITY_ERROR");originalFile(f,f.id,m);if(reuseCreatedMeta)createdMeta.set(f.id,f);
  return {key:f.id,bytes:m.size,sha256:m.sha256}
 }
 function getOriginal(ref,m){
  requireDriveRoot();if(!ref||!validId(ref.key)||ref.bytes!==m.size||ref.sha256!==m.sha256)throw Error("INTEGRITY_ERROR");
  verifiedOriginalFile(ref,m);
  const bytes=drive.readBinary(ref.key);if(!(bytes instanceof Uint8Array)||bytes.length!==m.size)throw Error("INTEGRITY_ERROR");return bytes
 }
 function getOriginalMeta(ref,m){requireDriveRoot();if(!ref||!validId(ref.key)||ref.bytes!==m.size||ref.sha256!==m.sha256)throw Error("INTEGRITY_ERROR");return verifiedOriginalFile(ref,m)}
 function verifyOriginal(ref,m){requireDriveRoot();if(!ref||!validId(ref.key)||ref.bytes!==m.size||ref.sha256!==m.sha256)throw Error("INTEGRITY_ERROR");if(typeof drive.checksum!=="function")return false;verifiedOriginalFile(ref,m);const sum=drive.checksum(ref.key);if(sum===null)return false;if(sum!==m.sha256)throw Error("INTEGRITY_ERROR");return true}
 function getOriginalForDisplay(ref,m){if(!verifyOriginal(ref,m))return null;const bytes=drive.readBinary(ref.key);if(!(bytes instanceof Uint8Array)||bytes.length!==m.size)throw Error("INTEGRITY_ERROR");return bytes}
 function getOriginalThumbnail(ref,m){requireDriveRoot();if(!ref||!validId(ref.key)||ref.bytes!==m.size||ref.sha256!==m.sha256)throw Error("INTEGRITY_ERROR");originalFile(drive.file(ref.key),ref.key,m);if(typeof drive.readThumbnail!=="function")return null;return drive.readThumbnail(ref.key)}
 function renameOriginal(ref,m,name){requireDriveRoot();if(!ref||!validId(ref.key)||ref.bytes!==m.size||ref.sha256!==m.sha256||!validNamedOriginal(name,m.ext))throw Error("INTEGRITY_ERROR");const before=reuseVerifiedOriginalMeta?verifiedOriginalFile(ref,m):originalFile(drive.file(ref.key),ref.key,m);if(before.name===name)return false;if(typeof drive.renameBinary!=="function")throw Error("NOT_IMPLEMENTED");drive.renameBinary(ref.key,name);createdMeta.delete(ref.key);if(!reuseVerifiedOriginalMeta){const after=originalFile(drive.file(ref.key),ref.key,m);if(after.name!==name)throw Error("WRITE_FAILED")}return true}
 if(nativeOriginals&&[drive.createBinary,drive.readBinary].some(f=>typeof f!=="function"))throw Error("INVALID_CONFIG");
 return {withLock,putBlob,getBlob,readHead,writeHead,readAuth,writeAuth,readStageHead,writeStageHead,readDerived,writeDerived,inventory,...(nativeOriginals?{putOriginal,getOriginal,getOriginalMeta,getOriginalThumbnail,...(typeof drive.checksum==="function"?{verifyOriginal,getOriginalForDisplay}:{}),...(typeof drive.renameBinary==="function"?{renameOriginal}:{})}:{})};
}

// GAS binding. Run only in a NEW manually configured test project. No doGet/doPost.
function p03fGasDependencies_(){
 const p=PropertiesService.getScriptProperties(),ownerEmail=Session.getEffectiveUser().getEmail();
 const props={get:k=>p.getProperty(k),set:(k,v)=>p.setProperty(k,v),remove:k=>p.deleteProperty(k)};
 // Reuse only the Drive service handles inside this execution, not file contents or permission decisions.
 const handles=new Map(),folders=new Map();
 const file=id=>{if(!handles.has(id))handles.set(id,DriveApp.getFileById(id));return handles.get(id)};
 const folder=id=>{if(!folders.has(id))folders.set(id,DriveApp.getFolderById(id));return folders.get(id)};
 const email=u=>u?u.getEmail():"";
 const meta=o=>({id:o.getId(),name:o.getName(),owner:email(o.getOwner()),private:o.getSharingAccess()===DriveApp.Access.PRIVATE,editors:o.getEditors().map(email).filter(x=>x!==ownerEmail),viewers:o.getViewers().map(email).filter(x=>x!==ownerEmail),trashed:o.isTrashed()});
 const fileMeta=f=>{const parents=[],it=f.getParents();while(it.hasNext())parents.push(it.next().getId());return {...meta(f),parents,mimeType:f.getMimeType(),bytes:f.getSize()}};
 const byteSize=s=>Utilities.newBlob(s,"application/json").getBytes().length;
 const hex=s=>Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8).map(x=>(x&255).toString(16).padStart(2,"0")).join("");
 const sessionHash=s=>Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8)).replace(/=+$/,"");
 return {properties:props,ownerEmail,rootId:p.getProperty("P03F_ROOT_ID"),mode:p.getProperty("P03F_ENABLE"),lock:LockService.getScriptLock(),uuid:()=>Utilities.getUuid(),byteSize,hash:hex,sessionHash,now:()=>Math.floor(Date.now()/1000),drive:{
 folder:id=>meta(folder(id)),
 empty:id=>{const f=folder(id);return !f.getFiles().hasNext()&&!f.getFolders().hasNext()},
 file:id=>fileMeta(file(id)),
 inventory:(id,limit)=>{const it=folder(id).getFiles(),items=[];while(it.hasNext()&&items.length<limit){const f=it.next();items.push({id:f.getId(),name:f.getName(),bytes:f.getSize(),trashed:f.isTrashed()})}return {items,complete:!it.hasNext()}},
 filesByName:(id,name)=>{const it=folder(id).getFilesByName(name),rows=[];while(it.hasNext()&&rows.length<2){const f=it.next();handles.set(f.getId(),f);rows.push(fileMeta(f))}return rows},
 createJson:(id,name,text)=>{const x=folder(id).createFile(Utilities.newBlob(text,"application/json",name)),m=fileMeta(x);handles.set(m.id,x);return m},
 createBinary:(id,name,mime,bytes)=>{const signed=new Int8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength),x=folder(id).createFile(Utilities.newBlob(Array.from(signed),mime,name)),m=fileMeta(x);handles.set(m.id,x);return m},
 readBinary:id=>new Uint8Array(file(id).getBlob().getBytes()),
 readThumbnail:id=>{const blob=file(id).getThumbnail();if(!blob)return null;const bytes=new Uint8Array(blob.getBytes());return bytes.length<=128*1024?bytes:null},
 renameBinary:(id,name)=>{file(id).setName(name)},
 readText:id=>file(id).getBlob().getDataAsString("UTF-8")
 }};
}

const createP03fServer_=M0.createSyntheticServer;
const p03fDetectMedia_=M7.detectMedia;

const nyanzNativeTransport_=(()=>{
// Direct Firestore documents. No legacy journal blobs, graph or bucket indexes.
const valid=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,230}$/.test(x);
const fail=code=>{throw Error(code)},assert=(x,code="INTEGRITY_ERROR")=>{if(!x)fail(code)};
function createNativeFirestoreTransport({project,namespace,request,allowLab=false,byteSize}){
 assert((/^nyanz-fs-[a-z0-9][a-z0-9-]{2,17}$/.test(project||"")||allowLab===true&&/^nyanz-lab-[a-z0-9][a-z0-9-]{2,17}$/.test(project||""))&&!project.endsWith("-")&&/^native_[a-z0-9]{12,32}$/.test(namespace||"")&&typeof request==="function"&&typeof byteSize==="function","INVALID_CONFIG");
 const base="projects/"+project+"/databases/(default)/documents",prefix=base+"/"+namespace+"/",name=id=>{assert(valid(id));return prefix+id};
 let quotaRejected=false;
 function call(method,path,body,missing=false){
  if(quotaRejected)fail("FIRESTORE_QUOTA");
  const r=request({method,url:"https://firestore.googleapis.com/v1/"+path,body});assert(r&&Number.isInteger(r.status),"FIRESTORE_TRANSPORT");
  if(missing&&r.status===404)return null;
  if(r.status<200||r.status>=300){let code;try{code=JSON.parse(r.text).error.status}catch{}if(["ABORTED","FAILED_PRECONDITION","ALREADY_EXISTS"].includes(code))fail("CONFLICT");if(r.status===429||code==="RESOURCE_EXHAUSTED"){quotaRejected=true;fail("FIRESTORE_QUOTA")}if(r.status===403||r.status===401)fail("FIRESTORE_ACCESS");fail("WRITE_FAILED")}
  try{return JSON.parse(r.text)}catch{try{return r.text.trim().split(/\n+/).map(JSON.parse)}catch{fail("FIRESTORE_RESPONSE")}}
 }
 function unpack(d){assert(typeof d?.name==="string"&&d.name.startsWith(prefix)&&typeof d.updateTime==="string");const id=d.name.slice(prefix.length),f=d.fields;assert(valid(id)&&typeof f?.kind?.stringValue==="string"&&typeof f?.value?.stringValue==="string");let value;try{value=JSON.parse(f.value.stringValue)}catch{fail("INTEGRITY_ERROR")}assert(value&&value.kind===f.kind.stringValue&&(!f.target||f.target.stringValue===value.target));return {id,version:d.updateTime,value}}
 function get(id){const d=call("get",name(id),undefined,true);return d===null?null:unpack(d)}
 function query({kinds=null,target=null,lookups=null}={}){
  const structuredQuery={from:[{collectionId:namespace}]};
  if(lookups!==null){assert(Array.isArray(lookups)&&lookups.length>=1&&lookups.length<=30&&lookups.every(x=>typeof x==="string"&&x.length<=300));structuredQuery.where={fieldFilter:{field:{fieldPath:"lookup"},op:"ARRAY_CONTAINS_ANY",value:{arrayValue:{values:lookups.map(stringValue=>({stringValue}))}}}}}
  else if(target!==null){assert(valid(target));structuredQuery.where={fieldFilter:{field:{fieldPath:"target"},op:"EQUAL",value:{stringValue:target}}}}
  else if(kinds!==null){assert(Array.isArray(kinds)&&kinds.length>=1&&kinds.length<=30);structuredQuery.where={fieldFilter:{field:{fieldPath:"kind"},op:"IN",value:{arrayValue:{values:kinds.map(stringValue=>({stringValue}))}}}}}
  const result=call("post",base+":runQuery",{structuredQuery}),rows=Array.isArray(result)?result:[result],out=[],seen=new Set();
  for(const row of rows){if(!row.document)continue;const d=unpack(row.document);assert(!seen.has(d.id));seen.add(d.id);out.push(d)}
  return out
 }
 function getMany(ids){assert(Array.isArray(ids)&&ids.length<=100&&new Set(ids).size===ids.length);if(!ids.length)return [];if(ids.length===1)return [get(ids[0])];const z=call("post",base+":batchGet",{documents:ids.map(name)}),rows=Array.isArray(z)?z:[z],map=new Map();for(const x of rows){const n=x.found?.name??x.missing;assert(typeof n==="string"&&n.startsWith(prefix));const id=n.slice(prefix.length);assert(ids.includes(id)&&!map.has(id));map.set(id,x.found?unpack(x.found):null)}assert(map.size===ids.length);return ids.map(id=>map.get(id))}
 function lookupValues(v){if(v.kind==="record"){const keys=["type:"+v.type];if(v.value.deletedAt&&["visit","examination","concern","appointment","examinationPlan","calendarEvent","note","chartNumber","medicine","benefitUse"].includes(v.type))keys.push("trash:all");if(v.type==="cat")keys.push("cat:all");if(v.type==="relation")keys.push(...[v.value.from.id,v.value.to.id].map(x=>"rel:"+x));return [...new Set(keys)]}if(v.kind==="notification")return ["notify:"+v.actor+":"+v.value.dedupeKey];return []}
 function commit(rows){
  assert(Array.isArray(rows)&&rows.length>=1&&rows.length<=450&&new Set(rows.map(r=>r.id)).size===rows.length,"SIZE_LIMIT");
  const writes=rows.map(r=>{assert(r.version===null||typeof r.version==="string");const currentDocument=r.version===null?{exists:false}:{updateTime:r.version};if(r.value===null){assert(r.version!==null);return {delete:name(r.id),currentDocument}}const v=r.value;assert(typeof v?.kind==="string");const raw=JSON.stringify(v);assert(byteSize(raw)<=700*1024,"SIZE_LIMIT");return {update:{name:name(r.id),fields:{kind:{stringValue:v.kind},value:{stringValue:raw},...(v.target?{target:{stringValue:v.target}}:{}),...(lookupValues(v).length?{lookup:{arrayValue:{values:lookupValues(v).map(stringValue=>({stringValue}))}}}:{})}},currentDocument}});
  const body={writes};assert(byteSize(JSON.stringify(body))<=8*1024*1024,"SIZE_LIMIT");
  const z=call("post",base+":commit",body);assert(Array.isArray(z.writeResults)&&z.writeResults.length===writes.length,"OUTCOME_UNKNOWN");return true
 }
 return {get,getMany,query,commit}
}
return {createNativeFirestoreTransport};

})();
const nyanzNativeStage_=(()=>{
// Native temporary upload manifest. One Firestore document; legacy chunk bytes remain in Drive.
// Created per staging.open() inside the already authenticated request lock.
function createNativeStagePort({port,store}){
 const key="stage-head",kind="stageHead",prefix="fs-stage-manifest-";
 let loaded=false,doc=null,head=null,raw=null,proposal=null;
 const fail=code=>{throw Error(code)},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 function load(){if(loaded)return;doc=store.get(key);if(doc){const v=doc.value;if(doc.id!==key||v.kind!==kind||!v.head||!Number.isSafeInteger(v.head.generation)||v.head.generation<1||v.head.manifest?.key!==prefix+v.head.generation||typeof v.raw!=="string")fail("INTEGRITY_ERROR");head=v.head;raw=v.raw}else{head=port.readStageHead();raw=null}loaded=true}
 function readStageHead(){load();return head?JSON.parse(JSON.stringify(head)):null}
 function getBlob(id){load();if(proposal?.key===id)return proposal.raw;if(raw!==null&&head?.manifest?.key===id)return raw;if(id.startsWith(prefix))fail("INTEGRITY_ERROR");return port.getBlob(id)}
 function putBlob(text){load();let v;try{v=JSON.parse(text)}catch{fail("INTEGRITY_ERROR")}if(v&&Number.isSafeInteger(v.generation)&&Array.isArray(v.entries)&&Object.keys(v).length===2){if(v.generation!==(head?.generation??0)+1||proposal)fail("STALE_GENERATION");proposal={key:prefix+v.generation,raw:text};return proposal.key}return port.putBlob(text)}
 function writeStageHead(next){load();if(!proposal||next?.manifest?.key!==proposal.key||next.generation!==(head?.generation??0)+1)fail("STALE_GENERATION");const value={kind,head:next,raw:proposal.raw};try{store.commit([{id:key,version:doc?.version??null,value}])}catch(e){const actual=store.get(key);if(!actual||!same(actual.value,value)){loaded=false;throw e}doc=actual}head=JSON.parse(JSON.stringify(next));raw=proposal.raw;proposal=null;loaded=true}
 return {...port,readStageHead,writeStageHead,getBlob,putBlob};
}
return {createNativeStagePort};

})();
const nyanzNativeJournal_=(()=>{
// Native persistence: a stable document per business record, history entry,
// replay receipt, setting, notification, draft and media reference.
// Snapshot shape only describes logical schema/order, not a lookup index.
const {validateSnapshot,originalNamePlan}=M2;
const plain=v=>!!v&&typeof v==="object"&&!Array.isArray(v),id=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(v),gen=v=>Number.isSafeInteger(v)&&v>=0,sha=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v),copy=v=>JSON.parse(JSON.stringify(v)),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),ok=data=>({ok:true,data}),no=code=>({ok:false,code}),fail=code=>{throw Error(code)},assert=(x,code="INTEGRITY_ERROR")=>{if(!x)fail(code)};
const groups=["domain","medical","notes"],actors=["fixture-admin","fixture-member"],rowKey=g=>g==="domain"?"shards":"records",opKey=g=>g==="domain"?"operations":"ops",recordId=(t,k)=>"r-"+t+"-"+k,opId=(g,k)=>"o-"+g+"-"+k,mediaId=k=>"m-"+k;
const metaKeys=["id","name","mime","ext","size","sha256"],clean=m=>Object.fromEntries(metaKeys.map(k=>[k,m[k]]));
const allKinds=["head","record","history","concernHistory","conflict","operation","setting","notification","draft","media","aux"];
function createNativeFirestoreJournal({store,backend,mode,hash,hashBytes,byteSize,detectMedia,requestScope=()=>null,leanHead=false,maxCommittedBytes=24*1024*1024,maxCommittedCount=100,maxOriginalBytes=12*1024*1024}){
 assert(mode==="SYNTHETIC_ONLY"&&store&&backend&&[store.get,store.getMany,store.query,store.commit,backend.withLock,hash,hashBytes,byteSize,detectMedia].every(f=>typeof f==="function"),"DISABLED");
 const native=typeof backend.putOriginal==="function"&&typeof backend.getOriginal==="function",maxFile=maxOriginalBytes;
 let scope=null,memo=null,headMemo=null,mediaMemo=null,mediaBatchMemo=null,scheduleMemo=null;const clearRequestCache=()=>{scope=null;memo=null;headMemo=null;mediaMemo=null;mediaBatchMemo=null;scheduleMemo=null};
 function locked(fn){try{return backend.withLock(()=>{const s=requestScope();if(!s||s!==scope){clearRequestCache();scope=s}try{return fn()}finally{if(!s)clearRequestCache()}})}catch(e){const code=e?.message;return no(["BUSY","INTEGRITY_ERROR","INVALID_REFERENCE","SCHEMA_MISMATCH","MEDIA_NOT_CONNECTED","SIZE_LIMIT","WRITE_FAILED","OUTCOME_UNKNOWN","CONFLICT","FIRESTORE_QUOTA","FIRESTORE_ACCESS","STALE_GENERATION","UNSAFE_ROOT","ALREADY_INITIALIZED","RESTORE_MISMATCH","DIRECT_PERMISSION_UNAVAILABLE","DIRECT_LOGIN_REQUIRED","ORIGINAL_INTEGRITY","TRANSFER_OUTCOME_UNKNOWN","DRIVE_TRANSFER_FAILED"].includes(code)?code:"MAINTENANCE")}}
 const shapeOf=s=>({top:Object.keys(s),schemaVersion:s.schemaVersion,mode:s.mode,groups:Object.fromEntries(groups.map(g=>[g,{keys:Object.keys(s[g]),types:Object.keys(s[g][rowKey(g)]),generation:s[g].generation}])),notification:{keys:Object.keys(s.notifications),generation:s.notifications.generation,sequence:s.notifications.sequence,settings:Object.keys(s.notifications.settings),inbox:Object.keys(s.notifications.inbox)},drafts:s.drafts?{keys:Object.keys(s.drafts),generation:s.drafts.generation,owners:Object.keys(s.drafts.owners)}:null});
 function mediaRefs(s){const ids=new Set();function walk(v){if(!v||typeof v!=="object")return;if(Object.hasOwn(v,"attachmentId")&&!["sample-photo","sample-pdf","sample-video"].includes(v.attachmentId)){assert(id(v.attachmentId)&&v.attachmentId.startsWith("local-"),"INVALID_REFERENCE");ids.add(v.attachmentId)}for(const x of Object.values(v))walk(x)}walk(s);return ids}
 function access(s){const shared=mediaRefs({rows:groups.map(g=>s[g][rowKey(g)]),history:groups.map(g=>s[g].history),profiles:Object.values(s.notes.settings).map(x=>x.userProfile??null)}),out=Object.fromEntries(actors.map(a=>[a,new Set(shared)]));
  for(const g of groups){for(const c of s[g].conflicts){const a=c.actor??c.createdBy;if(out[a])for(const k of mediaRefs(c))out[a].add(k)}for(const e of Object.values(s[g][opKey(g)])){const a=JSON.parse(e.signature).actor;if(out[a])for(const k of mediaRefs(e.result))out[a].add(k)}}
  for(const a of actors)for(const k of mediaRefs(s.drafts?.owners[a]))out[a].add(k);
  return out
 }
 function verifyMeta(m){assert(m&&id(m.id)&&m.id.startsWith("local-")&&typeof m.name==="string"&&m.name.length>0&&m.name.length<=180&&!/[\x00-\x1f\x7f\\/:*?"<>|]/.test(m.name)&&typeof m.mime==="string"&&/^[a-z0-9]{1,8}$/.test(m.ext)&&gen(m.size)&&m.size>0&&m.size<=maxFile&&sha(m.sha256))}
 function inspect(m){assert(m&&m.bytes instanceof Uint8Array,"MEDIA_NOT_CONNECTED");const t=detectMedia(m.bytes,m.mime);assert(t&&t.mime===m.mime&&t.ext===m.ext);const v={id:m.id,name:m.name,mime:m.mime,ext:m.ext,size:m.bytes.length,sha256:hashBytes(m.bytes)};verifyMeta(v);return v}
 function checkRaw(m){verifyMeta(m);assert(native&&m.raw&&id(m.raw.key)&&m.raw.sha256===m.sha256&&m.raw.bytes===m.size);return m.raw}
 function readOriginalRow(m){const ref=checkRaw(m),b=backend.getOriginal(ref,m);assert(b instanceof Uint8Array&&b.length===m.size&&hashBytes(b)===m.sha256);return {id:m.id,name:m.name,mime:m.mime,ext:m.ext,bytes:b}}
 function storeOriginal(m,checked=null,verifiedStage=false){const v=checked??inspect(m);assert(native,"MEDIA_NOT_CONNECTED");const raw=m.raw??backend.putOriginal(v,m.bytes);const row={...v,raw};if(verifiedStage)checkRaw(row);else readOriginalRow(row);return row}
 function verifyMedia(s,media){const needed=mediaRefs(s),seen=new Set();let size=0;assert(media.length<=maxCommittedCount,"SIZE_LIMIT");for(const m of media){checkRaw(m);assert(needed.has(m.id)&&!seen.has(m.id),"INVALID_REFERENCE");seen.add(m.id);size+=m.size}assert(size<=maxCommittedBytes,"SIZE_LIMIT");assert(needed.size===seen.size,"MEDIA_NOT_CONNECTED");validateSnapshot(s,seen)}
 // Assign sparse stable order numbers. Retain the longest increasing
 // subsequence of old positions; ordinary edits only change the moved row.
 function orders(keys,old){
  const positions=keys.map(k=>old.get(k)?.value.order),tails=[],tailIndex=[],prev=new Array(keys.length).fill(-1);
  for(let i=0;i<keys.length;i++){const p=positions[i];if(!Number.isSafeInteger(p))continue;let lo=0,hi=tails.length;while(lo<hi){const m=(lo+hi)>>1;if(tails[m]<p)lo=m+1;else hi=m}prev[i]=lo?tailIndex[lo-1]:-1;tails[lo]=p;tailIndex[lo]=i}
  const fixed=new Set();for(let i=tailIndex.at(-1)??-1;i>=0;i=prev[i])fixed.add(i);
  const out=new Array(keys.length);let left=-1,leftValue=0;
  for(let right=0;right<=keys.length;right++){if(right<keys.length&&!fixed.has(right))continue;
   const end=right<keys.length?positions[right]:leftValue+(right-left)*1024;
   const begin=left<0?end-(right-left)*1024:leftValue,step=Math.floor((end-begin)/(right-left));
   if(step<1||!Number.isSafeInteger(end)||!Number.isSafeInteger(begin))return keys.map((_,i)=>(i+1)*1024);
   for(let j=left+1;j<right;j++)out[j]=begin+step*(j-left);if(right<keys.length)out[right]=end;
   left=right;leftValue=end
  }return out
 }
 function plan(s,media,prior=new Map()){
  verifyMedia(s,media);const rows=new Map(),put=(k,v)=>{assert(!rows.has(k));rows.set(k,v)},shape=shapeOf(s);
  const ordered=(arr,makeId,makeValue)=>{const keys=arr.map(makeId),pos=orders(keys,prior);keys.forEach((k,i)=>put(k,{...makeValue(arr[i],i),order:pos[i]}))};
  for(const g of groups){const x=s[g];for(const [type,items] of Object.entries(x[rowKey(g)]))ordered(items,r=>recordId(type,r.id),r=>({kind:"record",group:g,type,value:r}));
   for(const kind of ["history","conflict"]){const entries=x[kind==="history"?"history":"conflicts"],counts=new Map();ordered(entries,r=>{const h=kind==="history"?r.recordId+"-"+r.after.revision:(id(r.id)?r.id:hash(JSON.stringify(r))),n=counts.get(h)??0;counts.set(h,n+1);return (kind==="history"?"h-":"c-")+g+"-"+h+"-"+n},r=>({kind:kind==="history"&&r.type==="concern"&&r.before&&r.before.status!==r.after?.status?"concernHistory":kind,group:g,...(kind==="history"?{target:r.recordId}:{}),value:r}))}
   ordered(Object.entries(x[opKey(g)]),([k])=>opId(g,k),([key,value])=>({kind:"operation",group:g,key,value}))
  }
  ordered(Object.entries(s.notes.settings),([a])=>"s-"+a,([actor,value])=>({kind:"setting",actor,value}));
  for(const [actor,value] of Object.entries(s.notifications.settings))put("ns-"+actor,{kind:"aux",slot:"notification-setting",actor,value});
  for(const [actor,items] of Object.entries(s.notifications.inbox))ordered(items,r=>"n-"+actor+"-"+r.id,r=>({kind:"notification",actor,value:r}));
  if(s.drafts)for(const [actor,items] of Object.entries(s.drafts.owners))ordered(Object.entries(items),([k])=>"d-"+actor+"-"+k,([key,value])=>({kind:"draft",actor,key,value}));
  if(media.length){const rights=access(s);ordered(media,m=>mediaId(m.id),m=>({kind:"media",value:m,access:actors.filter(a=>rights[a].has(m.id))}))}
  return {shape,rows}
 }
 function reconstruct(shape,docs,{paged=false}={}){
  const list=(kind,pred=()=>true)=>docs.filter(d=>(d.value.kind===kind||kind==="history"&&d.value.kind==="concernHistory")&&pred(d.value)).sort((a,b)=>a.value.order-b.value.order||a.id.localeCompare(b.id)).map(d=>d.value);
  const obj=(keys,values)=>Object.fromEntries(keys.map(k=>{assert(Object.hasOwn(values,k));return [k,values[k]]}));
  const top={schemaVersion:shape.schemaVersion,mode:shape.mode};
  for(const g of groups){const h=shape.groups[g],v={generation:h.generation,[rowKey(g)]:Object.fromEntries(h.types.map(t=>[t,list("record",r=>r.group===g&&r.type===t).map(r=>r.value)])),history:list("history",r=>r.group===g).map(r=>r.value),conflicts:list("conflict",r=>r.group===g).map(r=>r.value),[opKey(g)]:Object.fromEntries(list("operation",r=>r.group===g).map(r=>[r.key,r.value]))};if(g==="notes")v.settings=Object.fromEntries(list("setting").map(r=>[r.actor,r.value]));top[g]=obj(h.keys,v)}
  const n=shape.notification;top.notifications=obj(n.keys,{generation:n.generation,sequence:n.sequence,settings:Object.fromEntries(n.settings.map(a=>{const r=docs.find(d=>d.value.kind==="aux"&&d.value.slot==="notification-setting"&&d.value.actor===a);assert(r);return [a,r.value.value]})),inbox:Object.fromEntries(n.inbox.map(a=>[a,list("notification",r=>r.actor===a).map(r=>r.value)]))});
  if(shape.drafts){const d=shape.drafts;top.drafts=obj(d.keys,{generation:d.generation,owners:Object.fromEntries(d.owners.map(a=>[a,Object.fromEntries(list("draft",r=>r.actor===a).map(r=>[r.key,r.value]))]))})}
  const snapshot=obj(shape.top,top),media=list("media").map(r=>r.value);
  if(!paged)verifyMedia(snapshot,media);
  return {snapshot,media}
 }
 // The incremental head is independent of the serialized backup format. A
 // count and SHA-256 accumulator bind the exact document IDs, values and order.
 const xor=(a,b)=>Array.from(a,(x,i)=>(parseInt(x,16)^parseInt(b[i],16)).toString(16)).join("");
 const rowHash=(key,value)=>hash(JSON.stringify([key,value]));
 const sortedCounts=o=>Object.fromEntries(Object.keys(o).filter(k=>o[k]>0).sort().map(k=>[k,o[k]]));
 const trashTypes=["visit","examination","concern","appointment","examinationPlan","calendarEvent","note","chartNumber","medicine","benefitUse"],trashed=v=>v?.kind==="record"&&trashTypes.includes(v.type)&&!!v.value.deletedAt;
 function indexStats(rows,digest=true){let rowDigest="0".repeat(64),rowCount=0,maxOrder=0,recordCounts={};for(const [key,v] of rows){if(digest)rowDigest=xor(rowDigest,rowHash(key,v));rowCount++;if(gen(v.order))maxOrder=Math.max(maxOrder,v.order);if(v.kind==="record")recordCounts[v.type]=(recordCounts[v.type]||0)+1}return {...(digest?{rowDigest}:{}),rowCount,maxOrder,recordCounts:sortedCounts(recordCounts)}}
 function changedStats(h,changes,prior){const digest=h.format==="native-v2";let {rowDigest,rowCount,maxOrder}=h;const recordCounts={...h.recordCounts};let trashCount=h.trashCount;for(const change of changes){const old=prior.get(change.id)?.value,v=change.value;if(old){if(digest)rowDigest=xor(rowDigest,rowHash(change.id,old));rowCount--;if(old.kind==="record")recordCounts[old.type]--;if(gen(trashCount)&&trashed(old))trashCount--}if(v){if(digest)rowDigest=xor(rowDigest,rowHash(change.id,v));rowCount++;if(gen(v.order))maxOrder=Math.max(maxOrder,v.order);if(v.kind==="record")recordCounts[v.type]=(recordCounts[v.type]||0)+1;if(gen(trashCount)&&trashed(v))trashCount++}}assert(gen(rowCount)&&gen(maxOrder)&&Object.values(recordCounts).every(gen));return {...(digest?{rowDigest}:{}),rowCount,maxOrder,recordCounts:sortedCounts(recordCounts),...(gen(h.trashCount)?{trashCount}: {})}}
 const isIndexedHead=h=>["native-v2","native-v3"].includes(h.format),mediaStats=media=>({mediaCount:media.length,mediaBytes:media.reduce((n,m)=>n+m.size,0)});
 function validHead(h){const v=h?.value;return !!v&&v.kind==="head"&&gen(v.generation)&&plain(v.shape)&&(v.format==="native-v1"?sha(v.snapshotHash)&&sha(v.mediaHash):isIndexedHead(v)&&gen(v.rowCount)&&gen(v.maxOrder)&&plain(v.recordCounts)&&Object.values(v.recordCounts).every(gen)&&(v.format==="native-v2"?sha(v.rowDigest)&&sha(v.mediaHash):gen(v.mediaCount)&&gen(v.mediaBytes)&&(!Object.hasOwn(v,"trashCount")||gen(v.trashCount))&&v.mediaCount<=maxCommittedCount&&v.mediaBytes<=maxCommittedBytes))}
 function verifyMediaHead(h,media){if(h.format==="native-v3"){const q=mediaStats(media);assert(q.mediaCount===h.mediaCount&&q.mediaBytes===h.mediaBytes)}else assert(hash(JSON.stringify(media.map(clean)))===h.mediaHash)}
 function head(){if(headMemo)return headMemo;const d=store.get("head");if(!d)return null;assert(validHead(d));headMemo=d;return d}
 function full(){
  if(memo)return memo;const docs=store.query({kinds:allKinds}),h=docs.find(d=>d.id==="head");assert(validHead(h));const data=reconstruct(h.value.shape,docs);
  verifyMediaHead(h.value,data.media);
  const records=new Map(docs.filter(d=>d.id!=="head").map(d=>[d.id,d]));
  if(h.value.format==="native-v1")assert(hash(JSON.stringify(data.snapshot))===h.value.snapshotHash);else{const x=indexStats([...records].map(([k,d])=>[k,d.value]),h.value.format==="native-v2");assert((h.value.format!=="native-v2"||x.rowDigest===h.value.rowDigest)&&x.rowCount===h.value.rowCount&&x.maxOrder<=h.value.maxOrder&&same(x.recordCounts,h.value.recordCounts))}
  if(gen(h.value.trashCount))assert([...records.values()].filter(d=>trashed(d.value)).length===h.value.trashCount);
  if(data.media.length){const rights=access(data.snapshot);for(const d of records.values())if(d.value.kind==="media")assert(same(d.value.access,actors.filter(a=>rights[a].has(d.value.value.id))))}
  headMemo=h;memo={...data,head:h,records,generation:h.value.generation};return memo
 }
 function readCurrent({metadataOnly=false}={}){return locked(()=>{const x=full();return ok({generation:x.generation,snapshot:copy(x.snapshot),media:metadataOnly?x.media.map(clean):x.media.map(readOriginalRow)})})}
 // Paged login reads current rows, not old operation receipts/conflict bodies.
 // Concern status history is retained by the existing gateway projection.
 function readViewCurrent(){return locked(()=>{if(memo){const x=memo;return ok({generation:x.generation,snapshot:copy(x.snapshot),media:x.media.map(clean)})}
  const docs=store.query({kinds:["head","record","concernHistory","setting","notification","draft","media","aux"]}),h=docs.find(d=>d.id==="head");assert(validHead(h));const x=reconstruct(h.value.shape,docs,{paged:true});headMemo=h;return ok({generation:h.value.generation,snapshot:x.snapshot,media:x.media.map(clean)})
 })}
 function prefetchForDelta(){return locked(()=>{full();return ok(true)})}
 function readGeneration(){return locked(()=>{const h=head();assert(h);return ok(h.value.generation)})}
 // Read one logical subset, never reconstruct the shared dataset for a narrow API.
 function readSettingsCurrent(actor){return locked(()=>{assert(actors.includes(actor),"INVALID_REFERENCE");const [h,d]=store.getMany(["head","s-"+actor]);assert(validHead(h)&&d?.value.kind==="setting"&&d.value.actor===actor);return ok({generation:h.value.generation,settings:copy(d.value.value)})})}
 function readDraftsCurrent(actor,key=null){return locked(()=>{assert(actors.includes(actor)&&(key===null||id(key)),"INVALID_REFERENCE");
  const docs=key===null?store.query({kinds:["head","draft"]}):store.getMany(["head","d-"+actor+"-"+key]).filter(Boolean),h=docs.find(d=>d.id==="head");assert(validHead(h));
  const own=docs.filter(d=>d.value.kind==="draft"&&d.value.actor===actor).sort((a,b)=>a.value.order-b.value.order).map(d=>{assert(d.id==="d-"+actor+"-"+d.value.key&&d.value.value.id===d.value.key);return copy(d.value.value)});
  if(key!==null)return own.length===1?ok(own[0]):no("NOT_FOUND");return ok({generation:h.value.generation,items:own})
 })}
 function readTypeCurrent(type){return locked(()=>{assert(id(type),"INVALID_REFERENCE");const h=head();assert(h);
  if(!isIndexedHead(h.value))return no("NOT_IMPLEMENTED");
  const rows=store.query({lookups:["type:"+type]});if(rows.length!==(h.value.recordCounts[type]??0))return no("NOT_IMPLEMENTED");
  assert(rows.every(d=>d.value.kind==="record"&&d.value.type===type&&d.value.value.type===type&&d.id===recordId(type,d.value.value.id)));
  const ordered=rows.sort((a,b)=>a.value.order-b.value.order||a.id.localeCompare(b.id)).map(d=>copy(d.value.value)).filter(r=>!r.deletedAt);
  if(type==="cat")ordered.sort((a,b)=>a.rank-b.rank);else if(["medicine","folder","tag","template","note"].includes(type))ordered.sort((a,b)=>a.rank-b.rank||a.id.localeCompare(b.id));
  return ok({generation:h.value.generation,items:ordered})
 })}
 function readRelationsCurrent(type,key){return locked(()=>{assert(id(type)&&id(key),"INVALID_REFERENCE");const [h,d]=store.getMany(["head",recordId(type,key)]);assert(validHead(h));if(!isIndexedHead(h.value))return no("NOT_IMPLEMENTED");if(!d||d.value.value.deletedAt)return no("NOT_FOUND");assert(d.value.kind==="record"&&d.value.type===type&&d.value.value.id===key);
  const rows=store.query({lookups:["rel:"+key]});assert(rows.every(x=>x.value.kind==="record"&&x.value.type==="relation"&&x.id===recordId("relation",x.value.value.id)));
  return ok({generation:h.value.generation,items:rows.sort((a,b)=>a.value.order-b.value.order).map(x=>copy(x.value.value)).filter(r=>!r.deletedAt&&((r.from.type===type&&r.from.id===key)||(r.to.type===type&&r.to.id===key)))})
 })}
 function readRecordCurrent(type,key){return locked(()=>{assert(id(type)&&id(key),"INVALID_REFERENCE");if(!["cat","hospital","visit","chartNumber","medicine","examinationType","appointmentPurpose","examination","concern","appointment","membership","examinationPlan","calendarEvent","benefitUse","relation","folder","tag","template","note","tagAssignment"].includes(type))return no("VALIDATION_ERROR");const ds=store.getMany(["head",recordId(type,key)]),h=ds[0],d=ds[1];assert(validHead(h));headMemo=h;if(!d)return no("NOT_FOUND");assert(d.value.kind==="record"&&d.value.value.id===key&&d.value.value.type===type);return ok({generation:h.value.generation,item:copy(d.value.value)})})}
 function readTrashCurrent(){return locked(()=>{const h=head();assert(h);if(h.value.format!=="native-v3"||!gen(h.value.trashCount))return no("NOT_IMPLEMENTED");if(h.value.trashCount===0)return ok({generation:h.value.generation,items:[]});const rows=store.query({lookups:["trash:all"]});if(rows.length!==h.value.trashCount)return no("NOT_IMPLEMENTED");assert(rows.every(d=>trashed(d.value)&&d.id===recordId(d.value.type,d.value.value.id)));const order=groups.flatMap(g=>h.value.shape.groups[g].types);rows.sort((a,b)=>order.indexOf(a.value.type)-order.indexOf(b.value.type)||a.value.order-b.value.order||a.id.localeCompare(b.id));return ok({generation:h.value.generation,items:rows.map(d=>copy(d.value.value))})})}
 function readHistoryCurrent({type,key,offset,limit,generation}){return locked(()=>{const [h,d]=store.getMany(["head",recordId(type,key)]);assert(validHead(h));headMemo=h;if(generation!==null&&generation!==h.value.generation)return no("STALE_GENERATION");if(!d)return no("NOT_FOUND");const trash=["visit","examination","concern","appointment","examinationPlan","calendarEvent","note","chartNumber","medicine","benefitUse"];if(d.value.value.deletedAt&&!trash.includes(type))return no("NOT_FOUND");const rows=store.query({target:key}).filter(x=>["history","concernHistory"].includes(x.value.kind)&&x.value.value.type===type).sort((a,b)=>b.value.order-a.value.order).map(x=>x.value.value);const items=[];let bytes=0;for(const x of rows.slice(offset,offset+limit)){const n=byteSize(JSON.stringify(x));if(n>2*1024*1024)return no("PAGE_ITEM_TOO_LARGE");if(items.length&&bytes+n>2*1024*1024)break;items.push(x);bytes+=n}return ok({generation:h.value.generation,total:rows.length,offset,nextOffset:offset+items.length<rows.length?offset+items.length:null,items})})}
 function readConflictsCurrent(actor){return locked(()=>{assert(actors.includes(actor),"INVALID_REFERENCE");const docs=store.query({kinds:["head","conflict"]}),h=docs.find(d=>d.id==="head");assert(validHead(h));const rows=docs.filter(d=>d.value.kind==="conflict").map(d=>{assert(groups.includes(d.value.group)&&plain(d.value.value));return d.value.value}).filter(c=>(c.actor??c.createdBy)===actor).map(copy);return ok({generation:h.value.generation,snapshot:null,conflicts:rows})})}
 function readOperationCurrent(actor,key){return locked(()=>{const ds=store.getMany(["head",...groups.map(g=>opId(g,key))]),h=ds[0],rows=ds.slice(1).filter(Boolean);assert(validHead(h)&&rows.length<=1);headMemo=h;if(!rows.length)return no("NOT_FOUND");const entry=rows[0].value.value,sig=JSON.parse(entry.signature);if(sig.actor!==actor||sig.internalFor)return no("NOT_FOUND");return ok({generation:h.value.generation,entry:copy(entry)})})}
 // Internal quota/staging inventory, never exposed as another actor\x27s media list.
 function readMediaInventoryCurrent({compact=false}={}){return locked(()=>{if(compact&&leanHead){const h=head();assert(h);if(h.value.format==="native-v3")return ok({snapshot:null,generation:h.value.generation,media:[],mediaQuota:{count:h.value.mediaCount,bytes:h.value.mediaBytes}})}const docs=store.query({kinds:["head","media"]}),h=docs.find(d=>d.id==="head");assert(validHead(h));headMemo=h;const rows=docs.filter(d=>d.id!=="head").sort((a,b)=>a.value.order-b.value.order).map(d=>{assert(d.value.kind==="media"&&d.id===mediaId(d.value.value.id));checkRaw(d.value.value);return clean(d.value.value)});assert(rows.length<=maxCommittedCount&&rows.reduce((n,m)=>n+m.size,0)<=maxCommittedBytes);verifyMediaHead(h.value,rows);return ok({snapshot:null,generation:h.value.generation,media:rows})})}
 function readCommittedIdsCurrent(ids,generation){return locked(()=>{assert(Array.isArray(ids)&&ids.length<=101&&ids.every(k=>id(k)&&k.startsWith("local-")),"INVALID_REFERENCE");const h=head();assert(h);if(h.value.generation!==generation)return no("STALE_GENERATION");const keys=[...new Set(ids)].map(mediaId),out=[];for(let i=0;i<keys.length;i+=100){const rows=store.getMany(keys.slice(i,i+100));for(const d of rows){if(!d)continue;assert(d.value.kind==="media"&&d.id===mediaId(d.value.value.id));checkRaw(d.value.value);out.push(clean(d.value.value))}}return ok(out)})}
 function readMediaCurrent(actor){return locked(()=>{const h=head();assert(h);const rows=store.query({kinds:["media"]});return ok({generation:h.value.generation,media:rows.filter(d=>d.value.access.includes(actor)).sort((a,b)=>a.value.order-b.value.order).map(d=>clean(d.value.value))})})}
 function readMediaItemCurrent(actor,key){return locked(()=>{assert(actors.includes(actor)&&id(key)&&key.startsWith("local-"),"INVALID_REFERENCE");const [h,d]=store.getMany(["head",mediaId(key)]);assert(validHead(h));headMemo=h;if(!d)return ok({generation:h.value.generation,media:[]});assert(d.value.kind==="media"&&d.value.value.id===key&&Array.isArray(d.value.access));if(!d.value.access.includes(actor))return ok({generation:h.value.generation,media:[]});checkRaw(d.value.value);if(scope)mediaMemo=d;return ok({generation:h.value.generation,media:[clean(d.value.value)]})})}
 function readMediaItemsCurrent(actor,keys){return locked(()=>{assert(actors.includes(actor)&&Array.isArray(keys)&&keys.length>=1&&keys.length<=4&&new Set(keys).size===keys.length&&keys.every(k=>id(k)&&k.startsWith("local-")),"INVALID_REFERENCE");const [h,...rows]=store.getMany(["head",...keys.map(mediaId)]);assert(validHead(h));headMemo=h;const media=[];for(let i=0;i<rows.length;i++){const d=rows[i];if(!d)continue;assert(d.value.kind==="media"&&d.value.value.id===keys[i]&&Array.isArray(d.value.access));if(!d.value.access.includes(actor))continue;checkRaw(d.value.value);media.push(clean(d.value.value))}if(scope)mediaBatchMemo=new Map(rows.filter(Boolean).map(d=>[d.id,d]));return ok({generation:h.value.generation,media})})}
 function original(key,generation,fn){return locked(()=>{const h=head();assert(h);if(h.value.generation!==generation)return no("STALE_GENERATION");const d=mediaMemo?.id===mediaId(key)?mediaMemo:mediaBatchMemo?.get(mediaId(key))??store.get(mediaId(key));if(!d)return no("NOT_FOUND");assert(d.value.kind==="media");return fn(d.value.value,d.value.access)})}
 const readOriginal=(key,g)=>original(key,g,m=>ok(readOriginalRow(m)));
 // Native display client independently checks SHA-256 of received bytes. Provider checksum substitutes for the server digest when available; backup/restore keep strict readOriginal.
 const readOriginalForDisplay=(key,g)=>original(key,g,m=>{const ref=checkRaw(m),bytes=typeof backend.getOriginalForDisplay==="function"?backend.getOriginalForDisplay(ref,m):null;if(bytes===null)return ok(readOriginalRow(m));assert(bytes instanceof Uint8Array&&bytes.length===m.size);return ok({id:m.id,name:m.name,mime:m.mime,ext:m.ext,bytes})});
 const readOriginalRange=(key,g,offset,length)=>original(key,g,m=>{const ranged=typeof backend.getOriginalRange==="function";if(!gen(offset)||!gen(length)||length<1||length>(ranged?(backend.rangeReadLimit??2*1024*1024):131072)||offset>=m.size)return no("VALIDATION_ERROR");if(ranged){const bytes=backend.getOriginalRange(checkRaw(m),m,offset,Math.min(length,m.size-offset));assert(bytes instanceof Uint8Array&&bytes.length===Math.min(length,m.size-offset));return ok({bytes})}if(m.size>24*1024*1024)return no("NOT_IMPLEMENTED");return ok({bytes:readOriginalRow(m).bytes.slice(offset,offset+length)})});
 const readOriginalLink=(key,g,actor)=>original(key,g,(m,readers)=>{if(typeof backend.openOriginal!=="function")return no("NOT_IMPLEMENTED");if(!Array.isArray(readers)||!readers.includes(actor))return no("NOT_FOUND");return backend.openOriginal(checkRaw(m),m,actor,readers)});
 const readOriginalThumbnail=(key,g)=>original(key,g,m=>{if(typeof backend.getOriginalThumbnail!=="function")return no("THUMBNAIL_NOT_FOUND");const b=backend.getOriginalThumbnail(checkRaw(m),m),t=b&&detectMedia(b);return b&&t&&["image/jpeg","image/png"].includes(t.mime)?ok({bytes:b,mime:t.mime}):no("THUMBNAIL_NOT_FOUND")});
 function collect(s,prior,lookup){const needed=mediaRefs(s),out=[],old=new Map(prior.map(m=>[m.id,m]));for(const k of needed){const m=old.get(k);if(m)out.push(m);else{const v=lookup(k);assert(v&&v.id===k,"MEDIA_NOT_CONNECTED");if(typeof v.verifiedOriginal==="function"){const z=v.verifiedOriginal(),m={id:v.id,name:v.name,mime:v.mime,ext:v.ext,size:v.size,sha256:z.raw.sha256};assert(z.raw===v.raw);checkRaw({...m,raw:z.raw});out.push(storeOriginal({...m,raw:z.raw,bytes:z.bytes},m,true))}else out.push(storeOriginal(v))}}return out}
 function nextHead(s,media,generation,shape,rows,old=null,changes=[]){const format=old?.head.value.format??(leanHead?"native-v3":"native-v2"),base={kind:"head",format,generation,shape,...(format==="native-v3"?{...mediaStats(media),trashCount:[...rows.values()].filter(trashed).length}:{mediaHash:hash(JSON.stringify(media.map(clean)))})};return format==="native-v1"?{...base,snapshotHash:hash(JSON.stringify(s))}:{...base,...(old?changedStats(old.head.value,changes,old.records):indexStats(rows,format==="native-v2"))}}
 // v3 counters are not a unique commit receipt. On ambiguous transport failure,
 // confirm the intended changed rows only, rather than assuming equal counters
 // prove this request won. The successful path performs no additional reads.
 function publish(changes,previous,next){try{store.commit(changes);return ok(true)}catch(e){if(e.message==="SIZE_LIMIT"||e.message==="FIRESTORE_QUOTA"||e.message==="FIRESTORE_ACCESS")throw e;const actual=store.get("head");if(!actual||!same(actual.value,next)){if(actual&&previous&&same(actual.value,previous.value))return no(e.message==="CONFLICT"?"STALE_GENERATION":e.message==="WRITE_FAILED"?"WRITE_FAILED":"OUTCOME_UNKNOWN");return no("OUTCOME_UNKNOWN")}if(next.format==="native-v3"){const targets=changes.filter(c=>c.id!=="head");for(let i=0;i<targets.length;i+=100){const batch=targets.slice(i,i+100),rows=store.getMany(batch.map(c=>c.id));if(!batch.every((c,k)=>c.value===null?rows[k]===null:rows[k]&&same(rows[k].value,c.value)))return no("OUTCOME_UNKNOWN")}}return ok(true)}}
 function shareChangedMedia(changes,prior){
  if(typeof backend.shareOriginal!=="function")return;
  for(const c of changes){
   const old=prior.get(c.id)?.value,v=c.value;
   if(v?.kind==="media"&&(!old||!same(old.access,v.access))){
    backend.shareOriginal(checkRaw(v.value),v.value,v.access);
   }else if(v===null&&old?.kind==="media"){
    backend.shareOriginal(checkRaw(old.value),old.value,[]);
   }
  }
 }
 function write(s,media,old,generation){
  const prior=old?.records??new Map(),p=plan(s,media,prior),changes=[];
  for(const [k,v] of p.rows){const before=prior.get(k);if(!before||!same(before.value,v))changes.push({id:k,version:before?.version??null,value:v})}
  for(const [k,v] of prior)if(!p.rows.has(k))changes.push({id:k,version:v.version,value:null});
  const h=nextHead(s,media,generation,p.shape,p.rows,old,changes);changes.push({id:"head",version:old?.head.version??null,value:h});
  assert(changes.length<=450,"SIZE_LIMIT");
  shareChangedMedia(changes,prior);
  const published=publish(changes,old?.head??null,h);if(!published.ok)return published;
  // A Firestore atomic commit is the durability boundary. No reread of each
  // immutable row, no manifest graph, no second publication.
  headMemo=null;memo=null;mediaMemo=null;
  if(scope){headMemo={id:"head",value:h};memo={snapshot:copy(s),media:copy(media),generation,head:headMemo,records:null}}
  if(media.length&&typeof backend.renameOriginal==="function")try{const before=new Set((old?.media??[]).map(m=>m.id)),added=media.filter(m=>!before.has(m.id));if(added.length){const names=originalNamePlan(s,media,hash);for(const m of added)backend.renameOriginal(m.raw,m,names.get(m.id))}}catch{}
  return ok({generation})
 }
 function commit(s,expected,lookup=()=>null){return locked(()=>{let x=full();if(!x.records){memo=null;x=full()}if(x.generation!==expected)return no("STALE_GENERATION");if(x.snapshot.drafts&&!s.drafts)s={...s,drafts:x.snapshot.drafts};if(same(s,x.snapshot))return ok({generation:expected});for(const k of [...groups,"notifications"])assert(s[k].generation>=x.snapshot[k].generation,"STALE_GENERATION");if(s.drafts)assert(s.drafts.generation>=(x.snapshot.drafts?.generation??0),"STALE_GENERATION");return write(s,collect(s,x.media,lookup),x,expected+1)})}
 function initialize(s,lookup=()=>null){return locked(()=>{if(head()||store.get("restore"))return no("ALREADY_INITIALIZED");return write(s,collect(s,[],lookup),null,0)})}
 // The owner scheduler depends on cats, reservations, plans, memberships,
 // benefit uses, relations and notification state. It never needs old ledgers.
 function readScheduledCurrent({daily=false,targetedOnly=false}={}){return locked(()=>{
  const h=head();assert(validHead(h));if(!isIndexedHead(h.value)||!scope)return no("NOT_IMPLEMENTED");const compact=h.value.format==="native-v3",targeted=compact&&(daily||targetedOnly),docs=store.query({kinds:[...(!targeted?["notification"]:[]),"aux","setting",...(!compact?["media"]:[])]});
  const types=["cat","appointment","examinationPlan","membership","benefitUse","relation"],rows=store.query({lookups:types.map(t=>"type:"+t)});
  for(const type of types)if(rows.filter(d=>d.value.type===type).length!==(h.value.recordCounts[type]??0))return no("NOT_IMPLEMENTED");
  assert(rows.every(d=>d.value.kind==="record"&&types.includes(d.value.type)&&d.id===recordId(d.value.type,d.value.value.id)&&d.value.value.type===d.value.type));
  const data=reconstruct(h.value.shape,[...docs,...rows],{paged:true}),media=data.media.map(m=>{checkRaw(m);return clean(m)});
  if(!compact)verifyMediaHead(h.value,media);
  scheduleMemo={head:h,before:copy(data.snapshot.notifications),targeted};return ok({generation:h.value.generation,snapshot:data.snapshot,media,...(compact?{mediaQuota:{count:h.value.mediaCount,bytes:h.value.mediaBytes}}:{})})
 })}
 function commitScheduledNotifications(next,expected){return locked(()=>{
  const m=scheduleMemo;scheduleMemo=null;if(!m||m.head.value.generation!==expected)return no("STALE_GENERATION");
  const h=m.head,before=m.before;assert(same(next.settings,before.settings)&&gen(next.sequence)&&gen(next.generation));
  let additions=[];for(const a of actors){assert(next.inbox[a].length>=before.inbox[a].length&&same(next.inbox[a].slice(0,before.inbox[a].length),before.inbox[a]));for(const n of next.inbox[a].slice(before.inbox[a].length)){assert(n.userId===a&&/^notification-[1-9][0-9]*$/.test(n.id));additions.push(n)}}
  if(!additions.length){assert(same(next,before));return ok({generation:expected})}
  additions.sort((a,b)=>Number(a.id.slice(13))-Number(b.id.slice(13)));assert(next.sequence===before.sequence+additions.length&&next.generation>before.generation&&additions.every((n,i)=>Number(n.id.slice(13))===before.sequence+i+1));
  // A daily native-v3 scan does not load old notifications. Check only the
  // dedupe keys of due candidates under the same request lock, then assign
  // contiguous IDs to genuinely new notifications. No new index or data migration.
  if(m.targeted){const lookup=n=>"notify:"+n.userId+":"+n.dedupeKey,keys=additions.map(lookup),existing=new Set();assert(new Set(keys).size===keys.length);for(let i=0;i<keys.length;i+=30){const batch=keys.slice(i,i+30),rows=store.query({lookups:batch});for(const d of rows){const n=d.value.value,k=lookup(n);assert(d.value.kind==="notification"&&d.value.actor===n.userId&&actors.includes(n.userId)&&d.id==="n-"+n.userId+"-"+n.id&&batch.includes(k)&&!existing.has(k));existing.add(k)}}additions=additions.filter(n=>!existing.has(lookup(n))).map((n,i)=>({...n,id:"notification-"+(before.sequence+i+1)}));if(!additions.length)return ok({generation:expected,created:0})}
  assert(additions.length<450,"SIZE_LIMIT");let order=h.value.maxOrder;
  const changes=additions.map(n=>{order+=1024;assert(gen(order));return {id:"n-"+n.userId+"-"+n.id,version:null,value:{kind:"notification",actor:n.userId,value:n,order}}});
  const generation=expected+1,shape=copy(h.value.shape);shape.notification.generation=m.targeted?before.generation+1:next.generation;shape.notification.sequence=m.targeted?before.sequence+additions.length:next.sequence;
  const headNext={...h.value,generation,shape,...changedStats(h.value,changes,new Map())};
  const published=publish([...changes,{id:"head",version:h.version,value:headNext}],h,headNext);if(!published.ok)return published;
  memo=null;headMemo=null;mediaMemo=null;return ok({generation,...(m.targeted?{created:additions.length}:{})})
 })}
 // Notifications need their own preferences/inbox only; never rebuild medical records or old ledgers.
 function tryNotificationCommand({actor,action,payload={},deltaBase=null,notificationPatch=false,prepare}){
  return locked(()=>{
   assert(actors.includes(actor)&&typeof prepare==="function","INVALID_REFERENCE");
   if(action==="notification.settings.get"){const [h,...prefs]=store.getMany(["head",...actors.map(a=>"ns-"+a)]);assert(validHead(h));const settings={};for(let i=0;i<actors.length;i++){const a=actors[i],d=prefs[i];assert(d?.value.kind==="aux"&&d.value.slot==="notification-setting"&&d.value.actor===a);settings[a]=copy(d.value.value)}const shape=h.value.shape.notification,before={generation:shape.generation,sequence:shape.sequence,settings,inbox:Object.fromEntries(actors.map(a=>[a,[]]))},prepared=prepare(before);if(!prepared?.ok)return prepared??no("INTEGRITY_ERROR");return ok({result:prepared.result,generation:h.value.generation,notificationGeneration:shape.generation})}
   const narrow=leanHead&&notificationPatch&&["notification.mark","notification.settings.update","notification.settings.reset"].includes(action),markId=payload.id;
   if(narrow&&action==="notification.mark"&&!/^notification-[1-9][0-9]*$/.test(markId??""))return no("VALIDATION_ERROR");
   const docs=(narrow?store.getMany(["head",...actors.map(a=>"ns-"+a),...(action==="notification.mark"?["n-"+actor+"-"+markId]:[])]):store.query({kinds:["head","notification","aux"]})).filter(Boolean),h=docs.find(d=>d.id==="head");assert(validHead(h));
   if(!isIndexedHead(h.value)||h.value.format!=="native-v3"&&deltaBase!==null&&deltaBase!==h.value.generation)return no("NOT_IMPLEMENTED");
   const shape=h.value.shape.notification,settings={},inbox={};
   const prior=new Map(docs.filter(d=>d.id!=="head").map(d=>[d.id,d]));
   for(const a of actors){
    const pref=prior.get("ns-"+a);assert(pref?.value.kind==="aux"&&pref.value.slot==="notification-setting"&&pref.value.actor===a);
    settings[a]=copy(pref.value.value);inbox[a]=docs.filter(d=>d.value.kind==="notification"&&d.value.actor===a).sort((a,b)=>a.value.order-b.value.order).map(d=>{assert(d.id==="n-"+a+"-"+d.value.value.id&&d.value.value.userId===a);return copy(d.value.value)});
   }
   assert(docs.filter(d=>d.value.kind==="notification").length===actors.reduce((n,a)=>n+inbox[a].length,0));
   const before={generation:shape.generation,sequence:shape.sequence,settings,inbox},prepared=prepare(copy(before));
   if(!prepared?.ok)return prepared??no("INTEGRITY_ERROR");
   if(!prepared.snapshot)return ok({result:prepared.result,generation:h.value.generation,notificationGeneration:before.generation});
   const next=prepared.snapshot,other=actors.find(a=>a!==actor);
   assert(next.sequence===before.sequence&&gen(next.generation)&&next.generation>=before.generation&&same(next.settings[other],before.settings[other])&&same(next.inbox[other],before.inbox[other]));
   const changes=[],pref=prior.get("ns-"+actor);
   if(!same(before.settings[actor],next.settings[actor]))changes.push({id:pref.id,version:pref.version,value:{...pref.value,value:next.settings[actor]}});
   assert(next.inbox[actor].length===before.inbox[actor].length);
   for(let i=0;i<next.inbox[actor].length;i++){const a=before.inbox[actor][i],b=next.inbox[actor][i];assert(a.id===b.id&&same({...a,readAt:b.readAt},b));if(!same(a,b)){const d=prior.get("n-"+actor+"-"+a.id);assert(d);changes.push({id:d.id,version:d.version,value:{...d.value,value:b}})}}
   if(!changes.length){assert(next.generation===before.generation);return ok({result:prepared.result,generation:h.value.generation,notificationGeneration:before.generation,delta:{baseGeneration:h.value.generation,generation:h.value.generation,actor,shared:{}}})}
   assert(next.generation>before.generation);if(changes.length>=450)return no("NOT_IMPLEMENTED");
   const generation=h.value.generation+1,nextShape=copy(h.value.shape);nextShape.notification.generation=next.generation;
   const headNext={...h.value,generation,shape:nextShape,...changedStats(h.value,changes,prior)};
   const published=publish([...changes,{id:"head",version:h.version,value:headNext}],h,headNext);if(!published.ok)return published;
   memo=null;headMemo=null;mediaMemo=null;
   return ok({result:prepared.result,generation,notificationGeneration:next.generation,delta:{baseGeneration:h.value.generation,generation,actor,shared:{},...(narrow?{notificationPatch:{generation:next.generation,sequence:next.sequence,...(!same(before.settings[actor],next.settings[actor])?{settings:next.settings[actor]}:{}),...(action==="notification.mark"?{upsert:next.inbox[actor]}:{})}}:{notification:{generation:next.generation,sequence:next.sequence,settings:next.settings[actor],inbox:next.inbox[actor]}})}})
  })
 }
 // Personal preferences are independent of medical history. The same
 // notes model validates the patch against only required master/target rows.
 function trySettingsWrite({actor,req,dependencies,deltaBase=null,prepare}){
  return locked(()=>{
   assert(actors.includes(actor)&&id(req.operationId)&&Array.isArray(dependencies)&&typeof prepare==="function","INVALID_REFERENCE");
   if(Object.hasOwn(req.patch??{},"userProfile"))return no("NOT_IMPLEMENTED");
   const ops=groups.map(g=>opId(g,req.operationId)),keys=[...new Set(["head",...ops,...actors.flatMap(a=>["s-"+a,"ns-"+a]),...dependencies.map(d=>recordId(d.type,d.id))])];
   if(keys.length>100)return no("NOT_IMPLEMENTED");
   const values=store.getMany(keys),map=new Map(keys.map((k,i)=>[k,values[i]])),h=map.get("head");assert(validHead(h));
   if(!isIndexedHead(h.value)||h.value.format!=="native-v3"&&deltaBase!==null&&deltaBase!==h.value.generation)return no("NOT_IMPLEMENTED");
   const signature=JSON.stringify({actor,request:req}),prior=ops.map(k=>map.get(k)).filter(Boolean);assert(prior.length<=1);
   if(prior.length){const d=prior[0],entry=d.value.value;if(d.id!==opId("notes",req.operationId)||entry.signature!==signature)return no("OPERATION_MISMATCH");if(!entry.result?.ok)return no("NOT_IMPLEMENTED");return ok({entry:copy(entry),delta:{baseGeneration:h.value.generation,generation:h.value.generation,actor,shared:{}}})}
   const docs=values.filter(d=>d&&["record","setting","aux"].includes(d.value.kind)),before=reconstruct(h.value.shape,docs,{paged:true}).snapshot,prepared=prepare(copy(before));
   if(!prepared?.ok)return prepared??no("INTEGRITY_ERROR");
   const next=prepared.snapshot,entry=prepared.entry,old=before.notes.settings[actor],updated=next.notes.settings[actor],other=actors.find(a=>a!==actor);
   if(!entry?.result?.ok||entry.signature!==signature||!same(entry.result.data,updated)||updated.revision!==old.revision+1||!same(updated.userProfile??null,old.userProfile??null))return no("NOT_IMPLEMENTED");
   if(!same(before.domain,next.domain)||!same(before.medical,next.medical)||!same(before.notifications,next.notifications)||next.notes.generation!==before.notes.generation+1||!same(before.notes.records,next.notes.records)||!same(before.notes.history,next.notes.history)||!same(before.notes.conflicts,next.notes.conflicts)||!same(before.notes.settings[other],next.notes.settings[other])||!same(next.notes.ops,{[req.operationId]:entry}))return no("NOT_IMPLEMENTED");
   const pref=map.get("s-"+actor);assert(pref?.value.kind==="setting"&&pref.value.actor===actor);
   const order=h.value.maxOrder+1024;assert(gen(order));
   const changes=[{id:pref.id,version:pref.version,value:{...pref.value,value:updated}},{id:opId("notes",req.operationId),version:null,value:{kind:"operation",group:"notes",key:req.operationId,value:entry,order}}];
   const generation=h.value.generation+1,shape=copy(h.value.shape);shape.groups.notes.generation=next.notes.generation;
   const headNext={...h.value,generation,shape,...changedStats(h.value,changes,new Map([[pref.id,pref]]))};
   const published=publish([...changes,{id:"head",version:h.version,value:headNext}],h,headNext);if(!published.ok)return published;
   memo=null;headMemo=null;mediaMemo=null;
   return ok({entry,delta:{baseGeneration:h.value.generation,generation,actor,shared:{notes:{generation:next.notes.generation,rows:{},history:{unchanged:true}}},settings:updated}})
  })
 }
 // Bounded ordinary saves: no historical or unrelated record query. The
 // same business model validates a mini snapshot of just the required rows.
 // All cases not proven independent fall back BEFORE any write.
 // Ordinary soft delete and restore: preserve all old history and originals, only append a new event.
 // Scope current types and dependencies for commands whose business models never consult old history.
 function readScopedCommand(actor,action,p){return locked(()=>{
  const writable={"folder.remove":["folder","note"],"template.remove":["template"],"tags.set":["tagAssignment"],"tags.merge":["tag","tagAssignment","note"],"tags.remove":["tag","tagAssignment","note"],"note.duplicate":["note"],"relation.link":["relation"],"relation.unlink":["relation"],"benefit.use":["benefitUse"],"cat.appearance":["cat"],"record.move":[p.target?.type]};
  const readonly=action==="tags.get"||action==="benefit.list",writeTypes=readonly?[]:Object.hasOwn(writable,action)?writable[action]:null;
  if(!actors.includes(actor)||!writeTypes||!readonly&&!id(p.operationId)||writeTypes.some(t=>!["folder","note","template","tag","tagAssignment","relation","benefitUse","cat","medicine"].includes(t)))return no("NOT_IMPLEMENTED");
  const h=head();assert(validHead(h));if(h.value.format!=="native-v3")return no("NOT_IMPLEMENTED");
  const other=actors.find(a=>a!==actor),typeSet=new Set(writeTypes),keys=new Set(actors.flatMap(a=>["s-"+a,"ns-"+a])),add=(t,k)=>{if(id(t)&&id(k)&&groups.some(g=>h.value.shape.groups[g].types.includes(t)))keys.add(recordId(t,k))};
  if(!readonly)for(const g of groups)keys.add(opId(g,p.operationId));
  if(["tags.set","tags.get"].includes(action)){typeSet.add("tagAssignment");if(action==="tags.set")typeSet.add("tag");add(p.target?.type,p.target?.id)}
  if(action==="benefit.use"||action==="benefit.list"){typeSet.add("benefitUse");add("membership",p.membershipId)}
  if(action==="relation.link"){typeSet.add("cat");add(p.from?.type,p.from?.id);add(p.to?.type,p.to?.id)}
  const rows=typeSet.size?store.query({lookups:[...typeSet].map(t=>"type:"+t)}):[];
  for(const t of typeSet)if(rows.filter(d=>d.value.type===t).length!==(h.value.recordCounts[t]??0))return no("NOT_IMPLEMENTED");
  assert(rows.every(d=>d.value.kind==="record"&&typeSet.has(d.value.type)&&d.id===recordId(d.value.type,d.value.value.id)));
  if(["tags.merge","tags.remove"].includes(action)){const source=action==="tags.merge"?p.sourceId:p.id;for(const d of rows)if(d.value.type==="tagAssignment"&&d.value.value.tagIds.includes(source))add(d.value.value.target.type,d.value.value.target.id)}
  if(action==="relation.unlink"){const rel=rows.find(d=>d.value.type==="relation"&&d.value.value.id===p.id)?.value.value;if(rel)add(rel.from.type,rel.from.id)}
  const prior=new Map(rows.map(d=>[d.id,d]));
  const fetch=()=>{const pending=[...keys].filter(k=>!prior.has(k));if(pending.length>100)return false;const found=store.getMany(pending);for(let i=0;i<pending.length;i++)prior.set(pending[i],found[i]);return true};
  if(!fetch())return no("NOT_IMPLEMENTED");
  if(action==="relation.link"){const a=prior.get(recordId(p.from?.type,p.from?.id))?.value.value;if(a?.type==="benefitUse"){add("membership",a.membershipId);if(!fetch())return no("NOT_IMPLEMENTED")}}
  if(!readonly){const notifications=store.query({lookups:["notify:"+other+":other_update:"+p.operationId]});assert(notifications.length<=1&&notifications.every(d=>d.value.kind==="notification"&&d.value.actor===other&&d.value.value.dedupeKey==="other_update:"+p.operationId));for(const d of notifications)prior.set(d.id,d)}
  const docs=[...prior.values()].filter(Boolean),snapshot=reconstruct(h.value.shape,docs,{paged:true}).snapshot;
  return ok({generation:h.value.generation,snapshot,media:[],scoped:{head:h,prior,snapshot:copy(snapshot),writeTypes,action,operationId:p.operationId,actor}})
 })}
 function commitScopedCommand(next,expected,c,deltaBase=null){return locked(()=>{
  if(!c||c.head.value.format!=="native-v3"||c.head.value.generation!==expected)return no("STALE_GENERATION");
  const h=c.head,before=c.snapshot,prior=c.prior,changes=[],changedRecords=new Map(),createdIds=[],writeTypes=new Set(c.writeTypes);let cursor=h.value.maxOrder;const pos=()=>{cursor+=1024;assert(gen(cursor));return cursor};
  const known=mediaRefs(before);if([...mediaRefs(next)].some(k=>!known.has(k)))return no("MEDIA_NOT_CONNECTED");
  for(const g of groups){const a=before[g],b=next[g];assert(gen(b.generation)&&b.generation>=a.generation&&same(a.conflicts,b.conflicts),"INTEGRITY_ERROR");
   for(const t of h.value.shape.groups[g].types){const x=a[rowKey(g)][t],y=b[rowKey(g)][t];if(same(x,y))continue;assert(writeTypes.has(t)&&x.every(r=>y.some(z=>z.id===r.id))&&new Set(y.map(r=>r.id)).size===y.length,"INTEGRITY_ERROR");const old=new Map(x.map(r=>[r.id,r])),ids=y.map(r=>recordId(t,r.id)),positions=orders(ids,prior);for(let i=0;i<y.length;i++){const r=y[i],k=ids[i],d=prior.get(k),prev=old.get(r.id);if(!prev){assert(r.revision===1&&!d,"INTEGRITY_ERROR");createdIds.push(r.id)}else if(!same(prev,r)){assert(r.revision===prev.revision+1,"INTEGRITY_ERROR")}const value={kind:"record",group:g,type:t,value:r,order:positions[i]};if(!d||!same(d.value,value))changes.push({id:k,version:d?.version??null,value});if(!prev||!same(prev,r))changedRecords.set(k,{before:prev??null,after:r})}}
   const oldOps=a[opKey(g)],newOps=b[opKey(g)];assert(Object.entries(oldOps).every(([k,x])=>same(newOps[k],x)));for(const [k,x] of Object.entries(newOps)){if(Object.hasOwn(oldOps,k))continue;assert(k===c.operationId&&JSON.parse(x.signature).actor===c.actor&&x.result.ok,"INTEGRITY_ERROR");changes.push({id:opId(g,k),version:null,value:{kind:"operation",group:g,key:k,value:x,order:pos()}})}
   assert(!a.history.length);for(const event of b.history){const k=recordId(event.type,event.recordId),r=changedRecords.get(k);assert(r&&event.actor===c.actor&&same(event.before,r.before)&&same(event.after,r.after),"INTEGRITY_ERROR");changedRecords.delete(k);changes.push({id:"h-"+g+"-"+event.recordId+"-"+event.after.revision+"-0",version:null,value:{kind:event.type==="concern"&&event.before&&event.before.status!==event.after.status?"concernHistory":"history",group:g,target:event.recordId,value:event,order:pos()}})}
  }
  assert(changedRecords.size===0&&createdIds.length<=100&&new Set(createdIds).size===createdIds.length,"INTEGRITY_ERROR");
  const collisionKeys=createdIds.flatMap(k=>groups.flatMap(g=>h.value.shape.groups[g].types.map(t=>recordId(t,k))));for(let i=0;i<collisionKeys.length;i+=100)if(store.getMany(collisionKeys.slice(i,i+100)).some(Boolean))return no("STALE_GENERATION");
  for(const a of actors){const old=before.notes.settings[a],value=next.notes.settings[a];if(!same(old,value)){assert(["tags.merge","tags.remove"].includes(c.action)&&same(old.userProfile??null,value.userProfile??null)&&value.revision===old.revision+1,"INTEGRITY_ERROR");const d=prior.get("s-"+a);changes.push({id:d.id,version:d.version,value:{...d.value,value}})}}
  const a=before.notifications,b=next.notifications,other=actors.find(x=>x!==c.actor),added=b.inbox[other].slice(a.inbox[other].length);assert(same(a.settings,b.settings)&&same(a.inbox[c.actor],b.inbox[c.actor])&&same(a.inbox[other],b.inbox[other].slice(0,a.inbox[other].length))&&added.length<=1&&b.generation===a.generation+added.length&&b.sequence===a.sequence+added.length&&added.every(n=>n.userId===other&&n.dedupeKey==="other_update:"+c.operationId));
  for(const n of added)changes.push({id:"n-"+other+"-"+n.id,version:null,value:{kind:"notification",actor:other,value:n,order:pos()}});
  assert(changes.filter(x=>x.value.kind==="operation").length===1&&changes.length<450,"SIZE_LIMIT");const shape=copy(h.value.shape);for(const g of groups)shape.groups[g].generation=next[g].generation;shape.notification.generation=b.generation;shape.notification.sequence=b.sequence;const generation=expected+1,headNext={...h.value,generation,shape,...changedStats(h.value,changes,prior)};
  const published=publish([...changes,{id:"head",version:h.version,value:headNext}],h,headNext);if(!published.ok)return published;memo=null;headMemo=null;mediaMemo=null;
  // Scoped reads contain the complete affected types. Return their changed rows
  // and exact order only if the client has the matching base and media refs stay unchanged.
  const deltaSafe=deltaBase===expected&&same([...mediaRefs(before)].sort(),[...mediaRefs(next)].sort())&&!changes.some(x=>x.value.kind==="concernHistory");
  if(!deltaSafe)return ok({generation});const shared={};for(const g of groups){const a=before[g],b=next[g],rows={};for(const t of shape.groups[g].types){const x=a[rowKey(g)][t],y=b[rowKey(g)][t];if(same(x,y))continue;const priorRows=new Map(x.map(r=>[r.id,r]));rows[t]={upsert:y.filter(r=>!same(priorRows.get(r.id),r)),remove:[],order:y.map(r=>r.id)}}if(Object.keys(rows).length||a.generation!==b.generation)shared[g]={generation:b.generation,rows,history:{unchanged:true}}}const delta={baseGeneration:expected,generation,actor:c.actor,shared,...(!same(before.notes.settings[c.actor],next.notes.settings[c.actor])?{settings:next.notes.settings[c.actor]}:{}),...(added.length?{notificationMeta:{generation:b.generation,sequence:b.sequence}}:{})};return ok({generation,delta})
 })}
 function tryTrashWrite({actor,type,key,revision,operationId,restore,prepare,deltaBase=null}){return locked(()=>{
  const allowed=["visit","chartNumber","examination","concern","appointment","examinationPlan","calendarEvent","medicine","benefitUse","note"];
  if(!actors.includes(actor)||!allowed.includes(type)||!id(key)||!id(operationId)||!gen(revision)||typeof restore!=="boolean"||typeof prepare!=="function")return no("NOT_IMPLEMENTED");
  const g=["visit","chartNumber"].includes(type)?"domain":type==="note"?"notes":"medical",other=actors.find(a=>a!==actor),rKey=recordId(type,key),opKeys=groups.map(k=>opId(k,operationId)),keys=["head",rKey,...opKeys,...actors.flatMap(a=>["s-"+a,"ns-"+a])],rows=store.getMany(keys),map=new Map(keys.map((k,i)=>[k,rows[i]])),h=map.get("head");assert(validHead(h));if(h.value.format!=="native-v3")return no("NOT_IMPLEMENTED");
  const q={id:key,revision,operationId},signature=JSON.stringify(g==="domain"?{actor,trash:restore,type,req:q}:{actor,request:{trash:restore,req:g==="medical"?{...q,type}:q}}),prior=opKeys.map(k=>map.get(k)).filter(Boolean);assert(prior.length<=1);if(prior.length){const d=prior[0];if(d.id!==opId(g,operationId)||d.value.value.signature!==signature)return no("OPERATION_MISMATCH");return ok(d.value.value)}
  const current=map.get(rKey),old=current?.value.value;if(!old||!!old.deletedAt!==restore)return no("NOT_FOUND");assert(current.value.kind==="record"&&current.value.type===type&&old.id===key);if(old.revision!==revision)return no("STALE_REVISION");
  const deps=[],add=(t,k)=>{if(k!=null){assert(id(k),"INVALID_REFERENCE");deps.push(recordId(t,k))}};
  if(restore){for(const k of [...(old.cats??[]).map(c=>c.catId),...(old.scope?.catIds??[]),...(old.catId?[old.catId]:[])])add("cat",k);add("hospital",old.hospitalId);add("examinationType",old.examinationTypeId);for(const p of old.purposes??[])add("appointmentPurpose",p.purposeId);add("folder",old.folderId);for(const k of old.tagIds??[])if(type==="note")add("tag",k)}
  if(type==="benefitUse")add("membership",old.membershipId);
  const lookups=["rel:"+key,"notify:"+other+":other_update:"+operationId,...(restore&&type==="chartNumber"?["type:chartNumber"]:restore&&type==="benefitUse"?["type:benefitUse"]:[])],indexed=store.query({lookups});
  const localTypes=restore&&type==="chartNumber"?["chartNumber"]:restore&&type==="benefitUse"?["benefitUse"]:[];
  for(const t of localTypes)if(indexed.filter(x=>x.value.kind==="record"&&x.value.type===t).length!==(h.value.recordCounts[t]??0))return no("NOT_IMPLEMENTED");
  const dedup=indexed.filter(x=>x.value.kind==="notification");assert(dedup.length<=1&&dedup.every(x=>x.value.actor===other&&x.value.value.dedupeKey==="other_update:"+operationId));
  const rels=indexed.filter(x=>x.value.kind==="record"&&x.value.type==="relation");assert(rels.every(x=>x.value.value.from?.id===key||x.value.value.to?.id===key));if(rels.some(x=>!x.value.value.deletedAt))return no("DEPENDENCY_EXISTS");
  const depKeys=[...new Set(deps)].filter(k=>!map.has(k));if(depKeys.length>100)return no("NOT_IMPLEMENTED");const found=store.getMany(depKeys);for(let i=0;i<depKeys.length;i++)map.set(depKeys[i],found[i]);
  const docs=[...new Map([...indexed,...map.values()].filter(x=>x&&["record","setting","aux","notification"].includes(x.value.kind)).map(x=>[x.id,x])).values()];
  const mini=reconstruct(h.value.shape,docs,{paged:true}).snapshot,prepared=prepare(copy(mini));if(!prepared?.ok)return prepared??no("NOT_IMPLEMENTED");
  const next=prepared.snapshot,entry=prepared.entry,item=entry?.result?.item??entry?.result?.data;
  if(!entry?.result?.ok||entry.signature!==signature||!item||item.id!==key||item.revision!==old.revision+1||!!item.deletedAt===restore)return no("NOT_IMPLEMENTED");
  const content=r=>{const {revision,updatedAt,updatedBy,deletedAt,deletedBy,...x}=r;return x};if(!same(content(old),content(item)))return no("NOT_IMPLEMENTED");
  for(const k of groups){const a=mini[k],b=next[k];if(k!==g){if(!same(a,b))return no("NOT_IMPLEMENTED");continue}if(b.generation!==a.generation+1||!same(a.conflicts,b.conflicts)||!same(b[opKey(k)],{[operationId]:entry}))return no("NOT_IMPLEMENTED");for(const t of h.value.shape.groups[k].types){const expected=t===type?(g==="domain"?a[rowKey(k)][t].map(r=>r.id===key?item:r):a[rowKey(k)][t].filter(r=>r.id!==key).concat(item)):a[rowKey(k)][t];if(!same(b[rowKey(k)][t],expected))return no("NOT_IMPLEMENTED")}if(k==="notes"&&!same(a.settings,b.settings))return no("NOT_IMPLEMENTED")}
  const history=next[g].history;if(history.length!==1||history[0].type!==type||history[0].recordId!==key||history[0].actor!==actor||!same(history[0].before,old)||!same(history[0].after,item))return no("NOT_IMPLEMENTED");
  const beforeN=mini.notifications,afterN=next.notifications,added=afterN.inbox[other].slice(beforeN.inbox[other].length);if(!same(beforeN.settings,afterN.settings)||!same(beforeN.inbox[actor],afterN.inbox[actor])||!same(beforeN.inbox[other],afterN.inbox[other].slice(0,beforeN.inbox[other].length))||added.length>1||afterN.generation!==beforeN.generation+added.length||afterN.sequence!==beforeN.sequence+added.length||added.some(n=>n.userId!==other||n.dedupeKey!=="other_update:"+operationId))return no("NOT_IMPLEMENTED");
  let order=h.value.maxOrder;const pos=()=>{order+=1024;assert(gen(order));return order},changes=[{id:rKey,version:current.version,value:{...current.value,value:item,order:g==="domain"?current.value.order:pos()}},{id:"h-"+g+"-"+key+"-"+item.revision+"-0",version:null,value:{kind:"history",group:g,target:key,value:history[0],order:pos()}},{id:opId(g,operationId),version:null,value:{kind:"operation",group:g,key:operationId,value:entry,order:pos()}}];
  for(const n of added)changes.push({id:"n-"+other+"-"+n.id,version:null,value:{kind:"notification",actor:other,value:n,order:pos()}});
  const shape=copy(h.value.shape);shape.groups[g].generation=next[g].generation;shape.notification.generation=afterN.generation;shape.notification.sequence=afterN.sequence;const headNext={...h.value,generation:h.value.generation+1,shape,...changedStats(h.value,changes,new Map([[rKey,current]]))};const published=publish([...changes,{id:"head",version:h.version,value:headNext}],h,headNext);if(!published.ok)return published;memo=null;headMemo=null;mediaMemo=null;if(deltaBase!==h.value.generation)return ok(entry);return ok({entry,delta:{baseGeneration:h.value.generation,generation:headNext.generation,actor,shared:{[g]:{generation:next[g].generation,rows:{[type]:{upsert:[item],remove:[],...(g==="domain"?{}:{append:true})}},history:{unchanged:true}}},...(added.length?{notificationMeta:{generation:afterN.generation,sequence:afterN.sequence}}:{})}})
 })}
 function tryRecordWrite({actor,req,command=null,deltaBase=null,prepare,resolveStaged=()=>null,initialTags=null}){
  return locked(()=>{
   if(!actors.includes(actor)||!plain(req)||!["visit","examination","note","concern","appointment","examinationPlan","calendarEvent","medicine","examinationType","appointmentPurpose","cat","hospital","chartNumber","membership","folder","tag","template"].includes(req.type)||typeof prepare!=="function"||!id(req.operationId)||!plain(req.payload)||Object.hasOwn(req.payload,"importSource")||Object.hasOwn(req.payload,"importPeriod"))return no("NOT_IMPLEMENTED");
   const t=req.type,p=req.payload,create=req.id===null,g=["cat","hospital","chartNumber","visit"].includes(t)?"domain":["note","folder","tag","template"].includes(t)?"notes":"medical",other=actors.find(a=>a!==actor);
   const entryCommand=command==="concern.append"||command==="concern.editEntry";if(command!==null&&(!entryCommand||t!=="concern"||create))return no("NOT_IMPLEMENTED");
   if(!create&&!id(req.id))return no("NOT_IMPLEMENTED");
   const deps=[],add=(type,key)=>{if(key!==null&&id(key))deps.push(recordId(type,key));else if(key!==null)throw Error("INVALID_REFERENCE")};
   if(t==="visit"){if(!Array.isArray(p.cats)||!p.cats.length||p.cats.length>20)return no("NOT_IMPLEMENTED");for(const c of p.cats)add("cat",c?.catId);add("hospital",p.hospitalId)}
   if(t==="examination"){add("cat",p.catId);add("hospital",p.hospitalId);add("examinationType",p.examinationTypeId)}
   if(!entryCommand&&["concern","appointment","calendarEvent"].includes(t)){if(!Array.isArray(p.scope?.catIds)||p.scope.catIds.length>60)return no("NOT_IMPLEMENTED");for(const k of p.scope.catIds)add("cat",k)}
   if(t==="appointment"){if(!Array.isArray(p.purposeIds)||p.purposeIds.length>30)return no("NOT_IMPLEMENTED");add("hospital",p.hospitalId);for(const k of p.purposeIds)add("appointmentPurpose",k)}
   if(t==="examinationPlan"){add("cat",p.catId);add("hospital",p.hospitalId);add("examinationType",p.examinationTypeId)}
   if(t==="note"){if(!Array.isArray(p.scope?.catIds)||!Array.isArray(p.tagIds)||p.tagIds.length>70)return no("NOT_IMPLEMENTED");for(const k of p.scope.catIds)add("cat",k);for(const k of p.tagIds)add("tag",k);add("hospital",p.hospitalId);add("folder",p.folderId)}
   if(t==="chartNumber"){add("cat",p.catId);add("hospital",p.hospitalId)}
   if(t==="membership"){add("cat",p.catId);add("hospital",p.hospitalId);add("membership",p.previousMembershipId);if(!Array.isArray(p.benefits)||p.benefits.length>100)return no("NOT_IMPLEMENTED");for(const x of p.benefits)add("examinationType",x?.examinationTypeId)}
   if(initialTags!==null){if(!create||g==="notes"||entryCommand||req.operationId.length>90||!Array.isArray(initialTags)||!initialTags.length||initialTags.length>100||!initialTags.every(id)||new Set(initialTags).size!==initialTags.length)return no("NOT_IMPLEMENTED");for(const k of initialTags)add("tag",k)}
   const rKey=create?null:recordId(t,req.id),opKeys=groups.map(k=>opId(k,req.operationId)),tagOp=initialTags?req.operationId+"-tags":null,tagOpKeys=tagOp?groups.map(k=>opId(k,tagOp)):[],payloadMedia=[...mediaRefs(p)];
   const keys=[...new Set(["head",...opKeys,...tagOpKeys,...(rKey?[rKey]:[]),...deps,...actors.flatMap(a=>["s-"+a,"ns-"+a]),...payloadMedia.map(mediaId)])];if(keys.length>100)return no("NOT_IMPLEMENTED");
   const found=store.getMany(keys),map=new Map(keys.map((key,i)=>[key,found[i]])),h=map.get("head");
   assert(validHead(h));if(!isIndexedHead(h.value)||initialTags&&h.value.format!=="native-v3"||h.value.format!=="native-v3"&&deltaBase!==null&&deltaBase!==h.value.generation)return no("NOT_IMPLEMENTED");
   const shape=h.value.shape,signature=JSON.stringify(initialTags?{actor,taggedCreate:req,tagIds:initialTags}:entryCommand?{actor,request:command==="concern.append"?{id:req.id,revision:req.revision,body:p.body,occurredAt:p.occurredAt}:{editConcernEntry:{id:req.id,revision:req.revision,entryId:p.entryId,body:p.body,occurredAt:p.occurredAt,operationId:req.operationId}}}:g==="domain"?{actor,req}:{actor,request:req}),prior=opKeys.map(k=>map.get(k)).filter(Boolean);
   assert(prior.length<=1);
   if(prior.length){const d=prior[0],entry=d.value.value;if(d.id!==opId(g,req.operationId)||entry.signature!==signature)return no("OPERATION_MISMATCH");if(!entry.result?.ok)return no("NOT_IMPLEMENTED");return ok({entry:copy(entry),delta:{baseGeneration:h.value.generation,generation:h.value.generation,actor,shared:{}}})}
   if(tagOpKeys.some(k=>map.get(k)))return no("VALIDATION_ERROR");
   const current=rKey?map.get(rKey):null,old=current?.value.value??null;
   if(!create&&!old)return no("NOT_FOUND");
   if(old&&(current.value.kind!=="record"||current.value.type!==t||old.id!==req.id||old.type!==t))throw Error("INTEGRITY_ERROR");
   if(old?.deletedAt)return no("NOT_FOUND");if(old&&old.revision!==req.revision)return no(h.value.format==="native-v3"?"STALE_REVISION":"NOT_IMPLEMENTED");
   const oldRefs=[...mediaRefs(old)].sort(),newPayload=payloadMedia.filter(k=>!oldRefs.includes(k));if(newPayload.length&&(!native||newPayload.length>20))return no("NOT_IMPLEMENTED");
   const missing=oldRefs.map(mediaId).filter(k=>!map.has(k));if(missing.length>100)return no("NOT_IMPLEMENTED");if(missing.length){const docs=store.getMany(missing);missing.forEach((k,i)=>map.set(k,docs[i]))}
   const media=new Map();for(const k of oldRefs){const d=map.get(mediaId(k));assert(d?.value.kind==="media"&&d.value.value.id===k&&d.value.access.includes(actor));checkRaw(d.value.value);media.set(k,clean(d.value.value))}
   const freshMedia=new Map();for(const k of newPayload){if(map.get(mediaId(k))||!k.startsWith("local-"+actor+"-"))return no("NOT_IMPLEMENTED");const m=resolveStaged(k);if(!m||m.id!==k||m.actor!==actor||!m.ready||m.received!==m.size)return no("NOT_IMPLEMENTED");const verified=typeof m.verifiedOriginal==="function"?m.verifiedOriginal():null,source={id:m.id,name:m.name,mime:m.mime,ext:m.ext,bytes:verified?verified.bytes:m.bytes,...(m.raw?{raw:m.raw}:{})};let meta;if(verified){assert(verified.raw===m.raw&&(verified.checksumVerified===true&&source.bytes===null||source.bytes instanceof Uint8Array&&source.bytes.length===m.size));meta={id:m.id,name:m.name,mime:m.mime,ext:m.ext,size:m.size,sha256:verified.raw.sha256};checkRaw({...meta,raw:verified.raw})}else meta=inspect(source);assert(meta.size===m.size);freshMedia.set(k,{source,meta,verifiedStage:!!verified});media.set(k,meta)}
   const lookups=["notify:"+other+":other_update:"+req.operationId];if(old&&t!=="note"&&!entryCommand)lookups.push("rel:"+old.id);
   const indexed=store.query({lookups}),dedup=indexed.filter(d=>d.value.kind==="notification");assert(dedup.length<=1&&dedup.every(d=>d.value.actor===other&&d.value.value.dedupeKey==="other_update:"+req.operationId));
   if(indexed.some(d=>d.value.kind!=="notification"&&!(d.value.kind==="record"&&d.value.type==="relation")))throw Error("INTEGRITY_ERROR");
   // Fetch actual linked counterparts instead of falling back for every linked
   // visit/examination/appointment/concern/plan edit. Business validation stays
   // in the same model. Bound the independent dependency graph before writing.
   const linked=indexed.filter(d=>d.value.kind==="record"&&!d.value.value.deletedAt);
   if(linked.length>30)return no("NOT_IMPLEMENTED");
   const fetchDeps=keys=>{const missing=[...new Set(keys)].filter(k=>!map.has(k));if(missing.length>100)return false;if(missing.length){const values=store.getMany(missing);missing.forEach((k,i)=>map.set(k,values[i]))}return true};
   const relationKinds={appointment_visit:["appointment","visit"],visit_examination:["visit","examination"],visit_concern:["visit","concern"],plan_appointment:["examinationPlan","appointment"],plan_examination:["examinationPlan","examination"],benefit_examination:["benefitUse","examination"]};
   const partners=[];
   for(const d of linked){
    const r=d.value.value,pair=relationKinds[r.kind];
    assert(old&&d.value.group==="medical"&&id(r.id)&&d.id===recordId("relation",r.id)&&pair&&r.from?.type===pair[0]&&r.to?.type===pair[1]&&id(r.from.id)&&id(r.to.id));
    const from=r.from.type===t&&r.from.id===old.id,to=r.to.type===t&&r.to.id===old.id;assert(from!==to);
    const counterpart=from?r.to:r.from;partners.push(recordId(counterpart.type,counterpart.id));
   }
   if(!fetchDeps(partners))return no("NOT_IMPLEMENTED");
   const partnerRows=[...new Set(partners)].map(k=>map.get(k));assert(partnerRows.every(Boolean));
   const membershipKeys=partnerRows.filter(d=>d.value.type==="benefitUse").map(d=>recordId("membership",d.value.value.membershipId));
   if(!fetchDeps(membershipKeys))return no("NOT_IMPLEMENTED");
   const membershipRows=[...new Set(membershipKeys)].map(k=>map.get(k));assert(membershipRows.every(Boolean));
   const relatedRows=[...partnerRows,...membershipRows];
   const catKeys=[...(entryCommand&&newPayload.length?(old.scope?.catIds??[]):[]),...relatedRows.flatMap(d=>{const r=d.value.value;return r.cats?r.cats.map(c=>c.catId):r.catId?[r.catId]:r.scope?.catIds??[]})].filter(id).map(k=>recordId("cat",k));
   if(!fetchDeps(catKeys))return no("NOT_IMPLEMENTED");
   // All-cat scopes need the complete cat master only, never all medical records. Older namespaces without the index use the existing safe fallback.
   let allCats=[];if((newPayload.length&&(entryCommand?old.scope:p.scope)?.mode==="all")||(linked.length&&(p.scope?.mode==="all"||relatedRows.some(d=>d.value.value.scope?.mode==="all")))){
    allCats=store.query({lookups:["cat:all"]});if(allCats.length!==(h.value.recordCounts.cat??0))return no("NOT_IMPLEMENTED");assert(allCats.every(d=>d.value.kind==="record"&&d.value.group==="domain"&&d.value.type==="cat"&&d.id===recordId("cat",d.value.value.id)));allCats.sort((a,b)=>a.value.order-b.value.order);for(const d of allCats)map.set(d.id,d)
   }
   // Small master types and membership dependencies may require complete type-local validation. Never scan visits or old history for this.
   const masterTypes=t==="membership"?["membership","benefitUse","relation"]:t==="chartNumber"?["chartNumber"]:t==="folder"?["folder"]:t==="hospital"&&p.isPrimary?["hospital"]:create&&["cat","tag","template"].includes(t)?[t]:[];
   const masterRows=masterTypes.length?store.query({lookups:masterTypes.map(x=>"type:"+x)}):[];
   for(const type of masterTypes)if(masterRows.filter(d=>d.value.type===type).length!==(h.value.recordCounts[type]??0))return no("NOT_IMPLEMENTED");
   assert(masterRows.every(d=>d.value.kind==="record"&&masterTypes.includes(d.value.type)&&d.id===recordId(d.value.type,d.value.value.id)));
   if(t==="hospital"&&p.isPrimary&&masterRows.some(d=>d.value.value.id!==old?.id&&!d.value.value.deletedAt&&d.value.value.isPrimary))return no("NOT_IMPLEMENTED");
   let memberDeps=[];if(t==="membership"){const useIds=new Set(masterRows.filter(d=>d.value.type==="benefitUse"&&d.value.value.membershipId===old?.id).map(d=>d.value.value.id));const rels=masterRows.filter(d=>d.value.type==="relation"&&d.value.value.kind==="benefit_examination"&&!d.value.value.deletedAt&&useIds.has(d.value.value.from.id));memberDeps=rels.map(d=>recordId("examination",d.value.value.to.id));if(!fetchDeps(memberDeps))return no("NOT_IMPLEMENTED")}
   masterRows.sort((a,b)=>a.value.order-b.value.order||a.id.localeCompare(b.id));
   const records=[...masterRows,...memberDeps.map(k=>map.get(k)).filter(Boolean),...allCats,...(current?[current]:[]),...new Set([...deps,...partners,...membershipKeys,...catKeys]),...linked].map(x=>typeof x==="string"?map.get(x):x).filter(Boolean),uniqueRecords=[...new Map(records.map(d=>[d.id,d])).values()];
   for(const d of uniqueRecords)assert(d.value.kind==="record"&&d.id===recordId(d.value.type,d.value.value.id)&&d.value.value.type===d.value.type&&groups.includes(d.value.group));
   const select=(ks,v)=>Object.fromEntries(ks.map(k=>{assert(Object.hasOwn(v,k));return [k,v[k]]}));
   const settings={},notificationSettings={};for(const a of actors){const d=map.get("s-"+a),n=map.get("ns-"+a);assert(d?.value.kind==="setting"&&d.value.actor===a&&n?.value.kind==="aux"&&n.value.slot==="notification-setting"&&n.value.actor===a);settings[a]=d.value.value;notificationSettings[a]=n.value.value}
   const mini={schemaVersion:shape.schemaVersion,mode:shape.mode};
   for(const k of groups){const sh=shape.groups[k],rows=Object.fromEntries(sh.types.map(type=>[type,uniqueRecords.filter(d=>d.value.group===k&&d.value.type===type).map(d=>copy(d.value.value))]));const v={generation:sh.generation,[rowKey(k)]:rows,history:[],conflicts:[],[opKey(k)]:{},...(k==="notes"?{settings:copy(settings)}:{})};mini[k]=select(sh.keys,v)}
   const ns=shape.notification;mini.notifications=select(ns.keys,{generation:ns.generation,sequence:ns.sequence,settings:copy(notificationSettings),inbox:Object.fromEntries(ns.inbox.map(a=>[a,a===other?dedup.map(d=>copy(d.value.value)):[]]))});
   const prepared=prepare(copy(mini),key=>media.get(key)??null,h.value.recordCounts);if(!prepared?.ok)return no("NOT_IMPLEMENTED");
   const next=prepared.snapshot,entry=prepared.entry,item=entry?.result?.item??entry?.result?.data;
   if(!entry?.result?.ok||entry.signature!==signature||!item||!id(item.id)||item.type!==t||item.id!==(old?.id??item.id)||item.revision!==(old?.revision??0)+1 )return no("NOT_IMPLEMENTED");
   const itemRefs=[...mediaRefs(item)],removedIds=oldRefs.filter(k=>!itemRefs.includes(k));if(itemRefs.some(k=>!media.has(k)))return no("NOT_IMPLEMENTED");const newIds=itemRefs.filter(k=>freshMedia.has(k));if(newIds.length!==freshMedia.size)return no("NOT_IMPLEMENTED");
   let tagEntry=null,tagItem=null,tagHistory=null;
   if(initialTags){const a=mini.notes,b=next.notes;tagEntry=b.ops[tagOp];tagItem=tagEntry?.result?.data;tagHistory=b.history[0];if(!tagEntry?.result?.ok||tagEntry.signature!==JSON.stringify({actor,internalFor:req.operationId})||!tagItem||!id(tagItem.id)||tagItem.id===item.id||tagItem.type!=="tagAssignment"||tagItem.revision!==1||!same(tagItem.target,{type:t,id:item.id})||!same(tagItem.tagIds,initialTags)||b.generation!==a.generation+1||!same(b.ops,{[tagOp]:tagEntry})||!same(a.settings,b.settings)||!same(a.conflicts,b.conflicts)||b.history.length!==1||tagHistory.type!=="tagAssignment"||tagHistory.recordId!==tagItem.id||tagHistory.actor!==actor||tagHistory.before!==null||!same(tagHistory.after,tagItem))return no("NOT_IMPLEMENTED");for(const type of shape.groups.notes.types)if(!same(b.records[type],type==="tagAssignment"?a.records[type].concat(tagItem):a.records[type]))return no("NOT_IMPLEMENTED")}
   if(create){const allTypes=groups.flatMap(k=>shape.groups[k].types),ids=[item.id,...(tagItem?[tagItem.id]:[])],keys=ids.flatMap(k=>allTypes.map(type=>recordId(type,k)));if(keys.length>100||store.getMany(keys).some(Boolean))return no("NOT_IMPLEMENTED")}
   for(const k of groups){const a=mini[k],b=next[k];if(k!==g){if(k==="notes"&&tagItem)continue;if(!same(a,b))return no("NOT_IMPLEMENTED");continue}
    if(b.generation!==a.generation+1||!same(b.conflicts,a.conflicts)||!same(b[opKey(k)],{[req.operationId]:entry})||!same(b[rowKey(k)][t],a[rowKey(k)][t].filter(r=>r.id!==item.id).concat(item)))return no("NOT_IMPLEMENTED");
    for(const type of shape.groups[k].types)if(type!==t&&!same(a[rowKey(k)][type],b[rowKey(k)][type]))return no("NOT_IMPLEMENTED");if(k==="notes"&&!same(a.settings,b.settings))return no("NOT_IMPLEMENTED");
   }
   const history=next[g].history;if(history.length!==(create&&g==="domain"?0:1))return no("NOT_IMPLEMENTED");
   if(history.length){const event=history[0];if(event.type!==t||event.recordId!==item.id||event.actor!==actor||!same(event.before,old)||!same(event.after,item))return no("NOT_IMPLEMENTED")}
   const beforeN=mini.notifications,afterN=next.notifications,oldInbox=beforeN.inbox[other],newInbox=afterN.inbox[other],added=newInbox.slice(oldInbox.length);
   if(!same(beforeN.settings,afterN.settings)||!same(beforeN.inbox[actor],afterN.inbox[actor])||!same(oldInbox,newInbox.slice(0,oldInbox.length))||added.length>1||afterN.generation!==beforeN.generation+added.length||afterN.sequence!==beforeN.sequence+added.length||added.some(n=>n.userId!==other||n.dedupeKey!=="other_update:"+req.operationId))return no("NOT_IMPLEMENTED");
   if(removedIds.length&&(!history.length||removedIds.some(k=>!mediaRefs(history[0].before).has(k))))return no("NOT_IMPLEMENTED");
   const retainedRefs=new Set([...itemRefs,...removedIds]);if([...mediaRefs({entry,history,added})].some(k=>!retainedRefs.has(k)))return no("NOT_IMPLEMENTED");
   // A validated ordinary edit that changes only audit fields is not a data mutation.
   // No history, notification or durable receipt is generated for an unchanged record.
   if(h.value.format==="native-v3"&&old&&!entryCommand&&!freshMedia.size){const content=x=>{const {revision,updatedAt,updatedBy,...rest}=x;return rest};if(same(content(old),content(item))){const r=entry.result,unchanged={...entry,result:{...r,...(Object.hasOwn(r,"item")?{item:copy(old)}:{data:copy(old)})}};return ok({entry:unchanged,delta:{baseGeneration:h.value.generation,generation:h.value.generation,actor,shared:{}}})}}
   // Removed current attachments remain shared through the verified before-image. Never delete originals during a record edit. New media rows alone extend the inventory.
   let quota=h.value.format==="native-v3"?{mediaCount:h.value.mediaCount,mediaBytes:h.value.mediaBytes}:{mediaHash:h.value.mediaHash};if(newIds.length){const addedMedia=newIds.map(k=>freshMedia.get(k).meta);if(h.value.format==="native-v3"){const a=mediaStats(addedMedia);quota={mediaCount:quota.mediaCount+a.mediaCount,mediaBytes:quota.mediaBytes+a.mediaBytes};if(quota.mediaCount>maxCommittedCount||quota.mediaBytes>maxCommittedBytes)return no("SIZE_LIMIT")}else{const existing=store.query({kinds:["media"]}).sort((a,b)=>a.value.order-b.value.order).map(d=>{assert(d.value.kind==="media"&&d.id===mediaId(d.value.value.id));checkRaw(d.value.value);return clean(d.value.value)});verifyMediaHead(h.value,existing);const nextMedia=[...existing,...addedMedia];if(nextMedia.length>maxCommittedCount||nextMedia.reduce((n,m)=>n+m.size,0)>maxCommittedBytes)return no("SIZE_LIMIT");quota={mediaHash:hash(JSON.stringify(nextMedia))}}}
   let cursor=h.value.maxOrder;const order=()=>{cursor+=1024;assert(gen(cursor));return cursor},changes=[];
   const key=recordId(t,item.id);changes.push({id:key,version:current?.version??null,value:{kind:"record",group:g,type:t,value:item,order:order()}});
   const statusEvent=t==="concern"&&history[0]?.before&&history[0].before.status!==history[0].after.status?history[0]:null;
   if(history.length)changes.push({id:"h-"+g+"-"+item.id+"-"+item.revision+"-0",version:null,value:{kind:statusEvent?"concernHistory":"history",group:g,target:item.id,value:history[0],order:order()}});
   changes.push({id:opId(g,req.operationId),version:null,value:{kind:"operation",group:g,key:req.operationId,value:entry,order:order()}});
   if(tagItem){changes.push({id:recordId("tagAssignment",tagItem.id),version:null,value:{kind:"record",group:"notes",type:"tagAssignment",value:tagItem,order:order()}},{id:"h-notes-"+tagItem.id+"-1-0",version:null,value:{kind:"history",group:"notes",target:tagItem.id,value:tagHistory,order:order()}},{id:opId("notes",tagOp),version:null,value:{kind:"operation",group:"notes",key:tagOp,value:tagEntry,order:order()}})}
   for(const n of added)changes.push({id:"n-"+other+"-"+n.id,version:null,value:{kind:"notification",actor:other,value:n,order:order()}});
   const committedFresh=[];try{for(const k of newIds){const {source,meta,verifiedStage}=freshMedia.get(k),m=storeOriginal(source,meta,verifiedStage);committedFresh.push(m);changes.push({id:mediaId(k),version:null,value:{kind:"media",value:m,access:actors.slice(),order:order()}})}}catch{return no("WRITE_FAILED")}
   const nextShape=copy(shape);nextShape.groups[g].generation=next[g].generation;if(tagItem)nextShape.groups.notes.generation=next.notes.generation;nextShape.notification.generation=afterN.generation;nextShape.notification.sequence=afterN.sequence;
   const generation=h.value.generation+1,headNext={...h.value,generation,shape:nextShape,...quota,...changedStats(h.value,changes,new Map(current?[[key,current]]:[]))};
   // After an attempted atomic commit never switch to the full mutation path.
   if(committedFresh.length&&typeof backend.shareOriginal==="function")for(const m of committedFresh)backend.shareOriginal(checkRaw(m),m,actors.slice());
   const published=publish([...changes,{id:"head",version:h.version,value:headNext}],h,headNext);if(!published.ok)return published;
   memo=null;headMemo=null;mediaMemo=null;
   if(committedFresh.length&&typeof backend.renameOriginal==="function")try{const names=originalNamePlan(next,committedFresh,hash);for(const m of committedFresh)backend.renameOriginal(m.raw,m,names.get(m.id))}catch{}
   const delta={baseGeneration:h.value.generation,generation,actor,...(removedIds.length?{mediaPrune:removedIds}:{}),...(committedFresh.length?{media:{upsert:committedFresh.map(({id,name,mime,ext,size})=>({id,name,mime,ext,size})),remove:[],append:true}}:{}),shared:{[g]:{generation:next[g].generation,rows:{[t]:{upsert:[item],remove:[],append:true}},history:statusEvent?{appendStatus:[{type:statusEvent.type,recordId:statusEvent.recordId,at:statusEvent.at,actor:statusEvent.actor,before:{status:statusEvent.before.status},after:{status:statusEvent.after.status,statusReason:statusEvent.after.statusReason??""}}]}:{unchanged:true}}},...(added.length?{notificationMeta:{generation:afterN.generation,sequence:afterN.sequence}}:{})};
   if(tagItem)delta.shared.notes={generation:next.notes.generation,rows:{tagAssignment:{upsert:[tagItem],remove:[],append:true}},history:{unchanged:true}};
   return ok({entry,delta});
  })
 }
 // Rehearsal/migration uses bounded atomic batches in an unused namespace.
 // The application cannot read this namespace until the final head exists.
 function initializeStep(s,expected,original=null,{emptyDestination,reuseRaw=false,providerChecksum=false}={}){
  return locked(()=>{
   assert(typeof emptyDestination==="function"&&Array.isArray(expected),"UNSAFE_ROOT");const expectedIds=new Set(expected.map(m=>m.id));for(const m of expected)verifyMeta(m);assert(expectedIds.size===expected.length&&expected.length<=maxCommittedCount&&expected.reduce((n,m)=>n+m.size,0)<=maxCommittedBytes,"SIZE_LIMIT");validateSnapshot(s,expectedIds);
   const snapshotHash=hash(JSON.stringify(s)),mediaHash=hash(JSON.stringify(expected)),h=head();
   if(h){const x=full();return hash(JSON.stringify(x.snapshot))===snapshotHash&&hash(JSON.stringify(x.media.map(clean)))===mediaHash?ok({complete:true,generation:x.generation,progress:expected.length,total:expected.length}):no("ALREADY_INITIALIZED")}
   let d=store.get("restore");if(!d){assert(emptyDestination()===true,"UNSAFE_ROOT");const v={kind:"restore",snapshotHash,mediaHash,completed:[],cursor:0};store.commit([{id:"restore",version:null,value:v}]);return ok({complete:false,progress:0,total:expected.length,next:expected[0]?.id??null})}
   const v=d.value;assert(v.kind==="restore"&&v.snapshotHash===snapshotHash&&v.mediaHash===mediaHash,"RESTORE_MISMATCH");
   assert(Array.isArray(v.completed)&&v.completed.length<=expected.length&&gen(v.cursor));for(let i=0;i<v.completed.length;i++){checkRaw(v.completed[i]);assert(same(clean(v.completed[i]),expected[i]))}
   if(v.completed.length<expected.length){if(!original)return ok({complete:false,progress:v.completed.length,total:expected.length,next:expected[v.completed.length].id});let row;if(reuseRaw){const m=clean(original);assert(same(m,expected[v.completed.length])&&original.raw&&!Object.hasOwn(original,"bytes"),"RESTORE_MISMATCH");row={...m,raw:copy(original.raw)};const raw=checkRaw(row);if(!(typeof backend.verifyOriginal==="function"&&backend.verifyOriginal(raw,m)===true)){const b=backend.getOriginal(raw,m);assert(same(inspect({...m,bytes:b}),m),"RESTORE_MISMATCH")}}else{const m=inspect(original);assert(same(m,expected[v.completed.length]),"RESTORE_MISMATCH");if(providerChecksum&&!original.raw){row={...m,raw:backend.putOriginal(m,original.bytes)};const raw=checkRaw(row);if(!(typeof backend.verifyOriginal==="function"&&backend.verifyOriginal(raw,m)===true))readOriginalRow(row)}else row=storeOriginal(original,m)}v.completed.push(row);store.commit([{id:"restore",version:d.version,value:v}]);return ok({complete:false,progress:v.completed.length,total:expected.length,next:expected[v.completed.length]?.id??null})}
   assert(original===null,"RESTORE_MISMATCH");const p=plan(s,v.completed),rows=[...p.rows];assert(v.cursor<=rows.length);
   if(v.cursor<rows.length){const batch=[];let n=0;for(const [key,value] of rows.slice(v.cursor)){const size=byteSize(JSON.stringify(value));if(batch.length>=80||batch.length&&n+size>2*1024*1024)break;batch.push({id:key,version:null,value});n+=size}v.cursor+=batch.length;store.commit([...batch,{id:"restore",version:d.version,value:v}]);return ok({complete:false,progress:expected.length,total:expected.length,next:null,recordsDone:v.cursor,recordsTotal:rows.length})}
   const docs=store.query({kinds:allKinds.filter(k=>k!=="head")});assert(docs.length===p.rows.size&&docs.every(x=>same(x.value,p.rows.get(x.id))));
   store.commit([{id:"head",version:null,value:nextHead(s,v.completed,0,p.shape,p.rows)},{id:"restore",version:d.version,value:null}]);headMemo=null;memo=null;return ok({complete:true,generation:0,progress:expected.length,total:expected.length})
  })
 }
 function portableOf(x){const snapshotHash=hash(JSON.stringify(x.snapshot));return {head:{generation:x.generation,manifest:{key:"native-head",sha256:snapshotHash,bytes:byteSize(JSON.stringify(x.head.value))}},snapshotHash,mediaHash:hash(JSON.stringify(x.media.map(clean))),entries:x.media.map(m=>({kind:"original",meta:clean(m),ref:copy(m.raw)}))}}
 function portableInventory(){return locked(()=>ok(portableOf(full())))}
 function readPortableCurrent(){return locked(()=>{const x=full();return ok({inventory:portableOf(x),generation:x.generation,snapshot:copy(x.snapshot),media:x.media.map(clean)})})}
 function upgradeLeanHead(){return locked(()=>{assert(leanHead,"INVALID_REFERENCE");const x=full(),h=x.head;if(h.value.format==="native-v3"&&gen(h.value.trashCount))return ok({changed:false,generation:h.value.generation});assert(isIndexedHead(h.value),"SCHEMA_MISMATCH");const {rowDigest,mediaHash,...rest}=h.value,next={...rest,format:"native-v3",...mediaStats(x.media),trashCount:[...x.records.values()].filter(d=>trashed(d.value)).length};try{store.commit([{id:"head",version:h.version,value:next}])}catch(e){const actual=store.get("head");if(!actual||!same(actual.value,next))return no("OUTCOME_UNKNOWN")}clearRequestCache();return ok({changed:true,generation:next.generation})})}
 function empty(){return locked(()=>ok(!store.get("head")&&!store.get("restore")))}
 return {localSearchHistory:leanHead,trashDelta:leanHead,initialize,initializeStep,upgradeLeanHead,readCurrent,readViewCurrent,prefetchForDelta,readGeneration,readSettingsCurrent,readDraftsCurrent,readTypeCurrent,readRelationsCurrent,readRecordCurrent,readTrashCurrent,readHistoryCurrent,readConflictsCurrent,readOperationCurrent,readMediaInventoryCurrent,readCommittedIdsCurrent,readMediaCurrent,readMediaItemCurrent,readMediaItemsCurrent,readOriginal,readOriginalForDisplay,readOriginalRange,readOriginalThumbnail,readOriginalLink,commit,readScopedCommand,commitScopedCommand,tryTrashWrite,tryRecordWrite,trySettingsWrite,tryNotificationCommand,readScheduledCurrent,commitScheduledNotifications,portableInventory,readPortableCurrent,clearRequestCache,empty,mediaLimits:{maxFile,maxCommittedBytes,maxCommittedCount,fullReadLimit:24*1024*1024,nativeOriginals:native,...(typeof backend.openOriginal==="function"?{directView:true}:{}),...(typeof backend.getOriginalRange==="function"&&backend.rangeReadLimit?{rangeReadLimit:backend.rangeReadLimit}:{})}}
}
return {createNativeFirestoreJournal};

})();
const nyanzCandidateData_=M5.createDemoData;
// Short real-environment speed check, isolated synthetic data. Reuses the
// previous rehearsal GAS and configured lab project, not the old test data.
const NATIVE_QUICK_KEY_="NYANZ_NATIVE_QUICK_V3";
const NATIVE_QUICK_COUNT_=1000;
function nqAssert_(x,code="QUICK_FAILED"){if(!x)throw Error(code)}
function nqProps_(){return PropertiesService.getScriptProperties()}
function nqRead_(){return JSON.parse(nqProps_().getProperty(NATIVE_QUICK_KEY_)||"null")}
function nqSave_(s){const raw=JSON.stringify(s);nqAssert_(raw.length<8000,"STATE_LIMIT");nqProps_().setProperty(NATIVE_QUICK_KEY_,raw)}
function nqGuard_(){const p=nqProps_();for(const k of ["P03L_ENABLE","P03L_ROOT_ID","P03G_ENABLE","P03G_ROOT_ID","P03F_ENABLE","P03F_ROOT_ID","LAB_V2_STATE"])nqAssert_(p.getProperty(k)===null,"REHEARSAL_GAS_ONLY");const project=p.getProperty("NYANZ_FS_REHEARSAL_PROJECT");nqAssert_(/^nyanz-lab-[a-z0-9][a-z0-9-]{2,17}$/.test(project||"")&&!project.endsWith("-"),"LAB_PROJECT_REQUIRED");return project}
function nqStop_(handlers){for(const t of ScriptApp.getProjectTriggers())if(handlers.includes(t.getHandlerFunction()))ScriptApp.deleteTrigger(t)}
function nqEnsureSingle_(){const name="tickNyanzNativeQuick",rows=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===name);for(const t of rows.slice(1))ScriptApp.deleteTrigger(t);if(!rows.length)ScriptApp.newTrigger(name).timeBased().everyMinutes(1).create()}
function auditNyanzNativeQuickTriggers(){nqGuard_();const counts={};for(const t of ScriptApp.getProjectTriggers()){const k=t.getHandlerFunction();counts[k]=(counts[k]||0)+1}const r={ok:true,counts};console.log(JSON.stringify(r));return r}
function nqReport_(s){const report={ok:!s.error,phase:s.phase,complete:s.phase==="done",count:NATIVE_QUICK_COUNT_,seedProgress:s.seedProgress??null,error:s.error??null,measurements:s.measurements,apiCalls:s.apiCalls,checks:s.checks};console.log(JSON.stringify(report));return report}
function statusNyanzNativeQuick(){const s=nqRead_();if(s)return nqReport_(s);const r={ok:false,code:"INIT_FIRST",count:NATIVE_QUICK_COUNT_};console.log(JSON.stringify(r));return r}
function stopNyanzNativeQuick(){nqGuard_();nqStop_(["tickNyanzNativeQuick","tickNyanzFirestoreRehearsal"]);return statusNyanzNativeQuick()}
function startNyanzNativeQuick(){
 const project=nqGuard_(),lock=LockService.getUserLock();if(!lock.tryLock(1000))return {ok:false,code:"BUSY"};
 try{let s=nqRead_();if(!s){s={run:Utilities.getUuid().replace(/-/g,"").slice(0,16),project,phase:"seed",root:null,inFlight:null,measurements:{},apiCalls:{},checks:{},error:null};nqSave_(s)}nqAssert_(s.project===project,"PROJECT_CHANGED");nqStop_(["tickNyanzFirestoreRehearsal"]);if(s.phase==="done"){nqStop_(["tickNyanzNativeQuick"]);return nqReport_(s)}
  s.error=null;nqSave_(s);nqEnsureSingle_()
 }finally{lock.releaseLock()}
 return tickNyanzNativeQuick()
}
function nqEnv_(s,profile=null,codec=null){
 const timed=(key,fn)=>{if(!profile)return fn();const at=Date.now();try{return fn()}finally{const v=profile[key]??(profile[key]=[0,0]);v[0]++;v[1]+=Date.now()-at}};
 const d=p03fGasDependencies_(),p=d.properties,name="NyanzManager-Native-"+s.run+"-SYNTHETIC";
 d.hashBytes=b=>npDigest_(b,codec?.sha??"array");
 if(!s.root){s.root=DriveApp.createFolder(name).getId();nqSave_(s)}
 const root=d.drive.folder(s.root);nqAssert_(root.id===s.root&&root.name===name&&root.owner===d.ownerEmail&&root.private===true&&!root.trashed&&!root.editors.length&&!root.viewers.length,"UNSAFE_ROOT");
 for(const [k,v] of [["NQU3_ENABLE","SYNTHETIC_ONLY"],["NQU3_ROOT_ID",s.root]]){const old=p.get(k);nqAssert_(old===null||old===v,"UNSAFE_ROOT");if(old===null)p.set(k,v)}
 if(codec?.checksum){d.drive.checksum=key=>timed("drive.checksum",()=>{let r;try{r=UrlFetchApp.fetch("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(key)+"?fields=id,sha256Checksum",{method:"get",headers:{Authorization:"Bearer "+ScriptApp.getOAuthToken()},muteHttpExceptions:true})}catch{return null}if(r.getResponseCode()!==200)return null;let data;try{data=JSON.parse(r.getContentText())}catch{return null}if(data.id!==key)throw Error("INTEGRITY_ERROR");if(data.sha256Checksum==null)return null;if(!/^[a-f0-9]{64}$/.test(data.sha256Checksum))throw Error("INTEGRITY_ERROR");return data.sha256Checksum})}
 if(profile){for(const key of ["folder","file","filesByName","createJson","readText","createBinary","readBinary","renameBinary"]){const original=d.drive[key];d.drive[key]=(...args)=>timed("drive."+key,()=>original(...args))}for(const key of ["hashBytes","hash","byteSize","sessionHash"]){const original=d[key];d[key]=(...args)=>timed(key,()=>original(...args))}}
 const port=createDrivePort({...d,rootId:s.root,mode:"SYNTHETIC_ONLY",keyPrefix:"NQU3_",expectedRootName:name,filePrefix:"pnq-",nativeOriginals:true,fastGuard:true,reuseCreatedMeta:true,lazyDriveRoot:true,reuseVerifiedOriginalMeta:true});
 const metrics={get:0,batchGet:0,query:0,commit:0,readDocuments:0,writeDocuments:0,httpMs:0};
 const request=({method,url,body})=>{
  let kind=method==="get"?"get":url.endsWith(":batchGet")?"batchGet":url.endsWith(":runQuery")?"query":"commit";
  metrics[kind]++;if(kind==="get")metrics.readDocuments++;if(kind==="batchGet")metrics.readDocuments+=body.documents.length;if(kind==="commit")metrics.writeDocuments+=body.writes.length;
  nqAssert_(metrics.get+metrics.batchGet+metrics.query+metrics.commit<=80&&metrics.writeDocuments<=500,"QUICK_BUDGET");
  const opts={method,headers:{Authorization:"Bearer "+ScriptApp.getOAuthToken()},muteHttpExceptions:true};if(body!==undefined){opts.contentType="application/json";opts.payload=JSON.stringify(body)}
  const started=Date.now(),res=UrlFetchApp.fetch(url,opts),status=res.getResponseCode(),text=res.getContentText();metrics.httpMs+=Date.now()-started;
  if(kind==="query"&&status===200){let rows;try{rows=JSON.parse(text)}catch{rows=text.trim().split(/\n+/).map(JSON.parse)}metrics.readDocuments+=Math.max(1,(Array.isArray(rows)?rows:[rows]).filter(x=>x.document).length)}
  return {status,text}
 };
 const store=nyanzNativeTransport_.createNativeFirestoreTransport({project:s.project,namespace:"native_"+s.run,request,allowLab:true,byteSize:d.byteSize});
 const cfg={mode:"SYNTHETIC_ONLY",hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03fDetectMedia_,backend:port,store,leanHead:!!codec,...(codec?{maxCommittedBytes:64*1024*1024}:{})},j=nyanzNativeJournal_.createNativeFirestoreJournal(cfg);
 const token=d.sessionHash("native-"+s.run),member=d.sessionHash("native-member-"+s.run);
 function auth(){const at=Math.floor(Date.now()/1000);port.withLock(()=>port.writeAuth({seq:0,challenges:[],members:[{userId:"fixture-admin",role:"admin",state:"active",displayName:"架空管理者"},{userId:"fixture-member",role:"member",state:"active",displayName:"架空利用者"}],sessions:[{tokenHash:d.sessionHash(token),userId:"fixture-admin",last:at,expires:at+28800},{tokenHash:d.sessionHash(member),userId:"fixture-member",last:at,expires:at+28800}]}))}
 function call(action,payload={},extra={},asMember=false){const server=createP03fServer_({...cfg,port,stagePortFactory:port=>nyanzNativeStage_.createNativeStagePort({port,store}),binaryTransfer:{encode:b=>timed("base64Encode",()=>npEncode_(b,codec?.base64??"array")),decode:s=>timed("base64Decode",()=>new Uint8Array(Utilities.base64Decode(s)))},deferMedia:true,cacheAuth:true,deltaViews:true,uuid:d.uuid,now:()=>Date.now(),journalFactory:opt=>nyanzNativeJournal_.createNativeFirestoreJournal({...opt,store,leanHead:!!codec}),authEnv:{sessionTouchInterval:60,hash:d.sessionHash,equal:(a,b)=>a===b,derive:()=>{throw Error("TEST_ONLY")},exchange:()=>{throw Error("TEST_ONLY")}}});const body=timed("requestJSON",()=>JSON.stringify({apiVersion:1,requestId:d.uuid(),action,auth:asMember?member:token,payload,...extra})),raw=server.handle(body);return timed("responseJSON",()=>JSON.parse(raw))}
 return {j,store,call,auth,metrics,hashBytes:d.hashBytes}
}
function nqFixture_(){let i=0;const s=nyanzCandidateData_({uuid:()=>"fixture-"+ ++i,now:()=>"2026-12-25T00:00:00Z"}).snapshot(),rows=s.domain.shards.visit,v=rows[0];for(let n=rows.length;n<NATIVE_QUICK_COUNT_;n++)rows.push({...JSON.parse(JSON.stringify(v)),id:"native-visit-"+n});return s}
function nqOk_(r){nqAssert_(r&&r.ok,r?.code||"QUICK_FAILED");return r.data}
function nqNote_(title){return {title,scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:"架空メモ"}}
function nqOne_(s,e){
 const phase=s.phase,advance=p=>{s.checks[phase]=true;s.phase=p};
 const measure=fn=>{const before={...e.metrics},start=Date.now(),response=fn(),r=nqOk_(response);if(Number.isSafeInteger(response.viewDelta?.generation??response.view?.generation))s.generation=response.viewDelta?.generation??response.view.generation;s.measurements[phase]=Date.now()-start;s.apiCalls[phase]=Object.fromEntries(Object.keys(before).map(k=>[k,e.metrics[k]-before[k]]));return r};
 const mutate=(op,action,payload,extra)=>{nqAssert_(!s.inFlight||s.inFlight===op,"CHECKPOINT_MISMATCH");if(s.inFlight===op){const prior=e.call("operation.status",{operationId:op});if(prior.ok){nqAssert_(prior.data.result.ok,"REPLAY_FAILED");s.measurements[phase]=null;s.generation=prior.data.generation;s.inFlight=null;return prior.data.result.data??prior.data.result.item}nqAssert_(prior.code==="NOT_FOUND",prior.code)}else{s.inFlight=op;nqSave_(s)}const result=measure(()=>e.call(action,{operationId:op,...payload},extra));s.inFlight=null;return result};
 if(phase==="seed"){const before={...e.metrics},start=Date.now(),snapshot=nqFixture_();const r=nqOk_(e.j.initializeStep(snapshot,[],null,{emptyDestination:()=>true}));s.measurements.seed=(s.measurements.seed??0)+Date.now()-start;const total=s.apiCalls.seed??{};for(const k of Object.keys(before))total[k]=(total[k]??0)+e.metrics[k]-before[k];s.apiCalls.seed=total;if(Number.isSafeInteger(r.recordsDone))s.seedProgress={done:r.recordsDone,total:r.recordsTotal};if(r.complete){if(s.seedProgress)s.seedProgress.done=s.seedProgress.total;e.auth();advance("view")}return}
 if(phase==="view"){const v=measure(()=>e.call("view.load",{includeDrafts:true,historyMode:"paged"}));nqAssert_(v.shared.domain.shards.visit.length===NATIVE_QUICK_COUNT_);s.visitId=v.shared.domain.shards.visit[0].id;s.generation=v.generation;advance("detail");return}
 const visitFields=v=>({date:v.date.value,hospitalId:v.hospitalId,doctorKind:v.doctor.kind,doctorName:v.doctor.nameSnapshot??"",cats:v.cats.map(c=>({catId:c.catId,weightGrams:c.weightGrams,body:{value:c.body,attachments:c.attachments},regularCheck:c.regularCheck??null})),commonBody:"Firestore直接更新"});
 if(phase==="detail"){const v=measure(()=>e.call("record.get",{target:{type:"visit",id:s.visitId}}));nqAssert_(v.item.id===s.visitId);s.visitRevision=v.item.revision;s.visitFields=visitFields(v.item);advance("visitUpdate");return}
 if(phase==="visitUpdate"){if(!s.visitFields){const v=nqOk_(e.call("record.get",{target:{type:"visit",id:s.visitId}})).item;s.visitRevision=v.revision;s.visitFields=visitFields(v)}mutate("nq-visit","record.update",{target:{type:"visit",id:s.visitId},expectedRevision:s.visitRevision,fields:s.visitFields},{includeView:true,historyMode:"paged",deltaBase:s.generation,compactDelta:true});delete s.visitFields;delete s.visitRevision;advance("noteCreate");return}
 if(phase==="noteCreate"){const n=mutate("nq-note","record.create",{type:"note",fields:nqNote_("架空新規")},{includeView:true,historyMode:"paged",deltaBase:s.generation,compactDelta:true});s.noteId=n.id;s.noteRevision=n.revision;advance("noteUpdate");return}
 if(phase==="noteUpdate"){if(!Number.isSafeInteger(s.noteRevision))s.noteRevision=nqOk_(e.call("record.get",{target:{type:"note",id:s.noteId}})).item.revision;mutate("nq-edit","record.update",{target:{type:"note",id:s.noteId},expectedRevision:s.noteRevision,fields:nqNote_("架空変更")},{includeView:true,historyMode:"paged",deltaBase:s.generation,compactDelta:true});advance("done");return}
 throw Error("INVALID_PHASE")
}
function tickNyanzNativeQuick(){
 nqGuard_();const lock=LockService.getUserLock();if(!lock.tryLock(1000))return {ok:false,code:"BUSY"};let s;
 try{s=nqRead_();nqAssert_(s&&s.project===nqGuard_(),"NOT_READY");if(s.phase==="done"){nqStop_(["tickNyanzNativeQuick"]);return nqReport_(s)}if(s.error){nqStop_(["tickNyanzNativeQuick"]);return nqReport_(s)}
 const started=Date.now(),env=nqEnv_(s);while(s.phase!=="done"&&Date.now()-started<75000&&env.metrics.writeDocuments<400&&env.metrics.get+env.metrics.batchGet+env.metrics.query+env.metrics.commit<65){nqOne_(s,env);nqSave_(s)}
 if(s.phase==="done")nqStop_(["tickNyanzNativeQuick"]);return nqReport_(s)
 }catch(e){if(!s){nqStop_(["tickNyanzNativeQuick"]);return {ok:false,code:"NOT_READY"}};s.error=/^[A-Z0-9_]{1,80}$/.test(e?.message||"")?e.message:"QUICK_RUNTIME_ERROR";nqSave_(s);nqStop_(["tickNyanzNativeQuick"]);return nqReport_(s)}finally{lock.releaseLock()}
}

/* Separate attachment trial in the completed V3 synthetic namespace. */
const NATIVE_MEDIA_KEY_="NYANZ_NATIVE_MEDIA_V2";
function nmRead_(){return JSON.parse(nqProps_().getProperty(NATIVE_MEDIA_KEY_)||"null")}
function nmSave_(s){const raw=JSON.stringify(s);nqAssert_(raw.length<8000,"STATE_LIMIT");nqProps_().setProperty(NATIVE_MEDIA_KEY_,raw)}
function nmReport_(s){const r=s?{ok:!s.error,phase:s.phase,complete:s.phase==="done",count:1000,error:s.error??null,measurements:s.measurements,apiCalls:s.apiCalls,checks:s.checks,thumbnail:s.thumbnail}: {ok:false,code:"INIT_FIRST"};console.log(JSON.stringify(r));return r}
function statusNyanzNativeMedia(){return nmReport_(nmRead_())}
function stopNyanzNativeMedia(){nqGuard_();nqStop_(["tickNyanzNativeMedia"]);return statusNyanzNativeMedia()}
function nmBase_(){const q=nqRead_();nqAssert_(q?.phase==="done"&&q.project===nqGuard_()&&q.root&&q.visitId&&Number.isSafeInteger(q.generation),"COMPLETE_1000_FIRST");return q}
function startNyanzNativeMedia(){return nmStart_([1048576,5242880,1048576,1048576])}
function nmStart_(sizes){const q=nmBase_(),lock=LockService.getUserLock();if(!lock.tryLock(1000))return {ok:false,code:"BUSY"};try{let s=nmRead_();if(!s){s={run:q.run,sizes,phase:"prepare",generation:q.generation,measurements:{},apiCalls:{},checks:{},thumbnail:{},error:null};nmSave_(s)}nqAssert_(s.run===q.run,"RUN_CHANGED");if(s.phase==="done"){nqStop_(["tickNyanzNativeMedia"]);return nmReport_(s)}s.error=null;nmSave_(s);const rows=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==="tickNyanzNativeMedia");for(const t of rows.slice(1))ScriptApp.deleteTrigger(t);if(!rows.length)ScriptApp.newTrigger("tickNyanzNativeMedia").timeBased().everyMinutes(1).create()}finally{lock.releaseLock()}return tickNyanzNativeMedia()}
function nmPdf_(size){
 let p="%PDF-1.4\n",offsets=[0];const stream="BT /F1 12 Tf 20 40 Td (Synthetic Nyanz PDF) Tj ET\n",objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>","<< /Length "+stream.length+" >>\nstream\n"+stream+"endstream"];
 objects.forEach((v,i)=>{offsets.push(p.length);p+=(i+1)+" 0 obj\n"+v+"\nendobj\n"});
 const tail=x=>"xref\n0 6\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+x+"\n%%EOF\n";
 let pad=size-p.length-tail(size).length;for(let i=0;i<3;i++)pad=size-p.length-tail(p.length+pad).length;
 nqAssert_(pad>=2,"PDF_SIZE");p+="%"+("x".repeat(78)+"\n%").repeat(Math.floor((pad-2)/80))+"x".repeat((pad-2)%80)+"\n";p+=tail(p.length);nqAssert_(p.length===size,"PDF_SIZE");return new Uint8Array(Utilities.newBlob(p).getBytes())
}
function nmPacket_(ids,body=""){ids=Array.isArray(ids)?ids:[ids];return {value:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[...(body?[{type:"text",text:body}]:[]),...ids.map((_,i)=>({type:"attachment",attrs:{useId:"fixture-media-use-"+i}}))]}]}},attachments:ids.map((id,i)=>({id:"fixture-media-use-"+i,attachmentId:id,placement:"inline",displayMode:"card",previewSize:"medium"}))}}
function nmOne_(s,q,e){
 const phase=s.phase,advance=p=>{s.checks[phase]=true;s.phase=p},extra=()=>({includeView:true,historyMode:"paged",deltaBase:s.generation,compactDelta:true});
 function measure(fn,allowMissing=false){const before={...e.metrics},at=Date.now(),response=fn();s.measurements[phase]=Date.now()-at;s.apiCalls[phase]=Object.fromEntries(Object.keys(before).map(k=>[k,e.metrics[k]-before[k]]));const gen=response.viewDelta?.generation??response.view?.generation;if(Number.isSafeInteger(gen))s.generation=gen;if(allowMissing&&["THUMBNAIL_NOT_FOUND","NOT_IMPLEMENTED","THUMBNAIL_UNAVAILABLE"].includes(response.code))return response;return nqOk_(response)}
 function mutate(action,payload){const operationId="nm2-"+phase;if(s.inFlight===operationId){const prior=e.call("operation.status",{operationId});if(prior.ok){nqAssert_(prior.data.result.ok,"REPLAY_FAILED");s.measurements[phase]=null;s.generation=prior.data.generation;s.inFlight=null;return prior.data.result.data??prior.data.result.item}nqAssert_(prior.code==="NOT_FOUND",prior.code)}else{s.inFlight=operationId;nmSave_(s)}const result=measure(()=>e.call(action,{operationId,...payload},extra()));s.inFlight=null;return result}
 function upload(index){const bytes=nmPdf_(s.sizes[index]),sha256=e.hashBytes(bytes),base64=Utilities.base64Encode(Array.from(new Int8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength))),id="nm2-pdf-"+(index+1);const data=measure(()=>e.call("media.upload",{uploadId:id,name:id+".pdf",mime:"application/pdf",size:bytes.length,sha256,base64}));nqAssert_(data.size===bytes.length,"UPLOAD_SIZE");s["id"+(index+1)]=data.id;s["sha"+(index+1)]=sha256}
 function read(index){const id=s["id"+(index+1)],r=measure(()=>e.call("media.readNative",{id},{},true)),bytes=new Uint8Array(Utilities.base64Decode(r.base64));nqAssert_(bytes.length===s.sizes[index]&&r.sha256===s["sha"+(index+1)]&&e.hashBytes(bytes)===r.sha256,"ORIGINAL_MISMATCH")}
 function thumb(index){const r=measure(()=>e.call("media.thumbnail.get",{id:s["id"+(index+1)]},{},true),true);s.thumbnail[phase]=r.code??(r.hex?"AVAILABLE":"UNKNOWN");if(r.hex)nqAssert_(r.hex.length>0,"THUMBNAIL_EMPTY")}
 if(phase==="prepare"){const h=e.store.get("head");nqAssert_(h&&Number.isSafeInteger(h.value.generation),"NOT_READY");s.generation=h.value.generation;advance("upload1");return}
 if(phase==="upload1"){upload(0);advance("noteCreate");return}
 if(phase==="noteCreate"){const n=mutate("record.create",{type:"note",fields:{...nqNote_("架空PDF添付試験"),body:nmPacket_(s.id1)}});nqAssert_(n.attachments.some(x=>x.attachmentId===s.id1),"ATTACHMENT_MISSING");s.noteId=n.id;s.noteRevision=n.revision;advance("read1");return}
 if(phase==="read1"){read(0);advance("thumb1");return}
 if(phase==="thumb1"){thumb(0);advance("noteBody");return}
 if(phase==="noteBody"){const n=mutate("record.update",{target:{type:"note",id:s.noteId},expectedRevision:s.noteRevision,fields:{...nqNote_("架空本文更新"),body:nmPacket_(s.id1,"本文変更")}});s.noteRevision=n.revision;nqAssert_(n.attachments.length===1&&n.attachments[0].attachmentId===s.id1,"ATTACHMENT_MISSING");advance("uploadAdd");return}
 if(phase==="uploadAdd"){upload(2);advance("noteAdd");return}
 if(phase==="noteAdd"){const n=mutate("record.update",{target:{type:"note",id:s.noteId},expectedRevision:s.noteRevision,fields:{...nqNote_("架空添付追加"),body:nmPacket_([s.id1,s.id3])}});s.noteRevision=n.revision;nqAssert_(n.attachments.length===2,"ATTACHMENT_MISSING");advance("upload5");return}
 if(phase==="upload5"){upload(1);advance("noteReplace");return}
 if(phase==="noteReplace"){const n=mutate("record.update",{target:{type:"note",id:s.noteId},expectedRevision:s.noteRevision,fields:{...nqNote_("架空PDF添付差替"),body:nmPacket_([s.id2,s.id3])}});s.noteRevision=n.revision;nqAssert_(n.attachments.length===2&&n.attachments.some(x=>x.attachmentId===s.id2),"ATTACHMENT_MISSING");advance("read5");return}
 if(phase==="read5"){read(1);advance("thumb5");return}
 if(phase==="thumb5"){thumb(1);advance("historyOriginal");return}
 if(phase==="historyOriginal"){read(0);advance("noteRemove");return}
 if(phase==="noteRemove"){const n=mutate("record.update",{target:{type:"note",id:s.noteId},expectedRevision:s.noteRevision,fields:{...nqNote_("架空添付削除"),body:nmPacket_(s.id2)}});s.noteRevision=n.revision;nqAssert_(n.attachments.length===1&&n.attachments[0].attachmentId===s.id2,"ATTACHMENT_MISSING");advance("uploadVisit");return}
 if(phase==="uploadVisit"){upload(3);advance("visitAttach");return}
 if(phase==="visitAttach"){const visitId="native-visit-999",v=nqOk_(e.call("record.get",{target:{type:"visit",id:visitId}})).item;if(!s.visitRevision){s.visitRevision=v.revision;nmSave_(s)}const fields={date:v.date.value,hospitalId:v.hospitalId,doctorKind:v.doctor.kind,doctorName:v.doctor.nameSnapshot??"",cats:v.cats.map(c=>({catId:c.catId,weightGrams:c.weightGrams,body:{value:c.body,attachments:c.attachments},regularCheck:c.regularCheck??null})),commonBody:nmPacket_(s.id4)};const z=mutate("record.update",{target:{type:"visit",id:visitId},expectedRevision:s.visitRevision,fields});nqAssert_(z.commonAttachments?.some(x=>x.attachmentId===s.id4),"ATTACHMENT_MISSING");advance("done");return}
 throw Error("INVALID_PHASE")
}
function tickNyanzNativeMedia(){const q=nmBase_(),lock=LockService.getUserLock();if(!lock.tryLock(1000))return {ok:false,code:"BUSY"};let s;try{s=nmRead_();nqAssert_(s&&s.run===q.run,"NOT_READY");if(s.error||s.phase==="done"){nqStop_(["tickNyanzNativeMedia"]);return nmReport_(s)}const e=nqEnv_(q);e.auth();const at=Date.now();while(s.phase!=="done"&&Date.now()-at<50000){nmOne_(s,q,e);nmSave_(s)}if(s.phase==="done")nqStop_(["tickNyanzNativeMedia"]);return nmReport_(s)}catch(e){nqStop_(["tickNyanzNativeMedia"]);if(!s)return {ok:false,code:"NOT_READY"};s.error=/^[A-Z0-9_]{1,80}$/.test(e?.message||"")?e.message:"MEDIA_RUNTIME_ERROR";nmSave_(s);return nmReport_(s)}finally{lock.releaseLock()}}

/* Focused profiler: 1 and 5 MiB, one new note and its replacement. */
const NATIVE_PROFILE_KEY_="NYANZ_NATIVE_MEDIA_PROFILE_V5";
function npRead_(){return JSON.parse(nqProps_().getProperty(NATIVE_PROFILE_KEY_)||"null")}
function npSave_(s){const raw=JSON.stringify(s);nqAssert_(raw.length<8000,"STATE_LIMIT");nqProps_().setProperty(NATIVE_PROFILE_KEY_,raw)}
function npReport_(s){const r=s?{ok:!s.error,complete:s.phase==="done",phase:s.phase,error:s.error??null,units:"ms",format:"[calls,ms]",sizes:s.sizes,codec:s.codec??null,calibration:s.calibration??null,db:s.db??null,results:s.results}: {ok:false,code:"INIT_FIRST"};console.log(JSON.stringify(r));return r}
function statusNyanzNativeMediaProfile(){return npReport_(npRead_())}
function stopNyanzNativeMediaProfile(){nqGuard_();nqStop_(["tickNyanzNativeMediaProfile"]);return statusNyanzNativeMediaProfile()}
function startNyanzNativeMediaProfile(){return npStart_([1048576,5242880])}
function npStart_(sizes){const q=nmBase_(),lock=LockService.getUserLock();if(!lock.tryLock(1000))return {ok:false,code:"BUSY"};try{let s=npRead_();if(!s){nqAssert_(nmRead_()?.phase==="done","COMPLETE_MEDIA_FIRST");s={run:q.run,sizes,phase:"calibrate",results:{},error:null};npSave_(s)}nqAssert_(s.run===q.run,"RUN_CHANGED");if(s.phase==="done"){nqStop_(["tickNyanzNativeMediaProfile"]);return npReport_(s)}s.error=null;npSave_(s);const rows=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==="tickNyanzNativeMediaProfile");for(const t of rows.slice(1))ScriptApp.deleteTrigger(t);if(!rows.length)ScriptApp.newTrigger("tickNyanzNativeMediaProfile").timeBased().everyMinutes(1).create()}finally{lock.releaseLock()}return tickNyanzNativeMediaProfile()}
function npOne_(s,q){
 const phase=s.phase;if(phase==="calibrate"){const a=npCalibrate_(Math.min(s.sizes[0],1048576));s.codec={...a.codec,checksum:true};s.calibration=a.timings;s.phase="upgrade";return}if(phase==="upgrade"){const e=nqEnv_(q,null,s.codec);nqOk_(e.j.upgradeLeanHead());s.phase="db";return}const profile={},e=nqEnv_(q,profile,s.codec);e.auth();
 function measure(fn){for(const k of Object.keys(profile))delete profile[k];const before={...e.metrics},at=Date.now(),response=fn(),total=Date.now()-at;const counts=Object.fromEntries(Object.keys(before).map(k=>[k,e.metrics[k]-before[k]]));const sum=Object.values(profile).reduce((a,x)=>a+x[1],0);s.results[phase]={total,fsMs:counts.httpMs,reads:counts.readDocuments,writes:counts.writeDocuments,parts:Object.fromEntries(Object.entries(profile).map(([k,v])=>[k,v.slice()])),otherMs:Math.max(0,total-counts.httpMs-sum)};const gen=response.viewDelta?.generation??response.view?.generation;if(Number.isSafeInteger(gen))s.generation=gen;return nqOk_(response)}
 if(phase==="db"){const summary=(name,fn)=>{const r=measure(fn),p=s.results[phase];s.db=s.db??{};s.db[name]={ms:p.total,reads:p.reads,writes:p.writes,driveCalls:Object.entries(p.parts).filter(([k])=>k.startsWith("drive.")).reduce((n,[,v])=>n+v[0],0)};delete s.results[phase];return r};summary("session",()=>e.call("session.me"));const view=summary("view",()=>e.call("view.load",{includeDrafts:true,historyMode:"paged"}));nqAssert_(view.shared.domain.shards.visit.length===1000,"COUNT_MISMATCH");const same=summary("refresh",()=>e.call("view.load",{includeDrafts:true,historyMode:"paged",knownGeneration:view.generation}));nqAssert_(same.notModified===true,"REFRESH_MISMATCH");const v=summary("detail",()=>e.call("record.get",{target:{type:"visit",id:q.visitId}}));nqAssert_(v.item.id===q.visitId,"DETAIL_MISMATCH");const quota=summary("quota",()=>e.call("storage.usage",{}));nqAssert_(Number.isSafeInteger(quota.committedCount),"QUOTA_MISMATCH");nqAssert_(Object.values(s.db).every(x=>x.driveCalls===0&&x.writes===0),"UNEXPECTED_IO");s.phase="upload1";return}
 function upload(i){const bytes=nmPdf_(s.sizes[i]),sha256=e.hashBytes(bytes),base64=Utilities.base64Encode(Array.from(new Int8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength))),id="np5-pdf-"+(i+1);const d=measure(()=>e.call("media.upload",{uploadId:id,name:id+".pdf",mime:"application/pdf",size:bytes.length,sha256,base64}));nqAssert_(d.size===bytes.length,"UPLOAD_SIZE");s["id"+(i+1)]=d.id;s["sha"+(i+1)]=sha256}
 function save(i){const op="np5-"+phase;let result;if(s.inFlight===op){const prior=e.call("operation.status",{operationId:op});if(prior.ok){nqAssert_(prior.data.result.ok,"REPLAY_FAILED");s.generation=prior.data.generation;s.results[phase]={recovered:true};result=prior.data.result.data??prior.data.result.item}else nqAssert_(prior.code==="NOT_FOUND",prior.code)}else{s.inFlight=op;npSave_(s)}
 if(!result){const h=e.store.get("head");nqAssert_(h&&Number.isSafeInteger(h.value.generation),"NOT_READY");s.generation=h.value.generation;const fields={...nqNote_("架空速度内訳"),body:nmPacket_(s["id"+(i+1)])};const payload=i?{operationId:op,target:{type:"note",id:s.noteId},expectedRevision:s.noteRevision,fields}:{operationId:op,type:"note",fields};result=measure(()=>e.call(i?"record.update":"record.create",payload,{includeView:true,historyMode:"paged",deltaBase:s.generation,compactDelta:true}))}nqAssert_(result.attachments.some(x=>x.attachmentId===s["id"+(i+1)]),"ATTACHMENT_MISSING");s.noteId=result.id;s.noteRevision=result.revision;s.inFlight=null}
 function read(i){const d=measure(()=>e.call("media.readNative",{id:s["id"+(i+1)]},{},true));const bytes=new Uint8Array(Utilities.base64Decode(d.base64));nqAssert_(bytes.length===s.sizes[i]&&d.sha256===s["sha"+(i+1)]&&e.hashBytes(bytes)===d.sha256,"ORIGINAL_MISMATCH")}
 if(phase==="upload1"){upload(0);s.phase="save1"}else if(phase==="save1"){save(0);s.phase="read1"}else if(phase==="read1"){read(0);s.phase="upload5"}else if(phase==="upload5"){upload(1);s.phase="save5"}else if(phase==="save5"){save(1);s.phase="read5"}else if(phase==="read5"){read(1);s.phase="done"}else throw Error("INVALID_PHASE")
}
function tickNyanzNativeMediaProfile(){const q=nmBase_(),lock=LockService.getUserLock();if(!lock.tryLock(1000))return {ok:false,code:"BUSY"};let s;try{s=npRead_();nqAssert_(s&&s.run===q.run,"NOT_READY");if(s.error||s.phase==="done"){nqStop_(["tickNyanzNativeMediaProfile"]);return npReport_(s)}const at=Date.now();while(s.phase!=="done"&&Date.now()-at<45000){npOne_(s,q);npSave_(s)}if(s.phase==="done")nqStop_(["tickNyanzNativeMediaProfile"]);return npReport_(s)}catch(e){nqStop_(["tickNyanzNativeMediaProfile"]);if(!s)return {ok:false,code:"NOT_READY"};s.error=/^[A-Z0-9_]{1,80}$/.test(e?.message||"")?e.message:"PROFILE_RUNTIME_ERROR";npSave_(s);return npReport_(s)}finally{lock.releaseLock()}}

/* Runtime compatibility and speed gate, using identical binary data. */
function npSigned_(b,mode){const v=new Int8Array(b.buffer,b.byteOffset,b.byteLength);if(mode==="typed")return v;if(mode==="loop"){const a=new Array(v.length);for(let i=0;i<v.length;i++)a[i]=v[i];return a}return Array.from(v)}
function npDigest_(b,mode){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,npSigned_(b,mode)).map(x=>(x&255).toString(16).padStart(2,"0")).join("")}
function npEncode_(b,mode){return Utilities.base64Encode(npSigned_(b,mode))}
function npCalibrate_(size){const buf=new Uint8Array(size+7);for(let i=0;i<buf.length;i++)buf[i]=(i*73+193)&255;const bytes=buf.subarray(3,3+size),small=buf.subarray(1,258),timings={},codec={};
 for(const [name,fn] of [["sha",npDigest_],["base64",npEncode_]]){const expectedSmall=fn(small,"array"),expected=fn(bytes,"array"),rows={};for(const mode of ["array","loop","typed"]){try{if(fn(small,mode)!==expectedSmall){rows[mode]=null;continue}let best=Infinity;for(let i=0;i<2;i++){const at=Date.now(),actual=fn(bytes,mode);const ms=Date.now()-at;if(actual!==expected)throw Error("CODEC_MISMATCH");best=Math.min(best,ms)}rows[mode]=best}catch(e){rows[mode]=null}}nqAssert_(rows.array!==null,"CODEC_BASELINE");const supported=Object.keys(rows).filter(k=>rows[k]!==null);supported.sort((a,b)=>rows[a]-rows[b]);codec[name]=supported[0];timings[name]=rows}
 return {codec,timings}
}
