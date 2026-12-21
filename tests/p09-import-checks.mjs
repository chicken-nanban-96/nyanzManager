import {createImportModel} from "../src/p09/import-model.mjs";
import {importChecks} from "../src/p09/import-checks.mjs";
const r=importChecks(createImportModel);console.table(r);if(r.some(x=>!x.ok))process.exitCode=1;
