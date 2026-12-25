// Firestore REST transport, server-only. OAuth is injected at request time.
// Only the independently configured candidate project/namespace is reachable.
const plain=v=>v&&typeof v==="object"&&!Array.isArray(v);
const safeId=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
const hashId=v=>typeof v==="string"&&/^[0-9a-f]{64}$/.test(v);
const assert=(v,code="INTEGRITY_ERROR")=>{if(!v)throw Error(code)};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const clone=v=>JSON.parse(JSON.stringify(v));
function createFirestoreTransport({project,namespace,request}){
 assert(/^nyanz-fs-[a-z0-9][a-z0-9-]{2,17}$/.test(project||"")&&!project.endsWith("-")&&/^candidate_[a-z0-9]{12,32}$/.test(namespace||"")&&typeof request==="function","INVALID_CONFIG");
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
 const max=2*1024*1024,units=64*1024;let held=false,observed=undefined;
 const requireLock=()=>{assert(held,"LOCK_REQUIRED");assert(enabled()===true,"DISABLED")};
 function withLock(fn){assert(enabled()===true,"DISABLED");assert(!held,"BUSY");return drivePort.withLock(()=>{held=true;observed=undefined;try{requireLock();return fn()}finally{held=false;observed=undefined}})}
 function split(raw){const out=[];for(let start=0;start<raw.length;){let end=Math.min(start+units,raw.length);if(end<raw.length&&/[\uD800-\uDBFF]/.test(raw[end-1]))end--;out.push(raw.slice(start,end));start=end}return out.length?out:[""]}
 const idFor=(key,i)=>key+"-"+i;
 function getBlob(key){requireLock();assert(typeof key==="string"&&/^fs-[a-f0-9]{64}$/.test(key));const first=store.get(idFor(key,0));assert(first);
  const a=first.value;assert(a?.format===1&&a.index===0&&Number.isSafeInteger(a.count)&&a.count>=1&&a.count<=33&&Number.isSafeInteger(a.bytes)&&a.bytes>=0&&a.bytes<=max&&a.sha===key.slice(3));
  const remaining=store.getMany(Array.from({length:a.count-1},(_,i)=>idFor(key,i+1)));const all=[first,...remaining];
  const raw=all.map((v,i)=>{assert(v&&v.value?.format===1&&v.value.sha===a.sha&&v.value.index===i&&v.value.count===a.count&&v.value.bytes===a.bytes&&typeof v.value.text==="string"&&v.value.text.length<=units);return v.value.text}).join("");
  assert(byteSize(raw)===a.bytes&&hash(raw)===a.sha);return raw
 }
 function putBlob(raw){requireLock();assert(typeof raw==="string"&&byteSize(raw)<=max,"SIZE_LIMIT");const sha=hash(raw);assert(hashId(sha));const key="fs-"+sha,parts=split(raw),bytes=byteSize(raw);
  const rows=parts.map((text,index)=>({id:idFor(key,index),version:null,value:{format:1,index,count:parts.length,bytes,sha,text}}));
  // Bound each commit below 10 MiB even for JSON escaping. No head references
  // the object until every part is durably created and verified.
  for(let at=0;at<rows.length;at+=8){const batch=rows.slice(at,at+8);try{store.commit(batch)}catch(e){
   // An ambiguous provider response must not permit a partial object. A
   // pre-existing identical content-addressed part is safe to reuse.
   const existing=store.getMany(batch.map(x=>x.id));
   if(existing.some((x,i)=>x&&!same(x.value,batch[i].value)))throw Error("INTEGRITY_ERROR");
   const missing=batch.filter((_,i)=>!existing[i]);if(missing.length){if(e.message!=="FIRESTORE_CONFLICT")throw e;store.commit(missing)}
  }}
  return key
 }
 function validateHead(v){assert(plain(v)&&Object.keys(v).length===2&&Number.isSafeInteger(v.generation)&&v.generation>=0&&plain(v.manifest)&&/^fs-[a-f0-9]{64}$/.test(v.manifest.key)&&hashId(v.manifest.sha256)&&v.manifest.key==="fs-"+v.manifest.sha256&&Number.isSafeInteger(v.manifest.bytes)&&v.manifest.bytes>=0&&v.manifest.bytes<=max)}
 function readHead(){requireLock();const d=store.get("head");if(!d){assert(store.get("initialized")===null);observed=null;return null}validateHead(d.value);observed=d;return clone(d.value)}
 function writeHead(v){requireLock();validateHead(v);if(observed===undefined)readHead();const old=observed;assert(v.generation===(old?old.value.generation+1:0));assert(byteSize(getBlob(v.manifest.key))===v.manifest.bytes);
  const rows=[{id:"head",value:clone(v),version:old?.version??null}];if(!old)rows.push({id:"initialized",value:{format:1},version:null});
  observed=undefined;store.commit(rows)
 }
 // Import checkpoint is isolated from Drive upload staging and from live HEAD.
 function readStageHead(){requireLock();const d=store.get("restore-stage");if(!d)return null;const v=d.value;validateHead(v);assert(v.generation>=1);return clone(v)}
 function writeStageHead(v){requireLock();validateHead(v);const old=store.get("restore-stage");if(old)validateHead(old.value);assert(v.generation===(old?old.value.generation+1:1));assert(byteSize(getBlob(v.manifest.key))===v.manifest.bytes);store.commit([{id:"restore-stage",value:clone(v),version:old?.version??null}])}
 function empty(){requireLock();return store.get("head")===null&&store.get("initialized")===null&&store.get("restore-stage")===null}
 const port={withLock,putBlob,getBlob,readHead,writeHead,readStageHead,writeStageHead,empty};
 for(const k of ["putOriginal","getOriginal","getOriginalThumbnail","renameOriginal"])if(typeof drivePort[k]==="function")port[k]=(...args)=>{requireLock();return drivePort[k](...args)};
 return port
}
export {createFirestoreTransport,createFirestoreJournalPort};
