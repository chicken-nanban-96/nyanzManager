// Build owner-only integration smoke, never deploy as HTTP or to existing GAS.
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {buildGasBundle} from "../src/p03e/gas-bundle.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const base=buildGasBundle(read);
const port=read("src/p03e/firestore-port.mjs").replace(/^export \{createFirestoreTransport,createFirestoreJournalPort\};$/m,"return {createFirestoreTransport,createFirestoreJournalPort};");
const body=base+"\nconst nyanzFirestorePort_=(()=>{\n"+port+"\n})();\n"+read("gas/firestore-candidate/OwnerSmoke.gs");
new Function(body);if(/function do(?:Get|Post)\s*\(/.test(body))throw Error("HTTP_FORBIDDEN");
const manifest=JSON.parse(read("gas/p03f/appsscript.json"));manifest.oauthScopes.push("https://www.googleapis.com/auth/datastore","https://www.googleapis.com/auth/script.external_request");
if(process.argv.includes("--out")){const out=process.argv[process.argv.indexOf("--out")+1];mkdirSync(out,{recursive:true});writeFileSync(join(out,"Code.gs"),body);writeFileSync(join(out,"appsscript.json"),JSON.stringify(manifest,null,2)+"\n")}
console.log("Firestore candidate owner-only bundle syntax and no HTTP entrypoint verified.");
