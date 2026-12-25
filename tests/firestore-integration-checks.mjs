import assert from "node:assert/strict";
import {createFirestoreCandidate} from "../src/p03e/firestore-candidate.mjs";
import {createFirestoreTransport,createFirestoreJournalPort} from "../src/p03e/firestore-port.mjs";
import {fakeFirestore} from "./firestore-port-checks.mjs";
import {createHash} from "node:crypto";
import {createDemoData} from "../src/app/data.mjs";
import {detectMedia} from "../src/app/media.mjs";
import {createSnapshotJournal} from "../src/p03e/snapshot-journal.mjs";
import {createSyntheticServer} from "../src/p03e/server-runtime.mjs";
import {createIndependentBackup} from "../src/p03e/snapshot-backup.mjs";
const hash=v=>createHash("sha256").update(v).digest("hex"),byteSize=Buffer.byteLength;
let seq=0;const uuid=()=>"fixture-"+ ++seq,time=Date.parse("2026-12-25T01:00:00Z"),now=()=>new Date(time).toISOString(),admin="a".repeat(43),member="b".repeat(43);
function memory(prefix){
 let head=null,stage=null,held=false,reads=0,writes=0,failure=null;const files=new Map(),auth0={seq:0,challenges:[],members:[{userId:"fixture-admin",role:"admin",state:"active",displayName:"架空管理者"},{userId:"fixture-member",role:"member",state:"active",displayName:"架空利用者"}],sessions:[{tokenHash:hash(admin),userId:"fixture-admin",last:time/1000,expires:time/1000+28800},{tokenHash:hash(member),userId:"fixture-member",last:time/1000,expires:time/1000+28800}]};let auth=structuredClone(auth0);
 const check=()=>assert.ok(held);
 const p={withLock(fn){assert.ok(!held);held=true;try{return fn()}finally{held=false}},readHead(){check();return structuredClone(head)},writeHead(v){check();if(failure==="head"){failure=null;throw Error("WRITE_FAILED")}head=structuredClone(v)},readStageHead(){check();return structuredClone(stage)},writeStageHead(v){check();stage=structuredClone(v)},getBlob(k){check();reads++;return files.get(k)},putBlob(s){check();writes++;const k=prefix+uuid();files.set(k,s);return k},readAuth(){check();return structuredClone(auth)},writeAuth(v){check();auth=structuredClone(v)},putOriginal(m,b){check();const key=prefix+uuid();files.set(key,new Uint8Array(b));return {key,bytes:b.length,sha256:m.sha256}},getOriginal(r){check();return new Uint8Array(files.get(r.key))}};
 return {p,files,head:()=>structuredClone(head),metrics:()=>({reads,writes}),reset:()=>{reads=writes=0},fail:()=>failure="head",empty:()=>files.size===0};
}
const cfg={mode:"SYNTHETIC_ONLY",hash,hashBytes:hash,byteSize,detectMedia,compact:true,reuseParts:true,deferMedia:true,recordOriented:true};
const src=memory("src-"),fs=fakeFirestore(),store=createFirestoreTransport({project:"nyanz-fs-fixture",namespace:"candidate_123456789abc",request:fs.request}),dataPort=createFirestoreJournalPort({store,drivePort:src.p,hash,byteSize,enabled:()=>true}),j=()=>createSnapshotJournal({...cfg,backend:dataPort});
const seed=createDemoData({uuid,now}),s=seed.snapshot(),first=s.domain.shards.visit[0],second=s.domain.shards.visit[1];
const original={id:"local-record-fixture",name:"fixture.jpg",mime:"image/jpeg",ext:"jpg",bytes:Uint8Array.from([255,216,255,0,255,217])};
s.drafts={generation:1,owners:{"fixture-admin":{},"fixture-member":{draft:{id:"draft",revision:1,value:{title:"private draft",attachmentId:original.id},updatedAt:now()}}}};
assert.ok(j().initialize(s,id=>id===original.id?original:null).ok);
assert.equal(dataPort.withLock(()=>JSON.parse(dataPort.getBlob(dataPort.readHead().manifest.key)).schemaVersion),8);
const full=j().readCurrent({metadataOnly:true});assert.ok(full.ok,full.code);assert.deepEqual(full.data.snapshot,s);
assert.deepEqual(j().readRecordCurrent("visit",first.id).data.item,first);
assert.deepEqual(j().readMediaCurrent("fixture-admin").data.media,[]);
assert.equal(j().readMediaCurrent("fixture-member").data.media[0].id,original.id);
assert.equal(j().readRecordCurrent("legacyArchive","hidden").code,"VALIDATION_ERROR");
const make=()=>createFirestoreCandidate({project:"nyanz-fs-fixture",namespace:"candidate_123456789abc",request:fs.request,enabled:()=>true,mode:"SYNTHETIC_ONLY",port:src.p,hash,hashBytes:hash,byteSize,uuid,now:()=>time,authEnv:{hash,equal:(a,b)=>a===b,derive:()=>"q".repeat(43),exchange:()=>{throw Error("TEST_ONLY")}},deltaViews:true}).server;
let server=make();
const send=(action,payload={},token=admin,extra={})=>JSON.parse(server.handle(JSON.stringify({apiVersion:1,requestId:"req-"+ ++seq,action,auth:token,payload,...extra})));
assert.ok(send("view.load",{includeDrafts:true,historyMode:"paged"}).ok);
assert.equal(send("draft.get",{id:"draft"},member).data.value.title,"private draft");
assert.equal(send("draft.get",{id:"draft"}).code,"NOT_FOUND");
const card={operationId:"card-new",type:"chartNumber",fields:{catId:"cat-a",hospitalId:"hospital-a",number:"0012"}};
const before=dataPort.withLock(()=>dataPort.readHead()),prior=j().readCurrent({metadataOnly:true}).data;
fs.fail("before");const failure=send("record.create",card,member);assert.equal(failure.code,"OUTCOME_UNKNOWN");assert.deepEqual(dataPort.withLock(()=>dataPort.readHead()),before);
server=make();src.reset();const z=send("record.create",card,member,{includeView:true,historyMode:"paged",deltaBase:prior.generation});assert.ok(z.ok,z.code);assert.ok(z.view||z.viewDelta);
assert.equal(send("record.create",card,member).data.id,z.data.id);assert.equal(send("operation.status",{operationId:card.operationId},member).data.result.data.id,z.data.id);assert.equal(send("operation.status",{operationId:card.operationId}).code,"NOT_FOUND");
const fields={date:first.date.value,hospitalId:first.hospitalId,doctorKind:first.doctor.kind,doctorName:first.doctor.nameSnapshot??"",cats:first.cats.map(c=>({catId:c.catId,weightGrams:c.weightGrams,body:{value:c.body,attachments:c.attachments},regularCheck:c.regularCheck??null})),commonBody:"変更した共通メモ"};
const req={operationId:"visit-edit",target:{type:"visit",id:first.id},expectedRevision:first.revision,fields};
const get=(t,i)=>send("record.get",{target:{type:t,id:i}});
const oldSecond=j().readRecordCurrent("visit",second.id).data.item;
const beforeFast=j().readCurrent({metadataOnly:true}).data;
const expected=createDemoData({initialState:beforeFast.snapshot,actor:"fixture-admin",uuid,now,mediaLookup:id=>beforeFast.media.find(m=>m.id===id)});
const e=expected.save("visit",fields,first,"visit-edit");assert.ok(e.ok,e.code);
assert.ok(expected.notifications.generate([{kind:"other_update",occurrenceId:"visit-edit",at:time,recipients:["fixture-admin","fixture-member"],actor:"fixture-admin",target:{type:"visit",id:first.id}}]).ok);
const expectedSnapshot=expected.snapshot();expectedSnapshot.drafts=beforeFast.snapshot.drafts;
src.reset();
const v=send("record.update",req,admin,{includeView:true,historyMode:"paged",deltaBase:beforeFast.generation});assert.ok(v.ok,v.code);assert.equal(v.data.revision,first.revision+1);
assert.ok(v.viewDelta&&!v.view,"must return direct delta, not full projection");
assert.equal(v.viewDelta.baseGeneration,beforeFast.generation);assert.equal(v.viewDelta.shared.domain.rows.visit.upsert[0].id,first.id);
const measured=src.metrics();assert.equal(src.metrics().writes,0,"record metadata must not be written to Drive");assert.deepEqual(j().readCurrent({metadataOnly:true}).data.snapshot,expectedSnapshot);

