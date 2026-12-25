import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {runInNewContext} from "node:vm";
import {buildLiveGas} from "../scripts/build-live-gas.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8"),body=buildLiveGas(read("gas/p03g/Code.gs"),read("gas/live/OwnerSeed.gs"),read("gas/live/VerifyToken.gs"));
let seq=0,held=false,userHeld=false,t=Date.parse("2026-12-25T00:00:00Z");
const files=new Map(),folders=new Map(),props=new Map(),email="fixture@example.invalid";
const uuid=()=>"fixture-"+ ++seq,hash=v=>createHash("sha256").update(v).digest("hex"),byteSize=Buffer.byteLength,meta=(id,name)=>({id,name,owner:email,private:true,editors:[],viewers:[],trashed:false});
const createFolder=name=>{const id=uuid();folders.set(id,meta(id,name));return id};
const root=createFolder("NyanzManager-P03l-LIVE"),createFile=(id,name,mime,value)=>{const key=uuid(),m={...meta(key,name),parents:[id],mimeType:mime,bytes:typeof value==="string"?byteSize(value):value.length};files.set(key,{meta:m,value});t+=100;return m};
const properties={get:k=>props.get(k)??null,set:(k,v)=>props.set(k,v),remove:k=>props.delete(k)};
for(const [k,v] of [["P03L_ENABLE","LIVE_PRIVATE"],["P03L_INIT","COMPLETE"],["P03L_HTTP_ENABLE","LIVE_PRIVATE"],["P03L_ROOT_ID",root]])properties.set(k,v);
const sentinel={generation:99,manifest:{key:"untouched",sha256:"a".repeat(64),bytes:100}},raw=JSON.stringify(sentinel);properties.set("P03L_HEAD",raw);properties.set("P03L_AUTH","unchanged");
const drive={folder:id=>folders.get(id),empty:id=>![...files.values()].some(x=>x.meta.parents.includes(id)),file:id=>files.get(id)?.meta,createJson:(id,name,value)=>createFile(id,name,"application/json",value),readText:id=>{t+=10;return files.get(id)?.value},createBinary:createFile,readBinary:id=>{t+=10;return files.get(id)?.value},renameBinary:(id,name)=>{files.get(id).meta.name=name},filesByName:(id,name)=>[...files.values()].filter(x=>x.meta.parents.includes(id)&&x.meta.name===name).map(x=>x.meta)};
const lock={tryLock(){if(held)return false;held=true;return true},releaseLock(){assert.ok(held);held=false}},userLock={tryLock(){if(userHeld)return false;userHeld=true;return true},releaseLock(){assert.ok(userHeld);userHeld=false}};
const d={rootId:root,mode:"LIVE_PRIVATE",nativeOriginals:true,ownerEmail:email,uuid,hash,hashBytes:hash,byteSize,properties,drive,lock,nowMs:()=>t,binaryTransfer:{encode:b=>Buffer.from(b).toString("base64"),decode:s=>new Uint8Array(Buffer.from(s,"base64"))}};
const ctx={DriveApp:{createFolder:name=>({getId:()=>createFolder(name)})},LockService:{getUserLock:()=>userLock},Uint8Array,console};
properties.set("P03L_RECORD_TRIAL_STATE",JSON.stringify({release:"record-graph-v1",phase:"done",functionalPassed:true,meetsTarget:true}));
const oldTrial=properties.get("P03L_RECORD_TRIAL_STATE");
const owner=runInNewContext(body+"\n({step:liveRecordTrialStep_,finish:liveRecordTrialFinish_,resume:liveRecordTrialResume_,migrate:liveRecordMigration_,pause:liveFreshBackupPause_,fresh:liveFreshBackupStep_,freshStatus:liveFreshBackupStatus_,freshRemember:liveFreshBackupRemember_,thumb:liveThumbnailBatch_,thumbStatus:liveThumbnailStatus_,restoreMatch:liveRestoreReceiptMatches_,releaseStatus:liveReleaseStatus_,trialPassed:liveRecordTrialPassed_})",ctx);
assert.equal(owner.migrate(d).code,"HTTP_MUST_BE_DISABLED");
properties.set("P03L_HTTP_ENABLE","0");assert.equal(owner.migrate(d).code,"TRIAL_NOT_PASSED");properties.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");
let r=owner.step(d,{create:true});assert.ok(r.ok,r.code);let steps=0;
while(r.code!=="TRIAL_COMPLETE"){
 assert.ok(++steps<150,"trial must finish");
 // Simulate the actual incident: a live notification/backup holds ScriptLock.
 held=true;
 r=owner.resume(d);
 assert.equal(held,true,"trial must not release live ScriptLock");
 held=false;
 assert.ok(r.ok,r.code);
 assert.equal(properties.get("P03L_HEAD"),raw);assert.equal(properties.get("P03L_AUTH"),"unchanged");
 assert.equal(properties.get("P03L_HTTP_ENABLE"),"LIVE_PRIVATE");
}
assert.equal(r.data.functionalPassed,true);assert.equal(r.data.schemas.legacy,7);assert.equal(r.data.schemas.record,8);assert.ok(r.data.measurements.record.createMs>=0);
assert.ok(r.data.profiles.legacy.view.readText.calls>0);assert.ok(r.data.profiles.record.update.createJson.calls>0);
assert.equal(r.data.meetsTarget,r.data.measurements.record.updateMs<=5000&&r.data.measurements.record.createMs<=5000&&r.data.regressions.length===0);
assert.ok(r.data.measurements.record.attachmentSaveMs>=0);assert.notEqual(properties.get("P03L_RECORD_TRIAL_V2_ROOT_ID"),root);
assert.ok([...files.values()].every(x=>!x.meta.parents.includes(root)));
assert.equal(properties.get("P03L_RECORD_TRIAL_STATE"),oldTrial);
{
 const clean={release:"record-graph-v2",phase:"done",schemas:{legacy:7,record:8},functionalPassed:true,meetsTarget:true,measurements:{legacy:{viewMs:3000,detailMs:2000,updateMs:4000,operationMs:1500},record:{viewMs:2000,detailMs:1000,updateMs:3000,operationMs:1000,createMs:4500,uploadMs:2000,attachmentSaveMs:3000,attachmentReadMs:1000}}};
 assert.equal(owner.trialPassed(clean),true);
 for(const mutate of [x=>delete x.measurements.record.updateMs,x=>x.measurements.record.createMs=5001,x=>x.measurements.record.viewMs=3001,x=>x.measurements.record.uploadMs=-1,x=>x.phase="attachment",x=>x.functionalPassed="true",x=>x.measurements.legacy.detailMs=null]){
  const bad=JSON.parse(JSON.stringify(clean));mutate(bad);assert.equal(owner.trialPassed(bad),false);
  const saved=properties.get("P03L_RECORD_TRIAL_V2_STATE");properties.set("P03L_RECORD_TRIAL_V2_STATE",JSON.stringify(bad));properties.set("P03L_HTTP_ENABLE","0");
  assert.equal(owner.migrate(d).code,"TRIAL_NOT_PASSED");assert.equal(owner.releaseStatus(d).trial.passed,false);
  properties.set("P03L_RECORD_TRIAL_V2_STATE",saved);properties.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");
 }
 const done=owner.finish(d);assert.equal(done.code,"TRIAL_COMPLETE");assert.equal(properties.get("P03L_HEAD"),raw);
 console.log("Trial gate: complete numeric measurements required, stale completion flags rejected, finish retry idempotent.");
}
console.log("Owner trial: isolated private root, legacy to record migration, authenticated visit update/create, native attachment round trip, source HEAD/auth/HTTP untouched.");

