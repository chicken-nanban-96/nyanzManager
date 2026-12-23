// Owner-only independent synthetic backup. No client command or live overwrite.
import {validateSnapshot} from "./snapshot-journal.mjs";
const no=code=>({ok:false,code}),ok=data=>({ok:true,data});
const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)),id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x),gen=x=>Number.isSafeInteger(x)&&x>=0,digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const chunk=131072,maxBlob=2*1024*1024,maxFile=12*1024*1024,maxTotal=24*1024*1024;
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
const fail=code=>{throw Error(code)};
function createIndependentBackup({mode,sourceId,archiveId,archivePort,emptyArchive,hash,hashBytes,byteSize,detectMedia,now=()=>new Date().toISOString()}){
 if(mode!=="SYNTHETIC_ONLY"||!id(sourceId)||!id(archiveId)||sourceId===archiveId||!archivePort||[emptyArchive,hash,hashBytes,byteSize,detectMedia,now].some(f=>typeof f!=="function"))fail("DISABLED");
 const guard=fn=>{try{return archivePort.withLock(fn)}catch(e){return no(["BUSY","INTEGRITY_ERROR","SIZE_LIMIT","WRITE_FAILED","OUTCOME_UNKNOWN","UNSAFE_ROOT","ROOT_NOT_EMPTY","STALE_GENERATION","SOURCE_MISMATCH","INVALID_REFERENCE","MEDIA_NOT_CONNECTED","SCHEMA_MISMATCH"].includes(e.message)?e.message:"MAINTENANCE")}};
 function read(ref){if(!exact(ref,["key","sha256","bytes"])||!id(ref.key)||!digest(ref.sha256)||!gen(ref.bytes)||ref.bytes>maxBlob)fail("INTEGRITY_ERROR");const raw=archivePort.getBlob(ref.key);if(typeof raw!=="string"||byteSize(raw)!==ref.bytes||hash(raw)!==ref.sha256)fail("INTEGRITY_ERROR");try{return JSON.parse(raw)}catch{fail("INTEGRITY_ERROR")}}
 function put(v){const raw=JSON.stringify(v),bytes=byteSize(raw),sha256=hash(raw);if(bytes>maxBlob||!digest(sha256))fail("SIZE_LIMIT");const ref={key:archivePort.putBlob(raw),sha256,bytes};if(JSON.stringify(read(ref))!==raw)fail("INTEGRITY_ERROR");return ref}
 function mediaMeta(m){if(!m||!id(m.id)||!m.id.startsWith("local-")||typeof m.name!=="string"||!m.name.length||m.name.length>180||/[\x00-\x1f\x7f\\/]/.test(m.name)||!(m.bytes instanceof Uint8Array)||m.bytes.length<1||m.bytes.length>maxFile)fail("INTEGRITY_ERROR");const t=detectMedia(m.bytes,m.mime),sha256=hashBytes(m.bytes);if(!t||t.mime!==m.mime||t.ext!==m.ext||!digest(sha256))fail("INTEGRITY_ERROR");return {id:m.id,name:m.name,mime:m.mime,ext:m.ext,size:m.bytes.length,sha256}}
 function validateData(s,media){
  if(!Array.isArray(media)||media.length>100)fail("SIZE_LIMIT");const ids=new Set(),refs=new Set();let total=0;
  for(const m of media){const a=mediaMeta(m);if(ids.has(a.id)||(total+=a.size)>maxTotal)fail("INTEGRITY_ERROR");ids.add(a.id)}
  function walk(x){if(!x||typeof x!=="object")return;if(Object.hasOwn(x,"attachmentId")&&!["sample-photo","sample-pdf","sample-video"].includes(x.attachmentId))refs.add(x.attachmentId);for(const v of Object.values(x))walk(v)}walk(s);
  if(refs.size!==ids.size||[...refs].some(k=>!ids.has(k)))fail("MEDIA_NOT_CONNECTED");validateSnapshot(s,ids);
  return {snapshotHash:hash(JSON.stringify(s)),mediaHash:hash(JSON.stringify(media.map(mediaMeta).sort((a,b)=>a.id.localeCompare(b.id))))};
 }
 function load(){
  const head=archivePort.readHead();if(!exact(head,["generation","manifest"])||!gen(head.generation))fail("INTEGRITY_ERROR");const m=read(head.manifest);
  if(!exact(m,["schemaVersion","sourceId","generation","sourceGeneration","createdAt","snapshotHash","mediaHash","parts","media","previous"])||m.schemaVersion!==1||m.sourceId!==sourceId||m.generation!==head.generation||!gen(m.sourceGeneration)||!Number.isFinite(Date.parse(m.createdAt))||!digest(m.snapshotHash)||!digest(m.mediaHash)||!plain(m.parts)||!Array.isArray(m.media)||m.media.length>100)fail("INTEGRITY_ERROR");
  const kinds=["domain","medical","notes","notifications"],keys=Object.keys(m.parts);
  if(!(exact(m.parts,kinds)||exact(m.parts,[...kinds,"drafts"])))fail("INTEGRITY_ERROR");
  if(head.generation===0?m.previous!==null:!plain(m.previous))fail("INTEGRITY_ERROR");
  if(m.previous){const previous=read(m.previous);if(previous.sourceId!==sourceId||previous.generation!==m.generation-1||previous.sourceGeneration>=m.sourceGeneration)fail("INTEGRITY_ERROR")}
  const s={schemaVersion:2,mode:"SYNTHETIC_ONLY"};for(const k of keys){const p=read(m.parts[k]);if(!exact(p,["kind","state"])||p.kind!==k)fail("INTEGRITY_ERROR");s[k]=p.state}
  let total=0;const media=m.media.map(a=>{
   if(!exact(a,["id","name","mime","ext","size","sha256","chunks"])||!id(a.id)||!gen(a.size)||a.size<1||a.size>maxFile||(total+=a.size)>maxTotal||!digest(a.sha256)||!Array.isArray(a.chunks)||a.chunks.length!==Math.ceil(a.size/chunk))fail("INTEGRITY_ERROR");
   const bytes=new Uint8Array(a.size);let offset=0;for(const ref of a.chunks){const p=read(ref),n=Math.min(chunk,a.size-offset);if(!exact(p,["id","offset","hex"])||p.id!==a.id||p.offset!==offset||typeof p.hex!=="string"||p.hex.length!==2*n||!/^[0-9a-f]+$/.test(p.hex))fail("INTEGRITY_ERROR");for(let i=0;i<n;i++)bytes[offset+i]=parseInt(p.hex.slice(2*i,2*i+2),16);offset+=n}
   const x={id:a.id,name:a.name,mime:a.mime,ext:a.ext,bytes};if(mediaMeta(x).sha256!==a.sha256)fail("INTEGRITY_ERROR");return x;
  });
  const h=validateData(s,media);if(h.snapshotHash!==m.snapshotHash||h.mediaHash!==m.mediaHash)fail("INTEGRITY_ERROR");
  return {head,manifest:m,snapshot:s,media};
 }
 const summary=x=>({backupGeneration:x.manifest.generation,sourceGeneration:x.manifest.sourceGeneration,createdAt:x.manifest.createdAt,snapshotHash:x.manifest.snapshotHash,mediaHash:x.manifest.mediaHash,originals:x.media.length});
 function capture(sourceJournal){
  // Capture before obtaining archive lock, even when both use the same ScriptLock.
  const src=sourceJournal.readCurrent();if(!src.ok)return src;
  return guard(()=>{
   const {snapshot:s,media,generation}=src.data;if(!gen(generation))fail("INTEGRITY_ERROR");const h=validateData(s,media),oldHead=archivePort.readHead(),old=oldHead===null?null:load();
   if(old&&generation<old.manifest.sourceGeneration)fail("STALE_GENERATION");
   if(old&&generation===old.manifest.sourceGeneration){if(h.snapshotHash!==old.manifest.snapshotHash||h.mediaHash!==old.manifest.mediaHash)fail("SOURCE_MISMATCH");return ok(summary(old))}
   if(!old&&emptyArchive()!==true)fail("ROOT_NOT_EMPTY");
   const parts={};for(const k of ["domain","medical","notes","notifications",...(s.drafts?["drafts"]:[])])parts[k]=put({kind:k,state:s[k]});
   const prior=new Map((old?.manifest.media||[]).map(m=>[m.id,m]));
   const originals=media.map(m=>{const a=mediaMeta(m),prev=prior.get(m.id);if(prev&&["name","mime","ext","size","sha256"].every(k=>prev[k]===a[k]))return prev;const chunks=[];for(let offset=0;offset<a.size;offset+=chunk)chunks.push(put({id:a.id,offset,hex:hex(m.bytes.subarray(offset,offset+chunk))}));return {...a,chunks}});
   const manifest={schemaVersion:1,sourceId,generation:(oldHead?.generation??-1)+1,sourceGeneration:generation,createdAt:now(),...h,parts,media:originals,previous:oldHead?.manifest??null};
   if(!Number.isFinite(Date.parse(manifest.createdAt)))fail("INTEGRITY_ERROR");
   const head={generation:manifest.generation,manifest:put(manifest)};
   try{archivePort.writeHead(head)}catch{try{if(JSON.stringify(archivePort.readHead())===JSON.stringify(head))return ok(summary(load()))}catch{}return no("OUTCOME_UNKNOWN")}
   try{if(JSON.stringify(archivePort.readHead())!==JSON.stringify(head))return no("OUTCOME_UNKNOWN");return ok(summary(load()))}catch{return no("OUTCOME_UNKNOWN")}
  });
 }
 function verify(){return guard(()=>ok(summary(load())))}
 function restoreIsolated({destinationId,destinationJournal}){
  if(!id(destinationId)||destinationId===sourceId||destinationId===archiveId||!destinationJournal)return no("UNSAFE_ROOT");
  const r=guard(()=>ok(load()));if(!r.ok)return r;
  const {snapshot,media,manifest}=r.data,lookup=new Map(media.map(m=>[m.id,m]));
  const z=destinationJournal.initialize(snapshot,id=>lookup.get(id));if(!z.ok)return z;
  const restored=destinationJournal.readCurrent();if(!restored.ok)return no("OUTCOME_UNKNOWN");
  try{const h=validateData(restored.data.snapshot,restored.data.media);return h.snapshotHash===manifest.snapshotHash&&h.mediaHash===manifest.mediaHash?ok({sourceGeneration:manifest.sourceGeneration,originals:media.length,...h}):no("INTEGRITY_ERROR")}catch{return no("INTEGRITY_ERROR")}
 }
 return {capture,verify,restoreIsolated};
}
export {createIndependentBackup};
