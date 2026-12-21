import {createLocalMedia} from "./media.mjs";
import {mediaChecks} from "./media-checks.mjs";
const rows=await mediaChecks(createLocalMedia);console.table(rows);if(rows.some(x=>!x.ok))process.exitCode=1;
