import {createHash} from "node:crypto";
import {createDemoData} from "../src/app/data.mjs";
import {detectMedia} from "../src/app/media.mjs";
import {createP02b} from "../src/p02b/core.mjs";
import {createSnapshotJournal} from "../src/p03e/snapshot-journal.mjs";
import {createCommandGateway} from "../src/p03e/command-gateway.mjs";
import {commandChecks} from "../src/p03e/command-checks.mjs";
import {createFirestoreTransport,createFirestoreJournalPort} from "../src/p03e/firestore-port.mjs";
import {fakeFirestore} from "./firestore-port-checks.mjs";
function makeBackend({takeFault}){const f=fakeFirestore();let held=false;const drivePort={withLock(fn){if(held)throw Error("BUSY");held=true;try{return fn()}finally{held=false}}};const store=createFirestoreTransport({project:"nyanz-fs-fixture",namespace:"candidate_123456789abc",request:q=>{if(q.url.endsWith(":commit")){const head=q.body.writes.some(w=>w.update.name.endsWith("/head"));if(!head&&takeFault("blob"))throw Error("WRITE_FAILED");if(head&&takeFault("head"))f.fail("before");if(head&&takeFault("after"))f.fail("after")}return f.request(q)}});return createFirestoreJournalPort({store,drivePort,hash,byteSize:Buffer.byteLength,enabled:()=>true})}

let seq=0;const opts=()=>({uuid:()=>"fixture-"+ ++seq,now:()=>"2026-12-21T12:00:00Z"});const hash=s=>createHash("sha256").update(s).digest("hex");const rows=commandChecks({fresh:()=>createDemoData(opts()),restore:(initialState,actor,mediaLookup)=>createDemoData({...opts(),initialState,actor,mediaLookup}),makeJournal:options=>createSnapshotJournal({...options,recordOriented:true}),makeBackend,makeGateway:createCommandGateway,makeAuth:createP02b,hash,hashBytes:hash,byteSize:s=>Buffer.byteLength(s,"utf8"),detectMedia});console.table(rows);if(rows.some(x=>!x.ok))process.exitCode=1;
