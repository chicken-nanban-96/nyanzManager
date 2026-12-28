// Native persistence: a stable document per business record, history entry,
// replay receipt, setting, notification, draft and media reference.
// Snapshot shape only describes logical schema/order, not a lookup index.
import {validateSnapshot,originalNamePlan} from "./snapshot-journal.mjs";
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
export {createNativeFirestoreJournal};
