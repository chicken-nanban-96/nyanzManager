import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createRecordStore} from "../src/p03e/record-store.mjs";
const hash=s=>createHash("sha256").update(s).digest("hex"),byteSize=Buffer.byteLength;
function mock(){
 let held=false,head=null,seq=0,failHead=null,reads=0,writes=0,headReads=0,headWrites=0;const files=new Map(),touched=[];
 return {withLock(fn){assert.equal(held,false);held=true;try{return fn()}finally{held=false}},
  readHead(){assert.ok(held);headReads++;return structuredClone(head)},writeHead(v){assert.ok(held);headWrites++;if(failHead==="before"){failHead=null;throw Error("WRITE_FAILED")}head=structuredClone(v);if(failHead==="after"){failHead=null;throw Error("WRITE_FAILED")}},
  getBlob(k){assert.ok(held);reads++;const text=files.get(k);touched.push(JSON.parse(text));return text},
  putBlob(s){assert.ok(held);writes++;const k="file-"+ ++seq;files.set(k,s);return k},
  reset(){reads=writes=headReads=headWrites=0;touched.length=0},metrics(){return {reads,writes,headReads,headWrites}},touched,failHead(v){failHead=v}
 }
}
const project=r=>({sort:r.date,fields:{date:r.date,catIds:r.catIds,doctor:r.doctor,solensia:r.solensia,deleted:!!r.deletedAt}});
const record=i=>({id:"visit-"+i,type:"visit",revision:1,date:"2026-12-"+String(i%28+1).padStart(2,"0"),catIds:["cat-a"],doctor:"",solensia:false,body:"fixture private body "+i,attachments:[]});
const rows=[];
for(const n of [100,1000,5000,10000]){
 const port=mock(),j=createRecordStore({port,hash,byteSize,project});
 assert.ok(j.initialize(Array.from({length:n},(_,i)=>record(i))).ok);port.reset();
 const found=j.get("visit","visit-0");assert.equal(found.data.record.body,record(0).body);assert.equal(port.metrics().reads,3);
 const get=port.metrics();port.reset();
 const page=j.list("visit",{offset:0,limit:30});assert.equal(page.data.total,n);assert.equal(page.data.items.length,30);assert.equal(port.metrics().reads,2);assert.ok(!port.touched.some(x=>x.schema===1&&x.record));
 const list=port.metrics();port.reset();
 const next={...found.data.record,revision:2,doctor:"荻野先生",solensia:true};
 const saved=j.save({record:next,expectedRevision:1,operationId:"edit-visit-0"});assert.equal(saved.ok,true,saved.code);
 const save=port.metrics();assert.ok(save.reads<=10&&save.writes<=5,JSON.stringify(save));
 assert.ok(port.touched.filter(x=>x.schema===1&&x.record).every(x=>x.record.id==="visit-0"));
 assert.equal(j.get("visit","visit-0").data.record.doctor,"荻野先生");
 assert.equal(j.history("visit","visit-0").data.items.length,2);
 assert.equal(j.save({record:next,expectedRevision:1,operationId:"edit-visit-0"}).data.replayed,true);
 assert.equal(j.save({record:{...next,solensia:false},expectedRevision:1,operationId:"edit-visit-0"}).code,"OPERATION_MISMATCH");
 assert.equal(j.save({record:next,expectedRevision:1,operationId:"stale-edit"}).code,"CONFLICT");
 assert.equal(j.list("visit",{generation:0}).code,"STALE_GENERATION");
 const all=[];let offset=0;for(;;){const p=j.list("visit",{offset,limit:128}).data;all.push(...p.items);if(p.nextOffset===null)break;offset=p.nextOffset}
 assert.equal(new Set(all.map(r=>r.id)).size,n);assert.equal(all.find(r=>r.id==="visit-0").fields.solensia,true);
 rows.push({records:n,getReads:get.reads,listReads:list.reads,saveReads:save.reads,saveWrites:save.writes});
}
assert.equal(new Set(rows.map(r=>r.saveReads)).size,1);
assert.equal(new Set(rows.map(r=>r.saveWrites)).size,1);
console.table(rows);
const port=mock(),j=createRecordStore({port,hash,byteSize,project,pageSize:8});assert.ok(j.initialize(Array.from({length:20},(_,i)=>record(i))).ok);
const next={...record(0),revision:2,date:"2027-01-01"};
port.failHead("before");assert.equal(j.save({record:next,expectedRevision:1,operationId:"move"}).code,"OUTCOME_UNKNOWN");assert.equal(j.get("visit","visit-0").data.record.revision,1);
port.failHead("after");assert.ok(j.save({record:next,expectedRevision:1,operationId:"move"}).ok);assert.equal(j.list("visit",{limit:8}).data.items[0].id,"visit-0");assert.equal(j.history("visit","visit-0").data.items.length,2);
assert.ok(j.save({record:{...record(99),date:"2027-02-01"},expectedRevision:0,operationId:"add"}).ok);assert.equal(j.list("visit",{limit:8}).data.total,21);
console.log("Record store: isolated fixture, fixed IO, index paging, revision conflict, replay, history and HEAD failure checks passed.");
