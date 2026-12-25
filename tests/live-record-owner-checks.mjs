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
const owner=runInNewContext(body+"\n({step:liveRecordTrialStep_,finish:liveRecordTrialFinish_,resume:liveRecordTrialResume_,migrate:liveRecordMigration_})",ctx);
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
assert.equal(r.data.functionalPassed,true);assert.equal(r.data.meetsTarget,true);assert.ok(r.data.measurements.record.createMs>=0);
assert.ok(r.data.measurements.record.attachmentSaveMs>=0);assert.notEqual(properties.get("P03L_RECORD_TRIAL_ROOT_ID"),root);
assert.ok([...files.values()].every(x=>!x.meta.parents.includes(root)));
console.log("Owner trial: isolated private root, legacy to record migration, authenticated visit update/create, native attachment round trip, source HEAD/auth/HTTP untouched.");
