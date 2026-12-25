// Explicitly gated native production candidate. No implicit migration or fallback.
const NYANZ_FS_LIVE_STATE_="P03L_FS_STATE",NYANZ_FS_LIVE_BACKEND_="P03L_FS_BACKEND";
const nfNo_=code=>({ok:false,code}),nfOk_=data=>({ok:true,code:"OK",data}),nfSame_=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function nfAssert_(x,code="INTEGRITY_ERROR"){if(!x)throw Error(code)}
function nfError_(e){return nfNo_(/^[A-Z_]{3,60}$/.test(e?.message||"")?e.message:"MAINTENANCE")}
function nfState_(d){const p=d.properties,raw=p.get(NYANZ_FS_LIVE_STATE_);if(raw===null)return null;const s=JSON.parse(raw);nfAssert_(s&&["capture","verify","migrate","restore","ready","active","cancelled"].includes(s.phase)&&/^nyanz-fs-[a-z0-9][a-z0-9-]{2,17}$/.test(s.project)&&/^native_[a-z0-9]{12,32}$/.test(s.namespace)&&/^native_[a-z0-9]{12,32}$/.test(s.restoreNamespace)&&s.namespace!==s.restoreNamespace&&s.sourceId===d.rootId&&/^[A-Za-z0-9_-]{1,100}$/.test(s.run),"INVALID_CONFIG");return s}
function nfRoute_(d){const s=nfState_(d),backend=d.properties.get(NYANZ_FS_LIVE_BACKEND_);if(backend==="NATIVE"){nfAssert_(s?.phase==="active","NOT_READY");return true}nfAssert_(backend===null||backend==="DRIVE","INVALID_CONFIG");nfAssert_(!s||s.phase==="cancelled","HTTP_MUST_BE_DISABLED");return false}
function nfLegacyAllowed_(d){const s=nfState_(d);return (!s||s.phase==="cancelled")&&[null,"DRIVE"].includes(d.properties.get(NYANZ_FS_LIVE_BACKEND_))}
function nfLock_(lock,fn){if(!lock.tryLock(3000))throw Error("BUSY");try{return fn()}finally{lock.releaseLock()}}
function nfSave_(d,s){return nfLock_(d.lock,()=>{const raw=JSON.stringify(s);nfAssert_(d.byteSize(raw)<8000,"SIZE_LIMIT");d.properties.set(NYANZ_FS_LIVE_STATE_,raw)})}
function nfUid_(d){const v=d.uuid().replace(/-/g,"").toLowerCase();nfAssert_(/^[a-z0-9]{12,32}$/.test(v),"INVALID_CONFIG");return v}
function nfStore_(d,s,namespace=s.namespace){let token;return nyanzLiveTransport_.createNativeFirestoreTransport({project:s.project,namespace,byteSize:d.byteSize,request:({method,url,body})=>{const opts={method,headers:{Authorization:"Bearer "+(token??=ScriptApp.getOAuthToken())},muteHttpExceptions:true};if(body!==undefined){opts.contentType="application/json";opts.payload=JSON.stringify(body)}const res=d.fetch(url,opts);return {status:res.getResponseCode(),text:res.getContentText()}}})}
function nfDrive_(d,{restoreId=null,lazy=false,recovery=false}={}){
 let token;const drive={...d.drive,checksum:key=>{let r;try{r=d.fetch("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(key)+"?fields=id,sha256Checksum",{method:"get",headers:{Authorization:"Bearer "+(token??=ScriptApp.getOAuthToken())},muteHttpExceptions:true})}catch{return null}if(r.getResponseCode()!==200)return null;const z=JSON.parse(r.getContentText());nfAssert_(z.id===key);if(z.sha256Checksum==null)return null;nfAssert_(/^[a-f0-9]{64}$/.test(z.sha256Checksum));return z.sha256Checksum}};
 return createDrivePort({...d,drive,nativeOriginals:true,fastGuard:true,reuseCreatedMeta:true,reuseVerifiedOriginalMeta:lazy,lazyDriveRoot:lazy,...(restoreId?{rootId:restoreId,keyPrefix:recovery?"P03L_FS_RECOVERY_":"P03L_FS_RESTORE_",expectedRootName:recovery?"NyanzManager-FirestoreRecovery-LIVE":"NyanzManager-FirestoreRestore-LIVE",filePrefix:recovery?"p03l-fsc-":"p03l-fsr-"}:{})})
}
function nfJournal_(d,s,port,store=nfStore_(d,s)){return nyanzLiveJournal_.createNativeFirestoreJournal({mode:"LIVE_PRIVATE",backend:port,store,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,leanHead:true,...p03gCapacityProfile_(d.properties)})}
function nfArchiveAdapter_(d,root){
 const check=(m,name,mime)=>{nfAssert_(livePrivate_(m,d.ownerEmail)&&m.name===name&&m.parents?.length===1&&m.parents[0]===root&&(!mime||m.mimeType===mime),"UNSAFE_ROOT");return m};
 const find=(name,mime)=>{nfAssert_(/^(nyanz-[A-Za-z0-9_-]{1,230}\.json|original-[a-f0-9]{64}\.[a-z0-9]{1,8})$/.test(name),"INVALID_REFERENCE");const rows=d.drive.filesByName(root,name);nfAssert_(Array.isArray(rows)&&rows.length<=1);return rows.length?check(rows[0],name,mime):null};
 const readText=name=>{const m=find(name,"application/json");return m?d.drive.readText(m.id):null};
 const readBinary=name=>{const m=find(name);return m?d.drive.readBinary(m.id):null};
 return {readText,readBinary,putText:(name,text)=>{nfAssert_(typeof text==="string"&&d.byteSize(text)<=16*1024*1024,"SIZE_LIMIT");const old=find(name,"application/json");if(old)nfAssert_(readText(name)===text);else check(d.drive.createJson(root,name,text),name,"application/json")},putBinary:(name,bytes,mime)=>{nfAssert_(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=24*1024*1024,"SIZE_LIMIT");const old=find(name,mime);if(old)nfAssert_(d.hashBytes(readBinary(name))===d.hashBytes(bytes));else check(d.drive.createBinary(root,name,mime,bytes),name,mime)}}
}
function nfArchive_(d,s,create=false){
 const archiveId=livePortableFolder_(d,"P03L_FS_ARCHIVE_ROOT_ID",create,"NyanzManager-FirestoreArchive-LIVE");
 return nyanzLiveArchive_.createLogicalArchive({archive:nfArchiveAdapter_(d,archiveId),archiveId,sourceId:s.sourceId,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,now:()=>new Date(d.nowMs()).toISOString()})
}
function nfPrepare_(d){
 const p=d.properties;return nfLock_(d.lock,()=>{nfAssert_(d.mode==="LIVE_PRIVATE"&&p.get("P03L_INIT")==="COMPLETE"&&nfLegacyAllowed_(d),"NOT_READY");const project=p.get("P03L_FS_PROJECT");nfAssert_(/^nyanz-fs-[a-z0-9][a-z0-9-]{2,17}$/.test(project||"")&&!project.endsWith("-"),"INVALID_CONFIG");const previousHttp=p.get("P03L_HTTP_ENABLE");nfAssert_(["0","LIVE_PRIVATE"].includes(previousHttp),"NOT_READY");p03gConfig_(p);const s={phase:"capture",project,namespace:"native_"+nfUid_(d),restoreNamespace:"native_"+nfUid_(d),sourceId:d.rootId,run:nfUid_(d),previousHttp,offset:0,plan:null,proof:null};nfAssert_(nfStore_(d,s).query().length===0,"UNSAFE_ROOT");p.set("P03L_HTTP_ENABLE","0");p.set("P03L_FS_BACKEND","DRIVE");p.remove("P03L_FS_RESTORE_ROOT_ID");p.remove("P03L_FS_RESTORE_ENABLE");p.set(NYANZ_FS_LIVE_STATE_,JSON.stringify(s));return nfOk_({phase:s.phase})})
}
function nfStep_(d){
 let s=nfState_(d);nfAssert_(s&&["capture","verify","migrate","restore","ready"].includes(s.phase)&&d.properties.get("P03L_HTTP_ENABLE")==="0"&&d.properties.get(NYANZ_FS_LIVE_BACKEND_)==="DRIVE","HTTP_MUST_BE_DISABLED");if(s.phase==="ready")return nfOk_({phase:"ready",complete:true});
 const archive=nfArchive_(d,s,true),archiveId=d.properties.get("P03L_FS_ARCHIVE_ROOT_ID");nfAssert_(!s.archiveId||s.archiveId===archiveId,"BACKUP_SOURCE_CHANGED");s.archiveId=archiveId;const port=nfDrive_(d),source=livePortableJournal_(d,port);let z;
 if(s.phase==="capture"){z=archive.captureStep({run:s.run,sourceJournal:source,sourcePort:port,maxFiles:2});if(z.ok&&z.data.complete){s.phase="verify";s.offset=0}}
 else if(s.phase==="verify"){z=archive.verifyStep(s.run,s.offset,2);if(z.ok){s.offset=z.data.progress;if(z.data.complete)s.phase="migrate"}}
 else if(s.phase==="migrate"){const store=nfStore_(d,s),destination=nfJournal_(d,s,port,store),migration=nyanzLiveArchive_.createFirestoreMigration({sourceJournal:source,sourcePort:port,destinationJournal:destination,sourceId:s.sourceId,destinationId:s.namespace,archiveService:archive,run:s.run,emptyDestination:()=>store.query().length===0,hash:d.hash,hashBytes:d.hashBytes,readPlan:()=>s.plan,writePlan:v=>{s.plan=v;nfSave_(d,s)}});z=migration.step();if(z.ok&&z.data.complete){s.proof={snapshotHash:z.data.snapshotHash,mediaHash:z.data.mediaHash,sourceGeneration:z.data.sourceGeneration};s.phase="restore"}}
 else if(s.phase==="restore"){const restoreId=livePortableFolder_(d,"P03L_FS_RESTORE_ROOT_ID",true,"NyanzManager-FirestoreRestore-LIVE"),restorePort=nfDrive_(d,{restoreId}),store=nfStore_(d,s,s.restoreNamespace);nfAssert_(!s.restoreId||s.restoreId===restoreId,"RESTORE_MISMATCH");s.restoreId=restoreId;nfLock_(d.lock,()=>{const p=d.properties;for(const [k,v] of [["P03L_FS_RESTORE_ENABLE","LIVE_PRIVATE"],["P03L_FS_RESTORE_ROOT_ID",restoreId]]){const old=p.get(k);nfAssert_(old===null||old===v,"UNSAFE_ROOT");if(old===null)p.set(k,v)}});z=archive.restoreStep({run:s.run,destinationId:restoreId,destinationJournal:nfJournal_(d,s,restorePort,store),emptyDestination:()=>store.query().length===0&&d.drive.empty(restoreId)});if(z.ok&&z.data.complete){nfAssert_(z.data.snapshotHash===s.proof.snapshotHash);s.phase="ready"}}
 if(!z.ok)return z;nfSave_(d,s);return nfOk_({phase:s.phase,complete:s.phase==="ready",progress:z.data.progress??null,total:z.data.total??null,recordsDone:z.data.recordsDone??null,recordsTotal:z.data.recordsTotal??null})
}
function nfActivate_(d){
 const s=nfState_(d),p=d.properties;if(s?.phase==="active"&&p.get("P03L_HTTP_ENABLE")==="0"){const backend=p.get(NYANZ_FS_LIVE_BACKEND_);nfAssert_(["DRIVE","NATIVE"].includes(backend),"INVALID_CONFIG");const current=nfJournal_(d,s,nfDrive_(d)).readPortableCurrent();nfAssert_(current.ok&&current.data.inventory.snapshotHash===s.proof?.snapshotHash&&current.data.inventory.mediaHash===s.proof?.mediaHash,"STALE_GENERATION");return nfLock_(d.lock,()=>{nfAssert_(nfSame_(s,nfState_(d))&&p.get("P03L_HTTP_ENABLE")==="0","STALE_GENERATION");p.set(NYANZ_FS_LIVE_BACKEND_,"NATIVE");p.set("P03L_LEGACY_BACKUP_PAUSED","YES");p.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");return nfOk_({phase:"active"})})}nfAssert_(s?.phase==="ready"&&p.get("P03L_HTTP_ENABLE")==="0"&&p.get(NYANZ_FS_LIVE_BACKEND_)==="DRIVE"&&s.plan&&s.proof,"NOT_READY");
 nfAssert_(s.archiveId===p.get("P03L_FS_ARCHIVE_ROOT_ID")&&s.restoreId===p.get("P03L_FS_RESTORE_ROOT_ID"),"RESTORE_MISMATCH");const archive=nfArchive_(d,s),verified=archive.verifyReady(s.run);nfAssert_(verified.ok&&verified.data.snapshotHash===s.proof.snapshotHash&&verified.data.mediaHash===s.proof.mediaHash,"BACKUP_NOT_VERIFIED");
 const port=nfDrive_(d),source=livePortableJournal_(d,port).readPortableCurrent(),destination=nfJournal_(d,s,port).readPortableCurrent();nfAssert_(source.ok&&destination.ok&&nfSame_(source.data.inventory.head,s.plan.head)&&nfSame_(source.data.snapshot,destination.data.snapshot)&&nfSame_(source.data.media,destination.data.media)&&source.data.inventory.snapshotHash===s.proof.snapshotHash&&destination.data.inventory.snapshotHash===s.proof.snapshotHash&&destination.data.inventory.mediaHash===s.proof.mediaHash,"STALE_GENERATION");const restored=nfJournal_(d,s,nfDrive_(d,{restoreId:s.restoreId}),nfStore_(d,s,s.restoreNamespace)).readPortableCurrent();nfAssert_(restored.ok&&restored.data.inventory.snapshotHash===s.proof.snapshotHash&&restored.data.inventory.mediaHash===s.proof.mediaHash,"RESTORE_MISMATCH");
 return port.withLock(()=>{nfAssert_(nfSame_(port.readHead(),s.plan.head)&&nfSame_(nfState_(d),s)&&p.get("P03L_HTTP_ENABLE")==="0","STALE_GENERATION");const auth=port.readAuth();auth.sessions=[];auth.challenges=[];port.writeAuth(auth);s.phase="active";p.set(NYANZ_FS_LIVE_STATE_,JSON.stringify(s));p.set(NYANZ_FS_LIVE_BACKEND_,"NATIVE");p.set("P03L_LEGACY_BACKUP_PAUSED","YES");p.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");return nfOk_({phase:"active"})})
}
function nfCancel_(d){return nfLock_(d.lock,()=>{const s=nfState_(d),p=d.properties;nfAssert_(s&&s.phase!=="active"&&s.phase!=="cancelled"&&p.get(NYANZ_FS_LIVE_BACKEND_)==="DRIVE"&&p.get("P03L_HTTP_ENABLE")==="0","NOT_READY");s.phase="cancelled";p.set(NYANZ_FS_LIVE_STATE_,JSON.stringify(s));p.set("P03L_HTTP_ENABLE",s.previousHttp);return nfOk_({phase:s.phase})})}
function nfBackup_(d,s,{worker=false}={}){
 const p=d.properties,port=worker?nfDrive_(d):null;let opened;const archive=Object.fromEntries(["captureStep","verifyStep","verifyReady","exportManifest","exportSnapshot","exportOriginal","catalogue","restorePreview"].map(k=>[k,(...args)=>(opened??=nfArchive_(d,s))[k](...args)]));
 return nyanzLiveBackup_.createLogicalBackupController({archive,sourceJournal:worker?nfJournal_(d,s,port):null,sourcePort:port,readState:()=>{const raw=p.get("P03L_FS_BACKUP_STATE");if(raw!==null)return JSON.parse(raw);const setting=p.get("P03L_BACKUP_SCHEDULE"),schedule=["off","daily","weekly","monthly"].includes(setting)?setting:"weekly";return {schedule,requestedAt:null,lastStep:null,lastCompleteAt:null,lastCompleteGeneration:null,lastCheckedAt:null,history:[],active:null,next:0,restorePlan:null}},writeState:v=>{const raw=JSON.stringify(v);nfAssert_(d.byteSize(raw)<8000,"SIZE_LIMIT");p.set("P03L_FS_BACKUP_STATE",raw)},withStateLock:fn=>nfLock_(d.lock,fn),withWorkerLock:fn=>nfLock_(LockService.getUserLock(),fn),uuid:d.uuid,now:d.nowMs})
}
function nfServer_(d,{http=false}={}){
 const s=nfState_(d),p=d.properties;nfAssert_(nfRoute_(d),"NOT_READY");const config=p03gConfig_(p),store=nfStore_(d,s),raw=nfDrive_(d,{lazy:true}),port={...raw,withLock:fn=>raw.withLock(()=>{nfAssert_(nfRoute_(d)&&nfSame_(nfState_(d),s)&&p.get("P03L_INIT")==="COMPLETE"&&(!http||p03gHttpEnabled_(p)),"DISABLED");return fn()})};
 return createP03gServer_({mode:"LIVE_PRIVATE",authPolicy:"GOOGLE_BOUND",deferMedia:true,cacheAuth:true,deltaViews:true,...p03gCapacityProfile_(p),storageQuota:d.storageQuota,binaryTransfer:d.binaryTransfer,backupControl:(action,payload)=>nfBackup_(d,s).control(action,payload),stagePortFactory:port=>nyanzLiveStage_.createNativeStagePort({port,store}),journalFactory:cfg=>nyanzLiveJournal_.createNativeFirestoreJournal({...cfg,store,leanHead:true}),port,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,uuid:d.uuid,now:d.nowMs,authEnv:{config,sessionTouchInterval:60,hash:d.sessionHash,equal:(a,b)=>{if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0},derive:x=>d.derive(x,config.seed),exchange:(code,verifier)=>liveVerifiedExchange_(d,config,code,verifier)}})
}
function nfBackupTick_(d){try{nfAssert_(nfRoute_(d)&&p03gHttpEnabled_(d.properties),"DISABLED");return nfBackup_(d,nfState_(d),{worker:true}).tick()}catch(e){return nfError_(e)}}
function nfOwner_(fn){let r;try{r=nfLock_(LockService.getUserLock(),()=>fn(p03gLiveDeps_()))}catch(e){r=nfError_(e)}console.log(JSON.stringify(r));return r}
function prepareNyanzFirestoreMigration(){return nfOwner_(nfPrepare_)}
function stepNyanzFirestoreMigration(){return nfOwner_(nfStep_)}
function activateNyanzFirestoreMigration(){const r=nfOwner_(nfActivate_);if(!r.ok)return r;stopNyanzFirestoreMigration();const maintenance=installNyanzLiveMaintenance();const out={...r,maintenance};console.log(JSON.stringify(out));return out}
function cancelNyanzFirestoreMigration(){const r=nfOwner_(nfCancel_);if(r.ok)stopNyanzFirestoreMigration();return r}
function showNyanzFirestoreMigration(){return nfOwner_(d=>{const s=nfState_(d);return nfOk_({phase:s?.phase??"not_started",backend:d.properties.get(NYANZ_FS_LIVE_BACKEND_)??"DRIVE",complete:s?.phase==="ready"||s?.phase==="active"})})}

// One owner start, automatic bounded continuation, no automatic activation.
function stopNyanzFirestoreMigration(){liveReconcileMaintenanceTrigger_("tickNyanzFirestoreMigration",false,1);return nfOk_({stopped:true})}
function tickNyanzFirestoreMigration(){
 const r=nfOwner_(d=>{const start=d.nowMs();let z;do{z=nfStep_(d);if(!z.ok||z.data.complete)return z}while(d.nowMs()-start<45000);return z});
 if(r.data?.complete||!r.ok&&r.code!=="BUSY")stopNyanzFirestoreMigration();return r
}
function startNyanzFirestoreMigration(){
 const r=nfOwner_(d=>{const s=nfState_(d);if(!s||s.phase==="cancelled")return nfPrepare_(d);nfAssert_(s.phase!=="active","NOT_READY");return nfOk_({phase:s.phase,complete:s.phase==="ready"})});
 if(!r.ok||r.data.complete)return r;liveReconcileMaintenanceTrigger_("tickNyanzFirestoreMigration",true,1);return tickNyanzFirestoreMigration()
}
// Backup recovery stays isolated. It never switches the HTTP route or erases a live record.
function nfRecoveryState_(d){const raw=d.properties.get("P03L_FS_RECOVERY_STATE");return raw===null?null:JSON.parse(raw)}
function nfPrepareRecovery_(d,selected=false){
 return nfLock_(d.lock,()=>{const p=d.properties,s=nfState_(d),old=nfRecoveryState_(d);nfAssert_(nfRoute_(d)&&(!old||old.phase==="complete"||old.phase==="cancelled"),"NOT_READY");
 const backup=JSON.parse(p.get("P03L_FS_BACKUP_STATE")||"null");nfAssert_(backup&&Array.isArray(backup.history)&&backup.history.length,"BACKUP_REQUIRED");
 const plan=backup.restorePlan??null;nfAssert_(!plan||(selected?Array.isArray(plan.selection)&&plan.selection.length>0:plan.selection===null),"RESTORE_PLAN_EXISTS");const last=plan?backup.history.find(h=>h.run===plan.run&&h.backupGeneration===plan.backupGeneration):selected?null:backup.history.at(-1);
 nfAssert_(last&&(!selected||Array.isArray(plan.selection)&&plan.selection.length>0),"BACKUP_REQUIRED");
 const state={phase:"restore",namespace:"native_"+nfUid_(d),project:s.project,run:last.run,backupGeneration:last.backupGeneration,selection:selected?plan.selection:null,root:null,proof:null};
 nfAssert_(state.namespace!==s.namespace&&state.namespace!==s.restoreNamespace,"UNSAFE_ROOT");
 p.remove("P03L_FS_RECOVERY_ROOT_ID");p.remove("P03L_FS_RECOVERY_ENABLE");p.set("P03L_FS_RECOVERY_STATE",JSON.stringify(state));return nfOk_({phase:state.phase,backupGeneration:state.backupGeneration})})
}
function nfRecoveryStep_(d){
 const p=d.properties,s=nfState_(d),r=nfRecoveryState_(d);nfAssert_(nfRoute_(d)&&r?.phase==="restore"&&r.project===s.project&&r.namespace!==s.namespace&&r.namespace!==s.restoreNamespace,"NOT_READY");
 const archive=nfArchive_(d,s),check=archive.verifyReady(r.run);if(!check.ok)return check;
 const root=livePortableFolder_(d,"P03L_FS_RECOVERY_ROOT_ID",true,"NyanzManager-FirestoreRecovery-LIVE");
 nfAssert_(![s.archiveId,s.restoreId,s.sourceId].includes(root)&&(!r.root||r.root===root),"UNSAFE_ROOT");r.root=root;
 nfLock_(d.lock,()=>{p.set("P03L_FS_RECOVERY_ENABLE","LIVE_PRIVATE");p.set("P03L_FS_RECOVERY_STATE",JSON.stringify(r))});
 const port=nfDrive_(d,{restoreId:root,recovery:true}),store=nfStore_(d,s,r.namespace),journal=nfJournal_(d,s,port,store),z=archive.restoreStep({run:r.run,destinationId:root,destinationJournal:journal,emptyDestination:()=>store.query().length===0&&d.drive.empty(root),selection:r.selection});
 if(!z.ok)return z;if(z.data.complete){const actual=journal.readPortableCurrent();nfAssert_(actual.ok&&actual.data.inventory.snapshotHash===z.data.snapshotHash,"RESTORE_MISMATCH");r.phase="complete";r.proof={snapshotHash:actual.data.inventory.snapshotHash,mediaHash:actual.data.inventory.mediaHash};nfLock_(d.lock,()=>{p.set("P03L_FS_RECOVERY_STATE",JSON.stringify(r));const backup=JSON.parse(p.get("P03L_FS_BACKUP_STATE")||"null"),plan=backup?.restorePlan;if(plan&&plan.run===r.run&&plan.backupGeneration===r.backupGeneration&&nfSame_(plan.selection,r.selection)){backup.restorePlan=null;p.set("P03L_FS_BACKUP_STATE",JSON.stringify(backup))}})}
 return nfOk_({phase:r.phase,complete:r.phase==="complete",progress:z.data.progress??null,total:z.data.total??null,recordsDone:z.data.recordsDone??null,recordsTotal:z.data.recordsTotal??null})
}
function prepareNyanzFirestoreFullRecovery(){return nfOwner_(d=>nfPrepareRecovery_(d,false))}
function prepareNyanzFirestoreSelectedRecovery(){return nfOwner_(d=>nfPrepareRecovery_(d,true))}
function stepNyanzFirestoreRecovery(){return nfOwner_(nfRecoveryStep_)}
function showNyanzFirestoreRecovery(){return nfOwner_(d=>{const r=nfRecoveryState_(d);return nfOk_({phase:r?.phase??"not_started",backupGeneration:r?.backupGeneration??null,complete:r?.phase==="complete"})})}

// Reopen the existing native store after an intentional pause, not the old Drive HEAD.
function nfResumeNative_(d){const p=d.properties,s=nfState_(d);nfAssert_(nfRoute_(d)&&p.get("P03L_HTTP_ENABLE")==="0","NOT_READY");const port=nfDrive_(d),current=nfJournal_(d,s,port).readPortableCurrent();if(!current.ok)return current;return nfLock_(d.lock,()=>{nfAssert_(nfSame_(nfState_(d),s)&&p.get(NYANZ_FS_LIVE_BACKEND_)==="NATIVE"&&p.get("P03L_HTTP_ENABLE")==="0","STALE_GENERATION");p.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");return nfOk_({phase:"active",generation:current.data.generation})})}
function resumeNyanzFirestoreLive(){const r=nfOwner_(nfResumeNative_);if(!r.ok)return r;return {...r,maintenance:installNyanzLiveMaintenance()}}
