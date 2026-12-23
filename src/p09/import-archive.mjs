// Bounded local ZIP32 reader for synthetic Markdown import trials. Never extracts to disk.
import {archivePath} from "./import.mjs";
import {crc32} from "../app/zip.mjs";
const MiB=1024*1024,MAX_INPUT=16*MiB,MAX_TOTAL=32*MiB,MAX_ENTRY=8*MiB,MAX_ENTRIES=500;
const fail=code=>{throw Error(code)};
// Apple Notes exports may contain valid UTF-8 filenames without general-purpose bit 11.
// Accept only strict UTF-8; never guess another character encoding or replace invalid bytes.
const decode=b=>{try{return new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(b)}catch{fail("ZIP_NAME_ENCODING")}};
async function inflate(bytes,expected){
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")),reader=stream.getReader(),out=new Uint8Array(expected);let offset=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(offset+value.length>expected)fail("ZIP_SIZE_MISMATCH");out.set(value,offset);offset+=value.length}}finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 if(offset!==expected)fail("ZIP_SIZE_MISMATCH");return out;
}
async function readImportZip(bytes,{decompress=inflate}={}){
 if(!(bytes instanceof Uint8Array)||bytes.length<22||bytes.length>MAX_INPUT)fail("ZIP_SIZE_LIMIT");
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true),bad=()=>fail("INVALID_ZIP");
 let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===bytes.length){end=i;break}
 if(end<0||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))bad();
 const count=u16(end+10),size=u32(end+12),base=u32(end+16);
 if(!count||count>MAX_ENTRIES||base+size!==end)bad();
 let c=base,total=0;const rows=[],seen=new Set(),spans=[];
 const name=(p,n,flags)=>{const b=bytes.subarray(p,p+n);const s=decode(b),dir=s.endsWith("/"),key=archivePath(dir?s.slice(0,-1):s);if(!key||/[\u0000-\u001f\u007f:%?#]/.test(key))fail("UNSAFE_ENTRY");return {raw:s,key,dir}};
 for(let i=0;i<count;i++){
  if(c+46>end||u32(c)!==0x02014b50)bad();
  const flags=u16(c+8),method=u16(c+10),crc=u32(c+16),compressed=u32(c+20),length=u32(c+24),n=u16(c+28),extra=u16(c+30),comment=u16(c+32),disk=u16(c+34),external=u32(c+38),local=u32(c+42),os=u16(c+4)>>8;
  if(!n||n>1024||c+46+n+extra+comment>end||disk||flags&~0x80e||![0,8].includes(method)||method===0&&(flags&6)||length>MAX_ENTRY||length>Math.max(1,compressed)*200||compressed>MAX_INPUT||method===0&&compressed!==length)fail("UNSAFE_ENTRY");
  const p=name(c+46,n,flags),key=p.key.toLowerCase();if(seen.has(key))fail("AMBIGUOUS_PATH");seen.add(key);
  const type=os===3?(external>>>16)&0xf000:0;if(type&&type!==(p.dir?0x4000:0x8000)||p.dir&&length!==0)fail("UNSAFE_ENTRY");
  if(local+30>base||u32(local)!==0x04034b50||u16(local+6)!==flags||u16(local+8)!==method)bad();
  const ln=u16(local+26),le=u16(local+28),start=local+30+ln+le,stop=start+compressed;
  if(!ln||ln!==n||start>base||stop>base||name(local+30,ln,flags).raw!==p.raw)bad();
  let finish=stop;
  if(flags&8){if(stop+12>base)bad();let d=stop;if(u32(d)===0x08074b50)d+=4;if(d+12>base||u32(d)!==crc||u32(d+4)!==compressed||u32(d+8)!==length)bad();finish=d+12}
  else if(u32(local+14)!==crc||u32(local+18)!==compressed||u32(local+22)!==length)bad();
  spans.push([local,finish]);total+=length;if(total>MAX_TOTAL)fail("ZIP_SIZE_LIMIT");
  rows.push({...p,method,crc,compressed,length,start,stop});
  c+=46+n+extra+comment;
 }
 if(c!==end)bad();
 spans.sort((a,b)=>a[0]-b[0]);if(spans.some((s,i)=>i&&s[0]<spans[i-1][1]))bad();
 const entries=new Map();
 for(const r of rows){const packed=bytes.subarray(r.start,r.stop),body=r.method===0?packed.slice():await decompress(packed,r.length);if(!(body instanceof Uint8Array)||body.length!==r.length||crc32(body)!==r.crc)fail("ZIP_CRC_MISMATCH");if(!r.dir)entries.set(r.key,{bytes:body,compressedBytes:r.compressed})}
 // Refuse a path used both as a regular file and as a parent directory.
 const keys=new Set([...entries.keys()].map(k=>k.toLowerCase()));for(const k of keys){const parts=k.split("/");for(let i=1;i<parts.length;i++)if(keys.has(parts.slice(0,i).join("/")))fail("AMBIGUOUS_PATH")}
 return entries;
}
// File-backed ZIP32 index. Only the tail, central directory, local headers and
// one requested original are read; no full-archive arrayBuffer allocation.
const MAX_ARCHIVE=2*1024**3,MAX_ARCHIVE_TOTAL=4*1024**3,MAX_ARCHIVE_ENTRIES=10000,MAX_DIRECTORY=16*MiB,MAX_ORIGINAL=24*MiB;
async function openImportZip(file,{decompress=inflate}={}){
 if(!file||!Number.isSafeInteger(file.size)||file.size<22||file.size>MAX_ARCHIVE||typeof file.slice!=="function")fail("ZIP_SIZE_LIMIT");
 async function read(at,n){
  if(!Number.isSafeInteger(at)||!Number.isSafeInteger(n)||at<0||n<0||at+n>file.size||n>Math.max(MAX_DIRECTORY,MAX_ORIGINAL+65536))fail("INVALID_ZIP");
  const b=new Uint8Array(await file.slice(at,at+n).arrayBuffer());if(b.length!==n)fail("ZIP_SIZE_MISMATCH");return b;
 }
 const view=b=>{const v=new DataView(b.buffer,b.byteOffset,b.byteLength);return {u16:i=>v.getUint16(i,true),u32:i=>v.getUint32(i,true)}};
 const tailStart=Math.max(0,file.size-65557),tail=await read(tailStart,file.size-tailStart),tv=view(tail);let e=-1;
 for(let i=tail.length-22;i>=0;i--)if(tv.u32(i)===0x06054b50&&i+22+tv.u16(i+20)===tail.length){e=i;break}
 if(e<0||tv.u16(e+4)||tv.u16(e+6)||tv.u16(e+8)!==tv.u16(e+10))fail("INVALID_ZIP");
 const count=tv.u16(e+10),size=tv.u32(e+12),base=tv.u32(e+16);
 if(!count||count>MAX_ARCHIVE_ENTRIES||size>MAX_DIRECTORY||base+size!==tailStart+e)fail("ZIP_SIZE_LIMIT");
 const central=await read(base,size),v=view(central),rows=[],seen=new Set();let c=0,total=0;
 function name(b,flags){
  
  const raw=decode(b),dir=raw.endsWith("/"),key=archivePath(dir?raw.slice(0,-1):raw);
  if(!key||/[\u0000-\u001f\u007f:%?#]/.test(key))fail("UNSAFE_ENTRY");
  return {raw,dir,key};
 }
 for(let i=0;i<count;i++){
  if(c+46>size||v.u32(c)!==0x02014b50)fail("INVALID_ZIP");
  const flags=v.u16(c+8),method=v.u16(c+10),crc=v.u32(c+16),compressed=v.u32(c+20),length=v.u32(c+24),n=v.u16(c+28),extra=v.u16(c+30),comment=v.u16(c+32),disk=v.u16(c+34),external=v.u32(c+38),local=v.u32(c+42),os=v.u16(c+4)>>8;
  if(!n||n>1024||c+46+n+extra+comment>size||disk||flags&~0x80e||![0,8].includes(method)||method===0&&(flags&6)||method===0&&compressed!==length||length>Math.max(1,compressed)*200||local+30+compressed>base)fail("UNSAFE_ENTRY");
  const p=name(central.subarray(c+46,c+46+n),flags),key=p.key.toLowerCase();if(seen.has(key))fail("AMBIGUOUS_PATH");seen.add(key);
  const type=os===3?(external>>>16)&0xf000:0;if(type&&type!==(p.dir?0x4000:0x8000)||p.dir&&length!==0)fail("UNSAFE_ENTRY");
  total+=length;if(total>MAX_ARCHIVE_TOTAL)fail("ZIP_SIZE_LIMIT");
  // Extended timestamp extra field (Unix UTC). DOS time has no timezone and
  // ZIP timestamps are file metadata, not proof of Apple Notes creation time.
  let fileModifiedAt=null,at=c+46+n,end=at+extra;
  while(at+4<=end){const kind=v.u16(at),len=v.u16(at+2);at+=4;if(at+len>end)fail("INVALID_ZIP");if(kind===0x5455&&len>=5&&(central[at]&1)){const seconds=v.u32(at+1);fileModifiedAt=new Date(seconds*1000).toISOString()}at+=len}
  if(at!==end)fail("INVALID_ZIP");
  rows.push({...p,flags,method,crc,compressed,length,local,n,fileModifiedAt});c+=46+n+extra+comment;
 }
 if(c!==size)fail("INVALID_ZIP");
 const sorted=[...rows].sort((a,b)=>a.local-b.local);
 for(let i=0;i<sorted.length;i++){
  const r=sorted[i],limit=sorted[i+1]?.local??base;if(r.local+30+r.n+r.compressed>limit)fail("INVALID_ZIP");r.limit=limit;
 }
 const regular=new Set(rows.filter(r=>!r.dir).map(r=>r.key.toLowerCase()));
 for(const r of rows){const parts=r.key.toLowerCase().split("/");for(let i=1;i<parts.length;i++)if(regular.has(parts.slice(0,i).join("/")))fail("AMBIGUOUS_PATH")}
 const entries=new Map();
 for(const r of rows){
  if(r.dir)continue;
  entries.set(r.key,{byteSize:r.length,compressedBytes:r.compressed,fileModifiedAt:r.fileModifiedAt,async read(){
   if(r.length>MAX_ORIGINAL||r.compressed>MAX_ORIGINAL+65536)fail("ENTRY_SIZE_LIMIT");
   const header=await read(r.local,30),h=view(header);
   if(h.u32(0)!==0x04034b50||h.u16(6)!==r.flags||h.u16(8)!==r.method||h.u16(26)!==r.n)fail("INVALID_ZIP");
   const start=r.local+30+r.n+h.u16(28),stop=start+r.compressed;
   if(stop>r.limit||name(await read(r.local+30,r.n),r.flags).raw!==r.raw)fail("INVALID_ZIP");
   if(r.flags&8){
    if(stop+12>r.limit)fail("INVALID_ZIP");const dd=await read(stop,Math.min(16,r.limit-stop)),d=view(dd),off=d.u32(0)===0x08074b50?4:0;
    if(off+12>dd.length||d.u32(off)!==r.crc||d.u32(off+4)!==r.compressed||d.u32(off+8)!==r.length)fail("INVALID_ZIP");
   }else if(h.u32(14)!==r.crc||h.u32(18)!==r.compressed||h.u32(22)!==r.length)fail("INVALID_ZIP");
   const packed=await read(start,r.compressed),body=r.method===0?packed:await decompress(packed,r.length);
   if(!(body instanceof Uint8Array)||body.length!==r.length||crc32(body)!==r.crc)fail("ZIP_CRC_MISMATCH");
   return body;
  }});
 }
 return entries;
}
export {readImportZip,openImportZip,MAX_INPUT,MAX_TOTAL,MAX_ENTRY,MAX_ENTRIES,MAX_ARCHIVE,MAX_ARCHIVE_ENTRIES,MAX_ORIGINAL};
