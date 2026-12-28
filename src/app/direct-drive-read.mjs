// Browser-owned read-only Drive authorization, explicitly requested by user.
// No server/owner credential or durable token/original storage.
import {createIncrementalSHA256} from "./incremental-sha256.mjs";
const SCOPE="https://www.googleapis.com/auth/drive.readonly",no=code=>({ok:false,code}),ok=data=>({ok:true,code:"OK",data});
function createDirectDriveReader({clientId,fetcher=globalThis.fetch?.bind(globalThis),sdk=()=>globalThis.google?.accounts?.oauth2,document=globalThis.document,now=()=>Date.now(),authTimeout=120000,sessionGrant=null}={}){
 let credential=null,epoch=0,partial=null,loading=false,loadingFailed=false,authorizing=false,forceSelect=false;
 const validId=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,200}$/.test(x),digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
 const authorized=()=>!!credential&&credential.until>now()+15000;
 function prepare(){
  if(sessionGrant)return;
  if(sdk()?.initTokenClient||loading||!document?.head)return;
  loading=true;loadingFailed=false;const s=document.createElement("script");s.src="https://accounts.google.com/gsi/client";s.async=true;s.referrerPolicy="strict-origin-when-cross-origin";
  s.onload=()=>{loading=false;loadingFailed=!sdk()?.initTokenClient};s.onerror=()=>{loading=false;loadingFailed=true;s.remove()};document.head.append(s);
 }
 function authorize(){
  if(authorized())return Promise.resolve(ok(null));
  const api=sdk();if(!api?.initTokenClient){prepare();return Promise.resolve(no(loadingFailed?"DIRECT_AUTH_LOAD_FAILED":"DIRECT_AUTH_LOADING"))}
  if(authorizing)return Promise.resolve(no("BUSY"));
  const e=epoch;authorizing=true;
  return new Promise(resolve=>{
   let done=false,timer;
   const finish=r=>{if(done)return;done=true;clearTimeout(timer);if(e===epoch)authorizing=false;resolve(e===epoch?r:no("CANCELLED"))};
   timer=setTimeout(()=>finish(no("DIRECT_AUTH_TIMEOUT")),authTimeout);
   try{
    const client=api.initTokenClient({client_id:clientId,scope:SCOPE,include_granted_scopes:false,callback:r=>{
     if(done||e!==epoch)return finish(no("CANCELLED"));
     const seconds=Number(r?.expires_in);
     if(r?.error||typeof r?.access_token!=="string"||!r.access_token||!String(r.scope||"").split(/\s+/).includes(SCOPE)||!Number.isFinite(seconds)||seconds<30)return finish(no("DIRECT_AUTH_DENIED"));
     credential={token:r.access_token,until:now()+seconds*1000};finish(ok(null))
    },error_callback:()=>finish(no("DIRECT_AUTH_DENIED"))});
    client.requestAccessToken({prompt:forceSelect?"select_account":""});forceSelect=false;
   }catch{finish(no("DIRECT_AUTH_FAILED"))}
  })
 }
 async function authorizeSession(signal){
  if(authorized())return ok(null);if(!sessionGrant)return no("DIRECT_AUTH_REQUIRED");const e=epoch;
  let r;try{r=await sessionGrant(signal)}catch{return no("DIRECT_AUTH_UNAVAILABLE")}
  if(e!==epoch||signal?.aborted)return no("CANCELLED");if(!r?.ok)return r?.code==="NOT_IMPLEMENTED"?no("DIRECT_LOGIN_REQUIRED"):r??no("DIRECT_AUTH_UNAVAILABLE");
  const v=r.data;if(typeof v?.accessToken!=="string"||!v.accessToken||v.accessToken.length>4096||!Number.isSafeInteger(v.expiresAt)||v.expiresAt*1000<=now()+15000)return no("DIRECT_AUTH_UNAVAILABLE");
  credential={token:v.accessToken,until:v.expiresAt*1000};return ok(null);
 }
 function clear(){epoch++;credential=null;partial=null;authorizing=false;forceSelect=false}
 function resetAuthorization(){clear();forceSelect=true}
 function forget(id){if(partial?.mediaId===id)partial=null}
 async function read(driveId,meta,{signal,progress=()=>{}}={}){
  if(!validId(driveId)||!Number.isSafeInteger(meta?.size)||meta.size<1||!digest(meta.sha256)||typeof meta.mime!=="string")return no("INVALID_MEDIA");
  if(!authorized())return no("DIRECT_AUTH_REQUIRED");const e=epoch,cancelled=()=>signal?.aborted||epoch!==e;
  if(cancelled())return no("CANCELLED");
  if(partial&&(partial.driveId!==driveId||partial.size!==meta.size||partial.sha256!==meta.sha256))partial=null;
  const saved=partial;partial=null;
  const hash=saved?.hash??createIncrementalSHA256(),parts=saved?.parts??[];let offset=saved?.offset??0,last=0,reader=null,finished=false;
  const checkpoint=()=>{if(offset>0&&offset<meta.size&&epoch===e)partial={driveId,mediaId:meta.id,size:meta.size,sha256:meta.sha256,hash,parts,offset}};
  const accept=b=>{if(!(b instanceof Uint8Array)||offset+b.length>meta.size)throw Error("INTEGRITY_ERROR");hash.update(b);parts.push(new Blob([b]));offset+=b.length;if(offset===meta.size||now()-last>=100){last=now();progress({n:offset,total:meta.size})}};
  try{
   progress({n:offset,total:meta.size});const from=offset,headers={Authorization:"Bearer "+credential.token,...(from?{Range:"bytes="+from+"-"}:{})};
   const r=await fetcher("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(driveId)+"?alt=media",{method:"GET",headers,signal,credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"});
   if(cancelled()){checkpoint();return no("CANCELLED")}
   if(r.status===401){credential=null;checkpoint();return no("DIRECT_AUTH_REQUIRED")}
   if(r.status===403||r.status===404)return no("DIRECT_ACCESS_DENIED");
   if(r.status===429||r.status>=500){checkpoint();return no("DIRECT_NETWORK")}
   if(from&&r.status!==206){try{await r.body?.cancel()}catch{}return no("DIRECT_RANGE_UNAVAILABLE")}
   if(!from&&r.status!==200)return no("DIRECT_NETWORK");
   const cr=r.headers?.get?.("content-range");if(from&&cr&&cr!=="bytes "+from+"-"+(meta.size-1)+"/"+meta.size)return no("INTEGRITY_ERROR");
   if(r.body?.getReader){reader=r.body.getReader();for(;;){const q=await reader.read();if(cancelled()){checkpoint();return no("CANCELLED")}if(q.done)break;if(q.value?.length)accept(q.value)}}
   else{const blob=await r.blob();for(let i=0;i<blob.size;i+=1024*1024){if(cancelled()){checkpoint();return no("CANCELLED")}accept(new Uint8Array(await blob.slice(i,i+1024*1024).arrayBuffer()))}}
   if(cancelled())return no("CANCELLED");
   if(offset!==meta.size){checkpoint();return no("DIRECT_NETWORK")}
   if(hash.digest()!==meta.sha256)return no("INTEGRITY_ERROR");
   const blob=new Blob(parts,{type:meta.mime});parts.length=0;if(blob.size!==meta.size)return no("INTEGRITY_ERROR");finished=true;return ok(blob)
  }catch(err){if(err?.message!=="INTEGRITY_ERROR")checkpoint();return no(cancelled()?"CANCELLED":err?.message==="INTEGRITY_ERROR"?"INTEGRITY_ERROR":"DIRECT_NETWORK")}
  finally{if(reader){if(!finished)try{await reader.cancel()}catch{}try{reader.releaseLock()}catch{}}}
 }
 return {prepare,authorize,authorizeSession,sessionManaged:!!sessionGrant,authorized,read,clear,resetAuthorization,forget};
}
export {createDirectDriveReader,SCOPE};
