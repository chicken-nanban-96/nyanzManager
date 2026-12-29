// Generated isolated live candidate. Owner review and private-root initialization required.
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
   return ok({state,nonce,expiresAt:t+ttl,clientId:config.clientId,redirectUri:config.redirectUri})});
 }
 function validate(c,challenge,t){return plain(c)&&["accounts.google.com","https://accounts.google.com"].includes(c.iss)&&c.aud===config.clientId&&(c.azp===undefined||c.azp===config.clientId)&&Number.isSafeInteger(c.exp)&&c.exp>t&&Number.isSafeInteger(c.iat)&&c.iat<=t+60&&c.iat>=t-600&&c.exp>c.iat&&c.nonce===challenge.nonce&&typeof c.sub==="string"&&/^[A-Za-z0-9_-]{1,255}$/.test(c.sub)&&c.email_verified===true&&typeof c.email==="string"&&c.email.length<=254}
 function finish(p){
  if(!exact(p,["state","code","verifier"])||!opaque(p.state)||!opaque(p.verifier)||typeof p.code!=="string"||p.code.length<1||p.code.length>2048||/[\x00-\x20\x7f]/.test(p.code))return no("UNAUTHENTICATED");
  const reserved=env.tx(s=>{const t=env.now();clean(s,t);const i=s.challenges.findIndex(c=>env.equal(c.stateHash,env.hash(p.state)));if(i<0)return null;const c=s.challenges[i];if(!env.equal(c.codeChallenge,env.hash(p.verifier)))return null;s.challenges.splice(i,1);return c});
  if(!reserved)return no("AUTH_CHALLENGE");
  // Only this server-controlled fixed HTTPS token exchange may supply claims.
  // Never accept a browser-supplied ID token. No tokeninfo or fallback.
  let c;try{c=env.exchange(p.code,p.verifier)}catch(e){const reason=e?.message;return no(["AUTH_TOKEN_CLIENT","AUTH_TOKEN_GRANT","AUTH_TOKEN_HTTP","AUTH_TOKEN_RESPONSE","AUTH_JWKS_HTTP","AUTH_JWKS_KEY","AUTH_SIGNATURE","AUTH_TOKEN_FORMAT","AUTH_TOKEN_DECODE"].includes(reason)?reason:"AUTH_TOKEN_UNKNOWN")}
  return env.tx(s=>{const t=env.now();clean(s,t);if(reserved.expires<=t)return no("AUTH_CHALLENGE_EXPIRED");if(!validate(c,reserved,t))return no("AUTH_CLAIMS");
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
 if(!(exact(s,["schemaVersion","mode","domain","medical","notes","notifications"])||exact(s,["schemaVersion","mode","domain","medical","notes","notifications","drafts"]))||s.schemaVersion!==2||s.mode!=="LIVE_PRIVATE")throw Error("SCHEMA_MISMATCH");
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
 if(mode!=="LIVE_PRIVATE")throw Error("DISABLED");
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
  const parts={...m.viewBase,concernHistory:m.concernHistory},s={schemaVersion:2,mode:"LIVE_PRIVATE"};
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
  const parts={...m.viewBase,...m.archiveBase,concernHistory:m.concernHistory},s={schemaVersion:2,mode:"LIVE_PRIVATE"},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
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
   selectiveParts=m.parts;s={schemaVersion:2,mode:"LIVE_PRIVATE"};for(const k of Object.keys(groups))s[k]=selectBase(m,k,true);s.notifications=readSegments(m.parts.notifications);if(m.parts.drafts)s.drafts=readSegments(m.parts.drafts);mediaIndex=indexedMedia(m);
   if(JSON.stringify(readSegments(m.parts.concernHistory))!==JSON.stringify(concernHistory(s))||JSON.stringify(readSegments(m.parts.access))!==JSON.stringify(mediaAccess(s)))throw Error("INTEGRITY_ERROR");
  }else if(m?.schemaVersion===5){
   if(!exact(m,["schemaVersion","generation","snapshot","media","chunkBytes"])||m.generation!==h.generation)throw Error("INTEGRITY_ERROR");
   s=m.snapshot;
  }else if(m?.schemaVersion===6){
   if(!exact(m,["schemaVersion","generation","parts","mediaIndex","chunkBytes"])||m.generation!==h.generation||!(exact(m.parts,kinds)||exact(m.parts,[...kinds,"drafts"])))throw Error("INTEGRITY_ERROR");
   s={schemaVersion:2,mode:"LIVE_PRIVATE"};segmentedParts=m.parts;for(const k of Object.keys(m.parts))s[k]=readSegments(m.parts[k]);mediaIndex=readSegments(m.mediaIndex);
  }else{
   if(!exact(m,["schemaVersion","generation","parts","media","chunkBytes"])||![3,4].includes(m.schemaVersion)||m.generation!==h.generation||!(exact(m.parts,kinds)||exact(m.parts,[...kinds,"drafts"])))throw Error("INTEGRITY_ERROR");
   s={schemaVersion:2,mode:"LIVE_PRIVATE"};parts=m.parts;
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
 function readViewCurrent(){return locked(()=>{const cached=cachedFull();if(cached){const s={...cached.snapshot};for(const k of Object.keys(groups))s[k]={...s[k],history:k==="medical"?concernHistory(cached.snapshot):[],conflicts:[],[k==="domain"?"operations":"ops"]:{}};return ok(clone({generation:cached.generation,snapshot:s,media:cached.media}))}const {h,m}=manifestHead();if(m.schemaVersion===8)return ok({generation:h.generation,snapshot:readGraphView(m),media:indexedMedia(m).map(mediaMetadata)});if(m.schemaVersion!==7){const x=load(true);return ok({generation:x.generation,snapshot:x.snapshot,media:x.media})}const s={schemaVersion:2,mode:"LIVE_PRIVATE"};for(const k of Object.keys(groups))s[k]=selectBase(m,k,false);s.notifications=readSegments(m.parts.notifications);if(m.parts.drafts)s.drafts=readSegments(m.parts.drafts);return ok({generation:h.generation,snapshot:s,media:indexedMedia(m).map(mediaMetadata)})})}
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
 if(mode!=="LIVE_PRIVATE"||typeof withRequestLock!=="function")throw Error("DISABLED");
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
 if(mode!=="LIVE_PRIVATE"||!port||[hash,byteSize,detectMedia,port.readStageHead,port.writeStageHead].some(f=>typeof f!=="function"))fail("DISABLED");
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
 return {mode:"LIVE_PRIVATE",save,link,unlink,createFromPlan,trashChange,moveRecord,appendConcern,editConcernEntry,useBenefits,list,remaining,calendar,search,text,statuses,snapshot:()=>clone(state),failNext:()=>{fault=true}};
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
 return {mode:"LIVE_PRIVATE",save,trashChange,list,removeFolder,mergeTags,duplicate,settings,changeSettings,mark,moveFavorite,moveRecord,removeTag,removeTemplate,tagAssignment,setRecordTags,query,rememberSearch,text,snapshot:()=>clone(state),failNext:()=>{fault=true}};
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
 function snapshot(){return {schemaVersion:2,mode:"LIVE_PRIVATE",domain:domain.snapshot(),medical:medical.snapshot(),notes:notes.snapshot(),notifications:notifications.snapshot()}}
 return {mode:"LIVE_PRIVATE",snapshot,list,get,save,recordTags,tagAssignment,setRecordTags,catAppearance,relationKinds,relations,link,unlink,compatible,planStatus,createFromPlan,visitFromAppointment,concernParts,concernExcerpt,historyFor,folderImpact,tagImpact,removeFolder,mergeTags,partialPlans,exportCalendar,notificationPreview,allRecords,catMaterials,archiveHistory,trash,trashTypes,trashChange,remaining:id=>medical.remaining(id),benefitUses:id=>medical.list("benefitUse").filter(x=>x.membershipId===id),appendConcern:(r,body,occurredAt,operationId)=>medical.appendConcern(A,{id:r.id,revision:r.revision,body,occurredAt,operationId}),editConcernEntry:(r,entryId,body,occurredAt,operationId)=>medical.editConcernEntry(A,{id:r.id,revision:r.revision,entryId,body,occurredAt,operationId}),useBenefits:(r,benefitIds,usedDate,memo,operationId,expectedRevision=null)=>medical.useBenefits(A,{membershipId:r.id,benefitIds,usedDate,memo,operationId,expectedRevision}),names,visible,ids,date,title,text,body,matches,filterRecords,medicalList,search,calendar,calendarPartial,settings,publicProfile,mark,setMark,updateSettings,latest:id=>domain.latest(id),notifications,actor:A,otherActor:B,noteQuery,rememberSearch,saveSearch,removeSearch,moveFavorite,moveRecord,removeTag,removeTemplate,duplicateNote,folderName};
}
function createDemoData({uuid=()=>crypto.randomUUID(),now,initialState=null,actor="fixture-admin",mediaLookup=null,recordCounts=null}={}){if(initialState&&(initialState.schemaVersion!==2||initialState.mode!=="LIVE_PRIVATE"))throw Error("SCHEMA_MISMATCH");return createAppData({createP03,seedP03,createMedical,seedMedical,createNotes,createNotifications,calendarIcs,uuid,now,initialState,actor,recordCounts,richCodec:mediaLookup?createRichCodec(mediaLookup):defaultRichCodec})}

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
const authActions=["session.challenge","session.login","session.me","session.logout","admin.members"];
const anonymous=["session.challenge","session.login"];
const volatileMedia=["media.begin","media.chunk","media.finish","media.discard","media.upload"];
const inlineActions=["session.login","record.create","record.update","settings.update","trash.delete","trash.restore","trash.purge","relation.link","relation.unlink","tags.set","tags.merge","tags.remove","settings.mark","folder.remove","template.remove","concern.append","concern.editEntry","benefit.use","plan.createRecord","appointment.createVisit","notification.settings.update","notification.settings.reset","notification.mark","notification.markAll","draft.save","draft.remove","draft.submit","note.duplicate","record.move","settings.moveFavorite","settings.rememberSearch","cat.appearance"];
function createSyntheticServer({mode,port,hash,hashBytes,byteSize,authEnv,uuid,now=()=>Date.now(),allowVolatileMedia=false,authPolicy="FIXTURE",reuseParts=false,compact=false,deferMedia=false,cacheAuth=false,cacheHead=false,maxCommittedBytes=24*1024*1024,maxCommittedCount=100,maxOriginalBytes=12*1024*1024,storageQuota=null,deltaViews=false,backupControl=null,binaryTransfer=null,stagePortFactory=null,recordOriented=false,journalPort=null,journalFactory=createSnapshotJournal,largeMediaFactory=null,maxStageBytes=24*1024*1024}){
 if(mode!=="LIVE_PRIVATE"||!["FIXTURE","GOOGLE_BOUND"].includes(authPolicy)||!port||!authEnv||[hash,hashBytes,byteSize,uuid,now,authEnv.hash,authEnv.equal].some(f=>typeof f!=="function"))throw Error("DISABLED");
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
 if(mode!=="LIVE_PRIVATE"||!id(sourceId)||!id(archiveId)||sourceId===archiveId||!archivePort||[emptyArchive,hash,hashBytes,byteSize,detectMedia,now].some(f=>typeof f!=="function"))fail("DISABLED");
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
  const s={schemaVersion:2,mode:"LIVE_PRIVATE"};for(const k of keys){const p=readLarge(m.parts[k]);if(!exact(p,["kind","state"])||p.kind!==k)fail("INTEGRITY_ERROR");s[k]=p.state}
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
function createDrivePort({properties,drive,lock,uuid,byteSize,ownerEmail,rootId,mode,keyPrefix="P03L_",expectedRootName="NyanzManager-P03l-LIVE",filePrefix="p03l-",fastGuard=false,reuseCreatedMeta=false,nativeOriginals=false,lazyDriveRoot=false,reuseVerifiedOriginalMeta=false,allowOriginalReaders=null}){
 if(!/^[A-Z][A-Z0-9_]{2,50}_$/.test(keyPrefix)||!/^NyanzManager-[A-Za-z0-9-]+-LIVE$/.test(expectedRootName)||!/^p[a-z0-9-]+-$/.test(filePrefix))throw Error("INVALID_CONFIG");
 const KEY=Object.fromEntries(Object.entries({enable:"ENABLE",root:"ROOT_ID",head:"HEAD",auth:"AUTH",initialized:"INITIALIZED",stage:"STAGE_HEAD",stageInitialized:"STAGE_INITIALIZED"}).map(([k,v])=>[k,keyPrefix+v]));
 const validId=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
 const guard=()=>{if(mode!=="LIVE_PRIVATE"||properties.get(KEY.enable)!=="LIVE_PRIVATE"||properties.get(KEY.root)!==rootId||!validId(rootId)||typeof ownerEmail!=="string"||!ownerEmail)throw Error("DISABLED")};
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
 return {properties:props,ownerEmail,rootId:p.getProperty("P03L_ROOT_ID"),mode:p.getProperty("P03L_ENABLE"),lock:LockService.getScriptLock(),uuid:()=>Utilities.getUuid(),byteSize,hash:hex,sessionHash,now:()=>Math.floor(Date.now()/1000),drive:{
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
const P03L_REDIRECT_="https://chicken-nanban-96.github.io/nyanzManager-test/connected/live/";
const P03L_KEYS_=["INIT","AUTH","HEAD","INITIALIZED","STAGE_HEAD","STAGE_INITIALIZED"];
// Legacy enabled value remains readable during upgrade; any other value fails closed.
function p03gHttpEnabled_(p){return p.get("P03L_HTTP_ENABLE")==="LIVE_PRIVATE"}
function p03gConfig_(p){
 const clientId=p.get("P03L_CLIENT_ID"),clientSecret=p.get("P03L_CLIENT_SECRET"),seed=p.get("P03L_SEED");
 if(!/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId||"")||typeof clientSecret!=="string"||clientSecret.length<12||clientSecret.length>512||!/^[-_A-Za-z0-9]{43}$/.test(seed||""))throw Error("NOT_CONFIGURED");
 return {clientId,clientSecret,seed,redirectUri:P03L_REDIRECT_};
}
function p03gCapacityProfile_(p){
 const value=p.get("P03L_CAPACITY_PROFILE");
 if(value===null||value==="legacy")return {maxCommittedBytes:24*1024*1024,maxCommittedCount:100,maxOriginalBytes:12*1024*1024};
 if(value==="large_trial")return {maxCommittedBytes:2*1024**3,maxCommittedCount:10000,maxOriginalBytes:24*1024*1024};
 throw Error("INVALID_CAPACITY_PROFILE");
}
function p03gServer_(d,{http=false}={}){
 if(nfRoute_(d))return nfServer_(d,{http});
 const p=d.properties,config=p03gConfig_(p),original=createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true});
 const port={...original,withLock:fn=>original.withLock(()=>{
  if(!nfLegacyAllowed_(d)||http&&(!p03gHttpEnabled_(p)||p.get("P03L_INIT")!=="COMPLETE"))throw Error("DISABLED");
  return fn();
 })};
 return createP03gServer_({mode:"LIVE_PRIVATE",authPolicy:"GOOGLE_BOUND",reuseParts:true,compact:true,deferMedia:true,cacheAuth:true,cacheHead:true,deltaViews:true,recordOriented:p.get("P03L_RECORD_FORMAT")==="8",...p03gCapacityProfile_(p),storageQuota:d.storageQuota,binaryTransfer:d.binaryTransfer??null,backupControl:(action,payload)=>p03gBackupControl_(d,action,payload),port,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,uuid:d.uuid,now:d.nowMs,authEnv:{config,hash:d.sessionHash,equal:(a,b)=>{if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0},derive:x=>d.derive(x,config.seed),exchange:(code,verifier)=>liveVerifiedExchange_(d,config,code,verifier)}});
}
function p03gInitialize_(d){return {ok:false,code:"FIXTURE_INITIALIZATION_DISABLED"}}
function p03gRequest_(d,e){
 const response=(code,requestId=null)=>JSON.stringify({apiVersion:1,requestId,ok:false,code});
 const p=d.properties;
 try{
  if(p.get("P03L_ENABLE")!=="LIVE_PRIVATE"||!p03gHttpEnabled_(p)||p.get("P03L_INIT")!=="COMPLETE")return response("DISABLED");
  if(!e||e.queryString||e.pathInfo||typeof e.postData?.type!=="string"||!/^text\/plain(?:;\s*charset=utf-8)?$/i.test(e.postData.type)||typeof e.postData.contents!=="string")return response("VALIDATION_ERROR");
  const body=e.postData.contents;
  const limit=d.binaryTransfer?34*1024*1024:524288;if(body.length>limit||body.length<=524288&&d.byteSize(body)>524288)return response("PAYLOAD_TOO_LARGE");
  return p03gServer_(d,{http:true}).handle(body);
 }catch{return response("MAINTENANCE")}
}
function p03gLiveDeps_(){
 const d=p03gGasDependencies_(),b64=b=>Utilities.base64EncodeWebSafe(b).replace(/=+$/,"");
 d.nowMs=()=>Date.now();d.nativeOriginals=true;d.binaryTransfer={decode:s=>new Uint8Array(Utilities.base64Decode(s)),encode:b=>Utilities.base64Encode(Array.from(new Int8Array(b.buffer,b.byteOffset,b.byteLength)))};
 d.storageQuota=()=>({used:DriveApp.getStorageUsed(),limit:DriveApp.getStorageLimit()});
 d.hashBytes=b=>Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,Array.from(new Int8Array(b.buffer,b.byteOffset,b.byteLength))).map(x=>(x&255).toString(16).padStart(2,"0")).join("");
 d.derive=(value,seed)=>b64(Utilities.computeHmacSha256Signature(value,seed,Utilities.Charset.UTF_8));
 d.fetch=(url,opts)=>UrlFetchApp.fetch(url,opts);
 d.decode=s=>Utilities.newBlob(Utilities.base64DecodeWebSafe(s+"=".repeat((4-s.length%4)%4))).getDataAsString("UTF-8");
 return d;
}
function p03gNotificationTick_(d){
 if(nfRoute_(d))return nfNotificationTick_(d);
 const p=d.properties;if(p.get("P03L_ENABLE")!=="LIVE_PRIVATE"||p.get("P03L_INIT")!=="COMPLETE"||!p03gHttpEnabled_(p))return {ok:false,code:"DISABLED"};
 try{return p03gServer_(d,{http:true}).runScheduledNotifications()}catch{return {ok:false,code:"MAINTENANCE"}}
}
// Configure a time-driven trigger for this owner-only function in Apps Script.
// No automatic trigger installation or push delivery in this candidate.
function runP03gNotifications(){const r=p03gNotificationTick_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
// Separate private archive, never the live data root. Owner supplies the root
// and enables the job only after a synthetic test. One step per invocation.
function p03gBackupConfigured_(d){
 const p=d.properties,id=p.get("P03L_BACKUP_ROOT_ID");
 return p.get("P03L_BACKUP_ENABLE")==="LIVE_PRIVATE"&&typeof id==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(id)&&id!==d.rootId;
}
function p03gReadBackupStatus_(p){
 const int=x=>Number.isSafeInteger(x)&&x>=0?x:null;
 let raw={};try{raw=JSON.parse(p.get("P03L_BACKUP_STATUS")||"{}")||{}}catch{}
 const last=raw.lastStep,step=last&&int(last.at)!==null&&/^[A-Z][A-Z0-9_]{1,70}$/.test(last.code||"")?{at:last.at,code:last.code,complete:last.complete===true,progress:int(last.progress),total:int(last.total),sourceGeneration:int(last.sourceGeneration),backupGeneration:int(last.backupGeneration)}:null;
 const queued=p.get("P03L_BACKUP_REQUEST_AT"),requestedAt=queued!==null&&/^\d{1,16}$/.test(queued)?int(Number(queued)):null;
 const history=Array.isArray(raw.history)?raw.history.filter(x=>x&&int(x.at)!==null&&int(x.backupGeneration)!==null&&int(x.sourceGeneration)!==null).slice(-12).map(x=>({at:x.at,backupGeneration:x.backupGeneration,sourceGeneration:x.sourceGeneration,originals:int(x.originals)})):[];
 const setting=p.get("P03L_BACKUP_SCHEDULE"),schedule=["off","daily","weekly","monthly"].includes(setting)?setting:"weekly";
 return {requestedAt,lastStep:step,lastCompleteAt:int(raw.lastCompleteAt),lastCompleteGeneration:int(raw.lastCompleteGeneration),lastCheckedAt:int(raw.lastCheckedAt),schedule,history};
}
// Called inside the already-authorized request lock. A request only records
// intent; it never runs a Drive backup synchronously or exposes root IDs.
// Only called under the live port's physical request lock. The archive adapter
// reuses that lock, verifies its own private root, and exposes read methods only.
function p03gRestoreRead_(d){
 const p=d.properties,archiveId=p.get("P03L_BACKUP_ROOT_ID"),port=createDrivePort({...d,rootId:archiveId,keyPrefix:"P03L_BACKUP_",expectedRootName:"NyanzManager-P03l-Backup-LIVE",filePrefix:"p03l-backup-",lock:{tryLock:()=>true,releaseLock:()=>{}}});
 const archivePort={withLock:port.withLock,readHead:port.readHead,readStageHead:port.readStageHead,getBlob:port.getBlob};
 return createP03gBackup_({mode:"LIVE_PRIVATE",sourceId:d.rootId,archiveId,archivePort,emptyArchive:()=>false,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,...p03gCapacityProfile_(p)});
}
function p03gBackupControl_(d,action,payload){
 const p=d.properties,configured=p03gBackupConfigured_(d);
 if(action==="purgeGuard"){
  if(!configured)return {ok:false,code:"BACKUP_NOT_CONFIGURED"};
  try{const b=p03gRestoreRead_(d),pending=b.captureInProgress();if(!pending.ok)return pending;if(pending.data)return {ok:false,code:"BACKUP_IN_PROGRESS"};const verified=b.verifyIndex();return verified.ok?{ok:true,code:"OK"}:{ok:false,code:"BACKUP_REQUIRED"}}catch{return {ok:false,code:"BACKUP_REQUIRED"}}
 }
 if(action==="auditStatus"){
  let v=null;try{v=JSON.parse(p.get("P03L_STORAGE_AUDIT")||"null")}catch{}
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
   const prior=p.get("P03L_RESTORE_PLAN");if(prior!==null){const old=JSON.parse(prior);if(old.backupGeneration===plan.backupGeneration&&JSON.stringify(old.selection)===JSON.stringify(plan.selection))return {ok:true,code:"OK",data:{...preview.data,requestedAt:old.requestedAt}};return {ok:false,code:"RESTORE_PLAN_EXISTS"}}
   p.set("P03L_RESTORE_PLAN",raw);return {ok:true,code:"OK",data:{...preview.data,requestedAt:plan.requestedAt}};
  }catch{return {ok:false,code:"MAINTENANCE"}}
 }
 if(action==="schedule"){
  if(!configured)return {ok:false,code:"BACKUP_NOT_CONFIGURED"};
  if(!["off","daily","weekly","monthly"].includes(payload?.schedule))return {ok:false,code:"VALIDATION_ERROR"};
  p.set("P03L_BACKUP_SCHEDULE",payload.schedule);
 }else if(action==="request"){
  if(!configured)return {ok:false,code:"BACKUP_NOT_CONFIGURED"};
  if(p03gReadBackupStatus_(p).requestedAt===null)p.set("P03L_BACKUP_REQUEST_AT",String(d.nowMs()));
 }else if(action!=="status")return {ok:false,code:"VALIDATION_ERROR"};
 return {ok:true,code:"OK",data:{configured,...p03gReadBackupStatus_(p),fresh:liveFreshBackupStatus_(d),thumbnailWarmup:liveThumbnailStatus_(d)}};
}
function p03gBackupStepInternal_(d){
 const p=d.properties,archiveId=p.get("P03L_BACKUP_ROOT_ID");if(p.get("P03L_LEGACY_BACKUP_PAUSED")==="YES")return {ok:false,code:"BACKUP_PAUSED"};
 if(p.get("P03L_ENABLE")!=="LIVE_PRIVATE"||p.get("P03L_INIT")!=="COMPLETE"||!p03gHttpEnabled_(p)||p.get("P03L_BACKUP_ENABLE")!=="LIVE_PRIVATE")return {ok:false,code:"DISABLED"};
 if(typeof archiveId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(archiveId)||archiveId===d.rootId)return {ok:false,code:"UNSAFE_ROOT"};
 try{
  const cfg={mode:"LIVE_PRIVATE",hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,...p03gCapacityProfile_(p)};
  const src=createP03gJournal_({...cfg,...p03gCapacityProfile_(p),backend:createDrivePort(d),compact:true,reuseParts:true,deferMedia:true});
  const archivePort=createDrivePort({...d,rootId:archiveId,keyPrefix:"P03L_BACKUP_",expectedRootName:"NyanzManager-P03l-Backup-LIVE",filePrefix:"p03l-backup-"});
  const backup=createP03gBackup_({...cfg,sourceId:d.rootId,archiveId,archivePort,emptyArchive:()=>d.drive.empty(archiveId),now:()=>new Date(d.nowMs()).toISOString()});
  const r=backup.captureStep(src);if(!r.ok)return r;const x=r.data;
  return {ok:true,code:"OK",data:{complete:x.complete,progress:x.progress??x.originals??0,total:x.total??x.originals??0,sourceGeneration:x.sourceGeneration??null,backupGeneration:x.backupGeneration??null}};
 }catch{return {ok:false,code:"MAINTENANCE"}}
}
function p03gBackupStep_(d){
 if(d.properties.get(NYANZ_FS_LIVE_BACKEND_)==="NATIVE")return nfBackupTick_(d);if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};
 const started=d.nowMs(),r=p03gBackupStepInternal_(d),p=d.properties;
 // Capture already acquired and released its own locks. Record coarse status
 // in a separate lock; never overwrite a newer status with an older step.
 if(r.code!=="DISABLED"&&p03gBackupConfigured_(d)&&d.lock.tryLock(5000))try{
  const prior=p03gReadBackupStatus_(p),x=r.data||{},int=v=>Number.isSafeInteger(v)&&v>=0?v:null;
  if(!prior.lastStep||prior.lastStep.at<=started){
   const complete=r.ok&&x.complete===true,step={at:started,code:/^[A-Z][A-Z0-9_]{1,70}$/.test(r.code||"")?r.code:"MAINTENANCE",complete,progress:int(x.progress),total:int(x.total),sourceGeneration:int(x.sourceGeneration),backupGeneration:int(x.backupGeneration)};
   const changed=complete&&(prior.lastCompleteAt===null||prior.lastCompleteGeneration!==step.backupGeneration);
   const history=changed&&step.backupGeneration!==null&&step.sourceGeneration!==null?[...prior.history,{at:d.nowMs(),backupGeneration:step.backupGeneration,sourceGeneration:step.sourceGeneration,originals:step.total}].slice(-12):prior.history;
   p.set("P03L_BACKUP_STATUS",JSON.stringify({lastStep:step,lastCompleteAt:changed?d.nowMs():prior.lastCompleteAt,lastCompleteGeneration:changed?step.backupGeneration:prior.lastCompleteGeneration,lastCheckedAt:complete?d.nowMs():prior.lastCheckedAt,history}));
   if(complete&&prior.requestedAt!==null&&prior.requestedAt<=started)p.remove("P03L_BACKUP_REQUEST_AT");
  }
 }catch{}finally{d.lock.releaseLock()}
 return r;
}
function runP03gBackupStep(){const r=p03gBackupStep_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
// Restore only to a new isolated root, never into the running application.
function p03gRestoreStep_(d){if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};
 const p=d.properties,archiveId=p.get("P03L_BACKUP_ROOT_ID"),destinationId=p.get("P03L_RESTORE_ROOT_ID");
 if(p.get("P03L_ENABLE")!=="LIVE_PRIVATE"||p.get("P03L_INIT")!=="COMPLETE"||p.get("P03L_HTTP_ENABLE")!=="0"||p.get("P03L_BACKUP_ENABLE")!=="LIVE_PRIVATE"||p.get("P03L_RESTORE_ENABLE")!=="LIVE_PRIVATE")return {ok:false,code:"DISABLED"};
 if(![d.rootId,archiveId,destinationId].every(x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x))||new Set([d.rootId,archiveId,destinationId]).size!==3)return {ok:false,code:"UNSAFE_ROOT"};
 try{
  const cfg={mode:"LIVE_PRIVATE",hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,...p03gCapacityProfile_(p)};
  const archivePort=createDrivePort({...d,rootId:archiveId,keyPrefix:"P03L_BACKUP_",expectedRootName:"NyanzManager-P03l-Backup-LIVE",filePrefix:"p03l-backup-"});
  const destinationPort=createDrivePort({...d,rootId:destinationId,keyPrefix:"P03L_RESTORE_",expectedRootName:"NyanzManager-P03l-Restore-LIVE",filePrefix:"p03l-restore-"});
  const dest=createP03gJournal_({...cfg,...p03gCapacityProfile_(p),backend:destinationPort,compact:true,reuseParts:true,deferMedia:true});
  const backup=createP03gBackup_({...cfg,sourceId:d.rootId,archiveId,archivePort,emptyArchive:()=>d.drive.empty(archiveId),now:()=>new Date(d.nowMs()).toISOString()});
  const raw=p.get("P03L_RESTORE_SELECTION"),queued=p.get("P03L_RESTORE_PLAN");
  if(raw!==null&&raw.length>8000||queued!==null&&queued.length>8000||raw!==null&&queued!==null)return {ok:false,code:"VALIDATION_ERROR"};
  let selection=raw===null?null:JSON.parse(raw),expectedBackupGeneration=null;
  if(raw!==null&&(!Array.isArray(selection)||!selection.length))return {ok:false,code:"VALIDATION_ERROR"};
  if(queued!==null){const q=JSON.parse(queued);if(!q||q.schema!==1||!Number.isSafeInteger(q.backupGeneration)||q.backupGeneration<0||!(q.selection===null||Array.isArray(q.selection)&&q.selection.length>0&&q.selection.length<=50&&q.selection.every(x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x))&&new Set(q.selection).size===q.selection.length))return {ok:false,code:"VALIDATION_ERROR"};selection=q.selection;expectedBackupGeneration=q.backupGeneration}
  const r=backup.restoreStep({destinationId,destinationJournal:dest,emptyDestination:()=>d.drive.empty(destinationId),selection,expectedBackupGeneration});if(!r.ok)return r;return {ok:true,code:"OK",data:{complete:r.data.complete,progress:r.data.progress,total:r.data.total}};
 }catch{return {ok:false,code:"MAINTENANCE"}}
}
function runP03gRestoreStep(){const r=p03gRestoreStep_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
// Owner-only bounded inventory. No file is moved or deleted.
function p03gStorageAudit_(d){if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};
 const p=d.properties;if(p.get("P03L_ENABLE")!=="LIVE_PRIVATE"||p.get("P03L_INIT")!=="COMPLETE")return {ok:false,code:"DISABLED"};
 try{
  const port=createDrivePort(d),cfg={mode:"LIVE_PRIVATE",hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,...p03gCapacityProfile_(p)};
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
    const kind=live.has(f.id)?"current":pending.has(f.id)?"staging":/^p03l-thumb-[a-f0-9]{64}\.json$/.test(f.name)?"thumbnails":/^p03l-[A-Za-z0-9_-]+\.json$/.test(f.name)?"olderCandidates":"other";
    categories[kind].count++;categories[kind].bytes+=f.bytes;
   }
   const missingReferenced=listing.complete?[...new Set([...live.keys(),...pending.keys()])].filter(id=>!present.has(id)).length:null;
   const result={at:d.nowMs(),generation:current.data.generation,stageGeneration:staged.generation,complete:listing.complete,missingReferenced,categories};
   p.set("P03L_STORAGE_AUDIT",JSON.stringify(result));return {ok:true,code:"OK",data:result};
  })
 }catch(e){return {ok:false,code:e.message==="NOT_IMPLEMENTED"?"NOT_IMPLEMENTED":"MAINTENANCE"}}
}
function runP03gStorageAudit(){const r=p03gStorageAudit_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
function p03gJson_(s){return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON)}
function doGet(){return p03gJson_(JSON.stringify({apiVersion:1,ok:false,code:"P03L_SYNTHETIC_ONLY"}))}
// No public timing endpoint. Fixed metrics only, temporary cache, successful operations only.
const P03L_TIMING_ACTIONS_=["session.challenge","session.login","session.logout","view.load","record.create","record.update","draft.save","draft.list","draft.submit","operation.status"];
const P03L_TIMING_SAVED_=["session.login","record.create","record.update"];
const P03L_TIMING_METRICS_=["properties.get","properties.set","properties.remove","drive.folder","drive.file","drive.createJson","drive.readText"];
function p03gTimingReport_(sample){
 if(!sample||!P03L_TIMING_SAVED_.includes(sample.action)||!Number.isSafeInteger(sample.durationMs)||sample.durationMs<0||sample.durationMs>3600000||!Number.isSafeInteger(sample.at)||sample.at<0||!sample.timing||typeof sample.timing!=="object")return null;
 const timing={};for(const k of P03L_TIMING_METRICS_){const m=sample.timing[k];if(m&&Number.isSafeInteger(m.count)&&m.count>=0&&m.count<=100000&&Number.isSafeInteger(m.ms)&&m.ms>=0&&m.ms<=3600000)timing[k]={count:m.count,ms:m.ms}}
 return {action:sample.action,durationMs:sample.durationMs,at:sample.at,timing};
}
function p03gSaveTiming_(cache,sample){
 try{const safe=p03gTimingReport_(sample);if(safe)cache.put("P03L_TIMING_"+safe.action,JSON.stringify(safe),21600)}catch{}
}
function p03gReadTiming_(cache){
 const reports=[];for(const action of P03L_TIMING_SAVED_){try{const r=p03gTimingReport_(JSON.parse(cache.get("P03L_TIMING_"+action)||"null"));if(r?.action===action)reports.push(r)}catch{}}
 return {ok:true,code:reports.length?"TIMING_AVAILABLE":"NO_TIMING",reports:reports.sort((a,b)=>b.at-a.at)};
}
// Owner runs this from Apps Script editor. Never routed from doPost.
function showP03gTiming(){const r=p03gReadTiming_(CacheService.getScriptCache());console.log(JSON.stringify(r));return r}
function doPost(e){
 const start=Date.now();let action="other",success=false;const timing={};
 try{const raw=e?.postData?.contents;if(typeof raw==="string"&&raw.length<=524288){const a=JSON.parse(raw)?.action;if(P03L_TIMING_ACTIONS_.includes(a))action=a}}catch{}
 try{
  const d=p03gLiveDeps_();
  for(const [group,keys] of [["properties",["get","set","remove"]],["drive",["folder","file","createJson","readText"]]])for(const key of keys){
   const fn=d[group][key],metric=group+"."+key;
   d[group][key]=(...args)=>{const t=Date.now(),m=timing[metric]||(timing[metric]={count:0,ms:0});m.count++;try{return fn(...args)}finally{m.ms+=Date.now()-t}};
  }
  const raw=p03gRequest_(d,e);if(P03L_TIMING_SAVED_.includes(action))success=JSON.parse(raw)?.ok===true;
  return p03gJson_(raw);
 }catch{return p03gJson_(JSON.stringify({apiVersion:1,requestId:null,ok:false,code:"MAINTENANCE"}))}finally{
  const at=Date.now(),sample={action,durationMs:at-start,at,timing};
  if(success){try{p03gSaveTiming_(CacheService.getScriptCache(),sample)}catch{}}
  console.log(JSON.stringify({...sample,measurementOverheadMs:Date.now()-at}));
 }
}
function initializeFixtureDisabled_(){const r=p03gInitialize_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
// Owner-only emergency stop. First disable HTTP under the same physical lock,
// then invalidate every challenge/session. Preserve all records and member bindings.
function p03gStop_(p,lock){
 if(!lock.tryLock(5000))return {ok:false,code:"BUSY"};
 try{
  p.set("P03L_HTTP_ENABLE","0");
  const raw=p.get("P03L_AUTH");if(raw){const s=JSON.parse(raw);if(!s||!Array.isArray(s.sessions)||!Array.isArray(s.challenges))throw Error("STATE");s.sessions=[];s.challenges=[];p.set("P03L_AUTH",JSON.stringify(s))}
  return {ok:true,code:"HTTP_DISABLED"};
 }catch{return {ok:false,code:"STOP_STATE_REVIEW_REQUIRED"}}finally{lock.releaseLock()}
}
function disableP03g(){const d=p03gGasDependencies_(),r=p03gStop_(d.properties,d.lock);console.log(JSON.stringify(r));return r}


// Verify RS256 signatures against Google's fixed HTTPS JWKS endpoint.
// The existing OAuth flow separately validates claims, PKCE, nonce and invitations.
function liveDecodeBytes_(s){
 if(typeof s!=="string"||!s||!/^[A-Za-z0-9_-]+$/.test(s)||s.length%4===1)throw Error("TOKEN_FORMAT");
 const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_",out=[];let b=0,k=0;
 for(const c of s){b=(b<<6)|alphabet.indexOf(c);k+=6;if(k>=8){k-=8;out.push((b>>>k)&255)}}
 if(k&&(b&((1<<k)-1)))throw Error("TOKEN_FORMAT");return new Uint8Array(out);
}
// GAS V8 does not reliably accept BigInt syntax. Use exact base-65536 limbs.
// RSA's public exponent is fixed to 65537; all values here are public.
function liveRsa65537Hex_(sig,modulus){
 const width=Math.ceil(modulus.length/2);
 const limbs=bytes=>{const a=new Uint32Array(width);for(let i=0;i<bytes.length;i++)a[i>>>1]|=bytes[bytes.length-1-i]<<((i&1)*8);return a};
 const n=limbs(modulus),x=limbs(sig);
 function cmp(a,b){for(let i=width-1;i>=0;i--){if(a[i]!==b[i])return a[i]>b[i]?1:-1}return 0}
 if(cmp(x,n)>=0||!(n[0]&1))throw Error("TOKEN_SIGNATURE");
 // a and b are residues below n. Carry and each limb sum fit exactly in Number.
 function addMod(a,b){
  let carry=0;
  for(let i=0;i<width;i++){const s=a[i]+b[i]+carry;a[i]=s&65535;carry=s>>>16}
  if(carry||cmp(a,n)>=0){let borrow=0;for(let i=0;i<width;i++){const d=a[i]-n[i]-borrow;a[i]=d&65535;borrow=d<0?1:0}}
 }
 function mulMod(a,b){
  const r=new Uint32Array(width);
  for(let i=width-1;i>=0;i--)for(let bit=15;bit>=0;bit--){addMod(r,r);if((b[i]>>>bit)&1)addMod(r,a)}
  return r
 }
 let r=x;for(let i=0;i<16;i++)r=mulMod(r,r);r=mulMod(r,x);
 let hex="";for(let i=modulus.length-1;i>=0;i--)hex+=((r[i>>>1]>>>((i&1)*8))&255).toString(16).padStart(2,"0");
 return hex
}
function liveVerifyJwt_(jwt,keys,hash,decode){
 const parts=jwt.split(".");if(parts.length!==3||parts.some(p=>!p)||!Array.isArray(keys)||keys.length>32)throw Error("TOKEN_FORMAT");
 const h=JSON.parse(decode(parts[0]));if(h.alg!=="RS256"||typeof h.kid!=="string")throw Error("TOKEN_FORMAT");
 const matches=keys.filter(k=>k.kid===h.kid&&k.kty==="RSA"&&(!k.alg||k.alg==="RS256")&&(!k.use||k.use==="sig"));
 if(matches.length!==1)throw Error("TOKEN_KEY");
 const key=matches[0],nBytes=liveDecodeBytes_(key.n),e=liveDecodeBytes_(key.e),sig=liveDecodeBytes_(parts[2]);
 if(nBytes.length<256||nBytes.length>512||nBytes[0]<128||sig.length!==nBytes.length||e.length!==3||e[0]!==1||e[1]!==0||e[2]!==1)throw Error("TOKEN_KEY");
 const actual=liveRsa65537Hex_(sig,nBytes);
 const digest=hash(parts[0]+"."+parts[1]);if(!/^[a-f0-9]{64}$/.test(digest))throw Error("TOKEN_SIGNATURE");
 const der="3031300d060960864801650304020105000420"+digest;
 const expected="0001"+"ff".repeat(nBytes.length-3-der.length/2)+"00"+der;
 let diff=0;for(let i=0;i<expected.length;i++)diff|=expected.charCodeAt(i)^actual.charCodeAt(i);if(diff)throw Error("TOKEN_SIGNATURE");return true;
}
function liveVerifiedExchange_(d,config,code,verifier){
 // Diagnostics use only fixed codes. Never print token, code, secret, email, or upstream error descriptions.
 let response;
 try{response=d.fetch("https://oauth2.googleapis.com/token",{method:"post",contentType:"application/x-www-form-urlencoded",payload:{code,code_verifier:verifier,client_id:config.clientId,client_secret:config.clientSecret,redirect_uri:config.redirectUri,grant_type:"authorization_code"},followRedirects:false,validateHttpsCertificates:true,muteHttpExceptions:true})}catch{throw Error("AUTH_TOKEN_HTTP")}
 if(response.getResponseCode()!==200){
  let reason;try{reason=JSON.parse(response.getContentText()).error}catch{}
  throw Error(reason==="invalid_client"||reason==="unauthorized_client"?"AUTH_TOKEN_CLIENT":reason==="invalid_grant"?"AUTH_TOKEN_GRANT":"AUTH_TOKEN_HTTP")
 }
 let jwt;try{const raw=response.getContentText();if(typeof raw!=="string"||raw.length>32000)throw Error();jwt=JSON.parse(raw).id_token}catch{throw Error("AUTH_TOKEN_RESPONSE")}
 if(typeof jwt!=="string"||jwt.length>12000||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(jwt))throw Error("AUTH_TOKEN_FORMAT");
 let keys;try{const k=d.fetch("https://www.googleapis.com/oauth2/v3/certs",{method:"get",followRedirects:false,validateHttpsCertificates:true,muteHttpExceptions:true});if(k.getResponseCode()!==200)throw Error();const raw=k.getContentText();if(typeof raw!=="string"||raw.length>100000)throw Error();keys=JSON.parse(raw).keys}catch{throw Error("AUTH_JWKS_HTTP")}
 // Verify signature against the fixed Google JWKS; ignore noncritical additional header fields.
 try{liveVerifyJwt_(jwt,keys,d.hash,d.decode)}catch(e){throw Error(e?.message==="TOKEN_SIGNATURE"?"AUTH_SIGNATURE":e?.message==="TOKEN_KEY"?"AUTH_JWKS_KEY":e?.message==="TOKEN_FORMAT"?"AUTH_TOKEN_FORMAT":"AUTH_TOKEN_DECODE")}
 let claims;try{claims=JSON.parse(d.decode(jwt.split(".")[1]))}catch{throw Error("AUTH_TOKEN_DECODE")}
 return claims;
}

const createPortableArchive_=(()=>{
// Owner-only portable archive of a pinned journal graph. No live mutation.
// Storage adapter must expose deterministic names, not user-controlled paths.
// A downloaded folder/ZIP can be restored after every Drive file ID changes.
const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)),id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x),digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x),int=x=>Number.isSafeInteger(x)&&x>=0;
const ok=data=>({ok:true,data}),no=code=>({ok:false,code}),fail=code=>{throw Error(code)},clone=x=>JSON.parse(JSON.stringify(x));
const planName="nyanz-portable-plan.json",completeName="nyanz-portable-complete.json";
const nameOf=e=>"file-"+e.ref.key+(e.kind==="json"?".json":".bin");
function createPortableArchive({archive,hash,hashBytes,byteSize,now=()=>Date.now(),sourceId,archiveId,withRunLock=fn=>fn(),readProgress=()=>null,writeProgress=()=>{}}){
 if(!id(sourceId)||!id(archiveId)||sourceId===archiveId||!archive||[hash,hashBytes,byteSize,now,withRunLock,readProgress,writeProgress,archive.readText,archive.readBinary,archive.putText,archive.putBinary].some(f=>typeof f!=="function"))fail("INVALID_CONFIG");
 function guard(fn){try{return withRunLock(fn)}catch(e){return no(["BUSY","INTEGRITY_ERROR","SIZE_LIMIT","UNSAFE_ROOT","SOURCE_MISMATCH","OUTCOME_UNKNOWN","NOT_READY","WRITE_FAILED"].includes(e.message)?e.message:"MAINTENANCE")}}
 function ref(r){if(!exact(r,["key","sha256","bytes"])||!id(r.key)||!digest(r.sha256)||!int(r.bytes)||r.bytes<1||r.bytes>24*1024*1024)fail("INTEGRITY_ERROR")}
 function validatePlan(p){
  if(!exact(p,["schema","sourceId","head","snapshotHash","mediaHash","entries"])||p.schema!==1||p.sourceId!==sourceId||!exact(p.head,["generation","manifest"])||!int(p.head.generation)||!digest(p.snapshotHash)||!digest(p.mediaHash)||!Array.isArray(p.entries)||!p.entries.length||p.entries.length>50000)fail("INTEGRITY_ERROR");
  ref(p.head.manifest);const ids=new Set();let total=0;
  for(const e of p.entries){
   if(!plain(e)||!(e.kind==="json"&&exact(e,["kind","ref"])||e.kind==="original"&&exact(e,["kind","ref","meta"])))fail("INTEGRITY_ERROR");ref(e.ref);
   if(ids.has(e.ref.key))fail("INTEGRITY_ERROR");ids.add(e.ref.key);total+=e.ref.bytes;
   if(e.kind==="json"&&e.ref.bytes>2*1024*1024)fail("INTEGRITY_ERROR");
   if(e.kind==="original"){const m=e.meta;if(!exact(m,["id","name","mime","ext","size","sha256"])||!id(m.id)||typeof m.name!=="string"||typeof m.mime!=="string"||!/^[a-z0-9]{1,8}$/.test(m.ext)||m.size!==e.ref.bytes||m.sha256!==e.ref.sha256)fail("INTEGRITY_ERROR")}
  }
  if(total>3*1024**3||!p.entries.some(e=>e.kind==="json"&&JSON.stringify(e.ref)===JSON.stringify(p.head.manifest)))fail("SIZE_LIMIT");
  return p;
 }
 function checked(e,value){
  if(e.kind==="json"){if(typeof value!=="string"||byteSize(value)!==e.ref.bytes||hash(value)!==e.ref.sha256)fail("INTEGRITY_ERROR")}
  else if(!(value instanceof Uint8Array)||value.length!==e.ref.bytes||hashBytes(value)!==e.ref.sha256)fail("INTEGRITY_ERROR");
  return value;
 }
 function readEntry(e){const value=e.kind==="json"?archive.readText(nameOf(e)):archive.readBinary(nameOf(e));return value===null?null:checked(e,value)}
 function getPlan(){const raw=archive.readText(planName);if(raw===null)return null;return {plan:validatePlan(JSON.parse(raw)),planHash:hash(raw)}}
 function done(p){const raw=archive.readText(completeName);if(raw===null)return false;const v=JSON.parse(raw);if(!exact(v,["schema","planHash","generation","files"])||v.schema!==1||v.planHash!==p.planHash||v.generation!==p.plan.head.generation||v.files!==p.plan.entries.length)fail("INTEGRITY_ERROR");return true}
 function capture({sourceJournal,sourcePort,maxFiles=12,budgetMs=150000}={}){
  return guard(()=>{
   if(!sourceJournal||!sourcePort||!int(maxFiles)||maxFiles<1||maxFiles>100||!int(budgetMs)||budgetMs<1000||budgetMs>240000)return no("VALIDATION_ERROR");
   const started=now();let p=getPlan();
   if(!p){
    if(archive.readText(completeName)!==null)fail("INTEGRITY_ERROR");
    const r=sourceJournal.portableInventory();if(!r.ok)return r;
    const plan=validatePlan({schema:1,sourceId,...r.data}),raw=JSON.stringify(plan);
    archive.putText(planName,raw);p=getPlan();if(!p||p.planHash!==hash(raw))fail("OUTCOME_UNKNOWN");
   }
   const {plan,planHash}=p,total=plan.entries.length;
   const status=(progress,complete)=>ok({complete,progress,total,sourceGeneration:plan.head.generation,planHash});
   if(done(p))return status(total,true);
   const checkpoint=readProgress();let progress=checkpoint?.planHash===planHash&&int(checkpoint.progress)&&checkpoint.progress<=total?checkpoint.progress:0;
   // The archive file itself is authoritative. Existing copies are verified
   // and reused; no existing destination file is ever overwritten.
   let count=0,longest=0;
   while(progress<total&&count<maxFiles){
    const elapsed=now()-started;if(count&&(elapsed>=budgetMs||budgetMs-elapsed<Math.max(10000,Math.ceil(longest*1.5))))break;
    const before=now(),e=plan.entries[progress];let value=readEntry(e);
    if(value===null){
     if(typeof archive.copyFrom==="function"){
      // Provider-side copy can avoid reading all bytes from source to GAS.
      // Adapter must verify source ownership, parent and MIME before copying.
      archive.copyFrom(nameOf(e),e,sourceId);
     }else{
      value=sourcePort.withLock(()=>e.kind==="json"?sourcePort.getBlob(e.ref.key):sourcePort.getOriginal(e.ref,e.meta));checked(e,value);
      if(e.kind==="json")archive.putText(nameOf(e),value);else archive.putBinary(nameOf(e),value,e.meta.mime);
     }
     if(readEntry(e)===null)fail("WRITE_FAILED");
    }
    progress++;count++;longest=Math.max(longest,now()-before);writeProgress({planHash,progress});
   }
   if(progress<total)return status(progress,false);
   const raw=JSON.stringify({schema:1,planHash,generation:plan.head.generation,files:total});archive.putText(completeName,raw);
   if(!done(p))fail("OUTCOME_UNKNOWN");return status(total,true);
  });
 }
 // Restore the old immutable graph by old ID encoded in its archive filename.
 // The restored Drive IDs are not used as logical references; the existing
 // journal validates every hash, then writes fresh references to a NEW root.
 function openReadPort(){
  const p=getPlan();if(!p||!done(p))fail("NOT_READY");const byKey=new Map(p.plan.entries.map(e=>[e.ref.key,e]));
  function get(key,kind){const e=byKey.get(key);if(!e||e.kind!==kind)fail("INTEGRITY_ERROR");const v=readEntry(e);if(v===null)fail("INTEGRITY_ERROR");return v}
  return {withLock:fn=>fn(),readHead:()=>clone(p.plan.head),getBlob:key=>get(key,"json"),getOriginal:(r,m)=>{const e=byKey.get(r.key);if(!e||JSON.stringify(e.ref)!==JSON.stringify(r)||JSON.stringify(e.meta)!==JSON.stringify(Object.fromEntries(["id","name","mime","ext","size","sha256"].map(k=>[k,m?.[k]]))))fail("INTEGRITY_ERROR");return get(r.key,"original")},putBlob:()=>fail("UNSAFE_ROOT"),putOriginal:()=>fail("UNSAFE_ROOT"),writeHead:()=>fail("UNSAFE_ROOT"),plan:clone(p.plan)};
 }
 function verify({makeJournal}={}){
  return guard(()=>{
   const port=openReadPort(),journal=makeJournal(port),r=journal.readCurrent({metadataOnly:true});
   if(!r.ok)return r;
   if(r.data.generation!==port.plan.head.generation||hash(JSON.stringify(r.data.snapshot))!==port.plan.snapshotHash||hash(JSON.stringify(r.data.media))!==port.plan.mediaHash)fail("INTEGRITY_ERROR");
   // Originals are verified individually during copy and again during restore.
   return ok({sourceGeneration:r.data.generation,originals:r.data.media.length,snapshotHash:port.plan.snapshotHash,mediaHash:port.plan.mediaHash});
  });
 }
 function restoreStep({destinationId,destinationJournal,emptyDestination,makeJournal,maxFiles=8,budgetMs=150000}={}){
  return guard(()=>{
   if(!id(destinationId)||[sourceId,archiveId].includes(destinationId)||typeof emptyDestination!=="function"||!destinationJournal||!int(maxFiles)||maxFiles<1||maxFiles>100||!int(budgetMs)||budgetMs<1000||budgetMs>240000)return no("UNSAFE_ROOT");
   const started=now(),port=openReadPort(),journal=makeJournal(port),r=journal.readCurrent({metadataOnly:true});if(!r.ok)return r;
   const {snapshot,media,generation}=r.data;
   if(generation!==port.plan.head.generation||hash(JSON.stringify(snapshot))!==port.plan.snapshotHash||hash(JSON.stringify(media))!==port.plan.mediaHash)fail("INTEGRITY_ERROR");
   const opts={emptyDestination},init=destinationJournal.initializeStep(snapshot,media,null,opts);
   if(!init.ok||init.data.complete)return init;
   let result=init,steps=0,longest=0;
   while(!result.data.complete&&steps<maxFiles){
    const elapsed=now()-started;if(steps&&(elapsed>=budgetMs||budgetMs-elapsed<Math.max(10000,Math.ceil(longest*1.5))))break;
    const before=now(),next=result.data.next;let original=null;
    if(next!==null){const o=journal.readOriginal(next,generation);if(!o.ok)return o;original=o.data}
    const previous=result.data.progress;result=destinationJournal.initializeStep(snapshot,media,original,opts);if(!result.ok)return result;
    steps++;longest=Math.max(longest,now()-before);
    if(!result.data.complete&&result.data.progress<=previous)break;
   }
   return result;
  });
 }
 return {capture,openReadPort,verify,restoreStep};
}
return createPortableArchive;

})();
// Owner-only production bootstrap. Not reachable through the HTTP command router.
// Source data remains in an independent, private owner folder.
function liveExact_(v,keys){return !!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))}
function livePrivate_(m,owner){return m&&m.owner===owner&&m.private===true&&!m.trashed&&Array.isArray(m.editors)&&!m.editors.length&&Array.isArray(m.viewers)&&!m.viewers.length}
function liveSeedStep_(d,seed,readOriginal){if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};
 const p=d.properties,no=code=>({ok:false,code}),root=d.rootId,deadline=d.nowMs()+165000;
 try{
  if(d.mode!=="LIVE_PRIVATE"||p.get("P03L_ENABLE")!=="LIVE_PRIVATE"||p.get("P03L_CAPACITY_PROFILE")!=="large_trial"||!root||!liveExact_(seed,["schema","sourceSHA256","snapshot","expected","sources"])||seed.schema!=="nyanz-prepared-seed-v1"||!/^[a-f0-9]{64}$/.test(seed.sourceSHA256)||!Array.isArray(seed.expected)||!Array.isArray(seed.sources)||seed.sources.length!==seed.expected.length||seed.expected.length>10000) return no("INVALID_SEED");
  if(seed.expected.some((m,i)=>!liveExact_(m,["id","name","mime","ext","size","sha256"])||!liveExact_(seed.sources[i],["id","part","entry","partSha256"])||m.id!==seed.sources[i].id||!/^nyanz_media_[0-9]{2,4}\.zip$/.test(seed.sources[i].part)||!/^media\/[A-Za-z0-9_-]+\.bin$/.test(seed.sources[i].entry)||!/^[a-f0-9]{64}$/.test(seed.sources[i].partSha256)))return no("INVALID_SEED");
  p03gConfig_(p);
  const snapshot=JSON.parse(JSON.stringify(seed.snapshot));if(snapshot.schemaVersion!==2||snapshot.mode!=="SYNTHETIC_ONLY"&&snapshot.mode!=="LIVE_PRIVATE")return no("INVALID_SEED");snapshot.mode="LIVE_PRIVATE";
  // Explicitly reject test-only attachment IDs, even though the legacy engine can read them.
  function check(x){if(!x||typeof x!=="object")return;if(typeof x.attachmentId==="string"&&x.attachmentId.startsWith("sample-"))throw Error("FIXTURE_REFERENCE");for(const v of Object.values(x))check(v)}
  check(snapshot);
  const port=createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true}),seedHash=d.hash(JSON.stringify(seed));
  // Bootstrap progress is separate from normal attachment-upload staging.
  const seedPort={...port,readStageHead(){const raw=p.get("P03L_SEED_STAGE_HEAD");if(raw===null&&p.get("P03L_SEED_STAGE_INITIALIZED")!==null)throw Error("INTEGRITY_ERROR");return raw===null?null:JSON.parse(raw)},writeStageHead(v){const old=this.readStageHead();if(!v||!Number.isSafeInteger(v.generation)||v.generation!==(old?.generation??0)+1||d.byteSize(JSON.stringify(v))>8000)throw Error("INTEGRITY_ERROR");if(old===null)p.set("P03L_SEED_STAGE_INITIALIZED","YES");p.set("P03L_SEED_STAGE_HEAD",JSON.stringify(v))}};
  const journal=createP03gJournal_({mode:"LIVE_PRIVATE",backend:seedPort,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,compact:true,reuseParts:true,deferMedia:true,...p03gCapacityProfile_(p)});
  const init=port.withLock(()=>{
   const phase=p.get("P03L_INIT"),http=p.get("P03L_HTTP_ENABLE");
   if(phase==="COMPLETE"){if(p.get("P03L_SEED_DIGEST")!==seedHash)return no("ALREADY_INITIALIZED");if(!d.nativeOriginals||p.get("P03L_NATIVE_SEED_COMPLETE")==="YES")return {done:true};if(http!=="0"||!port.readAuth())return no("HTTP_MUST_BE_DISABLED");return {ok:true}}
   if(http!==null&&http!=="0")return no("HTTP_MUST_BE_DISABLED");
   if(phase===null){
    if(P03L_KEYS_.some(k=>p.get("P03L_"+k)!==null)||p.get("P03L_SEED_DIGEST")!==null||p.get("P03L_SEED_STAGE_HEAD")!==null||p.get("P03L_SEED_STAGE_INITIALIZED")!==null||!d.drive.empty(root))return no("UNSAFE_INITIALIZATION");
    const a=(p.get("P03L_ADMIN_EMAIL")||"").trim().toLowerCase(),b=(p.get("P03L_MEMBER_EMAIL")||"").trim().toLowerCase(),gmail=x=>x.length<=254&&/^[a-z0-9._+%-]+@gmail\.com$/.test(x);
    if(!gmail(a)||b&&(!gmail(b)||a===b))return no("INVALID_INVITATIONS");
    p.set("P03L_HTTP_ENABLE","0");p.set("P03L_SEED_DIGEST",seedHash);p.set("P03L_INIT","STARTED");
    port.writeAuth({seq:0,challenges:[],sessions:[],members:[{userId:"fixture-admin",role:"admin",state:"invited",displayName:"みかん",email:a,inviteExpires:Math.floor(d.nowMs()/1000)+30*86400},{userId:"fixture-member",role:"member",displayName:"おいちゃん",...(b?{state:"invited",email:b,inviteExpires:Math.floor(d.nowMs()/1000)+30*86400}:{state:"disabled"})}]});
    p.remove("P03L_ADMIN_EMAIL");p.remove("P03L_MEMBER_EMAIL");
   }else if(phase!=="STARTED"||p.get("P03L_SEED_DIGEST")!==seedHash||!port.readAuth())return no("INITIALIZATION_MISMATCH");
   return {ok:true};
  });
  if(init.done)return {ok:true,code:"INITIALIZED_HTTP_DISABLED",data:{complete:true,progress:seed.expected.length,total:seed.expected.length}};
  if(!init.ok)return init;
  const rememberLegacy=(key,h)=>{const old=p.get(key),raw=JSON.stringify(h);if(old===null)p.set(key,raw);else if(old!==raw)throw Error("LEGACY_CHECKPOINT_MISMATCH")};
  const nativeOptions={restartLegacy:!!d.nativeOriginals,onLegacyCheckpoint:stage=>rememberLegacy("P03L_LEGACY_SEED_STAGE_HEAD",stage),onLegacyHead:head=>rememberLegacy("P03L_LEGACY_SEED_HEAD",head)};
  let r=journal.initializeStep(snapshot,seed.expected,null,{emptyDestination:()=>d.drive.empty(root),...nativeOptions});
  if(!r.ok)return r;
  // Raw mode batches small originals, checkpointing each complete file. Leave a time margin.
  for(let count=0;count<(d.nativeOriginals?8:1)&&!r.data.complete&&r.data.next!==null;count++){
   if(d.nativeOriginals&&count>0&&d.nowMs()>=deadline)break;
   const i=r.data.progress,m=seed.expected[i],s=seed.sources[i];
   const bytes=readOriginal(s,m);if(!(bytes instanceof Uint8Array)||bytes.length!==m.size)return no("ORIGINAL_MISMATCH");
   r=journal.initializeStep(snapshot,seed.expected,{id:m.id,name:m.name,mime:m.mime,ext:m.ext,bytes},{emptyDestination:()=>false,maxChunks:8,shouldYield:()=>d.nowMs()>=deadline,...nativeOptions});
   if(!r.ok)return r;
  }
  if(d.nativeOriginals&&!r.data.complete&&r.data.progress===seed.expected.length&&d.nowMs()<deadline)r=journal.initializeStep(snapshot,seed.expected,null,{emptyDestination:()=>false,...nativeOptions});
  if(!r.ok)return r;
  if(r.data.complete){
   const z=journal.readCurrent({metadataOnly:true});if(!z.ok||![0,1].includes(z.data.generation)||d.hash(JSON.stringify(z.data.snapshot))!==d.hash(JSON.stringify(snapshot))||JSON.stringify(z.data.media)!==JSON.stringify(seed.expected))return no("READBACK_MISMATCH");
   port.withLock(()=>{if(!["STARTED","COMPLETE"].includes(p.get("P03L_INIT"))||p.get("P03L_HTTP_ENABLE")!=="0"||p.get("P03L_SEED_DIGEST")!==seedHash)throw Error("UNSAFE_INITIALIZATION");if(d.nativeOriginals)p.set("P03L_NATIVE_SEED_COMPLETE","YES");p.set("P03L_INIT","COMPLETE")});
   return {ok:true,code:"INITIALIZED_HTTP_DISABLED",data:{complete:true,progress:seed.expected.length,total:seed.expected.length}};
  }
  return {ok:true,code:"IMPORT_PROGRESS",data:{complete:false,progress:r.data.progress,total:r.data.total,...(r.data.chunks===undefined?{}:{chunks:r.data.chunks,totalChunks:r.data.totalChunks})}};
 }catch(e){return no(e?.message==="BUSY"?"BUSY":"INITIALIZATION_STOPPED")}
}
function liveReadSeedSource_(d){
 const id=d.properties.get("P03L_SOURCE_ROOT_ID"),folder=DriveApp.getFolderById(id);
 if(id===d.rootId||!livePrivate_(d.drive.folder(id),d.ownerEmail))throw Error("UNSAFE_SOURCE");
 function uniqueFile(f,name){
  const it=f.getFilesByName(name);if(!it.hasNext())throw Error("SOURCE_MISSING");const item=it.next();if(it.hasNext()||!livePrivate_(d.drive.file(item.getId()),d.ownerEmail))throw Error("UNSAFE_SOURCE");return item;
 }
 const seedFile=uniqueFile(folder,"nyanz_prepared_seed.json");if(seedFile.getSize()>8*1024*1024)throw Error("SIZE_LIMIT");
 const seed=JSON.parse(seedFile.getBlob().getDataAsString("UTF-8"));
 return {seed,readOriginal:(s,m)=>{
  const folders=folder.getFoldersByName("verified-media");if(!folders.hasNext())throw Error("SOURCE_MISSING");const parts=folders.next();if(folders.hasNext()||!livePrivate_(d.drive.folder(parts.getId()),d.ownerEmail))throw Error("UNSAFE_SOURCE");
  const part=uniqueFile(parts,s.part);if(part.getSize()>24*1024*1024)throw Error("SIZE_LIMIT");
  const blob=part.getBlob(),digest=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,blob.getBytes()).map(x=>(x&255).toString(16).padStart(2,"0")).join("");if(digest!==s.partSha256)throw Error("SOURCE_MISMATCH");
  const entries=Utilities.unzip(blob).filter(x=>x.getName()===s.entry);if(entries.length!==1)throw Error("SOURCE_MISSING");return new Uint8Array(entries[0].getBytes());
 }};
}
function runNyanzLiveImportStep(){let r;try{const d=p03gLiveDeps_();if(d.mode!=="LIVE_PRIVATE")throw Error("DISABLED");const source=liveReadSeedSource_(d);r=liveSeedStep_(d,source.seed,source.readOriginal)}catch{r={ok:false,code:"SOURCE_OR_CONFIG_ERROR"}}console.log(JSON.stringify(r));return r}
function enableNyanzLive(){const d=p03gLiveDeps_(),p=d.properties;if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};try{p03gConfig_(p);return createDrivePort(d).withLock(()=>{if(p.get("P03L_INIT")!=="COMPLETE"||!p.get("P03L_SEED_DIGEST")||d.nativeOriginals&&p.get("P03L_NATIVE_SEED_COMPLETE")!=="YES"||!["0","LIVE_PRIVATE"].includes(p.get("P03L_HTTP_ENABLE")))return {ok:false,code:"NOT_READY"};p.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");return {ok:true,code:"HTTP_ENABLED"}})}catch{return {ok:false,code:"DISABLED"}}}
function disableNyanzLive(){return disableP03g()}

 // Owner-only upgrade; never route through doPost or trigger on ordinary record saves.
 function liveOptimizeStorage_(d){if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};
  const no=code=>({ok:false,code});try{
   if(d.mode!=="LIVE_PRIVATE"||d.nativeOriginals!==true)return no("DISABLED");
   const p=d.properties;if(p.get("P03L_HTTP_ENABLE")!=="0")return no("HTTP_MUST_BE_DISABLED");
   p03gConfig_(p);
   const port=createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true}),cache=new Map();let units=0;
   const backend={...port,withLock(fn){return port.withLock(()=>{if(!nfLegacyAllowed_(d)||p.get("P03L_HTTP_ENABLE")!=="0"||p.get("P03L_INIT")!=="COMPLETE"||p.get("P03L_NATIVE_SEED_COMPLETE")!=="YES"||!port.readAuth())throw Error("DISABLED");try{return fn()}finally{cache.clear();units=0}})},getBlob(k){if(cache.has(k))return cache.get(k);const v=port.getBlob(k);if(typeof v==="string"&&units+v.length<=8*1024*1024){cache.set(k,v);units+=v.length}return v}};
   const j=createP03gJournal_({mode:"LIVE_PRIVATE",backend,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,compact:true,reuseParts:true,deferMedia:true,selectiveReads:true,...p03gCapacityProfile_(p)});
   const key="P03L_OPTIMIZE_CHECKPOINT",started=d.nowMs();
   const z=j.repartitionStep({getCheckpoint:()=>{const v=p.get(key);return v===null?null:JSON.parse(v)},setCheckpoint:r=>p.set(key,JSON.stringify(r)),clearCheckpoint:()=>{if(p.get(key)!==null)p.remove(key)},shouldYield:()=>d.nowMs()-started>=90000,maxWrites:3});
   return z.ok?{ok:true,code:z.data.complete?(z.data.changed?"STORAGE_OPTIMIZED":"ALREADY_OPTIMIZED"):"OPTIMIZATION_PROGRESS",data:z.data}:z;
  }catch(e){return no(e?.message==="BUSY"?"BUSY":"MAINTENANCE")}
 }
 function optimizeNyanzLiveStorage(){const z=liveOptimizeStorage_(p03gLiveDeps_());console.log(JSON.stringify(z));return z}
 function stopNyanzLiveStorageOptimization(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzLiveStorageOptimization")ScriptApp.deleteTrigger(t)}
 function startNyanzLiveStorageOptimization(){const d=p03gLiveDeps_();if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};if(d.properties.get("P03L_HTTP_ENABLE")!=="0")return {ok:false,code:"HTTP_MUST_BE_DISABLED"};stopNyanzLiveStorageOptimization();ScriptApp.newTrigger("tickNyanzLiveStorageOptimization").timeBased().everyMinutes(1).create();const r={ok:true,code:"OPTIMIZATION_SCHEDULED"};console.log(JSON.stringify(r));return r}
 function tickNyanzLiveStorageOptimization(){
  const z=optimizeNyanzLiveStorage();
  if(z.ok&&z.data.complete){const enabled=enableNyanzLive();console.log(JSON.stringify(enabled));if(enabled.ok)stopNyanzLiveStorageOptimization()}
  else if(!z.ok&&!["BUSY","OUTCOME_UNKNOWN"].includes(z.code))stopNyanzLiveStorageOptimization();
  return z;
 }

function liveInviteMember_(d){
 const p=d.properties,email=(p.get("P03L_MEMBER_EMAIL")||"").trim().toLowerCase();
 if(email.length>254||!/^[a-z0-9._+%-]+@gmail\.com$/.test(email))return {ok:false,code:"INVALID_INVITATIONS"};
 try{const port=createDrivePort(d);return port.withLock(()=>{
  if(p.get("P03L_INIT")!=="COMPLETE")return {ok:false,code:"NOT_READY"};
  const auth=port.readAuth(),member=auth.members.find(x=>x.userId==="fixture-member"),admin=auth.members.find(x=>x.userId==="fixture-admin");
  if(!member||!admin||member.role!=="member"||member.subject||!["disabled","invited"].includes(member.state)||admin.email===email)return {ok:false,code:"ALREADY_BOUND_OR_INVALID"};
  member.state="invited";member.email=email;member.inviteExpires=Math.floor(d.nowMs()/1000)+30*86400;
  auth.sessions=auth.sessions.filter(x=>x.userId!==member.userId);port.writeAuth(auth);p.remove("P03L_MEMBER_EMAIL");
  return {ok:true,code:"MEMBER_INVITED"};
 })}catch{return {ok:false,code:"INVITATION_FAILED"}}
}
function inviteNyanzLiveMember(){const r=liveInviteMember_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}


// One owner action starts a resumable periodic import; errors stop the trigger.
function nyanzLiveImportTriggers_(){return ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==="tickNyanzLiveImport")}
function stopNyanzLiveImport(){for(const t of nyanzLiveImportTriggers_())ScriptApp.deleteTrigger(t)}
function tickNyanzLiveImport(){const r=runNyanzLiveImportStep();if(r.data?.complete||!r.ok&&r.code!=="BUSY")stopNyanzLiveImport();return r}
function startNyanzLiveImport(){stopNyanzLiveImport();const r=runNyanzLiveImportStep();if((r.ok&&!r.data?.complete)||r.code==="BUSY")ScriptApp.newTrigger("tickNyanzLiveImport").timeBased().everyMinutes(5).create();return r}

 
// Owner-only scheduling. No trigger is installed by the HTTP API.
function liveBackupDue_(s,now){
 if(s.requestedAt!==null)return true;
 const days={daily:1,weekly:7,monthly:30}[s.schedule];if(!days)return false;
 if(s.lastStep&&!s.lastStep.complete&&s.lastStep.code==="OK")return true;
 if(s.lastStep&&!s.lastStep.complete&&now-s.lastStep.at<30*60000)return false;
 return s.lastCheckedAt===null||now-s.lastCheckedAt>=days*86400000;
}
// Existing captureStep checkpoints remain the unit of recovery. Do not hold
// a ScriptLock across the batch: each step releases it for normal requests.
function liveBackupBatch_(d,step=p03gBackupStep_,budgetMs=150000,maxSteps=8){
 const started=d.nowMs();let result=null,count=0,longest=0;
 while(count<maxSteps){
  const elapsed=d.nowMs()-started;
  // Keep a safety margin for a slower next original and GAS's six-minute ceiling.
  if(count>0&&(elapsed>=budgetMs||budgetMs-elapsed<Math.max(15000,Math.ceil(longest*1.5))))break;
  if(d.properties?.get("P03L_LEGACY_BACKUP_PAUSED")==="YES")return {...(result??{ok:false,code:"BACKUP_PAUSED"}),batchSteps:count,elapsedMs:d.nowMs()-started};
  const before=d.nowMs(),previous=result;
  result=step(d);count++;longest=Math.max(longest,d.nowMs()-before);
  if(!result?.ok||result.data?.complete===true)break;
  if(!Number.isSafeInteger(result.data?.progress)||!Number.isSafeInteger(result.data?.total)||result.data.progress<0||result.data.progress>result.data.total)break;
  if(previous&&(previous.data.sourceGeneration!==result.data.sourceGeneration||result.data.progress<=previous.data.progress))break;
 }
 return {...(result||{ok:false,code:"MAINTENANCE"}),batchSteps:count,elapsedMs:d.nowMs()-started};
}
function liveReconcileMaintenanceTrigger_(name,enabled,minutes,script=ScriptApp){const rows=script.getProjectTriggers().filter(t=>t.getHandlerFunction()===name);for(const t of rows.slice(enabled?1:0))script.deleteTrigger(t);if(enabled&&!rows.length)script.newTrigger(name).timeBased().everyMinutes(minutes).create()}
function auditNyanzLiveTriggers(){const d=p03gLiveDeps_();if(d.mode!=="LIVE_PRIVATE")return {ok:false,code:"DISABLED"};const counts={};for(const t of ScriptApp.getProjectTriggers()){const k=t.getHandlerFunction();counts[k]=(counts[k]||0)+1}const r={ok:true,counts,legacyBackupPaused:d.properties.get("P03L_LEGACY_BACKUP_PAUSED")==="YES"};console.log(JSON.stringify(r));return r}
function tickNyanzLiveBackup(){
 const d=p03gLiveDeps_(),p=d.properties;if(p.get(NYANZ_FS_LIVE_BACKEND_)==="NATIVE")return nfBackupTick_(d);if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};
 if(p.get("P03L_LEGACY_BACKUP_PAUSED")==="YES"){liveReconcileMaintenanceTrigger_("tickNyanzLiveBackup",false,5);return {ok:false,code:"BACKUP_PAUSED"}}
 if(!p03gBackupConfigured_(d)||p.get("P03L_INIT")!=="COMPLETE"||!p03gHttpEnabled_(p))return {ok:false,code:"DISABLED"};
 if(!liveBackupDue_(p03gReadBackupStatus_(p),d.nowMs()))return {ok:true,code:"NOT_DUE"};
 const r=liveBackupBatch_(d);console.log(JSON.stringify(r));return r;
}
function installNyanzLiveMaintenance(){
 const d=p03gLiveDeps_(),p=d.properties,id=p.get("P03L_BACKUP_ROOT_ID");if(p.get(NYANZ_FS_LIVE_BACKEND_)==="NATIVE"){if(!nfRoute_(d))return {ok:false,code:"DISABLED"};return nfDailyMaintenance_(d,true)}if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};
 try{
  const ready=createDrivePort(d).withLock(()=>{
   if(p.get("P03L_INIT")!=="COMPLETE"||!p03gHttpEnabled_(p)||!id||id===d.rootId||id===p.get("P03L_RESTORE_ROOT_ID")||!livePrivate_(d.drive.folder(id),d.ownerEmail)||d.drive.folder(id).name!=="NyanzManager-P03l-Backup-LIVE")return false;
   p.set("P03L_BACKUP_ENABLE","LIVE_PRIVATE");return true
  });if(!ready)return {ok:false,code:"NOT_READY"};
  liveReconcileMaintenanceTrigger_("tickNyanzLiveBackup",p.get("P03L_LEGACY_BACKUP_PAUSED")!=="YES",5);
  liveReconcileMaintenanceTrigger_("runP03gNotifications",true,15);
  return {ok:true,code:"MAINTENANCE_INSTALLED"};
 }catch{return {ok:false,code:"MAINTENANCE_SETUP_FAILED"}}
}

// Rename only the current manifest's verified native originals. Progress is separate from seed/import.
function tickNyanzOriginalNames(){
 const d=p03gLiveDeps_(),p=d.properties;if(!nfLegacyAllowed_(d)){liveReconcileMaintenanceTrigger_("tickNyanzOriginalNames",false,5);return {ok:false,code:"DISABLED"}}let result;
 try{if(p.get("P03L_INIT")!=="COMPLETE")return {ok:false,code:"NOT_READY"};
  const port=createDrivePort(d),j=createP03gJournal_({mode:"LIVE_PRIVATE",backend:port,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,compact:true,reuseParts:true,deferMedia:true,...p03gCapacityProfile_(p)});
  const before=Number(p.get("P03L_NAME_OFFSET")||0),last=p.get("P03L_NAME_GENERATION"),current=j.readCurrent({metadataOnly:true});if(!current.ok)result=current;else{
   const offset=last===String(current.data.generation)&&Number.isSafeInteger(before)&&before>=0?before:0;
   result=j.renameOriginals({offset,limit:12});if(result.ok){p.set("P03L_NAME_GENERATION",String(result.data.generation));p.set("P03L_NAME_OFFSET",String(result.data.complete?0:result.data.progress));}
  }
 }catch{result={ok:false,code:"NAME_REVIEW_REQUIRED"}}
 console.log(JSON.stringify(result));if(result?.ok&&result.data?.complete||!result?.ok&&result?.code!=="BUSY")for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzOriginalNames")ScriptApp.deleteTrigger(t);return result
}
function startNyanzOriginalNames(){if(!nfLegacyAllowed_(p03gLiveDeps_()))return {ok:false,code:"DISABLED"};for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzOriginalNames")ScriptApp.deleteTrigger(t);ScriptApp.newTrigger("tickNyanzOriginalNames").timeBased().everyMinutes(5).create();console.log("原本ファイル名の整理を予約しました");return {ok:true,code:"NAME_JOB_SCHEDULED"}}


// Owner-only portable pre-migration archive; never touches auth, the running
// backup, the active HEAD, or the public endpoint. The folder is independently
// downloadable; all old file IDs are encoded in names and the manifest.
function livePortableFolder_(d,key,create,name){
 const p=d.properties;let id=p.get(key);
 if(!id&&create){
  if(!d.lock.tryLock(5000))throw Error("BUSY");
  try{
   id=p.get(key);
   if(!id){
    const folder=DriveApp.createFolder(name),created=folder.getId();
    if(!livePrivate_(d.drive.folder(created),d.ownerEmail)||!d.drive.empty(created))throw Error("UNSAFE_ROOT");
    p.set(key,created);id=created;
   }
  }finally{d.lock.releaseLock()}
 }
 if(!id||!/^[A-Za-z0-9_-]{1,100}$/.test(id)||[d.rootId,p.get("P03L_BACKUP_ROOT_ID"),p.get("P03L_RESTORE_ROOT_ID"),p.get("P03L_SOURCE_ROOT_ID")].includes(id))throw Error("UNSAFE_ROOT");
 const m=d.drive.folder(id);
 if(!livePrivate_(m,d.ownerEmail)||m.id!==id||m.name!==name)throw Error("UNSAFE_ROOT");
 return id;
}
function livePortableArchiveAdapter_(d,archiveId){
 const folder=DriveApp.getFolderById(archiveId),nameOK=name=>/^nyanz-portable-(plan|complete)\.json$/.test(name)||/^file-[A-Za-z0-9_-]{1,100}\.(json|bin)$/.test(name);
 function checked(meta,name,mime=null,bytes=null){
  if(!livePrivate_(meta,d.ownerEmail)||!Array.isArray(meta.parents)||meta.parents.length!==1||meta.parents[0]!==archiveId||meta.name!==name||mime!==null&&meta.mimeType!==mime||bytes!==null&&meta.bytes!==bytes)throw Error("UNSAFE_ROOT");
  return meta;
 }
 function find(name){
  if(!nameOK(name))throw Error("VALIDATION_ERROR");
  const rows=d.drive.filesByName(archiveId,name);
  if(!Array.isArray(rows)||rows.length>1)throw Error("INTEGRITY_ERROR");
  return rows.length?checked(rows[0],name):null;
 }
 function readText(name){const m=find(name);if(!m)return null;checked(m,name,"application/json");return d.drive.readText(m.id)}
 function readBinary(name){const m=find(name);if(!m)return null;return d.drive.readBinary(m.id)}
 function putText(name,text){
  if(typeof text!=="string"||d.byteSize(text)>16*1024*1024)throw Error("SIZE_LIMIT");
  const old=find(name);if(old){if(readText(name)!==text)throw Error("INTEGRITY_ERROR");return}
  checked(d.drive.createJson(archiveId,name,text),name,"application/json",d.byteSize(text));
 }
 function putBinary(name,bytes,mime){
  if(!(bytes instanceof Uint8Array)||bytes.length<1||bytes.length>24*1024*1024)throw Error("SIZE_LIMIT");
  const old=find(name);if(old){if(d.hashBytes(readBinary(name))!==d.hashBytes(bytes))throw Error("INTEGRITY_ERROR");return}
  checked(d.drive.createBinary(archiveId,name,mime,bytes),name,mime,bytes.length);
 }
 function copyFrom(name,e,sourceId){
  if(sourceId!==d.rootId||!nameOK(name)||name!=="file-"+e.ref.key+(e.kind==="json"?".json":".bin"))throw Error("UNSAFE_ROOT");
  const source=d.drive.file(e.ref.key),mime=e.kind==="json"?"application/json":e.meta.mime;
  if(!livePrivate_(source,d.ownerEmail)||source.id!==e.ref.key||!Array.isArray(source.parents)||source.parents.length!==1||source.parents[0]!==sourceId||source.mimeType!==mime||source.bytes!==e.ref.bytes)throw Error("INTEGRITY_ERROR");
  if(find(name))return;
  // Server-side Drive copy: no source blob download or base64 conversion.
  const copy=DriveApp.getFileById(e.ref.key).makeCopy(name,folder);
  checked(d.drive.file(copy.getId()),name,mime,e.ref.bytes);
 }
 return {readText,readBinary,putText,putBinary,copyFrom};
}
function livePortableJournal_(d,port){
 return createP03gJournal_({mode:"LIVE_PRIVATE",backend:port,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,compact:true,reuseParts:true,deferMedia:true,selectiveReads:true,...p03gCapacityProfile_(d.properties)});
}
function livePortableService_(d,{create=false,restore=false}={}){
 const p=d.properties;
 if(p.get("P03L_INIT")!=="COMPLETE"||d.mode!=="LIVE_PRIVATE")throw Error("NOT_READY");
 if(!restore){const m=d.drive.folder(d.rootId);if(!livePrivate_(m,d.ownerEmail)||m.id!==d.rootId||m.name!=="NyanzManager-P03l-LIVE")throw Error("UNSAFE_ROOT")}
 const archiveId=livePortableFolder_(d,"P03L_PORTABLE_ROOT_ID",create,"NyanzManager-PreMigration-LIVE"),archive=livePortableArchiveAdapter_(d,archiveId);
 let sourceId=d.rootId;
 if(restore){const raw=archive.readText("nyanz-portable-plan.json");if(raw===null)throw Error("NOT_READY");sourceId=JSON.parse(raw).sourceId}
 const runLock=LockService.getUserLock();
 const service=createPortableArchive_({archive,sourceId,archiveId,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,now:d.nowMs,withRunLock:fn=>{if(!runLock.tryLock(3000))throw Error("BUSY");try{return fn()}finally{runLock.releaseLock()}},
  readProgress:()=>{try{return JSON.parse(p.get("P03L_PORTABLE_PROGRESS")||"null")}catch{return null}},writeProgress:v=>p.set("P03L_PORTABLE_PROGRESS",JSON.stringify(v))});
 return {service,archiveId,sourceId};
}
function livePortableCaptureStep_(d,{create=false}={}){if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};
 try{
  const {service}=livePortableService_(d,{create}),port=createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true});
  return service.capture({sourceJournal:livePortableJournal_(d,port),sourcePort:port,maxFiles:16,budgetMs:150000});
 }catch(e){return {ok:false,code:["BUSY","UNSAFE_ROOT","NOT_READY","INTEGRITY_ERROR"].includes(e?.message)?e.message:"MAINTENANCE"}}
}
function livePortableLog_(r){
 const x=r.data||{};console.log(JSON.stringify({ok:r.ok,code:r.code||"OK",complete:x.complete??null,progress:x.progress??null,total:x.total??null,sourceGeneration:x.sourceGeneration??null}));return r;
}
function stopNyanzPortableBackup(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzPortableBackup")ScriptApp.deleteTrigger(t)}
function tickNyanzPortableBackup(){
 const r=livePortableCaptureStep_(p03gLiveDeps_());if(r.data?.complete||!r.ok&&r.code!=="BUSY")stopNyanzPortableBackup();return livePortableLog_(r);
}
function startNyanzPortableBackup(){
 const r=livePortableCaptureStep_(p03gLiveDeps_(),{create:true});
 if((r.ok&&!r.data?.complete)||r.code==="BUSY"){if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="tickNyanzPortableBackup"))ScriptApp.newTrigger("tickNyanzPortableBackup").timeBased().everyMinutes(5).create()}
 return livePortableLog_(r);
}
function verifyNyanzPortableBackup(){
 try{const d=p03gLiveDeps_(),{service}=livePortableService_(d,{restore:true});return livePortableLog_(service.verify({makeJournal:port=>livePortableJournal_(d,port)}))}catch(e){return livePortableLog_({ok:false,code:e?.message==="NOT_READY"?"NOT_READY":"MAINTENANCE"})}
}
function livePortableRestoreStep_(d,{create=false}={}){if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};
 try{
  const p=d.properties,{service,archiveId,sourceId}=livePortableService_(d,{restore:true});
  const destinationId=livePortableFolder_(d,"P03L_PORTABLE_RESTORE_ROOT_ID",create,"NyanzManager-PortableRestore-LIVE");
  if([sourceId,archiveId,d.rootId].includes(destinationId))return {ok:false,code:"UNSAFE_ROOT"};
  if(!d.lock.tryLock(5000))return {ok:false,code:"BUSY"};
  try{
   const key="P03L_PORTABLE_RESTORE_ENABLE",old=p.get(key);
   if(old!==null&&old!=="LIVE_PRIVATE")return {ok:false,code:"UNSAFE_ROOT"};
   if(old===null){if(!d.drive.empty(destinationId))return {ok:false,code:"UNSAFE_ROOT"};p.set(key,"LIVE_PRIVATE")}
  }finally{d.lock.releaseLock()}
  const port=createDrivePort({...d,rootId:destinationId,keyPrefix:"P03L_PORTABLE_RESTORE_",expectedRootName:"NyanzManager-PortableRestore-LIVE",filePrefix:"p03l-portable-restore-",fastGuard:true,reuseCreatedMeta:true});
  const destinationJournal=livePortableJournal_(d,port),result=service.restoreStep({destinationId,destinationJournal,emptyDestination:()=>d.drive.empty(destinationId),makeJournal:x=>livePortableJournal_(d,x),maxFiles:8,budgetMs:150000});
  if(!result.ok||!result.data?.complete)return result;
  const plan=service.openReadPort().plan,check=destinationJournal.readCurrent({metadataOnly:true});
  if(!check.ok)return check;
  if(d.hash(JSON.stringify(check.data.snapshot))!==plan.snapshotHash||d.hash(JSON.stringify(check.data.media))!==plan.mediaHash)return {ok:false,code:"RESTORE_MISMATCH"};
  const head=port.withLock(()=>port.readHead());
  if(head?.generation!==check.data.generation)return {ok:false,code:"STALE_GENERATION"};
  p.set("P03L_PORTABLE_RESTORE_RECEIPT",JSON.stringify({archiveId,sourceId,sourceHead:plan.head,snapshotHash:plan.snapshotHash,mediaHash:plan.mediaHash,destinationId,destinationHead:head}));
  return {...result,data:{...result.data,verified:true,sourceGeneration:plan.head.generation}};
 }catch(e){return {ok:false,code:["BUSY","UNSAFE_ROOT","NOT_READY","INTEGRITY_ERROR"].includes(e?.message)?e.message:"MAINTENANCE"}}
}
function stopNyanzPortableRestore(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzPortableRestore")ScriptApp.deleteTrigger(t)}
function tickNyanzPortableRestore(){
 const r=livePortableRestoreStep_(p03gLiveDeps_());if(r.data?.complete||!r.ok&&r.code!=="BUSY")stopNyanzPortableRestore();return livePortableLog_(r)
}
function startNyanzPortableRestore(){
 const r=livePortableRestoreStep_(p03gLiveDeps_(),{create:true});
 if((r.ok&&!r.data?.complete)||r.code==="BUSY"){if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="tickNyanzPortableRestore"))ScriptApp.newTrigger("tickNyanzPortableRestore").timeBased().everyMinutes(5).create()}
 return livePortableLog_(r)
}


// Record-graph release gate. These commands are owner-only and never accept
// web requests or modify the old backup job. The benchmark root is isolated.
const NYANZ_RECORD_RELEASE_="record-graph-v2";
// Profile only the isolated trial; never log args, data or credentials.
function liveRecordTrialProfile_(d){
 let active=null;
 const drive={...d.drive};
 for(const [name,fn] of Object.entries(d.drive)){
  if(typeof fn!=="function")continue;
  drive[name]=(...args)=>{const start=d.nowMs();try{return fn.apply(d.drive,args)}finally{if(active){const x=active[name]??{calls:0,ms:0};x.calls++;x.ms+=Math.max(0,d.nowMs()-start);active[name]=x}}};
 }
 return {deps:{...d,drive},begin(){active={}},end(){const result=active;active=null;return result}};
}
function liveRecordTrialSchema_(d,port){
 return port.withLock(()=>{const h=port.readHead(),raw=port.getBlob(h.manifest.key);if(d.hash(raw)!==h.manifest.sha256||d.byteSize(raw)!==h.manifest.bytes)throw Error("TRIAL_SCHEMA_MISMATCH");return JSON.parse(raw).schemaVersion});
}
function liveRecordTrialPort_(d,create){
 const p=d.properties,key="P03L_RECORD_TRIAL_V2_ROOT_ID",prefix="P03L_RECORD_TRIAL_V2_",name="NyanzManager-RecordTrialV2-LIVE";
 const root=livePortableFolder_(d,key,create,name);
 if(root===d.rootId)throw Error("UNSAFE_ROOT");
 if(!d.lock.tryLock(5000))throw Error("BUSY");
 try{
  if(p.get(prefix+"ENABLE")===null){
   if(!d.drive.empty(root)||p.get(prefix+"HEAD")!==null||p.get(prefix+"AUTH")!==null)throw Error("UNSAFE_ROOT");
   p.set(prefix+"ENABLE","LIVE_PRIVATE");
  }
  if(p.get(prefix+"ENABLE")!=="LIVE_PRIVATE")throw Error("UNSAFE_ROOT");
 }finally{d.lock.releaseLock()}
 return createDrivePort({...d,rootId:root,keyPrefix:prefix,expectedRootName:name,filePrefix:"p03l-record-trial-v2-",fastGuard:true,reuseCreatedMeta:true});
}
function liveRecordJournal_(d,backend,recordOriented=false){
 return createP03gJournal_({mode:"LIVE_PRIVATE",backend,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,compact:true,reuseParts:true,deferMedia:true,selectiveReads:true,recordOriented,...p03gCapacityProfile_(d.properties)});
}
function liveRecordTrialStep_(d,{create=false}={}){if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};
 const p=d.properties,no=code=>({ok:false,code}),stateKey="P03L_RECORD_TRIAL_V2_STATE",checkpointKey="P03L_RECORD_TRIAL_V2_MIGRATION",release=NYANZ_RECORD_RELEASE_;
 if(d.mode!=="LIVE_PRIVATE"||p.get("P03L_INIT")!=="COMPLETE"||d.nativeOriginals!==true)return no("NOT_READY");
 const jobLock=LockService.getUserLock();if(!jobLock.tryLock(1000))return no("BUSY");
 try{
  const profiler=liveRecordTrialProfile_(d);d=profiler.deps;
  const port=liveRecordTrialPort_(d,create),j=liveRecordJournal_(d,port),token="t".repeat(43),t=Math.floor(d.nowMs()/1000);
  const store=s=>{p.set(stateKey,JSON.stringify(s));return {ok:true,code:s.phase==="done"?"TRIAL_COMPLETE":"TRIAL_PROGRESS",data:s}};
  let state=JSON.parse(p.get(stateKey)||"null");
  if(state&&state.release!==release)return no("TRIAL_RELEASE_MISMATCH");
  if(state?.phase==="done")return store(state);
  // The session exists ONLY in the isolated synthetic root/prefix. There is
  // no OAuth exchange, actual user profile or production credential.
  let existing=port.withLock(()=>port.readHead());
  port.withLock(()=>port.writeAuth({seq:0,challenges:[],members:[{userId:"fixture-admin",role:"admin",state:"active",displayName:"架空試験管理者"},{userId:"fixture-member",role:"member",state:"active",displayName:"架空試験利用者"}],sessions:[{tokenHash:d.hash(token),userId:"fixture-admin",last:t,expires:t+3600}]}));
  const server=recordOriented=>createP03gServer_({mode:"LIVE_PRIVATE",port,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,uuid:d.uuid,now:d.nowMs,authEnv:{hash:d.hash,equal:(a,b)=>a===b,derive:()=>"q".repeat(43),exchange:()=>{throw Error("TRIAL_ONLY")}},reuseParts:true,compact:true,deferMedia:true,cacheAuth:true,cacheHead:true,deltaViews:true,recordOriented,binaryTransfer:d.binaryTransfer,...p03gCapacityProfile_(p)});
  function send(s,action,payload={},extra={}){
   profiler.begin();const started=d.nowMs(),r=JSON.parse(s.handle(JSON.stringify({apiVersion:1,requestId:d.uuid(),action,auth:token,payload,...extra}))),io=profiler.end();
   if(!r.ok)throw Error("TRIAL_"+r.code);return {r,ms:d.nowMs()-started,io};
  }
  if(!state){
   if(existing===null){const r=server(false).initializeFixtures();if(!r.ok)return r}
   return store({release,phase:"baseline",measurements:{},schemas:{},profiles:{}});
  }
  // v1 initialized a compact schema-5 snapshot. Establish the intended
  // schema-7 baseline in a new isolated synthetic root before measuring.
  if(state.phase==="baseline"){
   const key="P03L_RECORD_TRIAL_V2_BASELINE_CHECKPOINT",started=d.nowMs(),r=j.repartitionStep({getCheckpoint:()=>JSON.parse(p.get(key)||"null"),setCheckpoint:x=>p.set(key,JSON.stringify(x)),clearCheckpoint:()=>p.remove(key),shouldYield:()=>d.nowMs()-started>=90000,maxWrites:8});
   if(!r.ok)return r;
   if(r.data.complete){if(liveRecordTrialSchema_(d,port)!==7)return no("TRIAL_SCHEMA_MISMATCH");state.phase="legacy"}
   return store(state);
  }
  if(state.phase==="migrate"){
   const getCheckpoint=()=>JSON.parse(p.get(checkpointKey)||"null");
   const r=j.recordMigrationStep({getCheckpoint,setCheckpoint:x=>p.set(checkpointKey,JSON.stringify(x)),shouldYield:(()=>{const start=d.nowMs();return ()=>d.nowMs()-start>=90000})(),maxWrites:10,maxVerify:14});
   if(!r.ok&&r.code!=="ALREADY_INITIALIZED")return r;
   if(r.code==="ALREADY_INITIALIZED"||r.data?.complete){
    const a=j.activateRecordGraph({getCheckpoint,rememberSource:h=>p.set("P03L_RECORD_TRIAL_V2_LEGACY_HEAD",JSON.stringify(h))});if(!a.ok)return a;state.phase="record";
   }
   state.progress=r.data??null;return store(state);
  }
  if(!["legacy","record"].includes(state.phase))return no("INTEGRITY_ERROR");
  // Measure each request independently from a cold request cache.
  const newer=state.phase==="record",schema=liveRecordTrialSchema_(d,port);
  if(schema!==(newer?8:7))return no("TRIAL_SCHEMA_MISMATCH");state.schemas[state.phase]=schema;
  const s=server(newer),view=send(s,"view.load",{includeDrafts:true,historyMode:"paged"});
  const visits=view.r.data.shared.domain.shards.visit,visit=visits.find(x=>x.id==="visit-a")??visits[0];
  if(!visit||!visit.hospitalId||!visit.cats?.length)return no("TRIAL_FIXTURE_MISSING");
  const fields={date:visit.date.value,hospitalId:visit.hospitalId,doctorKind:visit.doctor?.kind??"none",doctorName:visit.doctor?.nameSnapshot??"",cats:visit.cats.map(c=>({catId:c.catId,weightGrams:c.weightGrams,regularCheck:c.regularCheck??null,body:{value:c.body,attachments:c.attachments}})),commonBody:"架空の性能試験 "+state.phase};
  const detail=send(s,"record.get",{target:{type:"visit",id:visit.id}});
  const save=send(s,"record.update",{operationId:"trial-update-"+state.phase,target:{type:"visit",id:visit.id},expectedRevision:visit.revision,fields},{includeView:true,historyMode:"paged",deltaBase:view.r.data.generation});
  const op=send(s,"operation.status",{operationId:"trial-update-"+state.phase});
  if(op.r.data.result.data.id!==visit.id||save.r.data.revision!==visit.revision+1||newer&&!save.r.viewDelta)return no("TRIAL_RESULT_MISMATCH");
  state.measurements[state.phase]={viewMs:view.ms,detailMs:detail.ms,updateMs:save.ms,operationMs:op.ms};
  state.profiles[state.phase]={view:view.io,detail:detail.io,update:save.io,operation:op.io};
  state.phase=newer?"create":"migrate";
  // Keep the new-visit and attachment measurements in a separate invocation.
  if(newer)state.generation=save.r.viewDelta.generation;
  return store(state);
 }catch(e){return no(["BUSY","TRIAL_BUSY"].includes(e?.message)?"BUSY":/^TRIAL_[A-Z_]+$/.test(e?.message??"")?e.message:"TRIAL_FAILED")}finally{jobLock.releaseLock()}
}
// Real Drive measurement for a new record, including a native original. Run
// separately so a slow attachment cannot cause a partial trial to be repeated.
function liveRecordTrialFinish_(d){if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};
 const p=d.properties,stateKey="P03L_RECORD_TRIAL_V2_STATE",no=code=>({ok:false,code});
 const jobLock=LockService.getUserLock();if(!jobLock.tryLock(1000))return no("BUSY");
 try{
  // Another invocation may have advanced the phase while acquiring the lock.
  const state=JSON.parse(p.get(stateKey)||"null");
  if(!state||state.release!==NYANZ_RECORD_RELEASE_)return no("NOT_READY");
  if(state.phase==="done")return {ok:true,code:"TRIAL_COMPLETE",data:state};
  if(!["create","attachment"].includes(state.phase))return no("BUSY");
  const profiler=liveRecordTrialProfile_(d);d=profiler.deps;
  const port=liveRecordTrialPort_(d,false),token="t".repeat(43),t=Math.floor(d.nowMs()/1000);
  port.withLock(()=>port.writeAuth({seq:0,challenges:[],members:[{userId:"fixture-admin",role:"admin",state:"active",displayName:"架空試験管理者"},{userId:"fixture-member",role:"member",state:"active",displayName:"架空試験利用者"}],sessions:[{tokenHash:d.hash(token),userId:"fixture-admin",last:t,expires:t+3600}]}));
  const s=createP03gServer_({mode:"LIVE_PRIVATE",port,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,uuid:d.uuid,now:d.nowMs,authEnv:{hash:d.hash,equal:(a,b)=>a===b,derive:()=>"q".repeat(43),exchange:()=>{throw Error("TRIAL_ONLY")}},reuseParts:true,compact:true,deferMedia:true,cacheAuth:true,cacheHead:true,deltaViews:true,recordOriented:true,binaryTransfer:d.binaryTransfer,...p03gCapacityProfile_(p)});
  function send(action,payload={},extra={}){
   profiler.begin();const started=d.nowMs(),r=JSON.parse(s.handle(JSON.stringify({apiVersion:1,requestId:d.uuid(),action,auth:token,payload,...extra}))),io=profiler.end();
   if(!r.ok)throw Error("TRIAL_"+r.code);return {r,ms:d.nowMs()-started,io};
  }
  const view=send("view.load",{includeDrafts:true,historyMode:"paged"}),v=view.r.data.shared.domain.shards.visit[0],fields={date:v.date.value,hospitalId:v.hospitalId,doctorKind:v.doctor?.kind??"none",doctorName:v.doctor?.nameSnapshot??"",cats:v.cats.map(c=>({catId:c.catId,weightGrams:c.weightGrams,regularCheck:c.regularCheck??null,body:"架空試験"})),commonBody:"架空試験"};
  if(state.phase==="create"){
   const z=send("record.create",{operationId:"trial-new-visit",type:"visit",fields},{includeView:true,historyMode:"paged",deltaBase:view.r.data.generation});
   if(!z.r.viewDelta||z.r.data.revision!==1)return no("TRIAL_RESULT_MISMATCH");
   state.measurements.record.createMs=z.ms;state.profiles.record.create=z.io;state.phase="attachment";p.set(stateKey,JSON.stringify(state));return {ok:true,code:"TRIAL_PROGRESS",data:state};
  }
  // A tiny valid JPEG-like fixture exercises actual native media and journal
  // reference publication, not upload time of a real user's large file.
  const bytes=Uint8Array.from([255,216,255,0,255,217]),upload=send("media.upload",{uploadId:"record-trial-image",name:"fixture.jpg",mime:"image/jpeg",size:bytes.length,sha256:d.hashBytes(bytes),base64:d.binaryTransfer.encode(bytes)});
  const media=upload.r.data,packet={value:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[{type:"text",text:"架空資料"}]}]}},attachments:[{id:"trial-use",attachmentId:media.id,placement:"standalone",displayMode:"card",previewSize:"medium",displayName:"fixture.jpg",rank:0}]};
  // Use the production rich codec's native attachment packet form.
  const note=send("record.create",{operationId:"trial-attachment-note",type:"note",fields:{title:"架空資料試験",scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:packet}},{includeView:true,historyMode:"paged",deltaBase:view.r.data.generation});
  const verified=send("media.readNative",{id:media.id});
  if(verified.r.data.sha256!==d.hashBytes(bytes))return no("TRIAL_RESULT_MISMATCH");
  state.measurements.record.uploadMs=upload.ms;state.measurements.record.attachmentSaveMs=note.ms;state.measurements.record.attachmentReadMs=verified.ms;
  state.profiles.record.upload=upload.io;state.profiles.record.attachmentSave=note.io;state.profiles.record.attachmentRead=verified.io;
  state.phase="done";state.performanceTargetMs=5000;
  state.regressions=Object.keys(state.measurements.legacy).filter(k=>state.measurements.record[k]>state.measurements.legacy[k]);
  state.meetsTarget=state.schemas.legacy===7&&state.schemas.record===8&&state.measurements.record.updateMs<=5000&&state.measurements.record.createMs<=5000&&state.regressions.length===0;
  state.functionalPassed=true;state.finishedAt=d.nowMs();
  p.set(stateKey,JSON.stringify(state));
  return {ok:true,code:"TRIAL_COMPLETE",data:state};
 }catch(e){return no(e?.message==="BUSY"?"BUSY":/^TRIAL_[A-Z_]+$/.test(e?.message??"")?e.message:"TRIAL_FAILED")}finally{jobLock.releaseLock()}
}
function stopNyanzRecordTrial(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzRecordTrial")ScriptApp.deleteTrigger(t)}
function tickNyanzRecordTrial(){
 const r=liveRecordTrialResume_(p03gLiveDeps_());
 if(r.code==="TRIAL_COMPLETE"||!r.ok&&r.code!=="BUSY")stopNyanzRecordTrial();console.log(JSON.stringify(r));return r;
}
function startNyanzRecordTrial(){
 const d=p03gLiveDeps_();
 const r=d.properties.get("P03L_RECORD_TRIAL_V2_ROOT_ID")?liveRecordTrialResume_(d):liveRecordTrialStep_(d,{create:true});
 if((r.ok&&r.code!=="TRIAL_COMPLETE"||r.code==="BUSY")&&!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="tickNyanzRecordTrial"))ScriptApp.newTrigger("tickNyanzRecordTrial").timeBased().everyMinutes(1).create();
 console.log(JSON.stringify(r));return r;
}
function showNyanzRecordTrial(){const r=JSON.parse(p03gLiveDeps_().properties.get("P03L_RECORD_TRIAL_V2_STATE")||"null");console.log(JSON.stringify(r));return r}

// The real migration is never started by the trial or HTTP API.
// Require the same verified portable archive generation AND disabled HTTP.
// A complete copy is not a demonstrated restore. Tie the restore receipt
// to the exact immutable source and the isolated destination HEAD.
function liveRestoreReceiptMatches_(d,{archiveId,sourceId,plan}){
 const p=d.properties;let r=null,h=null;
 try{r=JSON.parse(p.get("P03L_PORTABLE_RESTORE_RECEIPT")||"null");h=JSON.parse(p.get("P03L_PORTABLE_RESTORE_HEAD")||"null")}catch{return false}
 if(!r||!h||r.archiveId!==archiveId||r.sourceId!==sourceId||r.destinationId!==p.get("P03L_PORTABLE_RESTORE_ROOT_ID")||[archiveId,sourceId,d.rootId].includes(r.destinationId)||r.snapshotHash!==plan.snapshotHash||r.mediaHash!==plan.mediaHash)return false;
 if(JSON.stringify(r.sourceHead)!==JSON.stringify(plan.head)||JSON.stringify(r.destinationHead)!==JSON.stringify(h))return false;
 const folder=d.drive.folder(r.destinationId);
 return livePrivate_(folder,d.ownerEmail)&&folder.id===r.destinationId&&folder.name==="NyanzManager-PortableRestore-LIVE";
}
// Re-evaluate the persisted timings at the actual release gate. A partial
// or malformed state must never be treated as a successful performance test.
function liveRecordTrialPassed_(trial){
 if(trial?.release!==NYANZ_RECORD_RELEASE_||trial.phase!=="done"||trial.schemas?.legacy!==7||trial.schemas?.record!==8||trial.functionalPassed!==true||trial.meetsTarget!==true)return false;
 const legacy=trial.measurements?.legacy,record=trial.measurements?.record,valid=n=>Number.isFinite(n)&&n>=0;
 for(const k of ["viewMs","detailMs","updateMs","operationMs"])if(!valid(legacy?.[k])||!valid(record?.[k])||record[k]>legacy[k])return false;
 for(const k of ["createMs","uploadMs","attachmentSaveMs","attachmentReadMs"])if(!valid(record?.[k]))return false;
 return record.updateMs<=5000&&record.createMs<=5000;
}
function liveRecordMigration_(d,activate=false){if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};
 const p=d.properties,no=code=>({ok:false,code}),key="P03L_RECORD_MIGRATION_CHECKPOINT",oldKey="P03L_RECORD_MIGRATION_OLD_HEAD";
 try{
  if(d.mode!=="LIVE_PRIVATE"||p.get("P03L_INIT")!=="COMPLETE"||p.get("P03L_HTTP_ENABLE")!=="0")return no("HTTP_MUST_BE_DISABLED");
  const trial=JSON.parse(p.get("P03L_RECORD_TRIAL_V2_STATE")||"null");
  if(!liveRecordTrialPassed_(trial))return no("TRIAL_NOT_PASSED");
  const {service,archiveId,sourceId}=livePortableService_(d,{restore:true});
  if(sourceId!==d.rootId)return no("BACKUP_SOURCE_CHANGED");
  const plan=service.openReadPort().plan,port=createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true});
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),current=port.withLock(()=>port.readHead()),old=JSON.parse(p.get(oldKey)||"null");
  if(!same(current,plan.head)&&!(activate&&same(old,plan.head)&&current.generation===plan.head.generation+1))return no("BACKUP_SOURCE_CHANGED");
  if(!liveRestoreReceiptMatches_(d,{archiveId,sourceId,plan}))return no("RESTORE_NOT_VERIFIED");
  // Verify the completed independent archive once per pinned immutable plan.
  // Never accept an old archive or another root merely because its generation matches.
  const receiptKey="P03L_RECORD_ARCHIVE_VERIFIED",receipt=JSON.stringify({release:NYANZ_RECORD_RELEASE_,archiveId,sourceId,head:plan.head,snapshotHash:plan.snapshotHash,mediaHash:plan.mediaHash});
  if(p.get(receiptKey)!==receipt){
   const backup=service.verify({makeJournal:port=>livePortableJournal_(d,port)});if(!backup.ok)return backup;
   if(backup.data.sourceGeneration!==plan.head.generation||backup.data.snapshotHash!==plan.snapshotHash||backup.data.mediaHash!==plan.mediaHash)return no("INTEGRITY_ERROR");
   p.set(receiptKey,receipt);
  }
  const start=d.nowMs();
  const backend={...port,withLock:fn=>port.withLock(()=>{
   if(p.get("P03L_HTTP_ENABLE")!=="0"||p.get("P03L_INIT")!=="COMPLETE")throw Error("DISABLED");
   const h=port.readHead(),old=JSON.parse(p.get(oldKey)||"null");
   if(!same(h,plan.head)&&!(activate&&same(old,plan.head)&&h.generation===old.generation+1))throw Error("BACKUP_SOURCE_CHANGED");
   return fn();
  })};
  const journal=liveRecordJournal_(d,backend),getCheckpoint=()=>JSON.parse(p.get(key)||"null");
  if(!activate)return journal.recordMigrationStep({getCheckpoint,setCheckpoint:r=>p.set(key,JSON.stringify(r)),shouldYield:()=>d.nowMs()-start>=90000,maxWrites:12,maxVerify:16});
  const r=journal.activateRecordGraph({getCheckpoint,rememberSource:h=>{const raw=JSON.stringify(h),old=p.get(oldKey);if(old!==null&&old!==raw)throw Error("SOURCE_MISMATCH");p.set(oldKey,raw)}});
  if(r.ok)p.set("P03L_RECORD_FORMAT","8");return r;
 }catch(e){return no(e?.message==="BUSY"?"BUSY":e?.message==="BACKUP_SOURCE_CHANGED"?"BACKUP_SOURCE_CHANGED":"MIGRATION_STOPPED")}
}
function stopNyanzRecordMigration(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzRecordMigration")ScriptApp.deleteTrigger(t)}
function tickNyanzRecordMigration(){const r=liveRecordMigration_(p03gLiveDeps_());if(r.data?.complete||!r.ok&&r.code!=="BUSY")stopNyanzRecordMigration();console.log(JSON.stringify(r));return r}
function startNyanzRecordMigration(){
 const r=liveRecordMigration_(p03gLiveDeps_());
 if((r.ok&&!r.data?.complete||r.code==="BUSY")&&!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="tickNyanzRecordMigration"))ScriptApp.newTrigger("tickNyanzRecordMigration").timeBased().everyMinutes(1).create();
 console.log(JSON.stringify(r));return r;
}
function activateNyanzRecordMigration(){const r=liveRecordMigration_(p03gLiveDeps_(),true);console.log(JSON.stringify(r));return r}

// Existing trial only: the outer UserLock in Step_/Finish_ serializes the
// isolated trial root. A local port lock avoids contention with live HTTP,
// notification and backup jobs. Never pass this port to production code.
function liveRecordTrialResume_(d){if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};
 const p=d.properties,root=p.get("P03L_RECORD_TRIAL_V2_ROOT_ID");
 if(!root||root===d.rootId)return {ok:false,code:"UNSAFE_ROOT"};
 let held=false;
 const isolated={...d,lock:{tryLock(){if(held)return false;held=true;return true},releaseLock(){held=false}}};
 const phase=JSON.parse(p.get("P03L_RECORD_TRIAL_V2_STATE")||"null")?.phase;
 const r=["create","attachment"].includes(phase)?liveRecordTrialFinish_(isolated):liveRecordTrialStep_(isolated);
 return r.code==="TRIAL_BUSY"?{...r,code:"BUSY"}:r;
}
function resumeNyanzRecordTrial(){
 const r=liveRecordTrialResume_(p03gLiveDeps_());
 const keep=r.code==="BUSY"||r.ok&&r.code!=="TRIAL_COMPLETE";
 for(const t of ScriptApp.getProjectTriggers()){
  const name=t.getHandlerFunction();
  if(name==="tickNyanzRecordTrial"||(!keep&&name==="resumeNyanzRecordTrial"))ScriptApp.deleteTrigger(t);
 }
 if(keep&&!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="resumeNyanzRecordTrial"))
  ScriptApp.newTrigger("resumeNyanzRecordTrial").timeBased().everyMinutes(1).create();
 console.log(JSON.stringify(r));return r;
}


// One explicit owner action replaces the *incomplete job*, not its files.
// Freeze HTTP to pin the exact migration source. Never remove a valid backup,
// delete any original, change auth, or activate a new record schema here.
function liveFreshBackupPause_(d){if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};
 const p=d.properties,no=code=>({ok:false,code});
 if(d.mode!=="LIVE_PRIVATE"||p.get("P03L_INIT")!=="COMPLETE"||!["0","LIVE_PRIVATE"].includes(p.get("P03L_HTTP_ENABLE")))return no("NOT_READY");
 try{return createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true}).withLock(()=>{
  const h=JSON.parse(p.get("P03L_HEAD")||"null");
  if(!h||!Number.isSafeInteger(h.generation)||!h.manifest)return no("NOT_READY");
  const saved=p.get("P03L_FRESH_BACKUP_SOURCE");
  if(saved!==null&&saved!==JSON.stringify(h))return no("BACKUP_SOURCE_CHANGED");
  p.set("P03L_FRESH_BACKUP_SOURCE",JSON.stringify(h));
  p.set("P03L_LEGACY_BACKUP_PAUSED","YES");
  p.set("P03L_HTTP_ENABLE","0");
  return {ok:true,code:"BACKUP_SOURCE_PINNED",data:{sourceGeneration:h.generation}};
 })}catch(e){return no(e?.message==="BUSY"?"BUSY":"BACKUP_SETUP_FAILED")}
}
function liveFreshBackupStep_(d,{create=false}={}){if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};
 const p=d.properties,no=code=>({ok:false,code});
 if(p.get("P03L_LEGACY_BACKUP_PAUSED")!=="YES"||p.get("P03L_HTTP_ENABLE")!=="0")return no("HTTP_MUST_BE_DISABLED");
 const pinned=p.get("P03L_FRESH_BACKUP_SOURCE");
 if(!pinned||pinned!==p.get("P03L_HEAD"))return no("BACKUP_SOURCE_CHANGED");
 const r=livePortableCaptureStep_(d,{create});
 if(!r.ok||!r.data?.complete)return r;
 try{
  const {service,archiveId,sourceId}=livePortableService_(d,{restore:true}),plan=service.openReadPort().plan;
  if(sourceId!==d.rootId||JSON.stringify(plan.head)!==pinned||pinned!==p.get("P03L_HEAD"))return no("BACKUP_SOURCE_CHANGED");
  const verified=service.verify({makeJournal:port=>livePortableJournal_(d,port)});
  if(!verified.ok)return verified;
  if(verified.data.sourceGeneration!==plan.head.generation||verified.data.snapshotHash!==plan.snapshotHash||verified.data.mediaHash!==plan.mediaHash)return no("INTEGRITY_ERROR");
  p.set("P03L_RECORD_ARCHIVE_VERIFIED",JSON.stringify({release:NYANZ_RECORD_RELEASE_,archiveId,sourceId,head:plan.head,snapshotHash:plan.snapshotHash,mediaHash:plan.mediaHash}));
  return {ok:true,code:"FRESH_BACKUP_VERIFIED",data:{...r.data,originals:verified.data.originals,verified:true}};
 }catch(e){return no(e?.message==="BUSY"?"BUSY":"BACKUP_VERIFY_FAILED")}
}
function liveFreshBackupLog_(r){
 const x=r.data||{};console.log(JSON.stringify({ok:r.ok,code:r.code,complete:x.complete??false,verified:x.verified??false,progress:x.progress??null,total:x.total??null,originals:x.originals??null,sourceGeneration:x.sourceGeneration??null}));return r;
}
// Only aggregate counts and status leave the owner maintenance job.
// The archive identity, HEAD reference and account data remain private.
function liveFreshBackupStatus_(d){
 const p=d.properties,num=x=>Number.isSafeInteger(x)&&x>=0,read=k=>{try{return JSON.parse(p.get(k)||"null")}catch{return null}};
 const pinned=read("P03L_FRESH_BACKUP_SOURCE"),head=read("P03L_HEAD"),saved=read("P03L_FRESH_BACKUP_STATUS"),receipt=read("P03L_RECORD_ARCHIVE_VERIFIED");
 if(!pinned||!num(pinned.generation))return null;
 const sameSource=!!saved&&saved.sourceGeneration===pinned.generation&&saved.sourceHash===d.hash(JSON.stringify(pinned));
 const verified=!!receipt&&JSON.stringify(receipt.head)===JSON.stringify(pinned)&&receipt.sourceId===d.rootId&&typeof receipt.archiveId==="string"&&receipt.archiveId===p.get("P03L_PORTABLE_ROOT_ID")&&receipt.archiveId!==d.rootId&&/^[a-f0-9]{64}$/.test(receipt.snapshotHash??"")&&/^[a-f0-9]{64}$/.test(receipt.mediaHash??"");
 const checkpoint=read("P03L_PORTABLE_PROGRESS");
 const progress=sameSource&&num(saved.progress)?saved.progress:null,total=sameSource&&num(saved.total)&&progress!==null&&saved.total>=progress?saved.total:null;
 return {sourceGeneration:pinned.generation,current:JSON.stringify(head)===JSON.stringify(pinned),paused:p.get("P03L_LEGACY_BACKUP_PAUSED")==="YES",verified,progress,total,at:sameSource&&num(saved.at)?saved.at:null,code:verified?"FRESH_BACKUP_VERIFIED":sameSource&&typeof saved.code==="string"&&/^[A-Z_]{1,60}$/.test(saved.code)?saved.code:"NOT_CHECKED",checkpointPresent:!!checkpoint};
}
function liveFreshBackupRemember_(d,r){
 const p=d.properties,raw=p.get("P03L_FRESH_BACKUP_SOURCE");
 if(!raw)return;
 const h=JSON.parse(raw),sourceHash=d.hash(JSON.stringify(h)),old=liveFreshBackupStatus_(d),x=r.data??{},num=v=>Number.isSafeInteger(v)&&v>=0;
 const valid=num(x.progress)&&num(x.total)&&x.progress<=x.total&&x.sourceGeneration===h.generation;
 // BUSY or a temporary failure must not erase the last recorded counts.
 p.set("P03L_FRESH_BACKUP_STATUS",JSON.stringify({sourceGeneration:h.generation,sourceHash,at:d.nowMs(),code:r.code??"MAINTENANCE",progress:valid?x.progress:old?.progress??null,total:valid?x.total:old?.total??null}));
}
function showNyanzFreshBackup(){const r=liveFreshBackupStatus_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
function tickNyanzFreshBackup(){
 const d=p03gLiveDeps_(),r=liveFreshBackupStep_(d,{create:true});
 // Do not contend with or overwrite the checkpoint of another active run.
 if(r.code!=="BUSY")liveFreshBackupRemember_(d,r);
 if(r.code==="FRESH_BACKUP_VERIFIED"||!r.ok&&r.code!=="BUSY")for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzFreshBackup")ScriptApp.deleteTrigger(t);
 return liveFreshBackupLog_(r);
}
function startNyanzFreshBackup(){
 const d=p03gLiveDeps_(),p=liveFreshBackupPause_(d);if(!p.ok)return liveFreshBackupLog_(p);
 for(const t of ScriptApp.getProjectTriggers())if(["tickNyanzLiveBackup","tickNyanzPortableBackup"].includes(t.getHandlerFunction()))ScriptApp.deleteTrigger(t);
 // Install the retry before the first potentially long copy invocation.
 if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="tickNyanzFreshBackup"))ScriptApp.newTrigger("tickNyanzFreshBackup").timeBased().everyMinutes(1).create();
 return tickNyanzFreshBackup();
}
// The old copy is deliberately retained. This operation can be invoked if
// the owner chooses to postpone migration and return to normal service.
function resumeNyanzLegacyBackup(){if(!nfLegacyAllowed_(p03gLiveDeps_()))return {ok:false,code:"DISABLED"};
 const d=p03gLiveDeps_(),p=d.properties;
 for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzFreshBackup")ScriptApp.deleteTrigger(t);
 try{createDrivePort(d).withLock(()=>{p.remove("P03L_LEGACY_BACKUP_PAUSED");p.remove("P03L_FRESH_BACKUP_SOURCE")});const r=enableNyanzLive();if(!r.ok)return r;return installNyanzLiveMaintenance()}catch(e){return {ok:false,code:e?.message==="BUSY"?"BUSY":"MAINTENANCE"}}
}


// Owner-only, resumable derivative warmup. Never changes record HEAD or
// originals. Google Drive may not have generated a thumbnail for every file.
function liveThumbnailBatch_(d,port,journal,{reset=false,maxFiles=4,budgetMs=40000}={}){
 const p=d.properties,key="P03L_THUMBNAIL_WARMUP_STATUS",no=code=>({ok:false,code}),started=d.nowMs();
 const eligible=m=>m.mime.startsWith("image/")||m.mime==="application/pdf"||m.mime.startsWith("video/");
 const a=journal.readMediaCurrent("fixture-admin");if(!a.ok)return a;
 const b=journal.readMediaCurrent("fixture-member");if(!b.ok)return b;
 if(a.data.generation!==b.data.generation)return no("STALE_GENERATION");
 const generation=a.data.generation,all=new Map();
 for(const m of [...a.data.media,...b.data.media]){
  if(all.has(m.id)&&JSON.stringify(all.get(m.id))!==JSON.stringify(m))return no("INTEGRITY_ERROR");
  all.set(m.id,m);
 }
 const rows=[...all.values()].filter(eligible).sort((x,y)=>x.id.localeCompare(y.id)),catalogue=d.hash(JSON.stringify(rows.map(m=>[m.id,m.sha256])));
 let s=null;try{s=JSON.parse(p.get(key)||"null")}catch{}
 const valid=n=>Number.isSafeInteger(n)&&n>=0;
 if(reset||!s||s.catalogue!==catalogue||s.total!==rows.length||![s.checked,s.cached,s.native,s.unavailable].every(valid)||s.checked!==s.cached+s.native+s.unavailable||s.checked>s.total)
  s={generation,catalogue,total:rows.length,checked:0,cached:0,native:0,unavailable:0,excluded:all.size-rows.length,at:started};
 s.generation=generation;s.excluded=all.size-rows.length;
 const summary=()=>({generation:s.generation,total:s.total,checked:s.checked,cached:s.cached,native:s.native,unavailable:s.unavailable,excluded:s.excluded,complete:s.checked===s.total,at:s.at});
 const save=()=>{s.at=d.nowMs();p.set(key,JSON.stringify(s))};
 const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,"0")).join("");
 function checkCached(raw,m){
  if(raw===null)return false;const v=JSON.parse(raw);
  if(!liveExact_(v,["schema","originalId","originalSha","hex","sha256"])||v.schema!==1||v.originalId!==m.id||v.originalSha!==m.sha256||typeof v.hex!=="string"||v.hex.length<12||v.hex.length>98304||v.hex.length%2||!/^ffd8ff[0-9a-f]+$/.test(v.hex)||d.hash(v.hex)!==v.sha256)throw Error("INTEGRITY_ERROR");
  const bytes=Uint8Array.from(v.hex.match(/../g),x=>parseInt(x,16));if(p03gDetectMedia_(bytes)?.mime!=="image/jpeg")throw Error("INTEGRITY_ERROR");
  return true;
 }
 try{
  save();if(reset)p.remove("P03L_THUMBNAIL_WARMUP_RESCAN");
  for(let count=0;s.checked<rows.length&&count<maxFiles&&(count===0||d.nowMs()-started<budgetMs);count++){
   const m=rows[s.checked],name=d.hash(JSON.stringify([m.id,m.sha256]));
   const cached=port.withLock(()=>{if(port.readHead().generation!==generation)throw Error("STALE_GENERATION");return checkCached(port.readDerived(name),m)});
   let outcome;
   if(cached)outcome="cached";
   else{
    const z=journal.readOriginalThumbnail(m.id,generation);
    if(!z.ok){if(z.code!=="THUMBNAIL_NOT_FOUND")return z;outcome="unavailable"}
    else if(z.data.mime==="image/jpeg"&&z.data.bytes.length<=48*1024){
     const bytes=hex(z.data.bytes),value=JSON.stringify({schema:1,originalId:m.id,originalSha:m.sha256,hex:bytes,sha256:d.hash(bytes)});
     port.withLock(()=>{if(port.readHead().generation!==generation)throw Error("STALE_GENERATION");checkCached(port.writeDerived(name,value),m)});
     outcome="cached";
    }else outcome="native";
   }
   s[outcome]++;s.checked++;save();
  }
  return {ok:true,code:s.checked===s.total?"THUMBNAIL_CHECK_COMPLETE":"THUMBNAIL_CHECK_PROGRESS",data:summary()};
 }catch(e){return {ok:false,code:["BUSY","STALE_GENERATION","INTEGRITY_ERROR"].includes(e?.message)?e.message:"THUMBNAIL_CHECK_FAILED",data:summary()}}
}
function liveThumbnailWarmup_(d,{reset=false}={}){if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};
 const p=d.properties;
 if(d.mode!=="LIVE_PRIVATE"||p.get("P03L_INIT")!=="COMPLETE"||p.get("P03L_HTTP_ENABLE")!=="LIVE_PRIVATE"||d.nativeOriginals!==true)return {ok:false,code:"NOT_READY"};
 if(reset)p.set("P03L_THUMBNAIL_WARMUP_RESCAN","YES");
 const lock=LockService.getUserLock();if(!lock.tryLock(1000))return {ok:false,code:"BUSY"};
 try{const port=createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true});return liveThumbnailBatch_(d,port,liveRecordJournal_(d,port),{reset:p.get("P03L_THUMBNAIL_WARMUP_RESCAN")==="YES"})}
 finally{lock.releaseLock()}
}
function stopNyanzThumbnailWarmup(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzThumbnailWarmup")ScriptApp.deleteTrigger(t)}
function tickNyanzThumbnailWarmup(){
 const d=p03gLiveDeps_(),r=liveThumbnailWarmup_(d);
 if((r.data?.complete&&d.properties.get("P03L_THUMBNAIL_WARMUP_RESCAN")!=="YES")||!r.ok&&!["BUSY","STALE_GENERATION"].includes(r.code))stopNyanzThumbnailWarmup();
 console.log(JSON.stringify(r));return r;
}
function startNyanzThumbnailWarmup(){
 const r=liveThumbnailWarmup_(p03gLiveDeps_(),{reset:true});
 if((r.ok&&!r.data?.complete||["BUSY","STALE_GENERATION"].includes(r.code))&&!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="tickNyanzThumbnailWarmup"))ScriptApp.newTrigger("tickNyanzThumbnailWarmup").timeBased().everyMinutes(5).create();
 console.log(JSON.stringify(r));return r;
}
function liveThumbnailStatus_(d){
 const p=d.properties,num=n=>Number.isSafeInteger(n)&&n>=0;
 let s=null,h=null;try{s=JSON.parse(p.get("P03L_THUMBNAIL_WARMUP_STATUS")||"null");h=JSON.parse(p.get("P03L_HEAD")||"null")}catch{}
 if(!s||![s.generation,s.total,s.checked,s.cached,s.native,s.unavailable,s.excluded,s.at].every(num)||s.checked!==s.cached+s.native+s.unavailable||s.checked>s.total)return null;
 return {generation:s.generation,total:s.total,checked:s.checked,cached:s.cached,native:s.native,unavailable:s.unavailable,excluded:s.excluded,at:s.at,complete:s.checked===s.total,current:h?.generation===s.generation};
}
function showNyanzThumbnailWarmup(){const s=liveThumbnailStatus_(p03gLiveDeps_());console.log(JSON.stringify(s));return s}


// One read-only owner report. No emails, IDs, token, record bodies or hashes
// appear in the result. This is a status snapshot, not authorization to migrate.
function liveReleaseStatus_(d){
 const p=d.properties,read=k=>{try{return JSON.parse(p.get(k)||"null")}catch{return null}},num=x=>Number.isSafeInteger(x)&&x>=0?x:null;
 const head=read("P03L_HEAD"),trial=read("P03L_RECORD_TRIAL_V2_STATE"),checkpoint=read("P03L_RECORD_MIGRATION_CHECKPOINT");
 let schema=null,schemaCode="NOT_READY",restoreVerified=false,restoreCode="NOT_READY";
 if(head&&d.mode==="LIVE_PRIVATE"&&p.get("P03L_INIT")==="COMPLETE"){
  try{const port=createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true});schema=liveRecordTrialSchema_(d,port);schemaCode="OK"}catch(e){schemaCode=e?.message==="BUSY"?"BUSY":"SCHEMA_UNCONFIRMED"}
 }
 const fresh=liveFreshBackupStatus_(d),receipt=read("P03L_PORTABLE_RESTORE_RECEIPT"),source=read("P03L_FRESH_BACKUP_SOURCE"),archive=read("P03L_RECORD_ARCHIVE_VERIFIED");
 if(receipt&&source&&archive&&p.get("P03L_PORTABLE_ROOT_ID")===archive.archiveId&&JSON.stringify(archive.head)===JSON.stringify(source)){
  try{restoreVerified=liveRestoreReceiptMatches_(d,{archiveId:archive.archiveId,sourceId:archive.sourceId,plan:{head:source,snapshotHash:archive.snapshotHash,mediaHash:archive.mediaHash}});restoreCode=restoreVerified?"OK":"RESTORE_NOT_VERIFIED"}catch{restoreCode="RESTORE_UNCONFIRMED"}
 }
 const trialPassed=liveRecordTrialPassed_(trial);
 const metrics={};for(const phase of ["legacy","record"]){const v=trial?.measurements?.[phase];if(v)metrics[phase]=Object.fromEntries(["viewMs","detailMs","updateMs","operationMs","createMs","uploadMs","attachmentSaveMs","attachmentReadMs"].filter(k=>num(v[k])!==null).map(k=>[k,v[k]]))}
 const profiles={};
 for(const phase of ["legacy","record"]){
  const src=trial?.profiles?.[phase];if(!src)continue;
  const operations={};for(const op of ["view","detail","update","operation","create","upload","attachmentSave","attachmentRead"]){
   if(!src[op])continue;const timings={};
   // Only documented adapter method names and numeric counters are exported.
   for(const method of ["folder","empty","file","readText","createJson","readBinary","createBinary","renameBinary","filesByName","copyFile","readThumbnail","thumbnail"]){
    const v=src[op][method];if(v&&num(v.calls)!==null&&num(v.ms)!==null)timings[method]={calls:v.calls,ms:v.ms};
   }
   operations[op]=timings;
  }profiles[phase]=operations;
 }
 const regressions=["viewMs","detailMs","updateMs","operationMs"].filter(k=>num(metrics.legacy?.[k])!==null&&num(metrics.record?.[k])!==null&&metrics.record[k]>metrics.legacy[k]);
 const http=p.get("P03L_HTTP_ENABLE")==="LIVE_PRIVATE"?"enabled":p.get("P03L_HTTP_ENABLE")==="0"?"disabled":"unknown";
 return {http,storage:{generation:num(head?.generation),schema,schemaCode,recordFormat:p.get("P03L_RECORD_FORMAT")==="8"?8:null},fresh,restore:{verified:restoreVerified,code:restoreCode},trial:{phase:["baseline","legacy","migrate","record","create","attachment","done"].includes(trial?.phase)?trial.phase:null,passed:trialPassed,functionalPassed:trial?.functionalPassed===true,schemas:{legacy:num(trial?.schemas?.legacy),record:num(trial?.schemas?.record)},metrics,profiles,regressions},migration:{checkpointPresent:!!checkpoint},thumbnails:liveThumbnailStatus_(d),readyToPrepareMigration:http==="disabled"&&schema===7&&fresh?.verified===true&&fresh.current===true&&restoreVerified&&trialPassed};
}
function showNyanzReleaseStatus(){const r=liveReleaseStatus_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}


const nyanzLiveTransport_=(()=>{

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

const nyanzLiveStage_=(()=>{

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

const nyanzLiveJournal_=(()=>{
const {validateSnapshot,originalNamePlan}=M2;
// Native persistence: a stable document per business record, history entry,
// replay receipt, setting, notification, draft and media reference.
// Snapshot shape only describes logical schema/order, not a lookup index.

const plain=v=>!!v&&typeof v==="object"&&!Array.isArray(v),id=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(v),gen=v=>Number.isSafeInteger(v)&&v>=0,sha=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v),copy=v=>JSON.parse(JSON.stringify(v)),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),ok=data=>({ok:true,data}),no=code=>({ok:false,code}),fail=code=>{throw Error(code)},assert=(x,code="INTEGRITY_ERROR")=>{if(!x)fail(code)};
const groups=["domain","medical","notes"],actors=["fixture-admin","fixture-member"],rowKey=g=>g==="domain"?"shards":"records",opKey=g=>g==="domain"?"operations":"ops",recordId=(t,k)=>"r-"+t+"-"+k,opId=(g,k)=>"o-"+g+"-"+k,mediaId=k=>"m-"+k;
const metaKeys=["id","name","mime","ext","size","sha256"],clean=m=>Object.fromEntries(metaKeys.map(k=>[k,m[k]]));
const allKinds=["head","record","history","concernHistory","conflict","operation","setting","notification","draft","media","aux"];
function createNativeFirestoreJournal({store,backend,mode,hash,hashBytes,byteSize,detectMedia,requestScope=()=>null,leanHead=false,maxCommittedBytes=24*1024*1024,maxCommittedCount=100,maxOriginalBytes=12*1024*1024}){
 assert(mode==="LIVE_PRIVATE"&&store&&backend&&[store.get,store.getMany,store.query,store.commit,backend.withLock,hash,hashBytes,byteSize,detectMedia].every(f=>typeof f==="function"),"DISABLED");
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

const nyanzLiveArchive_=(()=>{
const {validateSnapshot}=M2;
// Logical, database-independent archive. No auth secrets or physical DB IDs
// in exported snapshot. Named immutable files can be downloaded/re-uploaded.

const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x),digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x),int=x=>Number.isSafeInteger(x)&&x>=0,clone=x=>JSON.parse(JSON.stringify(x)),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fail=code=>{throw Error(code)},assert=(x,code="INTEGRITY_ERROR")=>{if(!x)fail(code)},ok=data=>({ok:true,data}),no=code=>({ok:false,code});
const metaKeys=["id","name","mime","ext","size","sha256"],clean=m=>Object.fromEntries(metaKeys.map(k=>[k,m[k]]));
const groups=["domain","medical","notes","notifications","drafts"],safeMax=16*1024*1024;
// Capture inventory and logical snapshot under one lock; old adapters remain readable.
function readPortableSource(journal){if(typeof journal.readPortableCurrent==="function")return journal.readPortableCurrent();const i=journal.portableInventory();if(!i.ok)return i;const d=journal.readCurrent({metadataOnly:true});return d.ok?ok({...d.data,inventory:i.data}):d}
function createLogicalArchive({archive,sourceId,archiveId,hash,hashBytes,byteSize,now=()=>new Date().toISOString(),withRunLock=fn=>fn(),onError=()=>{}}){
 assert(id(sourceId)&&id(archiveId)&&sourceId!==archiveId&&archive&&[archive.readText,archive.putText,archive.readBinary,archive.putBinary,hash,hashBytes,byteSize,withRunLock,now].every(f=>typeof f==="function"),"INVALID_CONFIG");
 const guard=fn=>{try{return withRunLock(fn)}catch(e){onError(e);return no(/^[A-Z_]{3,50}$/.test(e.message||"")?e.message:"MAINTENANCE")}};
 const name=(run,part)=>{assert(id(run));return "nyanz-"+run+"-"+part+".json"};
 const bin=m=>"original-"+m.sha256+"."+m.ext;
 const provider=typeof archive.inspectOriginal==="function"&&typeof archive.copyOriginal==="function"&&typeof archive.readOriginalRange==="function";
 const rawOK=(r,m)=>r&&id(r.key)&&r.bytes===m.size&&r.sha256===m.sha256;
 function verifyMeta(m){assert(plain(m)&&Object.keys(m).length===6&&metaKeys.every(k=>Object.hasOwn(m,k))&&id(m.id)&&m.id.startsWith("local-")&&typeof m.name==="string"&&m.name.length>0&&m.name.length<=180&&!/[\x00-\x1f\x7f\\/:*?"<>|]/.test(m.name)&&typeof m.mime==="string"&&/^[a-z0-9]{1,8}$/.test(m.ext)&&int(m.size)&&m.size>0&&(provider||m.size<=24*1024*1024)&&digest(m.sha256))}
 function index(snapshot,media){assert(plain(snapshot)&&Array.isArray(media)&&media.length<=10000,"SIZE_LIMIT");const ids=new Set(),needed=new Set();let size=0;for(const m of media){verifyMeta(m);assert(!ids.has(m.id));ids.add(m.id);size+=m.size}
 assert(Number.isSafeInteger(size)&&(provider||size<=2*1024**3),"SIZE_LIMIT");function walk(x){if(!x||typeof x!=="object")return;if(Object.hasOwn(x,"attachmentId")&&!["sample-photo","sample-pdf","sample-video"].includes(x.attachmentId))needed.add(x.attachmentId);for(const v of Object.values(x))walk(v)}walk(snapshot);assert(needed.size===ids.size&&[...needed].every(v=>ids.has(v)),"MEDIA_NOT_CONNECTED");validateSnapshot(snapshot,ids);
 return {snapshotHash:hash(JSON.stringify(snapshot)),mediaHash:hash(JSON.stringify(media)),originalBytes:size}}
 function write(name,text){assert(typeof text==="string"&&byteSize(text)<=safeMax,"SIZE_LIMIT");const old=archive.readText(name);if(old!==null){assert(old===text);return}archive.putText(name,text);assert(archive.readText(name)===text,"WRITE_FAILED")}
 function parse(filename){const raw=archive.readText(filename);if(raw===null)return null;assert(typeof raw==="string"&&byteSize(raw)<=safeMax,"SIZE_LIMIT");try{return JSON.parse(raw)}catch{fail("INTEGRITY_ERROR")}}
 function load(run,{complete=true}={}){
  const m=parse(name(run,"manifest"));if(!m)fail("NOT_READY");
  assert(m.format==="nyanz-logical-v1"&&m.run===run&&id(m.sourceId)&&int(m.sourceGeneration)&&digest(m.snapshotHash)&&digest(m.mediaHash)&&Array.isArray(m.media)&&Array.isArray(m.parts)&&Number.isFinite(Date.parse(m.createdAt)));
  const snapshot={schemaVersion:m.schemaVersion,mode:m.mode};const seen=new Set();
  for(const p of m.parts){assert(groups.includes(p.kind)&&!seen.has(p.kind)&&digest(p.sha256)&&int(p.bytes)&&p.bytes<=safeMax);seen.add(p.kind);const raw=archive.readText(name(run,p.kind));assert(typeof raw==="string"&&byteSize(raw)===p.bytes&&hash(raw)===p.sha256);try{snapshot[p.kind]=JSON.parse(raw)}catch{fail("INTEGRITY_ERROR")}}
  assert(groups.slice(0,4).every(k=>seen.has(k)));const h=index(snapshot,m.media);assert(h.snapshotHash===m.snapshotHash&&h.mediaHash===m.mediaHash&&h.originalBytes===m.originalBytes);
  const manifestHash=hash(JSON.stringify(m));if(complete){const z=parse(name(run,"complete"));assert(z&&z.format===m.format&&z.manifestHash===manifestHash&&z.originals===m.media.length,"NOT_READY")}
  return {manifest:m,manifestHash,snapshot,media:m.media}
 }
 function original(m){verifyMeta(m);if(provider){const raw=archive.inspectOriginal(bin(m),m);if(raw===null)return null;assert(rawOK(raw,m));return {...m,raw}}const b=archive.readBinary(bin(m));if(b===null)return null;assert(b instanceof Uint8Array&&b.length===m.size&&hashBytes(b)===m.sha256);return {...m,bytes:b}}
 function sourcePlan(run,journal){
  const d=readPortableSource(journal);if(!d.ok)return d;
  const {inventory:inv,snapshot,media,generation}=d.data,h=index(snapshot,media.map(clean));assert(generation===inv.head.generation&&h.snapshotHash===inv.snapshotHash&&h.mediaHash===inv.mediaHash,"STALE_GENERATION");
  const originals=new Map(inv.entries.filter(e=>e.kind==="original").map(e=>[e.meta.id,e]));
  const refs=media.map(clean).map(m=>{const row=originals.get(m.id);assert(row&&same(row.meta,m)&&row.ref.sha256===m.sha256&&row.ref.bytes===m.size,"NATIVE_ORIGINAL_REQUIRED");return {meta:m,ref:row.ref}});
  const parts=groups.filter(k=>Object.hasOwn(snapshot,k)).map(kind=>{const raw=JSON.stringify(snapshot[kind]);assert(byteSize(raw)<=safeMax,"SIZE_LIMIT");return {kind,bytes:byteSize(raw),sha256:hash(raw)}});
  // Persist plain JSON per logical group; manifest written last. If interrupted
  // before manifest, the same source generation can be retried without overwrite.
  for(const p of parts)write(name(run,p.kind),JSON.stringify(snapshot[p.kind]));
  const m={format:"nyanz-logical-v1",run,sourceId,sourceGeneration:generation,sourceHeadHash:hash(JSON.stringify(inv.head)),createdAt:now(),schemaVersion:snapshot.schemaVersion,mode:snapshot.mode,...h,parts,media:media.map(clean)};
  write(name(run,"capture-plan"),JSON.stringify({sourceHead:inv.head,refs}));
  write(name(run,"manifest"),JSON.stringify(m));return ok(m)
 }
 function captureStep({run,sourceJournal,sourcePort,maxFiles=4,offset=0}={}){
  return guard(()=>{
   assert(id(run)&&sourceJournal&&sourcePort&&int(maxFiles)&&maxFiles>=1&&maxFiles<=20,"INVALID_CONFIG");
   const manifestName=name(run,"manifest");if(archive.readText(manifestName)===null){assert(archive.readText(name(run,"complete"))===null);const z=sourcePlan(run,sourceJournal);if(!z.ok)return z}
   const x=load(run,{complete:false}),m=x.manifest;assert(m.sourceId===sourceId,"SOURCE_MISMATCH");const plan=parse(name(run,"capture-plan"));assert(plan&&hash(JSON.stringify(plan.sourceHead))===m.sourceHeadHash&&Array.isArray(plan.refs)&&plan.refs.length===m.media.length);
   for(let i=0;i<m.media.length;i++){const e=plan.refs[i],v=m.media[i];assert(same(e.meta,v)&&id(e.ref.key)&&e.ref.sha256===v.sha256&&e.ref.bytes===v.size)}
   const complete=parse(name(run,"complete"));if(complete){assert(complete.format===m.format&&complete.manifestHash===x.manifestHash&&complete.originals===m.media.length,"INTEGRITY_ERROR");return ok({complete:true,progress:m.media.length,total:m.media.length,sourceGeneration:m.sourceGeneration})}
   // A saved cursor skips prior work. Recheck all immutable receipts before marking complete.
   assert(int(offset)&&offset<=plan.refs.length,"INVALID_REFERENCE");
   const receiptValue=meta=>({id:meta.id,sha256:meta.sha256,size:meta.size});
   const receiptFor=meta=>parse(name(run,"verified-"+meta.id));
   if(offset>0){const meta=plan.refs[offset-1].meta,seen=receiptFor(meta);if(seen===null)offset=0;else assert(same(seen,receiptValue(meta)))}
   let progress=offset,copied=0;
   for(let i=offset;i<plan.refs.length;i++){const e=plan.refs[i],meta=e.meta,receipt=name(run,"verified-"+meta.id),seen=receiptFor(meta);
    if(seen){assert(same(seen,{id:meta.id,sha256:meta.sha256,size:meta.size}));progress++;continue}
    if(copied>=maxFiles)break;
    let bytes=original(meta);if(!bytes&&provider){assert(typeof sourcePort.verifyOriginal==="function"&&sourcePort.withLock(()=>sourcePort.verifyOriginal(e.ref,meta))===true,"ORIGINAL_INTEGRITY");const raw=archive.copyOriginal(bin(meta),e.ref,meta);assert(rawOK(raw,meta),"WRITE_FAILED");bytes=original(meta);assert(bytes,"WRITE_FAILED")}if(!bytes){const b=sourcePort.withLock(()=>sourcePort.getOriginal(e.ref,meta));assert(b instanceof Uint8Array&&b.length===meta.size&&hashBytes(b)===meta.sha256);
     archive.putBinary(bin(meta),b,meta.mime);bytes=original(meta);assert(bytes,"WRITE_FAILED")}
    write(receipt,JSON.stringify({id:meta.id,sha256:meta.sha256,size:meta.size}));progress++;copied++;
   }
   if(progress===m.media.length){if(offset>0){for(let i=0;i<offset;i++){const meta=plan.refs[i].meta,seen=receiptFor(meta);if(seen===null){progress=i;break}assert(same(seen,receiptValue(meta)))}}if(progress===m.media.length)write(name(run,"complete"),JSON.stringify({format:m.format,manifestHash:x.manifestHash,originals:progress}))}
   return ok({complete:progress===m.media.length,progress,total:m.media.length,sourceGeneration:m.sourceGeneration,copied})
  })
 }
 function verifyReceipt(x,m){return {manifestHash:x.manifestHash,id:m.id,sha256:m.sha256,size:m.size}}
 function verified(x,run){
  const receipt=parse(name(run,"integrity"));if(receipt===null)return false;
  assert(same(receipt,{manifestHash:x.manifestHash,originals:x.media.length}));
  for(const m of x.media)assert(same(parse(name(run,"integrity-"+m.id)),verifyReceipt(x,m)));
  return true
 }
 function verifyReady(run){return guard(()=>{const x=load(run);return verified(x,run)?ok({sourceGeneration:x.manifest.sourceGeneration,snapshotHash:x.manifest.snapshotHash,mediaHash:x.manifest.mediaHash}):no("BACKUP_NOT_VERIFIED")})}
 function verifyStep(run,offset=0,limit=4,{sequential=false}={}){return guard(()=>{
  const x=load(run);assert(int(offset)&&offset<=x.media.length&&int(limit)&&limit>=1&&limit<=20,"INVALID_REFERENCE");const end=Math.min(x.media.length,offset+limit);
  for(const m of x.media.slice(offset,end)){assert(original(m),"MEDIA_NOT_CONNECTED");write(name(run,"integrity-"+m.id),JSON.stringify(verifyReceipt(x,m)))}
  let progress=0;if(sequential&&offset>0&&end<x.media.length){const m=x.media[offset-1],receipt=parse(name(run,"integrity-"+m.id));if(receipt!==null){assert(same(receipt,verifyReceipt(x,m)));progress=end}}
  if(progress===0){for(const m of x.media){const receipt=parse(name(run,"integrity-"+m.id));if(receipt===null)break;assert(same(receipt,verifyReceipt(x,m)));progress++}}
  if(progress===x.media.length)write(name(run,"integrity"),JSON.stringify({manifestHash:x.manifestHash,originals:progress}));
  return ok({complete:progress===x.media.length,progress,total:x.media.length,sourceGeneration:x.manifest.sourceGeneration,snapshotHash:x.manifest.snapshotHash,mediaHash:x.manifest.mediaHash})
 })}
 // CSV is a convenience export, not a substitute for the full JSON archive.
 // Prefix spreadsheet formula candidates and quote all fields (RFC 4180).
 function exportCsv(run){return guard(()=>{
  const x=load(run),cell=value=>{let s=String(value??"");if(/^[\t\r\n ]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
  const lines=[["group","type","id","revision","deletedAt","title","record_json"].map(cell).join(",")];
  for(const k of ["domain","medical","notes"])for(const records of Object.values(x.snapshot[k][k==="domain"?"shards":"records"]))for(const r of records)lines.push([k,r.type,r.id,r.revision,r.deletedAt,r.title??r.name??r.courseName??"",JSON.stringify(r)].map(cell).join(","));
  return ok({csv:"\uFEFF"+lines.join("\r\n")+"\r\n",records:lines.length-1,sourceGeneration:x.manifest.sourceGeneration})
 })}
 function exportJson(run){return guard(()=>{const x=load(run);return ok({snapshot:x.snapshot,media:x.media,manifest:x.manifest})})}
 // An already fully verified migration can resume from its immutable archive
 // while the frozen source HEAD still matches the saved plan. Final checks
 // still read the original source and verify every archive receipt.
 function readPinnedMigration(run,plan){return guard(()=>{
  const x=load(run),m=x.manifest,p=parse(name(run,"capture-plan")),receipt=parse(name(run,"integrity"));
  assert(plan.run===run&&plan.sourceId===sourceId&&m.sourceId===sourceId&&m.sourceGeneration===plan.head.generation&&m.sourceHeadHash===hash(JSON.stringify(plan.head))&&m.snapshotHash===plan.snapshotHash&&m.mediaHash===plan.mediaHash,"BACKUP_SOURCE_MISMATCH");
  assert(same(receipt,{manifestHash:x.manifestHash,originals:x.media.length}),"BACKUP_NOT_VERIFIED");
  assert(p&&same(p.sourceHead,plan.head)&&Array.isArray(p.refs)&&p.refs.length===x.media.length,"BACKUP_SOURCE_MISMATCH");
  for(let i=0;i<x.media.length;i++){const e=p.refs[i],v=x.media[i];assert(e&&same(e.meta,v)&&e.ref&&id(e.ref.key)&&e.ref.sha256===v.sha256&&e.ref.bytes===v.size,"BACKUP_SOURCE_MISMATCH")}
  return ok({snapshot:x.snapshot,media:x.media,entries:p.refs.map(e=>({kind:"original",meta:e.meta,ref:e.ref}))})
 })}
 function restoreStep({run,destinationId,destinationJournal,emptyDestination,selection=null,providerChecksum=false,restoreOriginal=null}={}){
  return guard(()=>{
   assert(id(destinationId)&&![sourceId,archiveId].includes(destinationId)&&destinationJournal&&typeof emptyDestination==="function","UNSAFE_ROOT");const x=load(run);assert(destinationId!==x.manifest.sourceId,"UNSAFE_ROOT");
   const y=selection===null?x:selectSnapshot(x,selection);const expected=y.media.map(clean);
   let z=destinationJournal.initializeStep(y.snapshot,expected,null,{emptyDestination});if(!z.ok)return z;
   if(!z.data.complete&&z.data.next!==null){const m=expected.find(v=>v.id===z.data.next);assert(m);const b=original(m);assert(b,"MEDIA_NOT_CONNECTED");if(provider){assert(typeof restoreOriginal==="function","NOT_IMPLEMENTED");const raw=restoreOriginal(b.raw,m);assert(rawOK(raw,m)&&raw.key!==b.raw.key,"RESTORE_MISMATCH");z=destinationJournal.initializeStep(y.snapshot,expected,{...m,raw},{emptyDestination,reuseRaw:true,providerChecksum:true})}else z=destinationJournal.initializeStep(y.snapshot,expected,b,{emptyDestination,providerChecksum})}
   if(!z.ok||!z.data.complete)return z;
   const actual=destinationJournal.readCurrent({metadataOnly:true});if(!actual.ok)return actual;assert(same(actual.data.snapshot,y.snapshot)&&same(actual.data.media.map(clean),expected));
   return ok({...z.data,sourceGeneration:x.manifest.sourceGeneration,snapshotHash:hash(JSON.stringify(y.snapshot)),selected:selection===null?null:y.selected})
  })
 }
 function previewSelection(run,selection){return guard(()=>{const x=load(run),y=selectSnapshot(x,selection);return ok({selected:y.selected,dependencies:y.dependencies,originals:y.media.length})})}
 function status(run){return guard(()=>{const m=parse(name(run,"manifest"));if(!m)return ok({complete:false,progress:0,total:null});const x=load(run,{complete:false}),progress=x.media.filter(a=>parse(name(run,"verified-"+a.id))!==null).length;const complete=archive.readText(name(run,"complete"))!==null;if(complete)load(run);return ok({complete,progress,total:x.media.length,sourceGeneration:m.sourceGeneration,originalBytes:m.originalBytes,createdAt:m.createdAt})})}
 // Browser compatibility: keep existing ZIP contract, including sorted media
 // digest. Archive's original media order and digest remain unchanged.
 function browserExport(run){const x=load(run);const raw=JSON.stringify(x.snapshot),media=x.media.slice().sort((a,b)=>a.id.localeCompare(b.id)),bytes=byteSize(raw);assert(raw.length<=64*1024*1024&&bytes+x.manifest.originalBytes<=256*1024*1024,"SIZE_LIMIT");return {x,raw,media,bytes}}
 function exportManifest(run){return guard(()=>{const {x,raw,media,bytes}=browserExport(run);return ok({sourceGeneration:x.manifest.sourceGeneration,createdAt:x.manifest.createdAt,snapshotHash:hash(raw),mediaHash:hash(JSON.stringify(media)),snapshotUnits:raw.length,snapshotBytes:bytes,originals:media.length,media})})}
 function exportSnapshot(run,offset){return guard(()=>{const {raw}=browserExport(run);assert(int(offset)&&offset<raw.length&&offset%(512*1024)===0,"INVALID_REFERENCE");const text=raw.slice(offset,offset+512*1024);return ok({offset,text,eof:offset+text.length===raw.length})})}
 // The export client validates the full snapshot separately. Each original range
 // validates the immutable manifest/receipt and original only; no unrelated JSON reads.
 function exportMediaManifest(run){
  const m=parse(name(run,"manifest"));if(!m)fail("NOT_READY");
  assert(m.format==="nyanz-logical-v1"&&m.run===run&&id(m.sourceId)&&int(m.sourceGeneration)&&digest(m.snapshotHash)&&digest(m.mediaHash)&&Array.isArray(m.media)&&m.media.length<=10000&&Array.isArray(m.parts)&&Number.isFinite(Date.parse(m.createdAt)));
  const z=parse(name(run,"complete"));assert(z&&z.format===m.format&&z.manifestHash===hash(JSON.stringify(m))&&z.originals===m.media.length,"NOT_READY");
  const ids=new Set();let total=0;for(const v of m.media){verifyMeta(v);assert(!ids.has(v.id));ids.add(v.id);total+=v.size}
  assert(Number.isSafeInteger(total)&&total===m.originalBytes&&hash(JSON.stringify(m.media))===m.mediaHash);
  const seen=new Set();let partBytes=0;for(const p of m.parts){assert(groups.includes(p.kind)&&!seen.has(p.kind)&&digest(p.sha256)&&int(p.bytes)&&p.bytes<=safeMax);seen.add(p.kind);partBytes+=p.bytes}
  assert(groups.slice(0,4).every(k=>seen.has(k)));assert(partBytes+total<=256*1024*1024,"SIZE_LIMIT");
  return m;
 }
 function exportOriginal(run,key,offset){return guard(()=>{const x=exportMediaManifest(run),m=x.media.find(v=>v.id===key);assert(m,"NOT_FOUND");assert(int(offset)&&offset<m.size&&offset%(1024*1024)===0,"INVALID_REFERENCE");const o=original(m);assert(o,"MEDIA_NOT_CONNECTED");const end=Math.min(m.size,offset+1024*1024),bytes=provider?archive.readOriginalRange(o.raw,m,offset,end-offset):o.bytes.subarray(offset,end);assert(bytes instanceof Uint8Array&&bytes.length===end-offset);const hex=Array.from(bytes,v=>v.toString(16).padStart(2,"0")).join("");return ok({id:key,offset,hex,eof:end===m.size})})}
 function catalogue(run,offset,limit){return guard(()=>{const x=load(run);assert(int(offset)&&int(limit)&&limit>=1&&limit<=30,"INVALID_REFERENCE");const types=new Set(["cat","hospital","visit","chartNumber","examination","concern","appointment","membership","examinationPlan","calendarEvent","medicine","folder","tag","template","note","examinationType","appointmentPurpose"]);const rows=[...Object.values(x.snapshot.domain.shards),...Object.values(x.snapshot.medical.records),...Object.values(x.snapshot.notes.records)].flat().filter(r=>types.has(r.type)).map(r=>({id:r.id,type:r.type,title:String(r.title||r.name||r.courseName||r.purposeText||r.typeNameSnapshot||r.hospitalNameSnapshot||r.type).slice(0,200),date:r.date?.value??r.scheduled?.date??r.plannedDate?.value??r.eventDate??"",deleted:!!r.deletedAt}));rows.sort((a,b)=>String(b.date).localeCompare(String(a.date))||a.type.localeCompare(b.type)||a.id.localeCompare(b.id));const items=rows.slice(offset,offset+limit);return ok({sourceGeneration:x.manifest.sourceGeneration,createdAt:x.manifest.createdAt,total:rows.length,offset,nextOffset:offset+items.length<rows.length?offset+items.length:null,items})})}
 function restorePreview(run,selection){return guard(()=>{const x=load(run),y=selection===null?x:selectSnapshot(x,selection),media=y.media;return ok({sourceGeneration:x.manifest.sourceGeneration,selected:selection===null?null:selection.length,dependencies:selection===null?null:y.dependencies.length,originals:media.length,originalBytes:media.reduce((n,m)=>n+m.size,0)})})}
 return {captureStep,verifyStep,verifyReady,exportJson,readPinnedMigration,exportCsv,restoreStep,previewSelection,status,exportManifest,exportSnapshot,exportOriginal,catalogue,restorePreview}
}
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
  const media=x.media.filter(m=>needed.has(m.id));validateSnapshot(s,new Set(media.map(m=>m.id)));
  return {snapshot:s,media,selected:[...wanted],dependencies:[...wanted].filter(v=>!selection.includes(v))};
 }
// Migration uses a pinned portable inventory and an already verified backup
// receipt. The destination is independent and NEVER made active here.
function createFirestoreMigration({sourceJournal,sourcePort,destinationJournal,sourceId,destinationId,archiveService,run,emptyDestination,hash,hashBytes,readPlan,writePlan,readFrozenHead=null,reuseNativeOriginals=false}){
 assert(id(sourceId)&&id(destinationId)&&sourceId!==destinationId&&id(run)&&[hash,hashBytes,readPlan,writePlan,emptyDestination].every(f=>typeof f==="function"),"INVALID_CONFIG");
 function step(){
  try{
   const saved=readPlan(),fast=!!saved&&typeof readFrozenHead==="function";
   let inv,snapshot,expected,generation,plan;
   if(fast){
    assert(saved.sourceId===sourceId&&saved.destinationId===destinationId&&saved.run===run&&same(readFrozenHead(),saved.head),"STALE_GENERATION");
    const pinned=archiveService.readPinnedMigration(run,saved);if(!pinned.ok)return pinned;
    snapshot=pinned.data.snapshot;expected=pinned.data.media;generation=saved.head.generation;plan=saved;inv={head:saved.head,snapshotHash:saved.snapshotHash,mediaHash:saved.mediaHash,entries:pinned.data.entries};
   }else{
    const data=readPortableSource(sourceJournal);if(!data.ok)return data;
    inv=data.data.inventory;snapshot=data.data.snapshot;generation=data.data.generation;expected=data.data.media.map(clean);
    assert(generation===inv.head.generation&&hash(JSON.stringify(snapshot))===inv.snapshotHash&&hash(JSON.stringify(expected))===inv.mediaHash,"STALE_GENERATION");
    const backup=archiveService.exportJson(run);if(!backup.ok)return backup;
    assert(backup.data.manifest.sourceId===sourceId&&backup.data.manifest.sourceHeadHash===hash(JSON.stringify(inv.head))&&same(backup.data.snapshot,snapshot)&&same(backup.data.media,expected),"BACKUP_SOURCE_MISMATCH");
    const receipt=archiveService.verifyReady(run);if(!receipt.ok)return receipt;assert(receipt.data.snapshotHash===inv.snapshotHash&&receipt.data.mediaHash===inv.mediaHash,"BACKUP_SOURCE_MISMATCH");
    plan={sourceId,destinationId,run,head:inv.head,snapshotHash:inv.snapshotHash,mediaHash:inv.mediaHash};
    if(saved)assert(same(saved,plan),"STALE_GENERATION");else{writePlan(plan);assert(same(readPlan(),plan),"WRITE_FAILED")}
   }
   let z=destinationJournal.initializeStep(snapshot,expected,null,{emptyDestination});if(!z.ok)return z;
   if(!z.data.complete&&z.data.next!==null){
    const m=expected.find(v=>v.id===z.data.next),e=inv.entries.find(v=>v.kind==="original"&&v.meta.id===m?.id);assert(e&&same(e.meta,m),"NATIVE_ORIGINAL_REQUIRED");
    if(reuseNativeOriginals){
     z=destinationJournal.initializeStep(snapshot,expected,{...m,raw:e.ref},{emptyDestination,reuseRaw:true})
    }else{
     const b=sourcePort.withLock(()=>sourcePort.getOriginal(e.ref,m));assert(b instanceof Uint8Array&&b.length===m.size&&hashBytes(b)===m.sha256);
     z=destinationJournal.initializeStep(snapshot,expected,{...m,bytes:b,raw:e.ref},{emptyDestination})
    }
   }
   if(!z.ok||!z.data.complete)return z;
   const after=readPortableSource(sourceJournal);if(!after.ok)return after;assert(same(after.data.inventory.head,plan.head)&&same(after.data.snapshot,snapshot)&&same(after.data.media.map(clean),expected),"STALE_GENERATION");
   if(fast){const receipt=archiveService.verifyReady(run);if(!receipt.ok)return receipt;assert(receipt.data.snapshotHash===plan.snapshotHash&&receipt.data.mediaHash===plan.mediaHash,"BACKUP_SOURCE_MISMATCH")}
   inv=after.data.inventory;
   const actual=readPortableSource(destinationJournal);if(!actual.ok)return actual;assert(same(actual.data.snapshot,snapshot)&&same(actual.data.media.map(clean),expected));
   const sourceRefs=new Map(inv.entries.filter(e=>e.kind==="original").map(e=>[e.meta.id,e])),destinationRefs=new Map(actual.data.inventory.entries.filter(e=>e.kind==="original").map(e=>[e.meta.id,e]));
   for(const m of expected){const a=sourceRefs.get(m.id),b=destinationRefs.get(m.id);assert(a&&b&&same(a.ref,b.ref)&&same(a.meta,b.meta),"ORIGINAL_REF_CHANGED")}
   return ok({...z.data,sourceGeneration:generation,snapshotHash:plan.snapshotHash,mediaHash:plan.mediaHash,readyForReview:true,activated:false})
  }catch(e){return no(/^[A-Z_]{3,50}$/.test(e.message||"")?e.message:"MAINTENANCE")}
 }
 return {step}
}
return {createLogicalArchive,createFirestoreMigration};

})();

const nyanzLiveBackup_=(()=>{

// Backup controller for the existing authorized API. No HTTP entry point.
// control() is called by the gateway under the state lock; tick() owns a
// separate worker lock and acquires the state lock only for state transitions.
const ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code}),int=x=>Number.isSafeInteger(x)&&x>=0,copy=x=>JSON.parse(JSON.stringify(x)),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const schedules={off:0,daily:1,weekly:7,monthly:30};
function createLogicalBackupController({archive,sourceJournal,sourcePort,readState,writeState,withStateLock,withWorkerLock,uuid,packSelection=selection=>({selection:copy(selection)}),readSelection=plan=>plan.selection,now=()=>Date.now()}){
 const initial=()=>({schedule:"weekly",requestedAt:null,lastStep:null,lastCompleteAt:null,lastCompleteGeneration:null,lastCheckedAt:null,history:[],active:null,next:0,restorePlan:null});
 const state=()=>{const s=readState()??initial();if(!Object.hasOwn(schedules,s.schedule)||!int(s.next)||!Array.isArray(s.history)||s.history.length>12)throw Error("INTEGRITY_ERROR");return copy(s)};
 const save=s=>writeState(copy(s)),status=s=>({configured:true,schedule:s.schedule,requestedAt:s.requestedAt,lastStep:s.lastStep,lastCompleteAt:s.lastCompleteAt,lastCompleteGeneration:s.lastCompleteGeneration,lastCheckedAt:s.lastCheckedAt,history:s.history.map(({run,...v})=>v)});
 const current=s=>s.history.at(-1)??null;
 const report=(r,extra={})=>r.ok?ok({...r.data,...extra}):r;
 function control(action,p={}){
  try{const s=state(),last=current(s);
   if(action==="status")return ok(status(s));
   if(action==="request"){if(s.requestedAt===null)s.requestedAt=now();if(s.active)s.active.paused=false;save(s);return ok(status(s))}
   if(action==="schedule"){if(!Object.hasOwn(schedules,p.schedule))return no("VALIDATION_ERROR");s.schedule=p.schedule;save(s);return ok(status(s))}
   if(action==="purgeGuard"){if(s.active||s.requestedAt!==null)return no("BACKUP_IN_PROGRESS");if(!last)return no("BACKUP_REQUIRED");const v=archive.verifyReady(last.run);return v.ok?ok({}):no("BACKUP_REQUIRED")}
   if(action==="auditStatus")return ok(null);
   // A pending restore stays pinned even when newer backups roll the display history forward.
   if(action==="restorePlan"&&s.restorePlan){const plan=s.restorePlan;if(plan.backupGeneration!==p.generation||!same(readSelection(plan),p.selection))return no("RESTORE_PLAN_EXISTS");return report(archive.restorePreview(plan.run,p.selection),{backupGeneration:plan.backupGeneration,requestedAt:plan.requestedAt})}
   if(!last)return no("BACKUP_REQUIRED");
   if(p.generation!==undefined&&p.generation!==null&&p.generation!==last.backupGeneration)return no("STALE_GENERATION");
   const g=last.backupGeneration,run=last.run;
   if(action==="exportManifest")return report(archive.exportManifest(run),{backupGeneration:g});
   if(action==="exportSnapshot")return report(archive.exportSnapshot(run,p.offset),{generation:g});
   if(action==="exportOriginal")return report(archive.exportOriginal(run,p.id,p.offset),{generation:g});
   if(action==="restoreList")return report(archive.catalogue(run,p.offset,p.limit),{backupGeneration:g});
   if(action==="restorePreview"||action==="restorePlan"){
    const preview=archive.restorePreview(run,p.selection);if(!preview.ok)return preview;
    if(action==="restorePreview")return report(preview,{backupGeneration:g});
    s.restorePlan={backupGeneration:g,run,...packSelection(p.selection),requestedAt:now()};save(s);return report(preview,{backupGeneration:g,requestedAt:s.restorePlan.requestedAt})
   }
   return no("VALIDATION_ERROR")
  }catch{return no("MAINTENANCE")}
 }
 function tick(){
  try{return withWorkerLock(()=>{
   const plan=withStateLock(()=>{
    const s=state(),days=schedules[s.schedule],due=s.requestedAt!==null||days&&(s.lastCheckedAt===null||now()-s.lastCheckedAt>=days*86400000);
    if(!s.active&&!due)return null;
    if(!s.active){const run=uuid();if(typeof run!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(run))throw Error("INVALID_CONFIG");s.active={run,generation:s.next++,phase:"capture",offset:0,paused:false};save(s)}
    if(s.active.paused)return null;return copy(s.active)
   });if(!plan)return {ok:true,code:"NOT_DUE"};
   const at=now();let r;
   try{r=plan.phase==="capture"?archive.captureStep({run:plan.run,sourceJournal,sourcePort,maxFiles:2,offset:plan.offset}):archive.verifyStep(plan.run,plan.offset,2,{sequential:true})}catch{r=no("MAINTENANCE")}
   // Independent final archive verification may read many files. Never hold the application state lock for it.
   if(r.ok&&r.data?.complete&&plan.phase==="verify"){try{const v=archive.verifyReady(plan.run);if(!v.ok)r=v}catch{r=no("MAINTENANCE")}}
   return withStateLock(()=>{
    const s=state();if(!s.active||s.active.run!==plan.run)return no("STALE_GENERATION");
    const x=r.data??{},complete=r.ok&&x.complete&&plan.phase==="verify";
    s.lastStep={at,code:r.ok?"OK":r.code,complete:!!complete,progress:x.progress??null,total:x.total??null,sourceGeneration:x.sourceGeneration??null,backupGeneration:plan.generation};
    if(!r.ok){if(r.code!=="BUSY")s.active.paused=true;save(s);return r}
    if(plan.phase==="capture"){s.active.offset=x.progress;if(x.complete){s.active.phase="verify";s.active.offset=0}}
    else if(plan.phase==="verify"){s.active.offset=x.progress;if(complete){
     s.history.push({at:now(),backupGeneration:plan.generation,sourceGeneration:x.sourceGeneration,originals:x.total,run:plan.run});s.history=s.history.slice(-12);s.lastCompleteAt=now();s.lastCheckedAt=now();s.lastCompleteGeneration=plan.generation;s.active=null;if(s.requestedAt!==null&&s.requestedAt<=at)s.requestedAt=null;
    }}
    save(s);return ok({...x,complete:!!complete})
   })
  })}catch(e){return no(e?.message==="BUSY"?"BUSY":"MAINTENANCE")}
 }
 // Owner may abandon a failed attempt without deleting files. A subsequent
 // run gets a new ID; prior verified history and original dedup are retained.
 function abandon(){return withWorkerLock(()=>withStateLock(()=>{const s=state();if(!s.active?.paused)return no("NOT_PAUSED");s.active=null;s.requestedAt=null;s.lastCheckedAt=now();save(s);return ok(status(s))}))}
 return {control,tick,abandon}
}
return {createLogicalBackupController};

})();

const nyanzLargeTransfer_=(()=>{

// Isolated Drive resumable transfer primitive. Not wired to live routes.
// Session URLs are credentials: keep them in private server-side state only.
// Caller must authenticate actor, validate private root/file access, and persist
// the reserved file ID and session before accepting chunks.
const unit=256*1024, maxChunk=8*1024*1024, maxRange=24*1024*1024;
const fail=code=>{throw Error(code)},assert=(x,code="INVALID_TRANSFER")=>{if(!x)fail(code)};
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,200}$/.test(x);
const size=x=>Number.isSafeInteger(x)&&x>0,sha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const fields="id,name,mimeType,size,sha256Checksum,parents,trashed";
function createDriveResumable({request}){
 assert(typeof request==="function");
 const call=p=>{let r;try{r=request(p)}catch{fail("TRANSFER_OUTCOME_UNKNOWN")}assert(r&&Number.isInteger(r.status),"TRANSFER_OUTCOME_UNKNOWN");return r};
 const header=(r,k)=>{const v=Object.entries(r.headers||{}).find(([n])=>n.toLowerCase()===k)?.[1]??null;return Array.isArray(v)?v.length===1?String(v[0]):null:v===null?null:String(v)};
 const session=u=>{assert(typeof u==="string"&&/^https:\/\/(?:www\.googleapis\.com|upload\.googleapis\.com)\/upload\/drive\/v3\/files(?:\?[^#\s]+)$/.test(u)&&u.length<=2048,"INVALID_UPLOAD_SESSION");return u};
 const json=r=>{try{return JSON.parse(r.text)}catch{fail("TRANSFER_OUTCOME_UNKNOWN")}};
 function spec(m){assert(m&&id(m.fileId)&&id(m.rootId)&&typeof m.name==="string"&&m.name.length>0&&m.name.length<=180&&!/[\x00-\x1f\x7f\\/]/.test(m.name)&&typeof m.mime==="string"&&/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(m.mime)&&size(m.size)&&sha(m.sha256));return m}
 function check(r,m){const x=json(r);assert(x.id===m.fileId&&x.name===m.name&&x.mimeType===m.mime&&String(x.size)===String(m.size)&&x.sha256Checksum===m.sha256&&x.trashed===false&&Array.isArray(x.parents)&&x.parents.length===1&&x.parents[0]===m.rootId,"ORIGINAL_INTEGRITY");return {key:x.id,bytes:m.size,sha256:m.sha256}}
 function result(r,m){if(r.status===200||r.status===201)return {complete:true,offset:m.size,raw:check(r,m)};if(r.status===308){const h=header(r,"range");let offset=0;if(h!==null){const z=/^bytes=0-([0-9]+)$/.exec(String(h));assert(z,"TRANSFER_OUTCOME_UNKNOWN");offset=Number(z[1])+1}assert(Number.isSafeInteger(offset)&&offset>=0&&offset<m.size,"TRANSFER_OUTCOME_UNKNOWN");return {complete:false,offset}}if(r.status===404||r.status===410)fail("UPLOAD_SESSION_EXPIRED");if(r.status===429||r.status>=500)fail("TRANSFER_OUTCOME_UNKNOWN");fail("DRIVE_TRANSFER_FAILED")}
 function reserve(){const r=call({method:"get",url:"https://www.googleapis.com/drive/v3/files/generateIds?count=1&space=drive",headers:{}});assert(r.status===200,"DRIVE_TRANSFER_FAILED");const x=json(r);assert(Array.isArray(x.ids)&&x.ids.length===1&&id(x.ids[0]),"TRANSFER_OUTCOME_UNKNOWN");return x.ids[0]}
 function start(m,origin=null){spec(m);assert(origin===null||typeof origin==="string"&&/^https:\/\/[A-Za-z0-9.-]+$/.test(origin));const r=call({method:"post",url:"https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields="+encodeURIComponent(fields),headers:{"Content-Type":"application/json","X-Upload-Content-Type":m.mime,"X-Upload-Content-Length":String(m.size),...(origin?{Origin:origin}:{})},text:JSON.stringify({id:m.fileId,name:m.name,mimeType:m.mime,parents:[m.rootId]})});assert(r.status===200,"DRIVE_TRANSFER_FAILED");return session(header(r,"location"))}
 function status(m,u){spec(m);return result(call({method:"put",url:session(u),headers:{"Content-Range":"bytes */"+m.size},bytes:new Uint8Array(0)}),m)}
 function chunk(m,u,offset,bytes){spec(m);assert(Number.isSafeInteger(offset)&&offset>=0&&offset<m.size&&bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=maxChunk&&bytes.length<=m.size-offset&&(offset+bytes.length===m.size||bytes.length%unit===0));const z=result(call({method:"put",url:session(u),headers:{"Content-Type":m.mime,"Content-Range":"bytes "+offset+"-"+(offset+bytes.length-1)+"/"+m.size},bytes}),m);assert(z.offset<=offset+bytes.length,"TRANSFER_OUTCOME_UNKNOWN");return z}
 function completed(m){spec(m);const r=call({method:"get",url:"https://www.googleapis.com/drive/v3/files/"+m.fileId+"?fields="+encodeURIComponent(fields),headers:{}});if(r.status===404)return null;assert(r.status===200,"DRIVE_TRANSFER_FAILED");return check(r,m)}
 // The authenticated adapter must verify actor visibility and original metadata
 // before invoking range. Never read the whole file simply to return one chunk.
 function range(raw,offset,length){assert(raw&&id(raw.key)&&size(raw.bytes)&&sha(raw.sha256)&&Number.isSafeInteger(offset)&&offset>=0&&offset<raw.bytes&&Number.isSafeInteger(length)&&length>0&&length<=maxRange);const end=Math.min(raw.bytes,offset+length)-1;const r=call({method:"get",url:"https://www.googleapis.com/drive/v3/files/"+raw.key+"?alt=media",headers:{Range:"bytes="+offset+"-"+end}});assert(r.status===206&&header(r,"content-range")==="bytes "+offset+"-"+end+"/"+raw.bytes&&r.bytes instanceof Uint8Array&&r.bytes.length===end-offset+1,"TRANSFER_OUTCOME_UNKNOWN");return {bytes:r.bytes,eof:end===raw.bytes-1}}
 // Copy on Google's servers, not through GAS binary memory. Caller must
 // validate source and destination privacy before copying; on ambiguous
 // outcomes inspect the reserved destination ID rather than making a new one.
 function copyVerified(raw,destination){
  spec(destination);assert(raw&&id(raw.key)&&raw.key!==destination.fileId&&raw.bytes===destination.size&&raw.sha256===destination.sha256);
  const r=call({method:"post",url:"https://www.googleapis.com/drive/v3/files/"+raw.key+"/copy?fields="+encodeURIComponent(fields),headers:{"Content-Type":"application/json"},text:JSON.stringify({id:destination.fileId,name:destination.name,parents:[destination.rootId]})});
  if(r.status===409){const existing=completed(destination);assert(existing,"TRANSFER_OUTCOME_UNKNOWN");return existing}
  if(r.status===429||r.status>=500)fail("TRANSFER_OUTCOME_UNKNOWN");assert(r.status===200||r.status===201,"DRIVE_TRANSFER_FAILED");return check(r,destination)
 }
 return {reserve,start,status,chunk,completed,range,copyVerified}
}
return {createDriveResumable};

})();

const nyanzLargeController_=(()=>{

// Authenticated large-upload workflow, independent of UI and GAS adapter.
// The caller must hold the existing authenticated request lock, pass the actor
// from session.me and validate the private Drive root. Only a direct upload's
// actor receives its single-file resumable URI; never expose an OAuth token.
// Durable Firestore CAS state makes retry after response loss safe.
const ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code});
const fail=code=>{throw Error(code)},assert=(x,code="VALIDATION_ERROR")=>{if(!x)fail(code)};
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,70}$/.test(x);
const sha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const types={"image/png":"png","image/jpeg":"jpg","image/gif":"gif","image/heic":"heic","image/heif":"heif","image/avif":"avif","application/pdf":"pdf","video/mp4":"mp4","video/quicktime":"mov","audio/mp4":"m4a"};
const chunkBytes=2*1024*1024,actors=["fixture-admin","fixture-member"];
function createLargeMediaController({store,transfer,rootId,now=()=>Date.now(),checkPrivate,verifyType,adopt,committed,decode,directOrigin=null}){
 assert(store&&transfer&&typeof rootId==="string"&&[store.get,store.commit,checkPrivate,verifyType,adopt,committed,decode].every(x=>typeof x==="function"),"INVALID_CONFIG");
 const directUploads=typeof directOrigin==="string"&&/^https:\/\/[A-Za-z0-9.-]+$/.test(directOrigin);
 const exact=(x,ks)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
 const key=(actor,uploadId)=>"large-"+actor+"-"+uploadId;
 const mediaId=(actor,uploadId)=>"local-"+actor+"-"+uploadId;
 const publicMeta=v=>({id:v.mediaId,name:v.name,mime:v.mime,ext:types[v.mime],size:v.size,sha256:v.sha256});
 const write=(doc,value)=>{const entry={id:doc.id,version:doc.version,value};try{store.commit([entry])}catch(e){const actual=store.get(doc.id);if(!actual||!same(actual.value,value))throw e}const saved=store.get(doc.id);assert(saved&&same(saved.value,value),"TRANSFER_OUTCOME_UNKNOWN");return saved};
 function get(actor,uploadId){assert(actors.includes(actor)&&id(uploadId));const k=key(actor,uploadId),d=store.get(k);if(d){const v=d.value;assert(d.id===k&&v.kind==="largeUpload"&&v.actor===actor&&v.uploadId===uploadId&&v.mediaId===mediaId(actor,uploadId)&&v.spec.rootId===rootId,"INTEGRITY_ERROR")}return d}
 function saveStatus(d,z){const v=d.value;assert(z.offset>=0&&z.offset<=v.size&&(!z.complete||z.offset===v.size),"TRANSFER_OUTCOME_UNKNOWN");return write(d,{...v,offset:z.offset,raw:z.complete?z.raw:null,touched:now()})}
 function ensureSession(d){
  const v=d.value;if(v.raw||v.session)return d;
  // Reserved ID was committed before contacting Drive. A lost initiation
  // response can create an orphan session, but never a second file ID.
  const existing=transfer.completed(v.spec);if(existing)return saveStatus(d,{offset:v.size,complete:true,raw:existing});
  return write(d,{...v,session:transfer.start(v.spec,v.direct===true?directOrigin:null),touched:now()});
 }
 function current(d){
  let v=d.value;if(v.raw)return d;
  d=ensureSession(d);v=d.value;if(v.raw)return d;
  let z;try{z=transfer.status(v.spec,v.session)}catch(e){if(e.message!=="UPLOAD_SESSION_EXPIRED")throw e;const existing=transfer.completed(v.spec);if(existing)return saveStatus(d,{offset:v.size,complete:true,raw:existing});d=write(d,{...v,session:null,offset:0,touched:now()});return ensureSession(d)}
  return z.offset===v.offset&&!z.complete?d:saveStatus(d,z)
 }
 function view(d){const v=d.value;return {id:v.mediaId,offset:v.offset,size:v.size,chunkBytes,complete:!!v.raw,attached:v.adopted===true,...(directUploads&&v.direct===true&&!v.raw&&v.session?{sessionUrl:v.session}:{})}}
 function begin(actor,p){
  assert((exact(p,["uploadId","name","mime","size","sha256"])||directUploads&&exact(p,["uploadId","name","mime","size","sha256","direct"])&&p.direct===true)&&id(p.uploadId)&&Object.hasOwn(types,p.mime)&&typeof p.name==="string"&&p.name.length>0&&p.name.length<=180&&!/[\x00-\x1f\x7f\\/:*?"<>|]/.test(p.name)&&Number.isSafeInteger(p.size)&&p.size>0&&sha(p.sha256));
  const mid=mediaId(actor,p.uploadId);if(committed(mid))return no("ALREADY_COMMITTED");
  let d=get(actor,p.uploadId);if(d){const v=d.value;assert(v.name===p.name&&v.mime===p.mime&&v.size===p.size&&v.sha256===p.sha256&&(v.direct===true)===(p.direct===true),"OPERATION_MISMATCH");return ok(view(current(d)))}
  const fileId=transfer.reserve(),spec={fileId,rootId,name:"p03l-raw-"+fileId+"."+types[p.mime],mime:p.mime,size:p.size,sha256:p.sha256};
  d=write({id:key(actor,p.uploadId),version:null},{kind:"largeUpload",actor,mediaId:mid,...p,spec,session:null,offset:0,raw:null,adopted:false,touched:now()});
  return ok(view(ensureSession(d)))
 }
 function handle(actor,action,p){
  try{
   assert(actors.includes(actor),"FORBIDDEN");checkPrivate(rootId);
   if(action==="media.large.begin")return begin(actor,p);
   const isChunk=action==="media.large.chunk";
   assert(exact(p,isChunk?["uploadId","offset","base64"]:["uploadId"])&&id(p.uploadId));let d=get(actor,p.uploadId);if(!d)return no("NOT_FOUND");let v=d.value;
   if(committed(v.mediaId))return no("ALREADY_COMMITTED");
   if(action==="media.large.status")return ok(view(current(d)));
   if(isChunk){
    if(v.direct===true)return no("DIRECT_UPLOAD_REQUIRED");
    assert(Number.isSafeInteger(p.offset)&&p.offset>=0&&p.offset<v.size&&typeof p.base64==="string"&&p.base64.length<=4*Math.ceil(chunkBytes/3)&&/^[A-Za-z0-9+/]*={0,2}$/.test(p.base64));const bytes=decode(p.base64);
    assert(bytes instanceof Uint8Array&&bytes.length===Math.min(chunkBytes,v.size-p.offset));
    // Confirm provider state on unexpected offsets only. No polling or
    // rehashing all previous data on an ordinary successful chunk.
    if(!v.session||p.offset!==v.offset)d=current(d);v=d.value;
    if(v.raw||p.offset!==v.offset)return ok(view(d));
    const z=transfer.chunk(v.spec,v.session,p.offset,bytes);return ok(view(saveStatus(d,z)))
   }
   if(action==="media.large.finish"){
    if(!v.raw)d=current(d);v=d.value;if(!v.raw)return no("UPLOAD_INCOMPLETE");
    const raw=transfer.completed(v.spec);assert(raw&&same(raw,v.raw),"ORIGINAL_INTEGRITY");
    checkPrivate(rootId,raw,publicMeta(v));assert(verifyType(raw,publicMeta(v))===true,"MEDIA_TYPE");
    // The staging adopter must be idempotent and verify the original through
    // the same private Drive port. On replay, never allocate another original.
    adopt({...publicMeta(v),actor,raw,touched:now()});
    if(!v.adopted)d=write(d,{...v,adopted:true,touched:now()});
    return ok(publicMeta(d.value))
   }
   return no("NOT_IMPLEMENTED")
  }catch(e){const code=e?.message;return no(typeof code==="string"&&/^[A-Z_]{3,60}$/.test(code)?code:"MAINTENANCE")}
 }
 return {handle,chunkBytes,directUploads}
}
return {createLargeMediaController};

})();

const nyanzLargeHash_=(()=>{

// Incremental SHA-256 for local File/Blob slices. No full-file buffer.
// A digest is finalized once. Byte counts are bounded by Number safe integers.
const K=new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
const rot=(x,n)=>(x>>>n)|(x<<(32-n));
function createIncrementalSHA256(){
 const h=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]),w=new Uint32Array(64),tail=new Uint8Array(64);let used=0,total=0,done=false;
 function block(v,off){for(let i=0;i<16;i++){const j=off+4*i;w[i]=(v[j]<<24)|(v[j+1]<<16)|(v[j+2]<<8)|v[j+3]}for(let i=16;i<64;i++){const x=w[i-15],y=w[i-2],s0=rot(x,7)^rot(x,18)^(x>>>3),s1=rot(y,17)^rot(y,19)^(y>>>10);w[i]=(w[i-16]+s0+w[i-7]+s1)>>>0}let [a,b,c,d,e,f,g,z]=h;for(let i=0;i<64;i++){const s1=rot(e,6)^rot(e,11)^rot(e,25),ch=(e&f)^(~e&g),t1=(z+s1+ch+K[i]+w[i])>>>0,s0=rot(a,2)^rot(a,13)^rot(a,22),maj=(a&b)^(a&c)^(b&c),t2=(s0+maj)>>>0;z=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0}h[0]+=a;h[1]+=b;h[2]+=c;h[3]+=d;h[4]+=e;h[5]+=f;h[6]+=g;h[7]+=z}
 function update(v){if(done||!(v instanceof Uint8Array)||!Number.isSafeInteger(total+v.length))throw Error("INVALID_HASH_INPUT");total+=v.length;let i=0;if(used){const n=Math.min(64-used,v.length);tail.set(v.subarray(0,n),used);used+=n;i=n;if(used===64){block(tail,0);used=0}}for(;i+64<=v.length;i+=64)block(v,i);if(i<v.length){tail.set(v.subarray(i),0);used=v.length-i}}
 function digest(){if(done)throw Error("HASH_FINALIZED");done=true;tail[used++]=128;tail.fill(0,used);if(used>56){block(tail,0);tail.fill(0)}const dv=new DataView(tail.buffer);dv.setUint32(56,Math.floor(total/0x20000000));dv.setUint32(60,(total%0x20000000)*8);block(tail,0);return Array.from(h,n=>n.toString(16).padStart(8,"0")).join("")}
 return {update,digest}
}
async function hashBlob(blob,{chunkSize=1024*1024,progress=()=>{},cancelled=()=>false}={}){if(!blob||!Number.isSafeInteger(blob.size)||blob.size<0||typeof blob.slice!=="function"||!Number.isSafeInteger(chunkSize)||chunkSize<1||chunkSize>8*1024*1024)throw Error("INVALID_FILE");const h=createIncrementalSHA256();for(let offset=0;offset<blob.size;){if(cancelled())throw Error("CANCELLED");const end=Math.min(blob.size,offset+chunkSize),b=new Uint8Array(await blob.slice(offset,end).arrayBuffer());if(b.length!==end-offset||cancelled())throw Error(cancelled()?"CANCELLED":"READ_FAILED");h.update(b);offset=end;progress(offset,blob.size)}return h.digest()}
return {createIncrementalSHA256,hashBlob};

})();

// Explicitly gated native production candidate. No implicit migration or fallback.
const NYANZ_FS_LIVE_STATE_="P03L_FS_STATE",NYANZ_FS_LIVE_BACKEND_="P03L_FS_BACKEND";
const nfNo_=code=>({ok:false,code}),nfOk_=data=>({ok:true,code:"OK",data}),nfSame_=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function nfAssert_(x,code="INTEGRITY_ERROR"){if(!x)throw Error(code)}
function nfError_(e){return nfNo_(/^[A-Z_]{3,60}$/.test(e?.message||"")?e.message:"MAINTENANCE")}
function nfState_(d){const p=d.properties,raw=p.get(NYANZ_FS_LIVE_STATE_);if(raw===null)return null;const s=JSON.parse(raw);nfAssert_(s&&["capture","verify","migrate","restore","ready","active","cancelled"].includes(s.phase)&&/^nyanz-fs-[a-z0-9][a-z0-9-]{2,17}$/.test(s.project)&&/^native_[a-z0-9]{12,32}$/.test(s.namespace)&&/^native_[a-z0-9]{12,32}$/.test(s.restoreNamespace)&&s.namespace!==s.restoreNamespace&&s.sourceId===d.rootId&&/^[A-Za-z0-9_-]{1,100}$/.test(s.run),"INVALID_CONFIG");return s}
function nfRoute_(d){const s=nfState_(d),backend=d.properties.get(NYANZ_FS_LIVE_BACKEND_);if(backend==="NATIVE"){nfAssert_(s?.phase==="active","NOT_READY");return true}nfAssert_(backend===null||backend==="DRIVE","INVALID_CONFIG");nfAssert_(!s||s.phase==="cancelled","HTTP_MUST_BE_DISABLED");return false}
function nfLegacyAllowed_(d){const s=nfState_(d);return (!s||s.phase==="cancelled")&&[null,"DRIVE"].includes(d.properties.get(NYANZ_FS_LIVE_BACKEND_))}
function nfLock_(lock,fn){if(!lock.tryLock(3000))throw Error("BUSY");try{return fn()}finally{lock.releaseLock()}}
function nfSave_(d,s){return nfLock_(d.lock,()=>{const raw=JSON.stringify(s);nfAssert_(d.byteSize(raw)<8000,"SIZE_LIMIT");d.properties.set(NYANZ_FS_LIVE_STATE_,raw)})}
function nfUid_(d){const v=d.uuid().replace(/-/g,"").toLowerCase();nfAssert_(/^[a-z0-9]{12,32}$/.test(v),"INVALID_CONFIG");return v}
function nfStore_(d,s,namespace=s.namespace){let token;return nyanzLiveTransport_.createNativeFirestoreTransport({project:s.project,namespace,byteSize:d.byteSize,request:({method,url,body})=>{const opts={method,headers:{Authorization:"Bearer "+(token??(token=ScriptApp.getOAuthToken()))},muteHttpExceptions:true};if(body!==undefined){opts.contentType="application/json";opts.payload=JSON.stringify(body)}const res=d.fetch(url,opts);return {status:res.getResponseCode(),text:res.getContentText()}}})}
// Large-file support is dormant until the real owner smoke test succeeds.
function nfLargeEnabled_(p){return p.get("P03L_LARGE_MEDIA_ENABLE")==="VERIFIED"}
function nfCapacity_(p){return nfLargeEnabled_(p)?{maxOriginalBytes:Number.MAX_SAFE_INTEGER,maxCommittedBytes:Number.MAX_SAFE_INTEGER,maxCommittedCount:10000,maxStageBytes:Number.MAX_SAFE_INTEGER}:p03gCapacityProfile_(p)}
function nfTransfer_(d){
 let token;return nyanzLargeTransfer_.createDriveResumable({request:r=>{
  const headers={...r.headers,Authorization:"Bearer "+(token??(token=ScriptApp.getOAuthToken()))},opts={method:r.method,headers,muteHttpExceptions:true,followRedirects:false};
  if(r.text!==undefined)opts.payload=r.text;
  if(r.bytes!==undefined)opts.payload=Array.from(new Int8Array(r.bytes.buffer,r.bytes.byteOffset,r.bytes.byteLength));
  const z=d.fetch(r.url,opts);return {status:z.getResponseCode(),headers:z.getAllHeaders(),...(r.headers?.Range?{bytes:new Uint8Array(z.getContent())}:{text:z.getContentText()})}
 }})
}
// Share only committed originals with the owner-authorized household.
// Drive permissions are reconciled on record changes and the one-time
// migration. Opening an original never contacts Drive or modifies its ACL.
function nfViewMembers_(d){
 const raw=d.properties.get("P03L_AUTH");if(!raw)return [];
 const a=JSON.parse(raw),valid=x=>typeof x==="string"&&x.length<=254&&/^[a-z0-9._+%-]+@gmail\.com$/.test(x);
 nfAssert_(Array.isArray(a.members)&&a.members.length===2,"INVALID_CONFIG");
 return a.members.filter(x=>["fixture-admin","fixture-member"].includes(x.userId)).map(x=>{
  // Older bound accounts discarded their invitation email. The owner may
  // explicitly configure the previously approved recipient for Drive sharing.
  // This is not a login credential and does not change the bound Google subject.
  const active=x.state==="active"&&typeof x.subject==="string",invited=x.state==="invited";
  const known=active?x.verifiedEmail:invited?x.email:null;
  const property=x.userId==="fixture-admin"?"P03L_ORIGINAL_SHARE_ADMIN_EMAIL":"P03L_ORIGINAL_SHARE_MEMBER_EMAIL";
  const configured=(d.properties.get(property)||"").trim().toLowerCase();
  if((active||invited)&&configured){
   nfAssert_(valid(configured),"INVALID_SHARING_EMAIL");
   nfAssert_(!valid(known)||known===configured,"SHARING_ACCOUNT_MISMATCH");
  }
  const email=(active||invited)?(valid(known)?known:configured):null;
  return {...x,viewEmail:valid(email)?email:null};
 });
}
function nfOriginalPrivate_(d,root,file){
 if(livePrivate_(file,d.ownerEmail))return true;
 if(root!==d.rootId||!file||file.owner!==d.ownerEmail||file.private!==true||file.trashed||!Array.isArray(file.editors)||file.editors.length||!Array.isArray(file.viewers)||file.parents?.length!==1||file.parents[0]!==root)return false;
 const allowed=new Set(nfViewMembers_(d).map(x=>x.viewEmail).filter(Boolean));
 return file.viewers.every(email=>allowed.has(String(email).toLowerCase()));
}
function nfGrantOriginalReader_(d,key,email){
 nfAssert_(/^[A-Za-z0-9_-]{1,200}$/.test(key),"ORIGINAL_INTEGRITY");
 const opts={method:"post",headers:{Authorization:"Bearer "+ScriptApp.getOAuthToken()},contentType:"application/json",payload:JSON.stringify({type:"user",role:"reader",emailAddress:email}),muteHttpExceptions:true,followRedirects:false};
 const r=d.fetch("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(key)+"/permissions?sendNotificationEmail=false&fields=id",opts);
 return r.getResponseCode()>=200&&r.getResponseCode()<300;
}
function nfShareOriginal_(d,port,ref,m,readers){
 nfAssert_(Array.isArray(readers)&&readers.every(x=>["fixture-admin","fixture-member"].includes(x)),"FORBIDDEN");
 const members=nfViewMembers_(d),owner=String(d.ownerEmail).toLowerCase();
 // Never guess an existing member's identity. A previously authorized
 // invited member can be shared with before their first login.
 const targets=members.filter(x=>readers.includes(x.userId)&&["active","invited"].includes(x.state));
 nfAssert_(targets.every(x=>x.viewEmail!==null),"DIRECT_LOGIN_REQUIRED");
 const desired=new Set(targets.map(x=>x.viewEmail).filter(x=>x&&x!==owner));
 const file=port.getOriginalMeta(ref,m),present=new Set(file.viewers.map(x=>String(x).toLowerCase()));
 const remove=[...present].filter(x=>!desired.has(x)),add=[...desired].filter(x=>!present.has(x));
 if(remove.length||add.length){
  // Only known household readers on this original may be removed.
  for(const email of remove)DriveApp.getFileById(ref.key).removeViewer(email);
  for(const email of add){try{nfGrantOriginalReader_(d,ref.key,email)}catch{}}
  // Read once after the change, including ambiguous provider responses.
  const actual=d.drive.file(ref.key);
  nfAssert_(nfOriginalPrivate_(d,d.rootId,actual)&&actual.id===ref.key&&actual.mimeType===m.mime&&actual.bytes===m.size,"DIRECT_PERMISSION_UNAVAILABLE");
  const after=new Set(actual.viewers.map(x=>String(x).toLowerCase()));
  nfAssert_(after.size===desired.size&&[...desired].every(x=>after.has(x)),"DIRECT_PERMISSION_UNAVAILABLE");
 }
 return {ready:targets.every(x=>x.viewEmail!==null)};
}
function nfOpenOriginal_(ref,m){
 // The journal already authenticated the user, checked the original ID,
 // and authorized their record access. No Drive service calls here.
 return nfOk_({id:m.id,driveId:ref.key,mime:m.mime});
}
// One-time, owner-only migration of existing committed originals.
// No recurring trigger. Resume only if the initial run hits its time limit.
function nfPrepareOriginalSharing_(d){
 nfAssert_(nfRoute_(d)&&nfLargeEnabled_(d.properties),"NOT_READY");
 const members=nfViewMembers_(d);
 const missing=members.filter(x=>["active","invited"].includes(x.state)&&!x.viewEmail).map(x=>x.userId==="fixture-admin"?"P03L_ORIGINAL_SHARE_ADMIN_EMAIL":"P03L_ORIGINAL_SHARE_MEMBER_EMAIL");
 if(missing.length)return {...nfNo_("SHARING_EMAIL_REQUIRED"),missing};
 const stamp=d.hash(JSON.stringify(members.map(x=>[x.userId,x.viewEmail]))),key="P03L_ORIGINAL_SHARING_SETUP",p=d.properties;
 const port=nfDrive_(d,{lazy:true}),store=nfStore_(d,nfState_(d));
 return port.withLock(()=>{
  const raw=p.get(key),old=raw?JSON.parse(raw):null;
  if(old?.stamp===stamp&&old.complete===true)return nfOk_({complete:true,alreadyComplete:true});
  const cursor=old?.stamp===stamp?old.cursor??"": "",deadline=d.nowMs()+150000;
  const rows=store.query({kinds:["media"]}).sort((a,b)=>a.id.localeCompare(b.id));
  const remaining=rows.filter(x=>x.id.localeCompare(cursor)>0);let done=0,last=cursor;
  for(const row of remaining){
   if(done&&d.nowMs()>=deadline)break;
   const m=row.value.value,readers=row.value.access;
   nfAssert_(row.value.kind==="media"&&row.id==="m-"+m.id&&Array.isArray(readers)&&m.raw&&m.raw.sha256===m.sha256&&m.raw.bytes===m.size,"ORIGINAL_INTEGRITY");
   nfAssert_(nfShareOriginal_(d,port,m.raw,m,readers).ready,"DIRECT_LOGIN_REQUIRED");
   last=row.id;done++;
   p.set(key,JSON.stringify({stamp,cursor:last,complete:false}));
  }
  const complete=done===remaining.length;
  p.set(key,JSON.stringify({stamp,cursor:last,complete}));
  return nfOk_({complete,processed:done,remaining:remaining.length-done,total:rows.length});
 });
}
function prepareNyanzOriginalSharing(){return nfOwner_(nfPrepareOriginalSharing_)}
 // Explicit owner-only cleanup. No deletion of data, files, auth or backup state.
 function nfCleanupRetiredProperties_(d,props,triggerNames){
  return nfLock_(d.lock,()=>{
   nfAssert_(nfRoute_(d)&&d.properties.get("P03L_INIT")==="COMPLETE","NOT_READY");
   const prefix="P03L_RECORD_TRIAL_",keys=new Set(props.getKeys()),remove=[],skipped=[],state=props.getProperty(prefix+"STATE");
   const trialKeys=["AUTH","ENABLE","HEAD","INITIALIZED","LEGACY_HEAD","MIGRATION","ROOT_ID","STAGE_HEAD","STAGE_INITIALIZED","STATE"].map(x=>prefix+x);
   if(trialKeys.some(k=>keys.has(k))){
    const root=props.getProperty(prefix+"ROOT_ID"),safeRoot=root&&root!==d.rootId&&root!==props.getProperty("P03L_FS_ARCHIVE_ROOT_ID")&&root!==props.getProperty("P03L_FS_RESTORE_ROOT_ID")&&root!==props.getProperty("P03L_BACKUP_ROOT_ID");
    let retired=false;try{retired=!!state&&JSON.parse(state).phase==="done"}catch{}
    if(retired&&safeRoot&&!triggerNames.includes("tickNyanzRecordTrial")&&!triggerNames.includes("resumeNyanzRecordTrial"))remove.push(...trialKeys.filter(k=>keys.has(k)));
    else skipped.push("RECORD_TRIAL_NOT_CONFIRMED_RETIRED");
   }
   if(!triggerNames.includes("tickNyanzOriginalNames"))remove.push(...["P03L_NAME_GENERATION","P03L_NAME_OFFSET"].filter(k=>keys.has(k)));else skipped.push("LEGACY_NAME_TRIGGER_PRESENT");
   if(props.getProperty("P03L_DAILY_MAINTENANCE")==="v2"&&!triggerNames.includes("tickNyanzDailyNotifications")&&keys.has("P03L_NOTIFICATION_DAILY_ATTEMPT"))remove.push("P03L_NOTIFICATION_DAILY_ATTEMPT");
   for(const k of remove)props.deleteProperty(k);return nfOk_({deleted:remove.length,keys:remove,remaining:props.getKeys().length,skipped});
  });
 }
 function cleanupOldProperties(){return nfOwner_(d=>nfCleanupRetiredProperties_(d,PropertiesService.getScriptProperties(),ScriptApp.getProjectTriggers().map(t=>t.getHandlerFunction())))}
// Compatibility only: a ver.46 trigger, if installed, retires itself once.
function tickNyanzDirectViewLeases(){
 const d=p03gLiveDeps_();return nfLock_(d.lock,()=>{
  const key="P03L_DIRECT_VIEW_LEASES",raw=d.properties.get(key);
  if(raw){const entries=JSON.parse(raw),allowed=new Set(nfViewMembers_(d).map(x=>x.viewEmail));nfAssert_(Array.isArray(entries)&&entries.every(x=>allowed.has(x.email)),"LEGACY_VIEW_PERMISSION_REVIEW");d.properties.remove(key)}
  for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzDirectViewLeases")ScriptApp.deleteTrigger(t);
  return nfOk_({retired:true})
 })
}
function nfCheckFile_(d,root,file,name,m){
 nfAssert_(nfOriginalPrivate_(d,root,file)&&file.name===name&&file.parents?.length===1&&file.parents[0]===root&&file.mimeType===m.mime&&file.bytes===m.size,"ORIGINAL_INTEGRITY");
 const raw={key:file.id,bytes:m.size,sha256:m.sha256},verified=nfTransfer_(d).completed({fileId:file.id,rootId:root,name,mime:m.mime,size:m.size,sha256:m.sha256});nfAssert_(verified&&nfSame_(verified,raw),"ORIGINAL_INTEGRITY");return raw
}
function nfCopyVerified_(d,sourceRoot,raw,targetRoot,name,m){
 nfAssert_(sourceRoot!==targetRoot&&raw.bytes===m.size&&raw.sha256===m.sha256,"UNSAFE_ROOT");
 for(const root of [sourceRoot,targetRoot]){const v=d.drive.folder(root);nfAssert_(v.id===root&&livePrivate_(v,d.ownerEmail),"UNSAFE_ROOT")}
 const src=d.drive.file(raw.key);nfCheckFile_(d,sourceRoot,src,src.name,m);
 const existing=()=>{const rows=d.drive.filesByName(targetRoot,name);nfAssert_(rows.length<=1,"INTEGRITY_ERROR");return rows.length?nfCheckFile_(d,targetRoot,rows[0],name,m):null};
 const p=d.properties,k="P03L_COPY_"+d.hash(JSON.stringify([sourceRoot,raw.key,targetRoot,name])).slice(0,40);
 const prior=existing();if(prior){p.remove(k);return prior}
 // Keep a stable reserved copy ID through ambiguous responses, without
 // placing upload credentials or additional files in the user's folders.
 const t=nfTransfer_(d);
 let fileId=p.get(k);if(!fileId){fileId=t.reserve();p.set(k,fileId)}
 const dest={fileId,rootId:targetRoot,name,mime:m.mime,size:m.size,sha256:m.sha256},created=t.completed(dest)??t.copyVerified(raw,dest);
 const checked=nfCheckFile_(d,targetRoot,d.drive.file(created.key),name,m);p.remove(k);return checked
}
function nfLargeFactory_(d,store,port){
 return ({staging})=>{
  const transfer=nfTransfer_(d),rootId=d.rootId;
  const checkPrivate=(root,raw,m)=>{const r=d.drive.folder(root);nfAssert_(root===rootId&&r.id===rootId&&r.name==="NyanzManager-P03l-LIVE"&&livePrivate_(r,d.ownerEmail),"UNSAFE_ROOT");if(raw)nfAssert_(port.verifyOriginal(raw,m)===true,"ORIGINAL_INTEGRITY")};
  const verifyType=(raw,m)=>{const end=Math.min(raw.bytes,256*1024),a=transfer.range(raw,0,end).bytes,b=end<raw.bytes?transfer.range(raw,Math.max(end,raw.bytes-2),Math.min(2,raw.bytes-end)).bytes:new Uint8Array(0),head=new Uint8Array(a.length+b.length);head.set(a);head.set(b,a.length);const t=p03gDetectMedia_(head);return t?.mime===m.mime&&t.ext===m.ext};
  const committed=key=>store.get("m-"+key)!==null;
  return nyanzLargeController_.createLargeMediaController({store,transfer,rootId,now:d.nowMs,checkPrivate,verifyType,committed,decode:d.binaryTransfer.decode,directOrigin:"https://chicken-nanban-96.github.io",adopt:m=>{
   const staged=staging.open();for(const [key,x] of staged.pending)if(key!==m.id&&(d.nowMs()-x.touched>3600000||committed(key)))staged.pending.delete(key);
   nfAssert_(staged.pending.has(m.id)||staged.pending.size<100,"MEDIA_LIMIT");staged.adoptVerified(m);staged.save()
  }})
 }
}
function nfDrive_(d,{restoreId=null,lazy=false,recovery=false}={}){
 let token;const drive={...d.drive,checksum:key=>{let r;try{r=d.fetch("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(key)+"?fields=id,sha256Checksum",{method:"get",headers:{Authorization:"Bearer "+(token??(token=ScriptApp.getOAuthToken()))},muteHttpExceptions:true})}catch{return null}if(r.getResponseCode()!==200)return null;const z=JSON.parse(r.getContentText());nfAssert_(z.id===key);if(z.sha256Checksum==null)return null;nfAssert_(/^[a-f0-9]{64}$/.test(z.sha256Checksum));return z.sha256Checksum}};
 const port=createDrivePort({...d,drive,nativeOriginals:true,fastGuard:true,reuseCreatedMeta:true,reuseVerifiedOriginalMeta:lazy,lazyDriveRoot:lazy,...(!restoreId?{allowOriginalReaders:f=>nfOriginalPrivate_(d,d.rootId,f)}:{}),...(restoreId?{rootId:restoreId,keyPrefix:recovery?"P03L_FS_RECOVERY_":"P03L_FS_RESTORE_",expectedRootName:recovery?"NyanzManager-FirestoreRecovery-LIVE":"NyanzManager-FirestoreRestore-LIVE",filePrefix:recovery?"p03l-fsc-":"p03l-fsr-"}:{})});
 if(!nfLargeEnabled_(d.properties))return port;return {...port,getOriginalForDisplay:(r,m)=>port.getOriginal(r,m),...(!restoreId?{openOriginal:(r,m)=>nfOpenOriginal_(r,m),shareOriginal:(r,m,readers)=>nfShareOriginal_(d,port,r,m,readers)}:{}),rangeReadLimit:24*1024*1024,getOriginalRange:(r,m,offset,length)=>{if(offset===0){/* Provider checksum, if available, is checked once. A mismatch still fails. */port.verifyOriginal(r,m)}else port.getOriginalMeta(r,m);/* Every request checks the private root, file identity, type, size and ACL. The client verifies the complete SHA-256 before displaying the original. */return nfTransfer_(d).range(r,offset,length).bytes}}
}
function nfJournal_(d,s,port,store=nfStore_(d,s)){return nyanzLiveJournal_.createNativeFirestoreJournal({mode:"LIVE_PRIVATE",backend:port,store,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,leanHead:true,...nfCapacity_(d.properties)})}
function nfArchiveAdapter_(d,root){
 const check=(m,name,mime)=>{nfAssert_(livePrivate_(m,d.ownerEmail)&&m.name===name&&m.parents?.length===1&&m.parents[0]===root&&(!mime||m.mimeType===mime),"UNSAFE_ROOT");return m};
 const find=(name,mime)=>{nfAssert_(/^(nyanz-[A-Za-z0-9_-]{1,230}\.json|original-[a-f0-9]{64}\.[a-z0-9]{1,8})$/.test(name),"INVALID_REFERENCE");const rows=d.drive.filesByName(root,name);nfAssert_(Array.isArray(rows)&&rows.length<=1);return rows.length?check(rows[0],name,mime):null};
 const readText=name=>{const m=find(name,"application/json");return m?d.drive.readText(m.id):null};
 const readBinary=name=>{const m=find(name);return m?d.drive.readBinary(m.id):null};
 const provider=nfLargeEnabled_(d.properties)?{inspectOriginal:(name,m)=>{const f=find(name,m.mime);return f?nfCheckFile_(d,root,f,name,m):null},copyOriginal:(name,raw,m)=>nfGcsArchiveCopyCandidate_(d,d.rootId,raw,root,name,m),readOriginalRange:(raw,m,offset,length)=>{const f=d.drive.file(raw.key);nfCheckFile_(d,root,f,f.name,m);return nfTransfer_(d).range(raw,offset,length).bytes}}:{};
 return {readText,readBinary,...provider,putText:(name,text)=>{nfAssert_(typeof text==="string"&&d.byteSize(text)<=16*1024*1024,"SIZE_LIMIT");const old=find(name,"application/json");if(old)nfAssert_(d.drive.readText(old.id)===text);else check(d.drive.createJson(root,name,text),name,"application/json")},putBinary:(name,bytes,mime)=>{nfAssert_(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=24*1024*1024,"SIZE_LIMIT");const old=find(name,mime);if(old)nfAssert_(d.hashBytes(readBinary(name))===d.hashBytes(bytes));else check(d.drive.createBinary(root,name,mime,bytes),name,mime)}}
}
function nfArchive_(d,s,create=false){
 const archiveId=livePortableFolder_(d,"P03L_FS_ARCHIVE_ROOT_ID",create,"NyanzManager-FirestoreArchive-LIVE");
 return nyanzLiveArchive_.createLogicalArchive({archive:nfArchiveAdapter_(d,archiveId),archiveId,sourceId:s.sourceId,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,now:()=>new Date(d.nowMs()).toISOString()})
}
function nfPrepare_(d){
 const p=d.properties;return nfLock_(d.lock,()=>{nfAssert_(d.mode==="LIVE_PRIVATE"&&p.get("P03L_INIT")==="COMPLETE"&&nfLegacyAllowed_(d),"NOT_READY");const project=p.get("P03L_FS_PROJECT");nfAssert_(/^nyanz-fs-[a-z0-9][a-z0-9-]{2,17}$/.test(project||"")&&!project.endsWith("-"),"INVALID_CONFIG");const previousHttp=p.get("P03L_HTTP_ENABLE");nfAssert_(["0","LIVE_PRIVATE"].includes(previousHttp),"NOT_READY");p03gConfig_(p);const s={phase:"capture",project,namespace:"native_"+nfUid_(d),restoreNamespace:"native_"+nfUid_(d),sourceId:d.rootId,run:nfUid_(d),previousHttp,offset:0,plan:null,proof:null};nfAssert_(nfStore_(d,s).query().length===0,"UNSAFE_ROOT");p.set("P03L_HTTP_ENABLE","0");p.set("P03L_FS_BACKEND","DRIVE");p.remove("P03L_FS_RESTORE_ROOT_ID");p.remove("P03L_FS_RESTORE_ENABLE");p.set(NYANZ_FS_LIVE_STATE_,JSON.stringify(s));return nfOk_({phase:s.phase})})
}
function nfStep_(d){
 let s=nfState_(d);nfAssert_(s&&["capture","verify","migrate","restore","ready"].includes(s.phase)&&d.properties.get("P03L_HTTP_ENABLE")==="0"&&d.properties.get(NYANZ_FS_LIVE_BACKEND_)==="DRIVE","HTTP_MUST_BE_DISABLED");if(s.phase==="ready")return nfOk_({phase:"ready",complete:true});
 const archive=nfArchive_(d,s,true),archiveId=d.properties.get("P03L_FS_ARCHIVE_ROOT_ID");nfAssert_(!s.archiveId||s.archiveId===archiveId,"BACKUP_SOURCE_CHANGED");s.archiveId=archiveId;const port=nfDrive_(d),source=livePortableJournal_(d,port);let z;
 if(s.phase==="capture"){z=archive.captureStep({run:s.run,sourceJournal:source,sourcePort:port,maxFiles:2,offset:s.offset});if(z.ok){s.offset=z.data.progress;if(z.data.complete){s.phase="verify";s.offset=0}}}
 else if(s.phase==="verify"){z=archive.verifyStep(s.run,s.offset,2,{sequential:true});if(z.ok){s.offset=z.data.progress;if(z.data.complete)s.phase="migrate"}}
 else if(s.phase==="migrate"){const store=nfStore_(d,s),destination=nfJournal_(d,s,port,store),migration=nyanzLiveArchive_.createFirestoreMigration({sourceJournal:source,sourcePort:port,destinationJournal:destination,sourceId:s.sourceId,destinationId:s.namespace,archiveService:archive,run:s.run,emptyDestination:()=>store.query().length===0,hash:d.hash,hashBytes:d.hashBytes,readPlan:()=>s.plan,writePlan:v=>{s.plan=v;nfSave_(d,s)},readFrozenHead:()=>port.withLock(()=>port.readHead()),reuseNativeOriginals:true});z=migration.step();if(z.ok&&z.data.complete){s.proof={snapshotHash:z.data.snapshotHash,mediaHash:z.data.mediaHash,sourceGeneration:z.data.sourceGeneration};s.phase="restore"}}
 else if(s.phase==="restore"){const restoreId=livePortableFolder_(d,"P03L_FS_RESTORE_ROOT_ID",true,"NyanzManager-FirestoreRestore-LIVE"),restorePort=nfDrive_(d,{restoreId}),store=nfStore_(d,s,s.restoreNamespace);nfAssert_(!s.restoreId||s.restoreId===restoreId,"RESTORE_MISMATCH");s.restoreId=restoreId;nfLock_(d.lock,()=>{const p=d.properties;for(const [k,v] of [["P03L_FS_RESTORE_ENABLE","LIVE_PRIVATE"],["P03L_FS_RESTORE_ROOT_ID",restoreId]]){const old=p.get(k);nfAssert_(old===null||old===v,"UNSAFE_ROOT");if(old===null)p.set(k,v)}});z=archive.restoreStep({run:s.run,destinationId:restoreId,destinationJournal:nfJournal_(d,s,restorePort,store),emptyDestination:()=>store.query().length===0&&d.drive.empty(restoreId),providerChecksum:true});if(z.ok&&z.data.complete){nfAssert_(z.data.snapshotHash===s.proof.snapshotHash);s.phase="ready"}}
 if(!z.ok)return z;nfSave_(d,s);return nfOk_({phase:s.phase,complete:s.phase==="ready",progress:z.data.progress??null,total:z.data.total??null,recordsDone:z.data.recordsDone??null,recordsTotal:z.data.recordsTotal??null})
}
function nfActivate_(d){
 const s=nfState_(d),p=d.properties;if(s?.phase==="active"&&p.get("P03L_HTTP_ENABLE")==="0"){const backend=p.get(NYANZ_FS_LIVE_BACKEND_);nfAssert_(["DRIVE","NATIVE"].includes(backend),"INVALID_CONFIG");const current=nfJournal_(d,s,nfDrive_(d)).readPortableCurrent();nfAssert_(current.ok&&current.data.inventory.snapshotHash===s.proof?.snapshotHash&&current.data.inventory.mediaHash===s.proof?.mediaHash,"STALE_GENERATION");return nfLock_(d.lock,()=>{nfAssert_(nfSame_(s,nfState_(d))&&p.get("P03L_HTTP_ENABLE")==="0","STALE_GENERATION");p.set(NYANZ_FS_LIVE_BACKEND_,"NATIVE");p.set("P03L_LEGACY_BACKUP_PAUSED","YES");p.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");return nfOk_({phase:"active"})})}nfAssert_(s?.phase==="ready"&&p.get("P03L_HTTP_ENABLE")==="0"&&p.get(NYANZ_FS_LIVE_BACKEND_)==="DRIVE"&&s.plan&&s.proof,"NOT_READY");
 nfAssert_(s.archiveId===p.get("P03L_FS_ARCHIVE_ROOT_ID")&&s.restoreId===p.get("P03L_FS_RESTORE_ROOT_ID"),"RESTORE_MISMATCH");const archive=nfArchive_(d,s),verified=archive.verifyReady(s.run);nfAssert_(verified.ok&&verified.data.snapshotHash===s.proof.snapshotHash&&verified.data.mediaHash===s.proof.mediaHash,"BACKUP_NOT_VERIFIED");
 const port=nfDrive_(d),source=livePortableJournal_(d,port).readPortableCurrent(),destination=nfJournal_(d,s,port).readPortableCurrent();nfAssert_(source.ok&&destination.ok&&nfSame_(source.data.inventory.head,s.plan.head)&&nfSame_(source.data.snapshot,destination.data.snapshot)&&nfSame_(source.data.media,destination.data.media)&&source.data.inventory.snapshotHash===s.proof.snapshotHash&&destination.data.inventory.snapshotHash===s.proof.snapshotHash&&destination.data.inventory.mediaHash===s.proof.mediaHash,"STALE_GENERATION");const restored=nfJournal_(d,s,nfDrive_(d,{restoreId:s.restoreId}),nfStore_(d,s,s.restoreNamespace)).readPortableCurrent();nfAssert_(restored.ok&&restored.data.inventory.snapshotHash===s.proof.snapshotHash&&restored.data.inventory.mediaHash===s.proof.mediaHash,"RESTORE_MISMATCH");
 return port.withLock(()=>{nfAssert_(nfSame_(port.readHead(),s.plan.head)&&nfSame_(nfState_(d),s)&&p.get("P03L_HTTP_ENABLE")==="0","STALE_GENERATION");const auth=port.readAuth();auth.sessions=[];auth.challenges=[];port.writeAuth(auth);s.phase="active";p.set(NYANZ_FS_LIVE_STATE_,JSON.stringify(s));p.set(NYANZ_FS_LIVE_BACKEND_,"NATIVE");p.set("P03L_LEGACY_BACKUP_PAUSED","YES");p.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");return nfOk_({phase:"active"})})
}
function nfCancel_(d){return nfLock_(d.lock,()=>{const s=nfState_(d),p=d.properties;nfAssert_(s&&s.phase!=="active"&&s.phase!=="cancelled"&&p.get(NYANZ_FS_LIVE_BACKEND_)==="DRIVE"&&p.get("P03L_HTTP_ENABLE")==="0","NOT_READY");s.phase="cancelled";p.set(NYANZ_FS_LIVE_STATE_,JSON.stringify(s));p.set("P03L_HTTP_ENABLE",s.previousHttp);return nfOk_({phase:s.phase})})}
// Lightweight timed reminders: only read the head unless due, changed or a new day.
function nfBackupState_(p){const raw=p.get("P03L_FS_BACKUP_STATE");if(raw!==null)return JSON.parse(raw);const setting=p.get("P03L_BACKUP_SCHEDULE");return {schedule:["off","daily","weekly","monthly"].includes(setting)?setting:"weekly",requestedAt:null,lastStep:null,lastCompleteAt:null,lastCompleteGeneration:null,lastCheckedAt:null,history:[],active:null,next:0,restorePlan:null}}
function nfBackupDue_(s,now){const days={off:0,daily:1,weekly:7,monthly:30}[s.schedule];return !!(s.active?!s.active.paused:s.requestedAt!==null||days&&(s.lastCheckedAt===null||now-s.lastCheckedAt>=days*86400000))}
function nfBackupContinuation_(d){const s=nfBackupState_(d.properties);liveReconcileMaintenanceTrigger_("tickNyanzBackupContinuation",!!(s.active?!s.active.paused:s.requestedAt!==null),5)}
function nfDailyMaintenance_(d,force=false){return nfLock_(d.lock,()=>{const p=d.properties;if(!force&&p.get("P03L_DAILY_MAINTENANCE")==="v2")return nfOk_({unchanged:true});const daily="tickNyanzDailyBackup",timed="tickNyanzTimedNotifications",obsolete=new Set(["tickNyanzDailyNotifications","runP03gNotifications","tickNyanzLiveBackup","tickNyanzLiveImport","tickNyanzOriginalNames","tickNyanzPortableBackup","tickNyanzPortableRestore","tickNyanzRecordTrial","tickNyanzRecordMigration","tickNyanzFreshBackup","tickNyanzThumbnailWarmup","tickNyanzLiveStorageOptimization","resumeNyanzRecordTrial","tickNyanzFirestoreMigration"]),rows=ScriptApp.getProjectTriggers();
 const backups=rows.filter(t=>t.getHandlerFunction()===daily),notices=rows.filter(t=>t.getHandlerFunction()===timed);
 if(!backups.length)ScriptApp.newTrigger(daily).timeBased().atHour(9).everyDays(1).inTimezone("Asia/Tokyo").create();
 if(!notices.length)ScriptApp.newTrigger(timed).timeBased().everyMinutes(15).create();
 for(const t of [...backups.slice(1),...notices.slice(1),...rows.filter(t=>obsolete.has(t.getHandlerFunction()))])ScriptApp.deleteTrigger(t);
 nfBackupContinuation_(d);p.set("P03L_DAILY_MAINTENANCE","v2");return nfOk_({notificationIntervalMinutes:15,backupChecksPerDay:1})})}
function nfNotificationTick_(d){try{nfAssert_(nfRoute_(d)&&p03gHttpEnabled_(d.properties),"DISABLED");nfDailyMaintenance_(d);return nfLock_(LockService.getUserLock(),()=>{
 const p=d.properties,now=d.nowMs(),day=new Date(now+9*3600000).toISOString().slice(0,10),key="P03L_NOTIFICATION_SCHEDULE_V2",raw=p.get(key);let prior=null;try{prior=raw?JSON.parse(raw):null}catch{}
 if(Number.isFinite(prior?.retryAt)&&prior.retryAt>now)return {ok:true,code:"NOTIFICATION_BACKOFF"};
 const defer=code=>{if(code==="FIRESTORE_QUOTA"||code==="FIRESTORE_ACCESS")nfLock_(d.lock,()=>p.set(key,JSON.stringify({...prior,retryAt:now+3600000})));return nfNo_(code)};
 let h;try{h=nfStore_(d,nfState_(d)).get("head")}catch(e){return defer(nfError_(e).code)}
 const generation=h?.value?.generation;nfAssert_(Number.isSafeInteger(generation)&&generation>=0,"INTEGRITY_ERROR");
 if(prior?.day===day&&prior.generation===generation&&(prior.nextDue===null||Number.isFinite(prior.nextDue)&&prior.nextDue>now))return {ok:true,code:"NOT_DUE"};
 const r=nfServer_(d,{http:true}).runScheduledNotifications({sparse:true});if(!r.ok)return defer(r.code);
 const nextDue=r.data.nextDue;nfAssert_(nextDue===null||Number.isFinite(nextDue)&&nextDue>now,"INTEGRITY_ERROR");
 nfLock_(d.lock,()=>p.set(key,JSON.stringify({day,generation:r.data.generation,nextDue})));return r
 })}catch(e){return nfError_(e)}}
function tickNyanzTimedNotifications(){const r=nfNotificationTick_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
function tickNyanzDailyNotifications(){return tickNyanzTimedNotifications()}
function tickNyanzDailyBackup(){const r=nfBackupTick_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
function tickNyanzBackupContinuation(){return tickNyanzDailyBackup()}
function nfBackup_(d,s,{worker=false}={}){
 const p=d.properties,port=worker?nfGcsBackupSourcePort_(d,s,nfDrive_(d)):null;let opened;const archive=Object.fromEntries(["captureStep","verifyStep","verifyReady","exportManifest","exportSnapshot","exportOriginal","catalogue","restorePreview"].map(k=>[k,(...args)=>(opened??(opened=nfArchive_(d,s)))[k](...args)]));
 return nyanzLiveBackup_.createLogicalBackupController({archive,sourceJournal:worker?nfJournal_(d,s,port):null,sourcePort:port,readState:()=>nfBackupState_(p),writeState:v=>{const raw=JSON.stringify(v);nfAssert_(d.byteSize(raw)<8000,"SIZE_LIMIT");p.set("P03L_FS_BACKUP_STATE",raw)},withStateLock:fn=>nfLock_(d.lock,fn),withWorkerLock:fn=>nfLock_(LockService.getUserLock(),fn),uuid:d.uuid,packSelection:selection=>nfPackSelection_(d,selection),readSelection:plan=>nfReadSelection_(d,plan),now:d.nowMs})
}
// Generated previews are independent, regenerable Firestore documents.
// They do not alter record generations, original files or backup manifests.
function nfPreviewStore_(store,port){
 const key=k=>{nfAssert_(/^[a-f0-9]{64}$/.test(k),"VALIDATION_ERROR");return "preview-"+k};
 const memo=new Map(),get=k=>{const id=key(k),row=store.get(id);memo.set(id,row);return row};
 const decode=(k,row)=>{if(!row)return null;nfAssert_(row.value.kind==="preview"&&row.value.key===k&&typeof row.value.text==="string"&&row.value.text.length<=280000,"INTEGRITY_ERROR");return row.value.text};
 const read=k=>decode(k,get(k));
 const write=(k,text)=>{nfAssert_(typeof text==="string"&&text.length<=280000,"SIZE_LIMIT");const id=key(k),row=memo.has(id)?memo.get(id):get(k);memo.delete(id);const old=decode(k,row);if(old!==null)return old;try{store.commit([{id:key(k),version:null,value:{kind:"preview",key:k,text}}]);memo.delete(key(k));return text}catch(e){memo.delete(key(k));const actual=read(k);if(actual!==null)return actual;throw e}};
 const repair=(k,text)=>{nfAssert_(typeof text==="string"&&text.length<=280000,"SIZE_LIMIT");const id=key(k),old=store.get(id);memo.delete(id);if(old!==null)nfAssert_(old.value.kind==="preview"&&old.value.key===k,"INTEGRITY_ERROR");store.commit([{id,version:old?.version??null,value:{kind:"preview",key:k,text}}]);memo.delete(id);return text};
 return {cacheProvider:true,readDerived(k){const cached=read(k);if(cached!==null)return cached;const legacy=port.readDerived(k);if(legacy!==null)try{return write(k,legacy)}catch{}return legacy},writeDerived:write,repairDerived:repair};
}
function nfServer_(d,{http=false}={}){
 const s=nfState_(d),p=d.properties;nfAssert_(nfRoute_(d),"NOT_READY");const config=p03gConfig_(p),store=nfStore_(d,s),raw=nfGcsLivePort_(d,store,nfDrive_(d,{lazy:true})),port={...raw,...nfPreviewStore_(store,raw),withLock:fn=>raw.withLock(()=>{nfAssert_(nfRoute_(d)&&nfSame_(nfState_(d),s)&&p.get("P03L_INIT")==="COMPLETE"&&(!http||p03gHttpEnabled_(p)),"DISABLED");return fn()})};
 return createP03gServer_({mode:"LIVE_PRIVATE",authPolicy:"GOOGLE_BOUND",deferMedia:true,cacheAuth:true,deltaViews:true,...nfCapacity_(p),...(nfLargeEnabled_(p)?{largeMediaFactory:nfGcsLargeFactoryCandidate_(d,store,raw)}:{}),storageQuota:d.storageQuota,binaryTransfer:d.binaryTransfer,backupControl:(action,payload)=>{const r=nfBackup_(d,s).control(action,payload);if(r.ok&&action==="request")try{nfBackupContinuation_(d)}catch{}return r},stagePortFactory:port=>nyanzLiveStage_.createNativeStagePort({port,store}),journalFactory:cfg=>nyanzLiveJournal_.createNativeFirestoreJournal({...cfg,store,leanHead:true}),port,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,uuid:d.uuid,now:d.nowMs,authEnv:{config,sessionTouchInterval:60,retainVerifiedEmail:true,hash:d.sessionHash,equal:(a,b)=>{if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0},derive:x=>d.derive(x,config.seed),exchange:(code,verifier)=>liveVerifiedExchange_(d,config,code,verifier)}})
}
function nfBackupTick_(d){try{nfAssert_(nfRoute_(d)&&p03gHttpEnabled_(d.properties),"DISABLED");nfDailyMaintenance_(d);const due=nfBackupDue_(nfBackupState_(d.properties),d.nowMs());const r=due?nfBackup_(d,nfState_(d),{worker:true}).tick():{ok:true,code:"NOT_DUE"};nfLock_(d.lock,()=>nfBackupContinuation_(d));return r}catch(e){return nfError_(e)}}
function nfOwner_(fn){let r;try{r=nfLock_(LockService.getUserLock(),()=>fn(p03gLiveDeps_()))}catch(e){r=nfError_(e)}console.log(JSON.stringify(r));return r}
function prepareNyanzFirestoreMigration(){return nfOwner_(nfPrepare_)}
function stepNyanzFirestoreMigration(){return nfOwner_(nfStep_)}
function activateNyanzFirestoreMigration(){const r=nfOwner_(nfActivate_);if(!r.ok)return r;stopNyanzFirestoreMigration();const maintenance=installNyanzLiveMaintenance();const out={...r,maintenance};console.log(JSON.stringify(out));return out}
function cancelNyanzFirestoreMigration(){const r=nfOwner_(nfCancel_);if(r.ok)stopNyanzFirestoreMigration();return r}
function showNyanzFirestoreMigration(){return nfOwner_(d=>{const s=nfState_(d);return nfOk_({phase:s?.phase??"not_started",backend:d.properties.get(NYANZ_FS_LIVE_BACKEND_)??"DRIVE",complete:s?.phase==="ready"||s?.phase==="active"})})}

// One owner start, automatic bounded continuation, no automatic activation.
function stopNyanzFirestoreMigration(){liveReconcileMaintenanceTrigger_("tickNyanzFirestoreMigration",false,1);return nfOk_({stopped:true})}
function tickNyanzFirestoreMigration(){
 const r=nfOwner_(d=>{const start=d.nowMs();let z;do{z=nfStep_(d);if(!z.ok||z.data.complete)return z}while(d.nowMs()-start<45000);return z});
 if(r.data?.complete||!r.ok&&r.code!=="BUSY")stopNyanzFirestoreMigration();return r
}
function startNyanzFirestoreMigration(){
 const r=nfOwner_(d=>{const s=nfState_(d);if(!s||s.phase==="cancelled")return nfPrepare_(d);nfAssert_(s.phase!=="active","NOT_READY");return nfOk_({phase:s.phase,complete:s.phase==="ready"})});
 if(!r.ok||r.data.complete)return r;liveReconcileMaintenanceTrigger_("tickNyanzFirestoreMigration",true,1);return tickNyanzFirestoreMigration()
}
// Backup recovery stays isolated. It never switches the HTTP route or erases a live record.
function nfRecoveryState_(d){const raw=d.properties.get("P03L_FS_RECOVERY_STATE");return raw===null?null:JSON.parse(raw)}
function nfSelectionAdapter_(d){return nfArchiveAdapter_(d,livePortableFolder_(d,"P03L_FS_ARCHIVE_ROOT_ID",false,"NyanzManager-FirestoreArchive-LIVE"))}
function nfPackSelection_(d,selection){if(selection===null)return {selection:null};const raw=JSON.stringify(selection),digest=d.hash(raw),name="nyanz-selection-"+digest+".json";const adapter=nfSelectionAdapter_(d);adapter.putText(name,raw);nfAssert_(adapter.readText(name)===raw,"WRITE_FAILED");return {selectionRef:digest}}
function nfReadSelection_(d,plan){if(Object.hasOwn(plan,"selection"))return plan.selection;nfAssert_(/^[a-f0-9]{64}$/.test(plan.selectionRef||""));const raw=nfSelectionAdapter_(d).readText("nyanz-selection-"+plan.selectionRef+".json");nfAssert_(typeof raw==="string"&&d.hash(raw)===plan.selectionRef);const selection=JSON.parse(raw);nfAssert_(Array.isArray(selection)&&selection.length>0&&selection.every(x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x))&&new Set(selection).size===selection.length);return selection}
function nfPrepareRecovery_(d,selected=false){
 return nfLock_(d.lock,()=>{const p=d.properties,s=nfState_(d),old=nfRecoveryState_(d);nfAssert_(nfRoute_(d)&&(!old||old.phase==="complete"||old.phase==="cancelled"),"NOT_READY");
 const backup=JSON.parse(p.get("P03L_FS_BACKUP_STATE")||"null");nfAssert_(backup&&Array.isArray(backup.history)&&backup.history.length,"BACKUP_REQUIRED");
 const plan=backup.restorePlan??null,selection=plan?nfReadSelection_(d,plan):null;nfAssert_(!plan||(selected?Array.isArray(selection)&&selection.length>0:selection===null),"RESTORE_PLAN_EXISTS");const last=plan??(selected?null:backup.history.at(-1));
 nfAssert_(last&&(!selected||Array.isArray(selection)&&selection.length>0),"BACKUP_REQUIRED");
 const state={phase:"restore",namespace:"native_"+nfUid_(d),project:s.project,run:last.run,backupGeneration:last.backupGeneration,...(selected?(plan.selectionRef?{selectionRef:plan.selectionRef}:nfPackSelection_(d,selection)):{selection:null}),root:null,proof:null};
 nfAssert_(state.namespace!==s.namespace&&state.namespace!==s.restoreNamespace,"UNSAFE_ROOT");
 p.remove("P03L_FS_RECOVERY_ROOT_ID");p.remove("P03L_FS_RECOVERY_ENABLE");p.set("P03L_FS_RECOVERY_STATE",JSON.stringify(state));return nfOk_({phase:state.phase,backupGeneration:state.backupGeneration})})
}
function nfRecoveryStep_(d){
 const p=d.properties,s=nfState_(d),r=nfRecoveryState_(d);nfAssert_(nfRoute_(d)&&r?.phase==="restore"&&r.project===s.project&&r.namespace!==s.namespace&&r.namespace!==s.restoreNamespace,"NOT_READY");
 const archive=nfArchive_(d,s);if(!r.root){const check=archive.verifyReady(r.run);if(!check.ok)return check}
 const root=livePortableFolder_(d,"P03L_FS_RECOVERY_ROOT_ID",true,"NyanzManager-FirestoreRecovery-LIVE");
 nfAssert_(![s.archiveId,s.restoreId,s.sourceId].includes(root)&&(!r.root||r.root===root),"UNSAFE_ROOT");r.root=root;
 nfLock_(d.lock,()=>{p.set("P03L_FS_RECOVERY_ENABLE","LIVE_PRIVATE");p.set("P03L_FS_RECOVERY_STATE",JSON.stringify(r))});
 const store=nfStore_(d,s,r.namespace),port=nfGcsRecoveryPort_(d,s,store,nfDrive_(d,{restoreId:root,recovery:true})),journal=nfJournal_(d,s,port,store),z=archive.restoreStep({run:r.run,destinationId:root,destinationJournal:journal,emptyDestination:()=>store.query().length===0&&d.drive.empty(root),selection:nfReadSelection_(d,r),...(nfLargeEnabled_(p)?{restoreOriginal:(raw,m)=>nfGcsRestoreCopyCandidate_(d,s,store,r.namespace,root,raw,m,port)}:{})});
 if(!z.ok)return z;if(z.data.complete){const check=archive.verifyReady(r.run);if(!check.ok)return check;const actual=journal.readPortableCurrent();nfAssert_(actual.ok&&actual.data.inventory.snapshotHash===z.data.snapshotHash,"RESTORE_MISMATCH");r.phase="complete";r.proof={snapshotHash:actual.data.inventory.snapshotHash,mediaHash:actual.data.inventory.mediaHash};nfLock_(d.lock,()=>{p.set("P03L_FS_RECOVERY_STATE",JSON.stringify(r));const backup=JSON.parse(p.get("P03L_FS_BACKUP_STATE")||"null"),plan=backup?.restorePlan;if(plan&&plan.run===r.run&&plan.backupGeneration===r.backupGeneration&&(plan.selectionRef&&r.selectionRef?plan.selectionRef===r.selectionRef:nfSame_(nfReadSelection_(d,plan),nfReadSelection_(d,r)))){backup.restorePlan=null;p.set("P03L_FS_BACKUP_STATE",JSON.stringify(backup))}})}
 return nfOk_({phase:r.phase,complete:r.phase==="complete",progress:z.data.progress??null,total:z.data.total??null,recordsDone:z.data.recordsDone??null,recordsTotal:z.data.recordsTotal??null})
}
// Cancel only the pending intent / isolated recovery; retain every archived and restored file.
function nfCancelRecovery_(d){return nfLock_(d.lock,()=>{nfAssert_(nfRoute_(d),"NOT_READY");const p=d.properties,r=nfRecoveryState_(d),backup=JSON.parse(p.get("P03L_FS_BACKUP_STATE")||"null");if(r?.phase==="restore"){r.phase="cancelled";p.set("P03L_FS_RECOVERY_STATE",JSON.stringify(r))}if(backup?.restorePlan){backup.restorePlan=null;p.set("P03L_FS_BACKUP_STATE",JSON.stringify(backup))}return nfOk_({cancelled:true})})}
function cancelNyanzFirestoreRecovery(){return nfOwner_(nfCancelRecovery_)}
function prepareNyanzFirestoreFullRecovery(){return nfOwner_(d=>nfPrepareRecovery_(d,false))}
function prepareNyanzFirestoreSelectedRecovery(){return nfOwner_(d=>nfPrepareRecovery_(d,true))}
function stepNyanzFirestoreRecovery(){return nfOwner_(nfRecoveryStep_)}
function showNyanzFirestoreRecovery(){return nfOwner_(d=>{const r=nfRecoveryState_(d);return nfOk_({phase:r?.phase??"not_started",backupGeneration:r?.backupGeneration??null,complete:r?.phase==="complete"})})}

// Reopen the existing native store after an intentional pause, not the old Drive HEAD.
function nfResumeNative_(d){nfGcsResumeGuard_(d);const p=d.properties,s=nfState_(d);nfAssert_(nfRoute_(d)&&p.get("P03L_HTTP_ENABLE")==="0","NOT_READY");const port=nfDrive_(d),current=nfJournal_(d,s,port).readPortableCurrent();if(!current.ok)return current;return nfLock_(d.lock,()=>{nfAssert_(nfSame_(nfState_(d),s)&&p.get(NYANZ_FS_LIVE_BACKEND_)==="NATIVE"&&p.get("P03L_HTTP_ENABLE")==="0","STALE_GENERATION");p.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");return nfOk_({phase:"active",generation:current.data.generation})})}
function resumeNyanzFirestoreLive(){const r=nfOwner_(nfResumeNative_);if(!r.ok)return r;return {...r,maintenance:installNyanzLiveMaintenance()}}


// Owner-only real-provider check. The temporary roots contain generated bytes
// exclusively and are isolated from all production and archived data.
function nfLargeSmokeCleanup_(d,roots){
 nfAssert_(Array.isArray(roots)&&roots.length<=3,"SMOKE_CLEANUP_REQUIRED");
 const protectedIds=[d.rootId,d.properties.get("P03L_FS_ARCHIVE_ROOT_ID"),d.properties.get("P03L_FS_RECOVERY_ROOT_ID"),d.properties.get("P03L_FS_RESTORE_ROOT_ID"),d.properties.get("P03L_BACKUP_ROOT_ID"),d.properties.get("P03L_RESTORE_ROOT_ID")];
 for(const item of roots){
  nfAssert_(item&&/^[A-Za-z0-9_-]{1,100}$/.test(item.id)&&/^NyanzManager-LargeCheck-[a-z0-9]{12,32}-(source|archive|restore)$/.test(item.name)&&!protectedIds.includes(item.id),"SMOKE_CLEANUP_REQUIRED");
  const headers={Authorization:"Bearer "+ScriptApp.getOAuthToken()},url="https://www.googleapis.com/drive/v3/files/"+item.id,probe=d.fetch(url+"?fields=id,name,trashed",{method:"get",headers,muteHttpExceptions:true});
  if(probe.getResponseCode()===404)continue;
  nfAssert_(probe.getResponseCode()===200,"SMOKE_CLEANUP_REQUIRED");const p=JSON.parse(probe.getContentText());nfAssert_(p.id===item.id&&p.name===item.name,"SMOKE_CLEANUP_REQUIRED");
  const folder=d.drive.folder(item.id);nfAssert_(folder.id===item.id&&folder.name===item.name&&livePrivate_(folder,d.ownerEmail),"SMOKE_CLEANUP_REQUIRED");
  const removed=d.fetch(url,{method:"delete",headers,muteHttpExceptions:true});nfAssert_([204,404].includes(removed.getResponseCode()),"SMOKE_CLEANUP_REQUIRED");
 }
}
function nfVerifyAndEnableLargeMedia_(d){
 const p=d.properties,s=nfState_(d);nfAssert_(nfRoute_(d)&&s.phase==="active"&&p03gHttpEnabled_(p),"NOT_READY");
 if(nfLargeEnabled_(p))return nfOk_({enabled:true,alreadyEnabled:true});
 const cleanupKey="P03L_LARGE_SMOKE_ROOTS",stale=p.get(cleanupKey);if(stale){nfLargeSmokeCleanup_(d,JSON.parse(stale));p.remove(cleanupKey)}
 const roots=[],tag=nfUid_(d),size=25*1024*1024+17,unit=2*1024*1024,transfer=nfTransfer_(d);
 const makeRoot=role=>{const name="NyanzManager-LargeCheck-"+tag+"-"+role,folder=DriveApp.createFolder(name),id=folder.getId();roots.push({id,name});p.set(cleanupKey,JSON.stringify(roots));const v=d.drive.folder(id);nfAssert_(v.id===id&&v.name===name&&livePrivate_(v,d.ownerEmail)&&d.drive.empty(id),"UNSAFE_ROOT");return id};
 const piece=(offset,length)=>{const a=new Uint8Array(length);a.fill(42);if(offset===0)a.set([37,80,68,70,45,49,46,55]);return a};
 let copyKeys=[],out=null,error=null;
 try{
  const source=makeRoot("source"),archive=makeRoot("archive"),restore=makeRoot("restore");
  const digest=nyanzLargeHash_.createIncrementalSHA256();for(let off=0;off<size;off+=unit)digest.update(piece(off,Math.min(unit,size-off)));
  const m={id:"local-smoke",name:"check.pdf",mime:"application/pdf",ext:"pdf",size,sha256:digest.digest()},spec={fileId:transfer.reserve(),rootId:source,name:"check.pdf",mime:m.mime,size,sha256:m.sha256},session=transfer.start(spec);
  let z;for(let off=0;off<size;){const bytes=piece(off,Math.min(unit,size-off));z=transfer.chunk(spec,session,off,bytes);nfAssert_(z.offset===off+bytes.length,"TRANSFER_OUTCOME_UNKNOWN");off=z.offset;if(off===unit){const confirmed=transfer.status(spec,session);nfAssert_(confirmed.offset===off&&!confirmed.complete,"TRANSFER_OUTCOME_UNKNOWN")}}
  nfAssert_(z.complete&&z.raw,"ORIGINAL_INTEGRITY");const raw=nfCheckFile_(d,source,d.drive.file(z.raw.key),spec.name,m);
  const first=transfer.range(raw,0,16).bytes,last=transfer.range(raw,size-17,17).bytes;nfAssert_(nfSame_(Array.from(first),Array.from(piece(0,16)))&&nfSame_(Array.from(last),Array.from(piece(size-17,17))),"ORIGINAL_INTEGRITY");
  const name="original-"+m.sha256+".pdf",key=(a,r,b,n)=>"P03L_COPY_"+d.hash(JSON.stringify([a,r.key,b,n])).slice(0,40);
  copyKeys.push(key(source,raw,archive,name));const backed=nfCopyVerified_(d,source,raw,archive,name,m);
  copyKeys.push(key(archive,backed,restore,"check.pdf"));const restored=nfCopyVerified_(d,archive,backed,restore,"check.pdf",m);
  nfAssert_(new Set([raw.key,backed.key,restored.key]).size===3&&restored.sha256===m.sha256,"RESTORE_MISMATCH");
  out={enabled:true,providerUpload:true,rangeRead:true,backupCopy:true,restoreCopy:true,verifiedBytes:size}
 }catch(e){error=e}
 // Never enable if cleanup or verification failed. A retry first removes
 // only the exact generated test folders recorded above.
 nfLargeSmokeCleanup_(d,roots);p.remove(cleanupKey);for(const k of copyKeys)p.remove(k);
 if(error)throw error;
 nfAssert_(out,"ORIGINAL_INTEGRITY");
 return nfLock_(d.lock,()=>{nfAssert_(nfRoute_(d)&&nfSame_(s,nfState_(d))&&p03gHttpEnabled_(p),"STALE_GENERATION");p.set("P03L_LARGE_MEDIA_ENABLE","VERIFIED");return nfOk_(out)})
}
function verifyAndEnableNyanzLargeMedia(){return nfOwner_(nfVerifyAndEnableLargeMedia_)}


const nyanzGcsHash_=(()=>{

// Incremental SHA-256 for local File/Blob slices. No full-file buffer.
// A digest is finalized once. Byte counts are bounded by Number safe integers.
const K=new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
const rot=(x,n)=>(x>>>n)|(x<<(32-n));
function createIncrementalSHA256(checkpoint=null){
 const h=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]),w=new Uint32Array(64),tail=new Uint8Array(64);let used=0,total=0,done=false;
 if(checkpoint!==null){
  const v=checkpoint,word=x=>Number.isInteger(x)&&x>=0&&x<=0xffffffff,byte=x=>Number.isInteger(x)&&x>=0&&x<=255;
  if(!v||!Array.isArray(v.h)||v.h.length!==8||!v.h.every(word)||!Number.isSafeInteger(v.total)||v.total<0||!Array.isArray(v.tail)||v.tail.length!==v.total%64||!v.tail.every(byte))throw Error("INVALID_HASH_CHECKPOINT");
  h.set(v.h);tail.set(v.tail);used=v.tail.length;total=v.total;
 }
 function block(v,off){for(let i=0;i<16;i++){const j=off+4*i;w[i]=(v[j]<<24)|(v[j+1]<<16)|(v[j+2]<<8)|v[j+3]}for(let i=16;i<64;i++){const x=w[i-15],y=w[i-2],s0=rot(x,7)^rot(x,18)^(x>>>3),s1=rot(y,17)^rot(y,19)^(y>>>10);w[i]=(w[i-16]+s0+w[i-7]+s1)>>>0}let [a,b,c,d,e,f,g,z]=h;for(let i=0;i<64;i++){const s1=rot(e,6)^rot(e,11)^rot(e,25),ch=(e&f)^(~e&g),t1=(z+s1+ch+K[i]+w[i])>>>0,s0=rot(a,2)^rot(a,13)^rot(a,22),maj=(a&b)^(a&c)^(b&c),t2=(s0+maj)>>>0;z=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0}h[0]+=a;h[1]+=b;h[2]+=c;h[3]+=d;h[4]+=e;h[5]+=f;h[6]+=g;h[7]+=z}
 function update(v){if(done||!(v instanceof Uint8Array)||!Number.isSafeInteger(total+v.length))throw Error("INVALID_HASH_INPUT");total+=v.length;let i=0;if(used){const n=Math.min(64-used,v.length);tail.set(v.subarray(0,n),used);used+=n;i=n;if(used===64){block(tail,0);used=0}}for(;i+64<=v.length;i+=64)block(v,i);if(i<v.length){tail.set(v.subarray(i),0);used=v.length-i}}
 function digest(){if(done)throw Error("HASH_FINALIZED");done=true;tail[used++]=128;tail.fill(0,used);if(used>56){block(tail,0);tail.fill(0)}const dv=new DataView(tail.buffer);dv.setUint32(56,Math.floor(total/0x20000000));dv.setUint32(60,(total%0x20000000)*8);block(tail,0);return Array.from(h,n=>n.toString(16).padStart(8,"0")).join("")}
 function exportCheckpoint(){if(done)throw Error("HASH_FINALIZED");return {h:Array.from(h),total,tail:Array.from(tail.subarray(0,used))}}
 return {update,digest,checkpoint:exportCheckpoint}
}
async function hashBlob(blob,{chunkSize=1024*1024,progress=()=>{},cancelled=()=>false}={}){if(!blob||!Number.isSafeInteger(blob.size)||blob.size<0||typeof blob.slice!=="function"||!Number.isSafeInteger(chunkSize)||chunkSize<1||chunkSize>8*1024*1024)throw Error("INVALID_FILE");const h=createIncrementalSHA256();for(let offset=0;offset<blob.size;){if(cancelled())throw Error("CANCELLED");const end=Math.min(blob.size,offset+chunkSize),b=new Uint8Array(await blob.slice(offset,end).arrayBuffer());if(b.length!==end-offset||cancelled())throw Error(cancelled()?"CANCELLED":"READ_FAILED");h.update(b);offset=end;progress(offset,blob.size)}return h.digest()}
return {createIncrementalSHA256};

})();

const nyanzGcsPort_=(()=>{

// Private Cloud Storage transport. No keys, public ACL or arbitrary target URLs.
// Provider requests are injected; the production caller must enforce app ACL.
const fail=code=>{throw Error(code)},assert=(x,code="GCS_INVALID")=>{if(!x)fail(code)};
const sha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x),key=x=>typeof x==="string"&&/^gcs-[a-f0-9]{64}$/.test(x);
const pos=x=>Number.isSafeInteger(x)&&x>0,enc=x=>encodeURIComponent(x).replace(/[!'()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
const header=(r,k)=>{const v=Object.entries(r.headers||{}).find(([n])=>n.toLowerCase()===k)?.[1];return Array.isArray(v)?v.length===1?String(v[0]):null:v==null?null:String(v)};
const json=r=>{try{return JSON.parse(r.text)}catch{fail("GCS_INVALID_RESPONSE")}};
function createGcsObjectPort({bucket,signer,request,hash,base64Text,base64Hex,now=()=>Date.now()}){
 assert(typeof bucket==="string"&&/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)&&typeof signer==="string"&&/^[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(signer)&&[request,hash,base64Text,base64Hex,now].every(f=>typeof f==="function"),"GCS_CONFIG");
 const base="https://storage.googleapis.com",objectBase=base+"/storage/v1/b/"+enc(bucket)+"/o/",uploadBase=base+"/upload/storage/v1/b/"+enc(bucket)+"/o";
 const call=r=>{let z;try{z=request(r)}catch{fail("GCS_OUTCOME_UNKNOWN")}assert(z&&Number.isInteger(z.status),"GCS_OUTCOME_UNKNOWN");if(z.status===429||z.status>=500)fail("GCS_OUTCOME_UNKNOWN");return z};
 function spec(m){assert(m&&key(m.key)&&pos(m.size)&&sha(m.sha256)&&typeof m.mime==="string"&&/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(m.mime));return m}
 function check(r,m){const v=json(r);assert(v.bucket===bucket&&v.name===m.key&&String(v.size)===String(m.size)&&v.contentType===m.mime&&v.metadata?.nyanzSha256===m.sha256&&typeof v.generation==="string"&&/^[0-9]+$/.test(v.generation)&&typeof v.crc32c==="string"&&/^[A-Za-z0-9+/]{6}==$/.test(v.crc32c)&&!v.contentEncoding,"GCS_INTEGRITY");return {key:m.key,bytes:m.size,sha256:m.sha256,generation:v.generation,crc32c:v.crc32c}}
 function completed(m){spec(m);const r=call({method:"get",url:objectBase+enc(m.key),authenticated:true});if(r.status===404)return null;assert(r.status===200,"GCS_ACCESS");return check(r,m)}
 function session(u){assert(typeof u==="string"&&u.length<=4096&&!/[\s#]/.test(u)&&u.startsWith(uploadBase+"?"),"GCS_INVALID_SESSION");const q=u.slice(uploadBase.length+1);assert(/(?:^|&)upload_id=[A-Za-z0-9_%.-]+(?:&|$)/.test(q),"GCS_INVALID_SESSION");return u}
 function start(m,origin=null){spec(m);assert(origin===null||origin==="https://chicken-nanban-96.github.io","GCS_INVALID_ORIGIN");const r=call({method:"post",url:uploadBase+"?uploadType=resumable&ifGenerationMatch=0",authenticated:true,headers:{"Content-Type":"application/json","X-Upload-Content-Type":m.mime,"X-Upload-Content-Length":String(m.size),...(origin?{Origin:origin}:{})},text:JSON.stringify({name:m.key,contentType:m.mime,cacheControl:"private, no-store",metadata:{nyanzSha256:m.sha256},...(m.crc32c?{crc32c:m.crc32c}:{})})});assert(r.status===200||r.status===201,"GCS_START_FAILED");return session(header(r,"location"))}
 function result(r,m){if(r.status===200||r.status===201)return {offset:m.size,complete:true,object:check(r,m)};if(r.status===308){const h=header(r,"range"),v=h===null?0:Number(/^bytes=0-([0-9]+)$/.exec(h)?.[1])+1;assert(Number.isSafeInteger(v)&&v>=0&&v<m.size,"GCS_INVALID_RESPONSE");return {offset:v,complete:false}}if(r.status===404||r.status===410)fail("GCS_SESSION_EXPIRED");if(r.status===412)fail("GCS_OBJECT_EXISTS");fail("GCS_TRANSFER_FAILED")}
 function status(m,u){spec(m);return result(call({method:"put",url:session(u),authenticated:false,headers:{"Content-Range":"bytes */"+m.size},bytes:new Uint8Array(0)}),m)}
 function chunk(m,u,offset,bytes){spec(m);assert(Number.isSafeInteger(offset)&&offset>=0&&offset<m.size&&bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=8*1024*1024&&offset+bytes.length<=m.size&&(offset+bytes.length===m.size||bytes.length%(256*1024)===0));const z=result(call({method:"put",url:session(u),authenticated:false,headers:{"Content-Type":m.mime,"Content-Range":"bytes "+offset+"-"+(offset+bytes.length-1)+"/"+m.size},bytes}),m);assert(z.offset<=offset+bytes.length,"GCS_INVALID_RESPONSE");return z}
 function range(m,object,offset,length){spec(m);assert(object?.key===m.key&&object.bytes===m.size&&object.sha256===m.sha256&&/^[0-9]+$/.test(object.generation)&&Number.isSafeInteger(offset)&&offset>=0&&offset<m.size&&pos(length)&&length<=8*1024*1024);const end=Math.min(m.size,offset+length)-1,url=m.mime==="image/heic"?base+"/"+enc(bucket)+"/"+enc(m.key)+"?generation="+enc(object.generation)+"&response-content-type=application%2Foctet-stream":objectBase+enc(m.key)+"?alt=media&generation="+enc(object.generation),r=call({method:"get",url,authenticated:true,headers:{Range:"bytes="+offset+"-"+end},binary:true});assert(r.status===206&&header(r,"content-range")==="bytes "+offset+"-"+end+"/"+m.size&&r.bytes instanceof Uint8Array&&r.bytes.length===end-offset+1,"GCS_RANGE_FAILED");return r.bytes}
 function signedGet(m,object,{ttl=300,binaryProbe=false}={}){
  spec(m);assert(object?.key===m.key&&object.bytes===m.size&&object.sha256===m.sha256&&/^[0-9]+$/.test(object.generation)&&Number.isInteger(ttl)&&ttl>=30&&ttl<=600,"GCS_INVALID_SIGN");
  const time=new Date(now()).toISOString().replace(/[-:]|\.\d{3}/g,""),date=time.slice(0,8),scope=date+"/auto/storage/goog4_request",uri="/"+enc(bucket)+"/"+enc(m.key),q={"X-Goog-Algorithm":"GOOG4-RSA-SHA256","X-Goog-Credential":signer+"/"+scope,"X-Goog-Date":time,"X-Goog-Expires":String(ttl),"X-Goog-SignedHeaders":"host",generation:object.generation};
  // GAS probes alone may override the response MIME; browser links retain the original MIME.
  assert(typeof binaryProbe==="boolean"&&(!binaryProbe||m.mime==="image/heic"),"GCS_INVALID_SIGN");
  if(binaryProbe)q["response-content-type"]="application/octet-stream";
  const query=Object.keys(q).sort().map(k=>enc(k)+"="+enc(q[k])).join("&"),canonical=["GET",uri,query,"host:storage.googleapis.com\n","host","UNSIGNED-PAYLOAD"].join("\n"),toSign=["GOOG4-RSA-SHA256",time,scope,hash(canonical)].join("\n");
  const r=call({method:"post",url:"https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/"+enc(signer)+":signBlob",authenticated:true,headers:{"Content-Type":"application/json"},text:JSON.stringify({payload:base64Text(toSign)})});
  assert(r.status===200,"GCS_SIGN_DENIED");const sig=base64Hex(json(r).signedBlob);assert(typeof sig==="string"&&/^(?:[0-9a-f]{2}){128,512}$/.test(sig),"GCS_INVALID_SIGNATURE");
  return {url:base+uri+"?"+query+"&X-Goog-Signature="+sig,expiresAt:Math.floor(now()/1000)+ttl};
 }
 return {completed,start,status,chunk,range,signedGet};
}
return {createGcsObjectPort};

})();

const nyanzGcsMigration_=(()=>{
const {createIncrementalSHA256}=nyanzGcsHash_;
// Owner-only, two-phase migration. No writes to business records until the
// verified cutover transaction; old Drive originals are never deleted here.

const fail=x=>{throw Error(x)},assert=(v,c="GCS_MIGRATION_INTEGRITY")=>{if(!v)fail(c)},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),clone=x=>JSON.parse(JSON.stringify(x)),sha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x),id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x),int=x=>Number.isSafeInteger(x)&&x>=0;
const MiB=1024*1024,GiB=1024*MiB;
function inventory(head,rows,hash){
 assert(head?.id==="head"&&head.value?.format==="native-v3"&&int(head.value.generation)&&Array.isArray(rows)&&typeof hash==="function","GCS_UNSUPPORTED_SCHEMA");
 const seen=new Set(),keys=new Set();let bytes=0;
 const entries=rows.map(row=>{
  const m=row.value?.value,raw=m?.raw;
  assert(row.value?.kind==="media"&&typeof row.version==="string"&&row.id==="m-"+m?.id&&id(m.id)&&m.id.startsWith("local-")&&!seen.has(m.id)&&Array.isArray(row.value.access)&&row.value.access.every(a=>["fixture-admin","fixture-member"].includes(a))&&new Set(row.value.access).size===row.value.access.length&&int(m.size)&&m.size>0&&sha(m.sha256)&&id(raw?.key)&&raw.bytes===m.size&&raw.sha256===m.sha256);
  const key="gcs-"+hash(JSON.stringify([m.id,raw.key,m.sha256]));assert(/^gcs-[a-f0-9]{64}$/.test(key)&&!keys.has(key)&&!raw.key.startsWith("gcs-"));seen.add(m.id);keys.add(key);bytes+=m.size;
  return {id:m.id,rowId:row.id,source:clone(raw),size:m.size,sha256:m.sha256,mime:m.mime,name:m.name,ext:m.ext,key};
 }).sort((a,b)=>a.id.localeCompare(b.id));
 assert(head.value.mediaCount===entries.length&&head.value.mediaBytes===bytes&&int(bytes)&&entries.length<=449,"GCS_INVENTORY_MISMATCH");
 return {generation:head.value.generation,entries,bytes,count:entries.length};
}
function initial(entry){return {schema:1,key:entry.key,phase:"copy",session:null,offset:0,object:null,checkpoint:null}}
function step(entry,state,{source,gcs,reserve=()=>{},chunkSize=8*MiB}){
 assert(state?.schema===1&&state.key===entry.key&&["copy","verify","ready"].includes(state.phase)&&int(state.offset)&&state.offset<=entry.size&&int(chunkSize)&&chunkSize>0&&chunkSize<=8*MiB&&chunkSize%(256*1024)===0);
 const spec={key:entry.key,size:entry.size,mime:entry.mime,sha256:entry.sha256};
 const checked=o=>{assert(o?.key===entry.key&&o.bytes===entry.size&&o.sha256===entry.sha256&&/^[0-9]+$/.test(o.generation));return o};
 if(state.phase==="ready")return clone(state);
 if(state.phase==="copy"){
  let session=state.session,offset=state.offset;
  // Check the source identity before any copy; provider offset is authoritative
  // after interrupted requests. Existing objects are never overwritten.
  assert(source.verify(entry.source,entry)===true,"GCS_SOURCE_CHANGED");
  const existing=gcs.completed(spec);if(existing)return {...state,phase:"verify",session:null,offset:0,object:checked(existing),checkpoint:null};
  if(!session)return {...state,session:gcs.start(spec),offset:0};
  let status;try{status=gcs.status(spec,session)}catch(e){if(e.message!=="GCS_SESSION_EXPIRED")throw e;return {...state,session:null,offset:0}}
  if(status.complete)return {...state,phase:"verify",session:null,offset:0,object:checked(status.object),checkpoint:null};
  offset=status.offset;assert(int(offset)&&offset<entry.size);
  const length=Math.min(chunkSize,entry.size-offset);reserve("copy",length);
  const b=source.range(entry.source,offset,length);assert(b instanceof Uint8Array&&b.length===length,"GCS_SOURCE_CHANGED");
  const z=gcs.chunk(spec,session,offset,b);assert(z.offset>offset&&z.offset<=offset+length,"GCS_TRANSFER_STALLED");
  return z.complete?{...state,phase:"verify",session:null,offset:0,object:checked(z.object),checkpoint:null}:{...state,offset:z.offset};
 }
 const object=checked(state.object);assert(state.offset<entry.size&&(!state.checkpoint?state.offset===0:state.checkpoint.total===state.offset));
 const length=Math.min(chunkSize,entry.size-state.offset);reserve("verify",length);
 const b=gcs.range(spec,object,state.offset,length);assert(b instanceof Uint8Array&&b.length===length);
 const h=createIncrementalSHA256(state.checkpoint);h.update(b);const offset=state.offset+length;
 if(offset===entry.size){assert(h.digest()===entry.sha256,"GCS_HASH_MISMATCH");return {...state,phase:"ready",offset,checkpoint:null}}
 return {...state,offset,checkpoint:h.checkpoint()};
}
function cutoverChanges(head,rows,proofs,hash){
 // Re-read the current head/rows while HTTP writes are stopped; no unrelated
 // document is touched. CAS on every row plus the head prevents stale cutover.
 const plan=inventory(head,rows,hash);assert(Array.isArray(proofs)&&proofs.length===plan.count);
 const proof=new Map(proofs.map(p=>[p.entry.id,p]));assert(proof.size===proofs.length);
 const rowMap=new Map(rows.map(r=>[r.id,r]));
 const changes=plan.entries.map(e=>{
  const p=proof.get(e.id);assert(p&&same(p.entry,e)&&p.state?.phase==="ready"&&p.state.offset===e.size&&p.state.key===e.key&&p.state.object?.key===e.key&&p.state.object.sha256===e.sha256&&p.state.object.bytes===e.size&&/^[0-9]+$/.test(p.state.object.generation),"GCS_UNVERIFIED");
  const r=rowMap.get(e.rowId),value=clone(r.value);value.value.raw={key:e.key,bytes:e.size,sha256:e.sha256};return {id:r.id,version:r.version,value};
 });
 changes.push({id:head.id,version:head.version,value:{...head.value,generation:head.value.generation+1}});return changes;
}
// Conservative reservations, not a billing hard cap. Retries consume quota
// before any byte request. Signed URL replay cannot be capped by this ledger.
function reserveUsage(state,{month,kind,bytes,limit}){
 assert(/^\d{4}-\d{2}$/.test(month)&&["test","copy","verify","serve","backup","store"].includes(kind)&&int(bytes)&&bytes>0&&int(limit)&&limit>0);
 const v=state?.month===month?clone(state):{month,counts:{}};const old=v.counts[kind]??0;assert(int(old)&&old+bytes<=limit,"GCS_BUDGET_LIMIT");v.counts[kind]=old+bytes;return v;
}
const limits={testTransfer:5*GiB,testStorage:GiB,liveStorage:20*GiB,liveServe:80*GiB};
return {inventory,initial,step,cutoverChanges,reserveUsage,limits};

})();

const nyanzGcsVerified_=(()=>{
const {createIncrementalSHA256}=nyanzGcsHash_;
// Verified original access: the raw reference stays compatible with native-v3
// and the immutable GCS generation lives in a separate private receipt.

const fail=c=>{throw Error(c)},check=(v,c="GCS_INTEGRITY")=>{if(!v)fail(c)},key=v=>typeof v==="string"&&/^gcs-[a-f0-9]{64}$/.test(v),sha=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v),num=v=>Number.isSafeInteger(v)&&v>=0;
const MiB=1024*1024,same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function specFor(raw,m){
 check(key(raw?.key)&&num(m?.size)&&m.size>0&&raw.bytes===m.size&&sha(m.sha256)&&raw.sha256===m.sha256&&typeof m.mime==="string");
 return {key:raw.key,size:m.size,mime:m.mime,sha256:m.sha256}
}
function objectMatches(s,o){return o?.key===s.key&&o.bytes===s.size&&o.sha256===s.sha256&&typeof o.generation==="string"&&/^\d+$/.test(o.generation)&&typeof o.crc32c==="string"&&/^[A-Za-z0-9+/]{6}==$/.test(o.crc32c)}
function verifyStep(spec,object,state,{gcs,reserve=()=>{},chunkSize=8*MiB}){
 check(objectMatches(spec,object)&&num(chunkSize)&&chunkSize>0&&chunkSize<=8*MiB);
 const v=state??{offset:0,checkpoint:null};
 check(num(v.offset)&&v.offset<spec.size&&(v.offset===0?v.checkpoint===null:v.checkpoint?.total===v.offset));
 const n=Math.min(chunkSize,spec.size-v.offset);reserve(n);
 const b=gcs.range(spec,object,v.offset,n);check(b instanceof Uint8Array&&b.length===n);
 const h=createIncrementalSHA256(v.checkpoint);h.update(b);const offset=v.offset+n;
 if(offset===spec.size){check(h.digest()===spec.sha256,"GCS_HASH_MISMATCH");return {offset,checkpoint:null,complete:true}}
 return {offset,checkpoint:h.checkpoint(),complete:false}
}
function createVerifiedGcsPort({gcs,drive,getReceipt,saveReceipt,reserve=()=>{},hash,hashBytes,detectMedia}){
 check(gcs&&drive&&[getReceipt,saveReceipt,reserve,hash,hashBytes,detectMedia].every(f=>typeof f==="function"),"GCS_CONFIG");
 const isGcs=r=>key(r?.key);
 function receipt(raw,m){
  const spec=specFor(raw,m),r=getReceipt(raw.key);
  check(r?.kind==="gcsVerifiedOriginal"&&r.id===m.id&&same(r.spec,spec)&&objectMatches(spec,r.object),"GCS_UNVERIFIED");
  // A receipt records SHA verification against an immutable object generation;
  // every operation pins that generation. No unverified metadata-only digest.
  return r
 }
 function remember(m,spec,object,proof){
  check(objectMatches(spec,object)&&proof?.complete===true&&proof.offset===spec.size&&proof.checkpoint===null);
  const r={kind:"gcsVerifiedOriginal",id:m.id,spec,object};const old=getReceipt(spec.key);
  if(old)check(same(old,r));else saveReceipt(spec.key,r);
  return {key:spec.key,bytes:spec.size,sha256:spec.sha256}
 }
 function verifyOriginal(raw,m){return isGcs(raw)?!!receipt(raw,m):drive.verifyOriginal(raw,m)}
 function getOriginalRange(raw,m,offset,length){
  if(!isGcs(raw))return drive.getOriginalRange(raw,m,offset,length);
  const r=receipt(raw,m);check(num(offset)&&offset<m.size&&num(length)&&length>0&&length<=24*MiB);
  const n=Math.min(length,m.size-offset);reserve("serve",n);
  if(n<=8*MiB)return gcs.range(r.spec,r.object,offset,n);
  const out=new Uint8Array(n);for(let at=0;at<n;at+=8*MiB)out.set(gcs.range(r.spec,r.object,offset+at,Math.min(8*MiB,n-at)),at);return out
 }
 function getOriginal(raw,m){
  if(!isGcs(raw))return drive.getOriginal(raw,m);
  check(m.size<=24*MiB,"SIZE_LIMIT");const b=getOriginalRange(raw,m,0,m.size);
  check(hashBytes(b)===m.sha256,"GCS_HASH_MISMATCH");return b
 }
 function putOriginal(m,b){
  // Small server-mediated inputs (including old imports) use the same
  // verified receipt. Large inputs must use the resumable upload controller.
  check(b instanceof Uint8Array&&b.length===m.size&&b.length<=24*MiB&&hashBytes(b)===m.sha256,"GCS_INTEGRITY");
  check(detectMedia(b,m.mime)?.ext===m.ext,"MEDIA_TYPE");
  const spec={key:"gcs-"+hash(JSON.stringify(["new",m.id,m.sha256])),size:m.size,mime:m.mime,sha256:m.sha256};
  const raw={key:spec.key,bytes:spec.size,sha256:spec.sha256};
  if(getReceipt(spec.key)){receipt(raw,m);return raw}
  let object=gcs.completed(spec);
  if(!object){reserve("store",m.size);const u=gcs.start(spec);let at=0;
   while(at<m.size){const z=gcs.chunk(spec,u,at,b.subarray(at,Math.min(m.size,at+8*MiB)));check(z.offset>at&&z.offset<=m.size,"GCS_TRANSFER_STALLED");at=z.offset;if(z.complete)object=z.object}
  }
  check(objectMatches(spec,object));
  let v=null;do{v=verifyStep(spec,object,v,{gcs,reserve:n=>reserve("verify",n)})}while(!v.complete);
  return remember(m,spec,object,v)
 }
 function openOriginal(raw,m,actor,readers){
  if(!Array.isArray(readers)||!readers.includes(actor))return {ok:false,code:"NOT_FOUND"};
  if(!isGcs(raw))return drive.openOriginal(raw,m,actor,readers);
  const r=receipt(raw,m);reserve("serve",m.size);return {ok:true,code:"OK",data:{id:m.id,mime:m.mime,size:m.size,...gcs.signedGet(r.spec,r.object)}}
 }
 return {...drive,verifyOriginal,getOriginal,getOriginalRange,getOriginalForDisplay:getOriginal,putOriginal,openOriginal,
  getOriginalThumbnail:(r,m)=>isGcs(r)?null:drive.getOriginalThumbnail?.(r,m),
  shareOriginal:(r,m,actors)=>isGcs(r)?receipt(r,m)&&true:drive.shareOriginal?.(r,m,actors),
  renameOriginal:(r,m,name)=>isGcs(r)?true:drive.renameOriginal?.(r,m,name),
  rangeReadLimit:24*MiB,receipt,remember,isGcs}
}
return {createVerifiedGcsPort,verifyStep,objectMatches,specFor};

})();

const nyanzGcsUpload_=(()=>{
const {verifyStep,objectMatches}=nyanzGcsVerified_;
// Candidate direct-upload state machine. All calls are authenticated by the
// existing gateway; the browser receives a file-specific upload URI only.
// Completion is bounded and resumable, with SHA verified independently.

const fail=c=>{throw Error(c)},check=(x,c="VALIDATION_ERROR")=>{if(!x)fail(c)},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code}),id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,70}$/.test(x),sha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const types={"image/png":"png","image/jpeg":"jpg","image/gif":"gif","image/heic":"heic","image/heif":"heif","image/avif":"avif","application/pdf":"pdf","video/mp4":"mp4","video/quicktime":"mov","audio/mp4":"m4a"};
function createGcsUploadController({store,gcs,port,hash,reserve,committed,adopt,detectMedia,decode=null,now=()=>Date.now(),maxFile=1024**3}){
 check(store&&gcs&&port&&[hash,reserve,committed,adopt,detectMedia,now].every(x=>typeof x==="function"),"GCS_CONFIG");
 const exact=(p,k)=>p&&typeof p==="object"&&!Array.isArray(p)&&Object.keys(p).length===k.length&&k.every(x=>Object.hasOwn(p,x));
 const mid=(a,u)=>"local-"+a+"-"+u,key=(a,u)=>"gcs-upload-"+a+"-"+u;
 const meta=v=>({id:v.mediaId,name:v.name,mime:v.mime,ext:types[v.mime],size:v.size,sha256:v.sha256});
 const write=(d,v)=>{try{store.commit([{id:d.id,version:d.version,value:v}])}catch(e){const z=store.get(d.id);if(!z||!same(z.value,v))throw e}const r=store.get(d.id);check(r&&same(r.value,v),"GCS_OUTCOME_UNKNOWN");return r};
 const view=v=>({id:v.mediaId,size:v.size,offset:v.object?v.size:0,chunkBytes:2*1024*1024,complete:!!v.object,attached:v.adopted===true,...(!v.object&&v.session&&v.direct===true?{sessionUrl:v.session}:{}),...(v.verification?{verifiedBytes:v.verification.offset}:{})});
 function refresh(d){
  const v=d.value;if(v.object)return d;
  const existing=gcs.completed(v.spec);if(existing)return write(d,{...v,object:existing,session:null});
  if(!v.session)return write(d,{...v,session:gcs.start(v.spec,v.direct===true?"https://chicken-nanban-96.github.io":null)});
  let z;try{z=gcs.status(v.spec,v.session)}catch(e){if(e.message!=="GCS_SESSION_EXPIRED")throw e;return write(d,{...v,session:null})}
  if(z.complete)return write(d,{...v,object:z.object,session:null});
  if(z.offset!==v.offset)return write(d,{...v,offset:z.offset});return d
 }
 function currentView(v){const x=view(v);if(!v.object)x.offset=v.offset??0;return x}
 function handle(actor,action,p){
  try{
   check(["fixture-admin","fixture-member"].includes(actor),"FORBIDDEN");
   check(id(p?.uploadId));
   const k=key(actor,p.uploadId),mediaId=mid(actor,p.uploadId);if(committed(mediaId))return no("ALREADY_COMMITTED");
   let d=store.get(k);
   if(d)check(d.value?.kind==="gcsUpload"&&d.value.actor===actor&&d.value.mediaId===mediaId,"GCS_INTEGRITY");
   if(action==="media.large.begin"){
    check((exact(p,["uploadId","name","mime","size","sha256","direct"])&&p.direct===true||typeof decode==="function"&&exact(p,["uploadId","name","mime","size","sha256"]))&&Object.hasOwn(types,p.mime)&&typeof p.name==="string"&&p.name.length>0&&p.name.length<=180&&!/[\x00-\x1f\x7f\\/:*?"<>|]/.test(p.name)&&Number.isSafeInteger(p.size)&&p.size>0&&p.size<=maxFile&&sha(p.sha256));
    if(d){const v=d.value;check(v.name===p.name&&v.mime===p.mime&&v.size===p.size&&v.sha256===p.sha256&&(v.direct===true)===(p.direct===true),"OPERATION_MISMATCH")}
    else{
     const spec={key:"gcs-"+hash(JSON.stringify(["new",mediaId,p.sha256])),size:p.size,mime:p.mime,sha256:p.sha256};
     // Reserve before allocating any upload session, including abandoned files.
     reserve("store",p.size);
     d=write({id:k,version:null},{kind:"gcsUpload",actor,mediaId,...p,spec,offset:0,session:null,object:null,verification:null,adopted:false,touched:now()})
    }
    d=refresh(d);if(!d.value.object&&!d.value.session)d=refresh(d);
    return ok(currentView(d.value))
   }
   if(action==="media.large.chunk"){
    check(exact(p,["uploadId","offset","base64"])&&typeof decode==="function"&&Number.isSafeInteger(p.offset)&&p.offset>=0&&typeof p.base64==="string"&&p.base64.length<=4*Math.ceil(2*1024*1024/3)&&/^[A-Za-z0-9+/]*={0,2}$/.test(p.base64));if(!d)return no("NOT_FOUND");
    let v=d.value;check(v.direct!==true,"DIRECT_UPLOAD_REQUIRED");check(p.offset<v.size);
    const b=decode(p.base64);check(b instanceof Uint8Array&&b.length===Math.min(2*1024*1024,v.size-p.offset));
    d=refresh(d);v=d.value;if(v.object||v.offset!==p.offset)return ok(currentView(v));
    if(!v.session){d=refresh(d);v=d.value;if(v.object||v.offset!==p.offset)return ok(currentView(v))}
    const z=gcs.chunk(v.spec,v.session,p.offset,b);check(z.offset>p.offset&&z.offset<=p.offset+b.length,"GCS_TRANSFER_STALLED");
    d=write(d,{...v,offset:z.offset,...(z.complete?{object:z.object,session:null}:{})});
    return ok(currentView(d.value))
   }
   check(exact(p,["uploadId"]));if(!d)return no("NOT_FOUND");
   if(action==="media.large.status"){d=refresh(d);if(!d.value.object&&!d.value.session)d=refresh(d);return ok(currentView(d.value))}
   if(action!=="media.large.finish")return no("DIRECT_UPLOAD_REQUIRED");
   d=refresh(d);let v=d.value;if(!v.object)return no("UPLOAD_INCOMPLETE");
   check(objectMatches(v.spec,v.object));
   if(!v.verification?.complete){
    const proof=verifyStep(v.spec,v.object,v.verification,{gcs,reserve:n=>reserve("verify",n)});
    d=write(d,{...v,verification:proof});v=d.value;
    if(!proof.complete)return {ok:false,code:"GCS_VERIFY_PENDING",data:{verifiedBytes:proof.offset,size:v.size}};
   }
   const m=meta(v);
   if(!v.adopted){
    // Decode only bounded head/tail samples once after SHA verification.
    const n=Math.min(m.size,256*1024),tail=Math.min(2,m.size-n);
    reserve("verify",n+tail);
    const b=new Uint8Array(n+tail);b.set(gcs.range(v.spec,v.object,0,n));if(tail)b.set(gcs.range(v.spec,v.object,m.size-tail,tail),n);
    const t=detectMedia(b,m.mime);check(t?.mime===m.mime&&t.ext===m.ext,"MEDIA_TYPE");
    const raw=port.remember(m,v.spec,v.object,v.verification);
    adopt({...m,actor,raw,touched:now()});write(d,{...v,adopted:true});
   }
   return ok(m)
  }catch(e){return no(typeof e?.message==="string"&&/^[A-Z_]{3,60}$/.test(e.message)?e.message:"MAINTENANCE")}
 }
 return {handle,chunkBytes:2*1024*1024,directUploads:true}
}
return {createGcsUploadController};

})();

const nyanzGcsBackup_=(()=>{

// Bounded cross-provider copy. Destination checksum is checked by the
// destination adapter, source is a generation-pinned verified GCS object.
const fail=c=>{throw Error(c)},check=(v,c="GCS_BACKUP_INTEGRITY")=>{if(!v)fail(c)};
function createGcsBackupCopy({gcs,drive,readState,writeState,reserve,hash,chunkSize=8*1024*1024}){
 check(gcs&&drive&&[readState,writeState,reserve,hash].every(f=>typeof f==="function")&&Number.isSafeInteger(chunkSize)&&chunkSize>0&&chunkSize<=8*1024*1024&&chunkSize%(256*1024)===0,"GCS_CONFIG");
 function step({source,object,targetRoot,name,meta}){
  check(source.key===object.key&&source.size===meta.size&&source.sha256===meta.sha256&&object.bytes===meta.size&&object.sha256===meta.sha256&&/^\d+$/.test(object.generation));
  const k=hash(JSON.stringify([source.key,object.generation,targetRoot,name,meta.sha256])),old=readState(k);
  let state=old;
  if(!state){state={fileId:drive.reserve(),session:null,offset:0};writeState(k,state)}
  const spec={fileId:state.fileId,rootId:targetRoot,name,mime:meta.mime,size:meta.size,sha256:meta.sha256};
  let done=drive.completed(spec);
  if(done)return {complete:true,raw:done};
  if(!state.session){state={...state,session:drive.start(spec),offset:0};writeState(k,state)}
  let status;try{status=drive.status(spec,state.session)}catch(e){if(e.message!=="UPLOAD_SESSION_EXPIRED")throw e;writeState(k,{...state,session:null,offset:0});return {complete:false,offset:0}}
  if(status.complete)return {complete:true,raw:status.raw};
  const offset=status.offset;check(Number.isSafeInteger(offset)&&offset>=0&&offset<meta.size);
  const length=Math.min(chunkSize,meta.size-offset);reserve(length);
  const b=gcs.range(source,object,offset,length);check(b instanceof Uint8Array&&b.length===length);
  const z=drive.chunk(spec,state.session,offset,b);check(z.offset>offset&&z.offset<=offset+length,"GCS_TRANSFER_STALLED");
  if(z.complete){done=drive.completed(spec);check(done&&done.key===spec.fileId&&done.bytes===meta.size&&done.sha256===meta.sha256);writeState(k,{...state,session:null,offset:meta.size});return {complete:true,raw:done}}
  writeState(k,{...state,offset:z.offset});return {complete:false,offset:z.offset}
 }
 return {step}
}
return {createGcsBackupCopy};

})();

const nyanzGcsWorker_=(()=>{

// Pure, bounded one-shot continuation policy. A six-minute reservation
// accounts for an invocation even if Apps Script terminates it before cleanup.
const WINDOW=24*60*60*1000,HARD=6*60*1000,DAY_BUDGET=30*60*1000,SOFT=90*1000,INTERVAL=5*60*1000,MAX_STEPS=24;
const fail=c=>{throw Error(c)},assert=(x,c="GCS_WORKER_STATE")=>{if(!x)fail(c)},int=x=>Number.isSafeInteger(x)&&x>=0;
function fresh(){return {schema:1,phase:"paused",runs:[],last:null,retries:0}}
function trim(state,now){
 const s=state??fresh();assert(s.schema===1&&["paused","running","ready"].includes(s.phase)&&Array.isArray(s.runs)&&int(now)&&s.runs.every(r=>int(r.at)&&int(r.ms)&&r.ms<=HARD&&r.at<=now));
 return {...s,runs:s.runs.filter(r=>r.at+WINDOW>now).map(r=>({...r}))}
}
function reserveRun(state,now){
 const s=trim(state,now);assert(s.phase==="running");
 const total=s.runs.reduce((n,r)=>n+r.ms,0);
 if(total+HARD>DAY_BUDGET){
  let used=total;for(const r of [...s.runs].sort((a,b)=>a.at-b.at)){used-=r.ms;if(used+HARD<=DAY_BUDGET)return {state:s,allowed:false,delay:Math.max(INTERVAL,r.at+WINDOW-now+1000)}}
  fail("GCS_WORKER_STATE")
 }
 const run={at:now,ms:HARD};s.runs.push(run);return {state:s,allowed:true,run}
}
function settleRun(state,run,now,result){
 const s=trim(state,now),r=s.runs.find(v=>v.at===run.at&&v.ms===HARD);assert(r&&int(now)&&now>=run.at);
 r.ms=Math.min(HARD,Math.max(1000,now-run.at+10000));
 const transient=["BUSY","GCS_OUTCOME_UNKNOWN","TRANSFER_OUTCOME_UNKNOWN","OUTCOME_UNKNOWN","FIRESTORE_QUOTA","FIRESTORE_ACCESS"];
 const code=result.ok?"OK":result.code;
 const complete=result.ok&&result.data?.complete===true;
 const retries=result.ok?0:s.retries+1;
 return {...s,phase:complete?"ready":result.ok||transient.includes(code)&&retries<3?"running":"paused",retries,last:{at:now,code,complete,cursor:result.data?.cursor??null,count:result.data?.count??null,offset:result.data?.offset??null,fileBytes:result.data?.fileBytes??null}}
}
function runBatch({step,now,refresh,deadline=SOFT,maxSteps=MAX_STEPS}){
 const started=now();let r=null,steps=0;
 do{
  r=step();steps++;
  if(!r.ok)return {...r,steps};
  if(r.data?.complete){
   // Only once at the end, check for new/removed originals. Ordinary memo
   // edits do not force a second migration or a second digest.
   const check=refresh();if(!check.ok)return {...check,steps};
   if(check.data.complete)return {...r,steps};
   r={ok:true,code:"OK",data:{...check.data,complete:false}};
  }
 }while(steps<maxSteps&&now()-started<deadline);
 return {...r,steps}
}
return {fresh,trim,reserveRun,settleRun,runBatch,HARD,DAY_BUDGET,SOFT,INTERVAL,MAX_STEPS};

})();

// Owner-only candidate. The active native HTTP routes are deliberately untouched.
// The explicit migration approval property is NOT provisioned by a build.
function nfGcsCandidateConfig_(d){
 const p=d.properties,bucket=p.get("P03L_GCS_CANDIDATE_BUCKET"),signer=p.get("P03L_GCS_CANDIDATE_SIGNER");
 nfAssert_(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket||"")&&/^[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(signer||""),"GCS_CONFIG");
 return {bucket,signer};
}
function nfGcsCandidatePort_(d,cfg){
 let token;return nyanzGcsPort_.createGcsObjectPort({...cfg,hash:d.hash,now:d.nowMs,
  base64Text:s=>Utilities.base64Encode(s,Utilities.Charset.UTF_8),
  base64Hex:s=>Array.from(Utilities.base64Decode(s),b=>(b&255).toString(16).padStart(2,"0")).join(""),
  request:r=>{
   nfAssert_(r.url.startsWith("https://storage.googleapis.com/")||r.url.startsWith("https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/"),"GCS_INVALID");
   const headers={...(r.headers||{}),...(r.authenticated?{Authorization:"Bearer "+(token??(token=ScriptApp.getOAuthToken()))}:{})},options={method:r.method,headers,muteHttpExceptions:true,followRedirects:false};
   if(r.text!==undefined)options.payload=r.text;if(r.bytes!==undefined)options.payload=Array.from(new Int8Array(r.bytes.buffer,r.bytes.byteOffset,r.bytes.byteLength));
   const res=d.fetch(r.url,options);return {status:res.getResponseCode(),headers:res.getAllHeaders(),...(r.binary?{bytes:new Uint8Array(res.getContent())}:{text:res.getContentText()})}
  }});
}
function nfGcsInventoryCandidate_(d){
 nfAssert_(nfRoute_(d),"NOT_READY");
 const store=nfStore_(d,nfState_(d)),docs=store.query({kinds:["head","media"]});
 return nyanzGcsMigration_.inventory(docs.find(x=>x.id==="head"),docs.filter(x=>x.value.kind==="media"),d.hash);
}
function inspectNyanzGcsInventory(){return nfOwner_(d=>{const plan=nfGcsInventoryCandidate_(d);return nfOk_({generation:plan.generation,count:plan.count,bytes:plan.bytes,largest:plan.entries.reduce((n,x)=>Math.max(n,x.size),0)})})}
function nfGcsSaveCandidate_(store,rows){
 try{store.commit(rows)}catch(e){const actual=store.getMany(rows.map(x=>x.id));nfAssert_(rows.every((x,i)=>actual[i]&&nfSame_(actual[i].value,x.value)),"GCS_OUTCOME_UNKNOWN")}
}
function nfGcsRequireApproved_(d){
 nfAssert_(d.properties.get("P03L_GCS_MIGRATION_APPROVED")==="YES","GCS_APPROVAL_REQUIRED");
 return nfGcsCandidateConfig_(d)
}
function nfGcsPrepareCandidate_(d){
 const cfg=nfGcsRequireApproved_(d),store=nfStore_(d,nfState_(d)),plan=nfGcsInventoryCandidate_(d);
 nfAssert_(plan.bytes<=nyanzGcsMigration_.limits.liveStorage,"GCS_BUDGET_LIMIT");
 nfAssert_(d.properties.get("P03L_GCS_STORAGE_MODE")!=="GCS"&&d.properties.get("P03L_GCS_CUTOVER_STATE")===null,"GCS_CUTOVER_INCOMPLETE");
 const id="gcs-migration-plan",old=store.get(id),bid="gcs-storage-budget",budget=store.get(bid);
 if(old){
  nfAssert_(old.value.kind==="gcsMigrationPlan"&&nfSame_(old.value.config,cfg),"GCS_PLAN_CHANGED");
  if(nfSame_(old.value.plan.entries,plan.entries))return nfOk_({count:plan.count,bytes:plan.bytes,cursor:old.value.cursor,complete:old.value.cursor===plan.count});
 }
 const priorKeys=new Set(old?.value?.plan?.entries?.map(e=>e.key)??[]),baseBytes=budget?.value?.reservedBytes??old?.value?.plan?.bytes??0;
 nfAssert_(Number.isSafeInteger(baseBytes)&&baseBytes>=0,"GCS_INTEGRITY");
 const reservedBytes=baseBytes+plan.entries.filter(e=>!priorKeys.has(e.key)).reduce((n,e)=>n+e.size,0);
 nfAssert_(reservedBytes<=nyanzGcsMigration_.limits.liveStorage,"GCS_BUDGET_LIMIT");
 const value={kind:"gcsMigrationPlan",config:cfg,plan,cursor:0,active:null};
 const rows=[{id,version:old?.version??null,value}];
 if(!budget||reservedBytes!==baseBytes)rows.push({id:bid,version:budget?.version??null,value:{kind:"gcsStorageBudget",reservedBytes,reservation:d.uuid()}});
 nfGcsSaveCandidate_(store,rows);return nfOk_({count:plan.count,bytes:plan.bytes,cursor:0,complete:plan.count===0})
}
function prepareNyanzGcsMigrationCandidate(){return nfOwner_(nfGcsPrepareCandidate_)}
function nfGcsReserveCandidate_(d,store,kind,bytes){
 // Conservative per-operation reservations are persisted BEFORE any byte
 // request. An ambiguous or failed request cannot silently spend twice.
 const month=new Date(d.nowMs()).toISOString().slice(0,7),id="gcs-usage-"+month,doc=store.get(id),old=doc?.value?.usage??null;
 // The Tokyo rate is not covered by the US free transfer allocation.
 // Both limits are conservative request reservations, not billing hard caps.
 const tokyo=(d.properties.get("P03L_GCS_CANDIDATE_BUCKET")||"").endsWith("-asia-northeast1"),egressLimit=(tokyo?12:80)*1024**3;
 const limit=kind==="serve"?egressLimit:kind==="backup"?8*1024**3:kind==="copy"||kind==="verify"?4*1024**3:nyanzGcsMigration_.limits.testTransfer;
 const usage=nyanzGcsMigration_.reserveUsage(old,{month,kind,bytes,limit});
 nfAssert_(["serve","backup","verify"].reduce((n,k)=>n+(usage.counts[k]??0),0)<=egressLimit,"GCS_BUDGET_LIMIT");
 nfGcsSaveCandidate_(store,[{id,version:doc?.version??null,value:{kind:"gcsUsage",usage,reservation:d.uuid()}}])
}
function nfGcsStepCandidate_(d){
 const cfg=nfGcsRequireApproved_(d),store=nfStore_(d,nfState_(d)),doc=store.get("gcs-migration-plan"),v=doc?.value;
 nfAssert_(v?.kind==="gcsMigrationPlan"&&nfSame_(cfg,v.config)&&Number.isSafeInteger(v.cursor)&&v.cursor>=0&&v.cursor<=v.plan.count,"GCS_PLAN_CHANGED");
 if(v.cursor===v.plan.count)return nfOk_({complete:true,cursor:v.cursor,count:v.plan.count,bytes:v.plan.bytes});
 const entry=v.plan.entries[v.cursor],sourceRow=store.get(entry.rowId),m=sourceRow?.value?.value;
 nfAssert_(sourceRow?.value.kind==="media"&&m.id===entry.id&&nfSame_(m.raw,entry.source)&&m.size===entry.size&&m.sha256===entry.sha256&&m.mime===entry.mime,"GCS_SOURCE_CHANGED");
 const proof=store.get("gcs-proof-"+entry.key)?.value;
 let next;
 if(proof){
  nfAssert_(proof.kind==="gcsProof"&&nfSame_(proof.entry,entry)&&proof.state.phase==="ready"&&proof.state.offset===entry.size,"GCS_PROOF_CHANGED");
  next=proof.state;
 }else{
  const drive=nfDrive_(d,{lazy:true}),transfer=nfTransfer_(d);
  const source={verify:(r,e)=>drive.withLock(()=>drive.verifyOriginal(r,e))===true,range:(r,o,n)=>transfer.range(r,o,n).bytes};
  next=nyanzGcsMigration_.step(entry,v.active??nyanzGcsMigration_.initial(entry),{source,gcs:nfGcsCandidatePort_(d,cfg),reserve:(k,n)=>nfGcsReserveCandidate_(d,store,k,n)});
 }
 const ready=next.phase==="ready",value={...v,cursor:v.cursor+(ready?1:0),active:ready?null:next},rows=[{id:doc.id,version:doc.version,value}];
 if(ready){const id="gcs-proof-"+entry.key,prior=store.get(id);nfAssert_(!prior||nfSame_(prior.value,{kind:"gcsProof",entry,state:next}),"GCS_PROOF_CHANGED");if(!prior)rows.push({id,version:null,value:{kind:"gcsProof",entry,state:next}})}
 nfGcsSaveCandidate_(store,rows);
 // No signed URLs, session URLs, raw identifiers or credentials in logs.
 return nfOk_({complete:value.cursor===v.plan.count,cursor:value.cursor,count:v.plan.count,phase:next.phase,offset:next.offset,fileBytes:entry.size})
}
function stepNyanzGcsMigrationCandidate(){return nfOwner_(nfGcsStepCandidate_)}
function nfGcsCheckCutoverCandidate_(d){
 const cfg=nfGcsRequireApproved_(d),store=nfStore_(d,nfState_(d)),doc=store.get("gcs-migration-plan"),v=doc?.value;
 nfAssert_(v?.kind==="gcsMigrationPlan"&&v.cursor===v.plan.count&&nfSame_(v.config,cfg),"GCS_NOT_READY");
 const docs=store.query({kinds:["head","media"]}),rows=docs.filter(x=>x.value.kind==="media"),proofs=[];
 const ids=v.plan.entries.map(e=>"gcs-proof-"+e.key);
 for(let i=0;i<ids.length;i+=100)for(const r of store.getMany(ids.slice(i,i+100))){nfAssert_(r?.value?.kind==="gcsProof","GCS_UNVERIFIED");proofs.push(r.value)}
 const changes=nyanzGcsMigration_.cutoverChanges(docs.find(x=>x.id==="head"),rows,proofs,d.hash);
 // Intentionally dry-run only. The live storage adapter, backup and restore
 // must be fully integrated and tested before any reference can be published.
 return nfOk_({ready:true,mediaChanges:changes.length-1,headChanges:1,writesPerformed:0})
}
function checkNyanzGcsCutoverCandidate(){return nfOwner_(nfGcsCheckCutoverCandidate_)}

// Preserve known provider failures instead of letting the journal turn them
// into a generic MAINTENANCE response. Do not expose provider response bodies.
function nfGcsReadError_(e){
 const code=String(e?.message||"");
 return nfNo_(["GCS_NOT_READY","GCS_CONFIG","GCS_APPROVAL_REQUIRED","GCS_UNVERIFIED","GCS_INTEGRITY","GCS_INVALID_SIGN","GCS_INVALID_SIGNATURE","GCS_INVALID_RESPONSE","GCS_SIGN_DENIED","GCS_ACCESS","GCS_OUTCOME_UNKNOWN","GCS_BUDGET_LIMIT","FIRESTORE_QUOTA","FIRESTORE_ACCESS","BUSY"].includes(code)?code:"MAINTENANCE")
}
function nfGcsReadTrialPort_(d,store,drive){
 const p=d.properties;
 if(p.get("P03L_GCS_READ_TRIAL")!=="YES")return drive;
 const cfg=nfGcsRequireApproved_(d);
 const gcs=nfGcsCandidatePort_(d,cfg),priorOpen=drive.openOriginal;
 return {...drive,openOriginal:(raw,m,actor,readers)=>{
  if(!Array.isArray(readers)||!readers.includes(actor))return nfNo_("NOT_FOUND");
  try{
  const key="gcs-"+d.hash(JSON.stringify([m.id,raw.key,m.sha256])),[planDoc,proofDoc]=store.getMany(["gcs-migration-plan","gcs-proof-"+key]),plan=planDoc?.value,proof=proofDoc?.value;
  nfAssert_(plan?.kind==="gcsMigrationPlan"&&nfSame_(plan.config,cfg),"GCS_NOT_READY");
  if(!proof)return typeof priorOpen==="function"?priorOpen(raw,m,actor,readers):nfNo_("NOT_IMPLEMENTED");
  const e=proof.entry,s=proof.state;
  nfAssert_(proof.kind==="gcsProof"&&e.id===m.id&&e.key===key&&nfSame_(e.source,raw)&&e.size===m.size&&e.mime===m.mime&&e.sha256===m.sha256&&s.phase==="ready"&&s.offset===m.size&&s.object.key===key&&s.object.bytes===m.size&&s.object.sha256===m.sha256,"GCS_UNVERIFIED");
  nfGcsReserveCandidate_(d,store,"serve",m.size);
  const z=gcs.signedGet(e,s.object);
  return nfOk_({id:m.id,mime:m.mime,size:m.size,...z})
  }catch(e){return nfGcsReadError_(e)}
 }}
}

// Disabled until the separately verified storage cutover. Never toggle this
// flag merely to test: use the read trial and isolated offline tests instead.
function nfGcsStorageEnabled_(d){return d.properties.get("P03L_GCS_STORAGE_MODE")==="GCS"}
function nfGcsReserveStorage_(d,store,bytes){
 nfAssert_(Number.isSafeInteger(bytes)&&bytes>0,"GCS_BUDGET_LIMIT");
 const id="gcs-storage-budget",old=store.get(id),plan=old?null:store.get("gcs-migration-plan")?.value;
 const prior=old?.value?.reservedBytes??plan?.plan?.bytes;
 nfAssert_(Number.isSafeInteger(prior)&&prior>=0&&prior+bytes<=nyanzGcsMigration_.limits.liveStorage,"GCS_BUDGET_LIMIT");
 nfGcsSaveCandidate_(store,[{id,version:old?.version??null,value:{kind:"gcsStorageBudget",reservedBytes:prior+bytes,reservation:d.uuid()}}])
}
function nfGcsReserveLive_(d,store,kind,bytes){
 if(kind==="store")return nfGcsReserveStorage_(d,store,bytes);
 return nfGcsReserveCandidate_(d,store,kind,bytes)
}
function nfGcsReceipt_(store,key){
 const r=store.get("gcs-original-"+key)?.value;if(r)return r;
 const p=store.get("gcs-proof-"+key)?.value;if(!p)return null;
 const e=p.entry,s=p.state;
 nfAssert_(p.kind==="gcsProof"&&e.key===key&&s.phase==="ready"&&s.key===key&&s.offset===e.size&&s.checkpoint===null,"GCS_UNVERIFIED");
 return {kind:"gcsVerifiedOriginal",id:e.id,spec:{key,size:e.size,mime:e.mime,sha256:e.sha256},object:s.object}
}
function nfGcsReceiptSave_(store,key,r){
 const id="gcs-original-"+key,old=store.get(id);
 if(old){nfAssert_(nfSame_(old.value,r),"GCS_PROOF_CHANGED");return}
 nfGcsSaveCandidate_(store,[{id,version:null,value:r}])
}
function nfGcsStoragePort_(d,store,drive,{budgetStore=store}={}){
 const cfg=nfGcsRequireApproved_(d);
 const port=nyanzGcsVerified_.createVerifiedGcsPort({gcs:nfGcsCandidatePort_(d,cfg),drive,hash:d.hash,hashBytes:d.hashBytes,detectMedia:p03gDetectMedia_,
  getReceipt:key=>nfGcsReceipt_(store,key),saveReceipt:(key,r)=>nfGcsReceiptSave_(store,key,r),
  reserve:(kind,n)=>nfGcsReserveLive_(d,budgetStore,kind,n)});
 return {...port,openOriginal(...args){try{return port.openOriginal(...args)}catch(e){return nfGcsReadError_(e)}}}
}
function nfGcsLivePort_(d,store,drive){
 if(!nfGcsStorageEnabled_(d))return nfGcsReadTrialPort_(d,store,drive);
 nfAssert_(d.properties.get("P03L_GCS_CUTOVER_STATE")==="COMPLETE","GCS_CUTOVER_INCOMPLETE");
 return nfGcsStoragePort_(d,store,drive)
}
function nfGcsLargeFactoryCandidate_(d,store,port){
 if(!nfGcsStorageEnabled_(d))return nfLargeFactory_(d,store,port);
 const cfg=nfGcsRequireApproved_(d);
 return ({staging})=>{
  const committed=key=>store.get("m-"+key)!==null;
  return nyanzGcsUpload_.createGcsUploadController({store,gcs:nfGcsCandidatePort_(d,cfg),port,hash:d.hash,now:d.nowMs,decode:d.binaryTransfer.decode,detectMedia:p03gDetectMedia_,reserve:(k,n)=>nfGcsReserveLive_(d,store,k,n),committed,
   adopt:m=>{
    const staged=staging.open();for(const [key,x] of staged.pending)if(key!==m.id&&(d.nowMs()-x.touched>3600000||committed(key)))staged.pending.delete(key);
    nfAssert_(staged.pending.has(m.id)||staged.pending.size<100,"MEDIA_LIMIT");staged.adoptVerified(m);staged.save()
   }})
 }
}
function nfGcsBackupSourcePort_(d,s,drive){
 return nfGcsStorageEnabled_(d)?nfGcsStoragePort_(d,nfStore_(d,s),drive):drive
}
function nfGcsArchiveCopyCandidate_(d,sourceRoot,raw,targetRoot,name,m){
 if(!/^gcs-[a-f0-9]{64}$/.test(raw.key))return nfCopyVerified_(d,sourceRoot,raw,targetRoot,name,m);
 nfAssert_(nfGcsStorageEnabled_(d),"GCS_NOT_READY");
 const s=nfState_(d),store=nfStore_(d,s),root=d.drive.folder(targetRoot);
 nfAssert_(root.id===targetRoot&&livePrivate_(root,d.ownerEmail)&&targetRoot!==sourceRoot,"UNSAFE_ROOT");
 const port=nfGcsStoragePort_(d,store,nfDrive_(d,{lazy:true})),r=port.receipt(raw,m);
 const cfg=nfGcsRequireApproved_(d),copy=nyanzGcsBackup_.createGcsBackupCopy({gcs:nfGcsCandidatePort_(d,cfg),drive:nfTransfer_(d),hash:d.hash,
  readState:k=>store.get("gcs-backup-"+k)?.value?.state??null,
  writeState:(k,state)=>{const id="gcs-backup-"+k,old=store.get(id);nfGcsSaveCandidate_(store,[{id,version:old?.version??null,value:{kind:"gcsBackupCopy",state}}])},
  reserve:n=>nfGcsReserveLive_(d,store,"backup",n)});
 const z=copy.step({source:r.spec,object:r.object,targetRoot,name,meta:m});
 // BUSY is a resumable continuation in the existing backup controller,
 // not a completed backup or a failed copy. No incomplete receipt.
 if(!z.complete)throw Error("BUSY");
 return nfCheckFile_(d,targetRoot,d.drive.file(z.raw.key),name,m)
}
function nfGcsRecoveryPort_(d,s,store,drive){
 return nfGcsStorageEnabled_(d)?nfGcsStoragePort_(d,store,drive,{budgetStore:nfStore_(d,s)}):drive
}
function nfGcsRestoreCopyCandidate_(d,s,store,namespace,root,raw,m,port){
 if(!nfGcsStorageEnabled_(d))return nfCopyVerified_(d,s.archiveId,raw,root,"p03l-fsc-raw-"+d.hash(m.id).slice(0,40)+"."+m.ext,m);
 const archive=d.drive.folder(s.archiveId);nfAssert_(archive.id===s.archiveId&&livePrivate_(archive,d.ownerEmail),"UNSAFE_ROOT");
 const e={id:m.id,source:raw,size:m.size,mime:m.mime,sha256:m.sha256,key:"gcs-"+d.hash(JSON.stringify(["restore",namespace,m.id,m.sha256]))},id="gcs-restore-"+e.key,old=store.get(id),budgetStore=nfStore_(d,s);
 const existing=old?.value;
 if(existing)nfAssert_(existing.kind==="gcsRestoreCopy"&&nfSame_(existing.entry,e),"RESTORE_MISMATCH");
 else {
  nfGcsReserveStorage_(d,budgetStore,m.size);
  nfGcsSaveCandidate_(store,[{id,version:null,value:{kind:"gcsRestoreCopy",entry:e,state:nyanzGcsMigration_.initial(e)}}])
 }
 const row=store.get(id),v=row.value.state,t=nfTransfer_(d);
 const source={verify:(r,meta)=>{const f=d.drive.file(r.key);return nfSame_(nfCheckFile_(d,s.archiveId,f,f.name,meta),r)},range:(r,o,n)=>t.range(r,o,n).bytes};
 const next=v.phase==="ready"?v:nyanzGcsMigration_.step(e,v,{source,gcs:nfGcsCandidatePort_(d,nfGcsRequireApproved_(d)),reserve:(k,n)=>nfGcsReserveLive_(d,budgetStore,k,n)});
 if(!nfSame_(v,next))nfGcsSaveCandidate_(store,[{id,version:row.version,value:{...row.value,state:next}}]);
 if(next.phase!=="ready")throw Error("BUSY");
 return port.remember(m,{key:e.key,size:e.size,mime:e.mime,sha256:e.sha256},next.object,{complete:true,offset:e.size,checkpoint:null})
}

// Final cutover is explicitly owner-only and requires actual-environment
// acceptance in addition to the migration proof. It never reopens HTTP.
function nfGcsCutoverRows_(store,plan){
 const ids=plan.entries.map(e=>"gcs-proof-"+e.key),out=[];
 for(let i=0;i<ids.length;i+=100)for(const r of store.getMany(ids.slice(i,i+100))){nfAssert_(r?.value?.kind==="gcsProof","GCS_UNVERIFIED");out.push(r.value)}
 return out
}
function nfGcsCutoverReceipt_(store){return store.get("gcs-cutover-receipt")?.value??null}
function nfGcsResumeGuard_(d){
 if(d.properties.get("P03L_GCS_CUTOVER_STATE")===null)return;
 nfAssert_(nfGcsStorageEnabled_(d)&&d.properties.get("P03L_GCS_CUTOVER_STATE")==="COMPLETE","GCS_CUTOVER_INCOMPLETE");
 const r=nfGcsCutoverReceipt_(nfStore_(d,nfState_(d)));nfAssert_(r?.kind==="gcsCutoverReceipt"&&nfSame_(r.config,nfGcsRequireApproved_(d)),"GCS_CUTOVER_INCOMPLETE")
}
function nfGcsApplyCutoverCandidate_(d){
 return nfLock_(d.lock,()=>{
  const p=d.properties,cfg=nfGcsRequireApproved_(d);
  nfAssert_(nfRoute_(d)&&p.get("P03L_GCS_REAL_TESTS_VERIFIED")==="YES"&&p.get("P03L_GCS_CUTOVER_APPROVED")==="YES","GCS_CUTOVER_APPROVAL_REQUIRED");
  nfAssert_(p.get("P03L_HTTP_ENABLE")==="0","GCS_FREEZE_REQUIRED");
  const backup=nfBackupState_(p),recovery=nfRecoveryState_(d);
  nfAssert_(!backup.active&&!backup.restorePlan&&recovery?.phase!=="restore","GCS_BACKUP_BUSY");
  const store=nfStore_(d,nfState_(d)),planDoc=store.get("gcs-migration-plan")?.value;
  nfAssert_(planDoc?.kind==="gcsMigrationPlan"&&planDoc.cursor===planDoc.plan.count&&nfSame_(planDoc.config,cfg),"GCS_NOT_READY");
  const plan=planDoc.plan,existing=nfGcsCutoverReceipt_(store),docs=store.query({kinds:["head","media"]}),head=docs.find(x=>x.id==="head"),rows=docs.filter(x=>x.value.kind==="media");
  const planHash=d.hash(JSON.stringify(plan.entries));
  const receiptMatches=r=>r?.kind==="gcsCutoverReceipt"&&r.planHash===planHash&&nfSame_(r.config,cfg)&&r.count===plan.count;
  function verifyCommitted(r){
   nfAssert_(receiptMatches(r)&&head?.value?.generation===r.generation&&head.value.mediaCount===plan.count&&head.value.mediaBytes===plan.bytes&&rows.length===plan.count,"GCS_CUTOVER_MISMATCH");
   const byId=new Map(rows.map(x=>[x.value.value.id,x.value.value]));
   for(const e of plan.entries){const m=byId.get(e.id);nfAssert_(m?.raw?.key===e.key&&m.raw.bytes===e.size&&m.raw.sha256===e.sha256&&m.size===e.size&&m.sha256===e.sha256,"GCS_CUTOVER_MISMATCH")}
  }
  if(existing)verifyCommitted(existing);
  else{
   nfAssert_(!nfGcsStorageEnabled_(d),"GCS_CUTOVER_MISMATCH");
   // No active, uncommitted staged upload is allowed during a storage switch.
   const stage=store.get("stage-head")?.value;
   if(stage){
    nfAssert_(stage.kind==="stageHead"&&typeof stage.raw==="string","GCS_STAGE_INTEGRITY");
    const entries=JSON.parse(stage.raw).entries;nfAssert_(Array.isArray(entries),"GCS_STAGE_INTEGRITY");
    for(const x of entries)nfAssert_(store.get("m-"+x.id)||Number.isSafeInteger(x.touched)&&d.nowMs()-x.touched>=3600000,"GCS_STAGE_BUSY");
   }
   for(const x of store.query({kinds:["largeUpload"]})){
    const v=x.value;nfAssert_(v.adopted||store.get("m-"+v.mediaId)||Number.isSafeInteger(v.touched)&&d.nowMs()-v.touched>=3600000,"GCS_STAGE_BUSY")
   }
   const current=nyanzGcsMigration_.inventory(head,rows,d.hash);
   nfAssert_(nfSame_(current.entries,plan.entries)&&current.bytes===plan.bytes&&current.count===plan.count,"GCS_PLAN_CHANGED");
   const proofs=nfGcsCutoverRows_(store,plan),changes=nyanzGcsMigration_.cutoverChanges(head,rows,proofs,d.hash);
   // Confirm that each independently SHA-verified immutable generation still
   // exists at the configured destination before any database reference changes.
   const gcs=nfGcsCandidatePort_(d,cfg);
   for(const proof of proofs){
    const e=proof.entry,o=gcs.completed({key:e.key,size:e.size,mime:e.mime,sha256:e.sha256});
    nfAssert_(o&&nfSame_(o,proof.state.object),"GCS_OBJECT_CHANGED")
   }
   const receipt={kind:"gcsCutoverReceipt",config:cfg,planHash,count:plan.count,generation:head.value.generation+1};
   nfAssert_(changes.length+1<=450,"SIZE_LIMIT");
   // Script Properties and Firestore are not one transaction. Freeze HTTP and
   // record PREPARING first. A lost response is resolved by the atomic receipt.
   p.set("P03L_GCS_CUTOVER_STATE","PREPARING");
   const writes=[...changes,{id:"gcs-cutover-receipt",version:null,value:receipt}];
   try{store.commit(writes)}catch(e){const r=nfGcsCutoverReceipt_(store);nfAssert_(nfSame_(r,receipt),"GCS_CUTOVER_OUTCOME_UNKNOWN")}
   const actual=store.get("head");nfAssert_(actual?.value?.generation===receipt.generation&&nfSame_(nfGcsCutoverReceipt_(store),receipt),"GCS_CUTOVER_OUTCOME_UNKNOWN");
  }
  p.set("P03L_GCS_STORAGE_MODE","GCS");p.set("P03L_GCS_CUTOVER_STATE","COMPLETE");
  // Keep all old Drive originals and keep the app frozen until explicit
  // resume, after the matching UI has been verified. No deletion here.
  return nfOk_({cutover:true,originals:plan.count,bytes:plan.bytes,httpEnabled:false})
 })
}
function applyNyanzGcsCutoverCandidate(){return nfOwner_(nfGcsApplyCutoverCandidate_)}

// The only automatic continuation installed is a temporary one-shot trigger.
// It cannot switch the application to GCS, delete Drive data, or enable billing.
const NYANZ_GCS_WORKER_PROP_="P03L_GCS_WORKER_STATE";
const NYANZ_GCS_WORKER_HANDLER_="tickNyanzGcsMigrationCandidate";
function nfGcsWorkerState_(d){
 const raw=d.properties.get(NYANZ_GCS_WORKER_PROP_);
 return nyanzGcsWorker_.trim(raw?JSON.parse(raw):null,d.nowMs())
}
function nfGcsWorkerSave_(d,state){
 const raw=JSON.stringify(state);nfAssert_(d.byteSize(raw)<8000,"GCS_WORKER_STATE");d.properties.set(NYANZ_GCS_WORKER_PROP_,raw)
}
function nfGcsWorkerSchedule_(delay=null,script=ScriptApp){
 // Only the migration trigger is touched. Existing backup and reminder
 // triggers are intentionally not inspected or rewritten.
 const list=script.getProjectTriggers().filter(t=>t.getHandlerFunction()===NYANZ_GCS_WORKER_HANDLER_);
 if(delay!==null){
  nfAssert_(Number.isSafeInteger(delay)&&delay>=60000,"GCS_WORKER_STATE");
  // Create first: if creation fails, preserve any previous watchdog.
  script.newTrigger(NYANZ_GCS_WORKER_HANDLER_).timeBased().after(delay).create()
 }
 for(const t of list)script.deleteTrigger(t)
}
function nfGcsWorkerTick_(d){
 let s=nfGcsWorkerState_(d);
 if(s.phase!=="running"){nfGcsWorkerSchedule_();return nfOk_({phase:s.phase,last:s.last})}
 if(d.properties.get("P03L_GCS_MIGRATION_APPROVED")!=="YES"||d.properties.get("P03L_GCS_CUTOVER_STATE")!==null||d.properties.get("P03L_GCS_STORAGE_MODE")==="GCS"){
  s={...s,phase:"paused",last:{at:d.nowMs(),code:"GCS_APPROVAL_REQUIRED",complete:false}};nfGcsWorkerSave_(d,s);nfGcsWorkerSchedule_();return nfNo_("GCS_APPROVAL_REQUIRED")
 }
 const gate=nyanzGcsWorker_.reserveRun(s,d.nowMs());
 if(!gate.allowed){nfGcsWorkerSchedule_(gate.delay);return nfOk_({phase:"running",code:"GCS_DAILY_BUDGET",nextAt:d.nowMs()+gate.delay,last:s.last})}
 // A successor is scheduled before the first remote byte. If Apps Script
 // kills the execution, the durable cursor and full runtime reservation
 // remain; the next invocation can resume without repeating verified files.
 nfGcsWorkerSave_(d,gate.state);
 nfGcsWorkerSchedule_(Math.max(nyanzGcsWorker_.HARD+60000,nyanzGcsWorker_.INTERVAL));
 let result;
 try{result=nyanzGcsWorker_.runBatch({step:()=>nfGcsStepCandidate_(d),now:d.nowMs,refresh:()=>nfGcsPrepareCandidate_(d)})}
 catch(e){const c=e?.message;result=nfNo_(typeof c==="string"&&/^[A-Z_]{3,60}$/.test(c)?c:"MAINTENANCE")}
 const done=nyanzGcsWorker_.settleRun(gate.state,gate.run,d.nowMs(),result);
 nfGcsWorkerSave_(d,done);
 if(done.phase==="running"){
  const delay=done.retries?Math.max(nyanzGcsWorker_.INTERVAL,done.retries*15*60000):nyanzGcsWorker_.INTERVAL;
  nfGcsWorkerSchedule_(delay)
 }else nfGcsWorkerSchedule_();
 // Only counts and fixed error codes; never session URL, original ID or name.
 return {ok:result.ok,code:result.code,data:{phase:done.phase,steps:result.steps??0,last:done.last}}
}
function startNyanzGcsMigrationCandidate(){return nfOwner_(d=>{
 const plan=nfGcsPrepareCandidate_(d),s=nfGcsWorkerState_(d);
 if(!plan.ok)return plan;
 if(plan.data.complete){nfGcsWorkerSave_(d,{...s,phase:"ready",retries:0});nfGcsWorkerSchedule_();return nfOk_({phase:"ready",count:plan.data.count})}
 nfGcsWorkerSave_(d,{...s,phase:"running",retries:0});
 return nfGcsWorkerTick_(d)
})}
function tickNyanzGcsMigrationCandidate(){return nfOwner_(nfGcsWorkerTick_)}
function pauseNyanzGcsMigrationCandidate(){return nfOwner_(d=>{
 const s=nfGcsWorkerState_(d);nfGcsWorkerSave_(d,{...s,phase:"paused"});nfGcsWorkerSchedule_();return nfOk_({phase:"paused",last:s.last})
})}
function showNyanzGcsMigrationCandidate(){return nfOwner_(d=>{
 const s=nfGcsWorkerState_(d);return nfOk_({phase:s.phase,last:s.last,runtimeReservedMs:s.runs.reduce((n,r)=>n+r.ms,0),runtimeBudgetMs:nyanzGcsWorker_.DAY_BUDGET})
})}

