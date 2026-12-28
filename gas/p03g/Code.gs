// Generated P03g HTTP candidate. Synthetic only; do not deploy before review.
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
function createSnapshotJournal({backend,hash,hashBytes,byteSize,mode,resolveMedia=()=>null,detectMedia=()=>null,maxBytes=2*1024*1024,chunkBytes=256*1024,reuseParts=false,compact=false,deferMedia=false,selectiveReads=false,recordOriented=false,requestScope=()=>null,maxCommittedBytes=24*1024*1024,maxCommittedCount=100,maxOriginalBytes=12*1024*1024}){
 if(mode!=="SYNTHETIC_ONLY")throw Error("DISABLED");
 const ok=data=>({ok:true,data}),no=code=>({ok:false,code}),kinds=[...Object.keys(groups),"notifications"],emptyDrafts=()=>({generation:0,owners:{"fixture-admin":{},"fixture-member":{}}});
 const maxFile=maxOriginalBytes,fullReadLimit=24*1024*1024,maxTotal=maxCommittedBytes,maxCount=maxCommittedCount;
 if(!gen(maxFile)||maxFile<1||maxFile>24*1024*1024||!gen(maxTotal)||maxTotal<1||maxTotal>2*1024**3||!gen(maxCount)||maxCount<1||maxCount>10000||!deferMedia&&(maxTotal>fullReadLimit||maxCount>100))throw Error("SIZE_LIMIT");
 if(!Number.isSafeInteger(chunkBytes)||chunkBytes<1||chunkBytes>256*1024)throw Error("SIZE_LIMIT");
 function mediaRefs(s){const ids=new Set();function visit(x){if(!x||typeof x!=="object")return;if(Object.hasOwn(x,"attachmentId")&&!["sample-photo","sample-pdf","sample-video"].includes(x.attachmentId)){if(!id(x.attachmentId)||!x.attachmentId.startsWith("local-"))throw Error("INVALID_REFERENCE");ids.add(x.attachmentId)}for(const v of Object.values(x))visit(v)}visit(s);if(ids.size>maxCount)throw Error("SIZE_LIMIT");return ids}
 const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
 function fromHex(s){if(typeof s!=="string"||s.length%2||s.length>2*chunkBytes||!/^[0-9a-f]*$/.test(s))throw Error("INTEGRITY_ERROR");const b=new Uint8Array(s.length/2);for(let i=0;i<b.length;i++)b[i]=parseInt(s.slice(i*2,i*2+2),16);return b}
 const goodName=x=>typeof x==="string"&&x.length>0&&x.length<=180&&!/[\x00-\x1f\x7f\\/]/.test(x);
 function inspectMedia(m){if(!m||!id(m.id)||!m.id.startsWith("local-")||!goodName(m.name)||!(m.bytes instanceof Uint8Array)||m.bytes.length<1||m.bytes.length>maxFile)throw Error("MEDIA_NOT_CONNECTED");const type=detectMedia(m.bytes,m.mime);if(!type||type.mime!==m.mime||type.ext!==m.ext)throw Error("INTEGRITY_ERROR");const sha256=hashBytes?.(m.bytes);if(!digest(sha256))throw Error("INTEGRITY_ERROR");return {id:m.id,name:m.name,mime:m.mime,ext:m.ext,size:m.bytes.length,sha256}}
 const native=typeof backend.putOriginal==="function"&&typeof backend.getOriginal==="function";
 function rawRef(ref,m){if(!exact(ref,["key","sha256","bytes"])||!id(ref.key)||ref.sha256!==m.sha256||ref.bytes!==m.size)throw Error("INTEGRITY_ERROR");return ref}
 function rawBytes(ref,m){if(!native)throw Error("INTEGRITY_ERROR");const bytes=backend.getOriginal(rawRef(ref,m),m);if(!(bytes instanceof Uint8Array)||bytes.length!==m.size||hashBytes(bytes)!==m.sha256)throw Error("INTEGRITY_ERROR");return bytes}
 function putMedia(m,meta=inspectMedia(m)){if(native){const raw=m.raw?rawRef(m.raw,meta):backend.putOriginal(meta,m.bytes);rawBytes(raw,meta);return {...meta,raw}}const chunks=[];for(let offset=0;offset<m.bytes.length;offset+=chunkBytes){const bytes=m.bytes.slice(offset,offset+chunkBytes);chunks.push(put({id:m.id,offset,hex:hex(bytes)}))}return {...meta,chunks}}
 function mediaMetadata(m){
  if(!(exact(m,["id","name","mime","ext","size","sha256","chunks"])||exact(m,["id","name","mime","ext","size","sha256","raw"]))||!id(m.id)||!m.id.startsWith("local-")||!goodName(m.name)||!gen(m.size)||m.size<1||m.size>maxFile||!digest(m.sha256)||(!m.raw&&(!Array.isArray(m.chunks)||m.chunks.length!==Math.ceil(m.size/chunkBytes)))||!Object.hasOwn({"image/png":"png","image/jpeg":"jpg","image/gif":"gif","image/heic":"heic","image/heif":"heif","image/avif":"avif","application/pdf":"pdf","video/mp4":"mp4","video/quicktime":"mov","audio/mp4":"m4a"},m.mime)||({"image/png":"png","image/jpeg":"jpg","image/gif":"gif","image/heic":"heic","image/heif":"heif","image/avif":"avif","application/pdf":"pdf","video/mp4":"mp4","video/quicktime":"mov","audio/mp4":"m4a"})[m.mime]!==m.ext)throw Error("INTEGRITY_ERROR");
  if(m.raw)rawRef(m.raw,m);else for(const ref of m.chunks)checkRef(ref);
  return {id:m.id,name:m.name,mime:m.mime,ext:m.ext,size:m.size,sha256:m.sha256};
 }
 function readPiece(m,index){
  const offset=index*chunkBytes,ref=m.chunks[index],c=JSON.parse(read(ref));
  if(!exact(c,["id","offset","hex"])||c.id!==m.id||c.offset!==offset)throw Error("INTEGRITY_ERROR");
  const b=fromHex(c.hex);if(b.length!==Math.min(chunkBytes,m.size-offset))throw Error("INTEGRITY_ERROR");return b;
 }
 function readMedia(m){
  const storedMeta=mediaMetadata(m);if(m.raw){const bytes=rawBytes(m.raw,storedMeta),x={id:m.id,name:m.name,mime:m.mime,ext:m.ext,bytes},t=detectMedia(bytes,m.mime);if(!t||t.mime!==m.mime||t.ext!==m.ext)throw Error("INTEGRITY_ERROR");return x}
  const bytes=new Uint8Array(m.size);let offset=0;
  for(let index=0;index<m.chunks.length;index++){const b=readPiece(m,index);bytes.set(b,offset);offset+=b.length}
  const x={id:m.id,name:m.name,mime:m.mime,ext:m.ext,bytes},meta=inspectMedia(x);if(offset!==m.size||meta.sha256!==m.sha256)throw Error("INTEGRITY_ERROR");return x
 }
 function collect(s,old=[],lookup=resolveMedia){
  const ids=mediaRefs(s),prior=new Map(old.map(m=>[m.id,m])),out=[];let total=0;
  for(const id of ids){const existing=prior.get(id),m=existing||lookup(id);if(!m||m.id!==id)throw Error("MEDIA_NOT_CONNECTED");const meta=existing?null:inspectMedia(m),size=existing?existing.size:meta.size;total+=size;if(total>maxTotal)throw Error("SIZE_LIMIT");out.push({existing,m,meta})}
  validateSnapshot(s,ids);return out
 }
 const code=e=>["BUSY","INTEGRITY_ERROR","INVALID_REFERENCE","SCHEMA_MISMATCH","MEDIA_NOT_CONNECTED","SIZE_LIMIT","WRITE_FAILED"].includes(e.message)?e.message:"MAINTENANCE";
 function checkRef(ref){if(!exact(ref,["key","sha256","bytes"])||!id(ref.key)||!digest(ref.sha256)||!gen(ref.bytes)||ref.bytes>maxBytes)throw Error("INTEGRITY_ERROR")}
 function read(ref){checkRef(ref);const t=backend.getBlob(ref.key);if(typeof t!=="string"||byteSize(t)!==ref.bytes||hash(t)!==ref.sha256)throw Error("INTEGRITY_ERROR");return t}
 function put(v){const t=JSON.stringify(v),bytes=byteSize(t);if(bytes>maxBytes)throw Error("SIZE_LIMIT");const ref={key:backend.putBlob(t),sha256:hash(t),bytes};if(read(ref)!==t)throw Error("INTEGRITY_ERROR");return ref}
 // Schema 6 is used only when an otherwise valid metadata shard or media
 // index cannot fit the Drive port's per-blob limit. Each fragment is
 // immutable and read-back verified; the head is published only at the end.
 const segmentUnitLimit=64*1024*1024,segmentSize=Math.min(1024*1024,maxBytes-256);
 function putSegments(v,prior=null,keepUnchanged=false){
  const raw=JSON.stringify(v);if(segmentSize<1||raw.length>segmentUnitLimit)throw Error("SIZE_LIMIT");
  const sha256=hash(raw),pieces=[];let at=0;
  if(keepUnchanged&&prior?.sha256===sha256&&prior.units===raw.length)return prior;
  while(at<raw.length){let size=Math.min(segmentSize,raw.length-at),piece;for(;;){piece={offset:at,text:raw.slice(at,at+size)};if(byteSize(JSON.stringify(piece))<=maxBytes)break;if(size<=1)throw Error("SIZE_LIMIT");size=Math.floor(size/2)}pieces.push(piece);at+=size}
  // Prior references were validated by load in this same lock. Keep already efficient unchanged parts.
  if(prior?.sha256===sha256&&prior.units===raw.length&&prior.segments.length<=pieces.length)return prior;
  const previous=new Map((prior?.segments||[]).map(ref=>[ref.sha256+":"+ref.bytes,ref]));
  const segments=pieces.map(piece=>{const t=JSON.stringify(piece),ref=previous.get(hash(t)+":"+byteSize(t));return ref&&read(ref)===t?ref:put(piece)});
  return {units:raw.length,sha256,segments};
 }
 function readSegments(d){if(!exact(d,["units","sha256","segments"])||!gen(d.units)||d.units<1||d.units>segmentUnitLimit||!digest(d.sha256)||!Array.isArray(d.segments)||!d.segments.length||d.segments.length>10000)throw Error("INTEGRITY_ERROR");let at=0;const pieces=[];for(const ref of d.segments){const p=JSON.parse(read(ref));if(!exact(p,["offset","text"])||p.offset!==at||typeof p.text!=="string"||!p.text.length||p.text.length>1024*1024||at+p.text.length>d.units)throw Error("INTEGRITY_ERROR");pieces.push(p.text);at+=p.text.length}const raw=pieces.join("");if(at!==d.units||hash(raw)!==d.sha256)throw Error("INTEGRITY_ERROR");return JSON.parse(raw)}
 // Schema 7 physically separates active records from history, conflicts and replay ledgers.
 const selectiveKeys=["domain","domainHistory","domainConflicts","domainOps","medical","medicalHistory","medicalConflicts","medicalOps","notes","notesHistory","notesConflicts","notesOps","notifications","concernHistory","access"];
 function mediaAccess(s){
  const shared=new Set(),privateRefs=Object.fromEntries(actors.map(a=>[a,new Set()]));
  function refs(x,out){if(!x||typeof x!=="object")return;if(typeof x.attachmentId==="string"&&x.attachmentId.startsWith("local-"))out.add(x.attachmentId);for(const v of Object.values(x))refs(v,out)}
  for(const k of Object.keys(groups)){const x=s[k];refs(x[k==="domain"?"shards":"records"],shared);refs(x.history,shared);for(const c of x.conflicts){const a=c.actor??c.createdBy;if(actors.includes(a))refs(c,privateRefs[a])}for(const e of Object.values(x[k==="domain"?"operations":"ops"])){const a=JSON.parse(e.signature).actor;if(actors.includes(a))refs(e.result,privateRefs[a])}}
  for(const setting of Object.values(s.notes.settings))refs(setting.userProfile,shared);
  for(const a of actors)refs(s.drafts?.owners[a],privateRefs[a]);
  return Object.fromEntries(actors.map(a=>[a,[...new Set([...shared,...privateRefs[a]])].sort()]));
 }
 function concernHistory(s){return s.medical.history.filter(h=>h.type==="concern"&&h.before&&h.before.status!==h.after?.status).map(h=>({type:h.type,recordId:h.recordId,at:h.at,actor:h.actor,before:{status:h.before.status},after:{status:h.after.status,statusReason:h.after.statusReason??""}}))}
 function selectiveValues(s){
  const out={};for(const k of Object.keys(groups)){const x=s[k],op=k==="domain"?"operations":"ops",base={...x};delete base.history;delete base.conflicts;delete base[op];out[k]={order:Object.keys(x),state:base};out[k+"History"]=x.history;out[k+"Conflicts"]=x.conflicts;out[k+"Ops"]=x[op]}
  out.notifications=s.notifications;if(s.drafts)out.drafts=s.drafts;out.concernHistory=concernHistory(s);out.access=mediaAccess(s);return out;
 }

 // Schema 8 candidate: immutable individual record/auxiliary JSON plus hashed
 // bucket indexes and ordered logical layout. No owner or HTTP switch is
 // exposed by this implementation. Existing gateway semantics are retained.
 const graphKey=(type,key)=>type+"/"+key;
 const bucketOf=key=>hash(key).slice(0,2);
 function graphPlan(s){
  const rows=new Map();
  function add(type,key,value){const k=graphKey(type,key);if(rows.has(k)||!id(type)||!id(key))throw Error("INTEGRITY_ERROR");rows.set(k,value);return {kind:"ref",type,id:key}}
  const auxiliary=(path,value)=>add("legacyArchive","legacy-"+hash(JSON.stringify(path)),value);
  function walk(v,path){
   const group=groups[path[0]],rowKey=path[0]==="domain"?"shards":"records";
   if(path.length===4&&group&&path[1]===rowKey&&Number.isInteger(path[3]))return add(v.type,v.id,v);
   if(path.length===3&&group&&path[1]===rowKey)return {kind:"array",items:v.map((x,i)=>walk(x,[...path,i]))};
   if(path.length===2&&group&&["history","conflicts"].includes(path[1]))return {kind:"array",items:v.map((x,i)=>auxiliary([...path,i],x))};
   if(path.length===2&&group&&["operations","ops"].includes(path[1]))return {kind:"object",entries:Object.entries(v).map(([k,x])=>[k,auxiliary([...path,k],x)])};
   if(path.length===1&&path[0]==="notifications")return auxiliary(path,v); // Small shared state, not a medical record.
   if(path.length===3&&path[0]==="drafts"&&path[1]==="owners")return {kind:"object",entries:Object.entries(v).map(([k,x])=>[k,auxiliary([...path,k],x)])};
   if(v===null||typeof v!=="object")return {kind:"scalar",value:v};
   if(path.length>=3)return auxiliary(path,v);
   if(Array.isArray(v))return {kind:"array",items:v.map((x,i)=>walk(x,[...path,i]))};
   return {kind:"object",entries:Object.entries(v).map(([k,x])=>[k,walk(x,[...path,k])])};
  }
  return {layout:walk(s,[]),rows};
 }
 function graphDescriptor(d){
  if(!plain(d)||!digest(d.sha256))throw Error("INTEGRITY_ERROR");
  if(exact(d,["sha256","ref"])){checkRef(d.ref);if(d.ref.sha256!==d.sha256)throw Error("INTEGRITY_ERROR");return [d.ref]}
  if(exact(d,["sha256","txRef","field"])){checkRef(d.txRef);if(!["record","history","operation","notifications"].includes(d.field))throw Error("INTEGRITY_ERROR");return [d.txRef]}
  if(!exact(d,["sha256","part"])||!plain(d.part)||d.part.sha256!==d.sha256||!Array.isArray(d.part.segments)||!d.part.segments.length)throw Error("INTEGRITY_ERROR");
  d.part.segments.forEach(checkRef);return d.part.segments;
 }
 function graphValue(d){
  graphDescriptor(d);let value;
  if(d.txRef){const tx=JSON.parse(read(d.txRef));if(!exact(tx,["kind","record","history","operation","notifications"])||tx.kind!=="visit-tx-v1")throw Error("INTEGRITY_ERROR");value=tx[d.field]}
  else value=d.ref?JSON.parse(read(d.ref)):readSegments(d.part);
  if(hash(JSON.stringify(value))!==d.sha256)throw Error("INTEGRITY_ERROR");return value
 }
 function putGraphValue(value,prior=null){
  const raw=JSON.stringify(value),sha256=hash(raw);if(prior?.sha256===sha256)return prior;
  return byteSize(raw)<=maxBytes?{sha256,ref:put(value)}:{sha256,part:putSegments(value,prior?.part??null)};
 }

 const overlayLimit=256,overlayMemo=new WeakMap();
 const archiveId=path=>"legacy-"+hash(JSON.stringify(path));
 const archiveKey=path=>graphKey("legacyArchive",archiveId(path));
 const archiveNode=path=>({kind:"ref",type:"legacyArchive",id:archiveId(path)});
 function layoutNode(layout,...path){
  let node=layout;
  for(const key of path){
   if(node?.kind!=="object"||!Array.isArray(node.entries))throw Error("INTEGRITY_ERROR");
   const matches=node.entries.filter(x=>Array.isArray(x)&&x[0]===key);if(matches.length!==1)throw Error("INTEGRITY_ERROR");node=matches[0][1];
  }
  return node;
 }
 function overlayIndex(m){
  if(overlayMemo.has(m))return overlayMemo.get(m);
  const byKey=new Map(),byBucket=new Map(),historyByBucket=new Map(),ops=new Set();
  if(!Array.isArray(m.overlay)||m.overlay.length>overlayLimit||m.overlay.length>m.generation)throw Error("INTEGRITY_ERROR");
  const add=(k,d)=>{graphDescriptor(d);byKey.set(k,d);const b=bucketOf(k);if(!byBucket.has(b))byBucket.set(b,new Map());byBucket.get(b).set(k,d)};
  let previous=m.generation-m.overlay.length;
  for(const x of m.overlay){
   if(!exact(x,["generation","domainGeneration","visitId","operationId","historyIndex","ref","hashes"])||!gen(x.generation)||x.generation!==previous+1||!gen(x.domainGeneration)||!id(x.visitId)||!id(x.operationId)||!(x.historyIndex===null||gen(x.historyIndex))||ops.has(x.operationId)||!exact(x.hashes,["record","history","operation","notifications"])||Object.values(x.hashes).some(v=>!digest(v)))throw Error("INTEGRITY_ERROR");
   checkRef(x.ref);previous=x.generation;ops.add(x.operationId);
   const d=field=>({sha256:x.hashes[field],txRef:x.ref,field}),key=graphKey("visit",x.visitId),b=bucketOf(key),historyPath=["domain","history",x.historyIndex];
   add(key,d("record"));add(archiveKey(["domain","operations",x.operationId]),d("operation"));add(archiveKey(["notifications"]),d("notifications"));
   if(x.historyIndex!==null){
    add(archiveKey(historyPath),d("history"));
    if(!historyByBucket.has(b))historyByBucket.set(b,new Map());
    const h=historyByBucket.get(b);if(!h.has(key))h.set(key,[]);h.get(key).push(archiveId(historyPath));
   }
  }
  const out={byKey,byBucket,historyByBucket};overlayMemo.set(m,out);return out;
 }
 function effectiveLayout(m){
  const layout=readSegments(m.layout);
  if(!m.overlay.length)return layout;
  overlayIndex(m);
  const visits=layoutNode(layout,"domain","shards","visit"),history=layoutNode(layout,"domain","history"),ops=layoutNode(layout,"domain","operations"),generation=layoutNode(layout,"domain","generation");
  if(visits.kind!=="array"||history.kind!=="array"||ops.kind!=="object"||generation.kind!=="scalar"||!gen(generation.value))throw Error("INTEGRITY_ERROR");
  const keys=new Set(ops.entries.map(x=>x[0]));
  for(const x of m.overlay){
   const i=visits.items.findIndex(n=>n.type==="visit"&&n.id===x.visitId);
   if(keys.has(x.operationId)||x.domainGeneration!==generation.value+1)throw Error("INTEGRITY_ERROR");
   if(x.historyIndex===null){
    if(i>=0)throw Error("INTEGRITY_ERROR");visits.items.push({kind:"ref",type:"visit",id:x.visitId});
   }else{
    if(i<0||x.historyIndex!==history.items.length)throw Error("INTEGRITY_ERROR");
    visits.items.push(visits.items.splice(i,1)[0]);history.items.push(archiveNode(["domain","history",x.historyIndex]));
   }
   ops.entries.push([x.operationId,archiveNode(["domain","operations",x.operationId])]);keys.add(x.operationId);generation.value=x.domainGeneration;
  }
  return layout;
 }
 function graphBucketKeys(m){return [...new Set([...Object.keys(m.rowBuckets),...overlayIndex(m).byBucket.keys()])]}
 function graphFindDescriptor(m,key,cache){
  const tx=overlayIndex(m).byKey.get(key);if(tx)return tx;
  const rows=graphBucket(m,bucketOf(key),cache);return Object.hasOwn(rows,key)?rows[key]:null;
 }
 function graphBucket(m,k,cache){
  if(cache.has(k))return cache.get(k);const d=m.rowBuckets[k],entries=d===undefined?{}:readSegments(d);
  if(!plain(entries))throw Error("INTEGRITY_ERROR");
  for(const [key,row] of Object.entries(entries)){const bits=key.split("/");if(bits.length!==2||!bits.every(id)||bucketOf(key)!==k)throw Error("INTEGRITY_ERROR");graphDescriptor(row)}
  for(const [key,row] of overlayIndex(m).byBucket.get(k)||[])entries[key]=row;
  cache.set(k,entries);return entries;
 }
 function graphLookup(m,type,key,cache){
  const d=graphFindDescriptor(m,graphKey(type,key),cache);
  if(!d)throw Error("INTEGRITY_ERROR");const r=graphValue(d);
  if(type!=="legacyArchive"&&(!plain(r)||r.id!==key||r.type!==type))throw Error("INTEGRITY_ERROR");return r;
 }
 function readGraph(m,{view=false}={}){
  const buckets=new Map(),used=new Set(),layout=effectiveLayout(m),rowRefs=[];
  if(typeof backend.prefetchBlobs==="function"&&!view){backend.prefetchBlobs(Object.values(m.rowBuckets).flatMap(d=>d.segments));const refs=[];for(const k of graphBucketKeys(m))for(const d of Object.values(graphBucket(m,k,buckets)))refs.push(...graphDescriptor(d));backend.prefetchBlobs(refs)}
  function walk(node,path){
   if(!plain(node))throw Error("INTEGRITY_ERROR");
   if(view&&path.length===2&&Object.hasOwn(groups,path[0])){
    if(["history","conflicts"].includes(path[1]))return path[0]==="medical"&&path[1]==="history"?readSegments(m.concernHistory):[];
    if(["ops","operations"].includes(path[1]))return {};
   }
   if(node.kind==="scalar"&&exact(node,["kind","value"]))return node.value;
   if(node.kind==="array"&&exact(node,["kind","items"])&&Array.isArray(node.items))return node.items.map((x,i)=>walk(x,[...path,i]));
   if(node.kind==="object"&&exact(node,["kind","entries"])&&Array.isArray(node.entries)){
    const seen=new Set();return Object.fromEntries(node.entries.map(e=>{if(!Array.isArray(e)||e.length!==2||typeof e[0]!=="string"||seen.has(e[0]))throw Error("INTEGRITY_ERROR");seen.add(e[0]);return [e[0],walk(e[1],[...path,e[0]])]}));
   }
   if(node.kind!=="ref"||!exact(node,["kind","type","id"])||!id(node.type)||!id(node.id))throw Error("INTEGRITY_ERROR");
   const key=graphKey(node.type,node.id);if(used.has(key))throw Error("INTEGRITY_ERROR");used.add(key);return graphLookup(m,node.type,node.id,buckets);
  }
  const snapshot=walk(layout,[]);
  if(!view){
   for(const k of graphBucketKeys(m)){const entries=graphBucket(m,k,buckets);for(const [key,d] of Object.entries(entries)){if(!used.has(key))throw Error("INTEGRITY_ERROR");rowRefs.push(...graphDescriptor(d))}}
  }
  return {snapshot,buckets,rowRefs};
 }
 function historyIndexes(s){
  const buckets=new Map();
  for(const group of Object.keys(groups)){
   s[group].history.forEach((h,i)=>{
    const k=graphKey(h.type,h.recordId),b=bucketOf(k),ref="legacy-"+hash(JSON.stringify([group,"history",i]));
    if(!buckets.has(b))buckets.set(b,Object.create(null));const rows=buckets.get(b);
    if(!Object.hasOwn(rows,k))rows[k]=[];rows[k].push(ref);
   });
  }
  return buckets;
 }
 function historyBucket(m,k){
  const d=m.historyBuckets[k],rows=d===undefined?{}:readSegments(d);
  if(!plain(rows))throw Error("INTEGRITY_ERROR");
  for(const [key,refs] of Object.entries(rows)){
   const bits=key.split("/");
   if(bits.length!==2||!bits.every(id)||bucketOf(key)!==k||!Array.isArray(refs)||!refs.length||new Set(refs).size!==refs.length||refs.some(r=>typeof r!=="string"||!/^legacy-[a-f0-9]{64}$/.test(r)))throw Error("INTEGRITY_ERROR");
  }
  for(const [key,refs] of overlayIndex(m).historyByBucket.get(k)||[])rows[key]=[...(rows[key]||[]),...refs];
  return rows;
 }
 function verifyHistoryIndexes(m,s){
  const expected=historyIndexes(s),keys=[...new Set([...Object.keys(m.historyBuckets),...overlayIndex(m).historyByBucket.keys()])].sort();
  if(JSON.stringify(keys)!==JSON.stringify([...expected.keys()].sort()))throw Error("INTEGRITY_ERROR");
  const canonical=v=>JSON.stringify(Object.entries(v).sort((a,b)=>a[0].localeCompare(b[0])));
  for(const k of keys)if(canonical(historyBucket(m,k))!==canonical(expected.get(k)))throw Error("INTEGRITY_ERROR");
 }
 function graphRefs(m,g){
  return [...m.layout.segments,...Object.values(m.rowBuckets).flatMap(d=>d.segments),...m.access.segments,...m.concernHistory.segments,...m.relationTargets.segments,...Object.values(m.historyBuckets).flatMap(d=>d.segments),...m.overlay.map(x=>x.ref),...Object.values(m.viewBase).flatMap(d=>d.segments),...Object.values(m.archiveBase).flatMap(d=>d.segments),...(g.rowRefs??readGraph(m).rowRefs)];
 }
 function relationTargets(s){return [...new Set((s.medical.records.relation||[]).filter(r=>!r.deletedAt).flatMap(r=>[graphKey(r.from.type,r.from.id),graphKey(r.to.type,r.to.id)]))].sort()}
 function graphHash(m){const {graphHash,...body}=m;return hash(JSON.stringify(body))}
 // Small validation context, derived from the same authoritative records.
 // No personal settings, record bodies or photos are copied to this index.
 function visitContext(s){
  const cats=s.domain.shards.cat.map(r=>({id:r.id,type:r.type,deletedAt:r.deletedAt??null,rank:r.rank??0})),hospitals=s.domain.shards.hospital.map(r=>({id:r.id,type:r.type,deletedAt:r.deletedAt??null,name:r.name,primaryDoctorName:r.primaryDoctorName??null}));
  const v={cats,hospitals,relations:relationTargets(s)};
  return byteSize(JSON.stringify(v))<=128*1024?v:null;
 }

 // Compatibility projection for the current browser protocol. The authoritative
 // records remain individual immutable JSONs. A read-optimized base projection
 // plus the bounded latest-record overlay avoids N individual Drive calls
 // on login. A future summary-only client can omit this compatibility cache.
 function viewValues(s){
  const v=selectiveValues(s),out={};for(const k of ["domain","medical","notes","notifications",...(s.drafts?["drafts"]:[])])out[k]=v[k];return out;
 }
 function snapshotView(s){
  const v={...s};for(const k of Object.keys(groups))v[k]={...s[k],history:k==="medical"?concernHistory(s):[],conflicts:[],[k==="domain"?"operations":"ops"]:{}};
  return v;
 }
 function checkViewOverlay(m){
  if(!plain(m.viewOverlay)||!plain(m.viewBase)||!(exact(m.viewBase,["domain","medical","notes","notifications"])||exact(m.viewBase,["domain","medical","notes","notifications","drafts"])))throw Error("INTEGRITY_ERROR");
  const newest=new Map(m.overlay.map(x=>[x.visitId,x.hashes.record]));
  if(Object.keys(m.viewOverlay).length!==newest.size)throw Error("INTEGRITY_ERROR");
  for(const [key,sha] of newest){const row=Object.hasOwn(m.viewOverlay,key)?m.viewOverlay[key]:null;if(!plain(row)||row.id!==key||row.type!=="visit"||hash(JSON.stringify(row))!==sha)throw Error("INTEGRITY_ERROR")}
 }
 function readGraphView(m){
  checkViewOverlay(m);
  const parts={...m.viewBase,concernHistory:m.concernHistory},s={schemaVersion:2,mode:"SYNTHETIC_ONLY"};
  for(const k of Object.keys(groups))s[k]=selectBase({parts},k,false);
  if(m.overlay.length){
   for(const x of m.overlay){
    const a=s.domain.shards.visit,i=a.findIndex(r=>r.id===x.visitId);
    if(x.domainGeneration!==s.domain.generation+1||((x.historyIndex===null)!==(i<0)))throw Error("INTEGRITY_ERROR");
    if(i>=0)a.splice(i,1);a.push(clone(m.viewOverlay[x.visitId]));s.domain.generation=x.domainGeneration;
   }
   const last=m.overlay.at(-1);s.notifications=graphValue({sha256:last.hashes.notifications,txRef:last.ref,field:"notifications"});
  }else s.notifications=readSegments(m.viewBase.notifications);
  if(m.viewBase.drafts)s.drafts=readSegments(m.viewBase.drafts);
  return s;
 }
 // Packed compatibility archive is independently checked against the
 // authoritative individual records by owner reads and backups.
 const archiveKeys=Object.keys(groups).flatMap(k=>[k+"History",k+"Conflicts",k+"Ops"]);
 function archiveValues(s){const values=selectiveValues(s);return Object.fromEntries(archiveKeys.map(k=>[k,values[k]]))}
 function readGraphPacked(m){
  const parts={...m.viewBase,...m.archiveBase,concernHistory:m.concernHistory},s={schemaVersion:2,mode:"SYNTHETIC_ONLY"},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  for(const k of Object.keys(groups))s[k]=selectBase({parts},k,true);
  s.notifications=readSegments(m.viewBase.notifications);if(m.viewBase.drafts)s.drafts=readSegments(m.viewBase.drafts);
  for(const x of m.overlay){
   const tx=JSON.parse(read(x.ref));
   if(!exact(tx,["kind","record","history","operation","notifications"])||tx.kind!=="visit-tx-v1"||Object.keys(x.hashes).some(k=>hash(JSON.stringify(tx[k]))!==x.hashes[k]))throw Error("INTEGRITY_ERROR");
   const a=s.domain.shards.visit,i=a.findIndex(r=>r.id===x.visitId),event=tx.history,item=tx.record;
   if(item.id!==x.visitId||item.type!=="visit"||x.domainGeneration!==s.domain.generation+1||Object.hasOwn(s.domain.operations,x.operationId)||Object.hasOwn(s.medical.ops,x.operationId)||Object.hasOwn(s.notes.ops,x.operationId))throw Error("INTEGRITY_ERROR");
   if(x.historyIndex===null){if(i>=0||event!==null||item.revision!==1)throw Error("INTEGRITY_ERROR")}
   else{if(i<0||!event||!same(event.before,a[i])||!same(event.after,item)||event.recordId!==item.id||item.revision!==a[i].revision+1||x.historyIndex!==s.domain.history.length)throw Error("INTEGRITY_ERROR");a.splice(i,1);s.domain.history.push(event)}
   a.push(item);Object.defineProperty(s.domain.operations,x.operationId,{value:tx.operation,enumerable:true,writable:true,configurable:true});s.domain.generation=x.domainGeneration;s.notifications=tx.notifications;
  }
  return s;
 }
 function putGraph(s,generation,old,media){
  const prior=old?.recordGraph,plan=graphPlan(s),buckets=new Map(),rowBuckets=prior?{...prior.manifest.rowBuckets}:{},historyBuckets=prior?{...prior.manifest.historyBuckets}:{},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  if(prior){
   const oldPlan=graphPlan(old.snapshot),dirty=new Map(),pm=prior.manifest;
   function editBucket(k){if(!dirty.has(k))dirty.set(k,Object.assign(Object.create(null),graphBucket(pm,k,prior.buckets)));return dirty.get(k)}
   for(const k of overlayIndex(pm).byBucket.keys())editBucket(k);
   const changes=[];
   for(const key of new Set([...oldPlan.rows.keys(),...plan.rows.keys()])){
    const existed=oldPlan.rows.has(key),exists=plan.rows.has(key),before=oldPlan.rows.get(key),after=plan.rows.get(key);
    if(existed&&exists&&same(before,after))continue;
    const rows=editBucket(bucketOf(key)),d=rows[key];
    if(existed){if(!d||d.sha256!==hash(JSON.stringify(before))||!same(graphValue(d),before))throw Error("INTEGRITY_ERROR")}
    else if(d)throw Error("INTEGRITY_ERROR");
    changes.push({key,rows,d,existed,exists,before,after});
   }
   // The normal business model has already validated all fields and relations.
   // For a simple note/examination write, co-locate only its changed record,
   // appended history, new replay receipt and optional notification state.
   // Reuse the existing immutable transaction envelope and field descriptors
   // (historical name visit-tx-v1). No change to schema 8 or visit overlays.
   // Other edits, multi-record actions, conflicts and oversized payloads
   // keep the existing per-row path. Verify all previous descriptors first.
   const bundled=new Map(),business=changes.filter(x=>!x.key.startsWith("legacyArchive/"));
   if(business.length===1&&changes.every(x=>x.exists)){
    const x=business[0],item=x.after,group=item?.type==="note"?"notes":item?.type==="examination"?"medical":null;
    if(group&&x.key===graphKey(item.type,item.id)&&!item.deletedAt&&item.revision===(x.before?.revision??0)+1&&s[group].history.length===old.snapshot[group].history.length+1){
     const hk=archiveKey([group,"history",old.snapshot[group].history.length]),nk=archiveKey(["notifications"]);
     const newOps=Object.keys(s[group].ops).filter(k=>!Object.hasOwn(old.snapshot[group].ops,k));
     if(newOps.length===1){
      const opId=newOps[0],okey=archiveKey([group,"ops",opId]),h=changes.find(y=>y.key===hk),op=changes.find(y=>y.key===okey),n=changes.find(y=>y.key===nk);
      if(h&&!h.existed&&op&&!op.existed&&changes.length===(n?4:3)){
       let signature=null;try{signature=JSON.parse(op.after.signature)}catch{}
       const req=signature?.request,event=h.after,result=op.after.result;
       if(actors.includes(signature?.actor)&&req?.type===item.type&&req.operationId===opId&&req.id===(x.before?.id??null)&&req.revision===(x.before?.revision??0)&&result?.ok===true&&same(result.item??result.data,item)&&event?.type===item.type&&event.recordId===item.id&&event.actor===signature.actor&&same(event.before,x.before??null)&&same(event.after,item)){
        const tx={kind:"visit-tx-v1",record:item,history:event,operation:op.after,notifications:n?n.after:null};
        if(byteSize(JSON.stringify(tx))<=maxBytes){
         const ref=put(tx);
         for(const [key,field] of [[x.key,"record"],[hk,"history"],[okey,"operation"],...(n?[[nk,"notifications"]]:[])])bundled.set(key,{sha256:hash(JSON.stringify(tx[field])),txRef:ref,field});
        }
       }
      }
     }
    }
   }
   for(const {key,rows,d,exists,after} of changes){
    if(exists)rows[key]=bundled.get(key)??putGraphValue(after,d??null);else delete rows[key];
   }
   for(const [k,rows] of dirty){if(Object.keys(rows).length)rowBuckets[k]=putSegments(rows,pm.rowBuckets[k]??null,true);else delete rowBuckets[k]}
   const before=historyIndexes(old.snapshot),after=historyIndexes(s),canonical=v=>JSON.stringify(Object.entries(v??{}).sort((a,b)=>a[0].localeCompare(b[0])));
   for(const k of new Set([...before.keys(),...after.keys(),...overlayIndex(pm).historyByBucket.keys()])){
    const x=before.get(k),y=after.get(k);
    if(canonical(x)===canonical(y)&&!overlayIndex(pm).historyByBucket.has(k))continue;
    if(canonical(historyBucket(pm,k))!==canonical(x))throw Error("INTEGRITY_ERROR");
    if(y)historyBuckets[k]=putSegments(y,pm.historyBuckets[k]??null,true);else delete historyBuckets[k];
   }
  }else{
   for(const [key,value] of plan.rows){const b=bucketOf(key);if(!buckets.has(b))buckets.set(b,Object.create(null));buckets.get(b)[key]=putGraphValue(value)}
   for(const [k,rows] of buckets)rowBuckets[k]=putSegments(rows);
   for(const [k,rows] of historyIndexes(s))historyBuckets[k]=putSegments(rows);
  }
  const viewBase={};for(const [k,v] of Object.entries(viewValues(s)))viewBase[k]=putSegments(v,prior?.manifest.viewBase?.[k]??null,true);
  const archiveBase={};for(const [k,v] of Object.entries(archiveValues(s)))archiveBase[k]=putSegments(v,prior?.manifest.archiveBase?.[k]??null,true);
  const m={schemaVersion:8,generation,historyBuckets,layout:putSegments(plan.layout,prior?.manifest.layout??null,true),rowBuckets,viewBase,archiveBase,viewOverlay:{},
   mediaIndex:putSegments(media,old?.mediaIndexDescriptor??null,true),access:putSegments(mediaAccess(s),prior?.manifest.access??null,true),concernHistory:putSegments(concernHistory(s),prior?.manifest.concernHistory??null,true),relationTargets:putSegments(relationTargets(s),prior?.manifest.relationTargets??null,true),visitContext:visitContext(s),overlay:[],chunkBytes};
  m.graphHash=graphHash(m);const manifest=put(m);
  return {manifest,state:{generation,snapshot:clone(s),media:media.map(mediaMetadata),mediaIndex:clone(media),parts:{},segmentedParts:null,selectiveParts:null,recordGraph:{manifest:m,buckets:new Map(),rowRefs:null},manifestRef:manifest,mediaIndexSegments:m.mediaIndex.segments,mediaIndexDescriptor:m.mediaIndex}};
 }
 function manifestHead(){
  const h=backend.readHead();if(!exact(h,["generation","manifest"])||!gen(h.generation))throw Error("INTEGRITY_ERROR");
  const m=JSON.parse(read(h.manifest));if(!plain(m)||m.generation!==h.generation||m.chunkBytes!==chunkBytes||![3,4,5,6,7,8].includes(m.schemaVersion))throw Error("INTEGRITY_ERROR");
  if(m.schemaVersion===7&&(!exact(m,["schemaVersion","generation","parts","mediaIndex","chunkBytes"])||!(exact(m.parts,selectiveKeys)||exact(m.parts,[...selectiveKeys,"drafts"]))))throw Error("INTEGRITY_ERROR");
  if(m.schemaVersion===8&&(!exact(m,["schemaVersion","generation","graphHash","layout","rowBuckets","mediaIndex","access","concernHistory","relationTargets","historyBuckets","visitContext","overlay","viewBase","archiveBase","viewOverlay","chunkBytes"])||!plain(m.historyBuckets)||Object.keys(m.historyBuckets).some(k=>!/^[a-f0-9]{2}$/.test(k))||!digest(m.graphHash)||m.graphHash!==graphHash(m)||!plain(m.rowBuckets)||Object.keys(m.rowBuckets).some(k=>!/^[a-f0-9]{2}$/.test(k))))throw Error("INTEGRITY_ERROR");
  if(m.schemaVersion===8){if(!exact(m.archiveBase,archiveKeys))throw Error("INTEGRITY_ERROR");overlayIndex(m);checkViewOverlay(m)}
  return {h,m};
 }
 function selectBase(m,k,full){
  const v=readSegments(m.parts[k]),row=k==="domain"?"shards":"records",op=k==="domain"?"operations":"ops",keys=["generation",row,"history","conflicts",op,...(k==="notes"?["settings"]:[])];
  if(!exact(v,["order","state"])||!Array.isArray(v.order)||v.order.length!==keys.length||new Set(v.order).size!==keys.length||!keys.every(x=>v.order.includes(x))||!exact(v.state,keys.filter(x=>!["history","conflicts",op].includes(x))))throw Error("INTEGRITY_ERROR");
  const all={...v.state,history:full?readSegments(m.parts[k+"History"]):k==="medical"?readSegments(m.parts.concernHistory):[],conflicts:full?readSegments(m.parts[k+"Conflicts"]):[],[op]:full?readSegments(m.parts[k+"Ops"]):{}};
  return Object.fromEntries(v.order.map(x=>[x,all[x]]));
 }
 function indexedMedia(m){const index=readSegments(m.mediaIndex);if(!Array.isArray(index)||index.length>maxCount)throw Error("INTEGRITY_ERROR");const ids=new Set();let total=0;for(const r of index){mediaMetadata(r);if(ids.has(r.id))throw Error("INTEGRITY_ERROR");ids.add(r.id);total+=r.size;if(total>maxTotal)throw Error("SIZE_LIMIT")}return index}
 function loadIndex(){const {h,m}=manifestHead();return [7,8].includes(m.schemaVersion)?{generation:h.generation,mediaIndex:indexedMedia(m)}:load(true)}
 // Parsed state is reused only inside one physical request lock. Never across HTTP requests.
 let memoScope=null,memoFull=null;
 function clearRequestCache(){memoScope=null;memoFull=null}
 function scope(){const token=requestScope();if(!token||token!==memoScope){memoFull=null;memoScope=token||null}return memoScope}
 function cachedFull(){if(!scope()||!memoFull)return null;const h=backend.readHead();if(h?.generation===memoFull.generation&&JSON.stringify(h.manifest)===JSON.stringify(memoFull.manifestRef))return memoFull;memoFull=null;return null}
 function load(metadataOnly=false){
  if(metadataOnly){const cached=cachedFull();if(cached)return cached}
  const {h,m}=manifestHead();let s,parts={},segmentedParts=null,selectiveParts=null,recordGraph=null,mediaIndex=m.media;
  if(m.schemaVersion===8){
   if(typeof backend.prefetchBlobs==="function")backend.prefetchBlobs([...m.layout.segments,...m.mediaIndex.segments,...m.access.segments,...m.concernHistory.segments,...m.relationTargets.segments,...Object.values(m.historyBuckets).flatMap(d=>d.segments),...Object.values(m.viewBase).flatMap(d=>d.segments),...Object.values(m.archiveBase).flatMap(d=>d.segments),...m.overlay.map(x=>x.ref)]);
   const packed=metadataOnly&&!!scope(),g=packed?null:readGraph(m);s=packed?readGraphPacked(m):g.snapshot;
   recordGraph={manifest:m,buckets:g?.buckets??new Map(),rowRefs:g?.rowRefs??null};mediaIndex=indexedMedia(m);
   if(JSON.stringify(readSegments(m.access))!==JSON.stringify(mediaAccess(s))||JSON.stringify(readSegments(m.concernHistory))!==JSON.stringify(concernHistory(s))||JSON.stringify(readSegments(m.relationTargets))!==JSON.stringify(relationTargets(s))||JSON.stringify(m.visitContext)!==JSON.stringify(visitContext(s)))throw Error("INTEGRITY_ERROR");
   if(packed){if(JSON.stringify(effectiveLayout(m))!==JSON.stringify(graphPlan(s).layout))throw Error("INTEGRITY_ERROR")}
   else{verifyHistoryIndexes(m,s);if(JSON.stringify(readGraphView(m))!==JSON.stringify(snapshotView(s))||JSON.stringify(readGraphPacked(m))!==JSON.stringify(s))throw Error("INTEGRITY_ERROR")}
  }else if(m.schemaVersion===7){
   selectiveParts=m.parts;s={schemaVersion:2,mode:"SYNTHETIC_ONLY"};for(const k of Object.keys(groups))s[k]=selectBase(m,k,true);s.notifications=readSegments(m.parts.notifications);if(m.parts.drafts)s.drafts=readSegments(m.parts.drafts);mediaIndex=indexedMedia(m);
   if(JSON.stringify(readSegments(m.parts.concernHistory))!==JSON.stringify(concernHistory(s))||JSON.stringify(readSegments(m.parts.access))!==JSON.stringify(mediaAccess(s)))throw Error("INTEGRITY_ERROR");
  }else if(m?.schemaVersion===5){
   if(!exact(m,["schemaVersion","generation","snapshot","media","chunkBytes"])||m.generation!==h.generation)throw Error("INTEGRITY_ERROR");
   s=m.snapshot;
  }else if(m?.schemaVersion===6){
   if(!exact(m,["schemaVersion","generation","parts","mediaIndex","chunkBytes"])||m.generation!==h.generation||!(exact(m.parts,kinds)||exact(m.parts,[...kinds,"drafts"])))throw Error("INTEGRITY_ERROR");
   s={schemaVersion:2,mode:"SYNTHETIC_ONLY"};segmentedParts=m.parts;for(const k of Object.keys(m.parts))s[k]=readSegments(m.parts[k]);mediaIndex=readSegments(m.mediaIndex);
  }else{
   if(!exact(m,["schemaVersion","generation","parts","media","chunkBytes"])||![3,4].includes(m.schemaVersion)||m.generation!==h.generation||!(exact(m.parts,kinds)||exact(m.parts,[...kinds,"drafts"])))throw Error("INTEGRITY_ERROR");
   s={schemaVersion:2,mode:"SYNTHETIC_ONLY"};parts=m.parts;
   for(const k of Object.keys(parts)){const part=JSON.parse(read(parts[k]));if(!exact(part,["kind","generation","state"])||part.kind!==k||!gen(part.generation)||part.generation>h.generation||m.schemaVersion===3&&part.generation!==h.generation)throw Error("INTEGRITY_ERROR");s[k]=part.state}
  }
  if(!plain(s)||m.chunkBytes!==chunkBytes||!Array.isArray(mediaIndex)||mediaIndex.length>maxCount||mediaIndex.some(x=>!gen(x?.size))||mediaIndex.reduce((n,x)=>n+x.size,0)>maxTotal)throw Error("INTEGRITY_ERROR");
  const ids=mediaRefs(s),seen=new Set();for(const x of mediaIndex){if(!ids.has(x.id)||seen.has(x.id))throw Error("INTEGRITY_ERROR");seen.add(x.id)}if(seen.size!==ids.size)throw Error("MEDIA_NOT_CONNECTED");
  validateSnapshot(s,seen);if(!metadataOnly&&mediaIndex.reduce((n,x)=>n+x.size,0)>fullReadLimit)throw Error("SIZE_LIMIT");const media=mediaIndex.map(metadataOnly?mediaMetadata:readMedia),result={generation:h.generation,snapshot:s,media,mediaIndex,parts,segmentedParts,selectiveParts,recordGraph,manifestRef:h.manifest,mediaIndexSegments:[6,7,8].includes(m.schemaVersion)?m.mediaIndex.segments:[],mediaIndexDescriptor:[6,7,8].includes(m.schemaVersion)?m.mediaIndex:null};
  if(metadataOnly&&(selectiveParts||recordGraph)&&scope())memoFull=result;
  return result;
 }
 function locked(fn){try{return backend.withLock(fn)}catch(e){return no(code(e))}}
 function publish(s,generation,old=null,lookup=resolveMedia){const media=collect(s,old?.mediaIndex||[],lookup).map(x=>x.existing||putMedia(x.m,x.meta));const result=publishIndex(s,generation,old,media);if(result.ok&&typeof backend.renameOriginal==="function"){try{const names=originalNamePlan(s,media,hash),previous=old?originalNamePlan(old.snapshot,old.mediaIndex,hash):new Map();for(const m of media)if(m.raw&&previous.get(m.id)!==names.get(m.id))backend.renameOriginal(m.raw,m,names.get(m.id))}catch{} /* owner sweep repairs any transient naming failure without replaying a record save */}return result}
 function publishIndex(s,generation,old,media){let manifest,verifiedNext=null;
  if(typeof backend.beginBatch==="function")backend.beginBatch();
  // Keep one small immutable JSON snapshot per generation; originals remain separate.
  // Above the existing per-blob limit, retain the independently validated shard format.
  const packed={schemaVersion:5,generation,snapshot:s,media,chunkBytes};
  if(recordOriented||old?.recordGraph){
   const graph=putGraph(s,generation,old,media);manifest=graph.manifest;
   if(deferMedia&&scope())verifiedNext=graph.state;
  }else if(selectiveReads||old?.selectiveParts){
   const parts={},prior=old?.selectiveParts,verified=deferMedia&&!!prior&&!!scope()&&memoFull===old;
   for(const [k,v] of Object.entries(selectiveValues(s)))parts[k]=putSegments(v,prior?.[k]??null,!!prior);
   const mediaIndex=putSegments(media,old?.mediaIndexDescriptor??null,!!prior);
   manifest=put({schemaVersion:7,generation,parts,mediaIndex,chunkBytes});
   // All retained fragments were verified under this lock; every new fragment and manifest
   // was physically read back and hashed by put(). Reuse this exact validated state after HEAD readback.
   if(verified)verifiedNext={generation,snapshot:clone(s),media:media.map(mediaMetadata),mediaIndex:clone(media),parts:{},segmentedParts:null,selectiveParts:parts,manifestRef:manifest,mediaIndexSegments:mediaIndex.segments,mediaIndexDescriptor:mediaIndex};
  }
  else if(compact===true&&byteSize(JSON.stringify(packed))<=maxBytes)manifest=put(packed);
  else{
   const keys=[...kinds,...(s.drafts?["drafts"]:[])],parts={},delta=reuseParts===true&&old!==null;
   const split=old?.segmentedParts!==null&&!!old?.segmentedParts||keys.some(k=>byteSize(JSON.stringify({kind:k,generation,state:s[k]}))>maxBytes)||byteSize(JSON.stringify({schemaVersion:4,generation,parts:Object.fromEntries(keys.map(k=>[k,{key:"x".repeat(100),sha256:"f".repeat(64),bytes:maxBytes}])),media,chunkBytes}))>maxBytes;
   if(split){
    for(const k of keys){parts[k]=putSegments(s[k],old?.segmentedParts?.[k]??null)}
    manifest=put({schemaVersion:6,generation,parts,mediaIndex:putSegments(media,old?.mediaIndexDescriptor??null),chunkBytes});
   }else{
    for(const k of keys){const ref=old?.parts[k];parts[k]=delta&&ref&&JSON.stringify(s[k])===JSON.stringify(old.snapshot[k])?ref:put({kind:k,generation,state:s[k]})}
    manifest=put({schemaVersion:delta?4:3,generation,parts,media,chunkBytes});
   }
  }
  const h={generation,manifest};memoFull=null;
  if(typeof backend.flushBatch==="function")backend.flushBatch();
  function confirm(){if(JSON.stringify(backend.readHead())!==JSON.stringify(h))return false;if(verifiedNext&&scope())memoFull=verifiedNext;else load(deferMedia);return true}
  try{backend.writeHead(h)}catch{try{if(confirm())return ok({generation})}catch{}return no("OUTCOME_UNKNOWN")}
  try{if(!confirm())return no("OUTCOME_UNKNOWN")}catch{return no("OUTCOME_UNKNOWN")}return ok({generation})}
 function initialize(s,lookup=resolveMedia){return locked(()=>backend.readHead()===null?publish(s,0,null,lookup):no("ALREADY_INITIALIZED"))}
 // Restore only into an explicitly empty isolated destination. Each invocation
 // writes at most one original. A verified stage cannot change its snapshot or
 // expected original list midway. Neither auth nor live records are overwritten.
 function initializeStep(s,expected,original=null,{emptyDestination,maxChunks=Infinity,shouldYield=()=>false,restartLegacy=false,onLegacyCheckpoint=()=>{},onLegacyHead=()=>{}}={}){
  if(typeof backend.readStageHead!=="function"||typeof backend.writeStageHead!=="function"||typeof emptyDestination!=="function")return no("NOT_IMPLEMENTED");
  return locked(()=>{
   const fields=["id","name","mime","ext","size","sha256"],clean=m=>Object.fromEntries(fields.map(k=>[k,m[k]]));
   if(!Array.isArray(expected)||expected.length>maxCount)throw Error("SIZE_LIMIT");
   const ids=mediaRefs(s),seen=new Set();let total=0;
   for(const m of expected){if(!exact(m,fields)||!id(m.id)||!m.id.startsWith("local-")||!goodName(m.name)||!gen(m.size)||m.size<1||m.size>maxFile||!digest(m.sha256)||typeof m.mime!=="string"||typeof m.ext!=="string"||seen.has(m.id)||!ids.has(m.id))throw Error("INTEGRITY_ERROR");seen.add(m.id);total+=m.size}
   if(total>maxTotal)throw Error("SIZE_LIMIT");if(seen.size!==ids.size)throw Error("MEDIA_NOT_CONNECTED");validateSnapshot(s,ids);
   const snapshotHash=hash(JSON.stringify(s)),mediaHash=hash(JSON.stringify(expected));
   const head=backend.readHead();let published=null;if(head!==null){const x=load(true);if(hash(JSON.stringify(x.snapshot))!==snapshotHash||hash(JSON.stringify(x.media.map(clean)))!==mediaHash)return no("ALREADY_INITIALIZED");if(!native||!restartLegacy||x.mediaIndex.every(m=>m.raw))return ok({complete:true,generation:x.generation,progress:expected.length,total:expected.length});if(x.generation!==0)return no("NATIVE_REBUILD_REVIEW_REQUIRED");published=x;onLegacyHead(head)}
   const stage=backend.readStageHead();let p;
   if(stage===null){
    if(original!==null)return no("RESTORE_NOT_STARTED");if(!published&&emptyDestination()!==true)return no("UNSAFE_ROOT");
    p={kind:"restore-progress-v1",snapshotHash,mediaHash,completed:putSegments([])};
    const checkpoint={generation:1,manifest:put(p)};backend.writeStageHead(checkpoint);
    if(JSON.stringify(backend.readStageHead())!==JSON.stringify(checkpoint))return no("OUTCOME_UNKNOWN");
    return ok({complete:false,progress:0,total:expected.length,next:expected[0]?.id??null});
   }
   if(!exact(stage,["generation","manifest"])||!gen(stage.generation)||stage.generation<1)throw Error("INTEGRITY_ERROR");
   p=JSON.parse(read(stage.manifest));
   if(!(exact(p,["kind","snapshotHash","mediaHash","completed"])||exact(p,["kind","snapshotHash","mediaHash","completed","partial"]))||p.kind!=="restore-progress-v1"||p.snapshotHash!==snapshotHash||p.mediaHash!==mediaHash)return no("RESTORE_MISMATCH");
   const rows=readSegments(p.completed);if(!Array.isArray(rows)||rows.length>expected.length)throw Error("INTEGRITY_ERROR");
   for(const [i,m] of rows.entries())if(JSON.stringify(mediaMetadata(m))!==JSON.stringify(clean(expected[i])))throw Error("INTEGRITY_ERROR");
   const partial=p.partial;
   if(partial!==undefined&&(!exact(partial,["id","chunks"])||rows.length>=expected.length||partial.id!==expected[rows.length].id||!Array.isArray(partial.chunks)||partial.chunks.length<1||partial.chunks.length>=Math.ceil(expected[rows.length].size/chunkBytes)))throw Error("INTEGRITY_ERROR");
   if(partial)for(const ref of partial.chunks)checkRef(ref);
   if(native&&restartLegacy&&(partial||rows.some(m=>!m.raw))){
    if(original!==null)return no("RESTORE_MISMATCH");onLegacyCheckpoint(stage);const checkpoint={generation:stage.generation+1,manifest:put({kind:p.kind,snapshotHash,mediaHash,completed:putSegments([])})};backend.writeStageHead(checkpoint);if(JSON.stringify(backend.readStageHead())!==JSON.stringify(checkpoint))return no("OUTCOME_UNKNOWN");return ok({complete:false,progress:0,total:expected.length,next:expected[0]?.id??null,restartedNative:true});
   }
   if(rows.length===expected.length){
    if(original!==null)return no("RESTORE_MISMATCH");
    const z=publishIndex(s,published?published.generation+1:0,published,rows);if(!z.ok)return z;
    return ok({complete:true,generation:z.data.generation,progress:rows.length,total:rows.length});
   }
   const totalChunks=Math.ceil(expected[rows.length].size/chunkBytes),progress=()=>ok({complete:false,progress:rows.length,total:expected.length,next:expected[rows.length]?.id??null,...(partial?{chunks:partial.chunks.length,totalChunks}:{})});
   if(original===null)return progress();
   const actual=inspectMedia(original);if(JSON.stringify(actual)!==JSON.stringify(clean(expected[rows.length])))return no("RESTORE_MISMATCH");
   if(native&&!partial){rows.push(putMedia(original,actual));const checkpoint={generation:stage.generation+1,manifest:put({kind:p.kind,snapshotHash,mediaHash,completed:putSegments(rows)})};backend.writeStageHead(checkpoint);if(JSON.stringify(backend.readStageHead())!==JSON.stringify(checkpoint))return no("OUTCOME_UNKNOWN");return ok({complete:false,progress:rows.length,total:expected.length,next:expected[rows.length]?.id??null})}
   if(maxChunks!==Infinity&&(!Number.isSafeInteger(maxChunks)||maxChunks<1))return no("VALIDATION_ERROR");
   const chunks=partial?partial.chunks.slice():[],start=chunks.length;
   // A bounded batch extends the verified immutable chunk index. Old completed
   // rows remain unchanged; an interrupted unreferenced write is never published.
   for(let i=start;i<totalChunks&&i-start<maxChunks;i++){
    if(shouldYield())break;
    const offset=i*chunkBytes;chunks.push(put({id:actual.id,offset,hex:hex(original.bytes.subarray(offset,offset+chunkBytes))}));
   }
   if(chunks.length===start)return progress();
   let next;
   if(chunks.length===totalChunks){rows.push({...actual,chunks});next={kind:p.kind,snapshotHash,mediaHash,completed:putSegments(rows)}}
   else next={kind:p.kind,snapshotHash,mediaHash,completed:p.completed,partial:{id:actual.id,chunks}};
   const checkpoint={generation:stage.generation+1,manifest:put(next)};
   backend.writeStageHead(checkpoint);if(JSON.stringify(backend.readStageHead())!==JSON.stringify(checkpoint))return no("OUTCOME_UNKNOWN");
   return ok({complete:false,progress:rows.length,total:expected.length,next:expected[rows.length]?.id??null,...(next.partial?{chunks:chunks.length,totalChunks}:{})});
  })
 }
 // Default full verification is retained for backup, restore and owner integrity checks.
 function readCurrent({metadataOnly=false}={}){return locked(()=>{const {mediaIndex,parts,segmentedParts,selectiveParts,recordGraph,manifestRef,mediaIndexSegments,mediaIndexDescriptor,...data}=load(metadataOnly);return ok(metadataOnly&&scope()?clone(data):data)})}
 // Owner-only reorganization: same records, original refs and operation history; no logical edit.
 function repartition(){return locked(()=>{if(!selectiveReads)return no("DISABLED");const old=load(true);if(old.selectiveParts||old.recordGraph)return ok({generation:old.generation,changed:false});const z=publishIndex(old.snapshot,old.generation+1,old,old.mediaIndex);return z.ok?ok({generation:z.data.generation,changed:true}):z})}
 // Bounded owner upgrade. Checkpoints are immutable, verified, and bound to the old HEAD.
 function repartitionStep({getCheckpoint,setCheckpoint,clearCheckpoint,shouldYield=()=>false,maxWrites=3}={}){
  return locked(()=>{
   if(!selectiveReads||typeof getCheckpoint!=="function"||typeof setCheckpoint!=="function"||typeof clearCheckpoint!=="function"||!Number.isSafeInteger(maxWrites)||maxWrites<1||maxWrites>12)return no("DISABLED");
   const {h,m}=manifestHead();if([7,8].includes(m.schemaVersion)){clearCheckpoint();return ok({generation:h.generation,changed:false,complete:true})}
   const old=load(true),values={...selectiveValues(old.snapshot),mediaIndex:old.mediaIndex},keys=Object.keys(values);
   const saved=getCheckpoint();let state=saved===null?null:JSON.parse(read(saved));
   if(state===null||JSON.stringify(state.source)!==JSON.stringify(h))state={schema:1,source:h,keys,done:{},partial:null};
   if(!exact(state,["schema","source","keys","done","partial"])||state.schema!==1||JSON.stringify(state.keys)!==JSON.stringify(keys)||!plain(state.done))throw Error("INTEGRITY_ERROR");
   const completed=Object.keys(state.done);if(completed.length>keys.length||completed.some((k,i)=>k!==keys[i]))throw Error("INTEGRITY_ERROR");
   const persist=()=>setCheckpoint(put(state));let writes=0;
   // Each completed part is built from the same immutable, fully validated source.
   // The stage stores refs only; every data piece is checked by put/read before checkpointing.
   while(Object.keys(state.done).length<keys.length&&writes<maxWrites&&!shouldYield()){
    const key=keys[Object.keys(state.done).length],raw=JSON.stringify(values[key]),sha256=hash(raw);
    if(!raw.length||raw.length>segmentUnitLimit)throw Error("SIZE_LIMIT");
    let part=state.partial;
    if(part===null)part={key,units:raw.length,sha256,at:0,segments:[]};
    if(!exact(part,["key","units","sha256","at","segments"])||part.key!==key||part.units!==raw.length||part.sha256!==sha256||!gen(part.at)||part.at>raw.length||!Array.isArray(part.segments))throw Error("INTEGRITY_ERROR");
    if(part.at<raw.length){
     let size=Math.min(segmentSize,raw.length-part.at),piece;
     for(;;){piece={offset:part.at,text:raw.slice(part.at,part.at+size)};if(byteSize(JSON.stringify(piece))<=maxBytes)break;if(size<=1)throw Error("SIZE_LIMIT");size=Math.floor(size/2)}
     part.segments.push(put(piece));part.at+=size;writes++;
    }
    if(part.at===raw.length){state.done[key]={units:part.units,sha256:part.sha256,segments:part.segments};state.partial=null}else state.partial=part;
    persist();
   }
   const progress=Object.keys(state.done).length,total=keys.length;
   if(progress<total||shouldYield())return ok({generation:h.generation,changed:false,complete:false,progress,total,part:keys[progress]??"final",unitsDone:state.partial?.at??0,unitsTotal:state.partial?.units??0});
   // All refs were read-back verified when created. Recheck the immutable descriptors against source hashes.
   for(const k of keys){const raw=JSON.stringify(values[k]),v=state.done[k];if(!exact(v,["units","sha256","segments"])||v.units!==raw.length||v.sha256!==hash(raw)||!Array.isArray(v.segments)||!v.segments.length)throw Error("INTEGRITY_ERROR");for(const r of v.segments)checkRef(r)}
   const parts={...state.done},mediaIndex=parts.mediaIndex;delete parts.mediaIndex;
   const manifest=put({schemaVersion:7,generation:h.generation+1,parts,mediaIndex,chunkBytes}),next={generation:h.generation+1,manifest};
   try{backend.writeHead(next)}catch{if(JSON.stringify(backend.readHead())!==JSON.stringify(next))return no("OUTCOME_UNKNOWN")}
   if(JSON.stringify(backend.readHead())!==JSON.stringify(next))return no("OUTCOME_UNKNOWN");
   clearCheckpoint();return ok({generation:next.generation,changed:true,complete:true,progress:total,total});
  })
 }

 // Owner-only, bounded preparation of schema 8. The source HEAD is never
 // replaced while rows, indexes and the compatibility view are prepared.
 function recordMigrationStep({getCheckpoint,setCheckpoint,shouldYield=()=>false,maxWrites=12,maxVerify=12}={}){
  return locked(()=>{
   if(typeof getCheckpoint!=="function"||typeof setCheckpoint!=="function"||typeof shouldYield!=="function"||!gen(maxWrites)||maxWrites<1||maxWrites>32||!gen(maxVerify)||maxVerify<1||maxVerify>64)return no("VALIDATION_ERROR");
   const {h,m}=manifestHead();if(m.schemaVersion===8)return no("ALREADY_INITIALIZED");
   const old=load(true),s=old.snapshot,plan=graphPlan(s),sourceHash=hash(JSON.stringify(s)),mediaHash=hash(JSON.stringify(old.mediaIndex)),byBucket=new Map();
   for(const [key,value] of plan.rows){const k=bucketOf(key);if(!byBucket.has(k))byBucket.set(k,[]);byBucket.get(k).push([key,value])}
   const bucketKeys=[...byBucket.keys()].sort(),ordered=bucketKeys.flatMap(k=>byBucket.get(k));
   const meta={layout:plan.layout,mediaIndex:old.mediaIndex,access:mediaAccess(s),concernHistory:concernHistory(s),relationTargets:relationTargets(s)};
   for(const [k,v] of [...historyIndexes(s)].sort((a,b)=>a[0].localeCompare(b[0])))meta["history-"+k]=v;
   for(const [k,v] of Object.entries(viewValues(s)))meta["view-"+k]=v;
   for(const [k,v] of Object.entries(archiveValues(s)))meta["archive-"+k]=v;
   const metaKeys=Object.keys(meta),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
   const saved=getCheckpoint();
   let st=saved===null?null:JSON.parse(read(saved));
   if(st===null)st={schema:1,source:h,sourceHash,mediaHash,bucketKeys,metaKeys,rowsTotal:ordered.length,rowsDone:0,bucketDone:{},partialBucket:null,metaDone:{},partialMeta:null,candidate:null,verified:0,ready:false};
   if(!exact(st,["schema","source","sourceHash","mediaHash","bucketKeys","metaKeys","rowsTotal","rowsDone","bucketDone","partialBucket","metaDone","partialMeta","candidate","verified","ready"])||st.schema!==1||!same(st.source,h)||st.sourceHash!==sourceHash||st.mediaHash!==mediaHash||!same(st.bucketKeys,bucketKeys)||!same(st.metaKeys,metaKeys)||st.rowsTotal!==ordered.length)return no("SOURCE_MISMATCH");
   if(!plain(st.bucketDone)||!plain(st.metaDone)||!gen(st.rowsDone)||st.rowsDone>ordered.length||!gen(st.verified)||st.verified>ordered.length||typeof st.ready!=="boolean")throw Error("INTEGRITY_ERROR");
   const done=Object.keys(st.bucketDone).sort(),metaDone=Object.keys(st.metaDone);
   if(done.some((k,i)=>k!==bucketKeys[i])||metaDone.some((k,i)=>k!==metaKeys[i]))throw Error("INTEGRITY_ERROR");
   if(st.rowsDone!==done.reduce((n,k)=>n+byBucket.get(k).length,0)+(st.partialBucket?.offset??0))throw Error("INTEGRITY_ERROR");
   const persist=()=>{const ref=put(st);setCheckpoint(ref);if(!same(getCheckpoint(),ref))throw Error("WRITE_FAILED")};
   const report=()=>ok({sourceGeneration:h.generation,complete:st.ready,phase:st.ready?"ready":st.candidate?"verify":Object.keys(st.bucketDone).length<bucketKeys.length?"records":"indexes",records:st.rowsDone,totalRecords:ordered.length,indexes:Object.keys(st.metaDone).length,totalIndexes:metaKeys.length,verified:st.verified,candidateGeneration:st.candidate?h.generation+1:null});
   if(st.ready)return report();
   let writes=0;
   while(!st.candidate&&Object.keys(st.bucketDone).length<bucketKeys.length&&writes<maxWrites&&!shouldYield()){
    const k=bucketKeys[Object.keys(st.bucketDone).length],rows=byBucket.get(k);
    const p=st.partialBucket??{key:k,offset:0,rows:{}};
    if(!exact(p,["key","offset","rows"])||p.key!==k||!gen(p.offset)||p.offset>rows.length||!plain(p.rows)||Object.keys(p.rows).length!==p.offset)throw Error("INTEGRITY_ERROR");
    for(let i=0;i<p.offset;i++){const [key,value]=rows[i],d=p.rows[key];graphDescriptor(d);if(d.sha256!==hash(JSON.stringify(value)))throw Error("INTEGRITY_ERROR")}
    if(p.offset<rows.length){
     const [key,value]=rows[p.offset];p.rows[key]=putGraphValue(value);p.offset++;st.rowsDone++;st.partialBucket=p;writes++;
    }else{st.bucketDone[k]=putSegments(p.rows);st.partialBucket=null;writes++}
   }
   // Reuse existing verified schema-7 segments wherever possible.
   function priorFor(k){
    if(k==="mediaIndex")return old.mediaIndexDescriptor;
    if(k==="access"||k==="concernHistory")return old.selectiveParts?.[k]??null;
    if(k.startsWith("view-"))return old.selectiveParts?.[k.slice(5)]??null;
    if(k.startsWith("archive-"))return old.selectiveParts?.[k.slice(8)]??null;
    return null;
   }
   while(!st.candidate&&Object.keys(st.bucketDone).length===bucketKeys.length&&Object.keys(st.metaDone).length<metaKeys.length&&writes<maxWrites&&!shouldYield()){
    const k=metaKeys[Object.keys(st.metaDone).length],raw=JSON.stringify(meta[k]),sha256=hash(raw),prior=priorFor(k);
    if(!raw.length||raw.length>segmentUnitLimit)throw Error("SIZE_LIMIT");
    if(!st.partialMeta&&prior?.sha256===sha256&&prior.units===raw.length){st.metaDone[k]=prior;continue}
    const p=st.partialMeta??{key:k,units:raw.length,sha256,at:0,segments:[]};
    if(!exact(p,["key","units","sha256","at","segments"])||p.key!==k||p.units!==raw.length||p.sha256!==sha256||!gen(p.at)||p.at>=raw.length||!Array.isArray(p.segments))throw Error("INTEGRITY_ERROR");
    let size=Math.min(segmentSize,raw.length-p.at),piece;for(;;){piece={offset:p.at,text:raw.slice(p.at,p.at+size)};if(byteSize(JSON.stringify(piece))<=maxBytes)break;if(size<=1)throw Error("SIZE_LIMIT");size=Math.floor(size/2)}
    p.segments.push(put(piece));p.at+=size;writes++;
    if(p.at===raw.length){st.metaDone[k]={units:p.units,sha256:p.sha256,segments:p.segments};st.partialMeta=null}else st.partialMeta=p;
   }
   if(!st.candidate&&Object.keys(st.bucketDone).length===bucketKeys.length&&Object.keys(st.metaDone).length===metaKeys.length&&writes<maxWrites&&!shouldYield()){
    const historyBuckets={},viewBase={},archiveBase={};
    for(const k of metaKeys){const d=st.metaDone[k],raw=JSON.stringify(meta[k]);if(!d||d.units!==raw.length||d.sha256!==hash(raw))throw Error("INTEGRITY_ERROR");d.segments.forEach(checkRef);if(k.startsWith("history-"))historyBuckets[k.slice(8)]=d;if(k.startsWith("view-"))viewBase[k.slice(5)]=d;if(k.startsWith("archive-"))archiveBase[k.slice(8)]=d}
    const next={schemaVersion:8,generation:h.generation+1,historyBuckets,layout:st.metaDone.layout,rowBuckets:st.bucketDone,viewBase,archiveBase,viewOverlay:{},mediaIndex:st.metaDone.mediaIndex,access:st.metaDone.access,concernHistory:st.metaDone.concernHistory,relationTargets:st.metaDone.relationTargets,visitContext:visitContext(s),overlay:[],chunkBytes};
    next.graphHash=graphHash(next);st.candidate=put(next);writes++;
   }
   // Re-read each individual record in bounded verification batches. Do not
   // publish a candidate merely because its index was successfully written.
   if(st.candidate&&!shouldYield()){
    const next=JSON.parse(read(st.candidate)),cache=new Map();
    if(next.schemaVersion!==8||next.generation!==h.generation+1||next.graphHash!==graphHash(next)||!same(Object.keys(next.rowBuckets).sort(),bucketKeys))throw Error("INTEGRITY_ERROR");
    let count=0;
    while(st.verified<ordered.length&&count<maxVerify&&!shouldYield()){
     const [key,value]=ordered[st.verified],b=bucketOf(key),rows=graphBucket(next,b,cache),expected=byBucket.get(b);
     if(Object.keys(rows).length!==expected.length||!Object.hasOwn(rows,key)||rows[key].sha256!==hash(JSON.stringify(value))||!same(graphValue(rows[key]),value))throw Error("INTEGRITY_ERROR");
     st.verified++;count++;
    }
    if(st.verified===ordered.length&&!shouldYield()){
     if(!same(readSegments(next.layout),plan.layout)||!same(indexedMedia(next),old.mediaIndex)||!same(readGraphView(next),snapshotView(s))||!same(readGraphPacked(next),s)||!same(readSegments(next.access),mediaAccess(s))||!same(readSegments(next.relationTargets),relationTargets(s)))throw Error("INTEGRITY_ERROR");
     st.ready=true;
    }
   }
   persist();return report();
  })
 }
 // Kept owner-only and separate from preparation. The saved source HEAD must
 // be retained for recovery before publication, and the generation pinned.
 function activateRecordGraph({getCheckpoint,rememberSource}={}){
  return locked(()=>{
   if(typeof getCheckpoint!=="function"||typeof rememberSource!=="function")return no("VALIDATION_ERROR");
   const saved=getCheckpoint();if(saved===null)return no("NOT_READY");
   const st=JSON.parse(read(saved)),{h,m}=manifestHead(),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
   if(m.schemaVersion===8)return same(h.manifest,st.candidate)?ok({generation:h.generation,changed:false}):no("SOURCE_MISMATCH");
   if(st.schema!==1||!st.ready||st.verified!==st.rowsTotal||!st.candidate||!same(st.source,h))return no("NOT_READY");
   const old=load(true);if(st.sourceHash!==hash(JSON.stringify(old.snapshot))||st.mediaHash!==hash(JSON.stringify(old.mediaIndex)))return no("SOURCE_MISMATCH");
   const candidate=JSON.parse(read(st.candidate));
   if(candidate.schemaVersion!==8||candidate.generation!==h.generation+1||candidate.graphHash!==graphHash(candidate)||!same(indexedMedia(candidate),old.mediaIndex))throw Error("INTEGRITY_ERROR");
   rememberSource(clone(h));
   const next={generation:candidate.generation,manifest:st.candidate};memoFull=null;
   try{backend.writeHead(next)}catch{try{if(!same(backend.readHead(),next))return no("OUTCOME_UNKNOWN")}catch{return no("OUTCOME_UNKNOWN")}}
   try{if(!same(backend.readHead(),next))return no("OUTCOME_UNKNOWN")}catch{return no("OUTCOME_UNKNOWN")}
   return ok({generation:next.generation,changed:true});
  })
 }
 function readGeneration(){return locked(()=>ok(manifestHead().h.generation))}
 function readViewCurrent(){return locked(()=>{const cached=cachedFull();if(cached){const s={...cached.snapshot};for(const k of Object.keys(groups))s[k]={...s[k],history:k==="medical"?concernHistory(cached.snapshot):[],conflicts:[],[k==="domain"?"operations":"ops"]:{}};return ok(clone({generation:cached.generation,snapshot:s,media:cached.media}))}const {h,m}=manifestHead();if(m.schemaVersion===8)return ok({generation:h.generation,snapshot:readGraphView(m),media:indexedMedia(m).map(mediaMetadata)});if(m.schemaVersion!==7){const x=load(true);return ok({generation:x.generation,snapshot:x.snapshot,media:x.media})}const s={schemaVersion:2,mode:"SYNTHETIC_ONLY"};for(const k of Object.keys(groups))s[k]=selectBase(m,k,false);s.notifications=readSegments(m.parts.notifications);if(m.parts.drafts)s.drafts=readSegments(m.parts.drafts);return ok({generation:h.generation,snapshot:s,media:indexedMedia(m).map(mediaMetadata)})})}
 function readMediaCurrent(actor){return locked(()=>{if(!actors.includes(actor))return no("FORBIDDEN");const {h,m}=manifestHead();if(![7,8].includes(m.schemaVersion))return no("NOT_IMPLEMENTED");const index=indexedMedia(m),access=readSegments(m.schemaVersion===8?m.access:m.parts.access),ids=new Set(index.map(r=>r.id));if(!exact(access,actors)||actors.some(a=>!Array.isArray(access[a])||new Set(access[a]).size!==access[a].length||access[a].some(id=>!ids.has(id))))throw Error("INTEGRITY_ERROR");const allowed=new Set(access[actor]);return ok({generation:h.generation,media:index.filter(r=>allowed.has(r.id)).map(mediaMetadata)})})}
 function inventoryOf(s){
  const refs=[s.manifestRef,...Object.values(s.parts),...Object.values(s.segmentedParts||{}).flatMap(x=>x.segments),...Object.values(s.selectiveParts||{}).flatMap(x=>x.segments),...s.mediaIndexSegments,...s.mediaIndex.flatMap(x=>x.chunks||[]),...(s.recordGraph?graphRefs(s.recordGraph.manifest,s.recordGraph):[])],byKey=new Map();
  for(const m of s.mediaIndex)if(m.raw){rawRef(m.raw,m);byKey.set(m.raw.key,{kind:"original",ref:m.raw,meta:mediaMetadata(m)})}
  for(const r of refs){checkRef(r);const old=byKey.get(r.key);if(old&&(old.kind!=="json"||JSON.stringify(old.ref)!==JSON.stringify(r)))throw Error("INTEGRITY_ERROR");byKey.set(r.key,{kind:"json",ref:r})}
  return [...byKey.values()];
 }
 function referenceInventory(){return locked(()=>{const s=load(true);return ok({generation:s.generation,refs:inventoryOf(s).map(x=>x.ref)})})}
 // Capture the immutable reachable graph once. No auth, obsolete generations,
 // derivatives, or uncommitted files. Source and archive IDs never need to match.
 function portableOf(s){return {head:{generation:s.generation,manifest:s.manifestRef},snapshotHash:hash(JSON.stringify(s.snapshot)),mediaHash:hash(JSON.stringify(s.media)),entries:inventoryOf(s)}}
 function portableInventory(){return locked(()=>ok(portableOf(load(true))))}
 function readPortableCurrent(){return locked(()=>{const s=load(true);return ok({inventory:portableOf(s),generation:s.generation,snapshot:clone(s.snapshot),media:clone(s.media)})})}
 // Direct internal detail read. The authenticated gateway must validate the
 // requested type and never expose archive rows or private operation data.
 function readRecordCurrent(type,key){return locked(()=>{
  if(!id(type)||!id(key)||!Object.values(groups).some(rows=>rows.includes(type)))return no("VALIDATION_ERROR");
  const {h,m}=manifestHead();if(m.schemaVersion!==8)return no("NOT_IMPLEMENTED");
  const cache=new Map(),k=graphKey(type,key);
  if(!graphFindDescriptor(m,k,cache))return no("NOT_FOUND");const item=graphLookup(m,type,key,cache);
  return ok({generation:h.generation,item});
 })}

 // Ordinary existing visit update with unchanged relation endpoints and
 // originals. Unsupported cases fall back BEFORE any write.
 function tryVisitUpdate({actor,req,deltaBase=null,prepare}={}){
  return locked(()=>{
   if(!actors.includes(actor)||!req||req.type!=="visit"||!(req.id===null&&req.revision===0||id(req.id)&&gen(req.revision)&&req.revision>=1)||!id(req.operationId)||!plain(req.payload)||typeof prepare!=="function")return no("VALIDATION_ERROR");
   const {h,m}=manifestHead();if(m.schemaVersion!==8||deltaBase!==null&&deltaBase!==h.generation||m.overlay.length>=overlayLimit)return no("NOT_IMPLEMENTED");
   const layout=effectiveLayout(m),cache=new Map(),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
   function at(...path){let node=layout;for(const key of path){if(node?.kind!=="object"||!Array.isArray(node.entries))throw Error("INTEGRITY_ERROR");const matches=node.entries.filter(x=>Array.isArray(x)&&x[0]===key);if(matches.length!==1)throw Error("INTEGRITY_ERROR");node=matches[0][1]}return node}
   function getRef(n){if(!exact(n,["kind","type","id"])||n.kind!=="ref"||!id(n.type)||!id(n.id))throw Error("INTEGRITY_ERROR");return graphLookup(m,n.type,n.id,cache)}
   function unpack(n){if(n?.kind==="scalar")return clone(n.value);if(n?.kind==="ref")return getRef(n);if(n?.kind==="array")return n.items.map(unpack);if(n?.kind==="object")return Object.fromEntries(n.entries.map(([k,v])=>[k,unpack(v)]));throw Error("INTEGRITY_ERROR")}
   function objectEntries(n){if(n?.kind!=="object"||!Array.isArray(n.entries))throw Error("INTEGRITY_ERROR");return n.entries}
   function arrayItems(n){if(n?.kind!=="array"||!Array.isArray(n.items))throw Error("INTEGRITY_ERROR");return n.items}
   const signature=JSON.stringify({actor,req}),opNode=at("domain","operations");
   const emptyDelta=()=>({baseGeneration:h.generation,generation:h.generation,actor,shared:{}});
   for(const group of Object.keys(groups)){
    const n=at(group,group==="domain"?"operations":"ops"),entry=objectEntries(n).find(([k])=>k===req.operationId);
    if(entry){const e=getRef(entry[1]);if(group!=="domain"||e.signature!==signature)return no("OPERATION_MISMATCH");if(!e.result?.ok)return no("NOT_IMPLEMENTED");return ok({entry:e,delta:emptyDelta()})}
   }
   const create=req.id===null,visits=arrayItems(at("domain","shards","visit")),where=visits.findIndex(n=>n.type==="visit"&&n.id===req.id);
   if(!create&&where<0)return no("NOT_FOUND");
   const old=create?null:getRef(visits[where]);if(old?.deletedAt)return no("NOT_FOUND");
   if(!create&&old.revision!==req.revision)return no("NOT_IMPLEMENTED");
   const p=req.payload;
   if(!Array.isArray(p.cats)||!p.cats.length||p.cats.some(c=>!id(c?.catId))||Object.hasOwn(p,"importSource")||!id(p.hospitalId))return no("NOT_IMPLEMENTED");
   const catIds=p.cats.map(c=>c.catId);
   if(!create&&(p.hospitalId!==old.hospitalId||!same(catIds.slice().sort(),old.cats.map(c=>c.catId).sort())))return no("NOT_IMPLEMENTED");
   if(!create&&(m.visitContext?.relations??readSegments(m.relationTargets)).includes(graphKey("visit",req.id)))return no("NOT_IMPLEMENTED");
   function refs(x){const out=new Set();function walk(v){if(!v||typeof v!=="object")return;if(typeof v.attachmentId==="string"&&v.attachmentId.startsWith("local-"))out.add(v.attachmentId);for(const a of Object.values(v))walk(a)}walk(x);return [...out].sort()}
   const oldRefs=refs(old);if(refs(p).some(x=>!oldRefs.includes(x)))return no("NOT_IMPLEMENTED");
   const media=oldRefs.length?indexedMedia(m):[],mediaById=new Map(media.map(x=>[x.id,mediaMetadata(x)]));
   const lookup=k=>oldRefs.includes(k)?mediaById.get(k)??null:null;
   function find(type,key){
    if(m.visitContext)return m.visitContext[type==="cat"?"cats":"hospitals"].find(x=>x.id===key)??null;
    const k=graphKey(type,key);return graphFindDescriptor(m,k,cache)?graphLookup(m,type,key,cache):null;
   }
   const cats=catIds.map(key=>find("cat",key)),hospital=find("hospital",p.hospitalId);
   if(cats.some(x=>!x||x.deletedAt)||!hospital||hospital.deletedAt)return no("NOT_IMPLEMENTED");
   const mini={domain:{generation:unpack(at("domain","generation")),shards:{cat:cats,hospital:[hospital],visit:create?[]:[old],chartNumber:[]},history:[],conflicts:[],operations:{}},notifications:unpack(at("notifications"))};
   const prepared=prepare(clone(mini),lookup);
   if(!prepared?.ok)return no("NOT_IMPLEMENTED");
   const {snapshot:next,entry}=prepared,item=entry?.result?.item??entry?.result?.data;
   if(!next||!entry?.result?.ok||entry.signature!==signature||!item||!id(item.id)||!create&&item.id!==old.id||item.type!=="visit"||item.revision!==(old?.revision??0)+1||!same(refs(item),oldRefs)||!same(item.cats.map(c=>c.catId).sort(),catIds.slice().sort())||item.hospitalId!==p.hospitalId)return no("NOT_IMPLEMENTED");
   if(next.domain.generation!==mini.domain.generation+1||next.domain.history.length!==(create?0:1)||Object.keys(next.domain.operations).length!==1||!same(next.domain.shards.cat,mini.domain.shards.cat)||!same(next.domain.shards.hospital,mini.domain.shards.hospital)||!same(next.domain.shards.visit,[item]))return no("NOT_IMPLEMENTED");
   if(create){
    for(const [group,types] of Object.entries(groups))for(const type of types){
     const records=at(group,group==="domain"?"shards":"records");const row=objectEntries(records).find(([k])=>k===type);
     if(row&&arrayItems(row[1]).some(n=>n.id===item.id))return no("NOT_IMPLEMENTED");
    }
   }
   const event=create?null:next.domain.history[0];if(!create&&(!same(event.before,old)||!same(event.after,item)||event.recordId!==old.id||event.actor!==actor))return no("NOT_IMPLEMENTED");
   const expected=new Set(oldRefs);for(const a of [...refs(entry),...refs(event),...refs(next.notifications)])if(!expected.has(a))return no("NOT_IMPLEMENTED");
   // One immutable individual record JSON includes its history event,
   // replay receipt and notification state. One more JSON publishes the
   // bounded overlay. The base layout and index files are unchanged.
   const tx={kind:"visit-tx-v1",record:item,history:event,operation:entry,notifications:next.notifications};
   const history=arrayItems(at("domain","history")),historyIndex=create?null:history.length,hashes=Object.fromEntries(["record","history","operation","notifications"].map(k=>[k,hash(JSON.stringify(tx[k]))]));
   const overlay={generation:h.generation+1,domainGeneration:next.domain.generation,visitId:item.id,operationId:req.operationId,historyIndex,ref:{key:"x".repeat(100),sha256:"f".repeat(64),bytes:maxBytes},hashes};
   const viewOverlay={...m.viewOverlay,[item.id]:item};
   const candidate={...m,generation:h.generation+1,overlay:[...m.overlay,overlay],viewOverlay};
   if(byteSize(JSON.stringify(tx))>maxBytes||byteSize(JSON.stringify(candidate))>maxBytes-256)return no("NOT_IMPLEMENTED");
   // No fallback after immutable write begins.
   overlay.ref=put(tx);const proposed={...m,generation:h.generation+1,overlay:[...m.overlay,overlay],viewOverlay};proposed.graphHash=graphHash(proposed);
   const head={generation:proposed.generation,manifest:put(proposed)};
   if(create)visits.push({kind:"ref",type:"visit",id:item.id});else visits.push(visits.splice(where,1)[0]);
   memoFull=null;
   try{backend.writeHead(head)}catch{try{if(!same(backend.readHead(),head))return no("OUTCOME_UNKNOWN")}catch{return no("OUTCOME_UNKNOWN")}}
   try{if(!same(backend.readHead(),head))return no("OUTCOME_UNKNOWN")}catch{return no("OUTCOME_UNKNOWN")}
   const delta={baseGeneration:h.generation,generation:head.generation,actor,shared:{domain:{generation:next.domain.generation,rows:{visit:{upsert:[item],remove:[],order:visits.map(n=>n.id)}},history:{baseLength:0,append:[]}}}};
   const n=next.notifications;if(!same(n,mini.notifications))delta.notification={generation:n.generation,sequence:n.sequence,settings:n.settings[actor],inbox:n.inbox[actor]};
   return ok({entry,delta});
  })
 }
 // History uses a record-keyed immutable index. Only the selected history
 // entries are fetched. All authorization remains in the command gateway.
 function readHistoryCurrent({type,key,offset,limit,generation}={}){
  return locked(()=>{
   const allowed=Object.values(groups).some(rows=>rows.includes(type))&&!["relation","tagAssignment"].includes(type);
   if(!allowed||!id(key)||!gen(offset)||!gen(limit)||limit<1||limit>30||!(generation===null||gen(generation)))return no("VALIDATION_ERROR");
   const {h,m}=manifestHead();if(m.schemaVersion!==8)return no("NOT_IMPLEMENTED");
   if(generation!==null&&generation!==h.generation)return no("STALE_GENERATION");
   const cache=new Map(),k=graphKey(type,key);
   if(!graphFindDescriptor(m,k,cache))return no("NOT_FOUND");
   const record=graphLookup(m,type,key,cache),trash=["visit","examination","concern","appointment","examinationPlan","calendarEvent","note","chartNumber","medicine","benefitUse"];
   if(record.deletedAt&&!trash.includes(type))return no("NOT_FOUND");
   const refs=historyBucket(m,bucketOf(k))[k]||[],items=[];let bytes=0;
   for(const ref of refs.slice().reverse().slice(offset,offset+limit)){
    const row=graphLookup(m,"legacyArchive",ref,cache);
    if(!plain(row)||row.recordId!==key||row.type!==type)throw Error("INTEGRITY_ERROR");
    const n=byteSize(JSON.stringify(row));if(n>2*1024*1024)return no("PAGE_ITEM_TOO_LARGE");
    if(items.length&&bytes+n>2*1024*1024)break;items.push(row);bytes+=n;
   }
   return ok({generation:h.generation,total:refs.length,offset,nextOffset:offset+items.length<refs.length?offset+items.length:null,items});
  });
 }
 // Operation results may contain private payloads. Only return the original
 // actor's entry, never an internal child operation.
 function readOperationCurrent(actor,operationId){
  return locked(()=>{
   if(!actors.includes(actor)||!id(operationId))return no("VALIDATION_ERROR");
   const {h,m}=manifestHead();if(m.schemaVersion!==8)return no("NOT_IMPLEMENTED");
   const layout=effectiveLayout(m),cache=new Map();
   function field(n,k){if(n?.kind!=="object"||!Array.isArray(n.entries))throw Error("INTEGRITY_ERROR");const a=n.entries.filter(x=>Array.isArray(x)&&x[0]===k);if(a.length!==1)throw Error("INTEGRITY_ERROR");return a[0][1]}
   let entry=null;
   for(const group of Object.keys(groups)){
    const ops=field(field(layout,group),group==="domain"?"operations":"ops");
    if(ops?.kind!=="object"||!Array.isArray(ops.entries))throw Error("INTEGRITY_ERROR");
    const a=ops.entries.filter(x=>Array.isArray(x)&&x[0]===operationId);
    if(!a.length)continue;if(a.length!==1||entry!==null)throw Error("INTEGRITY_ERROR");
    const node=a[0][1];if(node?.kind!=="ref"||node.type!=="legacyArchive"||!id(node.id))throw Error("INTEGRITY_ERROR");
    entry=graphLookup(m,node.type,node.id,cache);
   }
   if(!entry)return no("NOT_FOUND");
   let sig;try{sig=JSON.parse(entry.signature)}catch{throw Error("INTEGRITY_ERROR")}
   if(sig?.actor!==actor||sig.internalFor)return no("NOT_FOUND");
   if(!plain(entry.result))throw Error("INTEGRITY_ERROR");
   return ok({generation:h.generation,entry});
  });
 }
 function readOriginalThumbnail(id,expectedGeneration){return locked(()=>{const s=loadIndex();if(s.generation!==expectedGeneration)return no("STALE_GENERATION");const m=s.mediaIndex.find(x=>x.id===id);if(!m)return no("NOT_FOUND");if(!m.raw||typeof backend.getOriginalThumbnail!=="function")return no("THUMBNAIL_NOT_FOUND");const bytes=backend.getOriginalThumbnail(rawRef(m.raw,m),m);if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>128*1024)return no("THUMBNAIL_NOT_FOUND");const t=detectMedia(bytes);if(!t||!["image/jpeg","image/png"].includes(t.mime))return no("THUMBNAIL_NOT_FOUND");return ok({bytes,mime:t.mime})})}
 function renameOriginals({offset=0,limit=12}={}){return locked(()=>{if(!gen(offset)||!gen(limit)||limit<1||limit>50||typeof backend.renameOriginal!=="function")return no("NOT_IMPLEMENTED");const s=load(true),rows=s.mediaIndex.filter(m=>m.raw).slice().sort((a,b)=>a.id.localeCompare(b.id)),names=originalNamePlan(s.snapshot,rows,hash);let renamed=0;const page=rows.slice(offset,offset+limit);for(const m of page)if(backend.renameOriginal(m.raw,m,names.get(m.id)))renamed++;return ok({generation:s.generation,progress:Math.min(rows.length,offset+page.length),total:rows.length,renamed,complete:offset+page.length>=rows.length})})}
 function readOriginal(id,expectedGeneration){return locked(()=>{const s=loadIndex();if(s.generation!==expectedGeneration)return no("STALE_GENERATION");const m=s.mediaIndex.find(x=>x.id===id);return m?ok(readMedia(m)):no("NOT_FOUND")})}
 // Each range is verified by its immutable, hash-checked piece reference.
 // Complete-original SHA-256 is separately checked by the recipient; full
 // owner/backup reads continue to verify every byte as before.
 function readOriginalRange(id,expectedGeneration,offset,length){return locked(()=>{
  const s=loadIndex();if(s.generation!==expectedGeneration)return no("STALE_GENERATION");const m=s.mediaIndex.find(x=>x.id===id);if(!m)return no("NOT_FOUND");
  if(!gen(offset)||!gen(length)||length<1||length>131072||offset>=m.size)return no("VALIDATION_ERROR");
  const end=Math.min(m.size,offset+length);if(m.raw)return ok({bytes:rawBytes(m.raw,m).slice(offset,end)});const bytes=new Uint8Array(end-offset);let at=offset;
  while(at<end){const i=Math.floor(at/chunkBytes),b=readPiece(m,i),start=at%chunkBytes,n=Math.min(b.length-start,end-at);if(n<1)throw Error("INTEGRITY_ERROR");bytes.set(b.subarray(start,start+n),at-offset);at+=n}
  return ok({bytes});
 })}
 // Called only with trusted model-generated state, not a client-supplied snapshot.
 function commit(s,expectedGeneration,lookup=resolveMedia){return locked(()=>{const old=load(deferMedia);if(!gen(expectedGeneration)||old.generation!==expectedGeneration)return no("STALE_GENERATION");if(old.snapshot.drafts&&!s.drafts)s={...s,drafts:old.snapshot.drafts};if(s.drafts&&s.drafts.generation<(old.snapshot.drafts||emptyDrafts()).generation)return no("STALE_GENERATION");for(const k of kinds)if(s[k].generation<old.snapshot[k].generation)return no("STALE_GENERATION");if(JSON.stringify(s)===JSON.stringify(old.snapshot))return ok({generation:old.generation});return publish(s,old.generation+1,old,lookup)})}
 return {initialize,initializeStep,readCurrent,clearRequestCache,repartition,repartitionStep,recordMigrationStep,activateRecordGraph,readGeneration,readViewCurrent,readMediaCurrent,readRecordCurrent,readHistoryCurrent,readOperationCurrent,tryVisitUpdate,referenceInventory,portableInventory,readPortableCurrent,readOriginal,readOriginalRange,readOriginalThumbnail,renameOriginals,commit,mediaLimits:Object.freeze({maxFile,maxCommittedBytes:maxTotal,maxCommittedCount:maxCount,fullReadLimit,...(native?{nativeOriginals:true}:{})})};
}

