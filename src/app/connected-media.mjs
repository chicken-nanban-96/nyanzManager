import {detectMedia} from "./media.mjs";
import {signedOriginal} from "./gcs-signed-media.mjs";
import {uploadLargeMedia} from "./large-media-client.mjs";
import {createIncrementalSHA256} from "./incremental-sha256.mjs";
const no=code=>({ok:false,code}),legacyMax=12*1024*1024,hardMax=24*1024*1024,chunk=65536,smallImageLimit=1024*1024;
const smallImage=m=>m?.mime?.startsWith("image/")&&m.size<=smallImageLimit;
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
const toBase64=b=>{if(typeof b.toBase64==="function")return b.toBase64();const parts=[];for(let i=0;i<b.length;i+=32768)parts.push(String.fromCharCode(...b.subarray(i,i+32768)));return btoa(parts.join(""))};
const fromBase64=s=>{if(typeof Uint8Array.fromBase64==="function")return Uint8Array.fromBase64(s);const raw=atob(s),b=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)b[i]=raw.charCodeAt(i);return b};
// The native image decoder is optional on iOS. Use the ordinary image
// element as a fallback, without changing or compressing the original.
async function resizeImage(bytes,mime){
 if(typeof document==="undefined")return null;
 const blob=bytes instanceof Blob?bytes:new Blob([bytes],{type:mime});
 let image=null,url=null;
 try{
  if(typeof createImageBitmap==="function")try{image=await createImageBitmap(blob)}catch{}
  if(!image&&typeof Image==="function"){
   url=URL.createObjectURL(blob);const el=new Image();
   await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error("IMAGE_TIMEOUT")),10000);el.onload=()=>{clearTimeout(timer);resolve()};el.onerror=()=>{clearTimeout(timer);reject(Error("IMAGE_DECODE"))};el.src=url});
   image=el;
  }
  const width=image?.naturalWidth||image?.width,height=image?.naturalHeight||image?.height;
  if(!width||!height||width*height>40000000)return null;
  const scale=Math.min(1,640/Math.max(width,height)),canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
  const ctx=canvas.getContext("2d");if(!ctx)return null;ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
  for(const quality of [0.85,0.7,0.5,0.3]){const b=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",quality));if(b&&b.size<=48*1024)return new Uint8Array(await b.arrayBuffer())}
  return null
 }catch{return null}finally{image?.close?.();if(url)URL.revokeObjectURL(url)}
}
// Decode only one frame of the already-local video; no original download,
// playback, or re-encoding of the video. iOS may require an explicit seek.
async function resizeVideo(source,mime){
 if(typeof document==="undefined"||typeof URL?.createObjectURL!=="function")return null;
 const owned=typeof source!=="string",url=owned?URL.createObjectURL(source instanceof Blob?source:new Blob([source],{type:mime})):source;
 const v=document.createElement("video");v.muted=true;v.playsInline=true;v.preload="auto";if(/^https:\/\/storage\.googleapis\.com\//.test(url)){v.crossOrigin="anonymous";v.preload="metadata"}
 try{
  const ready=await new Promise(resolve=>{
   let timer,done=false,seeked=false;
   const finish=ok=>{if(done)return;done=true;clearTimeout(timer);for(const k of ["loadeddata","canplay","seeked","loadedmetadata","error"])v.removeEventListener(k,onEvent);resolve(ok)};
   const onEvent=e=>{if(e.type==="error"){finish(false);return}if(v.readyState>=2&&v.videoWidth&&v.videoHeight){finish(true);return}
    if(e.type==="loadedmetadata"&&!seeked&&Number.isFinite(v.duration)&&v.duration>0){seeked=true;try{v.currentTime=Math.min(0.15,v.duration/2)}catch{}}};
   for(const k of ["loadeddata","canplay","seeked","loadedmetadata","error"])v.addEventListener(k,onEvent);
   timer=setTimeout(()=>finish(false),5000);v.src=url;try{v.load()}catch{finish(false)}
  });
  const w=v.videoWidth,h=v.videoHeight;if(!ready||!w||!h)return null;
  const scale=Math.min(1,640/Math.max(w,h)),canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));const ctx=canvas.getContext("2d");if(!ctx)return null;ctx.drawImage(v,0,0,canvas.width,canvas.height);
  for(const quality of [0.85,0.7,0.5,0.3]){const b=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",quality));if(b&&b.size<=48*1024)return new Uint8Array(await b.arrayBuffer())}
  return null;
 }catch{return null}finally{try{v.pause();v.removeAttribute("src");v.load()}catch{}if(owned)URL.revokeObjectURL(url)}
}
function createConnectedMedia({run,previewRun=run,refreshLimits=null,sendDirect,signedLinks=false,retryDelay=ms=>new Promise(resolve=>setTimeout(resolve,ms)),makeThumbnail=resizeImage,makeVideoThumbnail=resizeVideo,uuid,makeURL=(b,mime)=>URL.createObjectURL(new Blob([b],{type:mime})),revokeURL=u=>URL.revokeObjectURL(u),cacheLimit=24*1024*1024}){
 const known=new Map(),cache=new Map(),urls=new Map(),signedUrls=new Map(),published=new Set(),thumbnails=new Map(),thumbBytes=new Map(),thumbSynced=new Set(),thumbAttempted=new Set(),missingPreviews=new Map(),openedThumbJobs=new Map(),openedThumbAttempted=new Set();let epoch=0,cachedBytes=0,max=legacyMax,sharedThumbs=true,nativeOriginals=false,largeUploads=false,directUploads=false,directView=false,batchPreview=false,rangeReadLimit=2*1024*1024,largeUrlId=null,partial=null;
 if(!Number.isSafeInteger(cacheLimit)||cacheLimit<legacyMax)throw Error("INVALID_CACHE_LIMIT");
 function configure(limits){const n=limits?.maxFile??legacyMax;const large=limits?.largeUploads===true;if(!Number.isSafeInteger(n)||n<1||(!large&&(n>hardMax||n>cacheLimit)))throw Error("INVALID_MEDIA_LIMIT");max=n;nativeOriginals=limits?.nativeOriginals===true;largeUploads=large;directUploads=large&&limits?.directUploads===true;directView=limits?.directView===true;batchPreview=limits?.batchPreview===true;rangeReadLimit=large&&[2,8,16,24].map(n=>n*1024*1024).includes(limits?.rangeReadLimit)?limits.rangeReadLimit:2*1024*1024;}
 function dropBytes(id){signedUrls.delete(id);const b=cache.get(id);if(b)cachedBytes-=b.length;if(urls.has(id))revokeURL(urls.get(id));urls.delete(id);cache.delete(id);if(largeUrlId===id)largeUrlId=null}
 function touch(id){const b=cache.get(id);if(b){cache.delete(id);cache.set(id,b)}return b}
 function dropThumbnail(id){if(thumbnails.has(id))revokeURL(thumbnails.get(id));thumbnails.delete(id);thumbBytes.delete(id);thumbSynced.delete(id);thumbAttempted.delete(id)}
 function clear(){epoch++;partial=null;missingPreviews.clear();openedThumbJobs.clear();openedThumbAttempted.clear();for(const id of thumbnails.keys())dropThumbnail(id);for(const u of urls.values())revokeURL(u);known.clear();cache.clear();urls.clear();signedUrls.clear();published.clear();cachedBytes=0;largeUrlId=null;thumbAttempted.clear();sharedThumbs=true}
 function evict(id){if(partial?.id===id)partial=null;missingPreviews.delete(id);openedThumbJobs.delete(id);openedThumbAttempted.delete(id);dropThumbnail(id);dropBytes(id);known.delete(id);published.delete(id)}
 function install(rows){for(const m of rows){known.set(m.id,m);published.add(m.id)}}
 function reconcile(rows){const visible=new Set(rows.map(m=>m.id));if(partial&&!rows.some(m=>m.id===partial.id&&m.size===partial.size&&m.sha256===partial.sha256))partial=null;for(const id of published)if(!visible.has(id))evict(id);install(rows)}
 function get(id){const m=known.get(id);return m?{...m}:null}
 function url(id){touch(id);const signed=signedUrls.get(id);if(signed){if(signed.expiresAt>Math.floor(Date.now()/1000)+10)return signed.url;signedUrls.delete(id)}return urls.get(id)||null}
 function signedUrl(id){return signedUrls.has(id)&&!!url(id)}
 function forgetSigned(id){signedUrls.delete(id)}
 function bytes(id){const b=touch(id);return b?new Uint8Array(b):null}
 function remember(m,b){if(!m||!Number.isSafeInteger(m.size)||m.size!==b.length||m.size<1||m.size>max)throw Error("INVALID_MEDIA");dropBytes(m.id);while(cachedBytes+b.length>cacheLimit&&cache.size)dropBytes(cache.keys().next().value);known.set(m.id,m);cache.set(m.id,b);cachedBytes+=b.length;urls.set(m.id,makeURL(b,m.mime))}
 // Keep the original as a File/Blob, not a second complete byte buffer.
 function rememberLarge(m,blob){if(largeUrlId!==null)dropBytes(largeUrlId);dropBytes(m.id);known.set(m.id,m);urls.set(m.id,makeURL(blob,m.mime));largeUrlId=m.id}
 async function largeType(file){const end=Math.min(file.size,256*1024),a=new Uint8Array(await file.slice(0,end).arrayBuffer()),tail=new Uint8Array(await file.slice(Math.max(end,file.size-2),file.size).arrayBuffer());const b=new Uint8Array(a.length+tail.length);b.set(a);b.set(tail,a.length);return detectMedia(b)}
 async function add(file,{imageOnly=false,stableUploadId=null,progress=()=>{}}={}){
  const e=epoch;
  if(!file||!Number.isSafeInteger(file.size)||file.size<0)return no("INVALID_FILE");
  if(file.size===0)return no("EMPTY_FILE");
  if(typeof file.arrayBuffer!=="function")return no("FILE_READ_UNSUPPORTED");
  // Capacity may have changed while a record was open. Re-read only the
  // server capability before rejecting a file, without replacing the form.
  if((file.size>max||file.size>hardMax&&!largeUploads)&&typeof refreshLimits==="function"){
   const z=await refreshLimits();if(e!==epoch)return no("CANCELLED");if(!z.ok)return {...z,detail:{fileBytes:file.size}};
   try{configure(z.data)}catch{return no("INVALID_MEDIA_LIMIT")}
  }
  if(file.size>max||file.size>hardMax&&!largeUploads)return {ok:false,code:"FILE_SIZE",detail:{fileBytes:file.size,maxFile:max,largeUploads}};
  const direct=directUploads&&stableUploadId===null;
  if(direct||largeUploads&&file.size>Math.min(hardMax,cacheLimit)){
   if(stableUploadId!==null&&!/^imp-[a-f0-9]{64}$/.test(stableUploadId))return no("INVALID_ID");
   let t;try{t=await largeType(file)}catch{return no("READ_FAILED")}
   if(e!==epoch)return no("CANCELLED");
   if(!t||imageOnly&&!t.mime.startsWith("image/")||file.type&&file.type!=="application/octet-stream"&&file.type!==t.mime&&!(t.mime==="image/heic"&&file.type==="image/heif")&&!(t.mime==="audio/mp4"&&file.type==="audio/x-m4a"))return no("MEDIA_TYPE");
   const name=String(file.name||"file."+t.ext).replace(/[\x00-\x1f\x7f\\/]/g,"_").slice(0,180)||"file."+t.ext,uploadId=stableUploadId??uuid();
   const z=await run(call=>uploadLargeMedia(file,{call,uploadId,name,mime:t.mime,progress,cancelled:()=>e!==epoch,direct,...(sendDirect?{sendDirect}:{})}));
   if(e!==epoch)return no("CANCELLED");if(z.ok){if(file.size<=Math.min(hardMax,cacheLimit)){let bytes;try{bytes=new Uint8Array(await file.arrayBuffer())}catch{}if(e!==epoch)return no("CANCELLED");if(bytes?.length===file.size)remember(z.data,bytes);else rememberLarge(z.data,file)}else rememberLarge(z.data,file);if((t.mime.startsWith("image/")||t.mime.startsWith("video/"))&&file instanceof Blob)await makeLocalThumb(z.data.id,file,t.mime,e)}return z
  }
  let b;try{b=new Uint8Array(await file.arrayBuffer())}catch{return no("READ_FAILED")}
  if(e!==epoch)return no("CANCELLED");
  const t=detectMedia(b);if(b.length!==file.size||!t||imageOnly&&!t.mime.startsWith("image/")||file.type&&file.type!=="application/octet-stream"&&file.type!==t.mime&&!(t.mime==="image/heic"&&file.type==="image/heif")&&!(t.mime==="audio/mp4"&&file.type==="audio/x-m4a"))return no("MEDIA_TYPE");
  const name=String(file.name||"sample."+t.ext).replace(/[\x00-\x1f\x7f\\/]/g,"_").slice(0,180)||"sample."+t.ext,uploadId=stableUploadId??uuid();
  if(stableUploadId!==null&&!/^imp-[a-f0-9]{64}$/.test(stableUploadId))return no("INVALID_ID");
  const result=await run(async call=>{
   const retry=async(action,p)=>{const z=await call(action,p);return z.code==="OUTCOME_UNKNOWN"?call(action,p):z};
   if(nativeOriginals){if(!globalThis.crypto?.subtle)return no("INTEGRITY_ERROR");const sha256=hex(new Uint8Array(await crypto.subtle.digest("SHA-256",b))),z=await retry("media.upload",{uploadId,name,mime:t.mime,size:b.length,sha256,base64:toBase64(b)});if(!z.ok)return z;if(e!==epoch||z.data.size!==b.length||z.data.mime!==t.mime||typeof z.data.id!=="string")return no("INVALID_MEDIA");remember(z.data,b);return z}
   let z=await retry("media.begin",{uploadId,name,mime:t.mime,size:b.length});if(!z.ok)return z;
   const id=z.data.id,uploadChunk=z.data.chunkLimit===131072?131072:chunk;
   // Always replay the exact bytes from offset zero, even if part was received.
   for(let offset=0;offset<b.length;offset+=uploadChunk){z=await retry("media.chunk",{id,offset,hex:hex(b.subarray(offset,offset+uploadChunk))});if(!z.ok)return z}
   z=await retry("media.finish",{id});if(!z.ok)return z;if(e!==epoch)return no("CANCELLED");
   if(z.data.id!==id||z.data.size!==b.length||z.data.mime!==t.mime)return no("INVALID_MEDIA");
   remember(z.data,b);return z;
  });
  if(result.ok){if(t.mime.startsWith("image/")||t.mime.startsWith("video/"))await makeLocalThumb(result.data.id,t.mime.startsWith("video/")&&file instanceof Blob?file:b,t.mime,e);return result}
  if(result.code!=="ALREADY_COMMITTED"||stableUploadId===null)return result;
  const knownId=result.data?.id??("local-"+file.importActor+"-"+stableUploadId);
  if(!/^local-fixture-(admin|member)-imp-[a-f0-9]{64}$/.test(knownId))return no("INVALID_ID");
  const old=await load(knownId);if(!old.ok)return old;
  const existing=bytes(knownId);if(e!==epoch||!existing||existing.length!==b.length||old.data.name!==name||old.data.mime!==t.mime||existing.some((v,i)=>v!==b[i]))return no("OPERATION_MISMATCH");
  return old;
 }
 async function acceptNative(id,r,e){if(!r.data||typeof r.data!=="object")return no("INVALID_MEDIA");const {base64,...m}=r.data;const prior=known.get(id);if(prior&&(m.size!==prior.size||m.mime!==prior.mime||m.ext!==prior.ext||prior.sha256&&m.sha256!==prior.sha256))return no("INVALID_MEDIA");if(m.id!==id||!Number.isSafeInteger(m.size)||m.size<1||m.size>max||typeof base64!=="string"||base64.length!==4*Math.ceil(m.size/3)||!/^[a-f0-9]{64}$/.test(m.sha256)||!globalThis.crypto?.subtle)return no("INVALID_MEDIA");let b;try{b=fromBase64(base64)}catch{return no("INVALID_MEDIA")}const t=detectMedia(b,m.mime);if(b.length!==m.size||!t||t.mime!==m.mime||t.ext!==m.ext||e!==epoch)return no("INTEGRITY_ERROR");const h=hex(new Uint8Array(await crypto.subtle.digest("SHA-256",b)));if(h!==m.sha256||e!==epoch)return no("INTEGRITY_ERROR");remember(m,b);published.add(id);return {ok:true,code:"OK",data:m}}
 async function load(id,runner=run,progress=()=>{},signal,{legacy=false}={}){
  const e=epoch,cancelled=()=>signal?.aborted||e!==epoch;
  if(cancelled())return no("CANCELLED");
  const initial=known.get(id);if(legacy)forgetSigned(id);if(initial)progress({phase:"prepare",n:0,total:initial.size});
  return runner(async call=>{
   if(cancelled())return no("CANCELLED");
   const k=known.get(id);if(k&&url(id)){progress({n:k.size,total:k.size});return {ok:true,code:"OK",data:{...k}}}
   // Native GCS media source: obtain one authorized short-lived URL, not bytes.
   if(!legacy&&signedLinks&&k&&published.has(id)){
    // Do not silently download the full original through GAS if direct
    // storage access is disabled or this original is not migrated yet.
    if(!directView)return no("GCS_DIRECT_UNAVAILABLE");
    progress({phase:"link",n:0,total:k.size});
    const z=await call("media.openDrive",{id},{signal});if(cancelled())return no("CANCELLED");
    if(!z.ok)return z.code==="NOT_IMPLEMENTED"?no("GCS_DIRECT_UNAVAILABLE"):z;
    if(z.data?.url===undefined)return no("GCS_DIRECT_UNAVAILABLE");
    const link=signedOriginal(z.data,k);if(!link)return no("GCS_INVALID_RESPONSE");
    signedUrls.set(id,link);progress({phase:"direct",n:0,total:k.size});return {ok:true,code:"OK",data:{...k}}
   }
   if(k)progress({phase:"legacy",n:0,total:k.size});
   if(largeUploads&&k?.size>Math.min(hardMax,cacheLimit)){
    if(partial&&(partial.id!==id||partial.size!==k.size||partial.sha256!==k.sha256))partial=null;
    const saved=partial;partial=null;
    const hash=saved?.hash??createIncrementalSHA256(),parts=saved?.parts??[];let meta=saved?.meta??null,limit=saved?.limit??rangeReadLimit,offset=saved?.offset??0;
    const checkpoint=()=>{if(offset>0&&e===epoch&&known.has(id))partial={id,size:k.size,sha256:k.sha256,hash,parts,meta,limit,offset}};
    progress({n:offset,total:k.size});
    // A transient failure must not discard ranges already verified and received.
    // Keep the server-advertised maximum, step down on a failed large response,
    // and retry the same offset a bounded number of times at the minimum size.
    const transient=new Set(["OUTCOME_UNKNOWN","TRANSFER_OUTCOME_UNKNOWN","PAYLOAD_TOO_LARGE","VALIDATION_ERROR","MAINTENANCE","BUSY","RESPONSE_LIMIT"]);
    for(let failures=0;offset<k.size;){
     if(cancelled()){checkpoint();return no("CANCELLED")}
     const length=Math.min(limit,k.size-offset);
     let z;try{z=await call("media.readLarge",{id,offset,length},{signal})}catch{z=no("OUTCOME_UNKNOWN")}
     if(cancelled()||z.code==="CANCELLED"){checkpoint();return no("CANCELLED")}
     if(!z.ok){
      if(["NOT_FOUND","FORBIDDEN"].includes(z.code))evict(id);
      if(transient.has(z.code)){
       if(length>2*1024*1024){limit=length>8*1024*1024?8*1024*1024:2*1024*1024;continue}
       if(++failures<=2){await retryDelay(500*2**(failures-1));continue}
       checkpoint();
      }
      return z;
     }
     const {base64,offset:at,eof,...m}=z.data||{};
     if(m.id!==id||m.size!==k.size||m.mime!==k.mime||m.ext!==k.ext||m.name!==k.name||at!==offset||eof!==(offset+length===k.size)||typeof base64!=="string"||base64.length!==4*Math.ceil(length/3)||!/^[a-f0-9]{64}$/.test(m.sha256)||meta&&m.sha256!==meta.sha256||k.sha256&&m.sha256!==k.sha256)return no("INVALID_MEDIA");
     let bytes;try{bytes=fromBase64(base64)}catch{return no("INVALID_MEDIA")}if(bytes.length!==length)return no("INVALID_MEDIA");if(e!==epoch)return no("CANCELLED");
     hash.update(bytes);parts.push(new Blob([bytes]));meta=m;offset+=length;failures=0;progress({n:offset,total:k.size});
    }
    if(!meta||hash.digest()!==meta.sha256||k.sha256&&k.sha256!==meta.sha256)return no("INTEGRITY_ERROR");
    if(cancelled())return no("CANCELLED");const blob=new Blob(parts,{type:meta.mime});parts.length=0;if(blob.size!==meta.size)return no("INTEGRITY_ERROR");rememberLarge(meta,blob);published.add(id);return {ok:true,code:"OK",data:meta}
   }
   if(nativeOriginals){let r=await call("media.readNative",{id},{signal});if(r.code==="OUTCOME_UNKNOWN"&&!cancelled()){await retryDelay(500);if(cancelled())return no("CANCELLED");r=await call("media.readNative",{id},{signal})}if(cancelled())return no("CANCELLED");if(!r.ok){if(["NOT_FOUND","FORBIDDEN"].includes(r.code))evict(id);return r}const z=await acceptNative(id,r,e);if(z.ok)progress({n:z.data.size,total:z.data.size});return z}
   const info=await call("media.info",{id},{signal});if(cancelled())return no("CANCELLED");if(!info.ok){if(["NOT_FOUND","FORBIDDEN"].includes(info.code))evict(id);return info}
   const m=info.data;if(m.id!==id||!Number.isSafeInteger(m.size)||m.size<1||m.size>max)return no("INVALID_MEDIA");
   const b=new Uint8Array(m.size),readChunk=m.readChunkLimit===131072?131072:chunk;
   if(m.readChunkLimit!==undefined&&(!/^[a-f0-9]{64}$/.test(m.sha256??"")))return no("INVALID_MEDIA");
   for(let offset=0;offset<b.length;offset+=readChunk){const n=Math.min(readChunk,b.length-offset),z=await call("media.read",{id,offset,length:n},{signal});if(cancelled())return no("CANCELLED");if(!z.ok)return z;const p=z.data;if(p.id!==id||p.offset!==offset||typeof p.hex!=="string"||p.hex.length!==2*n||!/^[0-9a-f]+$/.test(p.hex)||p.eof!==(offset+n===b.length))return no("INVALID_MEDIA");for(let i=0;i<n;i++)b[offset+i]=parseInt(p.hex.slice(2*i,2*i+2),16)}
   const t=detectMedia(b,m.mime);if(!t||t.mime!==m.mime||t.ext!==m.ext||e!==epoch)return no("INVALID_MEDIA");
   if(m.sha256!==undefined){if(!/^[a-f0-9]{64}$/.test(m.sha256)||!globalThis.crypto?.subtle)return no("INVALID_MEDIA");const h=hex(new Uint8Array(await crypto.subtle.digest("SHA-256",b)));if(h!==m.sha256||e!==epoch)return no("INTEGRITY_ERROR")}
   if(cancelled())return no("CANCELLED");remember(m,b);published.add(id);return info;
  },signal);
 }
 // In Cloud Storage mode still images use the unmodified original at every display size.
 const originalImage=m=>signedLinks&&m?.mime?.startsWith("image/");
 function thumbnailUrl(id){if(originalImage(known.get(id)))return url(id);const u=thumbnails.get(id);if(u){thumbnails.delete(id);thumbnails.set(id,u);return u}if(smallImage(known.get(id))&&cache.has(id)){while(thumbnails.size>=64)dropThumbnail(thumbnails.keys().next().value);const original=makeURL(cache.get(id),known.get(id).mime);thumbnails.set(id,original);return original}return null}
 function thumbnailNeedsSync(id){return !originalImage(known.get(id))&&!smallImage(known.get(id))&&sharedThumbs&&published.has(id)&&thumbBytes.has(id)&&!thumbSynced.has(id)&&!thumbAttempted.has(id)}
 function storeThumb(id,b,synced=false,mime="image/jpeg"){if(!(b instanceof Uint8Array)||b.length<1||b.length>(synced?128:48)*1024||!["image/jpeg","image/png"].includes(mime)||detectMedia(b)?.mime!==mime)return no("THUMBNAIL_UNAVAILABLE");const old=thumbnailUrl(id);if(old)dropThumbnail(id);while(thumbnails.size>=64)dropThumbnail(thumbnails.keys().next().value);const u=makeURL(b,mime);thumbnails.set(id,u);thumbBytes.set(id,b);if(synced)thumbSynced.add(id);return {ok:true,data:{url:u}}}
 async function makeLocalThumb(id,b,mime,e){if(originalImage(known.get(id))||smallImage(known.get(id)))return url(id)?{ok:true,data:{url:url(id)}}:no("ORIGINAL_REQUIRED");if(thumbnailUrl(id))return {ok:true,data:{url:thumbnailUrl(id)}};let thumb;try{thumb=await (mime.startsWith("video/")?makeVideoThumbnail:makeThumbnail)(b,mime)}catch{return no("THUMBNAIL_UNAVAILABLE")}if(e!==epoch||!known.has(id))return no("CANCELLED");return storeThumb(id,thumb)}
 async function sharedPreview(id,put=false,runner=previewRun){
  const e=epoch;if(!sharedThumbs||!published.has(id))return no("NOT_IMPLEMENTED");
  const b=thumbBytes.get(id);if(put&&!b)return no("THUMBNAIL_UNAVAILABLE");
  const z=await runner(call=>call(put?"media.thumbnail.put":"media.thumbnail.get",put?{id,hex:hex(b)}:{id}));
  if(e!==epoch||!known.has(id))return no("CANCELLED");
  if(z.code==="NOT_IMPLEMENTED")sharedThumbs=false;
  if(!z.ok)return z;
  return acceptThumb(id,z,e);
 }
 async function acceptThumb(id,z,e){
  const b=thumbBytes.get(id);
  const p=z.data;if(p.id!==id||!["image/jpeg","image/png"].includes(p.mime)||typeof p.hex!=="string"||p.hex.length<12||p.hex.length>262144||p.hex.length%2||!/^[a-f0-9]+$/.test(p.hex)||!/^[a-f0-9]{64}$/.test(p.sha256??"")||!globalThis.crypto?.subtle)return no("INVALID_MEDIA");
  const digest=hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(p.hex))));
  if(digest!==p.sha256||e!==epoch||!known.has(id))return no("INTEGRITY_ERROR");
  const out=new Uint8Array(p.hex.length/2);for(let i=0;i<out.length;i++)out[i]=parseInt(p.hex.slice(i*2,i*2+2),16);
  // Keep an existing URL stable if the shared bytes are identical.
  if(b&&b.length===out.length&&b.every((v,i)=>v===out[i])){thumbSynced.add(id);return {ok:true,data:{url:thumbnailUrl(id)}}}
  return storeThumb(id,out,true,p.mime);
 }
 // Only after the user actually opens a video. A separate best-effort
 // direct range/metadata request must never interfere with the player.
 // Keep the existing shared thumbnail if it exists; never request binary
 // originals through GAS. At most one decode attempt per session and id.
 async function generateOpenedVideoThumbnail(id){
  const m=known.get(id),e=epoch;
  if(!m?.mime?.startsWith("video/")||!published.has(id))return no("MEDIA_TYPE");
  if(thumbnailUrl(id))return preview(id);
  if(openedThumbJobs.has(id))return openedThumbJobs.get(id);
  if(openedThumbAttempted.has(id))return no("THUMBNAIL_UNAVAILABLE");
  const source=url(id);if(!source||!signedUrl(id))return preview(id);
  const job=(async()=>{
   if(missingPreviews.get(id)!=="THUMBNAIL_NOT_FOUND"&&sharedThumbs){
    const remote=await sharedPreview(id);
    if(remote.ok)return remote;
    if(!["THUMBNAIL_NOT_FOUND","THUMBNAIL_UNAVAILABLE","NOT_IMPLEMENTED"].includes(remote.code))return remote;
   }
   if(e!==epoch||!published.has(id)||known.get(id)?.sha256!==m.sha256||url(id)!==source)return no("CANCELLED");
   openedThumbAttempted.add(id);
   const local=await makeLocalThumb(id,source,m.mime,e);
   if(!local.ok||e!==epoch)return local;
   missingPreviews.delete(id);
   return preview(id,{skipRemote:true});
  })();
  openedThumbJobs.set(id,job);
  try{return await job}finally{if(openedThumbJobs.get(id)===job)openedThumbJobs.delete(id)}
 }
 function resetPreviewFailures(){missingPreviews.clear()}
 async function preview(id,{explicit=false,skipRemote=false}={}){
  const e=epoch,m=known.get(id);if(!m||(!m.mime.startsWith("image/")&&m.mime!=="application/pdf"&&!m.mime.startsWith("video/")))return no("MEDIA_TYPE");
  const isImage=m.mime.startsWith("image/"),isVideo=m.mime.startsWith("video/"),runner=explicit?run:previewRun;
  if(explicit)missingPreviews.delete(id);else if(missingPreviews.has(id)&&!url(id)&&!thumbnailUrl(id))return no(missingPreviews.get(id));
  if(originalImage(m)){
   const cached=url(id);if(cached)return {ok:true,data:{url:cached}};
   if(!published.has(id))return no("ORIGINAL_REQUIRED");
   const z=await load(id,runner);
   return z.ok?(url(id)?{ok:true,data:{url:url(id)}}:no("ORIGINAL_REQUIRED")):z;
  }
  if(smallImage(m)){const cached=thumbnailUrl(id);if(cached)return {ok:true,data:{url:cached}};const z=await load(id,runner);if(z.ok&&thumbnailUrl(id))return {ok:true,data:{url:thumbnailUrl(id)}};if(!z.ok&&!["BUSY","CANCELLED","UNAUTHENTICATED","SESSION_EXPIRED","FORBIDDEN","NOT_FOUND","FIRESTORE_QUOTA"].includes(z.code)){const fallback=await sharedPreview(id,false,runner);if(fallback.ok)return fallback}return z.ok?no("THUMBNAIL_UNAVAILABLE"):z}
  let prior=thumbnailUrl(id);
  // Prefer bytes already in memory. Never fetch the original again just to
  // create its thumbnail, and don't block the foreground to sync a preview.
  if(!prior&&isImage&&cache.has(id)){const z=await makeLocalThumb(id,cache.get(id),m.mime,e);if(z.ok)prior=z.data.url}
  if(!prior&&isVideo&&url(id)&&!signedUrl(id)){const z=await makeLocalThumb(id,url(id),m.mime,e);if(z.ok)prior=z.data.url}
  if(!prior&&!skipRemote&&!thumbAttempted.has(id)&&sharedThumbs&&published.has(id)){
   const remote=await sharedPreview(id,false,runner);
   if(remote.ok)return remote;if(e!==epoch)return no("CANCELLED");
   if(["BUSY","CANCELLED","UNAUTHENTICATED","SESSION_EXPIRED","FORBIDDEN","NOT_FOUND","FIRESTORE_QUOTA"].includes(remote.code))return remote;
  }
  if(!prior){
   if(!isImage){if(!url(id))missingPreviews.set(id,"THUMBNAIL_NOT_FOUND");return no("THUMBNAIL_NOT_FOUND")}
   if(url(id)&&(!cache.has(id)||!published.has(id)))return {ok:true,data:{url:url(id)}};
   if(!cache.has(id)){
    // Auto-repair ordinary missing image thumbnails only. Huge originals
    // remain explicitly opened, and video/PDF are never fetched here.
    if(!explicit&&m.size>cacheLimit){missingPreviews.set(id,"ORIGINAL_REQUIRED");return no("ORIGINAL_REQUIRED")}
    const z=await load(id,runner);if(!z.ok)return z;
   }
   const b=cache.get(id);if(!b||e!==epoch)return url(id)&&e===epoch?{ok:true,data:{url:url(id)}}:no("CANCELLED");
   const z=await makeLocalThumb(id,b,m.mime,e);
   if(!z.ok)return url(id)?{ok:true,data:{url:url(id)}}:z;prior=z.data.url;
  }
  if(explicit)thumbAttempted.delete(id);
  if(thumbnailNeedsSync(id)){
   thumbAttempted.add(id);const z=await sharedPreview(id,true,runner);
   if(z.ok)return z;if(["BUSY","CANCELLED","OUTCOME_UNKNOWN"].includes(z.code))thumbAttempted.delete(id);
  }
  if(e!==epoch||!known.has(id))return no("CANCELLED");return {ok:true,data:{url:thumbnailUrl(id)||prior}};
 }
 async function previewMany(ids){
  const out=new Map(),e=epoch,remote=[],local=[],skipRemote=new Set();
  for(const id of [...new Set(ids)]){
   const m=known.get(id);if(!m){out.set(id,no("NOT_FOUND"));continue}
   if(originalImage(m)){local.push(id);continue}
   const cached=thumbnailUrl(id);
   if(cached&&!thumbnailNeedsSync(id)){out.set(id,{ok:true,data:{url:cached}});continue}
   if(missingPreviews.has(id)&&!url(id)&&!cached){out.set(id,no(missingPreviews.get(id)));continue}
   if(!batchPreview||!published.has(id)||cached||thumbAttempted.has(id))local.push(id);else remote.push(id);
  }
  for(let i=0;i<remote.length;i+=4){
   const keys=remote.slice(i,i+4);if(!batchPreview){local.push(...keys);continue}const z=await previewRun(call=>call("media.preview.batch",{ids:keys}));
   if(e!==epoch)return new Map(ids.map(id=>[id,no("CANCELLED")]));
   if(!z.ok){if(["NOT_IMPLEMENTED","OUTCOME_UNKNOWN","PAYLOAD_TOO_LARGE","VALIDATION_ERROR"].includes(z.code)){batchPreview=false;local.push(...keys)}else for(const id of keys)out.set(id,z);continue}
   const items=z.data?.items;
   if(!Array.isArray(items)||items.length!==keys.length||items.some((v,j)=>v?.id!==keys[j])){batchPreview=false;local.push(...keys);continue}
   for(const item of items){
    const id=item.id,m=known.get(id);if(!m){out.set(id,no("CANCELLED"));continue}
    if(!item.ok){if(!["BUSY","CANCELLED","UNAUTHENTICATED","SESSION_EXPIRED","FORBIDDEN","NOT_FOUND","FIRESTORE_QUOTA"].includes(item.code)&&m.mime.startsWith("image/")&&m.size<=cacheLimit){if(item.code==="THUMBNAIL_NOT_FOUND"&&!smallImage(m))skipRemote.add(id);local.push(id)}else{if(item.code==="THUMBNAIL_NOT_FOUND"&&!url(id))missingPreviews.set(id,item.code);out.set(id,item)}continue}
    if(item.original!==smallImage(m)){local.push(id);continue}
    if(item.original){const r=await acceptNative(id,item,e);if(r.ok&&thumbnailUrl(id))out.set(id,{ok:true,data:{url:thumbnailUrl(id)}});else if(m.mime.startsWith("image/")&&m.size<=cacheLimit)local.push(id);else out.set(id,r.ok?no("THUMBNAIL_UNAVAILABLE"):r)}
    else{const r=await acceptThumb(id,item,e);if(!r.ok&&m.mime.startsWith("image/")&&m.size<=cacheLimit)local.push(id);else out.set(id,r)}
   }
  }
  for(const id of local){if(e!==epoch){out.set(id,no("CANCELLED"));continue}out.set(id,await preview(id,{skipRemote:skipRemote.has(id)}))}
  return out;
 }
 function canOpenDrive(id){return directView&&published.has(id)}
 function signedAvailable(id){return signedLinks&&published.has(id)}
 async function openDrive(id){
  const e=epoch,m=known.get(id);if(!m||!canOpenDrive(id))return no("NOT_IMPLEMENTED");
  return run(async call=>{const r=await call("media.openDrive",{id});if(!r.ok)return r;if(e!==epoch||!known.has(id))return no("CANCELLED");const v=r.data;if(!v||v.id!==id||v.mime!==m.mime||typeof v.driveId!=="string"||!/^[A-Za-z0-9_-]{1,200}$/.test(v.driveId))return no("INVALID_RESPONSE");const base="https://drive.google.com/file/d/"+v.driveId;return {ok:true,code:"OK",data:{view:base+"/view",preview:base+"/preview"}}})
 }
 async function info(id){return run(async call=>{const r=await call("media.info",{id});if(r.ok)install([r.data]);return r})}
 return {add,load,info,canOpenDrive,openDrive,signedUrl,forgetSigned,signedAvailable,install,reconcile,get,url,bytes,clear,evict,configure,preview,previewMany,thumbnailUrl,thumbnailNeedsSync,resetPreviewFailures,generateOpenedVideoThumbnail};
}
export {createConnectedMedia};
