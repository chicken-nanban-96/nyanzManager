import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import * as migration from "../src/p03e/gcs-migration.mjs";
const source=readFileSync(new URL("../gas/live/GcsCandidate.gs",import.meta.url),"utf8");
const hash=x=>createHash("sha256").update(x).digest("hex"),copy=x=>JSON.parse(JSON.stringify(x)),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),assertion=(x,c="INTEGRITY_ERROR")=>{if(!x)throw Error(c)};
let seq=0;const rows=new Map(),store={get:id=>rows.has(id)?copy(rows.get(id)):null,getMany:ids=>ids.map(id=>store.get(id)),query:({kinds})=>Array.from(rows.values()).filter(d=>kinds.includes(d.value.kind)).map(copy),commit:changes=>{for(const c of changes)assert.equal(c.version,rows.get(c.id)?.version??null);for(const c of changes)rows.set(c.id,{id:c.id,version:String(++seq),value:copy(c.value)})}};
const bytes=Uint8Array.from([1,2,3]),digest=hash(bytes),m={id:"local-fixture-admin-a",name:"a.mp4",mime:"video/mp4",ext:"mp4",size:3,sha256:digest,raw:{key:"drive-old",bytes:3,sha256:digest}};
store.commit([{id:"head",version:null,value:{kind:"head",format:"native-v3",generation:1,mediaCount:1,mediaBytes:3,shape:{}}},{id:"m-"+m.id,version:null,value:{kind:"media",order:1,value:m,access:["fixture-admin","fixture-member"]}}]);
const props=new Map([["P03L_GCS_CANDIDATE_BUCKET","fixture-bucket"],["P03L_GCS_CANDIDATE_SIGNER","fixture@fixture-project.iam.gserviceaccount.com"]]),d={hash,uuid:()=>String(++seq),nowMs:()=>Date.parse("2026-12-28T00:00:00Z"),properties:{get:k=>props.get(k)??null}};
let uploaded=false;const object=spec=>({key:spec.key,bytes:spec.size,sha256:spec.sha256,generation:"123"}),gcs={completed:spec=>uploaded?object(spec):null,start:()=>"fixture-session",status:()=>({offset:0,complete:false}),chunk:(spec,u,o,b)=>{assert.deepEqual(b,bytes);uploaded=true;return {offset:3,complete:true,object:object(spec)}},range:()=>bytes};
const args=["nfAssert_","nfRoute_","nfStore_","nfState_","nyanzGcsMigration_","nfSame_","nfOk_","nfOwner_","nfDrive_","nfTransfer_","nyanzGcsPort_"];
const mod=new Function(...args,source+"\nreturn {inspectNyanzGcsInventory,prepareNyanzGcsMigrationCandidate,stepNyanzGcsMigrationCandidate,checkNyanzGcsCutoverCandidate};")(assertion,()=>true,()=>store,()=>({}),migration,same,data=>({ok:true,data}),fn=>fn(d),()=>({withLock:fn=>fn(),verifyOriginal:()=>true}),()=>({range:()=>({bytes})}),{createGcsObjectPort:()=>gcs});
assert.deepEqual(mod.inspectNyanzGcsInventory().data,{generation:1,count:1,bytes:3,largest:3});assert.equal(rows.size,2);
assert.throws(()=>mod.prepareNyanzGcsMigrationCandidate(),/GCS_APPROVAL_REQUIRED/);assert.equal(rows.size,2);props.set("P03L_GCS_MIGRATION_APPROVED","YES");
assert.equal(mod.prepareNyanzGcsMigrationCandidate().data.cursor,0);assert.equal(mod.prepareNyanzGcsMigrationCandidate().data.cursor,0);
assert.throws(()=>mod.checkNyanzGcsCutoverCandidate(),/GCS_NOT_READY/);
for(let i=0;i<4;i++){const z=mod.stepNyanzGcsMigrationCandidate();if(z.data.complete)break}
assert.equal(mod.checkNyanzGcsCutoverCandidate().data.writesPerformed,0);assert.equal(store.get("m-"+m.id).value.value.raw.key,"drive-old");assert.equal(store.get("head").value.generation,1);
assert.equal(store.get("gcs-usage-2026-12").value.usage.counts.copy,3);assert.equal(store.get("gcs-usage-2026-12").value.usage.counts.verify,3);
console.log("PASS: owner inventory, explicit approval gate, durable progress/receipt, pre-transfer reservations, dry-run cutover, original references unchanged");

// A memo-only generation change must not restart or repeat an original copy.
const oldHead=store.get("head");store.commit([{id:"head",version:oldHead.version,value:{...oldHead.value,generation:2}}]);
assert.equal(mod.prepareNyanzGcsMigrationCandidate().data.complete,true);
assert.equal(store.get("gcs-usage-2026-12").value.usage.counts.copy,3);
// A new attached file refreshes the plan and retains the verified original.
const newer={...m,id:"local-fixture-admin-b",raw:{...m.raw,key:"drive-new"}},newHead=store.get("head");
store.commit([{id:"head",version:newHead.version,value:{...newHead.value,generation:3,mediaCount:2,mediaBytes:6}},{id:"m-"+newer.id,version:null,value:{kind:"media",order:2,value:newer,access:["fixture-admin","fixture-member"]}}]);
assert.equal(mod.prepareNyanzGcsMigrationCandidate().data.count,2);
assert.equal(store.get("gcs-storage-budget").value.reservedBytes,6);
assert.equal(mod.stepNyanzGcsMigrationCandidate().data.cursor,1);
assert.equal(store.get("gcs-usage-2026-12").value.usage.counts.copy,3);
console.log("PASS: unrelated updates do not restart migration; changed inventory reuses existing proofs");

// The Tokyo policy accounts for outbound verification, backup and reads together.
const reserveFn=new Function(...args,source+"\nreturn nfGcsReserveCandidate_;")(assertion,()=>true,()=>store,()=>({}),migration,same,data=>({ok:true,data}),fn=>fn(d),()=>({}),()=>({}),{});
props.set("P03L_GCS_CANDIDATE_BUCKET","nyanz-live-123-asia-northeast1");
reserveFn(d,store,"serve",11*1024**3);assert.throws(()=>reserveFn(d,store,"backup",2*1024**3),/GCS_BUDGET_LIMIT/);
assert.equal(store.get("gcs-usage-2026-12").value.usage.counts.serve,11*1024**3);
