// Deterministic, dependency-free bundle for an owner-run, synthetic-only GAS project.
const entry="src/p03e/server-runtime.mjs",portPath="gas/p03e/DrivePort.gs",smokePath="gas/p03f/OwnerSmoke.gs";
function resolve(path,relative){const out=[];for(const p of (path.slice(0,path.lastIndexOf("/")+1)+relative.split("?")[0]).split("/")){if(p==="..")out.pop();else if(p!==".")out.push(p)}return out.join("/")}
const once=(s,a,b)=>{if(s.split(a).length!==2)throw Error("unexpected "+a.slice(0,100));return s.replace(a,b)};
const cut=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+a.length);if(x<0||y<0)throw Error("native strip boundary "+a);return s.slice(0,x)+s.slice(y)};
function stripNativeGateway(s){
 s=once(s,",prepareVisit=null,makeNotifications=null,",",makeNotifications=null,");
 return cut(s,"    if(options.fastOnly){",'    if(["backup.exportManifest"');
}
function stripNativeRuntime(s){
 for(const name of ["validateSnapshot","createP03","createRichCodec"]){const pattern=new RegExp("^const \\{"+name+"\\}=M\\d+;\\n\\n","m");if(!pattern.test(s))throw Error("native import "+name);s=s.replace(pattern,"")}
 s=once(s,"reuseParts=false,compact=false,","");s=once(s,"cacheHead=false,","");s=once(s,"recordOriented=false,journalPort=null,","");
 s=once(s,' const dataPort=journalPort??port;\n if(journalPort&&[dataPort.withLock,dataPort.readHead,dataPort.writeHead,dataPort.putBlob,dataPort.getBlob].some(f=>typeof f!=="function"))throw Error("DISABLED");',' const dataPort=port;');
 s=once(s,"requestCache=null,cachedUnits=0,requestAuth=null,requestHead=undefined,requestToken=null","requestAuth=null,requestToken=null");
 s=once(s,"requestCache=new Map();cachedUnits=0;requestAuth=null;requestHead=undefined;","requestAuth=null;");
 s=once(s,"requestCache.clear();requestCache=null;cachedUnits=0;requestAuth=null;requestHead=undefined;","requestAuth=null;");
 s=cut(s,'  ...(typeof dataPort.beginBatch===',' };');
 s=once(s,"reuseParts,compact,deferMedia,recordOriented,requestScope:","deferMedia,requestScope:");
 s=cut(s," function prepareVisit("," const largeMedia=typeof largeMediaFactory");
 s=once(s,"{auth,journal,largeMedia,maxStageBytes,prepareVisit,makeNotifications:","{auth,journal,largeMedia,maxStageBytes,makeNotifications:");
 s=cut(s,"    if(recordOriented&&","    if(delta){");
 return s;
}
function buildGasBundle(read,{httpCandidate=false,nativeOnly=false}={}){
 const loaded=new Map(),parts=[];
 function module(path){
  if(loaded.has(path)){const m=loaded.get(path);if(!m.ready)throw Error("CYCLE "+path);return m}
  const m={key:"M"+loaded.size,ready:false};loaded.set(path,m);
  let src=read(path),exports=[];
  if(nativeOnly&&path==="src/p03e/snapshot-journal.mjs"){const end=src.indexOf("function createSnapshotJournal(");if(end<0)throw Error("SHARED_VALIDATION_BOUNDARY");src=src.slice(0,end)+"export {validateSnapshot,originalNamePlan};\n"}
  if(nativeOnly&&path===entry){const before='import {createSnapshotJournal} from "./snapshot-journal.mjs";',after='import {validateSnapshot} from "./snapshot-journal.mjs";';if(!src.includes(before)||!src.includes("journalFactory=createSnapshotJournal"))throw Error("NATIVE_RUNTIME_BOUNDARY");src=src.replace(before,after).replace("journalFactory=createSnapshotJournal",'journalFactory=()=>{throw Error("NATIVE_JOURNAL_REQUIRED")}')}
  src=src.replace(/^import \{([^}]+)\} from "([^"]+)";\s*$/gm,(_,names,relative)=>{
   const dep=module(resolve(path,relative));
   return "const {"+names.split(",").map(x=>x.trim().replace(/\s+as\s+/g,":")).join(",")+"}="+dep.key+";\n";
  });
  src=src.replace(/^export \{([^}]+)\};\s*$/gm,(_,names)=>{exports.push(...names.split(",").map(x=>x.trim()));return ""});
  src=src.replace(/^export function (\w+)/gm,(_,name)=>{exports.push(name);return "function "+name});
  if(/^(import|export)\s/m.test(src)||!exports.length)throw Error("UNSUPPORTED_MODULE "+path);
  if(nativeOnly&&path===entry)src=stripNativeRuntime(src);
  if(nativeOnly&&path==="src/p03e/command-gateway.mjs")src=stripNativeGateway(src);
  parts.push("// "+path+"\nconst "+m.key+"=(()=>{\n"+src+"\nreturn {"+exports.join(",")+"};\n})();\n");m.ready=true;return m;
 }
 const main=module(entry),backup=nativeOnly?null:module("src/p03e/snapshot-backup.mjs"),journal=module("src/p03e/snapshot-journal.mjs"),media=module("src/app/media.mjs");
 const port=read(portPath).replaceAll("P03E_","P03F_").replaceAll("NyanzManager-P03e-SYNTHETIC","NyanzManager-P03f-SYNTHETIC").replaceAll("p03e-","p03f-").replaceAll("p03eGasDependencies_","p03fGasDependencies_");
 if(nativeOnly){if(httpCandidate)throw Error("NATIVE_HTTP_NOT_IMPLEMENTED");return "// Native Firestore owner-only bundle; no legacy journal or smoke.\n"+parts.join("\n")+"\n"+port+"\nconst createP03fServer_="+main.key+".createSyntheticServer;\nconst p03fDetectMedia_="+media.key+".detectMedia;\n";}
 if(httpCandidate){
  const auth=module("src/p02b/core.mjs"),stage=module("src/p03e/staging-store.mjs");
  const prefix=port.replaceAll("P03F_","P03G_").replaceAll("NyanzManager-P03f-SYNTHETIC","NyanzManager-P03g-SYNTHETIC").replaceAll("p03f-","p03g-").replaceAll("p03fGasDependencies_","p03gGasDependencies_");
  return "// Generated P03g HTTP candidate. Synthetic only; do not deploy before review.\n"+parts.join("\n")+"\n"+prefix+"\nconst createP03gServer_="+main.key+".createSyntheticServer;\nconst p03gDirectExchange_="+auth.key+".directExchange;\nconst createP03gBackup_="+backup.key+".createIndependentBackup;\nconst createP03gJournal_="+journal.key+".createSnapshotJournal;\nconst p03gDetectMedia_="+media.key+".detectMedia;\nconst createP03gStage_="+stage.key+".createStagingStore;\n"+read("gas/p03g/HttpCandidate.gs")+"\n";
 }
 const smoke=read(smokePath),backupSmoke=read("gas/p03f/BackupSmoke.gs");
 return "// Generated by scripts/build-p03f.mjs. Synthetic only. No doGet/doPost.\n"+parts.join("\n")+"\n"+port+"\nconst createP03fServer_="+main.key+".createSyntheticServer;\nconst createP03fBackup_="+backup.key+".createIndependentBackup;\nconst createP03fJournal_="+journal.key+".createSnapshotJournal;\nconst p03fDetectMedia_="+media.key+".detectMedia;\n"+smoke+"\n"+backupSmoke+"\n";
}
export {buildGasBundle};
