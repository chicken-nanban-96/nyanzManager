import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createDemoData} from "../src/app/data.mjs";
import {createRecordStore} from "../src/p03e/record-store.mjs";
import {makeSnapshotPlan,rebuildSnapshot,projectRecord} from "../src/p03e/record-migration.mjs";
const hash=s=>createHash("sha256").update(s).digest("hex"),byteSize=Buffer.byteLength;
let seq=0;const model=createDemoData({uuid:()=>"fixture-"+ ++seq,now:()=>"2026-12-25T00:00:00Z"});
const r=model.save("chartNumber",{catId:"cat-a",hospitalId:"hospital-a",number:"0012"},null,"create-card");assert.equal(r.ok,true,r.code);
assert.equal(model.updateSettings({recordFormats:{visit:"list",examination:"full"}}).ok,true);
const source=model.snapshot();source.drafts={generation:1,owners:{"fixture-admin":{draft:{id:"draft",revision:1,value:{title:"private draft"},updatedAt:"2026-12-25T00:00:00Z"}},"fixture-member":{}}};
const plan=makeSnapshotPlan(source,hash);
let head=null,held=false,fail=null,serial=0;const blobs=new Map();
const port={withLock(fn){assert.ok(!held);held=true;try{return fn()}finally{held=false}},readHead(){assert.ok(held);return structuredClone(head)},writeHead(h){assert.ok(held);if(fail==="before"){fail=null;throw Error("WRITE_FAILED")}head=structuredClone(h);if(fail==="after"){fail=null;throw Error("WRITE_FAILED")}},getBlob:k=>blobs.get(k),putBlob(s){const k="file-"+ ++serial;blobs.set(k,s);return k}};
let j=createRecordStore({port,hash,byteSize,project:projectRecord});const start={sourceHash:plan.sourceHash,rowsHash:plan.rowsHash,total:plan.total};
assert.equal(j.startImport(start).ok,true);assert.equal(j.get("chartNumber",r.item.id).code,"IMPORT_IN_PROGRESS");assert.equal(j.finishImport(plan.sourceHash).code,"SOURCE_MISMATCH");
let offset=0;while(offset<plan.total){
 const records=plan.rows.slice(offset,offset+5),batch={sourceHash:plan.sourceHash,offset,records};
 if(offset===0){fail="before";assert.equal(j.importBatch(batch).code,"OUTCOME_UNKNOWN");assert.equal(j.importStatus().data.progress,0);fail="after"}
 const z=j.importBatch(batch);assert.equal(z.ok,true,z.code);assert.equal(z.data.progress,offset+records.length);
 j=createRecordStore({port,hash,byteSize,project:projectRecord});assert.equal(j.startImport(start).data.progress,z.data.progress);
 assert.equal(j.importBatch(batch).data.progress,z.data.progress);
 assert.equal(j.importBatch({...batch,sourceHash:"a".repeat(64)}).code,"SOURCE_MISMATCH");
 offset=z.data.progress;
}
assert.equal(j.finishImport(plan.sourceHash).ok,true);
const actual=rebuildSnapshot(plan,(type,id)=>j.get(type,id).data.record,hash);assert.deepEqual(actual,source);assert.equal(JSON.stringify(actual),JSON.stringify(source));
assert.equal(j.finishImport(plan.sourceHash).ok,true);assert.equal(j.get("chartNumber",r.item.id).data.record.number,"0012");
const visit=source.domain.shards.visit[0];if(visit){assert.equal(j.get("visit",visit.id).data.record.revision,visit.revision)}
console.log("Record migration: "+plan.total+" rows; exact snapshot reconstruction; history, operations, settings and drafts preserved; checkpoint restart and HEAD failure recovery passed.");
