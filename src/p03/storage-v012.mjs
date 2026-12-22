// P03b: synthetic-only immutable generation and media staging model.
// Not a Drive adapter, not an auth boundary, no persistent or network storage.
function createStorage({digest,encode,uuid,chunkBytes=8*1024*1024}){
 if(typeof digest!=="function"||typeof encode!=="function"||typeof uuid!=="function"||!Number.isSafeInteger(chunkBytes)||chunkBytes<1)throw Error("CONFIG");
 const clone=x=>JSON.parse(JSON.stringify(x)),ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code});
 const bytes=x=>x instanceof Uint8Array;
 const copy=x=>new Uint8Array(x);
 const validId=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
 const hash=async b=>{const h=await digest(copy(b));if(typeof h!=="string"||!/^[0-9a-f]{64}$/.test(h))throw Error("HASH");return h};
 const json=x=>encode(JSON.stringify(x));
 const entries=new Map(),uploads=new Map(),originals=new Map(),operations=new Map();
 const allowedShards=new Set(["cat","hospital","visit","chartNumber","history","conflict","locator","search","operations","attachmentLinks"]);
 const initial={schemaVersion:1,generation:0,operationId:null,shards:[],attachmentIds:[]};
 let current=initial,locked=false,fault=null;
 const manifests=new Map([[0,initial]]);
 const failAt=point=>{if(fault===point){fault=null;throw Error("INJECTED_"+point)}};
 async function serial(fn){if(locked)return no("BUSY");locked=true;try{return await fn()}finally{locked=false}}
 function snapshot(){return clone(current)}
 function status(actor,id){const r=operations.get(id);return r&&r.actor===actor?clone(r.result):no("NOT_FOUND")}
 async function begin({actor,size,sha256,originalName,mimeType}){
  return serial(async()=>{
   if(!validId(actor)||!Number.isSafeInteger(size)||size<1||size>128*1024*1024||!/^[0-9a-f]{64}$/.test(sha256||"")||typeof originalName!=="string"||!originalName.trim()||originalName.length>255||/[\x00-\x1f/\\]/.test(originalName)||!["image/jpeg","image/png","application/pdf","video/mp4","application/octet-stream"].includes(mimeType))return no("VALIDATION_ERROR");
   const uploadId=uuid();uploads.set(uploadId,{actor,size,sha256,originalName,mimeType,parts:[],received:0,readyId:null});return ok({uploadId,nextOffset:0,chunkBytes});
  });
 }
 async function append({actor,uploadId,offset,chunk}){
  return serial(async()=>{
   const u=uploads.get(uploadId);if(!u||u.actor!==actor)return no("NOT_FOUND");
   if(u.readyId)return no("ALREADY_FINALIZED");
   if(!Number.isSafeInteger(offset)||offset<0||offset%chunkBytes!==0||!bytes(chunk)||!chunk.length||chunk.length!==Math.min(chunkBytes,u.size-offset))return no("VALIDATION_ERROR");
   if(offset<u.received){const old=u.parts[offset/chunkBytes];return old&&old.length===chunk.length&&old.every((b,i)=>b===chunk[i])?ok({nextOffset:u.received,replayed:true}):no("CHUNK_MISMATCH")}
   if(offset!==u.received)return no("OFFSET_MISMATCH");
   u.parts.push(copy(chunk));u.received+=chunk.length;return ok({nextOffset:u.received,replayed:false});
  });
 }
 function uploadStatus(actor,uploadId){const u=uploads.get(uploadId);return u&&u.actor===actor?ok({nextOffset:u.received,size:u.size,ready:!!u.readyId}):no("NOT_FOUND")}
 async function finalize({actor,uploadId}){
  return serial(async()=>{
   const u=uploads.get(uploadId);if(!u||u.actor!==actor)return no("NOT_FOUND");
   if(u.readyId)return ok(clone(originals.get(u.readyId).meta));
   if(u.received!==u.size)return no("INCOMPLETE");
   const b=new Uint8Array(u.size);let at=0;for(const p of u.parts){b.set(p,at);at+=p.length}
   if(await hash(b)!==u.sha256)return no("HASH_MISMATCH");
   const id=uuid(),meta={id,originalName:u.originalName,mimeType:u.mimeType,byteSize:u.size,sha256:u.sha256};
   originals.set(id,{actor,meta,bytes:b});u.readyId=id;u.parts=[];return ok(clone(meta));
  });
 }
 async function commit({actor,operationId,baseGeneration,shards,attachmentIds=[]}){
  return serial(async()=>{
   if(!validId(actor)||!validId(operationId)||!Number.isSafeInteger(baseGeneration)||!shards||typeof shards!=="object"||Array.isArray(shards)||!Object.keys(shards).length||Object.keys(shards).some(k=>!allowedShards.has(k)||!Array.isArray(shards[k]))||!Array.isArray(attachmentIds)||attachmentIds.some(x=>!validId(x))||new Set(attachmentIds).size!==attachmentIds.length)return no("VALIDATION_ERROR");
   // Stable signature across retries, including the actor and exact submitted payload.
   const requestHash=await hash(json({actor,operationId,baseGeneration,shards,attachmentIds}));
   const prior=operations.get(operationId);
   if(prior)return prior.actor===actor&&prior.requestHash===requestHash?clone(prior.result):no("OPERATION_MISMATCH");
   if(baseGeneration!==current.generation)return no("CONFLICT");
   // Attachment IDs are the full set in the new generation; existing shared
   // originals may be retained. Only the uploader may introduce a new original.
   for(const id of attachmentIds){const o=originals.get(id);if(!o||(!current.attachmentIds.includes(id)&&o.actor!==actor))return no("INVALID_ATTACHMENT");if(await hash(o.bytes)!==o.meta.sha256)return no("HASH_MISMATCH")}
   const generation=current.generation+1,refs=[];
   try{
    for(const [shardId,records] of Object.entries(shards)){
     const recordBytes=json({schemaVersion:1,shardId,generation,records});
     const key=uuid(),sha256=await hash(recordBytes);
     entries.set(key,copy(recordBytes));
     refs.push({shardId,key,sha256,byteSize:recordBytes.length});
    }
    failAt("afterShards");
    for(const ref of refs){const b=entries.get(ref.key);if(b.length!==ref.byteSize||await hash(b)!==ref.sha256)throw Error("HASH_MISMATCH")}
    const manifest={schemaVersion:1,generation,operationId,shards:refs,attachmentIds:[...attachmentIds]};
    failAt("beforePublish");
    // Model-only atomic publication: no await between manifest, operation and pointer.
    const result=ok({generation,operationId});manifests.set(generation,manifest);operations.set(operationId,{actor,requestHash,result});current=manifest;
    failAt("afterPublish");
    return clone(result);
   }catch(e){return no(e.message==="INJECTED_afterPublish"?"RESPONSE_LOST":e.message.startsWith("INJECTED_")?"WRITE_FAILED":"INTEGRITY_ERROR")}
  });
 }
 async function read(generation=current.generation){
  const m=manifests.get(generation);if(!m)return no("NOT_FOUND");
  const pinned=clone(m),shards={};
  for(const ref of pinned.shards){const b=entries.get(ref.key);if(!b||b.length!==ref.byteSize||await hash(b)!==ref.sha256)return no("INTEGRITY_ERROR");shards[ref.shardId]=copy(b)}
  return ok({manifest:pinned,shards});
 }
 async function download(id,generation=current.generation){
  const m=manifests.get(generation);if(!m||!m.attachmentIds.includes(id))return no("NOT_FOUND");
  const o=originals.get(id);if(!o||await hash(o.bytes)!==o.meta.sha256)return no("INTEGRITY_ERROR");
  return ok({meta:clone(o.meta),bytes:copy(o.bytes)});
 }
 // Test-only injection, no production equivalent.
 function corruptShard(){const r=current.shards[0];if(r)entries.get(r.key)[0]^=1}
 function corruptOriginal(id){const o=originals.get(id);if(o)o.bytes[0]^=1}
 return {mode:"SYNTHETIC_ONLY",snapshot,begin,append,uploadStatus,finalize,commit,status,read,download,failNext:p=>{fault=p},corruptShard,corruptOriginal};
}
async function webCryptoDigest(bytes){const b=new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",bytes));return Array.from(b,x=>x.toString(16).padStart(2,"0")).join("")}
export {createStorage,webCryptoDigest};
