// Separate owner tool bundle, never the current deployed Code.gs.
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {join} from "node:path";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const wrap=(name,path,exports,imports="")=>"\nconst "+name+"=(()=>{\n"+imports+"\n"+read(path).replace(/^import .*;$/gm,"").replace(/^export \{[^}]+\};$/m,"return {"+exports+"};")+"\n})();\n";
const original=read("gas/live-native/Code.gs"),anchor="raw=nfDrive_(d,{lazy:true}),port={...raw,...nfPreviewStore_(store,raw)";
if(original.split(anchor).length!==2)throw Error("GCS_TRIAL_ANCHOR");
const body=original.replace(anchor,"raw=nfGcsReadTrialPort_(d,store,nfDrive_(d,{lazy:true})),port={...raw,...nfPreviewStore_(store,raw)")+
 wrap("nyanzGcsHash_","src/app/incremental-sha256.mjs","createIncrementalSHA256")+
 wrap("nyanzGcsPort_","src/p03e/gcs-object-port.mjs","createGcsObjectPort")+
 wrap("nyanzGcsMigration_","src/p03e/gcs-migration.mjs","inventory,initial,step,cutoverChanges,reserveUsage,limits","const {createIncrementalSHA256}=nyanzGcsHash_;")+
 "\n"+read("gas/live/GcsCandidate.gs")+"\n";
if(/\?\?=|\|\|=|&&=/.test(body))throw Error("GAS_UNSUPPORTED_LOGICAL_ASSIGNMENT");
new Function(body);
const manifest=JSON.parse(read("gas/live-native/appsscript.json"));if(!manifest.oauthScopes.includes("https://www.googleapis.com/auth/cloud-platform"))manifest.oauthScopes.push("https://www.googleapis.com/auth/cloud-platform");
if(process.argv[2]==="--out"){const out=process.argv[3];mkdirSync(out,{recursive:true});writeFileSync(join(out,"Code.gs"),body);writeFileSync(join(out,"appsscript.json"),JSON.stringify(manifest,null,2)+"\n")}
console.log("GCS candidate bundle parses; read trial disabled by default, no cutover.");
