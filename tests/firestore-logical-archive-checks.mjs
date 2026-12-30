import {prepareBackupZip} from "../src/app/zip.mjs";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createDemoData} from "../src/app/data.mjs";
import {detectMedia} from "../src/app/media.mjs";
import {createSnapshotJournal} from "../src/p03e/snapshot-journal.mjs";
import {createFirestoreTransport,createFirestoreJournalPort} from "../src/p03e/firestore-port.mjs";
import {createLogicalArchive,createFirestoreMigration} from "../src/p03e/logical-archive.mjs";
import {fakeFirestore} from "./firestore-port-checks.mjs";
const hash=v=>createHash("sha256").update(v).digest("hex"),byteSize=Buffer.byteLength;
let seq=0;const uuid=()=>"fixture-"+ ++seq,now=()=>"2026-12-25T00:00:00Z";
function memory(prefix){
 const files=new Map();let head=null,stage=null,held=false,originalWrites=0;
 const check=()=>assert.ok(held);
 const port={withLock(fn){assert.ok(!held);held=true;try{return fn()}finally{held=false}},getBlob(k){check();return files.get(k)},putBlob(s){check();const k=prefix+uuid();files.set(k,s);return k},readHead(){check();return structuredClone(head)},writeHead(v){check();head=structuredClone(v)},readStageHead(){check();return structuredClone(stage)},writeStageHead(v){check();stage=structuredClone(v)},putOriginal(m,b){check();originalWrites++;const key=prefix+uuid();files.set(key,new Uint8Array(b));return {key,bytes:b.length,sha256:m.sha256}},getOriginal(r){check();const v=files.get(r.key);assert.ok(v instanceof Uint8Array);return new Uint8Array(v)}};
 return {port,files,writes:()=>originalWrites,empty:()=>files.size===0}
}
function target(drive,namespace){
 const f=fakeFirestore("nyanz-fs-fixture",namespace),store=createFirestoreTransport({project:"nyanz-fs-fixture",namespace,request:f.request}),port=createFirestoreJournalPort({store,drivePort:drive.port,hash,byteSize,enabled:()=>true});
 return {port,f,journal:createSnapshotJournal({...cfg,recordOriented:true,backend:port}),empty:()=>port.empty()}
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
const files=new Map();let binaryWrites=0,receiptReads=0;
const archive={readText:k=>{if(/-integrity-local-/.test(k))receiptReads++;return files.has(k)?files.get(k):null},putText(k,v){assert.ok(!files.has(k));files.set(k,v)},readBinary:k=>files.has(k)?new Uint8Array(files.get(k)):null,putBinary(k,v){assert.ok(!files.has(k));binaryWrites++;files.set(k,new Uint8Array(v))}};
const service=()=>createLogicalArchive({archive,sourceId:"source",archiveId:"archive",hash,hashBytes:hash,byteSize,now,onError:e=>{console.error(e.stack)}});
let a=service(),z=a.captureStep({run:"first",sourceJournal:source,sourcePort:drive.port,maxFiles:0});
assert.ok(z.ok,z.code);assert.equal(z.data.complete,false);assert.equal(z.data.progress,0);assert.equal(binaryWrites,0);assert.equal(JSON.parse(files.get("nyanz-first-manifest.json")).sourceGeneration,initial.generation);
z=a.captureStep({run:"first",sourceJournal:source,sourcePort:drive.port,maxFiles:1});assert.ok(z.ok,z.code);assert.equal(z.data.complete,false);assert.equal(a.exportJson("first").code,"NOT_READY");
a=service();z=a.captureStep({run:"first",sourceJournal:source,sourcePort:drive.port,maxFiles:1});assert.ok(z.ok,z.code);assert.equal(z.data.complete,true);assert.equal(binaryWrites,2);
assert.deepEqual(a.exportJson("first").data.snapshot,initial.snapshot);assert.equal(a.verifyReady("first").code,"BACKUP_NOT_VERIFIED");assert.equal(a.verifyStep("first",1,1).data.complete,false);assert.equal(a.verifyReady("first").code,"BACKUP_NOT_VERIFIED");const csv=a.exportCsv("first");assert.ok(csv.ok&&csv.data.records>0&&csv.data.csv.includes("record_json"));
assert.ok([...files.keys()].some(k=>k==="nyanz-first-domain.json"));assert.ok(![...files.values()].some(v=>typeof v==="string"&&v.includes("TOKEN_SECRET")));
const beforeWrites=drive.writes(),dest=target(drive,"candidate_123456789abc");let plan=null;const migration=()=>createFirestoreMigration({sourceJournal:source,sourcePort:drive.port,destinationJournal:dest.journal,sourceId:"source",destinationId:"target",archiveService:a,run:"first",emptyDestination:dest.empty,hash,hashBytes:hash,readPlan:()=>plan,writePlan:v=>plan=structuredClone(v)});
assert.equal(migration().step().code,"BACKUP_NOT_VERIFIED");assert.equal(a.verifyStep("first",0,1).data.complete,true);assert.ok(a.verifyReady("first").ok);const beforeReceiptReads=receiptReads;const sealed=a.verifyReady("first",{summaryOnly:true});assert.ok(sealed.ok);assert.equal(sealed.data.originals,2);assert.equal(receiptReads,beforeReceiptReads);const sealKey="nyanz-first-integrity.json",seal=files.get(sealKey);files.delete(sealKey);assert.equal(a.verifyReady("first",{summaryOnly:true}).code,"BACKUP_NOT_VERIFIED");files.set(sealKey,seal);const partKey="nyanz-first-domain.json",part=files.get(partKey);files.set(partKey,part+" ");assert.equal(a.verifyReady("first",{summaryOnly:true}).code,"INTEGRITY_ERROR");files.set(partKey,part);
const zip=await prepareBackupZip(async(action,p)=>{const generation=0,wrap=(r,extra)=>r.ok?{...r,data:{...r.data,...extra}}:r;if(action==="backup.exportManifest")return wrap(a.exportManifest("first"),{backupGeneration:generation});if(p.generation!==generation)return {ok:false,code:"STALE_GENERATION"};if(action==="backup.exportSnapshot")return wrap(a.exportSnapshot("first",p.offset),{generation});if(action==="backup.exportOriginal")return wrap(a.exportOriginal("first",p.id,p.offset),{generation});throw Error("INVALID_ACTION")});assert.ok(zip.ok,zip.code);assert.equal(zip.data.originals,2);assert.ok(zip.data.blob.size>0);
let m;for(let i=0;i<10;i++){m=migration().step();assert.ok(m.ok,m.code);if(m.data.complete)break}assert.equal(m.data.complete,true);assert.equal(m.data.activated,false);assert.equal(drive.writes(),beforeWrites);assert.deepEqual(dest.journal.readCurrent({metadataOnly:true}).data.snapshot,initial.snapshot);assert.deepEqual(source.portableInventory().data.entries.filter(e=>e.kind==="original"),dest.journal.portableInventory().data.entries.filter(e=>e.kind==="original"));assert.deepEqual(dest.journal.readOriginal(photo.id,0).data.bytes,photo.bytes);
assert.ok(migration().step().data.complete);
const fresh=memory("restore-"),full=target(fresh,"candidate_abcdef123456");let restore;for(let i=0;i<10;i++){restore=a.restoreStep({run:"first",destinationId:"restore",destinationJournal:full.journal,emptyDestination:full.empty});assert.ok(restore.ok,restore.code);if(restore.data.complete)break}assert.equal(restore.data.complete,true);assert.deepEqual(full.journal.readCurrent({metadataOnly:true}).data.snapshot,initial.snapshot);assert.deepEqual(full.journal.readOriginal(pdf.id,0).data.bytes,pdf.bytes);
const selectDrive=memory("select-"),selected=target(selectDrive,"candidate_111111111111"),preview=a.previewSelection("first",[n.item.id]);assert.ok(preview.ok,preview.code);
for(let i=0;i<10;i++){restore=a.restoreStep({run:"first",destinationId:"selection",destinationJournal:selected.journal,emptyDestination:selected.empty,selection:[n.item.id]});assert.ok(restore.ok,restore.code);if(restore.data.complete)break}assert.equal(restore.data.complete,true);assert.ok(selected.journal.readRecordCurrent("note",n.item.id).ok);assert.equal(selected.journal.readRecordCurrent("note",p.item.id).code,"NOT_FOUND");
const altered=createDemoData({uuid,now,initialState:initial.snapshot,mediaLookup:id=>originals.find(m=>m.id===id)});assert.ok(altered.save("chartNumber",{catId:"cat-a",hospitalId:"hospital-a",number:"0012"},null,"later").ok);assert.ok(source.commit(altered.snapshot(),initial.generation).ok);assert.equal(migration().step().code,"BACKUP_SOURCE_MISMATCH");
z=a.captureStep({run:"second",sourceJournal:source,sourcePort:drive.port,maxFiles:4});assert.ok(z.ok,z.code);assert.equal(z.data.complete,true);assert.equal(binaryWrites,2,"unchanged original content must not be copied again");assert.deepEqual(a.exportJson("first").data.snapshot,initial.snapshot);
const key=[...files.keys()].find(k=>k.startsWith("original-")&&k.endsWith(".pdf")),old=files.get(key);files.set(key,new Uint8Array(old.length));assert.equal(a.verifyStep("first",0,4).ok,false);files.set(key,old);
assert.equal(a.restoreStep({run:"first",destinationId:"source",destinationJournal:source,emptyDestination:drive.empty}).code,"UNSAFE_ROOT");
console.log("Logical JSON backup, resumable originals, differential reuse, full and selected restore, zero-copy Drive migration, stale source and corrupt archive refusal passed.");
