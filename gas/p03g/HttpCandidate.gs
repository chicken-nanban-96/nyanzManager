// P03g separate synthetic-only, live OAuth/HTTP candidate. No production mode.
// Never deploy before owner review, dedicated root and isolated project.
const P03G_REDIRECT_="https://chicken-nanban-96.github.io/nyanzManager-test/connected/";
const P03G_KEYS_=["INIT","AUTH","HEAD","INITIALIZED","STAGE_HEAD","STAGE_INITIALIZED"];
// Legacy enabled value remains readable during upgrade; any other value fails closed.
function p03gHttpEnabled_(p){return ["1","SYNTHETIC_ONLY"].includes(p.get("P03G_HTTP_ENABLE"))}
function p03gConfig_(p){
 const clientId=p.get("P03G_CLIENT_ID"),clientSecret=p.get("P03G_CLIENT_SECRET"),seed=p.get("P03G_SEED");
 if(!/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId||"")||typeof clientSecret!=="string"||clientSecret.length<12||clientSecret.length>512||!/^[-_A-Za-z0-9]{43}$/.test(seed||""))throw Error("NOT_CONFIGURED");
 return {clientId,clientSecret,seed,redirectUri:P03G_REDIRECT_};
}
function p03gCapacityProfile_(p){
 const value=p.get("P03G_CAPACITY_PROFILE");
 if(value===null||value==="legacy")return {maxCommittedBytes:24*1024*1024,maxCommittedCount:100,maxOriginalBytes:12*1024*1024};
 if(value==="large_trial")return {maxCommittedBytes:2*1024**3,maxCommittedCount:10000,maxOriginalBytes:24*1024*1024};
 throw Error("INVALID_CAPACITY_PROFILE");
}
function p03gServer_(d,{http=false}={}){
 const p=d.properties,config=p03gConfig_(p),original=createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true});
 const port={...original,withLock:fn=>original.withLock(()=>{
  if(http&&(!p03gHttpEnabled_(p)||p.get("P03G_INIT")!=="COMPLETE"))throw Error("DISABLED");
  return fn();
 })};
 return createP03gServer_({mode:"SYNTHETIC_ONLY",authPolicy:"GOOGLE_BOUND",reuseParts:true,compact:true,deferMedia:true,cacheAuth:true,cacheHead:true,deltaViews:true,...p03gCapacityProfile_(p),storageQuota:d.storageQuota,binaryTransfer:d.binaryTransfer??null,backupControl:(action,payload)=>p03gBackupControl_(d,action,payload),port,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,uuid:d.uuid,now:d.nowMs,authEnv:{config,hash:d.sessionHash,equal:(a,b)=>{if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0},derive:x=>d.derive(x,config.seed),exchange:(code,verifier)=>p03gDirectExchange_({fetch:d.fetch,decode:d.decode},config,code,verifier)}});
}
function p03gInitialize_(d){
 const p=d.properties,port=createDrivePort(d),gmail=x=>typeof x==="string"&&x.length<=254&&/^[a-z0-9._+%-]+@gmail\.com$/.test(x);
 try{
  p03gConfig_(p);
  port.withLock(()=>{
   const a=(p.get("P03G_ADMIN_EMAIL")||"").trim().toLowerCase(),b=(p.get("P03G_MEMBER_EMAIL")||"").trim().toLowerCase();
   if(p.get("P03G_HTTP_ENABLE")!==null||P03G_KEYS_.some(k=>p.get("P03G_"+k)!==null)||d.drive.empty(d.rootId)!==true||!gmail(a)||!gmail(b)||a===b)throw Error("UNSAFE_INITIALIZATION");
   p.set("P03G_INIT","STARTED");
   const expires=Math.floor(d.nowMs()/1000)+7*86400;
   port.writeAuth({seq:0,challenges:[],sessions:[],members:[{userId:"fixture-admin",role:"admin",state:"invited",displayName:"架空管理者",email:a,inviteExpires:expires},{userId:"fixture-member",role:"member",state:"invited",displayName:"架空利用者",email:b,inviteExpires:expires}]});
   p.remove("P03G_ADMIN_EMAIL");p.remove("P03G_MEMBER_EMAIL");
  });
  const z=p03gServer_(d).initializeFixtures();if(!z.ok)throw Error("INITIALIZATION_FAILED");
  port.withLock(()=>{if(p.get("P03G_INIT")!=="STARTED"||p.get("P03G_HTTP_ENABLE")!==null||port.readHead()?.generation!==0)throw Error("UNSAFE_INITIALIZATION");p.set("P03G_HTTP_ENABLE","0");p.set("P03G_INIT","COMPLETE")});
  return {ok:true,code:"INITIALIZED_HTTP_DISABLED"};
 }catch{return {ok:false,code:"INITIALIZATION_STOPPED"}}
}
function p03gRequest_(d,e){
 const response=(code,requestId=null)=>JSON.stringify({apiVersion:1,requestId,ok:false,code});
 const p=d.properties;
 try{
  if(p.get("P03G_ENABLE")!=="SYNTHETIC_ONLY"||!p03gHttpEnabled_(p)||p.get("P03G_INIT")!=="COMPLETE")return response("DISABLED");
  if(!e||e.queryString||e.pathInfo||typeof e.postData?.type!=="string"||!/^text\/plain(?:;\s*charset=utf-8)?$/i.test(e.postData.type)||typeof e.postData.contents!=="string")return response("VALIDATION_ERROR");
  const body=e.postData.contents;
  const limit=d.binaryTransfer?34*1024*1024:524288;if(body.length>limit||body.length<=524288&&d.byteSize(body)>524288)return response("PAYLOAD_TOO_LARGE");
  return p03gServer_(d,{http:true}).handle(body);
 }catch{return response("MAINTENANCE")}
}
function p03gLiveDeps_(){
 const d=p03gGasDependencies_(),b64=b=>Utilities.base64EncodeWebSafe(b).replace(/=+$/,"");
 d.nowMs=()=>Date.now();
 d.storageQuota=()=>({used:DriveApp.getStorageUsed(),limit:DriveApp.getStorageLimit()});
 d.hashBytes=b=>Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,Array.from(new Int8Array(b.buffer,b.byteOffset,b.byteLength))).map(x=>(x&255).toString(16).padStart(2,"0")).join("");
 d.derive=(value,seed)=>b64(Utilities.computeHmacSha256Signature(value,seed,Utilities.Charset.UTF_8));
 d.fetch=(url,opts)=>UrlFetchApp.fetch(url,opts);
 d.decode=s=>Utilities.newBlob(Utilities.base64DecodeWebSafe(s+"=".repeat((4-s.length%4)%4))).getDataAsString("UTF-8");
 return d;
}
function p03gNotificationTick_(d){
 const p=d.properties;if(p.get("P03G_ENABLE")!=="SYNTHETIC_ONLY"||p.get("P03G_INIT")!=="COMPLETE"||!p03gHttpEnabled_(p))return {ok:false,code:"DISABLED"};
 try{return p03gServer_(d,{http:true}).runScheduledNotifications()}catch{return {ok:false,code:"MAINTENANCE"}}
}
// Configure a time-driven trigger for this owner-only function in Apps Script.
// No automatic trigger installation or push delivery in this candidate.
function runP03gNotifications(){const r=p03gNotificationTick_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
// Separate private archive, never the live data root. Owner supplies the root
// and enables the job only after a synthetic test. One step per invocation.
function p03gBackupConfigured_(d){
 const p=d.properties,id=p.get("P03G_BACKUP_ROOT_ID");
 return p.get("P03G_BACKUP_ENABLE")==="SYNTHETIC_ONLY"&&typeof id==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(id)&&id!==d.rootId;
}
function p03gReadBackupStatus_(p){
 const int=x=>Number.isSafeInteger(x)&&x>=0?x:null;
 let raw={};try{raw=JSON.parse(p.get("P03G_BACKUP_STATUS")||"{}")||{}}catch{}
 const last=raw.lastStep,step=last&&int(last.at)!==null&&/^[A-Z][A-Z0-9_]{1,70}$/.test(last.code||"")?{at:last.at,code:last.code,complete:last.complete===true,progress:int(last.progress),total:int(last.total),sourceGeneration:int(last.sourceGeneration),backupGeneration:int(last.backupGeneration)}:null;
 const queued=p.get("P03G_BACKUP_REQUEST_AT"),requestedAt=queued!==null&&/^\d{1,16}$/.test(queued)?int(Number(queued)):null;
 const history=Array.isArray(raw.history)?raw.history.filter(x=>x&&int(x.at)!==null&&int(x.backupGeneration)!==null&&int(x.sourceGeneration)!==null).slice(-12).map(x=>({at:x.at,backupGeneration:x.backupGeneration,sourceGeneration:x.sourceGeneration,originals:int(x.originals)})):[];
 const setting=p.get("P03G_BACKUP_SCHEDULE"),schedule=["off","daily","weekly","monthly"].includes(setting)?setting:"weekly";
 return {requestedAt,lastStep:step,lastCompleteAt:int(raw.lastCompleteAt),lastCompleteGeneration:int(raw.lastCompleteGeneration),lastCheckedAt:int(raw.lastCheckedAt),schedule,history};
}
// Called inside the already-authorized request lock. A request only records
// intent; it never runs a Drive backup synchronously or exposes root IDs.
// Only called under the live port's physical request lock. The archive adapter
// reuses that lock, verifies its own private root, and exposes read methods only.
function p03gRestoreRead_(d){
 const p=d.properties,archiveId=p.get("P03G_BACKUP_ROOT_ID"),port=createDrivePort({...d,rootId:archiveId,keyPrefix:"P03G_BACKUP_",expectedRootName:"NyanzManager-P03g-Backup-SYNTHETIC",filePrefix:"p03g-backup-",lock:{tryLock:()=>true,releaseLock:()=>{}}});
 const archivePort={withLock:port.withLock,readHead:port.readHead,readStageHead:port.readStageHead,getBlob:port.getBlob};
 return createP03gBackup_({mode:"SYNTHETIC_ONLY",sourceId:d.rootId,archiveId,archivePort,emptyArchive:()=>false,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,...p03gCapacityProfile_(p)});
}
function p03gBackupControl_(d,action,payload){
 const p=d.properties,configured=p03gBackupConfigured_(d);
 if(action==="purgeGuard"){
  if(!configured)return {ok:false,code:"BACKUP_NOT_CONFIGURED"};
  try{const b=p03gRestoreRead_(d),pending=b.captureInProgress();if(!pending.ok)return pending;if(pending.data)return {ok:false,code:"BACKUP_IN_PROGRESS"};const verified=b.verifyIndex();return verified.ok?{ok:true,code:"OK"}:{ok:false,code:"BACKUP_REQUIRED"}}catch{return {ok:false,code:"BACKUP_REQUIRED"}}
 }
 if(action==="auditStatus"){
  let v=null;try{v=JSON.parse(p.get("P03G_STORAGE_AUDIT")||"null")}catch{}
  const num=x=>Number.isSafeInteger(x)&&x>=0,categories=["current","staging","thumbnails","olderCandidates","other"];
  if(!v||!num(v.at)||!num(v.generation)||!num(v.stageGeneration)||typeof v.complete!=="boolean"||!(v.missingReferenced===null||num(v.missingReferenced))||!categories.every(k=>num(v.categories?.[k]?.count)&&num(v.categories[k].bytes)))return {ok:true,code:"OK",data:null};
  return {ok:true,code:"OK",data:{at:v.at,generation:v.generation,stageGeneration:v.stageGeneration,complete:v.complete,missingReferenced:v.missingReferenced,categories:Object.fromEntries(categories.map(k=>[k,{count:v.categories[k].count,bytes:v.categories[k].bytes}]))}};
 }
 if(["exportManifest","exportSnapshot","exportOriginal"].includes(action)){
  if(!configured)return {ok:false,code:"BACKUP_NOT_CONFIGURED"};
  try{const b=p03gRestoreRead_(d);return action==="exportManifest"?b.exportManifest():action==="exportSnapshot"?b.exportSnapshot(payload.generation,payload.offset):b.exportOriginal(payload.generation,payload.id,payload.offset)}catch{return {ok:false,code:"MAINTENANCE"}}
 }
 if(["restoreList","restorePreview","restorePlan"].includes(action)){
  if(!configured)return {ok:false,code:"BACKUP_NOT_CONFIGURED"};
  try{
   const backup=p03gRestoreRead_(d);
   if(action==="restoreList")return backup.restoreCatalogue({offset:payload.offset,limit:payload.limit,expectedGeneration:payload.generation});
   const preview=backup.restorePreview(payload.selection,payload.generation);
   if(!preview.ok||action==="restorePreview")return preview;
   // A saved plan is only a request. It never enables HTTP restore or selects a root.
   const plan={schema:1,backupGeneration:payload.generation,selection:payload.selection,requestedAt:d.nowMs()};
   const raw=JSON.stringify(plan);if(d.byteSize(raw)>8000)return {ok:false,code:"SIZE_LIMIT"};
   const prior=p.get("P03G_RESTORE_PLAN");if(prior!==null){const old=JSON.parse(prior);if(old.backupGeneration===plan.backupGeneration&&JSON.stringify(old.selection)===JSON.stringify(plan.selection))return {ok:true,code:"OK",data:{...preview.data,requestedAt:old.requestedAt}};return {ok:false,code:"RESTORE_PLAN_EXISTS"}}
   p.set("P03G_RESTORE_PLAN",raw);return {ok:true,code:"OK",data:{...preview.data,requestedAt:plan.requestedAt}};
  }catch{return {ok:false,code:"MAINTENANCE"}}
 }
 if(action==="schedule"){
  if(!configured)return {ok:false,code:"BACKUP_NOT_CONFIGURED"};
  if(!["off","daily","weekly","monthly"].includes(payload?.schedule))return {ok:false,code:"VALIDATION_ERROR"};
  p.set("P03G_BACKUP_SCHEDULE",payload.schedule);
 }else if(action==="request"){
  if(!configured)return {ok:false,code:"BACKUP_NOT_CONFIGURED"};
  if(p03gReadBackupStatus_(p).requestedAt===null)p.set("P03G_BACKUP_REQUEST_AT",String(d.nowMs()));
 }else if(action!=="status")return {ok:false,code:"VALIDATION_ERROR"};
 return {ok:true,code:"OK",data:{configured,...p03gReadBackupStatus_(p)}};
}
function p03gBackupStepInternal_(d){
 const p=d.properties,archiveId=p.get("P03G_BACKUP_ROOT_ID");
 if(p.get("P03G_ENABLE")!=="SYNTHETIC_ONLY"||p.get("P03G_INIT")!=="COMPLETE"||!p03gHttpEnabled_(p)||p.get("P03G_BACKUP_ENABLE")!=="SYNTHETIC_ONLY")return {ok:false,code:"DISABLED"};
 if(typeof archiveId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(archiveId)||archiveId===d.rootId)return {ok:false,code:"UNSAFE_ROOT"};
 try{
  const cfg={mode:"SYNTHETIC_ONLY",hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,...p03gCapacityProfile_(p)};
  const src=createP03gJournal_({...cfg,...p03gCapacityProfile_(p),backend:createDrivePort(d),compact:true,reuseParts:true,deferMedia:true});
  const archivePort=createDrivePort({...d,rootId:archiveId,keyPrefix:"P03G_BACKUP_",expectedRootName:"NyanzManager-P03g-Backup-SYNTHETIC",filePrefix:"p03g-backup-"});
  const backup=createP03gBackup_({...cfg,sourceId:d.rootId,archiveId,archivePort,emptyArchive:()=>d.drive.empty(archiveId),now:()=>new Date(d.nowMs()).toISOString()});
  const r=backup.captureStep(src);if(!r.ok)return r;const x=r.data;
  return {ok:true,code:"OK",data:{complete:x.complete,progress:x.progress??x.originals??0,total:x.total??x.originals??0,sourceGeneration:x.sourceGeneration??null,backupGeneration:x.backupGeneration??null}};
 }catch{return {ok:false,code:"MAINTENANCE"}}
}
function p03gBackupStep_(d){
 const started=d.nowMs(),r=p03gBackupStepInternal_(d),p=d.properties;
 // Capture already acquired and released its own locks. Record coarse status
 // in a separate lock; never overwrite a newer status with an older step.
 if(r.code!=="DISABLED"&&p03gBackupConfigured_(d)&&d.lock.tryLock(5000))try{
  const prior=p03gReadBackupStatus_(p),x=r.data||{},int=v=>Number.isSafeInteger(v)&&v>=0?v:null;
  if(!prior.lastStep||prior.lastStep.at<=started){
   const complete=r.ok&&x.complete===true,step={at:started,code:/^[A-Z][A-Z0-9_]{1,70}$/.test(r.code||"")?r.code:"MAINTENANCE",complete,progress:int(x.progress),total:int(x.total),sourceGeneration:int(x.sourceGeneration),backupGeneration:int(x.backupGeneration)};
   const changed=complete&&(prior.lastCompleteAt===null||prior.lastCompleteGeneration!==step.backupGeneration);
   const history=changed&&step.backupGeneration!==null&&step.sourceGeneration!==null?[...prior.history,{at:d.nowMs(),backupGeneration:step.backupGeneration,sourceGeneration:step.sourceGeneration,originals:step.total}].slice(-12):prior.history;
   p.set("P03G_BACKUP_STATUS",JSON.stringify({lastStep:step,lastCompleteAt:changed?d.nowMs():prior.lastCompleteAt,lastCompleteGeneration:changed?step.backupGeneration:prior.lastCompleteGeneration,lastCheckedAt:complete?d.nowMs():prior.lastCheckedAt,history}));
   if(complete&&prior.requestedAt!==null&&prior.requestedAt<=started)p.remove("P03G_BACKUP_REQUEST_AT");
  }
 }catch{}finally{d.lock.releaseLock()}
 return r;
}
function runP03gBackupStep(){const r=p03gBackupStep_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
// Restore only to a new isolated root, never into the running application.
function p03gRestoreStep_(d){
 const p=d.properties,archiveId=p.get("P03G_BACKUP_ROOT_ID"),destinationId=p.get("P03G_RESTORE_ROOT_ID");
 if(p.get("P03G_ENABLE")!=="SYNTHETIC_ONLY"||p.get("P03G_INIT")!=="COMPLETE"||p.get("P03G_HTTP_ENABLE")!=="0"||p.get("P03G_BACKUP_ENABLE")!=="SYNTHETIC_ONLY"||p.get("P03G_RESTORE_ENABLE")!=="SYNTHETIC_ONLY")return {ok:false,code:"DISABLED"};
 if(![d.rootId,archiveId,destinationId].every(x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x))||new Set([d.rootId,archiveId,destinationId]).size!==3)return {ok:false,code:"UNSAFE_ROOT"};
 try{
  const cfg={mode:"SYNTHETIC_ONLY",hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,...p03gCapacityProfile_(p)};
  const archivePort=createDrivePort({...d,rootId:archiveId,keyPrefix:"P03G_BACKUP_",expectedRootName:"NyanzManager-P03g-Backup-SYNTHETIC",filePrefix:"p03g-backup-"});
  const destinationPort=createDrivePort({...d,rootId:destinationId,keyPrefix:"P03G_RESTORE_",expectedRootName:"NyanzManager-P03g-Restore-SYNTHETIC",filePrefix:"p03g-restore-"});
  const dest=createP03gJournal_({...cfg,...p03gCapacityProfile_(p),backend:destinationPort,compact:true,reuseParts:true,deferMedia:true});
  const backup=createP03gBackup_({...cfg,sourceId:d.rootId,archiveId,archivePort,emptyArchive:()=>d.drive.empty(archiveId),now:()=>new Date(d.nowMs()).toISOString()});
  const raw=p.get("P03G_RESTORE_SELECTION"),queued=p.get("P03G_RESTORE_PLAN");
  if(raw!==null&&raw.length>8000||queued!==null&&queued.length>8000||raw!==null&&queued!==null)return {ok:false,code:"VALIDATION_ERROR"};
  let selection=raw===null?null:JSON.parse(raw),expectedBackupGeneration=null;
  if(raw!==null&&(!Array.isArray(selection)||!selection.length))return {ok:false,code:"VALIDATION_ERROR"};
  if(queued!==null){const q=JSON.parse(queued);if(!q||q.schema!==1||!Number.isSafeInteger(q.backupGeneration)||q.backupGeneration<0||!(q.selection===null||Array.isArray(q.selection)&&q.selection.length>0&&q.selection.length<=50&&q.selection.every(x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x))&&new Set(q.selection).size===q.selection.length))return {ok:false,code:"VALIDATION_ERROR"};selection=q.selection;expectedBackupGeneration=q.backupGeneration}
  const r=backup.restoreStep({destinationId,destinationJournal:dest,emptyDestination:()=>d.drive.empty(destinationId),selection,expectedBackupGeneration});if(!r.ok)return r;return {ok:true,code:"OK",data:{complete:r.data.complete,progress:r.data.progress,total:r.data.total}};
 }catch{return {ok:false,code:"MAINTENANCE"}}
}
function runP03gRestoreStep(){const r=p03gRestoreStep_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
// Owner-only bounded inventory. No file is moved or deleted.
function p03gStorageAudit_(d){
 const p=d.properties;if(p.get("P03G_ENABLE")!=="SYNTHETIC_ONLY"||p.get("P03G_INIT")!=="COMPLETE")return {ok:false,code:"DISABLED"};
 try{
  const port=createDrivePort(d),cfg={mode:"SYNTHETIC_ONLY",hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,...p03gCapacityProfile_(p)};
  return port.withLock(()=>{
   const backend={...port,withLock:fn=>fn()},journal=createP03gJournal_({...cfg,backend,compact:true,reuseParts:true,deferMedia:true});
   const current=journal.referenceInventory();if(!current.ok)return current;
   const staged=createP03gStage_({...cfg,port:backend}).open().referenceInventory(),listing=port.inventory(1000);
   if(!listing||!Array.isArray(listing.items)||typeof listing.complete!=="boolean")return {ok:false,code:"INTEGRITY_ERROR"};
   const live=new Map(current.data.refs.map(r=>[r.key,r])),pending=new Map(staged.refs.map(r=>[r.key,r])),seen=new Set(),present=new Set(),categories=Object.fromEntries(["current","staging","thumbnails","olderCandidates","other"].map(k=>[k,{count:0,bytes:0}]));
   for(const f of listing.items){
    if(!f||typeof f.id!=="string"||seen.has(f.id)||typeof f.name!=="string"||!Number.isSafeInteger(f.bytes)||f.bytes<0||typeof f.trashed!=="boolean")return {ok:false,code:"INTEGRITY_ERROR"};
    seen.add(f.id);if(f.trashed)continue;present.add(f.id);
    const ref=live.get(f.id)??pending.get(f.id);if(ref&&ref.bytes!==f.bytes)return {ok:false,code:"INTEGRITY_ERROR"};
    const kind=live.has(f.id)?"current":pending.has(f.id)?"staging":/^p03g-thumb-[a-f0-9]{64}\.json$/.test(f.name)?"thumbnails":/^p03g-[A-Za-z0-9_-]+\.json$/.test(f.name)?"olderCandidates":"other";
    categories[kind].count++;categories[kind].bytes+=f.bytes;
   }
   const missingReferenced=listing.complete?[...new Set([...live.keys(),...pending.keys()])].filter(id=>!present.has(id)).length:null;
   const result={at:d.nowMs(),generation:current.data.generation,stageGeneration:staged.generation,complete:listing.complete,missingReferenced,categories};
   p.set("P03G_STORAGE_AUDIT",JSON.stringify(result));return {ok:true,code:"OK",data:result};
  })
 }catch(e){return {ok:false,code:e.message==="NOT_IMPLEMENTED"?"NOT_IMPLEMENTED":"MAINTENANCE"}}
}
function runP03gStorageAudit(){const r=p03gStorageAudit_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
function p03gJson_(s){return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON)}
function doGet(){return p03gJson_(JSON.stringify({apiVersion:1,ok:false,code:"P03G_SYNTHETIC_ONLY"}))}
// No public timing endpoint. Fixed metrics only, temporary cache, successful operations only.
const P03G_TIMING_ACTIONS_=["session.challenge","session.login","session.logout","view.load","record.create","record.update","draft.save","draft.list","draft.submit","operation.status"];
const P03G_TIMING_SAVED_=["session.login","record.create","record.update"];
const P03G_TIMING_METRICS_=["properties.get","properties.set","properties.remove","drive.folder","drive.file","drive.createJson","drive.readText"];
function p03gTimingReport_(sample){
 if(!sample||!P03G_TIMING_SAVED_.includes(sample.action)||!Number.isSafeInteger(sample.durationMs)||sample.durationMs<0||sample.durationMs>3600000||!Number.isSafeInteger(sample.at)||sample.at<0||!sample.timing||typeof sample.timing!=="object")return null;
 const timing={};for(const k of P03G_TIMING_METRICS_){const m=sample.timing[k];if(m&&Number.isSafeInteger(m.count)&&m.count>=0&&m.count<=100000&&Number.isSafeInteger(m.ms)&&m.ms>=0&&m.ms<=3600000)timing[k]={count:m.count,ms:m.ms}}
 return {action:sample.action,durationMs:sample.durationMs,at:sample.at,timing};
}
function p03gSaveTiming_(cache,sample){
 try{const safe=p03gTimingReport_(sample);if(safe)cache.put("P03G_TIMING_"+safe.action,JSON.stringify(safe),21600)}catch{}
}
function p03gReadTiming_(cache){
 const reports=[];for(const action of P03G_TIMING_SAVED_){try{const r=p03gTimingReport_(JSON.parse(cache.get("P03G_TIMING_"+action)||"null"));if(r?.action===action)reports.push(r)}catch{}}
 return {ok:true,code:reports.length?"TIMING_AVAILABLE":"NO_TIMING",reports:reports.sort((a,b)=>b.at-a.at)};
}
// Owner runs this from Apps Script editor. Never routed from doPost.
function showP03gTiming(){const r=p03gReadTiming_(CacheService.getScriptCache());console.log(JSON.stringify(r));return r}
function doPost(e){
 const start=Date.now();let action="other",success=false;const timing={};
 try{const raw=e?.postData?.contents;if(typeof raw==="string"&&raw.length<=524288){const a=JSON.parse(raw)?.action;if(P03G_TIMING_ACTIONS_.includes(a))action=a}}catch{}
 try{
  const d=p03gLiveDeps_();
  for(const [group,keys] of [["properties",["get","set","remove"]],["drive",["folder","file","createJson","readText"]]])for(const key of keys){
   const fn=d[group][key],metric=group+"."+key;
   d[group][key]=(...args)=>{const t=Date.now(),m=timing[metric]||(timing[metric]={count:0,ms:0});m.count++;try{return fn(...args)}finally{m.ms+=Date.now()-t}};
  }
  const raw=p03gRequest_(d,e);if(P03G_TIMING_SAVED_.includes(action))success=JSON.parse(raw)?.ok===true;
  return p03gJson_(raw);
 }catch{return p03gJson_(JSON.stringify({apiVersion:1,requestId:null,ok:false,code:"MAINTENANCE"}))}finally{
  const at=Date.now(),sample={action,durationMs:at-start,at,timing};
  if(success){try{p03gSaveTiming_(CacheService.getScriptCache(),sample)}catch{}}
  console.log(JSON.stringify({...sample,measurementOverheadMs:Date.now()-at}));
 }
}
function initializeP03g(){const r=p03gInitialize_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
// Owner-only emergency stop. First disable HTTP under the same physical lock,
// then invalidate every challenge/session. Preserve all records and member bindings.
function p03gStop_(p,lock){
 if(!lock.tryLock(5000))return {ok:false,code:"BUSY"};
 try{
  p.set("P03G_HTTP_ENABLE","0");
  const raw=p.get("P03G_AUTH");if(raw){const s=JSON.parse(raw);if(!s||!Array.isArray(s.sessions)||!Array.isArray(s.challenges))throw Error("STATE");s.sessions=[];s.challenges=[];p.set("P03G_AUTH",JSON.stringify(s))}
  return {ok:true,code:"HTTP_DISABLED"};
 }catch{return {ok:false,code:"STOP_STATE_REVIEW_REQUIRED"}}finally{lock.releaseLock()}
}
function disableP03g(){const d=p03gGasDependencies_(),r=p03gStop_(d.properties,d.lock);console.log(JSON.stringify(r));return r}
