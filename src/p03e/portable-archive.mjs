// Owner-only portable archive of a pinned journal graph. No live mutation.
// Storage adapter must expose deterministic names, not user-controlled paths.
// A downloaded folder/ZIP can be restored after every Drive file ID changes.
const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k)),id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x),digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x),int=x=>Number.isSafeInteger(x)&&x>=0;
const ok=data=>({ok:true,data}),no=code=>({ok:false,code}),fail=code=>{throw Error(code)},clone=x=>JSON.parse(JSON.stringify(x));
const planName="nyanz-portable-plan.json",completeName="nyanz-portable-complete.json";
const nameOf=e=>"file-"+e.ref.key+(e.kind==="json"?".json":".bin");
function createPortableArchive({archive,hash,hashBytes,byteSize,now=()=>Date.now(),sourceId,archiveId,withRunLock=fn=>fn(),readProgress=()=>null,writeProgress=()=>{}}){
 if(!id(sourceId)||!id(archiveId)||sourceId===archiveId||!archive||[hash,hashBytes,byteSize,now,withRunLock,readProgress,writeProgress,archive.readText,archive.readBinary,archive.putText,archive.putBinary].some(f=>typeof f!=="function"))fail("INVALID_CONFIG");
 function guard(fn){try{return withRunLock(fn)}catch(e){return no(["BUSY","INTEGRITY_ERROR","SIZE_LIMIT","UNSAFE_ROOT","SOURCE_MISMATCH","OUTCOME_UNKNOWN","NOT_READY","WRITE_FAILED"].includes(e.message)?e.message:"MAINTENANCE")}}
 function ref(r){if(!exact(r,["key","sha256","bytes"])||!id(r.key)||!digest(r.sha256)||!int(r.bytes)||r.bytes<1||r.bytes>24*1024*1024)fail("INTEGRITY_ERROR")}
 function validatePlan(p){
  if(!exact(p,["schema","sourceId","head","snapshotHash","mediaHash","entries"])||p.schema!==1||p.sourceId!==sourceId||!exact(p.head,["generation","manifest"])||!int(p.head.generation)||!digest(p.snapshotHash)||!digest(p.mediaHash)||!Array.isArray(p.entries)||!p.entries.length||p.entries.length>50000)fail("INTEGRITY_ERROR");
  ref(p.head.manifest);const ids=new Set();let total=0;
  for(const e of p.entries){
   if(!plain(e)||!(e.kind==="json"&&exact(e,["kind","ref"])||e.kind==="original"&&exact(e,["kind","ref","meta"])))fail("INTEGRITY_ERROR");ref(e.ref);
   if(ids.has(e.ref.key))fail("INTEGRITY_ERROR");ids.add(e.ref.key);total+=e.ref.bytes;
   if(e.kind==="json"&&e.ref.bytes>2*1024*1024)fail("INTEGRITY_ERROR");
   if(e.kind==="original"){const m=e.meta;if(!exact(m,["id","name","mime","ext","size","sha256"])||!id(m.id)||typeof m.name!=="string"||typeof m.mime!=="string"||!/^[a-z0-9]{1,8}$/.test(m.ext)||m.size!==e.ref.bytes||m.sha256!==e.ref.sha256)fail("INTEGRITY_ERROR")}
  }
  if(total>3*1024**3||!p.entries.some(e=>e.kind==="json"&&JSON.stringify(e.ref)===JSON.stringify(p.head.manifest)))fail("SIZE_LIMIT");
  return p;
 }
 function checked(e,value){
  if(e.kind==="json"){if(typeof value!=="string"||byteSize(value)!==e.ref.bytes||hash(value)!==e.ref.sha256)fail("INTEGRITY_ERROR")}
  else if(!(value instanceof Uint8Array)||value.length!==e.ref.bytes||hashBytes(value)!==e.ref.sha256)fail("INTEGRITY_ERROR");
  return value;
 }
 function readEntry(e){const value=e.kind==="json"?archive.readText(nameOf(e)):archive.readBinary(nameOf(e));return value===null?null:checked(e,value)}
 function getPlan(){const raw=archive.readText(planName);if(raw===null)return null;return {plan:validatePlan(JSON.parse(raw)),planHash:hash(raw)}}
 function done(p){const raw=archive.readText(completeName);if(raw===null)return false;const v=JSON.parse(raw);if(!exact(v,["schema","planHash","generation","files"])||v.schema!==1||v.planHash!==p.planHash||v.generation!==p.plan.head.generation||v.files!==p.plan.entries.length)fail("INTEGRITY_ERROR");return true}
 function capture({sourceJournal,sourcePort,maxFiles=12,budgetMs=150000}={}){
  return guard(()=>{
   if(!sourceJournal||!sourcePort||!int(maxFiles)||maxFiles<1||maxFiles>100||!int(budgetMs)||budgetMs<1000||budgetMs>240000)return no("VALIDATION_ERROR");
   const started=now();let p=getPlan();
   if(!p){
    if(archive.readText(completeName)!==null)fail("INTEGRITY_ERROR");
    const r=sourceJournal.portableInventory();if(!r.ok)return r;
    const plan=validatePlan({schema:1,sourceId,...r.data}),raw=JSON.stringify(plan);
    archive.putText(planName,raw);p=getPlan();if(!p||p.planHash!==hash(raw))fail("OUTCOME_UNKNOWN");
   }
   const {plan,planHash}=p,total=plan.entries.length;
   const status=(progress,complete)=>ok({complete,progress,total,sourceGeneration:plan.head.generation,planHash});
   if(done(p))return status(total,true);
   const checkpoint=readProgress();let progress=checkpoint?.planHash===planHash&&int(checkpoint.progress)&&checkpoint.progress<=total?checkpoint.progress:0;
   // The archive file itself is authoritative. Existing copies are verified
   // and reused; no existing destination file is ever overwritten.
   let count=0,longest=0;
   while(progress<total&&count<maxFiles){
    const elapsed=now()-started;if(count&&(elapsed>=budgetMs||budgetMs-elapsed<Math.max(10000,Math.ceil(longest*1.5))))break;
    const before=now(),e=plan.entries[progress];let value=readEntry(e);
    if(value===null){
     if(typeof archive.copyFrom==="function"){
      // Provider-side copy can avoid reading all bytes from source to GAS.
      // Adapter must verify source ownership, parent and MIME before copying.
      archive.copyFrom(nameOf(e),e,sourceId);
     }else{
      value=sourcePort.withLock(()=>e.kind==="json"?sourcePort.getBlob(e.ref.key):sourcePort.getOriginal(e.ref,e.meta));checked(e,value);
      if(e.kind==="json")archive.putText(nameOf(e),value);else archive.putBinary(nameOf(e),value,e.meta.mime);
     }
     if(readEntry(e)===null)fail("WRITE_FAILED");
    }
    progress++;count++;longest=Math.max(longest,now()-before);writeProgress({planHash,progress});
   }
   if(progress<total)return status(progress,false);
   const raw=JSON.stringify({schema:1,planHash,generation:plan.head.generation,files:total});archive.putText(completeName,raw);
   if(!done(p))fail("OUTCOME_UNKNOWN");return status(total,true);
  });
 }
 // Restore the old immutable graph by old ID encoded in its archive filename.
 // The restored Drive IDs are not used as logical references; the existing
 // journal validates every hash, then writes fresh references to a NEW root.
 function openReadPort(){
  const p=getPlan();if(!p||!done(p))fail("NOT_READY");const byKey=new Map(p.plan.entries.map(e=>[e.ref.key,e]));
  function get(key,kind){const e=byKey.get(key);if(!e||e.kind!==kind)fail("INTEGRITY_ERROR");const v=readEntry(e);if(v===null)fail("INTEGRITY_ERROR");return v}
  return {withLock:fn=>fn(),readHead:()=>clone(p.plan.head),getBlob:key=>get(key,"json"),getOriginal:(r,m)=>{const e=byKey.get(r.key);if(!e||JSON.stringify(e.ref)!==JSON.stringify(r)||JSON.stringify(e.meta)!==JSON.stringify(Object.fromEntries(["id","name","mime","ext","size","sha256"].map(k=>[k,m?.[k]]))))fail("INTEGRITY_ERROR");return get(r.key,"original")},putBlob:()=>fail("UNSAFE_ROOT"),putOriginal:()=>fail("UNSAFE_ROOT"),writeHead:()=>fail("UNSAFE_ROOT"),plan:clone(p.plan)};
 }
 function verify({makeJournal}={}){
  return guard(()=>{
   const port=openReadPort(),journal=makeJournal(port),r=journal.readCurrent({metadataOnly:true});
   if(!r.ok)return r;
   if(r.data.generation!==port.plan.head.generation||hash(JSON.stringify(r.data.snapshot))!==port.plan.snapshotHash||hash(JSON.stringify(r.data.media))!==port.plan.mediaHash)fail("INTEGRITY_ERROR");
   // Originals are verified individually during copy and again during restore.
   return ok({sourceGeneration:r.data.generation,originals:r.data.media.length,snapshotHash:port.plan.snapshotHash,mediaHash:port.plan.mediaHash});
  });
 }
 function restoreStep({destinationId,destinationJournal,emptyDestination,makeJournal,maxFiles=8,budgetMs=150000}={}){
  return guard(()=>{
   if(!id(destinationId)||[sourceId,archiveId].includes(destinationId)||typeof emptyDestination!=="function"||!destinationJournal||!int(maxFiles)||maxFiles<1||maxFiles>100||!int(budgetMs)||budgetMs<1000||budgetMs>240000)return no("UNSAFE_ROOT");
   const started=now(),port=openReadPort(),journal=makeJournal(port),r=journal.readCurrent({metadataOnly:true});if(!r.ok)return r;
   const {snapshot,media,generation}=r.data;
   if(generation!==port.plan.head.generation||hash(JSON.stringify(snapshot))!==port.plan.snapshotHash||hash(JSON.stringify(media))!==port.plan.mediaHash)fail("INTEGRITY_ERROR");
   const opts={emptyDestination},init=destinationJournal.initializeStep(snapshot,media,null,opts);
   if(!init.ok||init.data.complete)return init;
   let result=init,steps=0,longest=0;
   while(!result.data.complete&&steps<maxFiles){
    const elapsed=now()-started;if(steps&&(elapsed>=budgetMs||budgetMs-elapsed<Math.max(10000,Math.ceil(longest*1.5))))break;
    const before=now(),next=result.data.next;let original=null;
    if(next!==null){const o=journal.readOriginal(next,generation);if(!o.ok)return o;original=o.data}
    const previous=result.data.progress;result=destinationJournal.initializeStep(snapshot,media,original,opts);if(!result.ok)return result;
    steps++;longest=Math.max(longest,now()-before);
    if(!result.data.complete&&result.data.progress<=previous)break;
   }
   return result;
  });
 }
 return {capture,openReadPort,verify,restoreStep};
}
export {createPortableArchive};
