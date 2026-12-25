import assert from "node:assert/strict";
import {createLogicalBackupController} from "../src/p03e/logical-backup-control.mjs";
let s=null,t=1000,n=0,fail=false,held=false,worker=false,captures=0,verifies=0;
const lock=fn=>{assert.ok(!held);held=true;try{return fn()}finally{held=false}},work=fn=>{assert.ok(!worker);worker=true;try{return fn()}finally{worker=false}};
const ok=data=>({ok:true,data}),archive={captureStep:()=>{assert.ok(!held&&worker);captures++;return fail?{ok:false,code:"INTEGRITY_ERROR"}:ok({complete:true,progress:2,total:2,sourceGeneration:3})},verifyStep:()=>{assert.ok(!held&&worker);verifies++;return ok({complete:true,progress:2,total:2,sourceGeneration:3})},verifyReady:()=>{if(worker)assert.ok(!held);return ok({})},exportManifest:()=>ok({originals:2}),exportSnapshot:(_r,offset)=>ok({offset,text:"x",eof:true}),exportOriginal:(_r,id,offset)=>ok({id,offset,hex:"aa",eof:true}),catalogue:()=>ok({items:[]}),restorePreview:()=>ok({selected:null})};
const c=createLogicalBackupController({archive,sourceJournal:{},sourcePort:{},readState:()=>s,writeState:v=>{assert.ok(held);s=structuredClone(v)},withStateLock:lock,withWorkerLock:work,uuid:()=>"run-"+ ++n,now:()=>++t});
const call=(a,p)=>lock(()=>c.control(a,p));
assert.ok(call("schedule",{schedule:"off"}).ok);assert.equal(c.tick().code,"NOT_DUE");assert.ok(call("request").ok);assert.equal(call("purgeGuard").code,"BACKUP_IN_PROGRESS");
assert.equal(c.tick().data.complete,false);assert.equal(call("status").data.history.length,0);assert.equal(c.tick().data.complete,true);assert.equal(captures,1);assert.equal(verifies,1);assert.equal(call("status").data.history[0].backupGeneration,0);assert.ok(call("purgeGuard").ok);
assert.equal(call("exportManifest").data.backupGeneration,0);assert.equal(call("exportSnapshot",{generation:1,offset:0}).code,"STALE_GENERATION");assert.equal(call("exportOriginal",{generation:0,id:"local-x",offset:0}).data.generation,0);
assert.ok(call("restorePlan",{generation:0,selection:null}).ok);assert.equal(call("restorePlan",{generation:0,selection:["x"]}).code,"RESTORE_PLAN_EXISTS");
fail=true;assert.ok(call("request").ok);assert.equal(c.tick().code,"INTEGRITY_ERROR");assert.equal(c.tick().code,"NOT_DUE");assert.equal(call("status").data.history.length,1);assert.ok(c.abandon().ok);assert.equal(call("status").data.history.length,1);
fail=false;assert.ok(call("request").ok);assert.ok(c.tick().ok);assert.ok(c.tick().data.complete);assert.equal(call("status").data.history[1].backupGeneration,2);
for(let i=0;i<13;i++){assert.ok(call("request").ok);assert.ok(c.tick().ok);assert.ok(c.tick().data.complete)}
assert.equal(call("status").data.history.length,12);assert.ok(!s.history.some(v=>v.backupGeneration===0));assert.ok(call("restorePlan",{generation:0,selection:null}).ok);assert.equal(call("restorePlan",{generation:s.history.at(-1).backupGeneration,selection:null}).code,"RESTORE_PLAN_EXISTS");
console.log("Logical backup controller: schedule, manual request, lock separation, progress, verified completion, export compatibility, restore intent, failure retention and abandon passed.");
