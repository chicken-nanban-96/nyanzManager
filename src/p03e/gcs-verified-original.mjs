// Verified original access: the raw reference stays compatible with native-v3
// and the immutable GCS generation lives in a separate private receipt.
import {createIncrementalSHA256} from "../app/incremental-sha256.mjs";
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
export {createVerifiedGcsPort,verifyStep,objectMatches,specFor};