const backupRoot=createFolder("NyanzManager-P03l-Backup-LIVE");
properties.set("P03L_BACKUP_ROOT_ID",backupRoot);
const oldPartial=createFile(backupRoot,"p03l-backup-old.json","application/json","{}");
const oldStage=JSON.stringify({generation:1,manifest:{key:oldPartial.id,sha256:hash("{}"),bytes:2}});
properties.set("P03L_BACKUP_STAGE_HEAD",oldStage);
assert.equal(owner.pause(d).code,"BACKUP_SOURCE_PINNED");
assert.equal(properties.get("P03L_HTTP_ENABLE"),"0");
assert.equal(properties.get("P03L_LEGACY_BACKUP_PAUSED"),"YES");
assert.equal(properties.get("P03L_HEAD"),raw);
assert.equal(properties.get("P03L_AUTH"),"unchanged");
assert.equal(properties.get("P03L_BACKUP_STAGE_HEAD"),oldStage);
assert.ok(files.has(oldPartial.id));
assert.equal(owner.pause(d).code,"BACKUP_SOURCE_PINNED");
assert.equal(owner.freshStatus(d).verified,false);
owner.freshRemember(d,{ok:true,code:"OK",data:{sourceGeneration:99,progress:19,total:69}});
let status=owner.freshStatus(d);assert.equal(status.progress,19);assert.equal(status.total,69);assert.equal(status.current,true);assert.equal(status.verified,false);
owner.freshRemember(d,{ok:false,code:"MAINTENANCE"});status=owner.freshStatus(d);assert.equal(status.progress,19);assert.equal(status.verified,false);
assert.ok(!JSON.stringify(status).includes("untouched"));
properties.set("P03L_HEAD",JSON.stringify({...sentinel,generation:100}));
assert.equal(owner.freshStatus(d).current,false);
assert.equal(owner.fresh(d).code,"BACKUP_SOURCE_CHANGED");
assert.equal(owner.pause(d).code,"BACKUP_SOURCE_CHANGED");
console.log("Fresh backup switch: freeze exact HEAD, preserve old partial archive and auth, reject changed source.");

