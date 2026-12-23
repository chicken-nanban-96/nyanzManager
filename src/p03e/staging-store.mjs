// Private staged originals, independent of the shared-record manifest.
const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x),gen=x=>Number.isSafeInteger(x)&&x>=0,digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const actors=["fixture-admin","fixture-member"],types=["image/png","image/jpeg","image/gif","image/heic","image/heif","image/avif","application/pdf","video/mp4","video/quicktime","audio/mp4"],chunkBytes=65536,maxTotal=24*1024*1024;
const fail=code=>{throw Error(code)};
function createStagingStore({port,mode,hash,byteSize,detectMedia,maxOriginalBytes=12*1024*1024}){
 const maxFile=maxOriginalBytes;if(!gen(maxFile)||maxFile<1||maxFile>maxTotal)fail("SIZE_LIMIT");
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
 // The persistent manifest is unchanged. Read old pieces only when their
 // bytes are requested; finish and publication still validate the full original.
 function open(){
  const head=port.readStageHead(),pending=new Map(),parts=new Map();
  function refOK(ref){return exact(ref,["key","sha256","bytes"])&&id(ref.key)&&digest(ref.sha256)&&gen(ref.bytes)&&ref.bytes<=2*1024*1024}
  function addRow(m,refs=[]){
   const x={id:m.id,actor:m.actor,name:m.name,mime:m.mime,size:m.size,received:m.received,ready:m.ready,touched:m.touched,...(m.ready?{ext:m.ext}:{})},p={refs:[...refs],dirty:new Map(),materialized:null,baseReceived:m.received};
   parts.set(x.id,p);pending.set(x.id,x);
   Object.defineProperty(x,"bytes",{enumerable:true,get(){
    if(p.materialized)return p.materialized;
    const bytes=new Uint8Array(x.size);
    for(let i=0;i<Math.ceil(x.received/chunkBytes);i++){const b=piece(x,i),n=Math.min(chunkBytes,x.received-i*chunkBytes);if(b.length!==n)fail("INTEGRITY_ERROR");bytes.set(b,i*chunkBytes)}
    if(x.ready){const t=detectMedia(bytes,x.mime);if(!t||t.mime!==x.mime||t.ext!==x.ext)fail("INTEGRITY_ERROR")}
    p.materialized=bytes;return bytes;
   }});
   return x;
  }
  function piece(x,index){
   const p=parts.get(x.id);if(!p)fail("INTEGRITY_ERROR");
   if(p.dirty.has(index))return p.dirty.get(index);
   const ref=p.refs[index],offset=index*chunkBytes,n=Math.min(chunkBytes,p.baseReceived-offset);
   if(!ref||n<1)fail("INTEGRITY_ERROR");const c=read(ref);
   if(!exact(c,["id","offset","hex"])||c.id!==x.id||c.offset!==offset||typeof c.hex!=="string"||c.hex.length!==2*n||!/^[0-9a-f]+$/.test(c.hex))fail("INTEGRITY_ERROR");
   const b=new Uint8Array(n);for(let j=0;j<n;j++)b[j]=parseInt(c.hex.slice(2*j,2*j+2),16);return b;
  }
  if(head!==null){
   if(!exact(head,["generation","manifest"])||!gen(head.generation)||head.generation<1)fail("INTEGRITY_ERROR");
   const manifest=read(head.manifest);if(!exact(manifest,["generation","entries"])||manifest.generation!==head.generation||!Array.isArray(manifest.entries)||manifest.entries.length>100)fail("INTEGRITY_ERROR");
   let total=0;
   for(const m of manifest.entries){
    if(!exact(m,["id","actor","name","mime","size","received","ready","touched","ext","chunks"]))fail("INTEGRITY_ERROR");validate(m);
    if(pending.has(m.id)||(total+=m.size)>maxTotal||!Array.isArray(m.chunks)||m.chunks.length!==Math.ceil(m.received/chunkBytes)||!m.chunks.every(refOK))fail("INTEGRITY_ERROR");
    addRow(m,m.chunks);
   }
  }
  function create(m){if(pending.has(m.id))fail("INTEGRITY_ERROR");validate({...m,ext:null});return addRow({...m,ext:null})}
  function compare(x,offset,hexText){
   const end=offset+hexText.length/2;if(offset<0||end>x.received)return false;
   let at=offset;while(at<end){const i=Math.floor(at/chunkBytes),b=piece(x,i),start=at%chunkBytes,n=Math.min(end-at,b.length-start);if(n<1)fail("INTEGRITY_ERROR");if(hex(b.subarray(start,start+n))!==hexText.slice(2*(at-offset),2*(at-offset+n)))return false;at+=n}return true;
  }
  function append(x,offset,hexText){
   const p=parts.get(x.id);if(!p||x.ready||offset!==x.received||offset+hexText.length/2>x.size)fail("INTEGRITY_ERROR");
   const end=offset+hexText.length/2;let at=offset;p.materialized=null;
   while(at<end){const i=Math.floor(at/chunkBytes),start=at%chunkBytes,n=Math.min(end-at,chunkBytes-start),b=new Uint8Array(start+n);if(start){const prior=piece(x,i);if(prior.length!==start)fail("INTEGRITY_ERROR");b.set(prior)}for(let j=0;j<n;j++)b[start+j]=parseInt(hexText.slice(2*(at-offset+j),2*(at-offset+j)+2),16);p.dirty.set(i,b);at+=n}
   x.received=end;
  }
  let saved=false;
  function save(){
   if(saved)fail("INTEGRITY_ERROR");saved=true;
   if(JSON.stringify(port.readStageHead())!==JSON.stringify(head))fail("STALE_GENERATION");
   if(pending.size>100)fail("SIZE_LIMIT");let total=0;const entries=[];
   for(const [key,x] of pending){
    const p=parts.get(key);if(!p||key!==x.id)fail("INTEGRITY_ERROR");
    const m={id:x.id,actor:x.actor,name:x.name,mime:x.mime,size:x.size,received:x.received,ready:x.ready,touched:x.touched,ext:x.ext??null};validate(m);if((total+=m.size)>maxTotal)fail("SIZE_LIMIT");
    const chunks=[];
    for(let i=0;i<Math.ceil(m.received/chunkBytes);i++){
     const b=p.dirty.get(i),offset=i*chunkBytes,n=Math.min(chunkBytes,m.received-offset);
     if(b){if(b.length!==n)fail("INTEGRITY_ERROR");chunks.push(put({id:key,offset,hex:hex(b)}))}
     else{const ref=p.refs[i];if(!refOK(ref)||n!==Math.min(chunkBytes,p.baseReceived-offset))fail("INTEGRITY_ERROR");chunks.push(ref)}
    }
    entries.push({...m,chunks});
   }
   const generation=(head?.generation??0)+1,next={generation,manifest:put({generation,entries})};
   try{port.writeStageHead(next)}catch{try{if(JSON.stringify(port.readStageHead())===JSON.stringify(next))return}catch{}fail("OUTCOME_UNKNOWN")}
   if(JSON.stringify(port.readStageHead())!==JSON.stringify(next))fail("OUTCOME_UNKNOWN");
  }
  const referenceInventory=()=>({generation:head?.generation??0,refs:head?[head.manifest,...[...parts.values()].flatMap(p=>p.refs)]:[]});
  return {pending,create,compare,append,save,referenceInventory};
 }
 return {open};
}
export {createStagingStore};
