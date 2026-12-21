import {createDemoData} from "../src/app/data.mjs";
import {appDataChecks} from "../src/app/data-checks.mjs";
const r=appDataChecks(()=>{let n=0;return createDemoData({uuid:()=>"app-"+ ++n,now:()=>"2026-12-21T08:00:00Z"})});console.table(r);if(r.some(x=>!x.ok))process.exitCode=1;