server=make();assert.deepEqual(get("visit",second.id).data.item,oldSecond);assert.equal(get("visit",first.id).data.item.revision,first.revision+1);
assert.equal(send("record.update",req).data.id,first.id);
assert.equal(send("record.update",{...req,operationId:"stale-visit"}).code,"CONFLICT");
const page=send("record.historyPage",{target:{type:"visit",id:first.id},offset:0,limit:30,generation:null});assert.ok(page.ok,page.code);assert.equal(page.code,"OK");assert.ok(page.data.items.length>=1);
const hist=send("record.historyPage",{target:{type:"visit",id:first.id},offset:0,limit:1,generation:null});assert.ok(hist.ok,hist.code);assert.deepEqual(hist.data.items,page.data.items.slice(0,1));assert.equal(hist.data.total,page.data.total);
const staleHist=send("record.historyPage",{target:{type:"visit",id:first.id},offset:0,limit:1,generation:0});assert.equal(staleHist.code,"STALE_GENERATION");
src.reset();assert.ok(send("record.historyPage",{target:{type:"visit",id:first.id},offset:0,limit:1,generation:null}).ok);
src.reset();assert.ok(send("operation.status",{operationId:"visit-edit"}).ok);
assert.equal(send("operation.status",{operationId:"visit-edit"},member).code,"NOT_FOUND");
assert.equal(send("record.historyPage",{target:{type:"visit",id:first.id},offset:0,limit:1,generation:null},"x".repeat(43)).code,"SESSION_EXPIRED");
const after=j().readCurrent({metadataOnly:true});assert.ok(after.ok,after.code);assert.ok(after.data.snapshot.domain.history.some(h=>h.recordId===first.id));assert.deepEqual(page.data.items,after.data.snapshot.domain.history.filter(h=>h.recordId===first.id&&h.type==="visit").reverse());
assert.ok(after.data.snapshot.domain.operations["visit-edit"]);assert.equal(after.data.snapshot.drafts.owners["fixture-member"].draft.value.title,"private draft");
assert.ok(j().readMediaCurrent("fixture-member").ok);
const arc=memory("arc-"),dst=memory("dst-"),backup=createIndependentBackup({mode:"SYNTHETIC_ONLY",sourceId:"src",archiveId:"arc",archivePort:arc.p,emptyArchive:arc.empty,hash,hashBytes:hash,byteSize,detectMedia,now});
let capture;do{capture=backup.captureStep(j());assert.ok(capture.ok,capture.code)}while(!capture.data.complete);
assert.ok(backup.verify().ok);const dest=createSnapshotJournal({...cfg,backend:dst.p});const restore=backup.restoreIsolated({destinationId:"dst",destinationJournal:dest});assert.ok(restore.ok,restore.code);
assert.deepEqual(dest.readCurrent({metadataOnly:true}).data.snapshot,after.data.snapshot);assert.deepEqual(dest.readOriginal(original.id,0).data.bytes,original.bytes);
// Several ordinary edits are atomically resolved before compaction.
const current=j().readCurrent({metadataOnly:true}).data;
const req2={...req,operationId:"visit-edit-2",expectedRevision:first.revision+1,fields:{...fields,commonBody:"2回目"}};
src.reset();const v2=send("record.update",req2,admin,{includeView:true,historyMode:"paged",deltaBase:current.generation});assert.ok(v2.ok,v2.code);assert.ok(v2.viewDelta);assert.equal(src.metrics().writes,0);
assert.equal(dataPort.withLock(()=>JSON.parse(dataPort.getBlob(dataPort.readHead().manifest.key))).overlay.length,1); // preceding conflict used full compaction
const now2=j().readCurrent({metadataOnly:true});assert.ok(now2.ok,now2.code);assert.equal(now2.data.snapshot.domain.history.filter(h=>h.recordId===first.id).length,2);
const req3={...req2,operationId:"visit-edit-3",expectedRevision:first.revision+2,fields:{...fields,commonBody:"3回目"}};
const v3=send("record.update",req3,admin,{includeView:true,historyMode:"paged",deltaBase:now2.data.generation});assert.ok(v3.ok,v3.code);
assert.equal(dataPort.withLock(()=>JSON.parse(dataPort.getBlob(dataPort.readHead().manifest.key))).overlay.length,2);
assert.equal(j().readCurrent({metadataOnly:true}).data.snapshot.domain.history.filter(h=>h.recordId===first.id).length,3);
const h3=send("record.historyPage",{target:{type:"visit",id:first.id},offset:0,limit:30,generation:null});assert.equal(h3.data.total,3);
assert.ok(send("operation.status",{operationId:"visit-edit-3"}).ok);
assert.equal(send("operation.status",{operationId:"visit-edit-3"},member).code,"NOT_FOUND");
src.reset();const overlayView=send("view.load",{includeDrafts:true,historyMode:"paged"});assert.ok(overlayView.ok,overlayView.code);
assert.deepEqual(overlayView.data.shared.domain.shards.visit,j().readCurrent({metadataOnly:true}).data.snapshot.domain.shards.visit);
const beforeCreate=j().readCurrent({metadataOnly:true}).data;
const createReq={type:"visit",operationId:"new-visit-fast",fields:{...fields,commonBody:"新規の診察"}};
src.reset();const created=send("record.create",createReq,admin,{includeView:true,historyMode:"paged",deltaBase:beforeCreate.generation});
assert.ok(created.ok,created.code);assert.ok(created.viewDelta&&!created.view);assert.equal(src.metrics().writes,0);
assert.equal(created.data.revision,1);assert.equal(send("record.create",createReq,admin).data.id,created.data.id);
assert.equal(send("record.historyPage",{target:{type:"visit",id:created.data.id},offset:0,limit:10,generation:null}).data.total,0);
const afterCreate=j().readCurrent({metadataOnly:true});assert.ok(afterCreate.ok,afterCreate.code);assert.equal(afterCreate.data.snapshot.domain.shards.visit.at(-1).id,created.data.id);
const updateNew=send("record.update",{operationId:"edit-new-visit",target:{type:"visit",id:created.data.id},expectedRevision:1,fields:{...fields,commonBody:"新規の編集"}},admin,{includeView:true,historyMode:"paged",deltaBase:afterCreate.data.generation});
assert.ok(updateNew.ok,updateNew.code);assert.ok(updateNew.viewDelta);assert.equal(send("record.historyPage",{target:{type:"visit",id:created.data.id},offset:0,limit:10,generation:null}).data.total,1);
const reconstructed=j().readCurrent({metadataOnly:true});assert.ok(reconstructed.ok,reconstructed.code);
assert.equal(reconstructed.data.snapshot.domain.shards.visit.at(-1).revision,2);
const inv=j().portableInventory();assert.ok(inv.ok,inv.code);assert.ok(inv.data.entries.some(e=>e.kind==="original"));
assert.ok(inv.data.entries.every(e=>e.kind==="original"?src.files.has(e.ref.key):dataPort.withLock(()=>typeof dataPort.getBlob(e.ref.key)==="string")));
console.log("Record-oriented journal: schema 8 opt-in, existing authenticated API, replay/conflicts, private draft/media, full history and independent backup/restore passed.");


