// Direct Firestore documents. No legacy journal blobs, graph or bucket indexes.
const valid=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,230}$/.test(x);
const fail=code=>{throw Error(code)},assert=(x,code="INTEGRITY_ERROR")=>{if(!x)fail(code)};
function createNativeFirestoreTransport({project,namespace,request,allowLab=false,byteSize}){
 assert((/^nyanz-fs-[a-z0-9][a-z0-9-]{2,17}$/.test(project||"")||allowLab===true&&/^nyanz-lab-[a-z0-9][a-z0-9-]{2,17}$/.test(project||""))&&!project.endsWith("-")&&/^native_[a-z0-9]{12,32}$/.test(namespace||"")&&typeof request==="function"&&typeof byteSize==="function","INVALID_CONFIG");
 const base="projects/"+project+"/databases/(default)/documents",prefix=base+"/"+namespace+"/",name=id=>{assert(valid(id));return prefix+id};
 let quotaRejected=false;
 function call(method,path,body,missing=false){
  if(quotaRejected)fail("FIRESTORE_QUOTA");
  const r=request({method,url:"https://firestore.googleapis.com/v1/"+path,body});assert(r&&Number.isInteger(r.status),"FIRESTORE_TRANSPORT");
  if(missing&&r.status===404)return null;
  if(r.status<200||r.status>=300){let code;try{code=JSON.parse(r.text).error.status}catch{}if(["ABORTED","FAILED_PRECONDITION","ALREADY_EXISTS"].includes(code))fail("CONFLICT");if(r.status===429||code==="RESOURCE_EXHAUSTED"){quotaRejected=true;fail("FIRESTORE_QUOTA")}if(r.status===403||r.status===401)fail("FIRESTORE_ACCESS");fail("WRITE_FAILED")}
  try{return JSON.parse(r.text)}catch{try{return r.text.trim().split(/\n+/).map(JSON.parse)}catch{fail("FIRESTORE_RESPONSE")}}
 }
 function unpack(d){assert(typeof d?.name==="string"&&d.name.startsWith(prefix)&&typeof d.updateTime==="string");const id=d.name.slice(prefix.length),f=d.fields;assert(valid(id)&&typeof f?.kind?.stringValue==="string"&&typeof f?.value?.stringValue==="string");let value;try{value=JSON.parse(f.value.stringValue)}catch{fail("INTEGRITY_ERROR")}assert(value&&value.kind===f.kind.stringValue&&(!f.target||f.target.stringValue===value.target));return {id,version:d.updateTime,value}}
 function get(id){const d=call("get",name(id),undefined,true);return d===null?null:unpack(d)}
 function query({kinds=null,target=null,lookups=null}={}){
  const structuredQuery={from:[{collectionId:namespace}]};
  if(lookups!==null){assert(Array.isArray(lookups)&&lookups.length>=1&&lookups.length<=30&&lookups.every(x=>typeof x==="string"&&x.length<=300));structuredQuery.where={fieldFilter:{field:{fieldPath:"lookup"},op:"ARRAY_CONTAINS_ANY",value:{arrayValue:{values:lookups.map(stringValue=>({stringValue}))}}}}}
  else if(target!==null){assert(valid(target));structuredQuery.where={fieldFilter:{field:{fieldPath:"target"},op:"EQUAL",value:{stringValue:target}}}}
  else if(kinds!==null){assert(Array.isArray(kinds)&&kinds.length>=1&&kinds.length<=30);structuredQuery.where={fieldFilter:{field:{fieldPath:"kind"},op:"IN",value:{arrayValue:{values:kinds.map(stringValue=>({stringValue}))}}}}}
  const result=call("post",base+":runQuery",{structuredQuery}),rows=Array.isArray(result)?result:[result],out=[],seen=new Set();
  for(const row of rows){if(!row.document)continue;const d=unpack(row.document);assert(!seen.has(d.id));seen.add(d.id);out.push(d)}
  return out
 }
 function getMany(ids){assert(Array.isArray(ids)&&ids.length<=100&&new Set(ids).size===ids.length);if(!ids.length)return [];if(ids.length===1)return [get(ids[0])];const z=call("post",base+":batchGet",{documents:ids.map(name)}),rows=Array.isArray(z)?z:[z],map=new Map();for(const x of rows){const n=x.found?.name??x.missing;assert(typeof n==="string"&&n.startsWith(prefix));const id=n.slice(prefix.length);assert(ids.includes(id)&&!map.has(id));map.set(id,x.found?unpack(x.found):null)}assert(map.size===ids.length);return ids.map(id=>map.get(id))}
 function lookupValues(v){if(v.kind==="record"){const keys=["type:"+v.type];if(v.value.deletedAt&&["visit","examination","concern","appointment","examinationPlan","calendarEvent","note","chartNumber","medicine","benefitUse"].includes(v.type))keys.push("trash:all");if(v.type==="cat")keys.push("cat:all");if(v.type==="relation")keys.push(...[v.value.from.id,v.value.to.id].map(x=>"rel:"+x));return [...new Set(keys)]}if(v.kind==="notification")return ["notify:"+v.actor+":"+v.value.dedupeKey];return []}
 function commit(rows){
  assert(Array.isArray(rows)&&rows.length>=1&&rows.length<=450&&new Set(rows.map(r=>r.id)).size===rows.length,"SIZE_LIMIT");
  const writes=rows.map(r=>{assert(r.version===null||typeof r.version==="string");const currentDocument=r.version===null?{exists:false}:{updateTime:r.version};if(r.value===null){assert(r.version!==null);return {delete:name(r.id),currentDocument}}const v=r.value;assert(typeof v?.kind==="string");const raw=JSON.stringify(v);assert(byteSize(raw)<=700*1024,"SIZE_LIMIT");return {update:{name:name(r.id),fields:{kind:{stringValue:v.kind},value:{stringValue:raw},...(v.target?{target:{stringValue:v.target}}:{}),...(lookupValues(v).length?{lookup:{arrayValue:{values:lookupValues(v).map(stringValue=>({stringValue}))}}}:{})}},currentDocument}});
  const body={writes};assert(byteSize(JSON.stringify(body))<=8*1024*1024,"SIZE_LIMIT");
  const z=call("post",base+":commit",body);assert(Array.isArray(z.writeResults)&&z.writeResults.length===writes.length,"OUTCOME_UNKNOWN");return true
 }
 return {get,getMany,query,commit}
}
export {createNativeFirestoreTransport};
