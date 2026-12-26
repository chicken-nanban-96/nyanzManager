import {hashBlob} from "./incremental-sha256.mjs";
// File.slice only; no full file is buffered or base64-encoded. The caller
// supplies a validated MIME and an upload ID stable across retry.
const no=code=>({ok:false,code}),unit=2*1024*1024,fastUnit=4*1024*1024;
function encode(bytes){let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s)}
async function uploadLargeMedia(file,{call,uploadId,mime,name,progress=()=>{},cancelled=()=>false,knownHash=null}){
 if(!file||!Number.isSafeInteger(file.size)||file.size<1||typeof file.slice!=="function"||typeof call!=="function")return no("INVALID_FILE");
 try{
  const sha256=knownHash??await hashBlob(file,{progress:(n,total)=>progress({phase:"hash",n,total}),cancelled});
  if(cancelled())return no("CANCELLED");
  const p={uploadId,name,mime,size:file.size,sha256};
  const invoke=async(action,payload)=>{try{return await call(action,payload)}catch{return no("OUTCOME_UNKNOWN")}};
  const status=()=>invoke("media.large.status",{uploadId});
  const transient=z=>["OUTCOME_UNKNOWN","TRANSFER_OUTCOME_UNKNOWN","BUSY","UPLOAD_SESSION_EXPIRED"].includes(z?.code);
  const begin=async()=>{const r=await invoke("media.large.begin",{...p,preferredChunkBytes:fastUnit});return r.code==="VALIDATION_ERROR"?invoke("media.large.begin",p):r};
  let z=await begin();if(!z.ok&&transient(z)){z=await status();if(z.code==="NOT_FOUND")z=await begin()}
  if(!z.ok)return z;
  const check=v=>v&&v.size===file.size&&[unit,fastUnit].includes(v.chunkBytes)&&Number.isSafeInteger(v.offset)&&v.offset>=0&&v.offset<=file.size&&v.complete===(v.offset===file.size);
  let stalls=0;
  while(true){
   if(cancelled())return no("CANCELLED");if(!check(z.data))return no("INVALID_RESPONSE");
   let off=z.data.offset;progress({phase:"upload",n:off,total:file.size});if(z.data.complete)break;
   const end=Math.min(file.size,off+z.data.chunkBytes),bytes=new Uint8Array(await file.slice(off,end).arrayBuffer());if(bytes.length!==end-off)return no("READ_FAILED");if(cancelled())return no("CANCELLED");
   z=await invoke("media.large.chunk",{uploadId,offset:off,base64:encode(bytes)});
   if(!z.ok&&transient(z))z=await status();if(!z.ok)return z;if(!check(z.data))return no("INVALID_RESPONSE");
   if(z.data.offset<=off){if(++stalls>=3)return no("TRANSFER_STALLED")}else stalls=0;
  }
  if(cancelled())return no("CANCELLED");
  z=await invoke("media.large.finish",{uploadId});if(!z.ok&&transient(z))z=await invoke("media.large.finish",{uploadId});
  if(!z.ok)return z;const m=z.data;if(!m||typeof m.id!=="string"||m.size!==file.size||m.name!==name||m.mime!==mime||m.sha256!==sha256)return no("INVALID_RESPONSE");return z
 }catch(e){return no(e?.message==="CANCELLED"?"CANCELLED":"READ_FAILED")}
}
export {uploadLargeMedia};
