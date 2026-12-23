// Development-only, volatile local media. No network, IndexedDB, or real-data use.
const MiB=1024*1024;
function detectMedia(b,storedMime=null){
 const starts=a=>a.every((v,i)=>b[i]===v),ascii=(at,s)=>[...s].every((c,i)=>b[at+i]===c.charCodeAt(0));
 if(b.length>=33&&starts([137,80,78,71,13,10,26,10])&&ascii(12,"IHDR")){
  const d=new DataView(b.buffer,b.byteOffset,b.byteLength),w=d.getUint32(16),h=d.getUint32(20);if(w&&h&&w<=16000&&h<=16000&&w*h<=40000000)return {mime:"image/png",ext:"png"};
 }
 if(b.length>=4&&starts([255,216,255])&&b[b.length-2]===255&&b[b.length-1]===217)return {mime:"image/jpeg",ext:"jpg"};
 if(b.length>=8&&ascii(0,"%PDF-"))return {mime:"application/pdf",ext:"pdf"};
 if(b.length>=14&&(ascii(0,"GIF87a")||ascii(0,"GIF89a"))){const d=new DataView(b.buffer,b.byteOffset,b.byteLength),w=d.getUint16(6,true),h=d.getUint16(8,true);if(w&&h&&w*h<=40000000&&b.at(-1)===59)return {mime:"image/gif",ext:"gif"}}
 if(b.length>=16&&ascii(4,"ftyp")){
  const n=new DataView(b.buffer,b.byteOffset,b.byteLength).getUint32(0);if(n>=16&&n<=b.length){
   // Existing synthetic manifests may have stored an ISO-BMFF original as
   // video/mp4. Keep those bytes readable without changing their metadata.
   if(storedMime==="video/mp4")return {mime:"video/mp4",ext:"mp4"};
   const major=String.fromCharCode(...b.subarray(8,12)),brands=[major];
   for(let p=16;p+4<=n&&p<4096;p+=4)brands.push(String.fromCharCode(...b.subarray(p,p+4)));
   if(major==="qt  ")return {mime:"video/quicktime",ext:"mov"};
   if(major==="M4A "||major==="M4B ")return {mime:"audio/mp4",ext:"m4a"};
   if(brands.some(x=>["avif","avis"].includes(x)))return {mime:"image/avif",ext:"avif"};
   if(brands.some(x=>["heic","heix","heim","heis","hevc","hevx","hevm","hevs"].includes(x)))return {mime:"image/heic",ext:"heic"};
   if(brands.some(x=>["mif1","msf1"].includes(x)))return {mime:"image/heif",ext:"heif"};
   return {mime:"video/mp4",ext:"mp4"};
  }
 }
 return null;
}
function createLocalMedia({uuid=()=>crypto.randomUUID(),makeURL=(b,mime)=>URL.createObjectURL(new Blob([b],{type:mime})),maxFile=12*MiB,maxTotal=24*MiB,maxCount=100}={}){
 const files=new Map(),urls=new Map();let used=0,reserved=0,reservedCount=0;
 const no=code=>({ok:false,code});
 const meta=x=>({id:x.id,name:x.name,mime:x.mime,ext:x.ext,size:x.bytes.length});
 async function add(file,{imageOnly=false}={}){
  if(!file||!Number.isSafeInteger(file.size)||file.size<1||file.size>maxFile||typeof file.arrayBuffer!=="function")return no("FILE_SIZE");
  if(used+reserved+file.size>maxTotal||files.size+reservedCount>=maxCount)return no("MEDIA_LIMIT");
  reserved+=file.size;reservedCount++;
  try{
   const raw=await file.arrayBuffer(),bytes=new Uint8Array(raw);
   if(bytes.length!==file.size)return no("FILE_SIZE");
   const type=detectMedia(bytes);if(!type||imageOnly&&!type.mime.startsWith("image/"))return no("MEDIA_TYPE");
   if(file.type&&file.type!=="application/octet-stream"&&file.type!==type.mime&&!(type.mime==="image/heic"&&file.type==="image/heif")&&!(type.mime==="audio/mp4"&&file.type==="audio/x-m4a"))return no("MEDIA_TYPE");
   const id="local-"+uuid();if(!/^[A-Za-z0-9_-]{1,100}$/.test(id)||files.has(id))return no("INVALID_ID");
   const name=String(file.name||"sample."+type.ext).replace(/[\x00-\x1f\x7f\\/]/g,"_").slice(0,180)||"sample."+type.ext;
   const x={id,name,...type,bytes:new Uint8Array(bytes)};files.set(id,x);used+=bytes.length;return {ok:true,data:meta(x)};
  }catch{return no("READ_FAILED")}finally{reserved-=file.size;reservedCount--}
 }
 function get(id){const x=files.get(id);return x?meta(x):null}
 function bytes(id){const x=files.get(id);return x?new Uint8Array(x.bytes):null}
 function url(id){const x=files.get(id);if(!x)return null;if(!urls.has(id))urls.set(id,makeURL(x.bytes,x.mime));return urls.get(id)}
 return {add,get,bytes,url,used:()=>used,limits:{maxFile,maxTotal,maxCount}};
}
const mediaStore=createLocalMedia();
export {createLocalMedia,detectMedia,mediaStore};
