// Logical, database-independent archive. No auth secrets or physical DB IDs
// in exported snapshot. Named immutable files can be downloaded/re-uploaded.
import {validateSnapshot} from "./snapshot-journal.mjs";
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
    let bytes=original(meta);if(!bytes&&provider){assert(typeof sourcePort.verifyOriginal==="function"&&sourcePort.withLock(()=>sourcePort.verifyOriginal(e.ref,meta))===true,"ORIGINAL_INTEGRITY");let raw;try{raw=archive.copyOriginal(bin(meta),e.ref,meta)}catch(err){if(err?.message!=="BUSY")throw err;const chunk=int(err.fileProgress)&&int(err.fileBytes)&&err.fileBytes===meta.size&&err.fileProgress<=err.fileBytes;return {ok:false,code:"BUSY",data:{progress,total:m.media.length,sourceGeneration:m.sourceGeneration,...(chunk?{reason:"copy_chunk",fileProgress:err.fileProgress,fileBytes:err.fileBytes}:{})}}}assert(rawOK(raw,meta),"WRITE_FAILED");bytes=original(meta);assert(bytes,"WRITE_FAILED")}if(!bytes){const b=sourcePort.withLock(()=>sourcePort.getOriginal(e.ref,meta));assert(b instanceof Uint8Array&&b.length===meta.size&&hashBytes(b)===meta.sha256);
     archive.putBinary(bin(meta),b,meta.mime);bytes=original(meta);assert(bytes,"WRITE_FAILED")}
    write(receipt,JSON.stringify({id:meta.id,sha256:meta.sha256,size:meta.size}));progress++;copied++;
   }
   if(progress===m.media.length){if(offset>0){for(let i=0;i<offset;i++){const meta=plan.refs[i].meta,seen=receiptFor(meta);if(seen===null){progress=i;break}assert(same(seen,receiptValue(meta)))}}if(progress===m.media.length)write(name(run,"complete"),JSON.stringify({format:m.format,manifestHash:x.manifestHash,originals:progress}))}
   return ok({complete:progress===m.media.length,progress,total:m.media.length,sourceGeneration:m.sourceGeneration,copied})
  })
 }
 function verifyReceipt(x,m){return {manifestHash:x.manifestHash,id:m.id,sha256:m.sha256,size:m.size}}
 function verified(x,run,{summaryOnly=false}={}){
  const receipt=parse(name(run,"integrity"));if(receipt===null)return false;
  assert(same(receipt,{manifestHash:x.manifestHash,originals:x.media.length}));
  // A completed run has already checked every immutable original receipt.
  // Purge checks the final seal and hashed snapshot; full audit/restore stays unchanged.
  if(!summaryOnly)for(const m of x.media)assert(same(parse(name(run,"integrity-"+m.id)),verifyReceipt(x,m)));
  return true
 }
 function verifyReady(run,{summaryOnly=false}={}){return guard(()=>{const x=load(run);if(summaryOnly)assert(x.manifest.sourceId===sourceId,"SOURCE_MISMATCH");return verified(x,run,{summaryOnly})?ok({sourceGeneration:x.manifest.sourceGeneration,snapshotHash:x.manifest.snapshotHash,mediaHash:x.manifest.mediaHash,...(summaryOnly?{originals:x.media.length}:{})}):no("BACKUP_NOT_VERIFIED")})}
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
export {createLogicalArchive,createFirestoreMigration};
