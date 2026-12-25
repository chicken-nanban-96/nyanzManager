// Deterministic isolated owner candidate; no WebApp.
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {buildGasBundle} from "../src/p03e/gas-bundle.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const base=buildGasBundle(read);
const find=p=>{const m=base.match(new RegExp("// "+p.replaceAll(".","\\.")+"\\nconst (M\\d+)="));if(!m)throw Error("MODULE_NOT_FOUND "+p);return m[1]};
const port=read("src/p03e/firestore-port.mjs").replace(/^export \{createFirestoreTransport,createFirestoreJournalPort\};$/m,"return {createFirestoreTransport,createFirestoreJournalPort};");
const logical=read("src/p03e/logical-archive.mjs").replace(/^import \{validateSnapshot\} from "\.\/snapshot-journal\.mjs";$/m,"const {validateSnapshot}="+find("src/p03e/snapshot-journal.mjs")+";").replace(/^export \{createLogicalArchive,createFirestoreMigration\};$/m,"return {createLogicalArchive,createFirestoreMigration};");
const body=base+"\nconst nyanzFirestorePort_=(()=>{\n"+port+"\n})();\nconst nyanzLogicalArchive_=(()=>{\n"+logical+"\n})();\nconst nyanzCandidateData_="+find("src/app/data.mjs")+".createDemoData;\n"+read("gas/firestore-candidate/OwnerSmoke.gs")+"\n"+read("gas/firestore-candidate/OwnerRehearsal.gs");
new Function(body);if(/function do(?:Get|Post)\s*\(/.test(body))throw Error("HTTP_FORBIDDEN");
const manifest=JSON.parse(read("gas/p03f/appsscript.json"));manifest.oauthScopes.push("https://www.googleapis.com/auth/datastore","https://www.googleapis.com/auth/script.external_request","https://www.googleapis.com/auth/script.scriptapp");
const manifestText=JSON.stringify(manifest,null,2)+"\n";
if(process.argv.includes("--check")){if(body!==read("gas/firestore-candidate/Code.gs")||manifestText!==read("gas/firestore-candidate/appsscript.json"))throw Error("STALE_CANDIDATE_BUNDLE")}
if(process.argv.includes("--out")){const out=process.argv[process.argv.indexOf("--out")+1];mkdirSync(out,{recursive:true});writeFileSync(join(out,"Code.gs"),body);writeFileSync(join(out,"appsscript.json"),manifestText)}
console.log("Firestore candidate owner-only bundle syntax and no HTTP entrypoint verified.");
