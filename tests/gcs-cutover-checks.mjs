import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import * as migration from "../src/p03e/gcs-migration.mjs";
const source=readFileSync(new URL("../gas/live/GcsCutoverCandidate.gs",import.meta.url),"utf8"),hash=x=>createHash("sha256").update(x).digest("hex"),copy=x=>JSON.parse(JSON.stringify(x)),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),cfg={bucket:"fixture-bucket",signer:"fixture@fixture-project.iam.gserviceaccount.com"};
const build=()=>{
 let seq=0,lost=false,commits=0,changed=false;
 const docs=new Map(),store={get:k=>docs.has(k)?copy(docs.get(k)):null,getMany:ids=>ids.map(k=>store.get(k)),query:({kinds})=>[...docs.values()].filter(x=>kinds.includes(x.value.kind)).map(copy),commit:rows=>{for(const r of rows)assert.equal(r.version,docs.get(r.id)?.version??null);for(const r of rows)docs.set(r.id,{id:r.id,version:String(++seq),value:copy(r.value)});commits++;if(lost)throw Error("lost-response")}};
 const digest=hash("sample"),m={id:"local-fixture-admin-a",mime:"video/mp4",ext:"mp4",size:6,name:"a.mp4",sha256:digest,raw:{key:"drive-old",bytes:6,sha256:digest}},head={kind:"head",format:"native-v3",generation:8,mediaCount:1,mediaBytes:6,shape:{}};
 store.commit([{id:"head",version:null,value:head},{id:"m-"+m.id,version:null,value:{kind:"media",value:m,access:["fixture-admin","fixture-member"],order:1}}]);
 const plan=migration.inventory(store.get("head"),store.query({kinds:["media"]}),hash),e=plan.entries[0],object={key:e.key,bytes:e.size,sha256:e.sha256,generation:"1",crc32c:"AAAAAA=="};
 store.commit([{id:"gcs-migration-plan",version:null,value:{kind:"gcsMigrationPlan",config:cfg,plan,cursor:1}},{id:"gcs-proof-"+e.key,version:null,value:{kind:"gcsProof",entry:e,state:{phase:"ready",key:e.key,offset:e.size,object,checkpoint:null}}}]);commits=0;
 const p=new Map([["P03L_HTTP_ENABLE","LIVE_PRIVATE"]]),d={hash,nowMs:()=>1700000000000,lock:{},properties:{get:k=>p.get(k)??null,set:(k,v)=>p.set(k,v)}};
 const names=["nfLock_","nfAssert_","nfGcsRequireApproved_","nfRoute_","nfBackupState_","nfRecoveryState_","nfStore_","nfState_","nfSame_","nyanzGcsMigration_","nfGcsCandidatePort_","nfGcsStorageEnabled_","nfOk_"];
 const mod=new Function(...names,source+"\nreturn {nfGcsApplyCutoverCandidate_,nfGcsResumeGuard_};")((l,fn)=>fn(),(x,c)=>{if(!x)throw Error(c)},()=>cfg,()=>true,()=>({active:null,restorePlan:null}),()=>null,()=>store,()=>({}),same,migration,()=>({completed:()=>changed?{...object,generation:"2"}:object}),()=>p.get("P03L_GCS_STORAGE_MODE")==="GCS",data=>({ok:true,data}));
 const run=()=>mod.nfGcsApplyCutoverCandidate_(d),guard=()=>mod.nfGcsResumeGuard_(d),approve=()=>{p.set("P03L_GCS_REAL_TESTS_VERIFIED","YES");p.set("P03L_GCS_CUTOVER_APPROVED","YES");p.set("P03L_HTTP_ENABLE","0")};
 return {p,store,m,e,run,guard,approve,setChanged:()=>changed=true,setLost:()=>lost=true,count:()=>commits}
};
const a=build();assert.throws(a.run,/GCS_CUTOVER_APPROVAL_REQUIRED/);assert.equal(a.count(),0);a.approve();a.p.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");assert.throws(a.run,/GCS_FREEZE_REQUIRED/);assert.equal(a.count(),0);a.approve();a.setChanged();assert.throws(a.run,/GCS_OBJECT_CHANGED/);assert.equal(a.store.get("m-"+a.m.id).value.value.raw.key,"drive-old");assert.equal(a.count(),0);
const b=build();b.approve();b.setLost();assert.ok(b.run().ok);assert.equal(b.count(),1);assert.equal(b.store.get("m-"+b.m.id).value.value.raw.key,b.e.key);assert.equal(b.store.get("head").value.generation,9);assert.equal(b.p.get("P03L_HTTP_ENABLE"),"0");assert.equal(b.p.get("P03L_GCS_STORAGE_MODE"),"GCS");assert.ok(b.run().ok);assert.equal(b.count(),1);b.guard();
b.p.set("P03L_GCS_CUTOVER_STATE","PREPARING");assert.throws(b.guard,/GCS_CUTOVER_INCOMPLETE/);assert.ok(b.run().ok);b.guard();assert.equal(b.count(),1);
const c=build();c.approve();c.store.commit([{id:"stage-head",version:null,value:{kind:"stageHead",raw:JSON.stringify({entries:[{id:"local-uncommitted",touched:1700000000000}]})}}]);assert.throws(c.run,/GCS_STAGE_BUSY/);assert.equal(c.store.get("head").value.generation,8);
console.log("PASS: explicit approval and freeze gates, object generation recheck, atomic cutover, ambiguous response recovery, no automatic resume, active staging protection");
