import {createHash} from "node:crypto";
import {detectMedia} from "../src/app/media.mjs";
import {createDemoData} from "../src/app/data.mjs";
import {createSnapshotJournal} from "../src/p03e/snapshot-journal.mjs";
import {snapshotChecks} from "../src/p03e/snapshot-checks.mjs";
let seq=0;const opts=()=>({uuid:()=>"fixture-"+ ++seq,now:()=>"2026-12-21T12:00:00Z"});const rows=snapshotChecks({fresh:()=>createDemoData(opts()),restore:initialState=>createDemoData({...opts(),initialState}),makeJournal:createSnapshotJournal,hash:s=>createHash("sha256").update(s).digest("hex"),hashBytes:b=>createHash("sha256").update(b).digest("hex"),detectMedia,byteSize:s=>Buffer.byteLength(s,"utf8")});console.table(rows);if(rows.some(x=>!x.ok))process.exitCode=1;