{
 const jpeg=Uint8Array.of(255,216,255,0,255,217),png=Uint8Array.of(137,80,78,71,13,10,26,10);
 const rows=[["a","image/jpeg"],["b","application/pdf"],["c","video/mp4"],["d","audio/mp4"]].map(([id,mime])=>({id:"local-"+id,mime,sha256:hash(id)}));
 const derived=new Map(),calls=[],head={generation:101};let busy=false;
 const port={withLock:fn=>fn(),readHead:()=>head,readDerived:k=>derived.get(k)??null,writeDerived:(k,v)=>{if(!derived.has(k))derived.set(k,v);return derived.get(k)}};
 const j={readMediaCurrent:actor=>({ok:true,data:{generation:head.generation,media:actor==="fixture-admin"?rows.slice(0,3):rows.slice(1)}}),
  readOriginalThumbnail:(id,generation)=>{assert.equal(generation,head.generation);calls.push(id);if(busy)return {ok:false,code:"BUSY"};
   return id==="local-a"?{ok:true,data:{mime:"image/jpeg",bytes:jpeg}}:id==="local-b"?{ok:true,data:{mime:"image/png",bytes:png}}:{ok:false,code:"THUMBNAIL_NOT_FOUND"}}};
 const before=properties.get("P03L_HEAD"),auth=properties.get("P03L_AUTH");
 let z=owner.thumb(d,port,j,{reset:true,maxFiles:1});assert.equal(z.data.checked,1);assert.equal(z.data.cached,1);assert.equal(derived.size,1);
 busy=true;assert.equal(owner.thumb(d,port,j).code,"BUSY");busy=false;
 z=owner.thumb(d,port,j);assert.equal(z.code,"THUMBNAIL_CHECK_COMPLETE");assert.equal(z.data.total,3);assert.equal(z.data.checked,3);assert.equal(z.data.cached,1);assert.equal(z.data.native,1);assert.equal(z.data.unavailable,1);assert.equal(z.data.excluded,1);
 const n=calls.length;assert.equal(owner.thumb(d,port,j).data.complete,true);assert.equal(calls.length,n);
 head.generation++;z=owner.thumb(d,port,j,{maxFiles:1});assert.equal(z.data.generation,102);assert.equal(z.data.complete,true);assert.equal(calls.length,n);assert.equal(derived.size,1);
 const status=owner.thumbStatus(d);assert.equal(status.checked,3);assert.equal(status.current,false);assert.equal(Object.hasOwn(status,"catalogue"),false);
 assert.equal(properties.get("P03L_HEAD"),before);assert.equal(properties.get("P03L_AUTH"),auth);
 console.log("Thumbnail warmup: bounded checkpoint, busy resume, native/cached/missing distinction, no original mutation.");
}

