import {createRetention} from "../src/p07/retention.mjs";
import {retentionChecks} from "../src/p07/retention-checks.mjs";
import {createHash} from "node:crypto";
const digest=b=>createHash("sha256").update(b).digest("hex");
const r=await retentionChecks(createRetention,digest,s=>new TextEncoder().encode(s),b=>new TextDecoder("utf-8",{fatal:true}).decode(b));console.table(r);if(r.some(x=>!x.ok))process.exitCode=1;
