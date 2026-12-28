// Owner-only, two-phase migration. No writes to business records until the
// verified cutover transaction; old Drive originals are never deleted here.
import {createIncrementalSHA256} from "../app/incremental-sha256.mjs";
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
export {inventory,initial,step,cutoverChanges,reserveUsage,limits};
