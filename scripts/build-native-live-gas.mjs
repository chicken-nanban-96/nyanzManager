// Build a separate, disabled-by-default native-live GAS candidate. No deployment.
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {buildLiveGas} from "./build-live-gas.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
function buildNativeLiveGas(){
 let base=buildLiveGas(read("gas/p03g/Code.gs"),read("gas/live/OwnerSeed.gs"),read("gas/live/VerifyToken.gs"));
 const must=(a,b)=>{if(base.split(a).length!==2)throw Error("NATIVE_LIVE_ADAPTER_SOURCE_CHANGED "+a.slice(0,80));base=base.replace(a,b)};
 const module=base.match(/\/\/ src\/p03e\/snapshot-journal\.mjs\nconst (M\d+)=/)[1];
 const wrap=(name,path,exports,imports="")=>{let s=read(path).replace(/^import .*;$/gm,"").replace(/^export \{[^}]+\};$/m,"return {"+exports+"};").replaceAll('"SYNTHETIC_ONLY"','"LIVE_PRIVATE"');return "\nconst "+name+"=(()=>{\n"+imports+"\n"+s+"\n})();\n"};
 must('function p03gServer_(d,{http=false}={}){','function p03gServer_(d,{http=false}={}){\n if(nfRoute_(d))return nfServer_(d,{http});');
 // A legacy request constructed before freeze must not resume against Drive after native activation.
 must('if(http&&(!p03gHttpEnabled_(p)||p.get("P03L_INIT")!=="COMPLETE"))throw Error("DISABLED");','if(!nfLegacyAllowed_(d)||http&&(!p03gHttpEnabled_(p)||p.get("P03L_INIT")!=="COMPLETE"))throw Error("DISABLED");');
 must('function p03gBackupStep_(d){','function p03gBackupStep_(d){\n if(d.properties.get(NYANZ_FS_LIVE_BACKEND_)==="NATIVE")return nfBackupTick_(d);if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};');
 must('function tickNyanzLiveBackup(){\n const d=p03gLiveDeps_(),p=d.properties;','function tickNyanzLiveBackup(){\n const d=p03gLiveDeps_(),p=d.properties;if(p.get(NYANZ_FS_LIVE_BACKEND_)==="NATIVE")return nfBackupTick_(d);if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};');
 // No old head mutation after migration freeze. Old functions remain available before preparation and after cancellation.
 must('if(p.get("P03L_HTTP_ENABLE")!=="0"||p.get("P03L_INIT")!=="COMPLETE"||p.get("P03L_NATIVE_SEED_COMPLETE")!=="YES"||!port.readAuth())throw Error("DISABLED");','if(!nfLegacyAllowed_(d)||p.get("P03L_HTTP_ENABLE")!=="0"||p.get("P03L_INIT")!=="COMPLETE"||p.get("P03L_NATIVE_SEED_COMPLETE")!=="YES"||!port.readAuth())throw Error("DISABLED");');
 for(const signature of ['function liveSeedStep_(d,seed,readOriginal){','function liveRecordMigration_(d,activate=false){','function liveFreshBackupPause_(d){','function liveThumbnailWarmup_(d,{reset=false}={}){','function p03gRestoreStep_(d){','function p03gStorageAudit_(d){','function livePortableCaptureStep_(d,{create=false}={}){','function livePortableRestoreStep_(d,{create=false}={}){','function liveRecordTrialStep_(d,{create=false}={}){','function liveFreshBackupStep_(d,{create=false}={}){'])must(signature,signature+'if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};');
 must('function enableNyanzLive(){const d=p03gLiveDeps_(),p=d.properties;','function enableNyanzLive(){const d=p03gLiveDeps_(),p=d.properties;if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};');
 must('function resumeNyanzLegacyBackup(){','function resumeNyanzLegacyBackup(){if(!nfLegacyAllowed_(p03gLiveDeps_()))return {ok:false,code:"DISABLED"};');
 must('function tickNyanzOriginalNames(){\n const d=p03gLiveDeps_(),p=d.properties;','function tickNyanzOriginalNames(){\n const d=p03gLiveDeps_(),p=d.properties;if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};');
 must('function installNyanzLiveMaintenance(){\n const d=p03gLiveDeps_(),p=d.properties,id=p.get("P03L_BACKUP_ROOT_ID");','function installNyanzLiveMaintenance(){\n const d=p03gLiveDeps_(),p=d.properties,id=p.get("P03L_BACKUP_ROOT_ID");if(p.get(NYANZ_FS_LIVE_BACKEND_)==="NATIVE"){if(!nfRoute_(d))return {ok:false,code:"DISABLED"};return nfDailyMaintenance_(d,true)}if(!nfLegacyAllowed_(d))return {ok:false,code:"DISABLED"};');
 must('function p03gNotificationTick_(d){','function p03gNotificationTick_(d){\n if(nfRoute_(d))return nfNotificationTick_(d);');
 must("function liveOptimizeStorage_(d){","function liveOptimizeStorage_(d){if(!nfLegacyAllowed_(d))return {ok:false,code:\"DISABLED\"};");
 must("function liveRecordTrialFinish_(d){","function liveRecordTrialFinish_(d){if(!nfLegacyAllowed_(d))return {ok:false,code:\"DISABLED\"};");
 must("function liveRecordTrialResume_(d){","function liveRecordTrialResume_(d){if(!nfLegacyAllowed_(d))return {ok:false,code:\"DISABLED\"};");
 must("function startNyanzLiveStorageOptimization(){const d=p03gLiveDeps_();","function startNyanzLiveStorageOptimization(){const d=p03gLiveDeps_();if(!nfLegacyAllowed_(d))return {ok:false,code:\"DISABLED\"};");
 must("function startNyanzOriginalNames(){","function startNyanzOriginalNames(){if(!nfLegacyAllowed_(p03gLiveDeps_()))return {ok:false,code:\"DISABLED\"};");
 must("const d=p03gLiveDeps_(),p=d.properties;if(!nfLegacyAllowed_(d))return {ok:false,code:\"DISABLED\"};let result;","const d=p03gLiveDeps_(),p=d.properties;if(!nfLegacyAllowed_(d)){liveReconcileMaintenanceTrigger_(\"tickNyanzOriginalNames\",false,5);return {ok:false,code:\"DISABLED\"}}let result;");
 base+=wrap("nyanzLiveTransport_","src/p03e/native-firestore-transport.mjs","createNativeFirestoreTransport");
 base+=wrap("nyanzLiveStage_","src/p03e/native-stage-port.mjs","createNativeStagePort");
 base+=wrap("nyanzLiveJournal_","src/p03e/native-firestore-journal.mjs","createNativeFirestoreJournal","const {validateSnapshot,originalNamePlan}="+module+";");
 base+=wrap("nyanzLiveArchive_","src/p03e/logical-archive.mjs","createLogicalArchive,createFirestoreMigration","const {validateSnapshot}="+module+";");
 base+=wrap("nyanzLiveBackup_","src/p03e/logical-backup-control.mjs","createLogicalBackupController");
 base+=wrap("nyanzLargeTransfer_","src/p03e/drive-resumable.mjs","createDriveResumable");
 base+=wrap("nyanzLargeController_","src/p03e/large-media-controller.mjs","createLargeMediaController");
 base+=wrap("nyanzLargeHash_","src/app/incremental-sha256.mjs","createIncrementalSHA256,hashBlob");
 base+="\n"+read("gas/live/NativeLive.gs")+"\n";// Apps Script save-time parser does not accept ES2021 logical assignment.
 if(/\?\?=|\|\|=|&&=/.test(base))throw Error("GAS_UNSUPPORTED_LOGICAL_ASSIGNMENT");new Function(base);return base;
}
if(process.argv.includes("--check")&&buildNativeLiveGas()!==read("gas/live-native/Code.gs"))throw Error("STALE_NATIVE_LIVE_BUNDLE");
if(process.argv[2]==="--native-out"){const out=process.argv[3];mkdirSync(out,{recursive:true});writeFileSync(join(out,"Code.gs"),buildNativeLiveGas());const manifest=JSON.parse(read("gas/p03g/appsscript.json"));manifest.oauthScopes.push("https://www.googleapis.com/auth/script.scriptapp","https://www.googleapis.com/auth/datastore");writeFileSync(join(out,"appsscript.json"),JSON.stringify(manifest,null,2)+"\n")}
export {buildNativeLiveGas};
