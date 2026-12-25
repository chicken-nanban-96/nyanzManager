import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createDemoData} from "../src/app/data.mjs";
import {detectMedia} from "../src/app/media.mjs";
import {createSnapshotJournal} from "../src/p03e/snapshot-journal.mjs";
import {createPortableArchive} from "../src/p03e/portable-archive.mjs";
const hash=v=>createHash("sha256").update(v).digest("hex"),byteSize=Buffer.byteLength;
const original={id:"local-portable",name:"test.jpg",mime:"image/jpeg",ext:"jpg",bytes:Uint8Array.from([255,216,255,0,255,217])};
let seq=0;const uuid=()=>"id-"+ ++seq,now=()=>"2026-12-25T00:00:00Z";
function memory(prefix){
 const files=new Map();let head=null,stage=null,held=false;
 const p={withLock(fn){assert.ok(!held);held=true;try{return fn()}finally{held=false}},getBlob:key=>files.get(key),putBlob(s){const k=prefix+uuid();files.set(k,s);return k},readHead:()=>structuredClone(head),writeHead:v=>{head=structuredClone(v)},readStageHead:()=>structuredClone(stage),writeStageHead:v=>{stage=structuredClone(v)},putOriginal(m,b){const key=prefix+uuid();files.set(key,new Uint8Array(b));return {key,bytes:b.length,sha256:m.sha256}},getOriginal:r=>new Uint8Array(files.get(r.key))};
 return {p,files,empty:()=>files.size===0}
}
const config={mode:"SYNTHETIC_ONLY",hash,hashBytes:hash,byteSize,detectMedia,compact:true,deferMedia:true,reuseParts:true,selectiveReads:true};
const makeJournal=backend=>createSnapshotJournal({...config,backend});
const src=memory("src-"),dst=memory("dst-"),j=makeJournal(src.p),seed=createDemoData({uuid,now}),model=createDemoData({uuid,now,initialState:seed.snapshot(),mediaLookup:id=>id===original.id?original:null});
const body={value:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[{type:"attachment",attrs:{useId:"portable-use"}}]}]}},attachments:[{id:"portable-use",attachmentId:original.id,placement:"inline",displayMode:"card",previewSize:"medium"}]};
const payload={title:"架空退避",scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body};
const n=model.save("note",payload,null,"portable-note");assert.ok(n.ok);assert.ok(model.save("note",{...payload,body:"更新後"},n.item,"portable-update").ok);
const snapshot=model.snapshot();snapshot.drafts={generation:1,owners:{"fixture-admin":{},"fixture-member":{draft:{id:"draft",revision:1,value:{attachmentId:original.id,text:"下書き"},updatedAt:now()}}}};
assert.ok(j.initialize(snapshot,id=>id===original.id?original:null).ok);
const old=j.readCurrent({metadataOnly:true}).data,inventory=j.portableInventory().data;
src.files.set("unreferenced","DO-NOT-COPY-AUTH-OR-ORPHAN");
const files=new Map(),archive={readText:k=>files.has(k)?files.get(k):null,readBinary:k=>files.has(k)?new Uint8Array(files.get(k)):null,putText(k,v){assert.ok(!files.has(k));files.set(k,v)},putBinary(k,v){assert.ok(!files.has(k));files.set(k,new Uint8Array(v))}};
let checkpoint=null,copyReads=0;const make=()=>createPortableArchive({archive,hash,hashBytes:hash,byteSize,sourceId:"src",archiveId:"arc",readProgress:()=>checkpoint,writeProgress:v=>{checkpoint=v}});
let a=make(),r=a.capture({sourceJournal:j,sourcePort:src.p,maxFiles:2});assert.ok(r.ok);assert.equal(r.data.progress,2);assert.equal(r.data.complete,false);assert.throws(()=>a.openReadPort(),/NOT_READY/);
const changed=createDemoData({uuid,now,initialState:old.snapshot});assert.ok(changed.save("chartNumber",{catId:"cat-a",hospitalId:"hospital-a",number:"7788"},null,"later").ok);assert.ok(j.commit(changed.snapshot(),old.generation).ok);
// Resume without asking current source for a new snapshot.
const pinned={portableInventory(){throw Error("MUST_NOT_REPLAN")}};
checkpoint=null; // Even lost progress can be recovered from verified copies.
do{a=make();r=a.capture({sourceJournal:pinned,sourcePort:src.p,maxFiles:3});assert.equal(r.ok,true,r.code)}while(!r.data.complete);
assert.equal(r.data.sourceGeneration,old.generation);assert.equal(files.size,inventory.entries.length+2);assert.ok(![...files.values()].some(v=>typeof v==="string"&&v.includes("DO-NOT-COPY")));
assert.ok(a.verify({makeJournal}).ok);
const noSource={withLock(){throw Error("SOURCE_UNAVAILABLE")}};assert.ok(a.capture({sourceJournal:pinned,sourcePort:noSource}).data.complete);
// Archive files can be re-uploaded under different physical Drive IDs; only
// their portable names and contents matter. Restore never reads source.
const restored=memory("new-drive-");let z;
do{z=a.restoreStep({destinationId:"new-root",destinationJournal:makeJournal(restored.p),emptyDestination:restored.empty,makeJournal,maxFiles:2});assert.equal(z.ok,true,z.code)}while(!z.data.complete);
const after=makeJournal(restored.p).readCurrent().data;assert.deepEqual(after.snapshot,old.snapshot);assert.deepEqual(after.media[0].bytes,original.bytes);assert.ok([...restored.files.keys()].every(k=>k.startsWith("new-drive-")));
assert.equal(a.restoreStep({destinationId:"src",destinationJournal:j,emptyDestination:()=>false,makeJournal}).code,"UNSAFE_ROOT");
const raw=inventory.entries.find(e=>e.kind==="original");assert.ok(raw);const rawName="file-"+raw.ref.key+".bin";files.set(rawName,Uint8Array.from([1,2,3,4,5,6]));const bad=memory("bad-");const badRestore=a.restoreStep({destinationId:"bad-root",destinationJournal:makeJournal(bad.p),emptyDestination:bad.empty,makeJournal});assert.equal(badRestore.ok,false);assert.equal(bad.p.readHead(),null);
console.log("Portable checkpoint: pinned graph, resume, no auth/orphans, independent restore with new Drive IDs, corrupted original rejection passed.");
