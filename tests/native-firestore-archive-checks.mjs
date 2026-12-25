import {prepareBackupZip} from "../src/app/zip.mjs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createDemoData} from "../src/app/data.mjs";
import {detectMedia} from "../src/app/media.mjs";
import {createSnapshotJournal} from "../src/p03e/snapshot-journal.mjs";
import {createNativeFirestoreTransport} from "../src/p03e/native-firestore-transport.mjs";
import {createNativeFirestoreJournal} from "../src/p03e/native-firestore-journal.mjs";
import {createLogicalArchive,createFirestoreMigration} from "../src/p03e/logical-archive.mjs";
import {fakeNativeFirestore} from "./fake-native-firestore.mjs";
const hash=v=>createHash("sha256").update(v).digest("hex"),byteSize=Buffer.byteLength;
let seq=0;const uuid=()=>"fixture-"+ ++seq,now=()=>"2026-12-25T00:00:00Z";
function memory(prefix){
 const files=new Map();let head=null,stage=null,held=false,originalWrites=0;
 const check=()=>assert.ok(held);
 const port={withLock(fn){assert.ok(!held);held=true;try{return fn()}finally{held=false}},getBlob(k){check();return files.get(k)},putBlob(s){check();const k=prefix+uuid();files.set(k,s);return k},readHead(){check();return structuredClone(head)},writeHead(v){check();head=structuredClone(v)},readStageHead(){check();return structuredClone(stage)},writeStageHead(v){check();stage=structuredClone(v)},putOriginal(m,b){check();originalWrites++;const key=prefix+uuid();files.set(key,new Uint8Array(b));return {key,bytes:b.length,sha256:m.sha256}},getOriginal(r){check();const v=files.get(r.key);assert.ok(v instanceof Uint8Array);return new Uint8Array(v)}};
 return {port,files,writes:()=>originalWrites,empty:()=>files.size===0}
}
function target(drive,namespace){
 const f=fakeNativeFirestore("nyanz-fs-fixture",namespace),store=createNativeFirestoreTransport({project:"nyanz-fs-fixture",namespace,request:f.request,byteSize}),port=drive.port;
 return {port,f,journal:createNativeFirestoreJournal({...cfg,backend:port,store}),empty:()=>!store.get("head")&&!store.get("restore")}
}
const cfg={mode:"SYNTHETIC_ONLY",hash,hashBytes:hash,byteSize,detectMedia,compact:true,deferMedia:true,reuseParts:true,selectiveReads:true};
const drive=memory("src-"),source=createSnapshotJournal({...cfg,backend:drive.port});
const photo={id:"local-logical-photo",name:"架空.jpg",mime:"image/jpeg",ext:"jpg",bytes:Uint8Array.from([255,216,255,0,255,217])};
const pdf={id:"local-logical-pdf",name:"架空.pdf",mime:"application/pdf",ext:"pdf",bytes:new Uint8Array(Buffer.from("%PDF-1.4\n%%EOF\n"))};
const originals=[photo,pdf],model=createDemoData({uuid,now,mediaLookup:id=>originals.find(m=>m.id===id)});
const fields=id=>({title:"架空"+id,scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:{value:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[{type:"attachment",attrs:{useId:"fixture-use"}}]}]}},attachments:[{id:"fixture-use",attachmentId:id,placement:"inline",displayMode:"card",previewSize:"medium"}]}});
const n=model.save("note",fields(photo.id),null,"logical-note");assert.ok(n.ok,n.code);
const p=model.save("note",fields(pdf.id),null,"logical-pdf");assert.ok(p.ok,p.code);
assert.ok(model.save("note",{...fields(photo.id),title:"更新済み"},n.item,"logical-update").ok);
const snapshot=model.snapshot();assert.ok(source.initialize(snapshot,id=>originals.find(m=>m.id===id)).ok);const initial=source.readCurrent({metadataOnly:true}).data;
const files=new Map();let binaryWrites=0;const textReads=[];
const archive={readText:k=>{textReads.push(k);return files.has(k)?files.get(k):null},putText(k,v){assert.ok(!files.has(k));files.set(k,v)},readBinary:k=>files.has(k)?new Uint8Array(files.get(k)):null,putBinary(k,v){assert.ok(!files.has(k));binaryWrites++;files.set(k,new Uint8Array(v))}};
const service=()=>createLogicalArchive({archive,sourceId:"source",archiveId:"archive",hash,hashBytes:hash,byteSize,now,onError:e=>{console.error(e.stack)}});
let a=service(),z=a.captureStep({run:"first",sourceJournal:source,sourcePort:drive.port,maxFiles:1});assert.ok(z.ok,z.code);assert.equal(z.data.complete,false);assert.equal(a.exportJson("first").code,"NOT_READY");
a=service();z=a.captureStep({run:"first",sourceJournal:source,sourcePort:drive.port,maxFiles:1});assert.ok(z.ok,z.code);assert.equal(z.data.complete,true);assert.equal(binaryWrites,2);
assert.deepEqual(a.exportJson("first").data.snapshot,initial.snapshot);assert.ok(a.catalogue("first",0,30).data.items.some(x=>x.id===n.item.id&&x.type==="note"));assert.equal(a.verifyReady("first").code,"BACKUP_NOT_VERIFIED");assert.equal(a.verifyStep("first",1,1).data.complete,false);assert.equal(a.verifyReady("first").code,"BACKUP_NOT_VERIFIED");const csv=a.exportCsv("first");assert.ok(csv.ok&&csv.data.records>0&&csv.data.csv.includes("record_json"));
assert.ok([...files.keys()].some(k=>k==="nyanz-first-domain.json"));assert.ok(![...files.values()].some(v=>typeof v==="string"&&v.includes("TOKEN_SECRET")));
const beforeWrites=drive.writes(),dest=target(drive,"native_123456789abc");let plan=null,fast=false,fullReads=0;const wrappedSource={...source,readPortableCurrent:()=>{fullReads++;return source.readPortableCurrent()}};const migration=()=>createFirestoreMigration({sourceJournal:wrappedSource,sourcePort:drive.port,destinationJournal:dest.journal,sourceId:"source",destinationId:"target",archiveService:a,run:"first",emptyDestination:dest.empty,hash,hashBytes:hash,readPlan:()=>plan,writePlan:v=>plan=structuredClone(v),readFrozenHead:fast?()=>drive.port.withLock(()=>drive.port.readHead()):null,reuseNativeOriginals:fast});
assert.equal(migration().step().code,"BACKUP_NOT_VERIFIED");assert.equal(a.verifyStep("first",0,1).data.complete,true);assert.ok(a.verifyReady("first").ok);
const zip=await prepareBackupZip(async(action,p)=>{const generation=0,wrap=(r,extra)=>r.ok?{...r,data:{...r.data,...extra}}:r;if(action==="backup.exportManifest")return wrap(a.exportManifest("first"),{backupGeneration:generation});if(p.generation!==generation)return {ok:false,code:"STALE_GENERATION"};if(action==="backup.exportSnapshot")return wrap(a.exportSnapshot("first",p.offset),{generation});if(action==="backup.exportOriginal")return wrap(a.exportOriginal("first",p.id,p.offset),{generation});throw Error("INVALID_ACTION")});assert.ok(zip.ok,zip.code);assert.equal(zip.data.originals,2);assert.ok(zip.data.blob.size>0);
textReads.length=0;const originalExport=a.exportOriginal("first",photo.id,0);assert.ok(originalExport.ok);assert.deepEqual(textReads,["nyanz-first-manifest.json","nyanz-first-complete.json"]);
const manifestKey="nyanz-first-manifest.json",manifestRaw=files.get(manifestKey),badManifest=JSON.parse(manifestRaw);badManifest.media[0].size++;files.set(manifestKey,JSON.stringify(badManifest));assert.equal(a.exportOriginal("first",photo.id,0).ok,false);files.set(manifestKey,manifestRaw);

