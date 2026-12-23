// Owner-only independent synthetic backup. No client command or live overwrite.
import {validateSnapshot} from "./snapshot-journal.mjs";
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
export {createIndependentBackup};
