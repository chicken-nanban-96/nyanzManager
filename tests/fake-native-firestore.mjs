// Firestore REST native-document emulator. It verifies atomic writes and CAS.
import assert from "node:assert/strict";
function fakeNativeFirestore(project="nyanz-fs-fixture",namespace="native_123456789abc"){
 const docs=new Map(),prefix="projects/"+project+"/databases/(default)/documents/"+namespace+"/",stats={get:0,batchGet:0,query:0,commit:0,reads:0,writes:0,writeIds:[]};let version=0,fault=null;
 const response=(status,x)=>({status,text:JSON.stringify(x)}),missing=()=>response(404,{error:{status:"NOT_FOUND"}}),reset=()=>{for(const k of Object.keys(stats))stats[k]=k==="writeIds"?[]:0};
 function request({method,url,body}){assert.ok(url.startsWith("https://firestore.googleapis.com/v1/"));const path=url.split("/v1/")[1];
  if(method==="get"){assert.ok(path.startsWith(prefix));stats.get++;stats.reads++;return docs.has(path)?response(200,docs.get(path)):missing()}
  if(path.endsWith(":batchGet")){stats.batchGet++;stats.reads+=body.documents.length;assert.ok(body.documents.every(x=>x.startsWith(prefix)));return response(200,body.documents.slice().reverse().map(n=>docs.has(n)?{found:docs.get(n)}:{missing:n}))}
  if(path.endsWith(":runQuery")){stats.query++;const q=body.structuredQuery;assert.equal(q.from[0].collectionId,namespace);let rows=[...docs.values()];const f=q.where?.fieldFilter;if(f?.op==="IN")rows=rows.filter(x=>f.value.arrayValue.values.some(v=>v.stringValue===x.fields[f.field.fieldPath]?.stringValue));else if(f?.op==="EQUAL")rows=rows.filter(x=>x.fields[f.field.fieldPath]?.stringValue===f.value.stringValue);else if(f?.op==="ARRAY_CONTAINS_ANY")rows=rows.filter(x=>x.fields[f.field.fieldPath]?.arrayValue?.values?.some(v=>f.value.arrayValue.values.some(y=>y.stringValue===v.stringValue)));else assert.ok(!f);stats.reads+=Math.max(1,rows.length);return response(200,rows.length?rows.map(document=>({document})): [{}])}
  assert.ok(path.endsWith(":commit"));stats.commit++;stats.writes+=body.writes.length;stats.writeIds.push(...body.writes.map(w=>(w.update?.name??w.delete).slice(prefix.length)));for(const w of body.writes){const n=w.update?.name??w.delete;assert.ok(n.startsWith(prefix));const old=docs.get(n),c=w.currentDocument;assert.ok(c);if(c.exists===false&&old||c.updateTime&&old?.updateTime!==c.updateTime)return response(409,{error:{status:"FAILED_PRECONDITION"}})}
  if(fault==="write"){fault=null;return response(500,{error:{status:"INTERNAL"}})}if(fault==="before"){fault=null;throw Error("TRANSPORT_LOST")}
  for(const w of body.writes){if(w.delete)docs.delete(w.delete);else docs.set(w.update.name,{...structuredClone(w.update),updateTime:"v"+ ++version})}
  if(fault==="afterMismatch"){fault=null;const w=body.writes.find(x=>x.update?.name.includes("/r-note-"));assert.ok(w);const d=docs.get(w.update.name),value=JSON.parse(d.fields.value.stringValue);value.value.title="different concurrent value";d.fields.value.stringValue=JSON.stringify(value);throw Error("TRANSPORT_LOST")}
  if(fault==="after"){fault=null;throw Error("TRANSPORT_LOST")}return response(200,{writeResults:body.writes.map(()=>({}))})
 }
 return {request,docs,prefix,stats,reset,fail:v=>fault=v}
}
export {fakeNativeFirestore};
