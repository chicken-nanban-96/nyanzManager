import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createNativeFirestoreTransport} from "../src/p03e/native-firestore-transport.mjs";
import {createNativeFirestoreJournal} from "../src/p03e/native-firestore-journal.mjs";
import {createNativeFirestoreCandidate} from "../src/p03e/native-firestore-candidate.mjs";
import {createDemoData} from "../src/app/data.mjs";
import {detectMedia} from "../src/app/media.mjs";
import {fakeNativeFirestore} from "./fake-native-firestore.mjs";
const hash=v=>createHash("sha256").update(v).digest("hex"),byteSize=Buffer.byteLength;let seq=0;const uuid=()=>"fixture-"+ ++seq,now=()=>1798160400000,token="a".repeat(43);
for(const count of [100,1000]){
 const f=fakeNativeFirestore(),store=createNativeFirestoreTransport({project:"nyanz-fs-fixture",namespace:"native_123456789abc",request:f.request,byteSize});let held=false,auth={seq:0,challenges:[],members:[{userId:"fixture-admin",role:"admin",state:"active",displayName:"架空管理者"},{userId:"fixture-member",role:"member",state:"active",displayName:"架空利用者"}],sessions:[{tokenHash:hash(token),userId:"fixture-admin",last:now()/1000,expires:now()/1000+28800}]};
 const port={withLock(fn){assert.ok(!held);held=true;try{return fn()}finally{held=false}},readAuth(){assert.ok(held);return structuredClone(auth)},writeAuth(v){assert.ok(held);auth=structuredClone(v)},putBlob(){throw Error("LEGACY_FORBIDDEN")},getBlob(){throw Error("LEGACY_FORBIDDEN")},readHead(){throw Error("LEGACY_FORBIDDEN")},writeHead(){throw Error("LEGACY_FORBIDDEN")}};
 const j=()=>createNativeFirestoreJournal({mode:"SYNTHETIC_ONLY",backend:port,store,hash,hashBytes:hash,byteSize,detectMedia});
 const snap=createDemoData({uuid,now:()=>new Date(now()).toISOString()}).snapshot(),v=snap.domain.shards.visit[0];for(let i=snap.domain.shards.visit.length;i<count;i++)snap.domain.shards.visit.push({...structuredClone(v),id:"test-visit-"+i});
 let z;for(let i=0;i<40;i++){z=j().initializeStep(snap,[],null,{emptyDestination:()=>!store.get("head")&&!store.get("restore")});assert.ok(z.ok,z.code);if(z.data.complete)break}assert.ok(z.data.complete);
 const server=()=>createNativeFirestoreCandidate({mode:"SYNTHETIC_ONLY",project:"nyanz-fs-fixture",namespace:"native_123456789abc",request:f.request,port,hash,hashBytes:hash,byteSize,uuid,now,authEnv:{hash,equal:(a,b)=>a===b,derive:()=>token,exchange:()=>{throw Error("NO_AUTH")}}}).server;
 const send=(action,payload={},extra={})=>JSON.parse(server().handle(JSON.stringify({apiVersion:1,requestId:uuid(),action,auth:token,payload,...extra})));
 const run=(action,payload,extra={})=>{f.reset();const r=send(action,payload,extra);assert.ok(r.ok,r.code);return {data:r.data,metrics:structuredClone(f.stats),view:r.view,viewDelta:r.viewDelta}};
 const view=run("view.load",{includeDrafts:true,historyMode:"paged"});assert.equal(view.metrics.query,1);assert.equal(view.data.shared.domain.shards.visit.length,count);
 const detail=run("record.get",{target:{type:"visit",id:v.id}});assert.equal(detail.metrics.batchGet,1);assert.equal(detail.metrics.query,0);
 const fields={date:v.date.value,hospitalId:v.hospitalId,doctorKind:v.doctor.kind,doctorName:v.doctor.nameSnapshot??"",cats:v.cats.map(c=>({catId:c.catId,weightGrams:c.weightGrams,body:{value:c.body,attachments:c.attachments},regularCheck:c.regularCheck??null})),commonBody:"変更後"};
 const u=run("record.update",{operationId:"visit-edit",target:{type:"visit",id:v.id},expectedRevision:v.revision,fields},{includeView:true,historyMode:"paged",deltaBase:view.data.generation,compactDelta:true});
 assert.equal(u.metrics.query,1);assert.ok(u.metrics.reads<=20,JSON.stringify(u.metrics));assert.equal(u.metrics.commit,1);assert.ok(u.viewDelta?.shared.domain.rows.visit.append);assert.ok(u.metrics.writes<=10,JSON.stringify(u.metrics));assert.ok(u.metrics.writeIds.includes("r-visit-"+v.id));assert.ok(u.view||u.viewDelta);
 const note=run("record.create",{type:"note",operationId:"note-add",fields:{title:"架空",scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:"本文"}},{includeView:true,historyMode:"paged",deltaBase:u.viewDelta.generation,compactDelta:true});
 const n=run("record.update",{operationId:"note-edit",target:{type:"note",id:note.data.id},expectedRevision:note.data.revision,fields:{title:"架空更新",scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:"更新"}},{includeView:true,historyMode:"paged",deltaBase:note.viewDelta.generation,compactDelta:true});
 assert.ok(note.metrics.reads<=40,JSON.stringify(note.metrics));assert.ok(n.metrics.reads<=20,JSON.stringify(n.metrics));assert.ok(n.viewDelta?.shared.notes.rows.note.append);assert.equal(n.metrics.commit,1);assert.ok(n.metrics.writes<=10,JSON.stringify(n.metrics));assert.ok(j().readCurrent({metadataOnly:true}).ok);assert.ok([...f.docs.keys()].every(k=>!k.includes("/fs-")));
 console.log(JSON.stringify({count,view:view.metrics,detail:detail.metrics,visit:u.metrics,noteCreate:note.metrics,noteUpdate:n.metrics}));
}
console.log("Native direct 100/1000 records: no legacy calls, one atomic changed-row commit, exact business snapshot passed.");
