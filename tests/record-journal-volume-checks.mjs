import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createDemoData} from "../src/app/data.mjs";
import {detectMedia} from "../src/app/media.mjs";
import {createSnapshotJournal} from "../src/p03e/snapshot-journal.mjs";
import {createSyntheticServer} from "../src/p03e/server-runtime.mjs";
import {createIndependentBackup} from "../src/p03e/snapshot-backup.mjs";
const hash=v=>createHash("sha256").update(v).digest("hex"),byteSize=Buffer.byteLength;
let seq=0;const uuid=()=>"fixture-"+ ++seq,time=Date.parse("2026-12-25T01:00:00Z"),now=()=>new Date(time).toISOString(),admin="a".repeat(43),member="b".repeat(43);
function memory(prefix){
 let head=null,stage=null,held=false,reads=0,writes=0,failure=null;const files=new Map(),auth0={seq:0,challenges:[],members:[{userId:"fixture-admin",role:"admin",state:"active",displayName:"架空管理者"},{userId:"fixture-member",role:"member",state:"active",displayName:"架空利用者"}],sessions:[{tokenHash:hash(admin),userId:"fixture-admin",last:time/1000,expires:time/1000+28800},{tokenHash:hash(member),userId:"fixture-member",last:time/1000,expires:time/1000+28800}]};let auth=structuredClone(auth0);
 const check=()=>assert.ok(held);
 const p={withLock(fn){assert.ok(!held);held=true;try{return fn()}finally{held=false}},readHead(){check();return structuredClone(head)},writeHead(v){check();if(failure==="head"){failure=null;throw Error("WRITE_FAILED")}head=structuredClone(v)},readStageHead(){check();return structuredClone(stage)},writeStageHead(v){check();stage=structuredClone(v)},getBlob(k){check();reads++;return files.get(k)},putBlob(s){check();writes++;const k=prefix+uuid();files.set(k,s);return k},readAuth(){check();return structuredClone(auth)},writeAuth(v){check();auth=structuredClone(v)},putOriginal(m,b){check();const key=prefix+uuid();files.set(key,new Uint8Array(b));return {key,bytes:b.length,sha256:m.sha256}},getOriginal(r){check();return new Uint8Array(files.get(r.key))}};
 return {p,files,head:()=>structuredClone(head),metrics:()=>({reads,writes}),reset:()=>{reads=writes=0},fail:()=>failure="head",empty:()=>files.size===0};
}

// Measure the actual authenticated API, not only the low-level store.
// Logical fixtures are synthetic; elapsed time here is NOT GAS latency.
const cfg={mode:"SYNTHETIC_ONLY",hash,hashBytes:hash,byteSize,detectMedia,compact:true,reuseParts:true,deferMedia:true,selectiveReads:true};
const seed=createDemoData({uuid,now}).snapshot(),fixture=seed.domain.shards.visit[0];
const results=[];
for(const count of [100,1000,5000,10000]){
 const s=structuredClone(seed),rows=s.domain.shards.visit;
 for(let i=rows.length;i<count;i++){
  const record={...structuredClone(fixture),id:"volume-visit-"+i,revision:2,commonBody:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[{type:"text",text:"合成診察記録 "+i+" "+("記録の本文。".repeat(8))}]}]}}};
  rows.push(record);
  s.domain.history.push({recordId:record.id,type:"visit",before:{...record,revision:1},after:structuredClone(record),at:now(),actor:"fixture-admin"});
  const op="volume-op-"+i;
  s.domain.operations[op]={signature:JSON.stringify({actor:"fixture-admin",req:{type:"visit",id:record.id,revision:1,operationId:op,payload:{}}}),result:{ok:true,code:"OK",item:structuredClone(record)}};
 }
 const fields={date:fixture.date.value,hospitalId:fixture.hospitalId,doctorKind:fixture.doctor.kind,doctorName:fixture.doctor.nameSnapshot??"",cats:fixture.cats.map(c=>({catId:c.catId,weightGrams:c.weightGrams,regularCheck:c.regularCheck??null,body:{value:c.body,attachments:c.attachments}})),commonBody:"性能試験の変更"};
 let expected=null;
 for(const recordOriented of [false,true]){
  const store=memory(recordOriented?"new-":"old-"),token={};
  const j=createSnapshotJournal({...cfg,backend:store.p,recordOriented,requestScope:()=>token});
  assert.ok(j.initialize(s).ok);
  const server=createSyntheticServer({...cfg,port:store.p,uuid,now:()=>time,authEnv:{hash,equal:(a,b)=>a===b,derive:()=>"q".repeat(43),exchange:()=>{throw Error("TEST_ONLY")}},deltaViews:true,cacheHead:true,recordOriented});
  const send=(action,payload={},extra={})=>JSON.parse(server.handle(JSON.stringify({apiVersion:1,requestId:"req-"+ ++seq,action,auth:admin,payload,...extra})));
  const measure=(action,payload,extra)=>{store.reset();const r=send(action,payload,extra);assert.ok(r.ok,r.code);return {r,...store.metrics()}};
  const view=measure("view.load",{includeDrafts:true,historyMode:"paged"});
  const get=measure("record.get",{target:{type:"visit",id:fixture.id}});
  const save=measure("record.update",{operationId:"volume-update",target:{type:"visit",id:fixture.id},expectedRevision:fixture.revision,fields},{includeView:true,historyMode:"paged",deltaBase:view.r.data.generation});
  const history=measure("record.historyPage",{target:{type:"visit",id:fixture.id},offset:0,limit:1,generation:null});
  const operation=measure("operation.status",{operationId:"volume-update"});
  if(!recordOriented)expected=save.r.data;else{
   assert.deepEqual(save.r.data,expected);assert.ok(save.r.viewDelta&&!save.r.view);
   assert.equal(save.writes,2);assert.ok(save.reads<=20,JSON.stringify({count,reads:save.reads}));
   assert.equal(get.reads,3);assert.ok(history.reads<=7);assert.ok(operation.reads<=12);
  }
  results.push({count,format:recordOriented?"record":"legacy",loginReads:view.reads,detailReads:get.reads,saveReads:save.reads,saveWrites:save.writes,historyReads:history.reads,operationReads:operation.reads});
 }
}
console.table(results);
console.log("Actual authenticated API volume: 100/1000/5000/10000 rows, legacy parity, bounded individual visit updates; simulated file IO only.");
