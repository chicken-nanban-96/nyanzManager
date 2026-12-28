// Candidate direct-upload state machine. All calls are authenticated by the
// existing gateway; the browser receives a file-specific upload URI only.
// Completion is bounded and resumable, with SHA verified independently.
import {verifyStep,objectMatches} from "./gcs-verified-original.mjs";
const fail=c=>{throw Error(c)},check=(x,c="VALIDATION_ERROR")=>{if(!x)fail(c)},same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code}),id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,70}$/.test(x),sha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const types={"image/png":"png","image/jpeg":"jpg","image/gif":"gif","image/heic":"heic","image/heif":"heif","image/avif":"avif","application/pdf":"pdf","video/mp4":"mp4","video/quicktime":"mov","audio/mp4":"m4a"};
function createGcsUploadController({store,gcs,port,hash,reserve,committed,adopt,detectMedia,decode=null,now=()=>Date.now(),maxFile=1024**3}){
 check(store&&gcs&&port&&[hash,reserve,committed,adopt,detectMedia,now].every(x=>typeof x==="function"),"GCS_CONFIG");
 const exact=(p,k)=>p&&typeof p==="object"&&!Array.isArray(p)&&Object.keys(p).length===k.length&&k.every(x=>Object.hasOwn(p,x));
 const mid=(a,u)=>"local-"+a+"-"+u,key=(a,u)=>"gcs-upload-"+a+"-"+u;
 const meta=v=>({id:v.mediaId,name:v.name,mime:v.mime,ext:types[v.mime],size:v.size,sha256:v.sha256});
 const write=(d,v)=>{try{store.commit([{id:d.id,version:d.version,value:v}])}catch(e){const z=store.get(d.id);if(!z||!same(z.value,v))throw e}const r=store.get(d.id);check(r&&same(r.value,v),"GCS_OUTCOME_UNKNOWN");return r};
 const view=v=>({id:v.mediaId,size:v.size,offset:v.object?v.size:0,chunkBytes:2*1024*1024,complete:!!v.object,attached:v.adopted===true,...(!v.object&&v.session&&v.direct===true?{sessionUrl:v.session}:{}),...(v.verification?{verifiedBytes:v.verification.offset}:{})});
 function refresh(d){
  const v=d.value;if(v.object)return d;
  const existing=gcs.completed(v.spec);if(existing)return write(d,{...v,object:existing,session:null});
  if(!v.session)return write(d,{...v,session:gcs.start(v.spec,v.direct===true?"https://chicken-nanban-96.github.io":null)});
  let z;try{z=gcs.status(v.spec,v.session)}catch(e){if(e.message!=="GCS_SESSION_EXPIRED")throw e;return write(d,{...v,session:null})}
  if(z.complete)return write(d,{...v,object:z.object,session:null});
  if(z.offset!==v.offset)return write(d,{...v,offset:z.offset});return d
 }
 function currentView(v){const x=view(v);if(!v.object)x.offset=v.offset??0;return x}
 function handle(actor,action,p){
  try{
   check(["fixture-admin","fixture-member"].includes(actor),"FORBIDDEN");
   check(id(p?.uploadId));
   const k=key(actor,p.uploadId),mediaId=mid(actor,p.uploadId);if(committed(mediaId))return no("ALREADY_COMMITTED");
   let d=store.get(k);
   if(d)check(d.value?.kind==="gcsUpload"&&d.value.actor===actor&&d.value.mediaId===mediaId,"GCS_INTEGRITY");
   if(action==="media.large.begin"){
    check((exact(p,["uploadId","name","mime","size","sha256","direct"])&&p.direct===true||typeof decode==="function"&&exact(p,["uploadId","name","mime","size","sha256"]))&&Object.hasOwn(types,p.mime)&&typeof p.name==="string"&&p.name.length>0&&p.name.length<=180&&!/[\x00-\x1f\x7f\\/:*?"<>|]/.test(p.name)&&Number.isSafeInteger(p.size)&&p.size>0&&p.size<=maxFile&&sha(p.sha256));
    if(d){const v=d.value;check(v.name===p.name&&v.mime===p.mime&&v.size===p.size&&v.sha256===p.sha256&&(v.direct===true)===(p.direct===true),"OPERATION_MISMATCH")}
    else{
     const spec={key:"gcs-"+hash(JSON.stringify(["new",mediaId,p.sha256])),size:p.size,mime:p.mime,sha256:p.sha256};
     // Reserve before allocating any upload session, including abandoned files.
     reserve("store",p.size);
     d=write({id:k,version:null},{kind:"gcsUpload",actor,mediaId,...p,spec,offset:0,session:null,object:null,verification:null,adopted:false,touched:now()})
    }
    d=refresh(d);if(!d.value.object&&!d.value.session)d=refresh(d);
    return ok(currentView(d.value))
   }
   if(action==="media.large.chunk"){
    check(exact(p,["uploadId","offset","base64"])&&typeof decode==="function"&&Number.isSafeInteger(p.offset)&&p.offset>=0&&typeof p.base64==="string"&&p.base64.length<=4*Math.ceil(2*1024*1024/3)&&/^[A-Za-z0-9+/]*={0,2}$/.test(p.base64));if(!d)return no("NOT_FOUND");
    let v=d.value;check(v.direct!==true,"DIRECT_UPLOAD_REQUIRED");check(p.offset<v.size);
    const b=decode(p.base64);check(b instanceof Uint8Array&&b.length===Math.min(2*1024*1024,v.size-p.offset));
    d=refresh(d);v=d.value;if(v.object||v.offset!==p.offset)return ok(currentView(v));
    if(!v.session){d=refresh(d);v=d.value;if(v.object||v.offset!==p.offset)return ok(currentView(v))}
    const z=gcs.chunk(v.spec,v.session,p.offset,b);check(z.offset>p.offset&&z.offset<=p.offset+b.length,"GCS_TRANSFER_STALLED");
    d=write(d,{...v,offset:z.offset,...(z.complete?{object:z.object,session:null}:{})});
    return ok(currentView(d.value))
   }
   check(exact(p,["uploadId"]));if(!d)return no("NOT_FOUND");
   if(action==="media.large.status"){d=refresh(d);if(!d.value.object&&!d.value.session)d=refresh(d);return ok(currentView(d.value))}
   if(action!=="media.large.finish")return no("DIRECT_UPLOAD_REQUIRED");
   d=refresh(d);let v=d.value;if(!v.object)return no("UPLOAD_INCOMPLETE");
   check(objectMatches(v.spec,v.object));
   if(!v.verification?.complete){
    const proof=verifyStep(v.spec,v.object,v.verification,{gcs,reserve:n=>reserve("verify",n)});
    d=write(d,{...v,verification:proof});v=d.value;
    if(!proof.complete)return {ok:false,code:"GCS_VERIFY_PENDING",data:{verifiedBytes:proof.offset,size:v.size}};
   }
   const m=meta(v);
   if(!v.adopted){
    // Decode only bounded head/tail samples once after SHA verification.
    const n=Math.min(m.size,256*1024),tail=Math.min(2,m.size-n);
    reserve("verify",n+tail);
    const b=new Uint8Array(n+tail);b.set(gcs.range(v.spec,v.object,0,n));if(tail)b.set(gcs.range(v.spec,v.object,m.size-tail,tail),n);
    const t=detectMedia(b,m.mime);check(t?.mime===m.mime&&t.ext===m.ext,"MEDIA_TYPE");
    const raw=port.remember(m,v.spec,v.object,v.verification);
    adopt({...m,actor,raw,touched:now()});write(d,{...v,adopted:true});
   }
   return ok(m)
  }catch(e){return no(typeof e?.message==="string"&&/^[A-Z_]{3,60}$/.test(e.message)?e.message:"MAINTENANCE")}
 }
 return {handle,chunkBytes:2*1024*1024,directUploads:true}
}
export {createGcsUploadController};
