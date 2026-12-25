import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createDemoData} from "../src/app/data.mjs";
import {createSnapshotJournal} from "../src/p03e/snapshot-journal.mjs";
import {detectMedia} from "../src/app/media.mjs";
const hash=v=>createHash("sha256").update(v).digest("hex"),byteSize=Buffer.byteLength,now=()=>"2026-12-25T00:00:00Z";let seq=0;const uuid=()=>"fixture-"+ ++seq;
function memory(){
 let head=null,held=false,fault=false;const files=new Map();
 const check=()=>assert.ok(held);
 const p={withLock(fn){assert.ok(!held);held=true;try{return fn()}finally{held=false}},readHead(){check();return structuredClone(head)},writeHead(v){check();if(fault){fault=false;throw Error("WRITE_FAILED")}head=structuredClone(v)},getBlob(k){check();return files.get(k)},putBlob(s){check();const k=uuid();files.set(k,s);return k},putOriginal(m,b){check();const key=uuid();files.set(key,new Uint8Array(b));return {key,bytes:b.length,sha256:m.sha256}},getOriginal(r){check();return new Uint8Array(files.get(r.key))}};
 return {p,files,head:()=>structuredClone(head),fail:()=>fault=true}
}
const cfg={mode:"SYNTHETIC_ONLY",hash,hashBytes:hash,byteSize,detectMedia,compact:true,deferMedia:true,reuseParts:true,selectiveReads:true};
function setup(){
 const src=memory(),journal=()=>createSnapshotJournal({...cfg,backend:src.p}),model=createDemoData({uuid,now});
 const s=model.snapshot(),visit=s.domain.shards.visit[0];
 for(let i=0;i<80;i++){const r={...structuredClone(visit),id:"legacy-visit-"+i,revision:2};s.domain.shards.visit.push(r);s.domain.history.push({recordId:r.id,type:"visit",before:{...r,revision:1},after:structuredClone(r),at:now(),actor:"fixture-admin"})}
 const original={id:"local-migration-image",name:"test.jpg",mime:"image/jpeg",ext:"jpg",bytes:Uint8Array.from([255,216,255,0,255,217])};
 s.drafts={generation:1,owners:{"fixture-admin":{},"fixture-member":{draft:{id:"draft",revision:1,value:{attachmentId:original.id,text:"下書き"},updatedAt:now()}}}};
 assert.ok(journal().initialize(s,id=>id===original.id?original:null).ok);
 assert.equal(JSON.parse(src.files.get(src.head().manifest.key)).schemaVersion,7);
 let checkpoint=null,remembered=null;
 const opts={getCheckpoint:()=>checkpoint,setCheckpoint:r=>checkpoint=structuredClone(r),maxWrites:7,maxVerify:9};
 const activate=()=>journal().activateRecordGraph({getCheckpoint:opts.getCheckpoint,rememberSource:h=>{if(remembered)assert.deepEqual(remembered,h);remembered=structuredClone(h)}});
 return {src,journal,s,original,opts,activate,remembered:()=>remembered}
}
const x=setup(),before=x.src.head();let r=x.journal().recordMigrationStep(x.opts);assert.ok(r.ok,r.code);assert.equal(r.data.complete,false);assert.deepEqual(x.src.head(),before);assert.equal(x.activate().code,"NOT_READY");
let count=0;while(!r.data.complete){assert.ok(++count<1000);r=x.journal().recordMigrationStep(x.opts);assert.ok(r.ok,r.code);assert.deepEqual(x.src.head(),before)}
assert.equal(r.data.records,r.data.totalRecords);assert.equal(r.data.verified,r.data.totalRecords);assert.equal(r.data.phase,"ready");
x.src.fail();assert.equal(x.activate().code,"OUTCOME_UNKNOWN");assert.deepEqual(x.src.head(),before);assert.ok(x.activate().ok);assert.deepEqual(x.remembered(),before);
const next=x.journal().readCurrent({metadataOnly:true});assert.ok(next.ok,next.code);assert.deepEqual(next.data.snapshot,x.s);assert.equal(next.data.generation,before.generation+1);assert.deepEqual(x.journal().readOriginal(x.original.id,next.data.generation).data.bytes,x.original.bytes);
assert.equal(x.activate().data.changed,false);assert.equal(JSON.parse(x.src.files.get(x.src.head().manifest.key)).schemaVersion,8);
const y=setup();assert.ok(y.journal().recordMigrationStep(y.opts).ok);const old=y.journal().readCurrent({metadataOnly:true}).data;
const changed=structuredClone(old.snapshot);changed.domain.generation++;assert.ok(y.journal().commit(changed,old.generation).ok);const updated=y.src.head();assert.equal(y.journal().recordMigrationStep(y.opts).code,"SOURCE_MISMATCH");assert.deepEqual(y.src.head(),updated);
console.log("Bounded schema8 migration: "+r.data.totalRecords+" rows verified, "+count+" resume steps, pinned source, unchanged HEAD until explicit activation, full snapshot/original preservation and stale-source rejection passed.");
