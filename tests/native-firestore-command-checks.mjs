import {createHash} from "node:crypto";
import {createDemoData} from "../src/app/data.mjs";
import {detectMedia} from "../src/app/media.mjs";
import {createP02b} from "../src/p02b/core.mjs";
import {createSnapshotJournal} from "../src/p03e/snapshot-journal.mjs";
import {createCommandGateway} from "../src/p03e/command-gateway.mjs";
import {commandChecks} from "../src/p03e/command-checks.mjs";
import {createNativeFirestoreTransport} from "../src/p03e/native-firestore-transport.mjs";
import {createNativeFirestoreJournal} from "../src/p03e/native-firestore-journal.mjs";
import {fakeNativeFirestore} from "./fake-native-firestore.mjs";
function makeBackend({takeFault}){const f=fakeNativeFirestore();let held=false,n=0;const bytes=new Map(),drivePort={withLock(fn){if(held)throw Error("BUSY");held=true;try{return fn()}finally{held=false}},putOriginal(m,b){const key="raw-"+ ++n;bytes.set(key,new Uint8Array(b));return {key,bytes:m.size,sha256:m.sha256}},getOriginal(r){return new Uint8Array(bytes.get(r.key))}};const store=createNativeFirestoreTransport({project:"nyanz-fs-fixture",namespace:"native_123456789abc",byteSize:Buffer.byteLength,request:q=>{if(q.url.endsWith(":commit")){if(takeFault("blob"))f.fail("write");if(takeFault("head"))f.fail("before");if(takeFault("after"))f.fail("after")}return f.request(q)}});return {...drivePort,store}}

let seq=0;const opts=()=>({uuid:()=>"fixture-"+ ++seq,now:()=>"2026-12-21T12:00:00Z"});const hash=s=>createHash("sha256").update(s).digest("hex");const rows=commandChecks({fresh:()=>createDemoData(opts()),restore:(initialState,actor,mediaLookup)=>createDemoData({...opts(),initialState,actor,mediaLookup}),makeJournal:options=>createNativeFirestoreJournal({...options,store:options.backend.store}),makeBackend,makeGateway:createCommandGateway,makeAuth:createP02b,hash,hashBytes:hash,byteSize:s=>Buffer.byteLength(s,"utf8"),detectMedia});console.table(rows);if(rows.some(x=>!x.ok))process.exitCode=1;
