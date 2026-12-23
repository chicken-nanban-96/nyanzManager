// Private staged originals, independent of the shared-record manifest.
const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x),gen=x=>Number.isSafeInteger(x)&&x>=0,digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const actors=["fixture-admin","fixture-member"],types=["image/png","image/jpeg","image/gif","image/heic","image/heif","image/avif","application/pdf","video/mp4","video/quicktime","audio/mp4"],chunkBytes=65536,maxFile=12*1024*1024,maxTotal=24*1024*1024;
const fail=code=>{throw Error(code)};
function createStagingStore({port,mode,hash,byteSize,detectMedia}){
 if(mode!=="SYNTHETIC_ONLY"||!port||[hash,byteSize,detectMedia,port.readStageHead,port.writeStageHead].some(f=>typeof f!=="function"))fail("DISABLED");
 const hex=b=>Array.from(b,v=>v.toString(16).padStart(2,"0")).join("");
 function read(ref){
  if(!exact(ref,["key","sha256","bytes"])||!id(ref.key)||!digest(ref.sha256)||!gen(ref.bytes)||ref.bytes>2*1024*1024)fail("INTEGRITY_ERROR");
  const raw=port.getBlob(ref.key);if(typeof raw!=="string"||byteSize(raw)!==ref.bytes||hash(raw)!==ref.sha256)fail("INTEGRITY_ERROR");
  try{return JSON.parse(raw)}catch{fail("INTEGRITY_ERROR")}
 }
 function put(value){
  const raw=JSON.stringify(value),bytes=byteSize(raw),sha256=hash(raw);if(bytes>2*1024*1024||!digest(sha256))fail("SIZE_LIMIT");
  const ref={key:port.putBlob(raw),sha256,bytes};if(JSON.stringify(read(ref))!==raw)fail("INTEGRITY_ERROR");return ref;
 }
 function validate(m){
  if(!plain(m)||!actors.includes(m.actor)||!id(m.id)||!m.id.startsWith("local-"+m.actor+"-")||typeof m.name!=="string"||!m.name.length||m.name.length>180||/[\x00-\x1f\x7f\\/]/.test(m.name)||!types.includes(m.mime)||!gen(m.size)||m.size<1||m.size>maxFile||!gen(m.received)||m.received>m.size||typeof m.ready!=="boolean"||!gen(m.touched)||m.ready&&m.received!==m.size||!m.ready&&m.ext!==null)fail("INTEGRITY_ERROR");
 }
 function open(){
  const head=port.readStageHead(),old=new Map(),pending=new Map();
  if(head!==null){
   if(!exact(head,["generation","manifest"])||!gen(head.generation)||head.generation<1)fail("INTEGRITY_ERROR");
   const manifest=read(head.manifest);if(!exact(manifest,["generation","entries"])||manifest.generation!==head.generation||!Array.isArray(manifest.entries)||manifest.entries.length>100)fail("INTEGRITY_ERROR");
   let total=0;
   for(const m of manifest.entries){
    if(!exact(m,["id","actor","name","mime","size","received","ready","touched","ext","chunks"]))fail("INTEGRITY_ERROR");validate(m);
    if(old.has(m.id)||(total+=m.size)>maxTotal||!Array.isArray(m.chunks)||m.chunks.length!==Math.ceil(m.received/chunkBytes))fail("INTEGRITY_ERROR");
    const bytes=new Uint8Array(m.size);let offset=0;
    for(const ref of m.chunks){const c=read(ref),n=Math.min(chunkBytes,m.received-offset);if(!exact(c,["id","offset","hex"])||c.id!==m.id||c.offset!==offset||typeof c.hex!=="string"||c.hex.length!==2*n||!/^[0-9a-f]+$/.test(c.hex))fail("INTEGRITY_ERROR");for(let i=0;i<n;i++)bytes[offset+i]=parseInt(c.hex.slice(2*i,2*i+2),16);offset+=n}
    if(m.ready){const t=detectMedia(bytes,m.mime);if(!t||t.mime!==m.mime||t.ext!==m.ext)fail("INTEGRITY_ERROR")}
    old.set(m.id,m);pending.set(m.id,{id:m.id,actor:m.actor,name:m.name,mime:m.mime,bytes,received:m.received,ready:m.ready,touched:m.touched,...(m.ready?{ext:m.ext}:{})});
   }
  }
  let saved=false;
  function save(){
   if(saved)fail("INTEGRITY_ERROR");saved=true;
   if(JSON.stringify(port.readStageHead())!==JSON.stringify(head))fail("STALE_GENERATION");
   if(pending.size>100)fail("SIZE_LIMIT");let total=0;const entries=[];
   for(const [key,x] of pending){
    if(!(x.bytes instanceof Uint8Array)||key!==x.id)fail("INTEGRITY_ERROR");
    const m={id:x.id,actor:x.actor,name:x.name,mime:x.mime,size:x.bytes.length,received:x.received,ready:x.ready,touched:x.touched,ext:x.ext??null};validate(m);
    if((total+=m.size)>maxTotal)fail("SIZE_LIMIT");if(m.ready){const t=detectMedia(x.bytes,m.mime);if(!t||t.mime!==m.mime||t.ext!==m.ext)fail("INTEGRITY_ERROR")}
    const prior=old.get(key),chunks=[];
    for(let offset=0;offset<m.received;offset+=chunkBytes){const v={id:key,offset,hex:hex(x.bytes.subarray(offset,Math.min(offset+chunkBytes,m.received)))},ref=prior?.chunks[offset/chunkBytes];chunks.push(ref&&hash(JSON.stringify(v))===ref.sha256?ref:put(v))}
    entries.push({...m,chunks});
   }
   const generation=(head?.generation??0)+1,next={generation,manifest:put({generation,entries})};
   try{port.writeStageHead(next)}catch{try{if(JSON.stringify(port.readStageHead())===JSON.stringify(next))return}catch{}fail("OUTCOME_UNKNOWN")}
   if(JSON.stringify(port.readStageHead())!==JSON.stringify(next))fail("OUTCOME_UNKNOWN");
  }
  return {pending,save};
 }
 return {open};
}
export {createStagingStore};