let m=migration().step();assert.ok(m.ok&&!m.data.complete&&m.data.progress===1);fast=true;const beforeResumeReads=fullReads;m=migration().step();assert.ok(m.ok&&!m.data.complete&&m.data.progress===2);assert.equal(fullReads,beforeResumeReads,"resuming must not reconstruct legacy source on every file");for(let i=0;i<30;i++){m=migration().step();assert.ok(m.ok,m.code);if(m.data.complete)break}assert.equal(m.data.complete,true);assert.equal(m.data.activated,false);assert.equal(drive.writes(),beforeWrites);assert.deepEqual(dest.journal.readCurrent({metadataOnly:true}).data.snapshot,initial.snapshot);assert.deepEqual(source.portableInventory().data.entries.filter(e=>e.kind==="original"),dest.journal.portableInventory().data.entries.filter(e=>e.kind==="original"));assert.deepEqual(dest.journal.readOriginal(photo.id,0).data.bytes,photo.bytes);
dest.f.reset();const item=dest.journal.readMediaItemCurrent("fixture-admin",photo.id);assert.ok(item.ok);assert.equal(item.data.media.length,1);assert.equal(item.data.media[0].id,photo.id);assert.equal(dest.f.stats.batchGet,1);assert.equal(dest.f.stats.query,0);dest.f.reset();assert.deepEqual(dest.journal.readMediaItemCurrent("fixture-member","local-absent").data.media,[]);assert.equal(dest.f.stats.query,0);
dest.f.reset();const portable=dest.journal.readPortableCurrent();assert.ok(portable.ok);assert.deepEqual(portable.data.snapshot,initial.snapshot);assert.equal(dest.f.stats.query,1);assert.equal(portable.data.inventory.snapshotHash,hash(JSON.stringify(initial.snapshot)));
assert.ok(migration().step().data.complete);
const fresh=memory("restore-"),full=target(fresh,"native_abcdef123456");let restore;for(let i=0;i<30;i++){restore=a.restoreStep({run:"first",destinationId:"restore",destinationJournal:full.journal,emptyDestination:full.empty});assert.ok(restore.ok,restore.code);if(restore.data.complete)break}assert.equal(restore.data.complete,true);assert.deepEqual(full.journal.readCurrent({metadataOnly:true}).data.snapshot,initial.snapshot);assert.deepEqual(full.journal.readOriginal(pdf.id,0).data.bytes,pdf.bytes);
const selectDrive=memory("select-"),selected=target(selectDrive,"native_111111111111"),preview=a.previewSelection("first",[n.item.id]);assert.ok(preview.ok,preview.code);
for(let i=0;i<30;i++){restore=a.restoreStep({run:"first",destinationId:"selection",destinationJournal:selected.journal,emptyDestination:selected.empty,selection:[n.item.id]});assert.ok(restore.ok,restore.code);if(restore.data.complete)break}assert.equal(restore.data.complete,true);assert.ok(selected.journal.readRecordCurrent("note",n.item.id).ok);assert.equal(selected.journal.readRecordCurrent("note",p.item.id).code,"NOT_FOUND");
const altered=createDemoData({uuid,now,initialState:initial.snapshot,mediaLookup:id=>originals.find(m=>m.id===id)});assert.ok(altered.save("chartNumber",{catId:"cat-a",hospitalId:"hospital-a",number:"0012"},null,"later").ok);assert.ok(source.commit(altered.snapshot(),initial.generation).ok);assert.equal(migration().step().code,"STALE_GENERATION");
z=a.captureStep({run:"second",sourceJournal:source,sourcePort:drive.port,maxFiles:4});assert.ok(z.ok,z.code);assert.equal(z.data.complete,true);assert.equal(binaryWrites,2,"unchanged original content must not be copied again");
let cursor=a.captureStep({run:"cursor",sourceJournal:source,sourcePort:drive.port,maxFiles:1,offset:0});assert.equal(cursor.data.progress,1);const removed=[...files.keys()].find(k=>k.startsWith("nyanz-cursor-verified-"));const savedReceipt=files.get(removed);files.delete(removed);cursor=a.captureStep({run:"cursor",sourceJournal:source,sourcePort:drive.port,maxFiles:1,offset:1});assert.equal(cursor.data.complete,false);assert.equal(files.get(removed),savedReceipt);cursor=a.captureStep({run:"cursor",sourceJournal:source,sourcePort:drive.port,maxFiles:1,offset:cursor.data.progress});assert.equal(cursor.data.complete,true);assert.equal(binaryWrites,2);assert.equal(a.verifyStep("cursor",1,1,{sequential:true}).data.progress,0);assert.equal(a.verifyStep("cursor",0,1,{sequential:true}).data.complete,true);assert.deepEqual(a.exportJson("first").data.snapshot,initial.snapshot);
const key=[...files.keys()].find(k=>k.startsWith("original-")&&k.endsWith(".pdf")),old=files.get(key);files.set(key,new Uint8Array(old.length));assert.equal(a.verifyStep("first",0,4).ok,false);files.set(key,old);
assert.equal(a.restoreStep({run:"first",destinationId:"source",destinationJournal:source,emptyDestination:drive.empty}).code,"UNSAFE_ROOT");
console.log("Logical JSON backup, resumable originals, differential reuse, full and selected restore, zero-copy Drive migration, stale source and corrupt archive refusal passed.");