// General business-compatible writes still use the existing validators and
// complete projection/pack path, but related row values share one immutable
// blob. Exercise both create and update, history/replay and fallback.
{
 const noteFields={title:"架空メモの保存I/O",scope:{mode:"selected",catIds:["cat-a"]},hospitalId:null,folderId:null,tagIds:[],body:"本文"};
 const examFields={catId:"cat-a",hospitalId:"hospital-a",examinationTypeId:s.medical.records.examinationType[0].id,date:"2026-12-25",title:"架空検査の保存I/O",body:"検査本文"};
 for(const [type,fields] of [["note",noteFields],["examination",examFields]]){
  let item=null;
  for(const mode of ["create","update"]){
   const operationId="pack-"+type+"-"+mode,params=mode==="create"?{operationId,type,fields}:{operationId,target:{type,id:item.id},expectedRevision:item.revision,fields:{...fields,body:"変更した本文"}};
   const actor=mode==="create"?admin:member,actorId=mode==="create"?"fixture-admin":"fixture-member";
   const current=j().readCurrent({metadataOnly:true}).data,existingKeys=new Set(fs.docs.keys());
   src.reset();const result=send("record."+mode,params,actor,{includeView:true,historyMode:"paged",deltaBase:current.generation}),io=src.metrics();
   assert.ok(result.ok,result.code);item=result.data;
   const packs=dataPort.withLock(()=>[...fs.docs.keys()].filter(k=>!existingKeys.has(k)&&/\/fs-[a-f0-9]{64}-0$/.test(k)).map(k=>k.split("/").at(-1).slice(0,-2)).map(k=>[k,JSON.parse(dataPort.getBlob(k))]).filter(([k,v])=>v.kind==="visit-tx-v1"&&v.record?.id===item.id));
   assert.equal(packs.length,1,"expected one co-located record/operation blob");
   const [packKey,pack]=packs[0];assert.deepEqual(pack.record,item);assert.deepEqual(pack.history.after,item);assert.equal(pack.history.actor,actorId);
   assert.deepEqual(pack.operation.result.data??pack.operation.result.item,item);
   assert.deepEqual(j().readRecordCurrent(type,item.id).data.item,item);
   const history=send("record.historyPage",{target:{type,id:item.id},offset:0,limit:30,generation:null},actor);
   assert.ok(history.ok,history.code);assert.deepEqual(history.data.items[0],pack.history);
   assert.equal(send("record."+mode,params,actor).data.id,item.id);
   assert.equal(send("operation.status",{operationId},actor).data.result.data.id,item.id);
   assert.equal(send("operation.status",{operationId},actor===admin?member:admin).code,"NOT_FOUND");
   const inv=j().portableInventory();assert.ok(inv.ok,inv.code);assert.equal(inv.data.entries.filter(e=>e.ref.key===packKey).length,1);
   assert.ok(j().readCurrent({metadataOnly:true}).ok);
   console.log("Firestore authenticated "+type+" "+mode+" passed");
  }
 }
}

