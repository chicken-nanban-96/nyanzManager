// Bounded local ZIP32 reader for synthetic Markdown import trials. Never extracts to disk.
import {archivePath} from "./import.mjs";
import {crc32} from "../app/zip.mjs";
const MiB=1024*1024,MAX_INPUT=16*MiB,MAX_TOTAL=32*MiB,MAX_ENTRY=8*MiB,MAX_ENTRIES=500;
const fail=code=>{throw Error(code)};
const decode=b=>new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(b);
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
 const name=(p,n,flags)=>{const b=bytes.subarray(p,p+n);if(!(flags&0x800)&&b.some(x=>x>127))fail("ZIP_NAME_ENCODING");const s=decode(b),dir=s.endsWith("/"),key=archivePath(dir?s.slice(0,-1):s);if(!key||/[\u0000-\u001f\u007f:%?#]/.test(key))fail("UNSAFE_ENTRY");return {raw:s,key,dir}};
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
export {readImportZip,MAX_INPUT,MAX_TOTAL,MAX_ENTRY,MAX_ENTRIES};