{
 const destination=createFolder("NyanzManager-PortableRestore-LIVE"),archive=createFolder("NyanzManager-PreMigration-LIVE");
 const sourceHead=JSON.parse(properties.get("P03L_FRESH_BACKUP_SOURCE")),destinationHead={generation:0,manifest:{key:"private-restore-ref",sha256:"b".repeat(64),bytes:10}},plan={head:sourceHead,snapshotHash:"c".repeat(64),mediaHash:"d".repeat(64)};
 properties.set("P03L_PORTABLE_RESTORE_ROOT_ID",destination);
 properties.set("P03L_PORTABLE_RESTORE_HEAD",JSON.stringify(destinationHead));
 const args={archiveId:archive,sourceId:root,plan};
 assert.equal(owner.restoreMatch(d,args),false);
 const backupReceipt={archiveId:archive,sourceId:root,head:sourceHead,snapshotHash:plan.snapshotHash,mediaHash:plan.mediaHash};
 properties.set("P03L_RECORD_ARCHIVE_VERIFIED",JSON.stringify(backupReceipt));
 properties.set("P03L_PORTABLE_ROOT_ID",archive);
 assert.equal(owner.freshStatus(d).verified,true);
 properties.set("P03L_PORTABLE_ROOT_ID",destination);
 assert.equal(owner.freshStatus(d).verified,false);
 properties.set("P03L_PORTABLE_ROOT_ID",archive);
 properties.set("P03L_PORTABLE_RESTORE_RECEIPT",JSON.stringify({...args,plan:undefined,sourceHead,snapshotHash:plan.snapshotHash,mediaHash:plan.mediaHash,destinationId:destination,destinationHead}));
 assert.equal(owner.restoreMatch(d,args),true);
 assert.equal(owner.restoreMatch(d,{...args,plan:{...plan,head:{...sourceHead,generation:sourceHead.generation+1}}}),false);
 properties.set("P03L_PORTABLE_RESTORE_HEAD",JSON.stringify({...destinationHead,generation:1}));
 assert.equal(owner.restoreMatch(d,args),false);
 const trial=JSON.parse(properties.get("P03L_RECORD_TRIAL_V2_STATE"));
 trial.profiles.record.update.untrustedMethod={calls:1,ms:1,private:"secret-marker"};
 trial.profiles.record.update.createJson.private="secret-marker";
 properties.set("P03L_RECORD_TRIAL_V2_STATE",JSON.stringify(trial));
 const before=JSON.stringify([...props.entries()]),status=owner.releaseStatus(d);
 assert.equal(status.trial.schemas.legacy,7);assert.equal(status.trial.schemas.record,8);
 assert.equal(status.trial.functionalPassed,true);
 assert.equal(status.trial.profiles.record.update.createJson.calls,trial.profiles.record.update.createJson.calls);
 assert.equal(status.trial.profiles.record.update.createJson.ms,trial.profiles.record.update.createJson.ms);
 assert.equal(JSON.stringify(status.trial.regressions),JSON.stringify(trial.regressions));
 assert.ok(!JSON.stringify(status).includes("secret-marker"));assert.ok(!JSON.stringify(status).includes("untrustedMethod"));
 assert.equal(JSON.stringify([...props.entries()]),before);
 assert.equal(status.readyToPrepareMigration,false);assert.equal(status.restore.verified,false);
 assert.ok(!JSON.stringify(status).includes("private-restore-ref"));assert.ok(!JSON.stringify(status).includes("untouched"));
 console.log("Release gate: exact archive/destination receipt match, stale rejection and redacted read-only status.");
}