// Actual app upload route, staging restart, private draft, shared commit,
// Drive native byte retention, logical delete/restore and metadata edit.
{
 const photo="ffd8ff00ffd9",a=send("media.begin",{uploadId:"firestore-native-photo",name:"fixture.jpg",mime:"image/jpeg",size:6});
 assert.ok(a.ok,a.code);const id=a.data.id;server=make();
 assert.equal(send("media.chunk",{id,offset:0,hex:photo},member).code,"NOT_FOUND");
 assert.ok(send("media.chunk",{id,offset:0,hex:photo}).ok);server=make();assert.ok(send("media.finish",{id}).ok);
 const note={operationId:"firestore-attachment-note",type:"note",fields:{title:"架空添付",scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:{value:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[{type:"attachment",attrs:{useId:"fixture-use"}}]}]}},attachments:[{id:"fixture-use",attachmentId:id,placement:"inline",displayMode:"card",previewSize:"medium"}]}}};
 const d=send("draft.save",{id:"media-draft",expectedRevision:0,value:{action:"record.create",payload:note}});assert.ok(d.ok,d.code);
 assert.equal(send("media.info",{id},member).code,"NOT_FOUND");assert.equal(send("media.read",{id,offset:0,length:6}).data.hex,photo);
 server=make();const z=send("draft.submit",{id:"media-draft",expectedRevision:d.data.revision,operationId:note.operationId});assert.ok(z.ok,z.code);
 assert.equal(send("draft.get",{id:"media-draft"}).code,"NOT_FOUND");assert.equal(send("media.read",{id,offset:0,length:6},member).data.hex,photo);
 const m=j().portableInventory().data.entries.find(m=>m.kind==="original"&&m.meta.id===id);assert.ok(m&&src.files.has(m.ref.key));assert.ok(src.files.get(m.ref.key) instanceof Uint8Array);
 assert.equal(send("record.get",{target:{type:"note",id:z.data.id}},member).data.item.id,z.data.id);
 const params={operationId:"media-trash",target:{type:"note",id:z.data.id},expectedRevision:z.data.revision},del=send("trash.delete",params);assert.ok(del.ok,del.code);
 const deleted=j().readCurrent({metadataOnly:true}).data.snapshot.notes.records.note.find(v=>v.id===z.data.id);
 assert.ok(deleted.deletedAt);const restored=send("trash.restore",{...params,operationId:"media-restore",expectedRevision:deleted.revision});assert.ok(restored.ok,restored.code);
 assert.equal(send("media.read",{id,offset:0,length:6},member).data.hex,photo);
 console.log("Firestore candidate: authenticated staged native Drive original, draft privacy, sharing, trash/restore passed.");
}
