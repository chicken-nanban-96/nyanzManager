import {createHash} from "node:crypto";
import {createDemoData} from "../src/app/data.mjs";
import {detectMedia} from "../src/app/media.mjs";
import {createP02b} from "../src/p02b/core.mjs";
import {createSnapshotJournal} from "../src/p03e/snapshot-journal.mjs";
import {createCommandGateway} from "../src/p03e/command-gateway.mjs";
import {commandChecks} from "../src/p03e/command-checks.mjs";
let seq=0;const opts=()=>({uuid:()=>"fixture-"+ ++seq,now:()=>"2026-12-21T12:00:00Z"});const hash=s=>createHash("sha256").update(s).digest("hex");const rows=commandChecks({fresh:()=>createDemoData(opts()),restore:(initialState,actor,mediaLookup)=>createDemoData({...opts(),initialState,actor,mediaLookup}),makeJournal:createSnapshotJournal,makeGateway:createCommandGateway,makeAuth:createP02b,hash,hashBytes:hash,byteSize:s=>Buffer.byteLength(s,"utf8"),detectMedia});console.table(rows);if(rows.some(x=>!x.ok))process.exitCode=1;