return {validateSnapshot,createSnapshotJournal,originalNamePlan};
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
function createCommandGateway({auth,journal,makeData,withRequestLock,mode,byteSize,detectMedia,staging=null,now=()=>Date.now(),deferMedia=false,storageQuota=null,deltaViews=false,backupControl=null,thumbnailStore=null,hashBytes=null,binaryTransfer=null,prepareVisit=null,makeNotifications=null,largeMedia=null,maxStageBytes=24*1024*1024}){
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
    if(options.fastOnly){
     const create=r.action==="record.create";
     if((create?p.type!=="visit"||own(p,"initialTagIds"):r.action!=="record.update"||p.target?.type!=="visit")||typeof journal.tryVisitUpdate!=="function"||typeof prepareVisit!=="function")return no("FAST_PATH_UNAVAILABLE");
     if((create?!exact(p,["operationId","type","fields"]):!exact(p,["operationId","target","expectedRevision","fields"])||!target(p.target)||!revision(p.expectedRevision)||p.expectedRevision<1)||!id(p.operationId)||!plain(p.fields)||own(p.fields,"primaryDoctorSnapshot"))return no("VALIDATION_ERROR");
     const req={type:"visit",id:create?null:p.target.id,revision:create?0:p.expectedRevision,operationId:p.operationId,payload:p.fields},t=now();
     const fast=journal.tryVisitUpdate({actor,req,deltaBase:options.deltaBase??null,prepare:(snapshot,lookup)=>prepareVisit(snapshot,actor,req,lookup,t)});
     if(fast.code==="NOT_IMPLEMENTED")return no("FAST_PATH_UNAVAILABLE");if(!fast.ok)return fast;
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

const {createSnapshotJournal}=M2;

const {createCommandGateway}=M3;

const {createStagingStore}=M4;

const {createDemoData}=M5;

const {detectMedia}=M7;

const {createP03}=M9;

const {createNotifications}=M12;

const {createRichCodec}=M6;

const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
const own=(x,k)=>Object.hasOwn(x,k);
const ident=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const clone=x=>JSON.parse(JSON.stringify(x));
const no=code=>({ok:false,code});
const authActions=["session.challenge","session.login","session.me","session.logout","admin.members","session.driveToken"];
const anonymous=["session.challenge","session.login"];
const volatileMedia=["media.begin","media.chunk","media.finish","media.discard","media.upload"];
const inlineActions=["session.login","record.create","record.update","settings.update","trash.delete","trash.restore","trash.purge","relation.link","relation.unlink","tags.set","tags.merge","tags.remove","settings.mark","folder.remove","template.remove","concern.append","concern.editEntry","benefit.use","plan.createRecord","appointment.createVisit","notification.settings.update","notification.settings.reset","notification.mark","notification.markAll","draft.save","draft.remove","draft.submit","note.duplicate","record.move","settings.moveFavorite","settings.rememberSearch","cat.appearance"];
function createSyntheticServer({mode,port,hash,hashBytes,byteSize,authEnv,uuid,now=()=>Date.now(),allowVolatileMedia=false,authPolicy="FIXTURE",reuseParts=false,compact=false,deferMedia=false,cacheAuth=false,cacheHead=false,maxCommittedBytes=24*1024*1024,maxCommittedCount=100,maxOriginalBytes=12*1024*1024,storageQuota=null,deltaViews=false,backupControl=null,binaryTransfer=null,stagePortFactory=null,recordOriented=false,journalPort=null,journalFactory=createSnapshotJournal,largeMediaFactory=null,maxStageBytes=24*1024*1024}){
 if(mode!=="SYNTHETIC_ONLY"||!["FIXTURE","GOOGLE_BOUND"].includes(authPolicy)||!port||!authEnv||[hash,hashBytes,byteSize,uuid,now,authEnv.hash,authEnv.equal].some(f=>typeof f!=="function"))throw Error("DISABLED");
 const dataPort=journalPort??port;
 if(journalPort&&[dataPort.withLock,dataPort.readHead,dataPort.writeHead,dataPort.putBlob,dataPort.getBlob].some(f=>typeof f!=="function"))throw Error("DISABLED");
 let requestHeld=false,journalHeld=false,requestCache=null,cachedUnits=0,requestAuth=null,requestHead=undefined,requestToken=null;
 const requireRequest=()=>{if(!requestHeld)throw Error("LOCK_REQUIRED")};
 function withRequest(fn){
  if(requestHeld)throw Error("BUSY");
  return dataPort.withLock(()=>{requestHeld=true;requestToken={};requestCache=new Map();cachedUnits=0;requestAuth=null;requestHead=undefined;try{return fn()}finally{journal.clearRequestCache();requestToken=null;requestCache.clear();requestCache=null;cachedUnits=0;requestAuth=null;requestHead=undefined;requestHeld=false}});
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
  ...(typeof dataPort.beginBatch==="function"?{beginBatch(){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.beginBatch()}}:{}),
  ...(typeof dataPort.flushBatch==="function"?{flushBatch(){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.flushBatch()}}:{}),
  ...(typeof dataPort.prefetchBlobs==="function"?{prefetchBlobs(refs){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.prefetchBlobs(refs)}}:{}),
  putBlob(v){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.putBlob(v)},
  // Immutable JSON blobs: reuse only within the same physical lock. Every request starts cold.
  // New writes still require an actual Drive read-back; never cache an unverified put.
  getBlob(k){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");if(requestCache.has(k))return requestCache.get(k);const raw=dataPort.getBlob(k);if(typeof raw==="string"&&cachedUnits+raw.length<=8*1024*1024){requestCache.set(k,raw);cachedUnits+=raw.length}return raw},
  readHead(){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");if(cacheHead&&requestHead!==undefined)return clone(requestHead);const h=dataPort.readHead();if(cacheHead)requestHead=clone(h);return h},
  // Port still checks prior generation. Invalidate BEFORE write, including ambiguous failures;
  // the next read is always a real persisted head read-back, never the proposed value.
  writeHead(v){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");requestHead=undefined;return dataPort.writeHead(v)}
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
 const journal=journalFactory({backend,mode,hash,hashBytes,byteSize,detectMedia,reuseParts,compact,deferMedia,recordOriented,requestScope:()=>requestHeld?requestToken:null,maxCommittedBytes,maxCommittedCount,maxOriginalBytes});
 const baseStaging=typeof port.readStageHead==="function"&&typeof port.writeStageHead==="function"?createStagingStore({port,mode,hash,hashBytes,byteSize,detectMedia,maxOriginalBytes,maxStageBytes}):null;
 const staging=baseStaging&&typeof stagePortFactory==="function"?{native:baseStaging.native,open:()=>createStagingStore({port:stagePortFactory(port),mode,hash,hashBytes,byteSize,detectMedia,maxOriginalBytes,maxStageBytes}).open()}:baseStaging;
 function prepareVisit(snapshot,actor,req,lookup,t){
  const domain=createP03({initialState:snapshot.domain,actor,uuid,now:()=>new Date(t).toISOString(),richCodec:createRichCodec(lookup)});
  const z=domain.save(req);if(!z.ok)return z;
  const notifications=createNotifications({initialState:snapshot.notifications,now:()=>t});
  const n=notifications.generate([{kind:"other_update",occurrenceId:req.operationId,at:t,recipients:["fixture-admin","fixture-member"],actor,target:{type:"visit",id:z.item.id}}]);if(!n.ok)return n;
  const next={domain:domain.snapshot(),notifications:notifications.snapshot()},entry=next.domain.operations[req.operationId];
  return entry?{ok:true,snapshot:next,entry}:no("INTEGRITY_ERROR");
 }
 const largeMedia=typeof largeMediaFactory==="function"?largeMediaFactory({staging,journal}):null;
 const gateway=createCommandGateway({auth,journal,largeMedia,maxStageBytes,prepareVisit,makeNotifications:initialState=>createNotifications({initialState,now}),mode,byteSize,detectMedia,staging,now,hashBytes,binaryTransfer,deferMedia,storageQuota,deltaViews,backupControl,thumbnailStore:deferMedia&&typeof port.readDerived==="function"&&typeof port.writeDerived==="function"?{hash,read:port.readDerived,write:port.writeDerived,...(typeof port.repairDerived==="function"?{repair:port.repairDerived}:{}),cacheProvider:port.cacheProvider===true}:null,withRequestLock(fn){requireRequest();return fn()},makeData:(initialState,actor,mediaLookup,recordCounts)=>createDemoData({initialState,actor,mediaLookup,recordCounts,uuid,now:()=>new Date(now()).toISOString()})});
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
    if(recordOriented&&(r.action==="record.update"&&r.payload?.target?.type==="visit"||r.action==="record.create"&&r.payload?.type==="visit")&&(!inline||paged&&delta)){
     const fast=gateway.dispatch(r,{fastOnly:true,deltaBase:delta?deltaBase:null});
     if(fast.code!=="FAST_PATH_UNAVAILABLE")return fast;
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

// src/p03e/snapshot-backup.mjs
const M13=(()=>{
// Owner-only independent synthetic backup. No client command or live overwrite.
const {validateSnapshot}=M2;

const no=code=>({ok:false,code}),ok=data=>({ok:true,data});
const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)),id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x),gen=x=>Number.isSafeInteger(x)&&x>=0,digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const chunk=131072,maxBlob=2*1024*1024,maxTotal=24*1024*1024;
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
const fail=code=>{throw Error(code)};
function createIndependentBackup({mode,sourceId,archiveId,archivePort,emptyArchive,hash,hashBytes,byteSize,detectMedia,now=()=>new Date().toISOString(),maxOriginalBytes=12*1024*1024}){
 const maxFile=maxOriginalBytes;if(!gen(maxFile)||maxFile<1||maxFile>24*1024*1024)fail("SIZE_LIMIT");
 if(mode!=="SYNTHETIC_ONLY"||!id(sourceId)||!id(archiveId)||sourceId===archiveId||!archivePort||[emptyArchive,hash,hashBytes,byteSize,detectMedia,now].some(f=>typeof f!=="function"))fail("DISABLED");
 const guard=fn=>{try{return archivePort.withLock(fn)}catch(e){return no(["BUSY","INTEGRITY_ERROR","SIZE_LIMIT","WRITE_FAILED","OUTCOME_UNKNOWN","UNSAFE_ROOT","ROOT_NOT_EMPTY","STALE_GENERATION","SOURCE_MISMATCH","INVALID_REFERENCE","MEDIA_NOT_CONNECTED","SCHEMA_MISMATCH"].includes(e.message)?e.message:"MAINTENANCE")}};
 function read(ref){if(!exact(ref,["key","sha256","bytes"])||!id(ref.key)||!digest(ref.sha256)||!gen(ref.bytes)||ref.bytes>maxBlob)fail("INTEGRITY_ERROR");const raw=archivePort.getBlob(ref.key);if(typeof raw!=="string"||byteSize(raw)!==ref.bytes||hash(raw)!==ref.sha256)fail("INTEGRITY_ERROR");try{return JSON.parse(raw)}catch{fail("INTEGRITY_ERROR")}}
 function put(v){const raw=JSON.stringify(v),bytes=byteSize(raw),sha256=hash(raw);if(bytes>maxBlob||!digest(sha256))fail("SIZE_LIMIT");const ref={key:archivePort.putBlob(raw),sha256,bytes};if(JSON.stringify(read(ref))!==raw)fail("INTEGRITY_ERROR");return ref}
 // A large metadata object is represented by one small descriptor blob.
 // Head pointers remain the same size and older unsegmented objects are readable.
 function putLarge(v){const raw=JSON.stringify(v);if(byteSize(raw)<=maxBlob)return put(v);if(raw.length>64*1024*1024)fail("SIZE_LIMIT");const segments=[];for(let at=0;at<raw.length;at+=128*1024)segments.push(put({offset:at,text:raw.slice(at,at+128*1024)}));return put({kind:"segmented-json-v1",units:raw.length,sha256:hash(raw),segments})}
 function readLarge(ref){const v=read(ref);if(v?.kind!=="segmented-json-v1")return v;if(!exact(v,["kind","units","sha256","segments"])||!gen(v.units)||v.units<1||v.units>64*1024*1024||!digest(v.sha256)||!Array.isArray(v.segments)||!v.segments.length||v.segments.length>10000)fail("INTEGRITY_ERROR");let at=0;const rows=[];for(const r of v.segments){const x=read(r);if(!exact(x,["offset","text"])||x.offset!==at||typeof x.text!=="string"||!x.text.length||x.text.length>128*1024||at+x.text.length>v.units)fail("INTEGRITY_ERROR");rows.push(x.text);at+=x.text.length}const raw=rows.join("");if(at!==v.units||hash(raw)!==v.sha256)fail("INTEGRITY_ERROR");try{return JSON.parse(raw)}catch{fail("INTEGRITY_ERROR")}}
 function mediaMeta(m){if(!m||!id(m.id)||!m.id.startsWith("local-")||typeof m.name!=="string"||!m.name.length||m.name.length>180||/[\x00-\x1f\x7f\\/]/.test(m.name)||!(m.bytes instanceof Uint8Array)||m.bytes.length<1||m.bytes.length>maxFile)fail("INTEGRITY_ERROR");const t=detectMedia(m.bytes,m.mime),sha256=hashBytes(m.bytes);if(!t||t.mime!==m.mime||t.ext!==m.ext||!digest(sha256))fail("INTEGRITY_ERROR");return {id:m.id,name:m.name,mime:m.mime,ext:m.ext,size:m.bytes.length,sha256}}
 function validateData(s,media){
  if(!Array.isArray(media)||media.length>100)fail("SIZE_LIMIT");const ids=new Set(),refs=new Set();let total=0;
  for(const m of media){const a=mediaMeta(m);if(ids.has(a.id)||(total+=a.size)>maxTotal)fail("INTEGRITY_ERROR");ids.add(a.id)}
  function walk(x){if(!x||typeof x!=="object")return;if(Object.hasOwn(x,"attachmentId")&&!["sample-photo","sample-pdf","sample-video"].includes(x.attachmentId))refs.add(x.attachmentId);for(const v of Object.values(x))walk(v)}walk(s);
  if(refs.size!==ids.size||[...refs].some(k=>!ids.has(k)))fail("MEDIA_NOT_CONNECTED");validateSnapshot(s,ids);
  return {snapshotHash:hash(JSON.stringify(s)),mediaHash:hash(JSON.stringify(media.map(mediaMeta).sort((a,b)=>a.id.localeCompare(b.id))))};
 }
 const largeTotal=2*1024**3,largeCount=10000;
 const fields=["id","name","mime","ext","size","sha256"];
 function cleanMeta(a){if(!a||!id(a.id)||!a.id.startsWith("local-")||typeof a.name!=="string"||!a.name.length||a.name.length>180||/[\x00-\x1f\x7f\\/]/.test(a.name)||typeof a.mime!=="string"||typeof a.ext!=="string"||!gen(a.size)||a.size<1||a.size>maxFile||!digest(a.sha256))fail("INTEGRITY_ERROR");return Object.fromEntries(fields.map(k=>[k,a[k]]))}
 function checkIndex(s,media){
  if(!Array.isArray(media)||media.length>largeCount)fail("SIZE_LIMIT");
  const ids=new Set(),refs=new Set();let total=0;
  for(const m of media){const a=cleanMeta(m);if(ids.has(a.id)||(total+=a.size)>largeTotal)fail("SIZE_LIMIT");ids.add(a.id)}
  function walk(x){if(!x||typeof x!=="object")return;if(Object.hasOwn(x,"attachmentId")&&!["sample-photo","sample-pdf","sample-video"].includes(x.attachmentId))refs.add(x.attachmentId);for(const v of Object.values(x))walk(v)}walk(s);
  if(refs.size!==ids.size||[...refs].some(k=>!ids.has(k)))fail("MEDIA_NOT_CONNECTED");validateSnapshot(s,ids);
  return {snapshotHash:hash(JSON.stringify(s)),mediaHash:hash(JSON.stringify(media.map(cleanMeta).sort((a,b)=>a.id.localeCompare(b.id))))};
 }
 const native=typeof archivePort.putOriginal==="function"&&typeof archivePort.getOriginal==="function";
 function checkEntry(a){cleanMeta(a);if(a.raw){if(!exact(a,[...fields,"raw"])||!exact(a.raw,["key","sha256","bytes"])||!id(a.raw.key)||a.raw.bytes!==a.size||a.raw.sha256!==a.sha256)fail("INTEGRITY_ERROR");return}if(!exact(a,[...fields,"chunks"])||!Array.isArray(a.chunks)||a.chunks.length!==Math.ceil(a.size/chunk)||a.chunks.some(r=>!exact(r,["key","sha256","bytes"])||!id(r.key)||!digest(r.sha256)||!gen(r.bytes)||r.bytes>maxBlob))fail("INTEGRITY_ERROR")}
 function readArchiveOriginal(a){
  checkEntry(a);if(a.raw){if(!native)fail("INTEGRITY_ERROR");const bytes=archivePort.getOriginal(a.raw,a),x={id:a.id,name:a.name,mime:a.mime,ext:a.ext,bytes};if(JSON.stringify(mediaMeta(x))!==JSON.stringify(cleanMeta(a)))fail("INTEGRITY_ERROR");return x}const bytes=new Uint8Array(a.size);let offset=0;
  for(const ref of a.chunks){const p=read(ref),n=Math.min(chunk,a.size-offset);if(!exact(p,["id","offset","hex"])||p.id!==a.id||p.offset!==offset||typeof p.hex!=="string"||p.hex.length!==2*n||!/^[0-9a-f]+$/.test(p.hex))fail("INTEGRITY_ERROR");for(let i=0;i<n;i++)bytes[offset+i]=parseInt(p.hex.slice(2*i,2*i+2),16);offset+=n}
  const x={id:a.id,name:a.name,mime:a.mime,ext:a.ext,bytes};if(JSON.stringify(mediaMeta(x))!==JSON.stringify(cleanMeta(a)))fail("INTEGRITY_ERROR");return x;
 }
 function storeOriginal(m){const a=mediaMeta(m);if(native){const entry={...a,raw:archivePort.putOriginal(a,m.bytes)};readArchiveOriginal(entry);return entry}const chunks=[];for(let offset=0;offset<a.size;offset+=chunk)chunks.push(put({id:a.id,offset,hex:hex(m.bytes.subarray(offset,offset+chunk))}));return {...a,chunks}}
 function loadIndex(){
  const head=archivePort.readHead();if(!exact(head,["generation","manifest"])||!gen(head.generation))fail("INTEGRITY_ERROR");const m=readLarge(head.manifest);
  if(!exact(m,["schemaVersion","sourceId","generation","sourceGeneration","createdAt","snapshotHash","mediaHash","parts","media","previous"])||m.schemaVersion!==1||m.sourceId!==sourceId||m.generation!==head.generation||!gen(m.sourceGeneration)||!Number.isFinite(Date.parse(m.createdAt))||!digest(m.snapshotHash)||!digest(m.mediaHash)||!plain(m.parts)||!Array.isArray(m.media)||m.media.length>largeCount)fail("INTEGRITY_ERROR");
  const kinds=["domain","medical","notes","notifications"],keys=Object.keys(m.parts);
  if(!(exact(m.parts,kinds)||exact(m.parts,[...kinds,"drafts"])))fail("INTEGRITY_ERROR");
  if(head.generation===0?m.previous!==null:!plain(m.previous))fail("INTEGRITY_ERROR");
  if(m.previous){const previous=readLarge(m.previous);if(previous.sourceId!==sourceId||previous.generation!==m.generation-1||previous.sourceGeneration>=m.sourceGeneration)fail("INTEGRITY_ERROR")}
  const s={schemaVersion:2,mode:"SYNTHETIC_ONLY"};for(const k of keys){const p=readLarge(m.parts[k]);if(!exact(p,["kind","state"])||p.kind!==k)fail("INTEGRITY_ERROR");s[k]=p.state}
  for(const a of m.media)checkEntry(a);
  const h=checkIndex(s,m.media);if(h.snapshotHash!==m.snapshotHash||h.mediaHash!==m.mediaHash)fail("INTEGRITY_ERROR");
  return {head,manifest:m,snapshot:s,media:m.media};
 }
 function load(){const x=loadIndex();if(x.media.length>100||x.media.reduce((n,m)=>n+m.size,0)>maxTotal)fail("SIZE_LIMIT");return {...x,media:x.media.map(readArchiveOriginal)}}
 const summary=x=>({backupGeneration:x.manifest.generation,sourceGeneration:x.manifest.sourceGeneration,createdAt:x.manifest.createdAt,snapshotHash:x.manifest.snapshotHash,mediaHash:x.manifest.mediaHash,originals:x.media.length});
 function capture(sourceJournal){
  // Capture before obtaining archive lock, even when both use the same ScriptLock.
  const src=sourceJournal.readCurrent();if(!src.ok)return src;
  return guard(()=>{
   const {snapshot:s,media,generation}=src.data;if(!gen(generation))fail("INTEGRITY_ERROR");const h=validateData(s,media),oldHead=archivePort.readHead(),old=oldHead===null?null:load();
   if(old&&generation<old.manifest.sourceGeneration)fail("STALE_GENERATION");
   if(old&&generation===old.manifest.sourceGeneration){if(h.snapshotHash!==old.manifest.snapshotHash||h.mediaHash!==old.manifest.mediaHash)fail("SOURCE_MISMATCH");return ok(summary(old))}
   if(!old&&emptyArchive()!==true)fail("ROOT_NOT_EMPTY");
   const parts={};for(const k of ["domain","medical","notes","notifications",...(s.drafts?["drafts"]:[])])parts[k]=putLarge({kind:k,state:s[k]});
   const prior=new Map((old?.manifest.media||[]).map(m=>[m.id,m]));
   const originals=media.map(m=>{const a=mediaMeta(m),prev=prior.get(m.id);if(prev&&["name","mime","ext","size","sha256"].every(k=>prev[k]===a[k]))return prev;return storeOriginal(m)});
   const manifest={schemaVersion:1,sourceId,generation:(oldHead?.generation??-1)+1,sourceGeneration:generation,createdAt:now(),...h,parts,media:originals,previous:oldHead?.manifest??null};
   if(!Number.isFinite(Date.parse(manifest.createdAt)))fail("INTEGRITY_ERROR");
   const head={generation:manifest.generation,manifest:putLarge(manifest)};
   try{archivePort.writeHead(head)}catch{try{if(JSON.stringify(archivePort.readHead())===JSON.stringify(head))return ok(summary(load()))}catch{}return no("OUTCOME_UNKNOWN")}
   try{if(JSON.stringify(archivePort.readHead())!==JSON.stringify(head))return no("OUTCOME_UNKNOWN");return ok(summary(load()))}catch{return no("OUTCOME_UNKNOWN")}
  });
 }
 // Bounded-memory, resumable backup. Every call handles at most one
 // original. The old complete backup head remains available until publication.
 // Source and archive may share a physical ScriptLock: never nest them.
 function captureStep(sourceJournal){
  if(typeof archivePort.readStageHead!=="function"||typeof archivePort.writeStageHead!=="function")return no("NOT_IMPLEMENTED");
  const src=sourceJournal.readCurrent({metadataOnly:true});if(!src.ok)return src;
  const {snapshot:s,generation}=src.data,expected=src.data.media.map(cleanMeta),h=checkIndex(s,expected);
  const plan=guard(()=>{
   const oldHead=archivePort.readHead(),old=oldHead===null?null:loadIndex(),stage=archivePort.readStageHead();
   if(old&&generation<old.manifest.sourceGeneration)fail("STALE_GENERATION");
   if(old&&generation===old.manifest.sourceGeneration){if(h.snapshotHash!==old.manifest.snapshotHash||h.mediaHash!==old.manifest.mediaHash)fail("SOURCE_MISMATCH");return ok({complete:true,...summary(old)})}
   let p=stage===null?null:readLarge(stage.manifest);
   if(p&&(!exact(p,["schemaVersion","sourceId","sourceGeneration","snapshotHash","mediaHash","previous","parts","expected","completed","createdAt"])||p.schemaVersion!==1||p.sourceId!==sourceId||!gen(p.sourceGeneration)||!digest(p.snapshotHash)||!digest(p.mediaHash)||!plain(p.parts)||!Array.isArray(p.expected)||!Array.isArray(p.completed)||p.completed.length>p.expected.length||!Number.isFinite(Date.parse(p.createdAt))))fail("INTEGRITY_ERROR");
   if(p&&p.sourceGeneration>generation)fail("STALE_GENERATION");
   if(!p||JSON.stringify(p.previous)!==JSON.stringify(oldHead?.manifest??null)){
    if(!old&&!stage&&emptyArchive()!==true)fail("ROOT_NOT_EMPTY");
    const parts={};for(const k of ["domain","medical","notes","notifications",...(s.drafts?["drafts"]:[])])parts[k]=putLarge({kind:k,state:s[k]});
    p={schemaVersion:1,sourceId,sourceGeneration:generation,...h,previous:oldHead?.manifest??null,parts,expected,completed:[],createdAt:now()};
    const checkpoint={generation:(stage?.generation??0)+1,manifest:putLarge(p)};archivePort.writeStageHead(checkpoint);
    if(JSON.stringify(archivePort.readStageHead())!==JSON.stringify(checkpoint))fail("OUTCOME_UNKNOWN");
    return ok({complete:false,checkpoint,progress:0,total:expected.length,initialized:true});
   }
   // A running backup is pinned to its initial record snapshot. Subsequent
   // writes must not reset progress. Originals have immutable IDs and hashes.
   const pinned={schemaVersion:2,mode:s.mode};for(const [k,ref] of Object.entries(p.parts)){const part=readLarge(ref);if(part.kind!==k)fail("INTEGRITY_ERROR");pinned[k]=part.state}
   const pinnedHash=checkIndex(pinned,p.expected);
   if(p.snapshotHash!==pinnedHash.snapshotHash||p.mediaHash!==pinnedHash.mediaHash)fail("SOURCE_MISMATCH");
   if(p.sourceGeneration===generation&&(p.snapshotHash!==h.snapshotHash||p.mediaHash!==h.mediaHash||JSON.stringify(p.expected)!==JSON.stringify(expected)))fail("SOURCE_MISMATCH");
   const currentById=new Map(expected.map(x=>[x.id,x]));
   if(p.expected.some(x=>JSON.stringify(currentById.get(x.id))!==JSON.stringify(x)))fail("SOURCE_MISMATCH");
   for(const [i,a] of p.completed.entries()){checkEntry(a);if(JSON.stringify(cleanMeta(a))!==JSON.stringify(p.expected[i]))fail("INTEGRITY_ERROR")}
   if(p.completed.length===p.expected.length){
    const manifest={schemaVersion:1,sourceId,generation:(oldHead?.generation??-1)+1,sourceGeneration:p.sourceGeneration,createdAt:p.createdAt,...pinnedHash,parts:p.parts,media:p.completed,previous:p.previous};
    const head={generation:manifest.generation,manifest:putLarge(manifest)};
    try{archivePort.writeHead(head)}catch{if(JSON.stringify(archivePort.readHead())!==JSON.stringify(head))return no("OUTCOME_UNKNOWN")}
    if(JSON.stringify(archivePort.readHead())!==JSON.stringify(head))return no("OUTCOME_UNKNOWN");
    return ok({complete:true,...summary(loadIndex())});
   }
   const a=p.expected[p.completed.length],prior=old?.media.find(x=>x.id===a.id);
   return ok({complete:false,checkpoint:stage,next:a,prior:prior&&JSON.stringify(cleanMeta(prior))===JSON.stringify(a)?prior:null,progress:p.completed.length,total:p.expected.length,sourceGeneration:p.sourceGeneration});
  });
  if(!plan.ok||plan.data.complete||plan.data.initialized)return plan;
  const q=plan.data;let original=null;
  if(!q.prior){const r=sourceJournal.readOriginal(q.next.id,generation);if(!r.ok)return r;original=r.data;if(JSON.stringify(mediaMeta(original))!==JSON.stringify(q.next))return no("SOURCE_MISMATCH")}
  return guard(()=>{
   if(JSON.stringify(archivePort.readStageHead())!==JSON.stringify(q.checkpoint))return no("STALE_GENERATION");
   const p=readLarge(q.checkpoint.manifest);if(p.sourceGeneration!==q.sourceGeneration||p.completed.length!==q.progress)return no("STALE_GENERATION");
   let entry=q.prior;
   if(entry){readArchiveOriginal(entry)}else{entry=storeOriginal(original);if(!entry.raw)readArchiveOriginal(entry)}
   p.completed.push(entry);const checkpoint={generation:q.checkpoint.generation+1,manifest:putLarge(p)};archivePort.writeStageHead(checkpoint);
   if(JSON.stringify(archivePort.readStageHead())!==JSON.stringify(checkpoint))return no("OUTCOME_UNKNOWN");
   return ok({complete:false,sourceGeneration:p.sourceGeneration,progress:p.completed.length,total:p.expected.length});
  });
 }
 function captureInProgress(){return guard(()=>{if(typeof archivePort.readStageHead!=="function")return no("NOT_IMPLEMENTED");const stage=archivePort.readStageHead();if(stage===null)return ok(false);const head=archivePort.readHead(),p=readLarge(stage.manifest);if(p?.schemaVersion!==1||p.sourceId!==sourceId||!Array.isArray(p.completed)||!Array.isArray(p.expected)||p.completed.length>p.expected.length)fail("INTEGRITY_ERROR");return ok(JSON.stringify(p.previous)===JSON.stringify(head?.manifest??null))})}
 function verifyIndex(){return guard(()=>ok(summary(loadIndex())))}
 function verifyOriginal(id){return guard(()=>{const x=loadIndex(),a=x.media.find(m=>m.id===id);if(!a)return no("NOT_FOUND");readArchiveOriginal(a);return ok({id,size:a.size,sha256:a.sha256})})}
 function verify(){return guard(()=>ok(summary(load())))}
 // A full backup can be restored to a new isolated destination one original
 // at a time. Never hold the archive lock while entering the destination lock.
 function selectSnapshot(x,selection){
  if(!Array.isArray(selection)||!selection.length||new Set(selection).size!==selection.length||selection.some(v=>!id(v)))fail("INVALID_REFERENCE");
  const s=JSON.parse(JSON.stringify(x.snapshot)),groups=["domain","medical","notes"],rows=new Map();
  for(const k of groups)for(const records of Object.values(s[k][k==="domain"?"shards":"records"]))for(const r of records)rows.set(r.id,r);
  if(selection.some(v=>!rows.has(v)))fail("INVALID_REFERENCE");
  const wanted=new Set(selection);
  function add(v){if(v!=null){if(!rows.has(v))fail("INVALID_REFERENCE");wanted.add(v)}}
  function dependencies(r){
   for(const k of ["catId","hospitalId","examinationTypeId","folderId","parentId","previousMembershipId","membershipId"])add(r[k]);
   for(const v of r.cats||[])add(v.catId);for(const v of r.scope?.catIds||[])add(v);for(const v of r.tagIds||[])add(v);for(const v of r.purposes||[])add(v.purposeId);for(const v of r.benefits||[])add(v.examinationTypeId);
   if(r.type==="relation"){add(r.from?.id);add(r.to?.id)}if(r.type==="tagAssignment")add(r.target?.id);
  }
  let n=-1;while(n!==wanted.size){n=wanted.size;for(const key of [...wanted])dependencies(rows.get(key));
   for(const r of rows.values()){
    if(r.type==="tagAssignment"&&wanted.has(r.target?.id))wanted.add(r.id);
    if(r.type==="benefitUse"&&wanted.has(r.membershipId))wanted.add(r.id);
    if(r.type==="relation"&&wanted.has(r.from?.id)&&wanted.has(r.to?.id))wanted.add(r.id);
   }
  }
  for(const k of groups){const m=s[k],key=k==="domain"?"shards":"records",ops=k==="domain"?"operations":"ops";for(const t of Object.keys(m[key]))m[key][t]=m[key][t].filter(r=>wanted.has(r.id));m.history=m.history.filter(h=>wanted.has(h.recordId));m.conflicts=m.conflicts.filter(c=>wanted.has(c.recordId??c.current?.id));m[ops]={}}
  for(const p of Object.values(s.notes.settings)){p.favorites=p.favorites.filter(v=>wanted.has(v.target?.id)).map((v,rank)=>({...v,rank}));p.notePins=p.notePins.filter(v=>wanted.has(v.noteId)).map((v,rank)=>({...v,rank}));p.savedSearches=[];p.searchHistory=[]}
  for(const a of Object.keys(s.notifications.inbox))s.notifications.inbox[a]=[];
  delete s.drafts;
  const needed=new Set();function walk(v){if(!v||typeof v!=="object")return;if(Object.hasOwn(v,"attachmentId")&&!["sample-photo","sample-pdf","sample-video"].includes(v.attachmentId))needed.add(v.attachmentId);for(const y of Object.values(v))walk(y)}walk(s);
  const media=x.media.filter(m=>needed.has(m.id));checkIndex(s,media);
  return {snapshot:s,media,selected:[...wanted],dependencies:[...wanted].filter(v=>!selection.includes(v))};
 }
 function previewSelection(selection){return guard(()=>{const x=loadIndex(),p=selectSnapshot(x,selection);return ok({selected:p.selected,dependencies:p.dependencies,originals:p.media.length,originalBytes:p.media.reduce((n,m)=>n+m.size,0),sourceGeneration:x.manifest.sourceGeneration})})}
 // Read-only catalogue of a verified backup, excluding private inputs and internal rows.
 // Download only the verified completed backup generation; no archive or live writes.
 function exportIndex(expectedGeneration=null){
  const x=loadIndex();if(expectedGeneration!==null&&expectedGeneration!==x.manifest.generation)fail("STALE_GENERATION");
  const raw=JSON.stringify(x.snapshot),bytes=byteSize(raw),media=x.media.map(cleanMeta).sort((a,b)=>a.id.localeCompare(b.id));
  if(raw.length>64*1024*1024||bytes+media.reduce((n,m)=>n+m.size,0)>256*1024*1024)fail("SIZE_LIMIT");
  return {x,raw,bytes,media};
 }
 function exportManifest(){return guard(()=>{const {x,raw,bytes,media}=exportIndex();return ok({...summary(x),snapshotUnits:raw.length,snapshotBytes:bytes,media})})}
 function exportSnapshot(generation,offset){return guard(()=>{
  const {x,raw}=exportIndex(generation);if(!gen(offset)||offset>=raw.length||offset%(512*1024)!==0)return no("INVALID_REFERENCE");
  const text=raw.slice(offset,offset+512*1024);return ok({generation:x.manifest.generation,offset,text,eof:offset+text.length===raw.length});
 })}
 function exportOriginal(generation,originalId,offset){return guard(()=>{
  const {x}=exportIndex(generation),a=x.media.find(m=>m.id===originalId);
  if(!a)return no("NOT_FOUND");if(!gen(offset)||offset>=a.size||offset%(8*chunk)!==0)return no("INVALID_REFERENCE");
  if(a.raw){const b=readArchiveOriginal(a).bytes,end=Math.min(a.size,offset+8*chunk);return ok({generation:x.manifest.generation,id:a.id,offset,hex:hex(b.subarray(offset,end)),eof:end===a.size})}
  const parts=[];let at=offset;for(const ref of a.chunks.slice(offset/chunk,offset/chunk+8)){
   const p=read(ref),n=Math.min(chunk,a.size-at);
   if(!exact(p,["id","offset","hex"])||p.id!==a.id||p.offset!==at||typeof p.hex!=="string"||p.hex.length!==2*n||!/^[0-9a-f]+$/.test(p.hex))fail("INTEGRITY_ERROR");
   parts.push(p.hex);at+=n;
  }
  return ok({generation:x.manifest.generation,id:a.id,offset,hex:parts.join(""),eof:at===a.size});
 })}
 function restoreCatalogue({offset=0,limit=30,expectedGeneration=null}={}){
  return guard(()=>{const x=loadIndex();if(expectedGeneration!==null&&expectedGeneration!==x.manifest.generation)return no("STALE_GENERATION");
   if(!gen(offset)||!gen(limit)||limit<1||limit>30)return no("INVALID_REFERENCE");
   const types=new Set(["cat","hospital","visit","chartNumber","examination","concern","appointment","membership","examinationPlan","calendarEvent","medicine","folder","tag","template","examinationType","appointmentPurpose"]);
   const rows=[...Object.values(x.snapshot.domain.shards),...Object.values(x.snapshot.medical.records),...Object.values(x.snapshot.notes.records)].flat().filter(r=>types.has(r.type)).map(r=>({id:r.id,type:r.type,title:String(r.title||r.name||r.courseName||r.purposeText||r.typeNameSnapshot||r.hospitalNameSnapshot||r.type).slice(0,200),date:r.date?.value??r.scheduled?.date??r.plannedDate?.value??r.eventDate??"",deleted:!!r.deletedAt}));
   rows.sort((a,b)=>String(b.date).localeCompare(String(a.date))||a.type.localeCompare(b.type)||a.id.localeCompare(b.id));
   const items=rows.slice(offset,offset+limit);return ok({backupGeneration:x.manifest.generation,sourceGeneration:x.manifest.sourceGeneration,createdAt:x.manifest.createdAt,total:rows.length,offset,nextOffset:offset+items.length<rows.length?offset+items.length:null,items});
  })
 }
 function restorePreview(selection,expectedGeneration){
  return guard(()=>{const x=loadIndex();if(expectedGeneration!==x.manifest.generation)return no("STALE_GENERATION");
   const selected=selection===null?null:selectSnapshot(x,selection),media=selected?.media??x.media;
   return ok({backupGeneration:x.manifest.generation,sourceGeneration:x.manifest.sourceGeneration,selected:selection===null?null:selection.length,dependencies:selected?.dependencies.length??null,originals:media.length,originalBytes:media.reduce((n,m)=>n+m.size,0)});
  })
 }
 function restoreStep({destinationId,destinationJournal,emptyDestination,selection=null,expectedBackupGeneration=null}){
  if(!id(destinationId)||destinationId===sourceId||destinationId===archiveId||typeof destinationJournal?.initializeStep!=="function"||typeof emptyDestination!=="function")return no("UNSAFE_ROOT");
  const r=guard(()=>{const x=loadIndex();if(expectedBackupGeneration!==null&&x.manifest.generation!==expectedBackupGeneration)return no("STALE_GENERATION");return ok(selection===null?x:{...x,...selectSnapshot(x,selection)})});if(!r.ok)return r;const x=r.data,expected=x.media.map(cleanMeta);
  const plan=destinationJournal.initializeStep(x.snapshot,expected,null,{emptyDestination});if(!plan.ok||plan.data.complete||plan.data.next===null)return plan;
  const a=guard(()=>{const current=archivePort.readHead();if(JSON.stringify(current)!==JSON.stringify(x.head))return no("STALE_GENERATION");const m=x.media.find(m=>m.id===plan.data.next);return m?ok(readArchiveOriginal(m)):no("INTEGRITY_ERROR")});if(!a.ok)return a;
  return destinationJournal.initializeStep(x.snapshot,expected,a.data,{emptyDestination});
 }
 function restoreIsolated({destinationId,destinationJournal}){
  if(!id(destinationId)||destinationId===sourceId||destinationId===archiveId||!destinationJournal)return no("UNSAFE_ROOT");
  const r=guard(()=>ok(load()));if(!r.ok)return r;
  const {snapshot,media,manifest}=r.data,lookup=new Map(media.map(m=>[m.id,m]));
  const z=destinationJournal.initialize(snapshot,id=>lookup.get(id));if(!z.ok)return z;
  const restored=destinationJournal.readCurrent();if(!restored.ok)return no("OUTCOME_UNKNOWN");
  try{const h=validateData(restored.data.snapshot,restored.data.media);return h.snapshotHash===manifest.snapshotHash&&h.mediaHash===manifest.mediaHash?ok({sourceGeneration:manifest.sourceGeneration,originals:media.length,...h}):no("INTEGRITY_ERROR")}catch{return no("INTEGRITY_ERROR")}
 }
 return {capture,captureStep,captureInProgress,verify,verifyIndex,verifyOriginal,restoreIsolated,restoreStep,previewSelection,restoreCatalogue,restorePreview,exportManifest,exportSnapshot,exportOriginal};
}

return {createIndependentBackup};
})();

// Dedicated synthetic-only Drive port. No browser entry point. Never use an existing data root.
function createDrivePort({properties,drive,lock,uuid,byteSize,ownerEmail,rootId,mode,keyPrefix="P03G_",expectedRootName="NyanzManager-P03g-SYNTHETIC",filePrefix="p03g-",fastGuard=false,reuseCreatedMeta=false,nativeOriginals=false,lazyDriveRoot=false,reuseVerifiedOriginalMeta=false,allowOriginalReaders=null}){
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
function p03gGasDependencies_(){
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
 return {properties:props,ownerEmail,rootId:p.getProperty("P03G_ROOT_ID"),mode:p.getProperty("P03G_ENABLE"),lock:LockService.getScriptLock(),uuid:()=>Utilities.getUuid(),byteSize,hash:hex,sessionHash,now:()=>Math.floor(Date.now()/1000),drive:{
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

const createP03gServer_=M0.createSyntheticServer;
const p03gDirectExchange_=M1.directExchange;
const createP03gBackup_=M13.createIndependentBackup;
const createP03gJournal_=M2.createSnapshotJournal;
const p03gDetectMedia_=M7.detectMedia;
const createP03gStage_=M4.createStagingStore;
// P03g separate synthetic-only, live OAuth/HTTP candidate. No production mode.
// Never deploy before owner review, dedicated root and isolated project.
const P03G_REDIRECT_="https://chicken-nanban-96.github.io/nyanzManager-test/connected/";
const P03G_KEYS_=["INIT","AUTH","HEAD","INITIALIZED","STAGE_HEAD","STAGE_INITIALIZED"];
// Legacy enabled value remains readable during upgrade; any other value fails closed.
function p03gHttpEnabled_(p){return ["1","SYNTHETIC_ONLY"].includes(p.get("P03G_HTTP_ENABLE"))}
function p03gConfig_(p){
 const clientId=p.get("P03G_CLIENT_ID"),clientSecret=p.get("P03G_CLIENT_SECRET"),seed=p.get("P03G_SEED");
 if(!/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId||"")||typeof clientSecret!=="string"||clientSecret.length<12||clientSecret.length>512||!/^[-_A-Za-z0-9]{43}$/.test(seed||""))throw Error("NOT_CONFIGURED");
 return {clientId,clientSecret,seed,redirectUri:P03G_REDIRECT_};
}
function p03gCapacityProfile_(p){
 const value=p.get("P03G_CAPACITY_PROFILE");
 if(value===null||value==="legacy")return {maxCommittedBytes:24*1024*1024,maxCommittedCount:100,maxOriginalBytes:12*1024*1024};
 if(value==="large_trial")return {maxCommittedBytes:2*1024**3,maxCommittedCount:10000,maxOriginalBytes:24*1024*1024};
 throw Error("INVALID_CAPACITY_PROFILE");
}
function p03gServer_(d,{http=false}={}){
 const p=d.properties,config=p03gConfig_(p),original=createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true});
 const port={...original,withLock:fn=>original.withLock(()=>{
  if(http&&(!p03gHttpEnabled_(p)||p.get("P03G_INIT")!=="COMPLETE"))throw Error("DISABLED");
  return fn();
 })};
 return createP03gServer_({mode:"SYNTHETIC_ONLY",authPolicy:"GOOGLE_BOUND",reuseParts:true,compact:true,deferMedia:true,cacheAuth:true,cacheHead:true,deltaViews:true,...p03gCapacityProfile_(p),storageQuota:d.storageQuota,binaryTransfer:d.binaryTransfer??null,backupControl:(action,payload)=>p03gBackupControl_(d,action,payload),port,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,uuid:d.uuid,now:d.nowMs,authEnv:{config,hash:d.sessionHash,equal:(a,b)=>{if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0},derive:x=>d.derive(x,config.seed),exchange:(code,verifier)=>p03gDirectExchange_({fetch:d.fetch,decode:d.decode},config,code,verifier)}});
}
function p03gInitialize_(d){
 const p=d.properties,port=createDrivePort(d),gmail=x=>typeof x==="string"&&x.length<=254&&/^[a-z0-9._+%-]+@gmail\.com$/.test(x);
 try{
  p03gConfig_(p);
  port.withLock(()=>{
   const a=(p.get("P03G_ADMIN_EMAIL")||"").trim().toLowerCase(),b=(p.get("P03G_MEMBER_EMAIL")||"").trim().toLowerCase();
   if(p.get("P03G_HTTP_ENABLE")!==null||P03G_KEYS_.some(k=>p.get("P03G_"+k)!==null)||d.drive.empty(d.rootId)!==true||!gmail(a)||!gmail(b)||a===b)throw Error("UNSAFE_INITIALIZATION");
   p.set("P03G_INIT","STARTED");
   const expires=Math.floor(d.nowMs()/1000)+7*86400;
   port.writeAuth({seq:0,challenges:[],sessions:[],members:[{userId:"fixture-admin",role:"admin",state:"invited",displayName:"架空管理者",email:a,inviteExpires:expires},{userId:"fixture-member",role:"member",state:"invited",displayName:"架空利用者",email:b,inviteExpires:expires}]});
   p.remove("P03G_ADMIN_EMAIL");p.remove("P03G_MEMBER_EMAIL");
  });
  const z=p03gServer_(d).initializeFixtures();if(!z.ok)throw Error("INITIALIZATION_FAILED");
  port.withLock(()=>{if(p.get("P03G_INIT")!=="STARTED"||p.get("P03G_HTTP_ENABLE")!==null||port.readHead()?.generation!==0)throw Error("UNSAFE_INITIALIZATION");p.set("P03G_HTTP_ENABLE","0");p.set("P03G_INIT","COMPLETE")});
  return {ok:true,code:"INITIALIZED_HTTP_DISABLED"};
 }catch{return {ok:false,code:"INITIALIZATION_STOPPED"}}
}
function p03gRequest_(d,e){
 const response=(code,requestId=null)=>JSON.stringify({apiVersion:1,requestId,ok:false,code});
 const p=d.properties;
 try{
  if(p.get("P03G_ENABLE")!=="SYNTHETIC_ONLY"||!p03gHttpEnabled_(p)||p.get("P03G_INIT")!=="COMPLETE")return response("DISABLED");
  if(!e||e.queryString||e.pathInfo||typeof e.postData?.type!=="string"||!/^text\/plain(?:;\s*charset=utf-8)?$/i.test(e.postData.type)||typeof e.postData.contents!=="string")return response("VALIDATION_ERROR");
  const body=e.postData.contents;
  const limit=d.binaryTransfer?34*1024*1024:524288;if(body.length>limit||body.length<=524288&&d.byteSize(body)>524288)return response("PAYLOAD_TOO_LARGE");
  return p03gServer_(d,{http:true}).handle(body);
 }catch{return response("MAINTENANCE")}
}
function p03gLiveDeps_(){
 const d=p03gGasDependencies_(),b64=b=>Utilities.base64EncodeWebSafe(b).replace(/=+$/,"");
 d.nowMs=()=>Date.now();
 d.storageQuota=()=>({used:DriveApp.getStorageUsed(),limit:DriveApp.getStorageLimit()});
 d.hashBytes=b=>Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,Array.from(new Int8Array(b.buffer,b.byteOffset,b.byteLength))).map(x=>(x&255).toString(16).padStart(2,"0")).join("");
 d.derive=(value,seed)=>b64(Utilities.computeHmacSha256Signature(value,seed,Utilities.Charset.UTF_8));
 d.fetch=(url,opts)=>UrlFetchApp.fetch(url,opts);
 d.decode=s=>Utilities.newBlob(Utilities.base64DecodeWebSafe(s+"=".repeat((4-s.length%4)%4))).getDataAsString("UTF-8");
 return d;
}
function p03gNotificationTick_(d){
 const p=d.properties;if(p.get("P03G_ENABLE")!=="SYNTHETIC_ONLY"||p.get("P03G_INIT")!=="COMPLETE"||!p03gHttpEnabled_(p))return {ok:false,code:"DISABLED"};
 try{return p03gServer_(d,{http:true}).runScheduledNotifications()}catch{return {ok:false,code:"MAINTENANCE"}}
}
// Configure a time-driven trigger for this owner-only function in Apps Script.
// No automatic trigger installation or push delivery in this candidate.
function runP03gNotifications(){const r=p03gNotificationTick_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
// Separate private archive, never the live data root. Owner supplies the root
// and enables the job only after a synthetic test. One step per invocation.
function p03gBackupConfigured_(d){
 const p=d.properties,id=p.get("P03G_BACKUP_ROOT_ID");
 return p.get("P03G_BACKUP_ENABLE")==="SYNTHETIC_ONLY"&&typeof id==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(id)&&id!==d.rootId;
}
function p03gReadBackupStatus_(p){
 const int=x=>Number.isSafeInteger(x)&&x>=0?x:null;
 let raw={};try{raw=JSON.parse(p.get("P03G_BACKUP_STATUS")||"{}")||{}}catch{}
 const last=raw.lastStep,step=last&&int(last.at)!==null&&/^[A-Z][A-Z0-9_]{1,70}$/.test(last.code||"")?{at:last.at,code:last.code,complete:last.complete===true,progress:int(last.progress),total:int(last.total),sourceGeneration:int(last.sourceGeneration),backupGeneration:int(last.backupGeneration)}:null;
 const queued=p.get("P03G_BACKUP_REQUEST_AT"),requestedAt=queued!==null&&/^\d{1,16}$/.test(queued)?int(Number(queued)):null;
 const history=Array.isArray(raw.history)?raw.history.filter(x=>x&&int(x.at)!==null&&int(x.backupGeneration)!==null&&int(x.sourceGeneration)!==null).slice(-12).map(x=>({at:x.at,backupGeneration:x.backupGeneration,sourceGeneration:x.sourceGeneration,originals:int(x.originals)})):[];
 const setting=p.get("P03G_BACKUP_SCHEDULE"),schedule=["off","daily","weekly","monthly"].includes(setting)?setting:"weekly";
 return {requestedAt,lastStep:step,lastCompleteAt:int(raw.lastCompleteAt),lastCompleteGeneration:int(raw.lastCompleteGeneration),lastCheckedAt:int(raw.lastCheckedAt),schedule,history};
}
// Called inside the already-authorized request lock. A request only records
// intent; it never runs a Drive backup synchronously or exposes root IDs.
// Only called under the live port's physical request lock. The archive adapter
// reuses that lock, verifies its own private root, and exposes read methods only.
function p03gRestoreRead_(d){
 const p=d.properties,archiveId=p.get("P03G_BACKUP_ROOT_ID"),port=createDrivePort({...d,rootId:archiveId,keyPrefix:"P03G_BACKUP_",expectedRootName:"NyanzManager-P03g-Backup-SYNTHETIC",filePrefix:"p03g-backup-",lock:{tryLock:()=>true,releaseLock:()=>{}}});
 const archivePort={withLock:port.withLock,readHead:port.readHead,readStageHead:port.readStageHead,getBlob:port.getBlob};
 return createP03gBackup_({mode:"SYNTHETIC_ONLY",sourceId:d.rootId,archiveId,archivePort,emptyArchive:()=>false,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,...p03gCapacityProfile_(p)});
}
function p03gBackupControl_(d,action,payload){
 const p=d.properties,configured=p03gBackupConfigured_(d);
 if(action==="purgeGuard"){
  if(!configured)return {ok:false,code:"BACKUP_NOT_CONFIGURED"};
  try{const b=p03gRestoreRead_(d),pending=b.captureInProgress();if(!pending.ok)return pending;if(pending.data)return {ok:false,code:"BACKUP_IN_PROGRESS"};const verified=b.verifyIndex();return verified.ok?{ok:true,code:"OK"}:{ok:false,code:"BACKUP_REQUIRED"}}catch{return {ok:false,code:"BACKUP_REQUIRED"}}
 }
 if(action==="auditStatus"){
  let v=null;try{v=JSON.parse(p.get("P03G_STORAGE_AUDIT")||"null")}catch{}
  const num=x=>Number.isSafeInteger(x)&&x>=0,categories=["current","staging","thumbnails","olderCandidates","other"];
  if(!v||!num(v.at)||!num(v.generation)||!num(v.stageGeneration)||typeof v.complete!=="boolean"||!(v.missingReferenced===null||num(v.missingReferenced))||!categories.every(k=>num(v.categories?.[k]?.count)&&num(v.categories[k].bytes)))return {ok:true,code:"OK",data:null};
  return {ok:true,code:"OK",data:{at:v.at,generation:v.generation,stageGeneration:v.stageGeneration,complete:v.complete,missingReferenced:v.missingReferenced,categories:Object.fromEntries(categories.map(k=>[k,{count:v.categories[k].count,bytes:v.categories[k].bytes}]))}};
 }
 if(["exportManifest","exportSnapshot","exportOriginal"].includes(action)){
  if(!configured)return {ok:false,code:"BACKUP_NOT_CONFIGURED"};
  try{const b=p03gRestoreRead_(d);return action==="exportManifest"?b.exportManifest():action==="exportSnapshot"?b.exportSnapshot(payload.generation,payload.offset):b.exportOriginal(payload.generation,payload.id,payload.offset)}catch{return {ok:false,code:"MAINTENANCE"}}
 }
 if(["restoreList","restorePreview","restorePlan"].includes(action)){
  if(!configured)return {ok:false,code:"BACKUP_NOT_CONFIGURED"};
  try{
   const backup=p03gRestoreRead_(d);
   if(action==="restoreList")return backup.restoreCatalogue({offset:payload.offset,limit:payload.limit,expectedGeneration:payload.generation});
   const preview=backup.restorePreview(payload.selection,payload.generation);
   if(!preview.ok||action==="restorePreview")return preview;
   // A saved plan is only a request. It never enables HTTP restore or selects a root.
   const plan={schema:1,backupGeneration:payload.generation,selection:payload.selection,requestedAt:d.nowMs()};
   const raw=JSON.stringify(plan);if(d.byteSize(raw)>8000)return {ok:false,code:"SIZE_LIMIT"};
   const prior=p.get("P03G_RESTORE_PLAN");if(prior!==null){const old=JSON.parse(prior);if(old.backupGeneration===plan.backupGeneration&&JSON.stringify(old.selection)===JSON.stringify(plan.selection))return {ok:true,code:"OK",data:{...preview.data,requestedAt:old.requestedAt}};return {ok:false,code:"RESTORE_PLAN_EXISTS"}}
   p.set("P03G_RESTORE_PLAN",raw);return {ok:true,code:"OK",data:{...preview.data,requestedAt:plan.requestedAt}};
  }catch{return {ok:false,code:"MAINTENANCE"}}
 }
 if(action==="schedule"){
  if(!configured)return {ok:false,code:"BACKUP_NOT_CONFIGURED"};
  if(!["off","daily","weekly","monthly"].includes(payload?.schedule))return {ok:false,code:"VALIDATION_ERROR"};
  p.set("P03G_BACKUP_SCHEDULE",payload.schedule);
 }else if(action==="request"){
  if(!configured)return {ok:false,code:"BACKUP_NOT_CONFIGURED"};
  if(p03gReadBackupStatus_(p).requestedAt===null)p.set("P03G_BACKUP_REQUEST_AT",String(d.nowMs()));
 }else if(action!=="status")return {ok:false,code:"VALIDATION_ERROR"};
 return {ok:true,code:"OK",data:{configured,...p03gReadBackupStatus_(p)}};
}
function p03gBackupStepInternal_(d){
 const p=d.properties,archiveId=p.get("P03G_BACKUP_ROOT_ID");
 if(p.get("P03G_ENABLE")!=="SYNTHETIC_ONLY"||p.get("P03G_INIT")!=="COMPLETE"||!p03gHttpEnabled_(p)||p.get("P03G_BACKUP_ENABLE")!=="SYNTHETIC_ONLY")return {ok:false,code:"DISABLED"};
 if(typeof archiveId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(archiveId)||archiveId===d.rootId)return {ok:false,code:"UNSAFE_ROOT"};
 try{
  const cfg={mode:"SYNTHETIC_ONLY",hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,...p03gCapacityProfile_(p)};
  const src=createP03gJournal_({...cfg,...p03gCapacityProfile_(p),backend:createDrivePort(d),compact:true,reuseParts:true,deferMedia:true});
  const archivePort=createDrivePort({...d,rootId:archiveId,keyPrefix:"P03G_BACKUP_",expectedRootName:"NyanzManager-P03g-Backup-SYNTHETIC",filePrefix:"p03g-backup-"});
  const backup=createP03gBackup_({...cfg,sourceId:d.rootId,archiveId,archivePort,emptyArchive:()=>d.drive.empty(archiveId),now:()=>new Date(d.nowMs()).toISOString()});
  const r=backup.captureStep(src);if(!r.ok)return r;const x=r.data;
  return {ok:true,code:"OK",data:{complete:x.complete,progress:x.progress??x.originals??0,total:x.total??x.originals??0,sourceGeneration:x.sourceGeneration??null,backupGeneration:x.backupGeneration??null}};
 }catch{return {ok:false,code:"MAINTENANCE"}}
}
function p03gBackupStep_(d){
 const started=d.nowMs(),r=p03gBackupStepInternal_(d),p=d.properties;
 // Capture already acquired and released its own locks. Record coarse status
 // in a separate lock; never overwrite a newer status with an older step.
 if(r.code!=="DISABLED"&&p03gBackupConfigured_(d)&&d.lock.tryLock(5000))try{
  const prior=p03gReadBackupStatus_(p),x=r.data||{},int=v=>Number.isSafeInteger(v)&&v>=0?v:null;
  if(!prior.lastStep||prior.lastStep.at<=started){
   const complete=r.ok&&x.complete===true,step={at:started,code:/^[A-Z][A-Z0-9_]{1,70}$/.test(r.code||"")?r.code:"MAINTENANCE",complete,progress:int(x.progress),total:int(x.total),sourceGeneration:int(x.sourceGeneration),backupGeneration:int(x.backupGeneration)};
   const changed=complete&&(prior.lastCompleteAt===null||prior.lastCompleteGeneration!==step.backupGeneration);
   const history=changed&&step.backupGeneration!==null&&step.sourceGeneration!==null?[...prior.history,{at:d.nowMs(),backupGeneration:step.backupGeneration,sourceGeneration:step.sourceGeneration,originals:step.total}].slice(-12):prior.history;
   p.set("P03G_BACKUP_STATUS",JSON.stringify({lastStep:step,lastCompleteAt:changed?d.nowMs():prior.lastCompleteAt,lastCompleteGeneration:changed?step.backupGeneration:prior.lastCompleteGeneration,lastCheckedAt:complete?d.nowMs():prior.lastCheckedAt,history}));
   if(complete&&prior.requestedAt!==null&&prior.requestedAt<=started)p.remove("P03G_BACKUP_REQUEST_AT");
  }
 }catch{}finally{d.lock.releaseLock()}
 return r;
}
function runP03gBackupStep(){const r=p03gBackupStep_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
// Restore only to a new isolated root, never into the running application.
function p03gRestoreStep_(d){
 const p=d.properties,archiveId=p.get("P03G_BACKUP_ROOT_ID"),destinationId=p.get("P03G_RESTORE_ROOT_ID");
 if(p.get("P03G_ENABLE")!=="SYNTHETIC_ONLY"||p.get("P03G_INIT")!=="COMPLETE"||p.get("P03G_HTTP_ENABLE")!=="0"||p.get("P03G_BACKUP_ENABLE")!=="SYNTHETIC_ONLY"||p.get("P03G_RESTORE_ENABLE")!=="SYNTHETIC_ONLY")return {ok:false,code:"DISABLED"};
 if(![d.rootId,archiveId,destinationId].every(x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x))||new Set([d.rootId,archiveId,destinationId]).size!==3)return {ok:false,code:"UNSAFE_ROOT"};
 try{
  const cfg={mode:"SYNTHETIC_ONLY",hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,...p03gCapacityProfile_(p)};
  const archivePort=createDrivePort({...d,rootId:archiveId,keyPrefix:"P03G_BACKUP_",expectedRootName:"NyanzManager-P03g-Backup-SYNTHETIC",filePrefix:"p03g-backup-"});
  const destinationPort=createDrivePort({...d,rootId:destinationId,keyPrefix:"P03G_RESTORE_",expectedRootName:"NyanzManager-P03g-Restore-SYNTHETIC",filePrefix:"p03g-restore-"});
  const dest=createP03gJournal_({...cfg,...p03gCapacityProfile_(p),backend:destinationPort,compact:true,reuseParts:true,deferMedia:true});
  const backup=createP03gBackup_({...cfg,sourceId:d.rootId,archiveId,archivePort,emptyArchive:()=>d.drive.empty(archiveId),now:()=>new Date(d.nowMs()).toISOString()});
  const raw=p.get("P03G_RESTORE_SELECTION"),queued=p.get("P03G_RESTORE_PLAN");
  if(raw!==null&&raw.length>8000||queued!==null&&queued.length>8000||raw!==null&&queued!==null)return {ok:false,code:"VALIDATION_ERROR"};
  let selection=raw===null?null:JSON.parse(raw),expectedBackupGeneration=null;
  if(raw!==null&&(!Array.isArray(selection)||!selection.length))return {ok:false,code:"VALIDATION_ERROR"};
  if(queued!==null){const q=JSON.parse(queued);if(!q||q.schema!==1||!Number.isSafeInteger(q.backupGeneration)||q.backupGeneration<0||!(q.selection===null||Array.isArray(q.selection)&&q.selection.length>0&&q.selection.length<=50&&q.selection.every(x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x))&&new Set(q.selection).size===q.selection.length))return {ok:false,code:"VALIDATION_ERROR"};selection=q.selection;expectedBackupGeneration=q.backupGeneration}
  const r=backup.restoreStep({destinationId,destinationJournal:dest,emptyDestination:()=>d.drive.empty(destinationId),selection,expectedBackupGeneration});if(!r.ok)return r;return {ok:true,code:"OK",data:{complete:r.data.complete,progress:r.data.progress,total:r.data.total}};
 }catch{return {ok:false,code:"MAINTENANCE"}}
}
function runP03gRestoreStep(){const r=p03gRestoreStep_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
// Owner-only bounded inventory. No file is moved or deleted.
function p03gStorageAudit_(d){
 const p=d.properties;if(p.get("P03G_ENABLE")!=="SYNTHETIC_ONLY"||p.get("P03G_INIT")!=="COMPLETE")return {ok:false,code:"DISABLED"};
 try{
  const port=createDrivePort(d),cfg={mode:"SYNTHETIC_ONLY",hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,...p03gCapacityProfile_(p)};
  return port.withLock(()=>{
   const backend={...port,withLock:fn=>fn()},journal=createP03gJournal_({...cfg,backend,compact:true,reuseParts:true,deferMedia:true});
   const current=journal.referenceInventory();if(!current.ok)return current;
   const staged=createP03gStage_({...cfg,port:backend}).open().referenceInventory(),listing=port.inventory(1000);
   if(!listing||!Array.isArray(listing.items)||typeof listing.complete!=="boolean")return {ok:false,code:"INTEGRITY_ERROR"};
   const live=new Map(current.data.refs.map(r=>[r.key,r])),pending=new Map(staged.refs.map(r=>[r.key,r])),seen=new Set(),present=new Set(),categories=Object.fromEntries(["current","staging","thumbnails","olderCandidates","other"].map(k=>[k,{count:0,bytes:0}]));
   for(const f of listing.items){
    if(!f||typeof f.id!=="string"||seen.has(f.id)||typeof f.name!=="string"||!Number.isSafeInteger(f.bytes)||f.bytes<0||typeof f.trashed!=="boolean")return {ok:false,code:"INTEGRITY_ERROR"};
    seen.add(f.id);if(f.trashed)continue;present.add(f.id);
    const ref=live.get(f.id)??pending.get(f.id);if(ref&&ref.bytes!==f.bytes)return {ok:false,code:"INTEGRITY_ERROR"};
    const kind=live.has(f.id)?"current":pending.has(f.id)?"staging":/^p03g-thumb-[a-f0-9]{64}\.json$/.test(f.name)?"thumbnails":/^p03g-[A-Za-z0-9_-]+\.json$/.test(f.name)?"olderCandidates":"other";
    categories[kind].count++;categories[kind].bytes+=f.bytes;
   }
   const missingReferenced=listing.complete?[...new Set([...live.keys(),...pending.keys()])].filter(id=>!present.has(id)).length:null;
   const result={at:d.nowMs(),generation:current.data.generation,stageGeneration:staged.generation,complete:listing.complete,missingReferenced,categories};
   p.set("P03G_STORAGE_AUDIT",JSON.stringify(result));return {ok:true,code:"OK",data:result};
  })
 }catch(e){return {ok:false,code:e.message==="NOT_IMPLEMENTED"?"NOT_IMPLEMENTED":"MAINTENANCE"}}
}
function runP03gStorageAudit(){const r=p03gStorageAudit_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
function p03gJson_(s){return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON)}
function doGet(){return p03gJson_(JSON.stringify({apiVersion:1,ok:false,code:"P03G_SYNTHETIC_ONLY"}))}
// No public timing endpoint. Fixed metrics only, temporary cache, successful operations only.
const P03G_TIMING_ACTIONS_=["session.challenge","session.login","session.logout","view.load","record.create","record.update","draft.save","draft.list","draft.submit","operation.status"];
const P03G_TIMING_SAVED_=["session.login","record.create","record.update"];
const P03G_TIMING_METRICS_=["properties.get","properties.set","properties.remove","drive.folder","drive.file","drive.createJson","drive.readText"];
function p03gTimingReport_(sample){
 if(!sample||!P03G_TIMING_SAVED_.includes(sample.action)||!Number.isSafeInteger(sample.durationMs)||sample.durationMs<0||sample.durationMs>3600000||!Number.isSafeInteger(sample.at)||sample.at<0||!sample.timing||typeof sample.timing!=="object")return null;
 const timing={};for(const k of P03G_TIMING_METRICS_){const m=sample.timing[k];if(m&&Number.isSafeInteger(m.count)&&m.count>=0&&m.count<=100000&&Number.isSafeInteger(m.ms)&&m.ms>=0&&m.ms<=3600000)timing[k]={count:m.count,ms:m.ms}}
 return {action:sample.action,durationMs:sample.durationMs,at:sample.at,timing};
}
function p03gSaveTiming_(cache,sample){
 try{const safe=p03gTimingReport_(sample);if(safe)cache.put("P03G_TIMING_"+safe.action,JSON.stringify(safe),21600)}catch{}
}
function p03gReadTiming_(cache){
 const reports=[];for(const action of P03G_TIMING_SAVED_){try{const r=p03gTimingReport_(JSON.parse(cache.get("P03G_TIMING_"+action)||"null"));if(r?.action===action)reports.push(r)}catch{}}
 return {ok:true,code:reports.length?"TIMING_AVAILABLE":"NO_TIMING",reports:reports.sort((a,b)=>b.at-a.at)};
}
// Owner runs this from Apps Script editor. Never routed from doPost.
function showP03gTiming(){const r=p03gReadTiming_(CacheService.getScriptCache());console.log(JSON.stringify(r));return r}
function doPost(e){
 const start=Date.now();let action="other",success=false;const timing={};
 try{const raw=e?.postData?.contents;if(typeof raw==="string"&&raw.length<=524288){const a=JSON.parse(raw)?.action;if(P03G_TIMING_ACTIONS_.includes(a))action=a}}catch{}
 try{
  const d=p03gLiveDeps_();
  for(const [group,keys] of [["properties",["get","set","remove"]],["drive",["folder","file","createJson","readText"]]])for(const key of keys){
   const fn=d[group][key],metric=group+"."+key;
   d[group][key]=(...args)=>{const t=Date.now(),m=timing[metric]||(timing[metric]={count:0,ms:0});m.count++;try{return fn(...args)}finally{m.ms+=Date.now()-t}};
  }
  const raw=p03gRequest_(d,e);if(P03G_TIMING_SAVED_.includes(action))success=JSON.parse(raw)?.ok===true;
  return p03gJson_(raw);
 }catch{return p03gJson_(JSON.stringify({apiVersion:1,requestId:null,ok:false,code:"MAINTENANCE"}))}finally{
  const at=Date.now(),sample={action,durationMs:at-start,at,timing};
  if(success){try{p03gSaveTiming_(CacheService.getScriptCache(),sample)}catch{}}
  console.log(JSON.stringify({...sample,measurementOverheadMs:Date.now()-at}));
 }
}
function initializeP03g(){const r=p03gInitialize_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
// Owner-only emergency stop. First disable HTTP under the same physical lock,
// then invalidate every challenge/session. Preserve all records and member bindings.
function p03gStop_(p,lock){
 if(!lock.tryLock(5000))return {ok:false,code:"BUSY"};
 try{
  p.set("P03G_HTTP_ENABLE","0");
  const raw=p.get("P03G_AUTH");if(raw){const s=JSON.parse(raw);if(!s||!Array.isArray(s.sessions)||!Array.isArray(s.challenges))throw Error("STATE");s.sessions=[];s.challenges=[];p.set("P03G_AUTH",JSON.stringify(s))}
  return {ok:true,code:"HTTP_DISABLED"};
 }catch{return {ok:false,code:"STOP_STATE_REVIEW_REQUIRED"}}finally{lock.releaseLock()}
}
function disableP03g(){const d=p03gGasDependencies_(),r=p03gStop_(d.properties,d.lock);console.log(JSON.stringify(r));return r}

