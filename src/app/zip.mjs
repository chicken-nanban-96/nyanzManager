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
export {makeZip,readZip,crc32};
