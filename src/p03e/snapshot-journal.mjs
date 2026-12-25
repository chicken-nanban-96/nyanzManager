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
export {validateSnapshot,createSnapshotJournal,originalNamePlan};
