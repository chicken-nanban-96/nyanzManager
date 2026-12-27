// Isolated Drive resumable transfer primitive. Not wired to live routes.
// Session URLs are credentials: keep them in private server-side state only.
// Caller must authenticate actor, validate private root/file access, and persist
// the reserved file ID and session before accepting chunks.
const unit=256*1024, maxChunk=8*1024*1024, maxRange=24*1024*1024;
const fail=code=>{throw Error(code)},assert=(x,code="INVALID_TRANSFER")=>{if(!x)fail(code)};
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,200}$/.test(x);
const size=x=>Number.isSafeInteger(x)&&x>0,sha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const fields="id,name,mimeType,size,sha256Checksum,parents,trashed";
function createDriveResumable({request}){
 assert(typeof request==="function");
 const call=p=>{let r;try{r=request(p)}catch{fail("TRANSFER_OUTCOME_UNKNOWN")}assert(r&&Number.isInteger(r.status),"TRANSFER_OUTCOME_UNKNOWN");return r};
 const header=(r,k)=>{const v=Object.entries(r.headers||{}).find(([n])=>n.toLowerCase()===k)?.[1]??null;return Array.isArray(v)?v.length===1?String(v[0]):null:v===null?null:String(v)};
 const session=u=>{assert(typeof u==="string"&&/^https:\/\/(?:www\.googleapis\.com|upload\.googleapis\.com)\/upload\/drive\/v3\/files(?:\?[^#\s]+)$/.test(u)&&u.length<=2048,"INVALID_UPLOAD_SESSION");return u};
 const json=r=>{try{return JSON.parse(r.text)}catch{fail("TRANSFER_OUTCOME_UNKNOWN")}};
 function spec(m){assert(m&&id(m.fileId)&&id(m.rootId)&&typeof m.name==="string"&&m.name.length>0&&m.name.length<=180&&!/[\x00-\x1f\x7f\\/]/.test(m.name)&&typeof m.mime==="string"&&/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(m.mime)&&size(m.size)&&sha(m.sha256));return m}
 function check(r,m){const x=json(r);assert(x.id===m.fileId&&x.name===m.name&&x.mimeType===m.mime&&String(x.size)===String(m.size)&&x.sha256Checksum===m.sha256&&x.trashed===false&&Array.isArray(x.parents)&&x.parents.length===1&&x.parents[0]===m.rootId,"ORIGINAL_INTEGRITY");return {key:x.id,bytes:m.size,sha256:m.sha256}}
 function result(r,m){if(r.status===200||r.status===201)return {complete:true,offset:m.size,raw:check(r,m)};if(r.status===308){const h=header(r,"range");let offset=0;if(h!==null){const z=/^bytes=0-([0-9]+)$/.exec(String(h));assert(z,"TRANSFER_OUTCOME_UNKNOWN");offset=Number(z[1])+1}assert(Number.isSafeInteger(offset)&&offset>=0&&offset<m.size,"TRANSFER_OUTCOME_UNKNOWN");return {complete:false,offset}}if(r.status===404||r.status===410)fail("UPLOAD_SESSION_EXPIRED");if(r.status===429||r.status>=500)fail("TRANSFER_OUTCOME_UNKNOWN");fail("DRIVE_TRANSFER_FAILED")}
 function reserve(){const r=call({method:"get",url:"https://www.googleapis.com/drive/v3/files/generateIds?count=1&space=drive",headers:{}});assert(r.status===200,"DRIVE_TRANSFER_FAILED");const x=json(r);assert(Array.isArray(x.ids)&&x.ids.length===1&&id(x.ids[0]),"TRANSFER_OUTCOME_UNKNOWN");return x.ids[0]}
 function start(m,origin=null){spec(m);assert(origin===null||typeof origin==="string"&&/^https:\/\/[A-Za-z0-9.-]+$/.test(origin));const r=call({method:"post",url:"https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields="+encodeURIComponent(fields),headers:{"Content-Type":"application/json","X-Upload-Content-Type":m.mime,"X-Upload-Content-Length":String(m.size),...(origin?{Origin:origin}:{})},text:JSON.stringify({id:m.fileId,name:m.name,mimeType:m.mime,parents:[m.rootId]})});assert(r.status===200,"DRIVE_TRANSFER_FAILED");return session(header(r,"location"))}
 function status(m,u){spec(m);return result(call({method:"put",url:session(u),headers:{"Content-Range":"bytes */"+m.size},bytes:new Uint8Array(0)}),m)}
 function chunk(m,u,offset,bytes){spec(m);assert(Number.isSafeInteger(offset)&&offset>=0&&offset<m.size&&bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=maxChunk&&bytes.length<=m.size-offset&&(offset+bytes.length===m.size||bytes.length%unit===0));const z=result(call({method:"put",url:session(u),headers:{"Content-Type":m.mime,"Content-Range":"bytes "+offset+"-"+(offset+bytes.length-1)+"/"+m.size},bytes}),m);assert(z.offset<=offset+bytes.length,"TRANSFER_OUTCOME_UNKNOWN");return z}
 function completed(m){spec(m);const r=call({method:"get",url:"https://www.googleapis.com/drive/v3/files/"+m.fileId+"?fields="+encodeURIComponent(fields),headers:{}});if(r.status===404)return null;assert(r.status===200,"DRIVE_TRANSFER_FAILED");return check(r,m)}
 // The authenticated adapter must verify actor visibility and original metadata
 // before invoking range. Never read the whole file simply to return one chunk.
 function range(raw,offset,length){assert(raw&&id(raw.key)&&size(raw.bytes)&&sha(raw.sha256)&&Number.isSafeInteger(offset)&&offset>=0&&offset<raw.bytes&&Number.isSafeInteger(length)&&length>0&&length<=maxRange);const end=Math.min(raw.bytes,offset+length)-1;const r=call({method:"get",url:"https://www.googleapis.com/drive/v3/files/"+raw.key+"?alt=media",headers:{Range:"bytes="+offset+"-"+end}});assert(r.status===206&&header(r,"content-range")==="bytes "+offset+"-"+end+"/"+raw.bytes&&r.bytes instanceof Uint8Array&&r.bytes.length===end-offset+1,"TRANSFER_OUTCOME_UNKNOWN");return {bytes:r.bytes,eof:end===raw.bytes-1}}
 // Copy on Google's servers, not through GAS binary memory. Caller must
 // validate source and destination privacy before copying; on ambiguous
 // outcomes inspect the reserved destination ID rather than making a new one.
 function copyVerified(raw,destination){
  spec(destination);assert(raw&&id(raw.key)&&raw.key!==destination.fileId&&raw.bytes===destination.size&&raw.sha256===destination.sha256);
  const r=call({method:"post",url:"https://www.googleapis.com/drive/v3/files/"+raw.key+"/copy?fields="+encodeURIComponent(fields),headers:{"Content-Type":"application/json"},text:JSON.stringify({id:destination.fileId,name:destination.name,parents:[destination.rootId]})});
  if(r.status===409){const existing=completed(destination);assert(existing,"TRANSFER_OUTCOME_UNKNOWN");return existing}
  if(r.status===429||r.status>=500)fail("TRANSFER_OUTCOME_UNKNOWN");assert(r.status===200||r.status===201,"DRIVE_TRANSFER_FAILED");return check(r,destination)
 }
 return {reserve,start,status,chunk,completed,range,copyVerified}
}
export {createDriveResumable};
