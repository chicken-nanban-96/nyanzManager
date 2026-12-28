import {hashBlob} from "./incremental-sha256.mjs";
// File.slice only; no full file is buffered or base64-encoded. The caller
// supplies a validated MIME and an upload ID stable across retry.
const no=code=>({ok:false,code}),unit=2*1024*1024;
function encode(bytes){let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s)}
// A single-file resumable URI is a credential. Keep it in memory only.
// Never send the app session token or an OAuth token to this endpoint.
function validSessionUrl(s){try{const u=new URL(s);return typeof s==="string"&&s.length<=4096&&!u.username&&!u.password&&!u.hash&&!!u.searchParams.get("upload_id")&&(["https://www.googleapis.com","https://upload.googleapis.com"].includes(u.origin)&&u.pathname==="/upload/drive/v3/files"||u.origin==="https://storage.googleapis.com"&&/^\/upload\/storage\/v1\/b\/[a-z0-9][a-z0-9-]{1,61}[a-z0-9]\/o$/.test(u.pathname))}catch{return false}}
function sendToDrive(url,file,{offset,mime,progress,cancelled}){
 return new Promise(resolve=>{
  if(!validSessionUrl(url)||cancelled()){resolve(0);return}
  let xhr;try{
   xhr=new XMLHttpRequest();xhr.open("PUT",url);xhr.withCredentials=false;
   xhr.setRequestHeader("Content-Type",mime);
   if(offset>0||new URL(url).origin==="https://storage.googleapis.com")xhr.setRequestHeader("Content-Range","bytes "+offset+"-"+(file.size-1)+"/"+file.size);
   xhr.upload.onprogress=e=>{if(cancelled()){xhr.abort();return}progress(Math.min(file.size,offset+e.loaded))};
   xhr.onload=()=>resolve(xhr.status);xhr.onerror=xhr.onabort=xhr.ontimeout=()=>resolve(0);
   // Let the browser stream the original File; no Base64 or whole-file buffer.
   xhr.send(offset===0?file:file.slice(offset,file.size,mime));
  }catch{resolve(0)}
 })
}
async function finishVerification(final,file,{invoke,uploadId,progress,cancelled}){
 let verified=0;
 for(let i=0;i<Math.ceil(file.size/(8*1024*1024))+2;i++){
  if(cancelled())return no("CANCELLED");const n=final.data?.verifiedBytes;
  if(!Number.isSafeInteger(n)||n<=verified||n>=file.size||final.data?.size!==file.size)return no("INVALID_RESPONSE");
  verified=n;progress({phase:"verify",n,total:file.size});final=await invoke("media.large.finish",{uploadId});
  if(final.ok||final.code!=="GCS_VERIFY_PENDING")return final;
 }
 return no("GCS_VERIFY_STALLED")
}
async function directTransfer(file,{invoke,status,initial,mime,progress,cancelled,sendDirect}){
 let z=initial;
 for(let attempt=0;attempt<3;attempt++){
  if(cancelled())return no("CANCELLED");if(!z.ok)return z;
  const d=z.data;if(!d||d.size!==file.size||!Number.isSafeInteger(d.offset)||d.offset<0||d.offset>file.size||d.complete!==(d.offset===file.size))return no("INVALID_RESPONSE");
  if(!d.complete){
   if(!validSessionUrl(d.sessionUrl))return no("DIRECT_UPLOAD_UNAVAILABLE");
   progress({phase:"upload",n:d.offset,total:file.size});
   const http=await sendDirect(d.sessionUrl,file,{offset:d.offset,mime,progress:n=>progress({phase:"upload",n,total:file.size}),cancelled});
   if(cancelled())return no("CANCELLED");
   if(![0,200,201,308,404,408,410,429].includes(http)&&!(http>=500&&http<=599))return no("DIRECT_UPLOAD_FAILED");
  }
  // The browser's HTTP response is not proof. Verify Drive's reserved file
  // identity, private root, checksum, type and size at the authenticated GAS.
  let final=await invoke("media.large.finish",{uploadId:initial.uploadId});
  if(final.ok)return final;
  if(final.code==="GCS_VERIFY_PENDING")return finishVerification(final,file,{invoke,uploadId:initial.uploadId,progress,cancelled});
  if(!["UPLOAD_INCOMPLETE","OUTCOME_UNKNOWN","TRANSFER_OUTCOME_UNKNOWN","BUSY","UPLOAD_SESSION_EXPIRED"].includes(final.code))return final;
  z=await status();
 }
 return no("DIRECT_UPLOAD_FAILED");
}
async function uploadLargeMedia(file,{call,uploadId,mime,name,progress=()=>{},cancelled=()=>false,knownHash=null,direct=false,sendDirect=sendToDrive}){
 if(!file||!Number.isSafeInteger(file.size)||file.size<1||typeof file.slice!=="function"||typeof call!=="function")return no("INVALID_FILE");
 try{
  const sha256=knownHash??await hashBlob(file,{progress:(n,total)=>progress({phase:"hash",n,total}),cancelled});
  if(cancelled())return no("CANCELLED");
  const p={uploadId,name,mime,size:file.size,sha256,...(direct?{direct:true}:{})};
  const invoke=async(action,payload)=>{try{return await call(action,payload)}catch{return no("OUTCOME_UNKNOWN")}};
  const status=()=>invoke("media.large.status",{uploadId});
  const transient=z=>["OUTCOME_UNKNOWN","TRANSFER_OUTCOME_UNKNOWN","BUSY","UPLOAD_SESSION_EXPIRED"].includes(z?.code);
  let z=await invoke("media.large.begin",p);if(!z.ok&&transient(z)){z=await status();if(z.code==="NOT_FOUND")z=await invoke("media.large.begin",p)}
  if(!z.ok)return z;
  if(direct){const final=await directTransfer(file,{invoke,status,initial:{...z,uploadId},mime,progress,cancelled,sendDirect});if(!final.ok)return final;const m=final.data;if(!m||typeof m.id!=="string"||m.size!==file.size||m.name!==name||m.mime!==mime||m.sha256!==sha256)return no("INVALID_RESPONSE");return final}
  const check=v=>v&&v.size===file.size&&v.chunkBytes===unit&&Number.isSafeInteger(v.offset)&&v.offset>=0&&v.offset<=file.size&&v.complete===(v.offset===file.size);
  let stalls=0;
  while(true){
   if(cancelled())return no("CANCELLED");if(!check(z.data))return no("INVALID_RESPONSE");
   let off=z.data.offset;progress({phase:"upload",n:off,total:file.size});if(z.data.complete)break;
   const end=Math.min(file.size,off+unit),bytes=new Uint8Array(await file.slice(off,end).arrayBuffer());if(bytes.length!==end-off)return no("READ_FAILED");if(cancelled())return no("CANCELLED");
   z=await invoke("media.large.chunk",{uploadId,offset:off,base64:encode(bytes)});
   if(!z.ok&&transient(z))z=await status();if(!z.ok)return z;if(!check(z.data))return no("INVALID_RESPONSE");
   if(z.data.offset<=off){if(++stalls>=3)return no("TRANSFER_STALLED")}else stalls=0;
  }
  if(cancelled())return no("CANCELLED");
  z=await invoke("media.large.finish",{uploadId});if(!z.ok&&transient(z))z=await invoke("media.large.finish",{uploadId});
  if(z.code==="GCS_VERIFY_PENDING")z=await finishVerification(z,file,{invoke,uploadId,progress,cancelled});if(!z.ok)return z;const m=z.data;if(!m||typeof m.id!=="string"||m.size!==file.size||m.name!==name||m.mime!==mime||m.sha256!==sha256)return no("INVALID_RESPONSE");return z
 }catch(e){return no(e?.message==="CANCELLED"?"CANCELLED":"READ_FAILED")}
}
export {uploadLargeMedia,sendToDrive};
