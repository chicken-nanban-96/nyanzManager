// P03c synthetic model; no real Drive or production auth. Published generation is authoritative.
function createIntegrated({makeDomain,makeStorage,digest,encode,decode,uuid,now,chunkBytes=4}){
 const clone=x=>JSON.parse(JSON.stringify(x)),no=code=>({ok:false,code}),ok=data=>({ok:true,code:"OK",data});
 const storage=makeStorage({digest,encode,uuid,chunkBytes});
 let busy=false;
 const validActor=a=>["fixture-admin","fixture-member"].includes(a);
 const empty=()=>({generation:0,shards:{cat:[],hospital:[],visit:[],chartNumber:[]},history:[],conflicts:[],operations:{}});
 async function load(){
  const r=await storage.read();if(!r.ok)return r;
  const m=r.data.manifest;if(!m.generation)return ok({state:empty(),links:[],generation:0});
  try{
   const parse=k=>JSON.parse(decode(r.data.shards[k])).records;
   const state={generation:m.generation,shards:{cat:parse("cat"),hospital:parse("hospital"),visit:parse("visit"),chartNumber:r.data.shards.chartNumber?parse("chartNumber"):[]},history:parse("history"),conflicts:parse("conflict"),operations:Object.fromEntries(parse("operations").map(x=>[x.id,x.value]))};
   const links=parse("attachmentLinks");
   if(links.some(x=>!state.shards.visit.some(v=>v.id===x.visitId)&&!state.history.some(h=>h.recordId===x.visitId)))return no("INTEGRITY_ERROR");
   return ok({state,links,generation:m.generation});
  }catch{return no("INTEGRITY_ERROR")}
 }
 function prepared(s,links){
  const locator=Object.entries(s.shards).flatMap(([type,rs])=>rs.map(r=>({type,id:r.id,revision:r.revision})));
  return {...s.shards,history:s.history,conflict:s.conflicts,operations:Object.entries(s.operations).map(([id,value])=>({id,value})),attachmentLinks:links,locator};
 }
 async function save(actor,req,attachmentIds=[]){
  if(!validActor(actor))return no("UNAUTHENTICATED");
  if(busy)return no("BUSY");busy=true;
  try{
   if(!Array.isArray(attachmentIds)||new Set(attachmentIds).size!==attachmentIds.length||attachmentIds.some(x=>typeof x!=="string")||attachmentIds.length&&req.type!=="visit")return no("VALIDATION_ERROR");
   const loaded=await load();if(!loaded.ok)return loaded;
   const {state,links,generation}=loaded.data;
   // Operation ledger also binds the actor and selected attachment IDs.
   const op=Object.hasOwn(state.operations,req.operationId)?state.operations[req.operationId]:null;
   const attachmentKey=JSON.stringify(attachmentIds);
   if(op){if(op.attachmentKey!==attachmentKey||op.signature!==JSON.stringify({actor,req}))return no("OPERATION_MISMATCH");return clone(op.result)}
   const domain=makeDomain({initialState:state,uuid,now,actor});
   const result=domain.save(req);
   if(!result.ok&&result.code!=="CONFLICT")return result;
   const next=domain.snapshot();next.operations[req.operationId].attachmentKey=attachmentKey;
   const added=attachmentIds.map(attachmentId=>({visitId:result.ok?result.item.id:result.conflict.recordId,revision:result.ok?result.item.revision:result.conflict.baseRevision,conflictId:result.ok?null:result.conflict.id,attachmentId}));
   const nextLinks=[...links,...added];
   const originals=[...new Set(nextLinks.map(x=>x.attachmentId))];
   const published=await storage.commit({actor,operationId:req.operationId,baseGeneration:generation,shards:prepared(next,nextLinks),attachmentIds:originals});
   if(!published.ok){
    if(published.code!=="RESPONSE_LOST")return published;
    const resolved=storage.status(actor,req.operationId);if(!resolved.ok)return no("OUTCOME_UNKNOWN");
   }
   return clone(result);
  }finally{busy=false}
 }
 async function read(actor){if(!validActor(actor))return no("UNAUTHENTICATED");const r=await load();if(!r.ok)return r;return ok({generation:r.data.generation,records:clone(r.data.state.shards),links:clone(r.data.links),history:clone(r.data.state.history),conflicts:clone(r.data.state.conflicts)})}
 async function search(actor,ids=[],q=""){if(!validActor(actor))return no("UNAUTHENTICATED");const r=await load();if(!r.ok)return r;return ok(makeDomain({initialState:r.data.state,uuid,now,actor}).visits(ids,q))}
 async function stage(actor,bytes,{originalName="fixture.bin",mimeType="application/octet-stream"}={}){
  if(!validActor(actor))return no("UNAUTHENTICATED");
  const begin=await storage.begin({actor,size:bytes.length,sha256:await digest(bytes),originalName,mimeType});if(!begin.ok)return begin;
  const {uploadId,chunkBytes}=begin.data;
  for(let offset=0;offset<bytes.length;offset+=chunkBytes){const a=await storage.append({actor,uploadId,offset,chunk:bytes.slice(offset,offset+chunkBytes)});if(!a.ok)return a}
  return storage.finalize({actor,uploadId});
 }
 async function download(actor,id){return validActor(actor)?storage.download(id):no("UNAUTHENTICATED")}
 return {mode:"SYNTHETIC_ONLY",save,read,search,stage,download,failNext:storage.failNext};
}
export {createIntegrated};
