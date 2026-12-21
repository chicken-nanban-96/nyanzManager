import {archivePath,inspectInventory,scanMarkdown,createImportJob} from '../src/p09/import.mjs';
import {importChecks} from '../src/p09/import-parser-checks.mjs';
const r=importChecks(archivePath,inspectInventory,scanMarkdown,createImportJob);console.table(r);if(r.some(x=>!x.ok))process.exitCode=1;
