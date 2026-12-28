import assert from "node:assert/strict";
import {createNotifications} from "../src/p08/notifications.mjs";
import {createNativeFirestoreTransport} from "../src/p03e/native-firestore-transport.mjs";
const a="fixture-admin",b="fixture-member",now=Date.parse("2026-12-27T08:00:00+09:00");
const make=()=>createNotifications({now:()=>now});
const today={kind:"appointment",occurrenceId:"today",at:Date.parse("2026-12-27T17:00:00+09:00"),recipients:[a,b],target:{type:"appointment",id:"appointment-1"}};
const tomorrow={...today,occurrenceId:"tomorrow",at:Date.parse("2026-12-28T17:00:00+09:00")};
let n=make();assert.equal(n.generate([today,tomorrow]).data.count,0);
assert.equal(n.generate([today,tomorrow],{daily:true}).data.count,2);
assert.equal(n.generate([today,tomorrow],{daily:true}).data.count,0);
assert.equal(n.list(a).data.items.length,1);
n=make();assert.ok(n.set(a,"appointment",{leadMinutes:1440}).ok);assert.equal(n.generate([tomorrow],{daily:true}).data.count,1);assert.equal(n.list(b).data.items.length,0);
console.log("Daily reminder date/lead-time and duplicate prevention: passed.");

let providerCalls=0;
const store=createNativeFirestoreTransport({project:"nyanz-fs-fixture",namespace:"native_123456789abc",byteSize:s=>Buffer.byteLength(s),request:()=>{providerCalls++;return {status:429,text:JSON.stringify({error:{status:"RESOURCE_EXHAUSTED"}})}}});
assert.throws(()=>store.get("head"),/FIRESTORE_QUOTA/);
for(let i=0;i<20;i++)assert.throws(()=>store.get("head"),/FIRESTORE_QUOTA/);
assert.throws(()=>store.query({kinds:["record"]}),/FIRESTORE_QUOTA/);
assert.equal(providerCalls,1);
console.log("Provider quota rejection: one request per transport instance, no rejected retry.");

// A timed pass never announces an afternoon event in the morning.
n=make();const first=n.generate([today,tomorrow],{includeNextDue:true});assert.deepEqual(first.data,{count:0,nextDue:today.at});
n=createNotifications({now:()=>today.at});assert.deepEqual(n.generate([today,tomorrow],{includeNextDue:true}).data,{count:2,nextDue:tomorrow.at});
console.log("Timed due check and next due selection passed.");
