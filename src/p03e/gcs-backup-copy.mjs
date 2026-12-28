// Bounded cross-provider copy. Destination checksum is checked by the
// destination adapter, source is a generation-pinned verified GCS object.
const fail=c=>{throw Error(c)},check=(v,c="GCS_BACKUP_INTEGRITY")=>{if(!v)fail(c)};
function createGcsBackupCopy({gcs,drive,readState,writeState,reserve,hash,chunkSize=8*1024*1024}){
 check(gcs&&drive&&[readState,writeState,reserve,hash].every(f=>typeof f==="function")&&Number.isSafeInteger(chunkSize)&&chunkSize>0&&chunkSize<=8*1024*1024&&chunkSize%(256*1024)===0,"GCS_CONFIG");
 function step({source,object,targetRoot,name,meta}){
  check(source.key===object.key&&source.size===meta.size&&source.sha256===meta.sha256&&object.bytes===meta.size&&object.sha256===meta.sha256&&/^\d+$/.test(object.generation));
  const k=hash(JSON.stringify([source.key,object.generation,targetRoot,name,meta.sha256])),old=readState(k);
  let state=old;
  if(!state){state={fileId:drive.reserve(),session:null,offset:0};writeState(k,state)}
  const spec={fileId:state.fileId,rootId:targetRoot,name,mime:meta.mime,size:meta.size,sha256:meta.sha256};
  let done=drive.completed(spec);
  if(done)return {complete:true,raw:done};
  if(!state.session){state={...state,session:drive.start(spec),offset:0};writeState(k,state)}
  let status;try{status=drive.status(spec,state.session)}catch(e){if(e.message!=="UPLOAD_SESSION_EXPIRED")throw e;writeState(k,{...state,session:null,offset:0});return {complete:false,offset:0}}
  if(status.complete)return {complete:true,raw:status.raw};
  const offset=status.offset;check(Number.isSafeInteger(offset)&&offset>=0&&offset<meta.size);
  const length=Math.min(chunkSize,meta.size-offset);reserve(length);
  const b=gcs.range(source,object,offset,length);check(b instanceof Uint8Array&&b.length===length);
  const z=drive.chunk(spec,state.session,offset,b);check(z.offset>offset&&z.offset<=offset+length,"GCS_TRANSFER_STALLED");
  if(z.complete){done=drive.completed(spec);check(done&&done.key===spec.fileId&&done.bytes===meta.size&&done.sha256===meta.sha256);writeState(k,{...state,session:null,offset:meta.size});return {complete:true,raw:done}}
  writeState(k,{...state,offset:z.offset});return {complete:false,offset:z.offset}
 }
 return {step}
}
export {createGcsBackupCopy};
