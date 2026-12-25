// Actual REST envelope emulator; checks CAS, isolation, duplicate create and
// immutable content. No real Google access, credentials or real data.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createFirestoreTransport,createFirestoreJournalPort} from "../src/p03e/firestore-port.mjs";
const hash=v=>createHash("sha256").update(v).digest("hex"),byteSize=Buffer.byteLength;
function fakeFirestore(project="nyanz-fs-fixture",namespace="candidate_123456789abc"){
 const docs=new Map(),prefix="projects/"+project+"/databases/(default)/documents/"+namespace+"/";let seq=0,fail=null;
 const response=(status,obj)=>({status,text:JSON.stringify(obj)}),missing=()=>response(404,{error:{status:"NOT_FOUND"}});
 function request({method,url,body}){
  assert.ok(url.startsWith("https://firestore.googleapis.com/v1/"));const path=url.split("/v1/")[1];
  if(method==="get"){assert.ok(path.startsWith(prefix));return docs.has(path)?response(200,docs.get(path)):missing()}
  if(path.endsWith(":batchGet")){assert.ok(body.documents.every(x=>x.startsWith(prefix)));return response(200,body.documents.slice().reverse().map(name=>docs.has(name)?{found:docs.get(name)}:{missing:name}))}
  assert.ok(path.endsWith(":commit")&&body.writes.every(w=>w.update.name.startsWith(prefix)));
  for(const w of body.writes){const old=docs.get(w.update.name),c=w.currentDocument;assert.ok(c);if(c.exists===false&&old||c.updateTime&&old?.updateTime!==c.updateTime)return response(409,{error:{status:"FAILED_PRECONDITION"}})}
  const head=body.writes.some(w=>w.update.name===prefix+"head");
  if(head&&fail==="before"){fail=null;throw Error("TRANSPORT_LOST")}
  for(const w of body.writes){assert.ok(byteSize(JSON.stringify(w.update))<1024*1024);docs.set(w.update.name,{...structuredClone(w.update),updateTime:"version-"+ ++seq})}
  if(head&&fail==="after"){fail=null;throw Error("TRANSPORT_LOST")}
  return response(200,{writeResults:body.writes.map(()=>({}))})
 }
 return {request,docs,prefix,fail:v=>{fail=v}}
}
const f=fakeFirestore(),store=createFirestoreTransport({project:"nyanz-fs-fixture",namespace:"candidate_123456789abc",request:f.request});
let locked=false,enabled=true;const drivePort={withLock(fn){assert.ok(!locked);locked=true;try{return fn()}finally{locked=false}}};
const port=createFirestoreJournalPort({store,drivePort,hash,byteSize,enabled:()=>enabled});
assert.throws(()=>port.getBlob("bad"),/LOCK_REQUIRED/);
assert.throws(()=>createFirestoreTransport({project:"nyanz-lab-20261225",namespace:"candidate_123456789abc",request:f.request}),/INVALID_CONFIG/);
const raw=JSON.stringify({text:"日本語🐾".repeat(65000),leading:"0012",null:null});let ref;
port.withLock(()=>{assert.equal(port.readHead(),null);const key=port.putBlob(raw);assert.equal(port.getBlob(key),raw);assert.equal(port.putBlob(raw),key);ref={key,sha256:hash(raw),bytes:byteSize(raw)};port.writeHead({generation:0,manifest:ref});assert.equal(port.readHead().generation,0)});
assert.ok(f.docs.size>2);
port.withLock(()=>{const old=port.readHead();f.fail("before");assert.throws(()=>port.writeHead({generation:1,manifest:ref}),/TRANSPORT_LOST/);assert.deepEqual(port.readHead(),old);f.fail("after");assert.throws(()=>port.writeHead({generation:1,manifest:ref}),/TRANSPORT_LOST/);assert.equal(port.readHead().generation,1)});
port.withLock(()=>{port.readHead();const d=store.get("head");store.commit([{id:"head",version:d.version,value:{generation:2,manifest:ref}}]);assert.throws(()=>port.writeHead({generation:2,manifest:ref}),/FIRESTORE_CONFLICT/);assert.equal(port.readHead().generation,2)});
const bad=f.prefix+ref.key+"-1",doc=f.docs.get(bad);f.docs.delete(bad);port.withLock(()=>assert.throws(()=>port.getBlob(ref.key),/INTEGRITY_ERROR/));f.docs.set(bad,doc);
f.docs.delete(f.prefix+"head");port.withLock(()=>assert.throws(()=>port.readHead(),/INTEGRITY_ERROR/));
enabled=false;assert.throws(()=>port.withLock(()=>{}),/DISABLED/);
console.log("Firestore REST: Unicode multi-document immutable object, repeat, CAS conflict, response loss, missing object/head, disabled and isolated project passed.");
export {fakeFirestore};

const g=fakeFirestore(),tr=createFirestoreTransport({project:"nyanz-fs-fixture",namespace:"candidate_123456789abc",request:g.request}),bp=createFirestoreJournalPort({store:tr,drivePort,hash,byteSize,enabled:()=>true});
const value=JSON.stringify({seed:"batch",text:"猫🐾"});const key="fs-"+hash(value),rh={key,sha256:hash(value),bytes:byteSize(value)};
bp.withLock(()=>{bp.beginBatch();assert.equal(bp.putBlob(value),key);assert.equal(bp.getBlob(key),value);assert.equal(g.docs.size,0)});
bp.withLock(()=>{assert.equal(bp.readHead(),null);bp.beginBatch();bp.putBlob(value);bp.writeHead({generation:0,manifest:rh});assert.equal(bp.readHead().generation,0)});
bp.withLock(()=>{bp.prefetchBlobs([rh,rh]);assert.equal(bp.getBlob(key),value)});
bp.withLock(()=>{bp.readHead();bp.beginBatch();const next=bp.putBlob('{"next":true}');g.fail("before");assert.throws(()=>bp.writeHead({generation:1,manifest:{key:next,sha256:next.slice(3),bytes:13}}));assert.equal(bp.readHead().generation,0)});
console.log("Firestore verified batch publication, request-local prefetch, and non-publication on failure passed.");
