// ZIP32 store-only writer for synthetic backup bundles. No extraction.
function crc32(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0}
function makeZip(entries,encode=s=>new TextEncoder().encode(s)){
 if(!(entries instanceof Map)||entries.size<1||entries.size>1000)throw Error("ZIP_ENTRY_LIMIT");
 const local=[],central=[];let offset=0,centralSize=0;
 const header=(length)=>{const b=new Uint8Array(length),d=new DataView(b.buffer);return {b,u16:(i,v)=>d.setUint16(i,v,true),u32:(i,v)=>d.setUint32(i,v,true)}};
 for(const [path,bytes] of entries){
  if(typeof path!=="string"||! /^(?:manifest\.json|data\/[a-z]+\.json|media\/[A-Za-z0-9_-]{1,100}\.bin)$/.test(path)||!(bytes instanceof Uint8Array))throw Error("ZIP_INVALID_ENTRY");
  const name=encode(path),size=bytes.length,crc=crc32(bytes);
  if(offset+30+name.length+size>32*1024*1024)throw Error("ZIP_SIZE_LIMIT");
  const l=header(30);l.u32(0,0x04034b50);l.u16(4,20);l.u16(6,0x800);l.u16(12,0x21);l.u32(14,crc);l.u32(18,size);l.u32(22,size);l.u16(26,name.length);local.push(l.b,name,bytes);
  const c=header(46);c.u32(0,0x02014b50);c.u16(4,20);c.u16(6,20);c.u16(8,0x800);c.u16(14,0x21);c.u32(16,crc);c.u32(20,size);c.u32(24,size);c.u16(28,name.length);c.u32(42,offset);central.push(c.b,name);
  offset+=30+name.length+size;centralSize+=46+name.length;
 }
 const e=header(22);e.u32(0,0x06054b50);e.u16(8,entries.size);e.u16(10,entries.size);e.u32(12,centralSize);e.u32(16,offset);
 const out=new Uint8Array(offset+centralSize+22);let pos=0;for(const chunk of [...local,...central,e.b]){out.set(chunk,pos);pos+=chunk.length}return out
}
// Strict reader for our own store-only ZIP format; never extracts files to disk.
function readZip(bytes,decode=b=>new TextDecoder("utf-8",{fatal:true}).decode(b)){
 const bad=()=>{throw Error("INVALID_ZIP")};if(!(bytes instanceof Uint8Array)||bytes.length<22||bytes.length>34*1024*1024)bad();
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),u16=i=>v.getUint16(i,true),u32=i=>v.getUint32(i,true),end=bytes.length-22;
 if(u32(end)!==0x06054b50||u16(end+4)||u16(end+6)||u16(end+20))bad();
 const count=u16(end+10),size=u32(end+12),base=u32(end+16);if(!count||count>1000||u16(end+8)!==count||base+size!==end)bad();
 let c=base,local=0;const entries=new Map();
 for(let i=0;i<count;i++){
  if(c+46>end||u32(c)!==0x02014b50||u16(c+8)!==0x800||u16(c+10)!==0||u16(c+30)||u16(c+32)||u16(c+34)||u32(c+42)!==local)bad();
  const crc=u32(c+16),n=u32(c+24),len=u16(c+28);if(!len||len>200||u32(c+20)!==n||c+46+len>end||local+30+len+n>base)bad();
  const path=decode(bytes.subarray(c+46,c+46+len));if(!/^(?:manifest\.json|data\/[a-z]+\.json|media\/[A-Za-z0-9_-]{1,100}\.bin)$/.test(path)||entries.has(path))bad();
  if(u32(local)!==0x04034b50||u16(local+6)!==0x800||u16(local+8)||u32(local+14)!==crc||u32(local+18)!==n||u32(local+22)!==n||u16(local+26)!==len||u16(local+28)||decode(bytes.subarray(local+30,local+30+len))!==path)bad();
  const body=bytes.slice(local+30+len,local+30+len+n);if(crc32(body)!==crc)bad();entries.set(path,body);
  local+=30+len+n;c+=46+len;
 }
 if(local!==base||c!==end||!entries.has("manifest.json"))bad();return entries
}
// Blob-based store-only ZIP32 for a verified backup. No full-sized output Uint8Array copy.
const backupMax=256*1024*1024;
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);return c>>>0});
function backupZipBlob(entries){
 if(!(entries instanceof Map)||entries.size<2||entries.size>10002)throw Error("SIZE_LIMIT");
 const local=[],central=[],encode=s=>new TextEncoder().encode(s);let offset=0,centralSize=0,total=0;
 const header=length=>{const b=new Uint8Array(length),d=new DataView(b.buffer);return {b,u16:(i,v)=>d.setUint16(i,v,true),u32:(i,v)=>d.setUint32(i,v,true)}};
 for(const [path,bytes] of entries){
  if(!/^(?:manifest\.json|data\/snapshot\.json|media\/[A-Za-z0-9_-]{1,100}\.bin)$/.test(path)||!(bytes instanceof Uint8Array))throw Error("INTEGRITY_ERROR");
  if((total+=bytes.length)>backupMax+8*1024*1024)throw Error("SIZE_LIMIT");
  const name=encode(path),size=bytes.length;let c=0xffffffff;for(const b of bytes)c=(c>>>8)^crcTable[(c^b)&255];const crc=(c^0xffffffff)>>>0;
  const l=header(30);l.u32(0,0x04034b50);l.u16(4,20);l.u16(6,0x800);l.u16(12,0x21);l.u32(14,crc);l.u32(18,size);l.u32(22,size);l.u16(26,name.length);local.push(l.b,name,bytes);
  const d=header(46);d.u32(0,0x02014b50);d.u16(4,20);d.u16(6,20);d.u16(8,0x800);d.u16(14,0x21);d.u32(16,crc);d.u32(20,size);d.u32(24,size);d.u16(28,name.length);d.u32(42,offset);central.push(d.b,name);
  offset+=30+name.length+size;centralSize+=46+name.length;
 }
 const e=header(22);e.u32(0,0x06054b50);e.u16(8,entries.size);e.u16(10,entries.size);e.u32(12,centralSize);e.u32(16,offset);
 return new Blob([...local,...central,e.b],{type:"application/zip"});
}
async function prepareBackupZip(call,progress=()=>{}){
 const no=code=>({ok:false,code}),gen=v=>Number.isSafeInteger(v)&&v>=0,sha=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v),encode=s=>new TextEncoder().encode(s);
 const hash=async b=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
 try{
  if(!globalThis.crypto?.subtle||typeof Blob!=="function")return no("UNSUPPORTED");
  const z=await call("backup.exportManifest",{});if(!z.ok)return z;const m=z.data;
  if(!m||!gen(m.backupGeneration)||!gen(m.sourceGeneration)||!Number.isFinite(Date.parse(m.createdAt))||!sha(m.snapshotHash)||!sha(m.mediaHash)||!gen(m.snapshotUnits)||m.snapshotUnits<1||m.snapshotUnits>64*1024*1024||!gen(m.snapshotBytes)||m.snapshotBytes<1||!Array.isArray(m.media)||m.media.length>10000||m.originals!==m.media.length)return no("INTEGRITY_ERROR");
  const ids=new Set(),meta=[];let total=m.snapshotBytes;
  for(const a of m.media){
   if(!a||typeof a.id!=="string"||!/^local-[A-Za-z0-9_-]{1,94}$/.test(a.id)||ids.has(a.id)||typeof a.name!=="string"||!a.name||a.name.length>180||/[\x00-\x1f\x7f\\/]/.test(a.name)||typeof a.mime!=="string"||typeof a.ext!=="string"||!gen(a.size)||a.size<1||a.size>24*1024*1024||!sha(a.sha256))return no("INTEGRITY_ERROR");
   ids.add(a.id);meta.push({id:a.id,name:a.name,mime:a.mime,ext:a.ext,size:a.size,sha256:a.sha256});total+=a.size;
  }
  if(total>backupMax)return no("SIZE_LIMIT");
  meta.sort((a,b)=>a.id.localeCompare(b.id));if(await hash(encode(JSON.stringify(meta)))!==m.mediaHash)return no("INTEGRITY_ERROR");
  const generation=m.backupGeneration,parts=[];
  for(let offset=0;offset<m.snapshotUnits;offset+=512*1024){
   const r=await call("backup.exportSnapshot",{generation,offset});if(!r.ok)return r;const p=r.data,n=Math.min(512*1024,m.snapshotUnits-offset);
   if(!p||p.generation!==generation||p.offset!==offset||typeof p.text!=="string"||p.text.length!==n||p.eof!==(offset+n===m.snapshotUnits))return no("INTEGRITY_ERROR");
   parts.push(p.text);progress(0,total);
  }
  const snapshot=encode(parts.join(""));parts.length=0;if(snapshot.length!==m.snapshotBytes||await hash(snapshot)!==m.snapshotHash)return no("INTEGRITY_ERROR");
  const entries=new Map([["data/snapshot.json",snapshot]]);let done=snapshot.length;progress(done,total);
  for(const a of meta){
   const bytes=new Uint8Array(a.size);
   for(let offset=0;offset<a.size;offset+=1024*1024){
    const r=await call("backup.exportOriginal",{generation,id:a.id,offset});if(!r.ok)return r;
    const p=r.data,n=Math.min(1024*1024,a.size-offset);
    if(!p||p.generation!==generation||p.id!==a.id||p.offset!==offset||typeof p.hex!=="string"||p.hex.length!==2*n||!/^[0-9a-f]+$/.test(p.hex)||p.eof!==(offset+n===a.size))return no("INTEGRITY_ERROR");
    for(let i=0;i<n;i++)bytes[offset+i]=parseInt(p.hex.slice(2*i,2*i+2),16);
    progress(done+offset+n,total);
   }
   if(await hash(bytes)!==a.sha256)return no("INTEGRITY_ERROR");
   entries.set("media/"+a.id+".bin",bytes);done+=a.size;
  }
  // Last request revalidates generation and index, including when the backup had no originals.
  const last=await call("backup.exportManifest",{});if(!last.ok)return last;if(last.data?.backupGeneration!==generation)return no("STALE_GENERATION");
  if(last.data?.snapshotHash!==m.snapshotHash||last.data?.mediaHash!==m.mediaHash)return no("INTEGRITY_ERROR");
  entries.set("manifest.json",encode(JSON.stringify({schema:"nyanz-backup-zip-v1",backupGeneration:generation,sourceGeneration:m.sourceGeneration,createdAt:m.createdAt,snapshot:{path:"data/snapshot.json",size:snapshot.length,sha256:m.snapshotHash},mediaHash:m.mediaHash,media:meta.map(a=>({...a,path:"media/"+a.id+".bin"}))},null,2)));
  return {ok:true,code:"OK",data:{blob:backupZipBlob(entries),generation,originals:meta.length}};
 }catch(e){return no(["SIZE_LIMIT","INTEGRITY_ERROR"].includes(e.message)?e.message:"EXPORT_FAILED")}
}
export {makeZip,readZip,crc32,prepareBackupZip};
