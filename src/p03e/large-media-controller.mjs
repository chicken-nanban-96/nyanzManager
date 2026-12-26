// Authenticated large-upload workflow, independent of UI and GAS adapter.
// The caller must hold the existing authenticated request lock, pass the actor
// from session.me and validate the private Drive root. Only a direct upload's
// actor receives its single-file resumable URI; never expose an OAuth token.
// Durable Firestore CAS state makes retry after response loss safe.
const ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code});
const fail=code=>{throw Error(code)},assert=(x,code="VALIDATION_ERROR")=>{if(!x)fail(code)};
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,70}$/.test(x);
const sha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const types={"image/png":"png","image/jpeg":"jpg","image/gif":"gif","image/heic":"heic","image/heif":"heif","image/avif":"avif","application/pdf":"pdf","video/mp4":"mp4","video/quicktime":"mov","audio/mp4":"m4a"};
const chunkBytes=2*1024*1024,actors=["fixture-admin","fixture-member"];
function createLargeMediaController({store,transfer,rootId,now=()=>Date.now(),checkPrivate,verifyType,adopt,committed,decode,directOrigin=null}){
 assert(store&&transfer&&typeof rootId==="string"&&[store.get,store.commit,checkPrivate,verifyType,adopt,committed,decode].every(x=>typeof x==="function"),"INVALID_CONFIG");
 const directUploads=typeof directOrigin==="string"&&/^https:\/\/[A-Za-z0-9.-]+$/.test(directOrigin);
 const exact=(x,ks)=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
 const key=(actor,uploadId)=>"large-"+actor+"-"+uploadId;
 const mediaId=(actor,uploadId)=>"local-"+actor+"-"+uploadId;
 const publicMeta=v=>({id:v.mediaId,name:v.name,mime:v.mime,ext:types[v.mime],size:v.size,sha256:v.sha256});
 const write=(doc,value)=>{const entry={id:doc.id,version:doc.version,value};try{store.commit([entry])}catch(e){const actual=store.get(doc.id);if(!actual||!same(actual.value,value))throw e}const saved=store.get(doc.id);assert(saved&&same(saved.value,value),"TRANSFER_OUTCOME_UNKNOWN");return saved};
 function get(actor,uploadId){assert(actors.includes(actor)&&id(uploadId));const k=key(actor,uploadId),d=store.get(k);if(d){const v=d.value;assert(d.id===k&&v.kind==="largeUpload"&&v.actor===actor&&v.uploadId===uploadId&&v.mediaId===mediaId(actor,uploadId)&&v.spec.rootId===rootId,"INTEGRITY_ERROR")}return d}
 function saveStatus(d,z){const v=d.value;assert(z.offset>=0&&z.offset<=v.size&&(!z.complete||z.offset===v.size),"TRANSFER_OUTCOME_UNKNOWN");return write(d,{...v,offset:z.offset,raw:z.complete?z.raw:null,touched:now()})}
 function ensureSession(d){
  const v=d.value;if(v.raw||v.session)return d;
  // Reserved ID was committed before contacting Drive. A lost initiation
  // response can create an orphan session, but never a second file ID.
  const existing=transfer.completed(v.spec);if(existing)return saveStatus(d,{offset:v.size,complete:true,raw:existing});
  return write(d,{...v,session:transfer.start(v.spec,v.direct===true?directOrigin:null),touched:now()});
 }
 function current(d){
  let v=d.value;if(v.raw)return d;
  d=ensureSession(d);v=d.value;if(v.raw)return d;
  let z;try{z=transfer.status(v.spec,v.session)}catch(e){if(e.message!=="UPLOAD_SESSION_EXPIRED")throw e;const existing=transfer.completed(v.spec);if(existing)return saveStatus(d,{offset:v.size,complete:true,raw:existing});d=write(d,{...v,session:null,offset:0,touched:now()});return ensureSession(d)}
  return z.offset===v.offset&&!z.complete?d:saveStatus(d,z)
 }
 function view(d){const v=d.value;return {id:v.mediaId,offset:v.offset,size:v.size,chunkBytes,complete:!!v.raw,attached:v.adopted===true,...(directUploads&&v.direct===true&&!v.raw&&v.session?{sessionUrl:v.session}:{})}}
 function begin(actor,p){
  assert((exact(p,["uploadId","name","mime","size","sha256"])||directUploads&&exact(p,["uploadId","name","mime","size","sha256","direct"])&&p.direct===true)&&id(p.uploadId)&&Object.hasOwn(types,p.mime)&&typeof p.name==="string"&&p.name.length>0&&p.name.length<=180&&!/[\x00-\x1f\x7f\\/:*?"<>|]/.test(p.name)&&Number.isSafeInteger(p.size)&&p.size>0&&sha(p.sha256));
  const mid=mediaId(actor,p.uploadId);if(committed(mid))return no("ALREADY_COMMITTED");
  let d=get(actor,p.uploadId);if(d){const v=d.value;assert(v.name===p.name&&v.mime===p.mime&&v.size===p.size&&v.sha256===p.sha256&&(v.direct===true)===(p.direct===true),"OPERATION_MISMATCH");return ok(view(current(d)))}
  const fileId=transfer.reserve(),spec={fileId,rootId,name:"p03l-raw-"+fileId+"."+types[p.mime],mime:p.mime,size:p.size,sha256:p.sha256};
  d=write({id:key(actor,p.uploadId),version:null},{kind:"largeUpload",actor,mediaId:mid,...p,spec,session:null,offset:0,raw:null,adopted:false,touched:now()});
  return ok(view(ensureSession(d)))
 }
 function handle(actor,action,p){
  try{
   assert(actors.includes(actor),"FORBIDDEN");checkPrivate(rootId);
   if(action==="media.large.begin")return begin(actor,p);
   const isChunk=action==="media.large.chunk";
   assert(exact(p,isChunk?["uploadId","offset","base64"]:["uploadId"])&&id(p.uploadId));let d=get(actor,p.uploadId);if(!d)return no("NOT_FOUND");let v=d.value;
   if(committed(v.mediaId))return no("ALREADY_COMMITTED");
   if(action==="media.large.status")return ok(view(current(d)));
   if(isChunk){
    if(v.direct===true)return no("DIRECT_UPLOAD_REQUIRED");
    assert(Number.isSafeInteger(p.offset)&&p.offset>=0&&p.offset<v.size&&typeof p.base64==="string"&&p.base64.length<=4*Math.ceil(chunkBytes/3)&&/^[A-Za-z0-9+/]*={0,2}$/.test(p.base64));const bytes=decode(p.base64);
    assert(bytes instanceof Uint8Array&&bytes.length===Math.min(chunkBytes,v.size-p.offset));
    // Confirm provider state on unexpected offsets only. No polling or
    // rehashing all previous data on an ordinary successful chunk.
    if(!v.session||p.offset!==v.offset)d=current(d);v=d.value;
    if(v.raw||p.offset!==v.offset)return ok(view(d));
    const z=transfer.chunk(v.spec,v.session,p.offset,bytes);return ok(view(saveStatus(d,z)))
   }
   if(action==="media.large.finish"){
    if(!v.raw)d=current(d);v=d.value;if(!v.raw)return no("UPLOAD_INCOMPLETE");
    const raw=transfer.completed(v.spec);assert(raw&&same(raw,v.raw),"ORIGINAL_INTEGRITY");
    checkPrivate(rootId,raw,publicMeta(v));assert(verifyType(raw,publicMeta(v))===true,"MEDIA_TYPE");
    // The staging adopter must be idempotent and verify the original through
    // the same private Drive port. On replay, never allocate another original.
    adopt({...publicMeta(v),actor,raw,touched:now()});
    if(!v.adopted)d=write(d,{...v,adopted:true,touched:now()});
    return ok(publicMeta(d.value))
   }
   return no("NOT_IMPLEMENTED")
  }catch(e){const code=e?.message;return no(typeof code==="string"&&/^[A-Z_]{3,60}$/.test(code)?code:"MAINTENANCE")}
 }
 return {handle,chunkBytes,directUploads}
}
export {createLargeMediaController};
