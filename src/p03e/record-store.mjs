// Record-oriented persistence candidate. Uses the existing locked immutable Drive port.
// Not wired into LIVE. An owner must explicitly initialize a distinct empty test root.
// One JSON per record revision; history is the previous-record ref, not a full snapshot.
const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x),int=x=>Number.isSafeInteger(x)&&x>=0;
const digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x),clone=x=>JSON.parse(JSON.stringify(x)),exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code}),fail=code=>{throw Error(code)};
const cmp=(a,b)=>a===b?0:a>b?-1:1;
function createRecordStore({port,hash,byteSize,project,maxBytes=2*1024*1024,pageSize=128}){
 if(!port||[hash,byteSize,project,port.withLock,port.readHead,port.writeHead,port.getBlob,port.putBlob].some(f=>typeof f!=="function")||!int(pageSize)||pageSize<8||pageSize>256)fail("INVALID_CONFIG");
 const lock=fn=>{try{return port.withLock(fn)}catch(e){return no(["BUSY","INTEGRITY_ERROR","VALIDATION_ERROR","SIZE_LIMIT","WRITE_FAILED","OUTCOME_UNKNOWN","ALREADY_INITIALIZED"].includes(e.message)?e.message:"MAINTENANCE")}};
 function checkRef(r){if(!exact(r,["key","bytes","sha256"])||!id(r.key)||!int(r.bytes)||r.bytes<1||r.bytes>maxBytes||!digest(r.sha256))fail("INTEGRITY_ERROR")}
 function read(r){checkRef(r);const t=port.getBlob(r.key);if(typeof t!=="string"||byteSize(t)!==r.bytes||hash(t)!==r.sha256)fail("INTEGRITY_ERROR");return JSON.parse(t)}
 function put(v){const t=JSON.stringify(v),bytes=byteSize(t);if(bytes>maxBytes)fail("SIZE_LIMIT");const r={key:port.putBlob(t),bytes,sha256:hash(t)};if(JSON.stringify(read(r))!==t)fail("INTEGRITY_ERROR");return r}
 const empty=()=>({schema:1,generation:0,lookup:{},lists:{},ops:{}});
 const bucket=(type,key)=>type+"-"+hash(key).slice(0,2);
 const opBucket=key=>hash(key).slice(0,2);
 function current(){const h=port.readHead();if(!exact(h,["generation","manifest"])||!int(h.generation))fail("INTEGRITY_ERROR");const m=read(h.manifest);if(!(exact(m,["schema","generation","lookup","lists","ops"])||exact(m,["schema","generation","lookup","lists","ops","migration"]))||m.schema!==1||m.generation!==h.generation||!plain(m.lookup)||!plain(m.lists)||!plain(m.ops))fail("INTEGRITY_ERROR");return {h,m}}
 function publish(m){const h={generation:m.generation,manifest:put(m)};try{port.writeHead(h)}catch{try{if(JSON.stringify(port.readHead())===JSON.stringify(h))return true}catch{}return false}return JSON.stringify(port.readHead())===JSON.stringify(h)}
 function mapAt(map,key){const ref=Object.hasOwn(map,key)?map[key]:null;if(!ref)return Object.create(null);const value=read(ref);if(!plain(value))fail("INTEGRITY_ERROR");return Object.assign(Object.create(null),value)}
 function rowOf(record){if(!plain(record)||!id(record.id)||!id(record.type)||!int(record.revision)||record.revision<1)fail("VALIDATION_ERROR");const v=project(clone(record));if(!exact(v,["sort","fields"])||typeof v.sort!=="string"||v.sort.length>100||!plain(v.fields)||byteSize(JSON.stringify(v.fields))>8192)fail("VALIDATION_ERROR");return {id:record.id,revision:record.revision,key:v.sort+"|"+record.id,fields:v.fields}}
 function checkEntry(e,type,key){if(!exact(e,["id","type","revision","sort","ref"])||e.id!==key||e.type!==type||!int(e.revision)||e.revision<1||typeof e.sort!=="string")fail("INTEGRITY_ERROR");checkRef(e.ref)}
 function payload(entry){const v=read(entry.ref);if(!exact(v,["schema","record","previous"])||v.schema!==1||v.record?.id!==entry.id||v.record?.type!==entry.type||v.record?.revision!==entry.revision||v.previous!==null&&!plain(v.previous))fail("INTEGRITY_ERROR");if(v.previous)checkRef(v.previous);return v}
 function pageMeta(rows,ref){return {first:rows[0].key,last:rows.at(-1).key,count:rows.length,ref}}
 function listDir(m,type){const pages=Object.hasOwn(m.lists,type)?m.lists[type]:[];if(!Array.isArray(pages))fail("INTEGRITY_ERROR");let last=null;for(const p of pages){if(!exact(p,["first","last","count","ref"])||typeof p.first!=="string"||typeof p.last!=="string"||cmp(p.first,p.last)>0||!int(p.count)||p.count<1||p.count>pageSize||last!==null&&cmp(last,p.first)>=0)fail("INTEGRITY_ERROR");checkRef(p.ref);last=p.last}return pages}
 function readPage(p){const rows=read(p.ref);if(!Array.isArray(rows)||rows.length!==p.count||rows[0]?.key!==p.first||rows.at(-1)?.key!==p.last||rows.some((r,i)=>!exact(r,["id","revision","key","fields"])||!id(r.id)||!int(r.revision)||typeof r.key!=="string"||!plain(r.fields)||i&&cmp(rows[i-1].key,r.key)>=0))fail("INTEGRITY_ERROR");return rows}
 function pageAt(dir,key){const i=dir.findIndex(p=>cmp(key,p.last)<=0);return i<0?Math.max(0,dir.length-1):i}
 function persistPage(rows){const ref=put(rows);return pageMeta(rows,ref)}
 function changeList(m,type,oldSort,row){
  const dir=listDir(m,type).slice();let pending=null;
  if(oldSort!==null){
   if(!dir.length)fail("INTEGRITY_ERROR");const i=pageAt(dir,oldSort),rows=readPage(dir[i]),at=rows.findIndex(r=>r.key===oldSort&&r.id===row.id);
   if(at<0)fail("INTEGRITY_ERROR");rows.splice(at,1);
   // Same sort key: one read and one write, independent of total record count.
   if(oldSort===row.key){rows.push(row);rows.sort((a,b)=>cmp(a.key,b.key));dir[i]=persistPage(rows);m.lists[type]=dir;return}
   // Delay rewriting a changed page until the target page is known.
   if(rows.length){pending={i,rows};dir[i]={...dir[i],first:rows[0].key,last:rows.at(-1).key,count:rows.length}}
   else dir.splice(i,1);
  }
  if(!dir.length){m.lists[type]=[persistPage([row])];return}
  const i=pageAt(dir,row.key);let rows=pending?.i===i?pending.rows:readPage(dir[i]);
  if(pending&&pending.i!==i)dir[pending.i]=persistPage(pending.rows);
  if(rows.some(r=>r.id===row.id||r.key===row.key))fail("INTEGRITY_ERROR");
  rows.push(row);rows.sort((a,b)=>cmp(a.key,b.key));
  const replacement=rows.length<=pageSize?[persistPage(rows)]:[persistPage(rows.slice(0,Math.ceil(rows.length/2))),persistPage(rows.slice(Math.ceil(rows.length/2)))];
  dir.splice(i,1,...replacement);m.lists[type]=dir;
 }
 // Fixture-only initial load. Real migration must stage bounded batches in a separate root.
 function initialize(records=[]){return lock(()=>{
  if(port.readHead()!==null)return no("ALREADY_INITIALIZED");if(!Array.isArray(records))return no("VALIDATION_ERROR");
  const m=empty(),buckets=new Map(),rowsByType=new Map(),seen=new Set();
  for(const r of records){const row=rowOf(r),key=bucket(r.type,r.id);if(seen.has(r.id))fail("VALIDATION_ERROR");seen.add(r.id);
   const ref=put({schema:1,record:clone(r),previous:null}),e={id:r.id,type:r.type,revision:r.revision,sort:row.key,ref};
   if(!buckets.has(key))buckets.set(key,Object.create(null));buckets.get(key)[r.id]=e;
   if(!rowsByType.has(r.type))rowsByType.set(r.type,[]);rowsByType.get(r.type).push(row);
  }
  for(const [key,rows] of buckets)m.lookup[key]=put(rows);
  for(const [type,rows] of rowsByType){rows.sort((a,b)=>cmp(a.key,b.key));const pages=[];for(let i=0;i<rows.length;i+=pageSize)pages.push(persistPage(rows.slice(i,i+pageSize)));m.lists[type]=pages}
  return publish(m)?ok({generation:0,records:records.length}):no("OUTCOME_UNKNOWN");
 })}
 function ready(m){return !m.migration||m.migration.complete===true}
 function get(type,key){return lock(()=>{if(!id(type)||!id(key))return no("VALIDATION_ERROR");const {m}=current();if(!ready(m))return no("IMPORT_IN_PROGRESS");const e=mapAt(m.lookup,bucket(type,key))[key];if(!e)return no("NOT_FOUND");checkEntry(e,type,key);return ok({generation:m.generation,record:payload(e).record})})}
 function list(type,{offset=0,limit=30,generation=null}={}){return lock(()=>{
  if(!id(type)||!int(offset)||!int(limit)||limit<1||limit>pageSize||generation!==null&&!int(generation))return no("VALIDATION_ERROR");
  const {m}=current();if(!ready(m))return no("IMPORT_IN_PROGRESS");if(generation!==null&&generation!==m.generation)return no("STALE_GENERATION");const dir=listDir(m,type),total=dir.reduce((n,p)=>n+p.count,0),items=[];let at=0;
  for(const p of dir){if(at+p.count>offset&&items.length<limit)items.push(...readPage(p).slice(Math.max(0,offset-at),Math.max(0,offset-at)+limit-items.length));at+=p.count;if(items.length===limit)break}
  return ok({generation:m.generation,total,items,nextOffset:offset+items.length<total?offset+items.length:null});
 })}
 // The caller supplies a validated complete record and the expected revision.
 // Auth and record-specific business rules belong in the API layer, not in this port.
 function save({record,expectedRevision,operationId}={}){return lock(()=>{
  if(!id(operationId)||!int(expectedRevision))return no("VALIDATION_ERROR");
  const row=rowOf(record);if(record.revision!==expectedRevision+1)return no("VALIDATION_ERROR");
  const {m}=current();if(!ready(m))return no("IMPORT_IN_PROGRESS");const signature=hash(JSON.stringify({record,expectedRevision})),ob=opBucket(operationId),ops=mapAt(m.ops,ob),replay=ops[operationId];
  if(replay){if(!exact(replay,["signature","ref","id","type","revision"])||replay.signature!==signature)return no("OPERATION_MISMATCH");return ok({generation:m.generation,record:payload(replay).record,replayed:true})}
  const key=bucket(record.type,record.id),index=mapAt(m.lookup,key),old=index[record.id];
  if(old)checkEntry(old,record.type,record.id);
  if((old?.revision??0)!==expectedRevision)return no("CONFLICT");
  // Read only the actual old record; no unrelated JSON or history is loaded.
  if(old)payload(old);
  const ref=put({schema:1,record:clone(record),previous:old?.ref??null});
  index[record.id]={id:record.id,type:record.type,revision:record.revision,sort:row.key,ref};
  m.lookup[key]=put(index);changeList(m,record.type,old?.sort??null,row);
  ops[operationId]={signature,ref,id:record.id,type:record.type,revision:record.revision};m.ops[ob]=put(ops);m.generation++;
  return publish(m)?ok({generation:m.generation,record:clone(record),replayed:false}):no("OUTCOME_UNKNOWN");
 })}
 function history(type,key,{limit=30,beforeRevision=null}={}){return lock(()=>{
  if(!id(type)||!id(key)||!int(limit)||limit<1||limit>128||beforeRevision!==null&&(!int(beforeRevision)||beforeRevision<1))return no("VALIDATION_ERROR");
  const {m}=current();if(!ready(m))return no("IMPORT_IN_PROGRESS");const e=mapAt(m.lookup,bucket(type,key))[key];if(!e)return no("NOT_FOUND");checkEntry(e,type,key);
  let r=e.ref,revision=e.revision,items=[];while(r&&items.length<limit){const v=payload({id:key,type,revision,ref:r});if(beforeRevision===null||revision<beforeRevision)items.push(v.record);r=v.previous;revision--;if(r&&revision<1)fail("INTEGRITY_ERROR")}
  return ok({generation:m.generation,items,more:!!r});
 })}

 // A staged migration is owner-side and not reachable through the public API.
 // Bind every batch to the same source digest; publish progress atomically with records.
 function startImport({sourceHash,rowsHash,total}={}){
  return lock(()=>{
   if(!digest(sourceHash)||!digest(rowsHash)||!int(total)||total<1)return no("VALIDATION_ERROR");
   if(port.readHead()!==null){const {m}=current(),p=m.migration;if(p&&p.sourceHash===sourceHash&&p.rowsHash===rowsHash&&p.total===total)return ok(clone(p));return no("ALREADY_INITIALIZED")}
   const m=empty();m.migration={sourceHash,rowsHash,total,progress:0,rolling:hash("record-import-v1"),last:null,complete:false};
   return publish(m)?ok(clone(m.migration)):no("OUTCOME_UNKNOWN");
  })
 }
 function importBatch({sourceHash,offset,records}={}){
  return lock(()=>{
   if(!digest(sourceHash)||!int(offset)||!Array.isArray(records)||records.length<1||records.length>20)return no("VALIDATION_ERROR");
   const {m}=current(),p=m.migration;if(!p||p.sourceHash!==sourceHash)return no("SOURCE_MISMATCH");
   const batchHash=hash(JSON.stringify(records));
   if(p.last?.offset===offset&&p.last.hash===batchHash&&p.last.count===records.length)return ok(clone(p));
   if(p.complete||offset!==p.progress||offset+records.length>p.total)return no("STALE_GENERATION");
   for(const record of records){
    const row=rowOf(record),key=bucket(record.type,record.id),index=mapAt(m.lookup,key);
    if(Object.hasOwn(index,record.id))return no("SOURCE_MISMATCH");
    const ref=put({schema:1,record:clone(record),previous:null});
    index[record.id]={id:record.id,type:record.type,revision:record.revision,sort:row.key,ref};
    m.lookup[key]=put(index);changeList(m,record.type,null,row);
    p.rolling=hash(p.rolling+":"+JSON.stringify(record));p.progress++;
   }
   p.last={offset,count:records.length,hash:batchHash};m.generation++;
   return publish(m)?ok(clone(p)):no("OUTCOME_UNKNOWN");
  })
 }
 function importStatus(){return lock(()=>{const {m}=current();return m.migration?ok(clone(m.migration)):no("NOT_FOUND")})}
 function finishImport(sourceHash){return lock(()=>{
  const {m}=current(),p=m.migration;if(!p||p.sourceHash!==sourceHash)return no("SOURCE_MISMATCH");
  if(p.progress!==p.total||p.rolling!==p.rowsHash)return no("SOURCE_MISMATCH");
  if(p.complete)return ok(clone(p));p.complete=true;m.generation++;
  return publish(m)?ok(clone(p)):no("OUTCOME_UNKNOWN");
 })}
 // Internal typed update: prepare under the same physical lock using only explicit related lookups.
 // Authenticated caller binds actor and original request to a stable signature.
 function updateWith({type,key,expectedRevision,operationId,signature}={},prepare){return lock(()=>{
  if(!id(type)||!id(key)||!int(expectedRevision)||expectedRevision<1||!id(operationId)||typeof signature!=="string"||byteSize(signature)>524288||typeof prepare!=="function")return no("VALIDATION_ERROR");
  const {m}=current();if(!ready(m))return no("IMPORT_IN_PROGRESS");
  const sig=hash(JSON.stringify({type,key,expectedRevision,signature})),ob=opBucket(operationId),ops=mapAt(m.ops,ob),replay=ops[operationId];
  if(replay){if(!exact(replay,["signature","ref","id","type","revision"])||replay.signature!==sig)return no("OPERATION_MISMATCH");return ok({generation:m.generation,record:payload(replay).record,replayed:true})}
  const k=bucket(type,key),index=mapAt(m.lookup,k),old=index[key];if(!old)return no("NOT_FOUND");checkEntry(old,type,key);
  if(old.revision!==expectedRevision)return no("CONFLICT");
  const original=payload(old).record;if(original.deletedAt)return no("NOT_FOUND");
  const cache=new Map([[type+"/"+key,original]]);
  function lookup(t,i){if(!id(t)||!id(i))return null;const k=t+"/"+i;if(cache.has(k))return clone(cache.get(k));const e=mapAt(m.lookup,bucket(t,i))[i];if(!e)return null;checkEntry(e,t,i);const value=payload(e).record;cache.set(k,value);return clone(value)}
  const findRows=(type,match)=>{
   if(!id(type)||typeof match!=="function")fail("VALIDATION_ERROR");
   const result=[];for(const p of listDir(m,type))for(const r of readPage(p))if(match(r.fields,r.id))result.push(clone(r));return result;
  };
  const z=prepare(clone(original),lookup,findRows);if(!z?.ok)return no(z?.code??"VALIDATION_ERROR");
  const record=z.item;if(record?.type!==type||record?.id!==key||record?.revision!==expectedRevision+1)return no("VALIDATION_ERROR");
  const row=rowOf(record),ref=put({schema:1,record:clone(record),previous:old.ref});
  index[key]={id:key,type,revision:record.revision,sort:row.key,ref};m.lookup[k]=put(index);
  changeList(m,type,old.sort,row);ops[operationId]={signature:sig,ref,id:key,type,revision:record.revision};m.ops[ob]=put(ops);m.generation++;
  return publish(m)?ok({generation:m.generation,record:clone(record),replayed:false}):no("OUTCOME_UNKNOWN");
 })}
 return {initialize,get,list,save,history,startImport,importBatch,importStatus,finishImport,updateWith};
}
export {createRecordStore};
