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
export {makeZip,crc32};
