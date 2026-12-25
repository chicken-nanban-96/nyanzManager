// Firestore REST transport, server-only. OAuth is injected at request time.
// Only the independently configured candidate project/namespace is reachable.
const plain=v=>v&&typeof v==="object"&&!Array.isArray(v);
const safeId=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
const hashId=v=>typeof v==="string"&&/^[0-9a-f]{64}$/.test(v);
const assert=(v,code="INTEGRITY_ERROR")=>{if(!v)throw Error(code)};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const clone=v=>JSON.parse(JSON.stringify(v));
function createFirestoreTransport({project,namespace,request,allowLab=false}){
 assert((/^nyanz-fs-[a-z0-9][a-z0-9-]{2,17}$/.test(project||"")||allowLab===true&&/^nyanz-lab-[a-z0-9][a-z0-9-]{2,17}$/.test(project||""))&&!project.endsWith("-")&&/^candidate_[a-z0-9]{12,32}$/.test(namespace||"")&&typeof request==="function","INVALID_CONFIG");
 const base="projects/"+project+"/databases/(default)/documents",prefix=base+"/"+namespace+"/";
 // Document IDs are controlled by the storage adapter, never the browser.
 const name=id=>{assert(safeId(id));return prefix+id};
 function call(method,path,body,missing=false){
  const response=request({method,url:"https://firestore.googleapis.com/v1/"+path,body});
  assert(response&&Number.isInteger(response.status),"FIRESTORE_TRANSPORT");
  if(missing&&response.status===404)return null;
  if(response.status<200||response.status>=300){
   let status;try{status=JSON.parse(response.text).error.status}catch{}
   if(["ALREADY_EXISTS","FAILED_PRECONDITION","ABORTED"].includes(status))throw Error("FIRESTORE_CONFLICT");
   if(response.status===429||status==="RESOURCE_EXHAUSTED")throw Error("FIRESTORE_QUOTA");
   if(response.status===401||response.status===403)throw Error("FIRESTORE_ACCESS");
   throw Error("FIRESTORE_HTTP");
  }
  try{return JSON.parse(response.text)}catch{
   try{return response.text.trim().split(/\n+/).map(JSON.parse)}catch{throw Error("FIRESTORE_RESPONSE")}
  }
 }
 function unpack(doc,id){assert(plain(doc)&&doc.name===name(id)&&plain(doc.fields)&&typeof doc.updateTime==="string");const f=doc.fields;assert(Object.keys(f).length===1&&typeof f.value?.stringValue==="string");let value;try{value=JSON.parse(f.value.stringValue)}catch{throw Error("INTEGRITY_ERROR")}return {value,version:doc.updateTime}}
 function get(id){const d=call("get",name(id),undefined,true);return d===null?null:unpack(d,id)}
 function getMany(ids){assert(Array.isArray(ids)&&ids.length<=100&&new Set(ids).size===ids.length);if(!ids.length)return [];
  if(ids.length===1)return [get(ids[0])];const z=call("post",base+":batchGet",{documents:ids.map(name)}),rows=Array.isArray(z)?z:[z],map=new Map();
  for(const row of rows){const n=row.found?.name||row.missing;assert(typeof n==="string"&&n.startsWith(prefix));const id=n.slice(prefix.length);assert(ids.includes(id)&&!map.has(id));map.set(id,row.found?unpack(row.found,id):null)}
  assert(map.size===ids.length);return ids.map(id=>map.get(id))
 }
 function commit(rows){assert(Array.isArray(rows)&&rows.length>0&&rows.length<=100&&new Set(rows.map(r=>r.id)).size===rows.length);
  const writes=rows.map(({id,value,version})=>{assert(version===null||typeof version==="string");return {update:{name:name(id),fields:{value:{stringValue:JSON.stringify(value)}}},currentDocument:version===null?{exists:false}:{updateTime:version}}});
  const result=call("post",base+":commit",{writes});assert(Array.isArray(result.writeResults)&&result.writeResults.length===writes.length,"FIRESTORE_RESPONSE");return true
 }
 return {get,getMany,commit}
}
// Keeps the verified existing immutable journal contract. Auth/staging/derived
// media and actual original bytes stay on the independently guarded Drive port.
function createFirestoreJournalPort({store,drivePort,hash,byteSize,enabled}){
 assert(store&&drivePort&&[store.get,store.getMany,store.commit,drivePort.withLock,hash,byteSize,enabled].every(f=>typeof f==="function"),"INVALID_CONFIG");
 const max=2*1024*1024,units=64*1024;let held=false,observed=undefined,batch=null,cache=null,cachedBytes=0;
 const requireLock=()=>{assert(held,"LOCK_REQUIRED");assert(enabled()===true,"DISABLED")};
 function withLock(fn){assert(enabled()===true,"DISABLED");assert(!held,"BUSY");return drivePort.withLock(()=>{held=true;observed=undefined;batch=null;cache=new Map();cachedBytes=0;try{requireLock();return fn()}finally{held=false;observed=undefined;batch=null;cache=null;cachedBytes=0}})}
 function split(raw){const out=[];for(let start=0;start<raw.length;){let end=Math.min(start+units,raw.length);if(end<raw.length&&/[\uD800-\uDBFF]/.test(raw[end-1]))end--;out.push(raw.slice(start,end));start=end}return out.length?out:[""]}
 const idFor=(key,i)=>key+"-"+i;
 function remember(key,raw){if(!cache.has(key)&&cachedBytes+byteSize(raw)<=16*1024*1024){cache.set(key,raw);cachedBytes+=byteSize(raw)}}
 function partHeader(first,key){assert(first);const a=first.value;assert(a?.format===1&&a.index===0&&Number.isSafeInteger(a.count)&&a.count>=1&&a.count<=33&&Number.isSafeInteger(a.bytes)&&a.bytes>=0&&a.bytes<=max&&a.sha===key.slice(3));return a}
 function joinParts(key,first,remaining){const a=partHeader(first,key),all=[first,...remaining];assert(all.length===a.count);
  const raw=all.map((v,i)=>{assert(v&&v.value?.format===1&&v.value.sha===a.sha&&v.value.index===i&&v.value.count===a.count&&v.value.bytes===a.bytes&&typeof v.value.text==="string"&&v.value.text.length<=units);return v.value.text}).join("");
  assert(byteSize(raw)===a.bytes&&hash(raw)===a.sha);remember(key,raw);return raw
 }
 function keyOK(key){assert(typeof key==="string"&&/^fs-[a-f0-9]{64}$/.test(key))}
 function getBlob(key){requireLock();keyOK(key);if(batch?.has(key))return batch.get(key);if(cache.has(key))return cache.get(key);const first=store.get(idFor(key,0)),a=partHeader(first,key);return joinParts(key,first,store.getMany(Array.from({length:a.count-1},(_,i)=>idFor(key,i+1))))}
 // Batch read validated immutable blobs. Bound the response size and retain
 // only a request-local cache; never cache across a physical lock.
 function prefetchBlobs(refs){
  requireLock();const pending=new Map();for(const ref of refs){keyOK(ref.key);assert(Number.isSafeInteger(ref.bytes)&&ref.bytes>=0&&ref.bytes<=max&&ref.key==="fs-"+ref.sha256);if(!cache.has(ref.key)&&!batch?.has(ref.key))pending.set(ref.key,ref)}
  let group=[],size=0;
  function fetchGroup(){if(!group.length)return;const first=store.getMany(group.map(r=>idFor(r.key,0)));for(let i=0;i<group.length;i++){const key=group[i].key,a=partHeader(first[i],key);assert(a.bytes===group[i].bytes);joinParts(key,first[i],store.getMany(Array.from({length:a.count-1},(_,j)=>idFor(key,j+1))))}group=[];size=0}
  for(const r of pending.values()){if(group.length>=50||group.length&&size+r.bytes>2*1024*1024)fetchGroup();group.push(r);size+=r.bytes}fetchGroup()
 }
 function makeRows(key,raw){const sha=key.slice(3),parts=split(raw),bytes=byteSize(raw);return parts.map((text,index)=>({id:idFor(key,index),version:null,value:{format:1,index,count:parts.length,bytes,sha,text}}))}
 function durableRows(rows){
  // Avoid a failed write for content-addressed objects already present.
  const prior=store.getMany(rows.map(x=>x.id));for(let i=0;i<rows.length;i++)if(prior[i])assert(same(prior[i].value,rows[i].value));
  const missing=rows.filter((_,i)=>!prior[i]);if(missing.length){try{store.commit(missing)}catch(e){const check=store.getMany(missing.map(x=>x.id));if(!check.every((x,i)=>x&&same(x.value,missing[i].value)))throw e}}
  const actual=store.getMany(rows.map(x=>x.id));assert(actual.every((x,i)=>x&&same(x.value,rows[i].value)));
 }
 function flushBatch(){
  requireLock();if(!batch)return;
  let rows=[],bytes=0;const flush=()=>{if(rows.length)durableRows(rows);rows=[];bytes=0};
  for(const [key,raw] of batch){for(const row of makeRows(key,raw)){const n=byteSize(JSON.stringify(row));if(rows.length>=40||rows.length&&bytes+n>2*1024*1024)flush();rows.push(row);bytes+=n}}flush();
  for(const [key,raw] of batch)remember(key,raw);batch=null
 }
 function beginBatch(){requireLock();assert(batch===null);batch=new Map()}
 function putBlob(raw){requireLock();assert(typeof raw==="string"&&byteSize(raw)<=max,"SIZE_LIMIT");const sha=hash(raw);assert(hashId(sha));const key="fs-"+sha;
  if(batch){if(batch.has(key))assert(batch.get(key)===raw);else batch.set(key,raw);return key}
  const rows=makeRows(key,raw);for(let at=0;at<rows.length;at+=8)durableRows(rows.slice(at,at+8));remember(key,raw);return key
 }
 function validateHead(v){assert(plain(v)&&Object.keys(v).length===2&&Number.isSafeInteger(v.generation)&&v.generation>=0&&plain(v.manifest)&&/^fs-[a-f0-9]{64}$/.test(v.manifest.key)&&hashId(v.manifest.sha256)&&v.manifest.key==="fs-"+v.manifest.sha256&&Number.isSafeInteger(v.manifest.bytes)&&v.manifest.bytes>=0&&v.manifest.bytes<=max)}
 function readHead(){requireLock();const d=store.get("head");if(!d){assert(store.get("initialized")===null);observed=null;return null}validateHead(d.value);observed=d;return clone(d.value)}
 function writeHead(v){requireLock();validateHead(v);flushBatch();if(observed===undefined)readHead();const old=observed;assert(v.generation===(old?old.value.generation+1:0));assert(byteSize(getBlob(v.manifest.key))===v.manifest.bytes);
  const rows=[{id:"head",value:clone(v),version:old?.version??null}];if(!old)rows.push({id:"initialized",value:{format:1},version:null});
  observed=undefined;store.commit(rows)
 }
 // Import checkpoint is isolated from Drive upload staging and from live HEAD.
 function readStageHead(){requireLock();const d=store.get("restore-stage");if(!d)return null;const v=d.value;validateHead(v);assert(v.generation>=1);return clone(v)}
 function writeStageHead(v){requireLock();validateHead(v);flushBatch();const old=store.get("restore-stage");if(old)validateHead(old.value);assert(v.generation===(old?old.value.generation+1:1));assert(byteSize(getBlob(v.manifest.key))===v.manifest.bytes);store.commit([{id:"restore-stage",value:clone(v),version:old?.version??null}])}
 function empty(){requireLock();return store.get("head")===null&&store.get("initialized")===null&&store.get("restore-stage")===null}
 const port={withLock,putBlob,getBlob,readHead,writeHead,readStageHead,writeStageHead,empty,beginBatch,flushBatch,prefetchBlobs};
 for(const k of ["putOriginal","getOriginal","getOriginalThumbnail","renameOriginal"])if(typeof drivePort[k]==="function")port[k]=(...args)=>{requireLock();return drivePort[k](...args)};
 return port
}
export {createFirestoreTransport,createFirestoreJournalPort};
