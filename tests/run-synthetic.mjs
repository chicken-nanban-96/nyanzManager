// Explicit, dependency-free synthetic suite; do not load actual data, contact Google or change deployments.
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {readdirSync,readFileSync} from "node:fs";
import {join} from "node:path";
const root=fileURLToPath(new URL("../",import.meta.url));
const suites=["tests/p01-checks.mjs","src/p02a/checks.mjs","src/p02b/checks.mjs","tests/p03-model-checks.mjs","tests/p03-storage-checks.mjs","tests/p03-integration-checks.mjs","tests/p04-medical-checks.mjs","tests/p05-notes-checks.mjs","tests/p06-editor-checks.mjs","tests/p07-retention-checks.mjs","tests/p08-notification-checks.mjs","tests/p08-notifications-checks.mjs","tests/p09-import-checks.mjs","tests/p09-import-parser-checks.mjs","tests/p03d-gateway-checks.mjs","tests/p03e-port-checks.mjs","tests/app-data-checks.mjs","tests/p03e-snapshot-checks.mjs","tests/p03e-command-checks.mjs","tests/p03e-server-checks.mjs","tests/p03f-package-checks.mjs","tests/p03e-backup-checks.mjs","src/app/run-ui-checks.mjs","src/app/run-media-checks.mjs","tests/connected-http-checks.mjs","tests/p03e-scheduler-checks.mjs","tests/p09-connected-import-checks.mjs","tests/p03g-auth-checks.mjs","tests/p03g-http-checks.mjs","tests/p03g-browser-auth-checks.mjs","tests/02-volume-checks.mjs","tests/record-store-checks.mjs","tests/record-migration-checks.mjs","tests/record-visit-checks.mjs","tests/live-backup-batch-checks.mjs","tests/portable-archive-checks.mjs","tests/live-portable-adapter-checks.mjs","scripts/build-p03g-pages.mjs"];
const results=[];
for(const script of suites){console.log("\n### "+script);const r=spawnSync(process.execPath,["--experimental-default-type=module",...(script==="scripts/build-p03g-pages.mjs"?["--experimental-vm-modules",script,"--check"]:[script])],{cwd:root,stdio:"inherit",timeout:120000});results.push({script,ok:r.status===0&&!r.error});}
function walk(path){return readdirSync(join(root,path),{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(join(path,x.name)):[join(path,x.name)])}
const sources=walk("src").filter(x=>/\.(js|mjs)$/.test(x));
const bad=[];for(const path of sources){const r=spawnSync(process.execPath,["--experimental-default-type=module","--check",path],{cwd:root,encoding:"utf8",timeout:15000});if(r.status!==0||r.error){bad.push(path);console.error(path,r.stderr||r.error)}}
for(const path of ["gas/p02b/Code.gs","gas/p03e/DrivePort.gs","gas/p03f/Code.gs"]){try{new Function(readFileSync(join(root,path),"utf8"))}catch(e){bad.push(path);console.error(e.message)}}
console.table(results);console.log("Synthetic suite: "+results.filter(x=>x.ok).length+"/"+results.length+" suites passed; syntax: "+bad.length+" failures");if(results.some(x=>!x.ok)||bad.length)process.exitCode=1;
