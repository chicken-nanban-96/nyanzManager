// Separate owner tool bundle, never the current deployed Code.gs.
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {join} from "node:path";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const wrap=(name,path,exports,imports="")=>"\nconst "+name+"=(()=>{\n"+imports+"\n"+read(path).replace(/^import .*;$/gm,"").replace(/^export \{[^}]+\};$/m,"return {"+exports+"};")+"\n})();\n";
const original=read("gas/live-native/Code.gs"),anchor="raw=nfDrive_(d,{lazy:true}),port={...raw,...nfPreviewStore_(store,raw)";
if(original.split(anchor).length!==2)throw Error("GCS_TRIAL_ANCHOR");
let patched=original;
const patch=(a,b)=>{if(patched.split(a).length!==2)throw Error("GCS_INTEGRATION_ANCHOR "+a.slice(0,80));patched=patched.replace(a,b)};
patch(anchor,"raw=nfGcsLivePort_(d,store,nfDrive_(d,{lazy:true})),port={...raw,...nfPreviewStore_(store,raw)");
patch("function nfResumeNative_(d){","function nfResumeNative_(d){nfGcsResumeGuard_(d);");
patch("largeMediaFactory:nfLargeFactory_(d,store,raw)","largeMediaFactory:nfGcsLargeFactoryCandidate_(d,store,raw)");
patch("port=worker?nfDrive_(d):null;","port=worker?nfGcsBackupSourcePort_(d,s,nfDrive_(d)):null;");
patch("copyOriginal:(name,raw,m)=>nfCopyVerified_(d,d.rootId,raw,root,name,m)","copyOriginal:(name,raw,m)=>nfGcsArchiveCopyCandidate_(d,d.rootId,raw,root,name,m)");
patch("const port=nfDrive_(d,{restoreId:root,recovery:true}),store=nfStore_(d,s,r.namespace),journal=nfJournal_(d,s,port,store)","const store=nfStore_(d,s,r.namespace),port=nfGcsRecoveryPort_(d,s,store,nfDrive_(d,{restoreId:root,recovery:true})),journal=nfJournal_(d,s,port,store)");
patch('restoreOriginal:(raw,m)=>nfCopyVerified_(d,s.archiveId,raw,root,"p03l-fsc-raw-"+d.hash(m.id).slice(0,40)+"."+m.ext,m)','restoreOriginal:(raw,m)=>nfGcsRestoreCopyCandidate_(d,s,store,r.namespace,root,raw,m,port)');
const body=patched+
 wrap("nyanzGcsHash_","src/app/incremental-sha256.mjs","createIncrementalSHA256")+
 wrap("nyanzGcsPort_","src/p03e/gcs-object-port.mjs","createGcsObjectPort")+
 wrap("nyanzGcsMigration_","src/p03e/gcs-migration.mjs","inventory,initial,step,cutoverChanges,reserveUsage,limits","const {createIncrementalSHA256}=nyanzGcsHash_;")+
 wrap("nyanzGcsVerified_","src/p03e/gcs-verified-original.mjs","createVerifiedGcsPort,verifyStep,objectMatches,specFor","const {createIncrementalSHA256}=nyanzGcsHash_;")+
 wrap("nyanzGcsUpload_","src/p03e/gcs-upload-controller.mjs","createGcsUploadController","const {verifyStep,objectMatches}=nyanzGcsVerified_;")+
 wrap("nyanzGcsBackup_","src/p03e/gcs-backup-copy.mjs","createGcsBackupCopy")+
 wrap("nyanzGcsWorker_","src/p03e/gcs-migration-worker.mjs","fresh,trim,reserveRun,settleRun,runBatch,HARD,DAY_BUDGET,SOFT,INTERVAL,MAX_STEPS")+
 "\n"+read("gas/live/GcsCandidate.gs")+"\n"+read("gas/live/GcsStorageCandidate.gs")+"\n"+read("gas/live/GcsCutoverCandidate.gs")+"\n"+read("gas/live/GcsWorkerCandidate.gs")+"\n";
if(/\?\?=|\|\|=|&&=/.test(body))throw Error("GAS_UNSUPPORTED_LOGICAL_ASSIGNMENT");
new Function(body);
const manifest=JSON.parse(read("gas/live-native/appsscript.json"));if(!manifest.oauthScopes.includes("https://www.googleapis.com/auth/cloud-platform"))manifest.oauthScopes.push("https://www.googleapis.com/auth/cloud-platform");
if(process.argv[2]==="--out"){const out=process.argv[3];mkdirSync(out,{recursive:true});writeFileSync(join(out,"Code.gs"),body);writeFileSync(join(out,"appsscript.json"),JSON.stringify(manifest,null,2)+"\n")}
console.log("GCS candidate bundle parses; read trial disabled by default, no cutover.");
