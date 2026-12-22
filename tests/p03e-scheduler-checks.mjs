import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {createDemoData} from "../src/app/data.mjs";
import {createSnapshotJournal} from "../src/p03e/snapshot-journal.mjs";
import {detectMedia} from "../src/app/media.mjs";
import {runSyntheticNotificationTick} from "../src/p03e/notification-scheduler.mjs";
const A="fixture-admin",B="fixture-member",start=Date.parse("2026-12-21T12:00:00Z"),due=Date.parse("2026-12-28T05:05:00Z"),hash=v=>createHash("sha256").update(v).digest("hex");
function setup(){
 let head=null,held=false;const blobs=new Map(),clone=v=>JSON.parse(JSON.stringify(v)),guard=()=>{if(!held)throw Error("LOCK_REQUIRED")};
 const backend={withLock(fn){if(held)throw Error("BUSY");held=true;try{return fn()}finally{held=false}},putBlob(v){guard();const id=randomUUID();blobs.set(id,v);return id},getBlob(k){guard();return blobs.get(k)},readHead(){guard();return clone(head)},writeHead(v){guard();head=clone(v)}};
 const journal=createSnapshotJournal({mode:"SYNTHETIC_ONLY",backend,hash,hashBytes:hash,byteSize:Buffer.byteLength,detectMedia});
 const data=createDemoData({uuid:randomUUID,now:()=>new Date(start).toISOString()});
 assert.equal(data.notifications.set(A,"appointment",{leadMinutes:60}).ok,true);
 assert.equal(data.notifications.set(B,"appointment",{leadMinutes:0}).ok,true);
 const draft={generation:1,owners:{[A]:{draft1:{id:"draft1",revision:1,value:{title:"架空"},updatedAt:new Date(start).toISOString()}},[B]:{}}};
 assert.equal(journal.initialize({...data.snapshot(),drafts:draft}).ok,true);
 return {journal,tick:t=>runSyntheticNotificationTick({mode:"SYNTHETIC_ONLY",journal,now:()=>t}),read:()=>journal.readCurrent().data,blobs};
}
const rows=[],test=(name,fn)=>{try{fn();rows.push({name,ok:true})}catch(e){rows.push({name,ok:false,error:e.message})}};
test("予定前は書き込みなし・個人別リード時間",()=>{const x=setup(),g=x.read().generation,n=x.blobs.size;assert.equal(x.tick(due-3600001).data.count,0);assert.equal(x.blobs.size,n);assert.equal(x.tick(due-3600000).data.count,1);const s=x.read();assert.equal(s.generation,g+1);assert.equal(s.snapshot.notifications.inbox[A].filter(n=>n.kind==="appointment").length,1);assert.equal(s.snapshot.notifications.inbox[B].filter(n=>n.kind==="appointment").length,0)});
test("二重実行防止・別利用者の通知時刻",()=>{const x=setup();assert.equal(x.tick(due-3600000).data.count,1);const g=x.read().generation;assert.equal(x.tick(due-3600000).data.count,0);assert.equal(x.read().generation,g);assert.equal(x.tick(due).data.count,1);assert.equal(x.tick(due).data.count,0);assert.equal(x.read().snapshot.notifications.inbox[B].filter(n=>n.kind==="appointment").length,1)});
test("通知以外の共有記録・下書き・設定を保持",()=>{const x=setup(),a=x.read().snapshot;assert.equal(x.tick(due).ok,true);const b=x.read().snapshot;for(const k of Object.keys(a).filter(k=>k!=="notifications"))assert.deepEqual(b[k],a[k]);assert.deepEqual(b.notifications.settings,a.notifications.settings)});
test("過去24時間を超えた予約は新規通知しない",()=>{const x=setup();assert.equal(x.tick(due+86400001).ok,true);assert.equal(x.read().snapshot.notifications.inbox[A].filter(n=>n.kind==="appointment").length,0)});
test("競合・応答不明は再試行せず結果を返す",()=>{const x=setup();for(const code of ["STALE_GENERATION","OUTCOME_UNKNOWN"]){let calls=0;const r=runSyntheticNotificationTick({mode:"SYNTHETIC_ONLY",now:()=>due,journal:{readCurrent:x.journal.readCurrent,commit(){calls++;return {ok:false,code}}}});assert.equal(r.code,code);assert.equal(calls,1)}});
test("架空モード以外・無効時刻を拒否",()=>{const x=setup();assert.equal(runSyntheticNotificationTick({mode:"PRODUCTION",journal:x.journal}).code,"DISABLED");assert.equal(x.tick(NaN).ok,false)});
console.table(rows);if(rows.some(r=>!r.ok))process.exitCode=1;
