// Pure legacy snapshot migration plan. Never writes the current live source.
// Non-record fields, exact historical events, conflicts and operation ledger entries
// are preserved in separately-addressable archive rows, not discarded or flattened.
const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),clone=x=>JSON.parse(JSON.stringify(x));
const groups={domain:"shards",medical:"records",notes:"records"};
function makeSnapshotPlan(snapshot,hash){
 if(!plain(snapshot)||snapshot.schemaVersion!==2||!["SYNTHETIC_ONLY","LIVE_PRIVATE"].includes(snapshot.mode)||typeof hash!=="function")throw Error("SCHEMA_MISMATCH");
 const rows=[],seen=new Set();
 function add(r){const key=r.type+"/"+r.id;if(seen.has(key))throw Error("DUPLICATE_RECORD");seen.add(key);rows.push(clone(r));return {kind:"ref",type:r.type,id:r.id}}
 function archive(path,value){return add({type:"legacyArchive",id:"legacy-"+hash(JSON.stringify(path)),revision:1,path:clone(path),value:clone(value)})}
 function walk(value,path){
  if(path.length===4&&groups[path[0]]===path[1]&&Number.isInteger(path[3])){
   if(!plain(value)||value.type!==path[2]||typeof value.id!=="string"||!Number.isSafeInteger(value.revision)||value.revision<1)throw Error("INVALID_RECORD");
   return add(value);
  }
  const group=groups[path[0]];
  // Large collections are split at individual entries; preserve original array/object order.
  if(path.length===3&&group&&path[1]===group)return {kind:"array",items:value.map((v,i)=>walk(v,[...path,i]))};
  if(path.length===2&&group&&["history","conflicts"].includes(path[1]))return {kind:"array",items:value.map((v,i)=>archive([...path,i],v))};
  if(path.length===2&&group&&["operations","ops"].includes(path[1]))return {kind:"object",entries:Object.entries(value).map(([k,v])=>[k,archive([...path,k],v)])};
  if(path.length===3&&path[0]==="notifications"&&path[1]==="inbox")return {kind:"array",items:value.map((v,i)=>archive([...path,i],v))};
  if(path.length===3&&path[0]==="drafts"&&path[1]==="owners")return {kind:"object",entries:Object.entries(value).map(([k,v])=>[k,archive([...path,k],v)])};
  if(value===null||typeof value!=="object")return {kind:"scalar",value};
  if(path.length>=3)return archive(path,value);
  if(Array.isArray(value))return {kind:"array",items:value.map((v,i)=>walk(v,[...path,i]))};
  return {kind:"object",entries:Object.entries(value).map(([k,v])=>[k,walk(v,[...path,k])])};
 }
 const layout=walk(snapshot,[]),sourceHash=hash(JSON.stringify(snapshot));let rowsHash=hash("record-import-v1");for(const row of rows)rowsHash=hash(rowsHash+":"+JSON.stringify(row));
 return {sourceHash,rowsHash,total:rows.length,layout,rows};
}
function rebuildSnapshot(plan,get,hash){
 function walk(node){
  if(node.kind==="scalar")return node.value;
  if(node.kind==="array")return node.items.map(walk);
  if(node.kind==="object")return Object.fromEntries(node.entries.map(([k,v])=>[k,walk(v)]));
  if(node.kind!=="ref")throw Error("INVALID_PLAN");
  const r=get(node.type,node.id);if(!r||r.type!==node.type||r.id!==node.id)throw Error("MISSING_RECORD");
  return clone(node.type==="legacyArchive"?r.value:r);
 }
 const snapshot=walk(plan.layout);if(hash(JSON.stringify(snapshot))!==plan.sourceHash)throw Error("SOURCE_MISMATCH");return snapshot;
}
const day=r=>r.date?.value??(typeof r.date==="string"?r.date:null)??r.scheduled?.date??r.plannedDate?.value??r.createdAt?.slice(0,10)??"";
const marker="【ソレンシア実施】";
function solensiaDone(c){const v=c?.body;return typeof v==="string"?v.split("\n").includes(marker):!!v?.doc?.content?.some(b=>b?.type==="paragraph"&&b.content?.length===1&&b.content[0].type==="text"&&b.content[0].text===marker&&!b.content[0].marks?.length)}
function projectRecord(r){
 if(r.type==="legacyArchive")return {sort:"",fields:{}};
 if(r.type==="relation")return {sort:String(r.createdAt??"").slice(0,100),fields:{from:r.from??null,to:r.to??null,kind:r.kind??null,deleted:!!r.deletedAt}};
 if(r.type==="visit")return {sort:String(day(r)),fields:{date:day(r),hospitalId:r.hospitalId??null,doctor:r.doctor??null,catIds:(r.cats??[]).map(c=>c.catId),solensiaCatIds:(r.cats??[]).filter(solensiaDone).map(c=>c.catId),deleted:!!r.deletedAt}};
 return {sort:String(day(r)),fields:{title:String(r.title??r.name??"").slice(0,200),date:day(r),deleted:!!r.deletedAt}};
}
export {makeSnapshotPlan,rebuildSnapshot,projectRecord};
