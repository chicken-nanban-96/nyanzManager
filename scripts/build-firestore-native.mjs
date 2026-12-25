// One full replacement for the existing *test* rehearsal GAS, never live GAS.
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {buildGasBundle} from "../src/p03e/gas-bundle.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8"),base=buildGasBundle(read,{nativeOnly:true});
const find=p=>{const m=base.match(new RegExp("// "+p.replaceAll(".","\\.")+"\\nconst (M\\d+)="));if(!m)throw Error("MODULE_NOT_FOUND "+p);return m[1]};
const transport=read("src/p03e/native-firestore-transport.mjs").replace(/^export \{createNativeFirestoreTransport\};$/m,"return {createNativeFirestoreTransport};");
const journal=read("src/p03e/native-firestore-journal.mjs").replace(/^import \{validateSnapshot,originalNamePlan\} from "\.\/snapshot-journal\.mjs";$/m,"const {validateSnapshot,originalNamePlan}="+find("src/p03e/snapshot-journal.mjs")+";").replace(/^export \{createNativeFirestoreJournal\};$/m,"return {createNativeFirestoreJournal};");
const stage=read("src/p03e/native-stage-port.mjs").replace(/^export \{createNativeStagePort\};$/m,"return {createNativeStagePort};");
const body=base+"\nconst nyanzNativeTransport_=(()=>{\n"+transport+"\n})();\nconst nyanzNativeStage_=(()=>{\n"+stage+"\n})();\nconst nyanzNativeJournal_=(()=>{\n"+journal+"\n})();\nconst nyanzCandidateData_="+find("src/app/data.mjs")+".createDemoData;\n"+read("gas/firestore-native/OwnerQuick.gs");
new Function(body);if(/function do(?:Get|Post)\s*\(/.test(body))throw Error("HTTP_FORBIDDEN");
if(/function createSnapshotJournal\(|function createIndependentBackup\(|function prepareVisit\(|options\.fastOnly|if\(recordOriented&&|requestCache\.get\(k\)/.test(body))throw Error("LEGACY_RUNTIME_IN_NATIVE_BUNDLE");
const ui=read("src/app/app.mjs"),client=read("src/app/connected-data.mjs");
if(/\b(?:scheduleAutoDraft|persistCurrentDraft|draftable|restoreDraft|resumeDraft|discardDraft|lineSample)\b|a==="richFile"/.test(ui)||/\b(?:combinedView|submitDraft)\b|call\("draft\.list"/.test(client))throw Error("OBSOLETE_EDITOR_OR_PROTOCOL");
if(process.argv.includes("--check")&&body!==read("gas/firestore-native/Code.gs"))throw Error("STALE_NATIVE_BUNDLE");
if(process.argv.includes("--out")){const out=process.argv[process.argv.indexOf("--out")+1];mkdirSync(out,{recursive:true});writeFileSync(join(out,"Code.gs"),body);writeFileSync(join(out,"appsscript.json"),read("gas/firestore-candidate/appsscript.json"))}
console.log("Native quick GAS bundle matches source, no HTTP entry point.");
