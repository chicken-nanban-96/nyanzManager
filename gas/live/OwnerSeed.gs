// Owner-only production bootstrap. Not reachable through the HTTP command router.
// Source data remains in an independent, private owner folder.
function liveExact_(v,keys){return !!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))}
function livePrivate_(m,owner){return m&&m.owner===owner&&m.private===true&&!m.trashed&&Array.isArray(m.editors)&&!m.editors.length&&Array.isArray(m.viewers)&&!m.viewers.length}
function liveSeedStep_(d,seed,readOriginal){
 const p=d.properties,no=code=>({ok:false,code}),root=d.rootId,deadline=d.nowMs()+165000;
 try{
  if(d.mode!=="LIVE_PRIVATE"||p.get("P03L_ENABLE")!=="LIVE_PRIVATE"||p.get("P03L_CAPACITY_PROFILE")!=="large_trial"||!root||!liveExact_(seed,["schema","sourceSHA256","snapshot","expected","sources"])||seed.schema!=="nyanz-prepared-seed-v1"||!/^[a-f0-9]{64}$/.test(seed.sourceSHA256)||!Array.isArray(seed.expected)||!Array.isArray(seed.sources)||seed.sources.length!==seed.expected.length||seed.expected.length>10000) return no("INVALID_SEED");
  if(seed.expected.some((m,i)=>!liveExact_(m,["id","name","mime","ext","size","sha256"])||!liveExact_(seed.sources[i],["id","part","entry","partSha256"])||m.id!==seed.sources[i].id||!/^nyanz_media_[0-9]{2,4}\.zip$/.test(seed.sources[i].part)||!/^media\/[A-Za-z0-9_-]+\.bin$/.test(seed.sources[i].entry)||!/^[a-f0-9]{64}$/.test(seed.sources[i].partSha256)))return no("INVALID_SEED");
  p03gConfig_(p);
  const snapshot=JSON.parse(JSON.stringify(seed.snapshot));if(snapshot.schemaVersion!==2||snapshot.mode!=="SYNTHETIC_ONLY"&&snapshot.mode!=="LIVE_PRIVATE")return no("INVALID_SEED");snapshot.mode="LIVE_PRIVATE";
  // Explicitly reject test-only attachment IDs, even though the legacy engine can read them.
  function check(x){if(!x||typeof x!=="object")return;if(typeof x.attachmentId==="string"&&x.attachmentId.startsWith("sample-"))throw Error("FIXTURE_REFERENCE");for(const v of Object.values(x))check(v)}
  check(snapshot);
  const port=createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true}),seedHash=d.hash(JSON.stringify(seed));
  // Bootstrap progress is separate from normal attachment-upload staging.
  const seedPort={...port,readStageHead(){const raw=p.get("P03L_SEED_STAGE_HEAD");if(raw===null&&p.get("P03L_SEED_STAGE_INITIALIZED")!==null)throw Error("INTEGRITY_ERROR");return raw===null?null:JSON.parse(raw)},writeStageHead(v){const old=this.readStageHead();if(!v||!Number.isSafeInteger(v.generation)||v.generation!==(old?.generation??0)+1||d.byteSize(JSON.stringify(v))>8000)throw Error("INTEGRITY_ERROR");if(old===null)p.set("P03L_SEED_STAGE_INITIALIZED","YES");p.set("P03L_SEED_STAGE_HEAD",JSON.stringify(v))}};
  const journal=createP03gJournal_({mode:"LIVE_PRIVATE",backend:seedPort,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,compact:true,reuseParts:true,deferMedia:true,...p03gCapacityProfile_(p)});
  const init=port.withLock(()=>{
   const phase=p.get("P03L_INIT"),http=p.get("P03L_HTTP_ENABLE");
   if(phase==="COMPLETE"){if(p.get("P03L_SEED_DIGEST")!==seedHash)return no("ALREADY_INITIALIZED");if(!d.nativeOriginals||p.get("P03L_NATIVE_SEED_COMPLETE")==="YES")return {done:true};if(http!=="0"||!port.readAuth())return no("HTTP_MUST_BE_DISABLED");return {ok:true}}
   if(http!==null&&http!=="0")return no("HTTP_MUST_BE_DISABLED");
   if(phase===null){
    if(P03L_KEYS_.some(k=>p.get("P03L_"+k)!==null)||p.get("P03L_SEED_DIGEST")!==null||p.get("P03L_SEED_STAGE_HEAD")!==null||p.get("P03L_SEED_STAGE_INITIALIZED")!==null||!d.drive.empty(root))return no("UNSAFE_INITIALIZATION");
    const a=(p.get("P03L_ADMIN_EMAIL")||"").trim().toLowerCase(),b=(p.get("P03L_MEMBER_EMAIL")||"").trim().toLowerCase(),gmail=x=>x.length<=254&&/^[a-z0-9._+%-]+@gmail\.com$/.test(x);
    if(!gmail(a)||b&&(!gmail(b)||a===b))return no("INVALID_INVITATIONS");
    p.set("P03L_HTTP_ENABLE","0");p.set("P03L_SEED_DIGEST",seedHash);p.set("P03L_INIT","STARTED");
    port.writeAuth({seq:0,challenges:[],sessions:[],members:[{userId:"fixture-admin",role:"admin",state:"invited",displayName:"みかん",email:a,inviteExpires:Math.floor(d.nowMs()/1000)+30*86400},{userId:"fixture-member",role:"member",displayName:"おいちゃん",...(b?{state:"invited",email:b,inviteExpires:Math.floor(d.nowMs()/1000)+30*86400}:{state:"disabled"})}]});
    p.remove("P03L_ADMIN_EMAIL");p.remove("P03L_MEMBER_EMAIL");
   }else if(phase!=="STARTED"||p.get("P03L_SEED_DIGEST")!==seedHash||!port.readAuth())return no("INITIALIZATION_MISMATCH");
   return {ok:true};
  });
  if(init.done)return {ok:true,code:"INITIALIZED_HTTP_DISABLED",data:{complete:true,progress:seed.expected.length,total:seed.expected.length}};
  if(!init.ok)return init;
  const rememberLegacy=(key,h)=>{const old=p.get(key),raw=JSON.stringify(h);if(old===null)p.set(key,raw);else if(old!==raw)throw Error("LEGACY_CHECKPOINT_MISMATCH")};
  const nativeOptions={restartLegacy:!!d.nativeOriginals,onLegacyCheckpoint:stage=>rememberLegacy("P03L_LEGACY_SEED_STAGE_HEAD",stage),onLegacyHead:head=>rememberLegacy("P03L_LEGACY_SEED_HEAD",head)};
  let r=journal.initializeStep(snapshot,seed.expected,null,{emptyDestination:()=>d.drive.empty(root),...nativeOptions});
  if(!r.ok)return r;
  // Raw mode batches small originals, checkpointing each complete file. Leave a time margin.
  for(let count=0;count<(d.nativeOriginals?8:1)&&!r.data.complete&&r.data.next!==null;count++){
   if(d.nativeOriginals&&count>0&&d.nowMs()>=deadline)break;
   const i=r.data.progress,m=seed.expected[i],s=seed.sources[i];
   const bytes=readOriginal(s,m);if(!(bytes instanceof Uint8Array)||bytes.length!==m.size)return no("ORIGINAL_MISMATCH");
   r=journal.initializeStep(snapshot,seed.expected,{id:m.id,name:m.name,mime:m.mime,ext:m.ext,bytes},{emptyDestination:()=>false,maxChunks:8,shouldYield:()=>d.nowMs()>=deadline,...nativeOptions});
   if(!r.ok)return r;
  }
  if(d.nativeOriginals&&!r.data.complete&&r.data.progress===seed.expected.length&&d.nowMs()<deadline)r=journal.initializeStep(snapshot,seed.expected,null,{emptyDestination:()=>false,...nativeOptions});
  if(!r.ok)return r;
  if(r.data.complete){
   const z=journal.readCurrent({metadataOnly:true});if(!z.ok||![0,1].includes(z.data.generation)||d.hash(JSON.stringify(z.data.snapshot))!==d.hash(JSON.stringify(snapshot))||JSON.stringify(z.data.media)!==JSON.stringify(seed.expected))return no("READBACK_MISMATCH");
   port.withLock(()=>{if(!["STARTED","COMPLETE"].includes(p.get("P03L_INIT"))||p.get("P03L_HTTP_ENABLE")!=="0"||p.get("P03L_SEED_DIGEST")!==seedHash)throw Error("UNSAFE_INITIALIZATION");if(d.nativeOriginals)p.set("P03L_NATIVE_SEED_COMPLETE","YES");p.set("P03L_INIT","COMPLETE")});
   return {ok:true,code:"INITIALIZED_HTTP_DISABLED",data:{complete:true,progress:seed.expected.length,total:seed.expected.length}};
  }
  return {ok:true,code:"IMPORT_PROGRESS",data:{complete:false,progress:r.data.progress,total:r.data.total,...(r.data.chunks===undefined?{}:{chunks:r.data.chunks,totalChunks:r.data.totalChunks})}};
 }catch(e){return no(e?.message==="BUSY"?"BUSY":"INITIALIZATION_STOPPED")}
}
function liveReadSeedSource_(d){
 const id=d.properties.get("P03L_SOURCE_ROOT_ID"),folder=DriveApp.getFolderById(id);
 if(id===d.rootId||!livePrivate_(d.drive.folder(id),d.ownerEmail))throw Error("UNSAFE_SOURCE");
 function uniqueFile(f,name){
  const it=f.getFilesByName(name);if(!it.hasNext())throw Error("SOURCE_MISSING");const item=it.next();if(it.hasNext()||!livePrivate_(d.drive.file(item.getId()),d.ownerEmail))throw Error("UNSAFE_SOURCE");return item;
 }
 const seedFile=uniqueFile(folder,"nyanz_prepared_seed.json");if(seedFile.getSize()>8*1024*1024)throw Error("SIZE_LIMIT");
 const seed=JSON.parse(seedFile.getBlob().getDataAsString("UTF-8"));
 return {seed,readOriginal:(s,m)=>{
  const folders=folder.getFoldersByName("verified-media");if(!folders.hasNext())throw Error("SOURCE_MISSING");const parts=folders.next();if(folders.hasNext()||!livePrivate_(d.drive.folder(parts.getId()),d.ownerEmail))throw Error("UNSAFE_SOURCE");
  const part=uniqueFile(parts,s.part);if(part.getSize()>24*1024*1024)throw Error("SIZE_LIMIT");
  const blob=part.getBlob(),digest=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,blob.getBytes()).map(x=>(x&255).toString(16).padStart(2,"0")).join("");if(digest!==s.partSha256)throw Error("SOURCE_MISMATCH");
  const entries=Utilities.unzip(blob).filter(x=>x.getName()===s.entry);if(entries.length!==1)throw Error("SOURCE_MISSING");return new Uint8Array(entries[0].getBytes());
 }};
}
function runNyanzLiveImportStep(){let r;try{const d=p03gLiveDeps_();if(d.mode!=="LIVE_PRIVATE")throw Error("DISABLED");const source=liveReadSeedSource_(d);r=liveSeedStep_(d,source.seed,source.readOriginal)}catch{r={ok:false,code:"SOURCE_OR_CONFIG_ERROR"}}console.log(JSON.stringify(r));return r}
function enableNyanzLive(){const d=p03gLiveDeps_(),p=d.properties;try{p03gConfig_(p);return createDrivePort(d).withLock(()=>{if(p.get("P03L_INIT")!=="COMPLETE"||!p.get("P03L_SEED_DIGEST")||d.nativeOriginals&&p.get("P03L_NATIVE_SEED_COMPLETE")!=="YES"||!["0","LIVE_PRIVATE"].includes(p.get("P03L_HTTP_ENABLE")))return {ok:false,code:"NOT_READY"};p.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");return {ok:true,code:"HTTP_ENABLED"}})}catch{return {ok:false,code:"DISABLED"}}}
function disableNyanzLive(){return disableP03g()}

 // Owner-only upgrade; never route through doPost or trigger on ordinary record saves.
 function liveOptimizeStorage_(d){
  const no=code=>({ok:false,code});try{
   if(d.mode!=="LIVE_PRIVATE"||d.nativeOriginals!==true)return no("DISABLED");
   const p=d.properties;if(p.get("P03L_HTTP_ENABLE")!=="0")return no("HTTP_MUST_BE_DISABLED");
   p03gConfig_(p);
   const port=createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true}),cache=new Map();let units=0;
   const backend={...port,withLock(fn){return port.withLock(()=>{if(p.get("P03L_HTTP_ENABLE")!=="0"||p.get("P03L_INIT")!=="COMPLETE"||p.get("P03L_NATIVE_SEED_COMPLETE")!=="YES"||!port.readAuth())throw Error("DISABLED");try{return fn()}finally{cache.clear();units=0}})},getBlob(k){if(cache.has(k))return cache.get(k);const v=port.getBlob(k);if(typeof v==="string"&&units+v.length<=8*1024*1024){cache.set(k,v);units+=v.length}return v}};
   const j=createP03gJournal_({mode:"LIVE_PRIVATE",backend,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,compact:true,reuseParts:true,deferMedia:true,selectiveReads:true,...p03gCapacityProfile_(p)});
   const key="P03L_OPTIMIZE_CHECKPOINT",started=d.nowMs();
   const z=j.repartitionStep({getCheckpoint:()=>{const v=p.get(key);return v===null?null:JSON.parse(v)},setCheckpoint:r=>p.set(key,JSON.stringify(r)),clearCheckpoint:()=>{if(p.get(key)!==null)p.remove(key)},shouldYield:()=>d.nowMs()-started>=90000,maxWrites:3});
   return z.ok?{ok:true,code:z.data.complete?(z.data.changed?"STORAGE_OPTIMIZED":"ALREADY_OPTIMIZED"):"OPTIMIZATION_PROGRESS",data:z.data}:z;
  }catch(e){return no(e?.message==="BUSY"?"BUSY":"MAINTENANCE")}
 }
 function optimizeNyanzLiveStorage(){const z=liveOptimizeStorage_(p03gLiveDeps_());console.log(JSON.stringify(z));return z}
 function stopNyanzLiveStorageOptimization(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzLiveStorageOptimization")ScriptApp.deleteTrigger(t)}
 function startNyanzLiveStorageOptimization(){const d=p03gLiveDeps_();if(d.properties.get("P03L_HTTP_ENABLE")!=="0")return {ok:false,code:"HTTP_MUST_BE_DISABLED"};stopNyanzLiveStorageOptimization();ScriptApp.newTrigger("tickNyanzLiveStorageOptimization").timeBased().everyMinutes(1).create();const r={ok:true,code:"OPTIMIZATION_SCHEDULED"};console.log(JSON.stringify(r));return r}
 function tickNyanzLiveStorageOptimization(){
  const z=optimizeNyanzLiveStorage();
  if(z.ok&&z.data.complete){const enabled=enableNyanzLive();console.log(JSON.stringify(enabled));if(enabled.ok)stopNyanzLiveStorageOptimization()}
  else if(!z.ok&&!["BUSY","OUTCOME_UNKNOWN"].includes(z.code))stopNyanzLiveStorageOptimization();
  return z;
 }

function liveInviteMember_(d){
 const p=d.properties,email=(p.get("P03L_MEMBER_EMAIL")||"").trim().toLowerCase();
 if(email.length>254||!/^[a-z0-9._+%-]+@gmail\.com$/.test(email))return {ok:false,code:"INVALID_INVITATIONS"};
 try{const port=createDrivePort(d);return port.withLock(()=>{
  if(p.get("P03L_INIT")!=="COMPLETE")return {ok:false,code:"NOT_READY"};
  const auth=port.readAuth(),member=auth.members.find(x=>x.userId==="fixture-member"),admin=auth.members.find(x=>x.userId==="fixture-admin");
  if(!member||!admin||member.role!=="member"||member.subject||!["disabled","invited"].includes(member.state)||admin.email===email)return {ok:false,code:"ALREADY_BOUND_OR_INVALID"};
  member.state="invited";member.email=email;member.inviteExpires=Math.floor(d.nowMs()/1000)+30*86400;
  auth.sessions=auth.sessions.filter(x=>x.userId!==member.userId);port.writeAuth(auth);p.remove("P03L_MEMBER_EMAIL");
  return {ok:true,code:"MEMBER_INVITED"};
 })}catch{return {ok:false,code:"INVITATION_FAILED"}}
}
function inviteNyanzLiveMember(){const r=liveInviteMember_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}


// One owner action starts a resumable periodic import; errors stop the trigger.
function nyanzLiveImportTriggers_(){return ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==="tickNyanzLiveImport")}
function stopNyanzLiveImport(){for(const t of nyanzLiveImportTriggers_())ScriptApp.deleteTrigger(t)}
function tickNyanzLiveImport(){const r=runNyanzLiveImportStep();if(r.data?.complete||!r.ok&&r.code!=="BUSY")stopNyanzLiveImport();return r}
function startNyanzLiveImport(){stopNyanzLiveImport();const r=runNyanzLiveImportStep();if((r.ok&&!r.data?.complete)||r.code==="BUSY")ScriptApp.newTrigger("tickNyanzLiveImport").timeBased().everyMinutes(5).create();return r}

 
// Owner-only scheduling. No trigger is installed by the HTTP API.
function liveBackupDue_(s,now){
 if(s.requestedAt!==null)return true;
 const days={daily:1,weekly:7,monthly:30}[s.schedule];if(!days)return false;
 if(s.lastStep&&!s.lastStep.complete&&s.lastStep.code==="OK")return true;
 if(s.lastStep&&!s.lastStep.complete&&now-s.lastStep.at<30*60000)return false;
 return s.lastCheckedAt===null||now-s.lastCheckedAt>=days*86400000;
}
// Existing captureStep checkpoints remain the unit of recovery. Do not hold
// a ScriptLock across the batch: each step releases it for normal requests.
function liveBackupBatch_(d,step=p03gBackupStep_,budgetMs=150000,maxSteps=8){
 const started=d.nowMs();let result=null,count=0,longest=0;
 while(count<maxSteps){
  const elapsed=d.nowMs()-started;
  // Keep a safety margin for a slower next original and GAS's six-minute ceiling.
  if(count>0&&(elapsed>=budgetMs||budgetMs-elapsed<Math.max(15000,Math.ceil(longest*1.5))))break;
  if(d.properties?.get("P03L_LEGACY_BACKUP_PAUSED")==="YES")return {...(result??{ok:false,code:"BACKUP_PAUSED"}),batchSteps:count,elapsedMs:d.nowMs()-started};
  const before=d.nowMs(),previous=result;
  result=step(d);count++;longest=Math.max(longest,d.nowMs()-before);
  if(!result?.ok||result.data?.complete===true)break;
  if(!Number.isSafeInteger(result.data?.progress)||!Number.isSafeInteger(result.data?.total)||result.data.progress<0||result.data.progress>result.data.total)break;
  if(previous&&(previous.data.sourceGeneration!==result.data.sourceGeneration||result.data.progress<=previous.data.progress))break;
 }
 return {...(result||{ok:false,code:"MAINTENANCE"}),batchSteps:count,elapsedMs:d.nowMs()-started};
}
function liveReconcileMaintenanceTrigger_(name,enabled,minutes,script=ScriptApp){const rows=script.getProjectTriggers().filter(t=>t.getHandlerFunction()===name);for(const t of rows.slice(enabled?1:0))script.deleteTrigger(t);if(enabled&&!rows.length)script.newTrigger(name).timeBased().everyMinutes(minutes).create()}
function auditNyanzLiveTriggers(){const d=p03gLiveDeps_();if(d.mode!=="LIVE_PRIVATE")return {ok:false,code:"DISABLED"};const counts={};for(const t of ScriptApp.getProjectTriggers()){const k=t.getHandlerFunction();counts[k]=(counts[k]||0)+1}const r={ok:true,counts,legacyBackupPaused:d.properties.get("P03L_LEGACY_BACKUP_PAUSED")==="YES"};console.log(JSON.stringify(r));return r}
function tickNyanzLiveBackup(){
 const d=p03gLiveDeps_(),p=d.properties;
 if(p.get("P03L_LEGACY_BACKUP_PAUSED")==="YES"){liveReconcileMaintenanceTrigger_("tickNyanzLiveBackup",false,5);return {ok:false,code:"BACKUP_PAUSED"}}
 if(!p03gBackupConfigured_(d)||p.get("P03L_INIT")!=="COMPLETE"||!p03gHttpEnabled_(p))return {ok:false,code:"DISABLED"};
 if(!liveBackupDue_(p03gReadBackupStatus_(p),d.nowMs()))return {ok:true,code:"NOT_DUE"};
 const r=liveBackupBatch_(d);console.log(JSON.stringify(r));return r;
}
function installNyanzLiveMaintenance(){
 const d=p03gLiveDeps_(),p=d.properties,id=p.get("P03L_BACKUP_ROOT_ID");
 try{
  const ready=createDrivePort(d).withLock(()=>{
   if(p.get("P03L_INIT")!=="COMPLETE"||!p03gHttpEnabled_(p)||!id||id===d.rootId||id===p.get("P03L_RESTORE_ROOT_ID")||!livePrivate_(d.drive.folder(id),d.ownerEmail)||d.drive.folder(id).name!=="NyanzManager-P03l-Backup-LIVE")return false;
   p.set("P03L_BACKUP_ENABLE","LIVE_PRIVATE");return true
  });if(!ready)return {ok:false,code:"NOT_READY"};
  liveReconcileMaintenanceTrigger_("tickNyanzLiveBackup",p.get("P03L_LEGACY_BACKUP_PAUSED")!=="YES",5);
  liveReconcileMaintenanceTrigger_("runP03gNotifications",true,15);
  return {ok:true,code:"MAINTENANCE_INSTALLED"};
 }catch{return {ok:false,code:"MAINTENANCE_SETUP_FAILED"}}
}

// Rename only the current manifest's verified native originals. Progress is separate from seed/import.
function tickNyanzOriginalNames(){
 const d=p03gLiveDeps_(),p=d.properties;let result;
 try{if(p.get("P03L_INIT")!=="COMPLETE")return {ok:false,code:"NOT_READY"};
  const port=createDrivePort(d),j=createP03gJournal_({mode:"LIVE_PRIVATE",backend:port,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,compact:true,reuseParts:true,deferMedia:true,...p03gCapacityProfile_(p)});
  const before=Number(p.get("P03L_NAME_OFFSET")||0),last=p.get("P03L_NAME_GENERATION"),current=j.readCurrent({metadataOnly:true});if(!current.ok)result=current;else{
   const offset=last===String(current.data.generation)&&Number.isSafeInteger(before)&&before>=0?before:0;
   result=j.renameOriginals({offset,limit:12});if(result.ok){p.set("P03L_NAME_GENERATION",String(result.data.generation));p.set("P03L_NAME_OFFSET",String(result.data.complete?0:result.data.progress));}
  }
 }catch{result={ok:false,code:"NAME_REVIEW_REQUIRED"}}
 console.log(JSON.stringify(result));if(result?.ok&&result.data?.complete||!result?.ok&&result?.code!=="BUSY")for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzOriginalNames")ScriptApp.deleteTrigger(t);return result
}
function startNyanzOriginalNames(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzOriginalNames")ScriptApp.deleteTrigger(t);ScriptApp.newTrigger("tickNyanzOriginalNames").timeBased().everyMinutes(5).create();console.log("原本ファイル名の整理を予約しました");return {ok:true,code:"NAME_JOB_SCHEDULED"}}


// Owner-only portable pre-migration archive; never touches auth, the running
// backup, the active HEAD, or the public endpoint. The folder is independently
// downloadable; all old file IDs are encoded in names and the manifest.
function livePortableFolder_(d,key,create,name){
 const p=d.properties;let id=p.get(key);
 if(!id&&create){
  if(!d.lock.tryLock(5000))throw Error("BUSY");
  try{
   id=p.get(key);
   if(!id){
    const folder=DriveApp.createFolder(name),created=folder.getId();
    if(!livePrivate_(d.drive.folder(created),d.ownerEmail)||!d.drive.empty(created))throw Error("UNSAFE_ROOT");
    p.set(key,created);id=created;
   }
  }finally{d.lock.releaseLock()}
 }
 if(!id||!/^[A-Za-z0-9_-]{1,100}$/.test(id)||[d.rootId,p.get("P03L_BACKUP_ROOT_ID"),p.get("P03L_RESTORE_ROOT_ID"),p.get("P03L_SOURCE_ROOT_ID")].includes(id))throw Error("UNSAFE_ROOT");
 const m=d.drive.folder(id);
 if(!livePrivate_(m,d.ownerEmail)||m.id!==id||m.name!==name)throw Error("UNSAFE_ROOT");
 return id;
}
function livePortableArchiveAdapter_(d,archiveId){
 const folder=DriveApp.getFolderById(archiveId),nameOK=name=>/^nyanz-portable-(plan|complete)\.json$/.test(name)||/^file-[A-Za-z0-9_-]{1,100}\.(json|bin)$/.test(name);
 function checked(meta,name,mime=null,bytes=null){
  if(!livePrivate_(meta,d.ownerEmail)||!Array.isArray(meta.parents)||meta.parents.length!==1||meta.parents[0]!==archiveId||meta.name!==name||mime!==null&&meta.mimeType!==mime||bytes!==null&&meta.bytes!==bytes)throw Error("UNSAFE_ROOT");
  return meta;
 }
 function find(name){
  if(!nameOK(name))throw Error("VALIDATION_ERROR");
  const rows=d.drive.filesByName(archiveId,name);
  if(!Array.isArray(rows)||rows.length>1)throw Error("INTEGRITY_ERROR");
  return rows.length?checked(rows[0],name):null;
 }
 function readText(name){const m=find(name);if(!m)return null;checked(m,name,"application/json");return d.drive.readText(m.id)}
 function readBinary(name){const m=find(name);if(!m)return null;return d.drive.readBinary(m.id)}
 function putText(name,text){
  if(typeof text!=="string"||d.byteSize(text)>16*1024*1024)throw Error("SIZE_LIMIT");
  const old=find(name);if(old){if(readText(name)!==text)throw Error("INTEGRITY_ERROR");return}
  checked(d.drive.createJson(archiveId,name,text),name,"application/json",d.byteSize(text));
 }
 function putBinary(name,bytes,mime){
  if(!(bytes instanceof Uint8Array)||bytes.length<1||bytes.length>24*1024*1024)throw Error("SIZE_LIMIT");
  const old=find(name);if(old){if(d.hashBytes(readBinary(name))!==d.hashBytes(bytes))throw Error("INTEGRITY_ERROR");return}
  checked(d.drive.createBinary(archiveId,name,mime,bytes),name,mime,bytes.length);
 }
 function copyFrom(name,e,sourceId){
  if(sourceId!==d.rootId||!nameOK(name)||name!=="file-"+e.ref.key+(e.kind==="json"?".json":".bin"))throw Error("UNSAFE_ROOT");
  const source=d.drive.file(e.ref.key),mime=e.kind==="json"?"application/json":e.meta.mime;
  if(!livePrivate_(source,d.ownerEmail)||source.id!==e.ref.key||!Array.isArray(source.parents)||source.parents.length!==1||source.parents[0]!==sourceId||source.mimeType!==mime||source.bytes!==e.ref.bytes)throw Error("INTEGRITY_ERROR");
  if(find(name))return;
  // Server-side Drive copy: no source blob download or base64 conversion.
  const copy=DriveApp.getFileById(e.ref.key).makeCopy(name,folder);
  checked(d.drive.file(copy.getId()),name,mime,e.ref.bytes);
 }
 return {readText,readBinary,putText,putBinary,copyFrom};
}
function livePortableJournal_(d,port){
 return createP03gJournal_({mode:"LIVE_PRIVATE",backend:port,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,compact:true,reuseParts:true,deferMedia:true,selectiveReads:true,...p03gCapacityProfile_(d.properties)});
}
function livePortableService_(d,{create=false,restore=false}={}){
 const p=d.properties;
 if(p.get("P03L_INIT")!=="COMPLETE"||d.mode!=="LIVE_PRIVATE")throw Error("NOT_READY");
 if(!restore){const m=d.drive.folder(d.rootId);if(!livePrivate_(m,d.ownerEmail)||m.id!==d.rootId||m.name!=="NyanzManager-P03l-LIVE")throw Error("UNSAFE_ROOT")}
 const archiveId=livePortableFolder_(d,"P03L_PORTABLE_ROOT_ID",create,"NyanzManager-PreMigration-LIVE"),archive=livePortableArchiveAdapter_(d,archiveId);
 let sourceId=d.rootId;
 if(restore){const raw=archive.readText("nyanz-portable-plan.json");if(raw===null)throw Error("NOT_READY");sourceId=JSON.parse(raw).sourceId}
 const runLock=LockService.getUserLock();
 const service=createPortableArchive_({archive,sourceId,archiveId,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,now:d.nowMs,withRunLock:fn=>{if(!runLock.tryLock(3000))throw Error("BUSY");try{return fn()}finally{runLock.releaseLock()}},
  readProgress:()=>{try{return JSON.parse(p.get("P03L_PORTABLE_PROGRESS")||"null")}catch{return null}},writeProgress:v=>p.set("P03L_PORTABLE_PROGRESS",JSON.stringify(v))});
 return {service,archiveId,sourceId};
}
function livePortableCaptureStep_(d,{create=false}={}){
 try{
  const {service}=livePortableService_(d,{create}),port=createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true});
  return service.capture({sourceJournal:livePortableJournal_(d,port),sourcePort:port,maxFiles:16,budgetMs:150000});
 }catch(e){return {ok:false,code:["BUSY","UNSAFE_ROOT","NOT_READY","INTEGRITY_ERROR"].includes(e?.message)?e.message:"MAINTENANCE"}}
}
function livePortableLog_(r){
 const x=r.data||{};console.log(JSON.stringify({ok:r.ok,code:r.code||"OK",complete:x.complete??null,progress:x.progress??null,total:x.total??null,sourceGeneration:x.sourceGeneration??null}));return r;
}
function stopNyanzPortableBackup(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzPortableBackup")ScriptApp.deleteTrigger(t)}
function tickNyanzPortableBackup(){
 const r=livePortableCaptureStep_(p03gLiveDeps_());if(r.data?.complete||!r.ok&&r.code!=="BUSY")stopNyanzPortableBackup();return livePortableLog_(r);
}
function startNyanzPortableBackup(){
 const r=livePortableCaptureStep_(p03gLiveDeps_(),{create:true});
 if((r.ok&&!r.data?.complete)||r.code==="BUSY"){if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="tickNyanzPortableBackup"))ScriptApp.newTrigger("tickNyanzPortableBackup").timeBased().everyMinutes(5).create()}
 return livePortableLog_(r);
}
function verifyNyanzPortableBackup(){
 try{const d=p03gLiveDeps_(),{service}=livePortableService_(d,{restore:true});return livePortableLog_(service.verify({makeJournal:port=>livePortableJournal_(d,port)}))}catch(e){return livePortableLog_({ok:false,code:e?.message==="NOT_READY"?"NOT_READY":"MAINTENANCE"})}
}
function livePortableRestoreStep_(d,{create=false}={}){
 try{
  const p=d.properties,{service,archiveId,sourceId}=livePortableService_(d,{restore:true});
  const destinationId=livePortableFolder_(d,"P03L_PORTABLE_RESTORE_ROOT_ID",create,"NyanzManager-PortableRestore-LIVE");
  if([sourceId,archiveId,d.rootId].includes(destinationId))return {ok:false,code:"UNSAFE_ROOT"};
  if(!d.lock.tryLock(5000))return {ok:false,code:"BUSY"};
  try{
   const key="P03L_PORTABLE_RESTORE_ENABLE",old=p.get(key);
   if(old!==null&&old!=="LIVE_PRIVATE")return {ok:false,code:"UNSAFE_ROOT"};
   if(old===null){if(!d.drive.empty(destinationId))return {ok:false,code:"UNSAFE_ROOT"};p.set(key,"LIVE_PRIVATE")}
  }finally{d.lock.releaseLock()}
  const port=createDrivePort({...d,rootId:destinationId,keyPrefix:"P03L_PORTABLE_RESTORE_",expectedRootName:"NyanzManager-PortableRestore-LIVE",filePrefix:"p03l-portable-restore-",fastGuard:true,reuseCreatedMeta:true});
  const destinationJournal=livePortableJournal_(d,port),result=service.restoreStep({destinationId,destinationJournal,emptyDestination:()=>d.drive.empty(destinationId),makeJournal:x=>livePortableJournal_(d,x),maxFiles:8,budgetMs:150000});
  if(!result.ok||!result.data?.complete)return result;
  const plan=service.openReadPort().plan,check=destinationJournal.readCurrent({metadataOnly:true});
  if(!check.ok)return check;
  if(d.hash(JSON.stringify(check.data.snapshot))!==plan.snapshotHash||d.hash(JSON.stringify(check.data.media))!==plan.mediaHash)return {ok:false,code:"RESTORE_MISMATCH"};
  const head=port.withLock(()=>port.readHead());
  if(head?.generation!==check.data.generation)return {ok:false,code:"STALE_GENERATION"};
  p.set("P03L_PORTABLE_RESTORE_RECEIPT",JSON.stringify({archiveId,sourceId,sourceHead:plan.head,snapshotHash:plan.snapshotHash,mediaHash:plan.mediaHash,destinationId,destinationHead:head}));
  return {...result,data:{...result.data,verified:true,sourceGeneration:plan.head.generation}};
 }catch(e){return {ok:false,code:["BUSY","UNSAFE_ROOT","NOT_READY","INTEGRITY_ERROR"].includes(e?.message)?e.message:"MAINTENANCE"}}
}
function stopNyanzPortableRestore(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzPortableRestore")ScriptApp.deleteTrigger(t)}
function tickNyanzPortableRestore(){
 const r=livePortableRestoreStep_(p03gLiveDeps_());if(r.data?.complete||!r.ok&&r.code!=="BUSY")stopNyanzPortableRestore();return livePortableLog_(r)
}
function startNyanzPortableRestore(){
 const r=livePortableRestoreStep_(p03gLiveDeps_(),{create:true});
 if((r.ok&&!r.data?.complete)||r.code==="BUSY"){if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="tickNyanzPortableRestore"))ScriptApp.newTrigger("tickNyanzPortableRestore").timeBased().everyMinutes(5).create()}
 return livePortableLog_(r)
}


// Record-graph release gate. These commands are owner-only and never accept
// web requests or modify the old backup job. The benchmark root is isolated.
const NYANZ_RECORD_RELEASE_="record-graph-v2";
// Profile only the isolated trial; never log args, data or credentials.
function liveRecordTrialProfile_(d){
 let active=null;
 const drive={...d.drive};
 for(const [name,fn] of Object.entries(d.drive)){
  if(typeof fn!=="function")continue;
  drive[name]=(...args)=>{const start=d.nowMs();try{return fn.apply(d.drive,args)}finally{if(active){const x=active[name]??{calls:0,ms:0};x.calls++;x.ms+=Math.max(0,d.nowMs()-start);active[name]=x}}};
 }
 return {deps:{...d,drive},begin(){active={}},end(){const result=active;active=null;return result}};
}
function liveRecordTrialSchema_(d,port){
 return port.withLock(()=>{const h=port.readHead(),raw=port.getBlob(h.manifest.key);if(d.hash(raw)!==h.manifest.sha256||d.byteSize(raw)!==h.manifest.bytes)throw Error("TRIAL_SCHEMA_MISMATCH");return JSON.parse(raw).schemaVersion});
}
function liveRecordTrialPort_(d,create){
 const p=d.properties,key="P03L_RECORD_TRIAL_V2_ROOT_ID",prefix="P03L_RECORD_TRIAL_V2_",name="NyanzManager-RecordTrialV2-LIVE";
 const root=livePortableFolder_(d,key,create,name);
 if(root===d.rootId)throw Error("UNSAFE_ROOT");
 if(!d.lock.tryLock(5000))throw Error("BUSY");
 try{
  if(p.get(prefix+"ENABLE")===null){
   if(!d.drive.empty(root)||p.get(prefix+"HEAD")!==null||p.get(prefix+"AUTH")!==null)throw Error("UNSAFE_ROOT");
   p.set(prefix+"ENABLE","LIVE_PRIVATE");
  }
  if(p.get(prefix+"ENABLE")!=="LIVE_PRIVATE")throw Error("UNSAFE_ROOT");
 }finally{d.lock.releaseLock()}
 return createDrivePort({...d,rootId:root,keyPrefix:prefix,expectedRootName:name,filePrefix:"p03l-record-trial-v2-",fastGuard:true,reuseCreatedMeta:true});
}
function liveRecordJournal_(d,backend,recordOriented=false){
 return createP03gJournal_({mode:"LIVE_PRIVATE",backend,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,compact:true,reuseParts:true,deferMedia:true,selectiveReads:true,recordOriented,...p03gCapacityProfile_(d.properties)});
}
function liveRecordTrialStep_(d,{create=false}={}){
 const p=d.properties,no=code=>({ok:false,code}),stateKey="P03L_RECORD_TRIAL_V2_STATE",checkpointKey="P03L_RECORD_TRIAL_V2_MIGRATION",release=NYANZ_RECORD_RELEASE_;
 if(d.mode!=="LIVE_PRIVATE"||p.get("P03L_INIT")!=="COMPLETE"||d.nativeOriginals!==true)return no("NOT_READY");
 const jobLock=LockService.getUserLock();if(!jobLock.tryLock(1000))return no("BUSY");
 try{
  const profiler=liveRecordTrialProfile_(d);d=profiler.deps;
  const port=liveRecordTrialPort_(d,create),j=liveRecordJournal_(d,port),token="t".repeat(43),t=Math.floor(d.nowMs()/1000);
  const store=s=>{p.set(stateKey,JSON.stringify(s));return {ok:true,code:s.phase==="done"?"TRIAL_COMPLETE":"TRIAL_PROGRESS",data:s}};
  let state=JSON.parse(p.get(stateKey)||"null");
  if(state&&state.release!==release)return no("TRIAL_RELEASE_MISMATCH");
  if(state?.phase==="done")return store(state);
  // The session exists ONLY in the isolated synthetic root/prefix. There is
  // no OAuth exchange, actual user profile or production credential.
  let existing=port.withLock(()=>port.readHead());
  port.withLock(()=>port.writeAuth({seq:0,challenges:[],members:[{userId:"fixture-admin",role:"admin",state:"active",displayName:"架空試験管理者"},{userId:"fixture-member",role:"member",state:"active",displayName:"架空試験利用者"}],sessions:[{tokenHash:d.hash(token),userId:"fixture-admin",last:t,expires:t+3600}]}));
  const server=recordOriented=>createP03gServer_({mode:"LIVE_PRIVATE",port,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,uuid:d.uuid,now:d.nowMs,authEnv:{hash:d.hash,equal:(a,b)=>a===b,derive:()=>"q".repeat(43),exchange:()=>{throw Error("TRIAL_ONLY")}},reuseParts:true,compact:true,deferMedia:true,cacheAuth:true,cacheHead:true,deltaViews:true,recordOriented,binaryTransfer:d.binaryTransfer,...p03gCapacityProfile_(p)});
  function send(s,action,payload={},extra={}){
   profiler.begin();const started=d.nowMs(),r=JSON.parse(s.handle(JSON.stringify({apiVersion:1,requestId:d.uuid(),action,auth:token,payload,...extra}))),io=profiler.end();
   if(!r.ok)throw Error("TRIAL_"+r.code);return {r,ms:d.nowMs()-started,io};
  }
  if(!state){
   if(existing===null){const r=server(false).initializeFixtures();if(!r.ok)return r}
   return store({release,phase:"baseline",measurements:{},schemas:{},profiles:{}});
  }
  // v1 initialized a compact schema-5 snapshot. Establish the intended
  // schema-7 baseline in a new isolated synthetic root before measuring.
  if(state.phase==="baseline"){
   const key="P03L_RECORD_TRIAL_V2_BASELINE_CHECKPOINT",started=d.nowMs(),r=j.repartitionStep({getCheckpoint:()=>JSON.parse(p.get(key)||"null"),setCheckpoint:x=>p.set(key,JSON.stringify(x)),clearCheckpoint:()=>p.remove(key),shouldYield:()=>d.nowMs()-started>=90000,maxWrites:8});
   if(!r.ok)return r;
   if(r.data.complete){if(liveRecordTrialSchema_(d,port)!==7)return no("TRIAL_SCHEMA_MISMATCH");state.phase="legacy"}
   return store(state);
  }
  if(state.phase==="migrate"){
   const getCheckpoint=()=>JSON.parse(p.get(checkpointKey)||"null");
   const r=j.recordMigrationStep({getCheckpoint,setCheckpoint:x=>p.set(checkpointKey,JSON.stringify(x)),shouldYield:(()=>{const start=d.nowMs();return ()=>d.nowMs()-start>=90000})(),maxWrites:10,maxVerify:14});
   if(!r.ok&&r.code!=="ALREADY_INITIALIZED")return r;
   if(r.code==="ALREADY_INITIALIZED"||r.data?.complete){
    const a=j.activateRecordGraph({getCheckpoint,rememberSource:h=>p.set("P03L_RECORD_TRIAL_V2_LEGACY_HEAD",JSON.stringify(h))});if(!a.ok)return a;state.phase="record";
   }
   state.progress=r.data??null;return store(state);
  }
  if(!["legacy","record"].includes(state.phase))return no("INTEGRITY_ERROR");
  // Measure each request independently from a cold request cache.
  const newer=state.phase==="record",schema=liveRecordTrialSchema_(d,port);
  if(schema!==(newer?8:7))return no("TRIAL_SCHEMA_MISMATCH");state.schemas[state.phase]=schema;
  const s=server(newer),view=send(s,"view.load",{includeDrafts:true,historyMode:"paged"});
  const visits=view.r.data.shared.domain.shards.visit,visit=visits.find(x=>x.id==="visit-a")??visits[0];
  if(!visit||!visit.hospitalId||!visit.cats?.length)return no("TRIAL_FIXTURE_MISSING");
  const fields={date:visit.date.value,hospitalId:visit.hospitalId,doctorKind:visit.doctor?.kind??"none",doctorName:visit.doctor?.nameSnapshot??"",cats:visit.cats.map(c=>({catId:c.catId,weightGrams:c.weightGrams,regularCheck:c.regularCheck??null,body:{value:c.body,attachments:c.attachments}})),commonBody:"架空の性能試験 "+state.phase};
  const detail=send(s,"record.get",{target:{type:"visit",id:visit.id}});
  const save=send(s,"record.update",{operationId:"trial-update-"+state.phase,target:{type:"visit",id:visit.id},expectedRevision:visit.revision,fields},{includeView:true,historyMode:"paged",deltaBase:view.r.data.generation});
  const op=send(s,"operation.status",{operationId:"trial-update-"+state.phase});
  if(op.r.data.result.data.id!==visit.id||save.r.data.revision!==visit.revision+1||newer&&!save.r.viewDelta)return no("TRIAL_RESULT_MISMATCH");
  state.measurements[state.phase]={viewMs:view.ms,detailMs:detail.ms,updateMs:save.ms,operationMs:op.ms};
  state.profiles[state.phase]={view:view.io,detail:detail.io,update:save.io,operation:op.io};
  state.phase=newer?"create":"migrate";
  // Keep the new-visit and attachment measurements in a separate invocation.
  if(newer)state.generation=save.r.viewDelta.generation;
  return store(state);
 }catch(e){return no(["BUSY","TRIAL_BUSY"].includes(e?.message)?"BUSY":/^TRIAL_[A-Z_]+$/.test(e?.message??"")?e.message:"TRIAL_FAILED")}finally{jobLock.releaseLock()}
}
// Real Drive measurement for a new record, including a native original. Run
// separately so a slow attachment cannot cause a partial trial to be repeated.
function liveRecordTrialFinish_(d){
 const p=d.properties,stateKey="P03L_RECORD_TRIAL_V2_STATE",no=code=>({ok:false,code});
 const jobLock=LockService.getUserLock();if(!jobLock.tryLock(1000))return no("BUSY");
 try{
  // Another invocation may have advanced the phase while acquiring the lock.
  const state=JSON.parse(p.get(stateKey)||"null");
  if(!state||state.release!==NYANZ_RECORD_RELEASE_)return no("NOT_READY");
  if(state.phase==="done")return {ok:true,code:"TRIAL_COMPLETE",data:state};
  if(!["create","attachment"].includes(state.phase))return no("BUSY");
  const profiler=liveRecordTrialProfile_(d);d=profiler.deps;
  const port=liveRecordTrialPort_(d,false),token="t".repeat(43),t=Math.floor(d.nowMs()/1000);
  port.withLock(()=>port.writeAuth({seq:0,challenges:[],members:[{userId:"fixture-admin",role:"admin",state:"active",displayName:"架空試験管理者"},{userId:"fixture-member",role:"member",state:"active",displayName:"架空試験利用者"}],sessions:[{tokenHash:d.hash(token),userId:"fixture-admin",last:t,expires:t+3600}]}));
  const s=createP03gServer_({mode:"LIVE_PRIVATE",port,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,uuid:d.uuid,now:d.nowMs,authEnv:{hash:d.hash,equal:(a,b)=>a===b,derive:()=>"q".repeat(43),exchange:()=>{throw Error("TRIAL_ONLY")}},reuseParts:true,compact:true,deferMedia:true,cacheAuth:true,cacheHead:true,deltaViews:true,recordOriented:true,binaryTransfer:d.binaryTransfer,...p03gCapacityProfile_(p)});
  function send(action,payload={},extra={}){
   profiler.begin();const started=d.nowMs(),r=JSON.parse(s.handle(JSON.stringify({apiVersion:1,requestId:d.uuid(),action,auth:token,payload,...extra}))),io=profiler.end();
   if(!r.ok)throw Error("TRIAL_"+r.code);return {r,ms:d.nowMs()-started,io};
  }
  const view=send("view.load",{includeDrafts:true,historyMode:"paged"}),v=view.r.data.shared.domain.shards.visit[0],fields={date:v.date.value,hospitalId:v.hospitalId,doctorKind:v.doctor?.kind??"none",doctorName:v.doctor?.nameSnapshot??"",cats:v.cats.map(c=>({catId:c.catId,weightGrams:c.weightGrams,regularCheck:c.regularCheck??null,body:"架空試験"})),commonBody:"架空試験"};
  if(state.phase==="create"){
   const z=send("record.create",{operationId:"trial-new-visit",type:"visit",fields},{includeView:true,historyMode:"paged",deltaBase:view.r.data.generation});
   if(!z.r.viewDelta||z.r.data.revision!==1)return no("TRIAL_RESULT_MISMATCH");
   state.measurements.record.createMs=z.ms;state.profiles.record.create=z.io;state.phase="attachment";p.set(stateKey,JSON.stringify(state));return {ok:true,code:"TRIAL_PROGRESS",data:state};
  }
  // A tiny valid JPEG-like fixture exercises actual native media and journal
  // reference publication, not upload time of a real user's large file.
  const bytes=Uint8Array.from([255,216,255,0,255,217]),upload=send("media.upload",{uploadId:"record-trial-image",name:"fixture.jpg",mime:"image/jpeg",size:bytes.length,sha256:d.hashBytes(bytes),base64:d.binaryTransfer.encode(bytes)});
  const media=upload.r.data,packet={value:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[{type:"text",text:"架空資料"}]}]}},attachments:[{id:"trial-use",attachmentId:media.id,placement:"standalone",displayMode:"card",previewSize:"medium",displayName:"fixture.jpg",rank:0}]};
  // Use the production rich codec's native attachment packet form.
  const note=send("record.create",{operationId:"trial-attachment-note",type:"note",fields:{title:"架空資料試験",scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:packet}},{includeView:true,historyMode:"paged",deltaBase:view.r.data.generation});
  const verified=send("media.readNative",{id:media.id});
  if(verified.r.data.sha256!==d.hashBytes(bytes))return no("TRIAL_RESULT_MISMATCH");
  state.measurements.record.uploadMs=upload.ms;state.measurements.record.attachmentSaveMs=note.ms;state.measurements.record.attachmentReadMs=verified.ms;
  state.profiles.record.upload=upload.io;state.profiles.record.attachmentSave=note.io;state.profiles.record.attachmentRead=verified.io;
  state.phase="done";state.performanceTargetMs=5000;
  state.regressions=Object.keys(state.measurements.legacy).filter(k=>state.measurements.record[k]>state.measurements.legacy[k]);
  state.meetsTarget=state.schemas.legacy===7&&state.schemas.record===8&&state.measurements.record.updateMs<=5000&&state.measurements.record.createMs<=5000&&state.regressions.length===0;
  state.functionalPassed=true;state.finishedAt=d.nowMs();
  p.set(stateKey,JSON.stringify(state));
  return {ok:true,code:"TRIAL_COMPLETE",data:state};
 }catch(e){return no(e?.message==="BUSY"?"BUSY":/^TRIAL_[A-Z_]+$/.test(e?.message??"")?e.message:"TRIAL_FAILED")}finally{jobLock.releaseLock()}
}
function stopNyanzRecordTrial(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzRecordTrial")ScriptApp.deleteTrigger(t)}
function tickNyanzRecordTrial(){
 const r=liveRecordTrialResume_(p03gLiveDeps_());
 if(r.code==="TRIAL_COMPLETE"||!r.ok&&r.code!=="BUSY")stopNyanzRecordTrial();console.log(JSON.stringify(r));return r;
}
function startNyanzRecordTrial(){
 const d=p03gLiveDeps_();
 const r=d.properties.get("P03L_RECORD_TRIAL_V2_ROOT_ID")?liveRecordTrialResume_(d):liveRecordTrialStep_(d,{create:true});
 if((r.ok&&r.code!=="TRIAL_COMPLETE"||r.code==="BUSY")&&!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="tickNyanzRecordTrial"))ScriptApp.newTrigger("tickNyanzRecordTrial").timeBased().everyMinutes(1).create();
 console.log(JSON.stringify(r));return r;
}
function showNyanzRecordTrial(){const r=JSON.parse(p03gLiveDeps_().properties.get("P03L_RECORD_TRIAL_V2_STATE")||"null");console.log(JSON.stringify(r));return r}

// The real migration is never started by the trial or HTTP API.
// Require the same verified portable archive generation AND disabled HTTP.
// A complete copy is not a demonstrated restore. Tie the restore receipt
// to the exact immutable source and the isolated destination HEAD.
function liveRestoreReceiptMatches_(d,{archiveId,sourceId,plan}){
 const p=d.properties;let r=null,h=null;
 try{r=JSON.parse(p.get("P03L_PORTABLE_RESTORE_RECEIPT")||"null");h=JSON.parse(p.get("P03L_PORTABLE_RESTORE_HEAD")||"null")}catch{return false}
 if(!r||!h||r.archiveId!==archiveId||r.sourceId!==sourceId||r.destinationId!==p.get("P03L_PORTABLE_RESTORE_ROOT_ID")||[archiveId,sourceId,d.rootId].includes(r.destinationId)||r.snapshotHash!==plan.snapshotHash||r.mediaHash!==plan.mediaHash)return false;
 if(JSON.stringify(r.sourceHead)!==JSON.stringify(plan.head)||JSON.stringify(r.destinationHead)!==JSON.stringify(h))return false;
 const folder=d.drive.folder(r.destinationId);
 return livePrivate_(folder,d.ownerEmail)&&folder.id===r.destinationId&&folder.name==="NyanzManager-PortableRestore-LIVE";
}
// Re-evaluate the persisted timings at the actual release gate. A partial
// or malformed state must never be treated as a successful performance test.
function liveRecordTrialPassed_(trial){
 if(trial?.release!==NYANZ_RECORD_RELEASE_||trial.phase!=="done"||trial.schemas?.legacy!==7||trial.schemas?.record!==8||trial.functionalPassed!==true||trial.meetsTarget!==true)return false;
 const legacy=trial.measurements?.legacy,record=trial.measurements?.record,valid=n=>Number.isFinite(n)&&n>=0;
 for(const k of ["viewMs","detailMs","updateMs","operationMs"])if(!valid(legacy?.[k])||!valid(record?.[k])||record[k]>legacy[k])return false;
 for(const k of ["createMs","uploadMs","attachmentSaveMs","attachmentReadMs"])if(!valid(record?.[k]))return false;
 return record.updateMs<=5000&&record.createMs<=5000;
}
function liveRecordMigration_(d,activate=false){
 const p=d.properties,no=code=>({ok:false,code}),key="P03L_RECORD_MIGRATION_CHECKPOINT",oldKey="P03L_RECORD_MIGRATION_OLD_HEAD";
 try{
  if(d.mode!=="LIVE_PRIVATE"||p.get("P03L_INIT")!=="COMPLETE"||p.get("P03L_HTTP_ENABLE")!=="0")return no("HTTP_MUST_BE_DISABLED");
  const trial=JSON.parse(p.get("P03L_RECORD_TRIAL_V2_STATE")||"null");
  if(!liveRecordTrialPassed_(trial))return no("TRIAL_NOT_PASSED");
  const {service,archiveId,sourceId}=livePortableService_(d,{restore:true});
  if(sourceId!==d.rootId)return no("BACKUP_SOURCE_CHANGED");
  const plan=service.openReadPort().plan,port=createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true});
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),current=port.withLock(()=>port.readHead()),old=JSON.parse(p.get(oldKey)||"null");
  if(!same(current,plan.head)&&!(activate&&same(old,plan.head)&&current.generation===plan.head.generation+1))return no("BACKUP_SOURCE_CHANGED");
  if(!liveRestoreReceiptMatches_(d,{archiveId,sourceId,plan}))return no("RESTORE_NOT_VERIFIED");
  // Verify the completed independent archive once per pinned immutable plan.
  // Never accept an old archive or another root merely because its generation matches.
  const receiptKey="P03L_RECORD_ARCHIVE_VERIFIED",receipt=JSON.stringify({release:NYANZ_RECORD_RELEASE_,archiveId,sourceId,head:plan.head,snapshotHash:plan.snapshotHash,mediaHash:plan.mediaHash});
  if(p.get(receiptKey)!==receipt){
   const backup=service.verify({makeJournal:port=>livePortableJournal_(d,port)});if(!backup.ok)return backup;
   if(backup.data.sourceGeneration!==plan.head.generation||backup.data.snapshotHash!==plan.snapshotHash||backup.data.mediaHash!==plan.mediaHash)return no("INTEGRITY_ERROR");
   p.set(receiptKey,receipt);
  }
  const start=d.nowMs();
  const backend={...port,withLock:fn=>port.withLock(()=>{
   if(p.get("P03L_HTTP_ENABLE")!=="0"||p.get("P03L_INIT")!=="COMPLETE")throw Error("DISABLED");
   const h=port.readHead(),old=JSON.parse(p.get(oldKey)||"null");
   if(!same(h,plan.head)&&!(activate&&same(old,plan.head)&&h.generation===old.generation+1))throw Error("BACKUP_SOURCE_CHANGED");
   return fn();
  })};
  const journal=liveRecordJournal_(d,backend),getCheckpoint=()=>JSON.parse(p.get(key)||"null");
  if(!activate)return journal.recordMigrationStep({getCheckpoint,setCheckpoint:r=>p.set(key,JSON.stringify(r)),shouldYield:()=>d.nowMs()-start>=90000,maxWrites:12,maxVerify:16});
  const r=journal.activateRecordGraph({getCheckpoint,rememberSource:h=>{const raw=JSON.stringify(h),old=p.get(oldKey);if(old!==null&&old!==raw)throw Error("SOURCE_MISMATCH");p.set(oldKey,raw)}});
  if(r.ok)p.set("P03L_RECORD_FORMAT","8");return r;
 }catch(e){return no(e?.message==="BUSY"?"BUSY":e?.message==="BACKUP_SOURCE_CHANGED"?"BACKUP_SOURCE_CHANGED":"MIGRATION_STOPPED")}
}
function stopNyanzRecordMigration(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzRecordMigration")ScriptApp.deleteTrigger(t)}
function tickNyanzRecordMigration(){const r=liveRecordMigration_(p03gLiveDeps_());if(r.data?.complete||!r.ok&&r.code!=="BUSY")stopNyanzRecordMigration();console.log(JSON.stringify(r));return r}
function startNyanzRecordMigration(){
 const r=liveRecordMigration_(p03gLiveDeps_());
 if((r.ok&&!r.data?.complete||r.code==="BUSY")&&!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="tickNyanzRecordMigration"))ScriptApp.newTrigger("tickNyanzRecordMigration").timeBased().everyMinutes(1).create();
 console.log(JSON.stringify(r));return r;
}
function activateNyanzRecordMigration(){const r=liveRecordMigration_(p03gLiveDeps_(),true);console.log(JSON.stringify(r));return r}

// Existing trial only: the outer UserLock in Step_/Finish_ serializes the
// isolated trial root. A local port lock avoids contention with live HTTP,
// notification and backup jobs. Never pass this port to production code.
function liveRecordTrialResume_(d){
 const p=d.properties,root=p.get("P03L_RECORD_TRIAL_V2_ROOT_ID");
 if(!root||root===d.rootId)return {ok:false,code:"UNSAFE_ROOT"};
 let held=false;
 const isolated={...d,lock:{tryLock(){if(held)return false;held=true;return true},releaseLock(){held=false}}};
 const phase=JSON.parse(p.get("P03L_RECORD_TRIAL_V2_STATE")||"null")?.phase;
 const r=["create","attachment"].includes(phase)?liveRecordTrialFinish_(isolated):liveRecordTrialStep_(isolated);
 return r.code==="TRIAL_BUSY"?{...r,code:"BUSY"}:r;
}
function resumeNyanzRecordTrial(){
 const r=liveRecordTrialResume_(p03gLiveDeps_());
 const keep=r.code==="BUSY"||r.ok&&r.code!=="TRIAL_COMPLETE";
 for(const t of ScriptApp.getProjectTriggers()){
  const name=t.getHandlerFunction();
  if(name==="tickNyanzRecordTrial"||(!keep&&name==="resumeNyanzRecordTrial"))ScriptApp.deleteTrigger(t);
 }
 if(keep&&!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="resumeNyanzRecordTrial"))
  ScriptApp.newTrigger("resumeNyanzRecordTrial").timeBased().everyMinutes(1).create();
 console.log(JSON.stringify(r));return r;
}


// One explicit owner action replaces the *incomplete job*, not its files.
// Freeze HTTP to pin the exact migration source. Never remove a valid backup,
// delete any original, change auth, or activate a new record schema here.
function liveFreshBackupPause_(d){
 const p=d.properties,no=code=>({ok:false,code});
 if(d.mode!=="LIVE_PRIVATE"||p.get("P03L_INIT")!=="COMPLETE"||!["0","LIVE_PRIVATE"].includes(p.get("P03L_HTTP_ENABLE")))return no("NOT_READY");
 try{return createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true}).withLock(()=>{
  const h=JSON.parse(p.get("P03L_HEAD")||"null");
  if(!h||!Number.isSafeInteger(h.generation)||!h.manifest)return no("NOT_READY");
  const saved=p.get("P03L_FRESH_BACKUP_SOURCE");
  if(saved!==null&&saved!==JSON.stringify(h))return no("BACKUP_SOURCE_CHANGED");
  p.set("P03L_FRESH_BACKUP_SOURCE",JSON.stringify(h));
  p.set("P03L_LEGACY_BACKUP_PAUSED","YES");
  p.set("P03L_HTTP_ENABLE","0");
  return {ok:true,code:"BACKUP_SOURCE_PINNED",data:{sourceGeneration:h.generation}};
 })}catch(e){return no(e?.message==="BUSY"?"BUSY":"BACKUP_SETUP_FAILED")}
}
function liveFreshBackupStep_(d,{create=false}={}){
 const p=d.properties,no=code=>({ok:false,code});
 if(p.get("P03L_LEGACY_BACKUP_PAUSED")!=="YES"||p.get("P03L_HTTP_ENABLE")!=="0")return no("HTTP_MUST_BE_DISABLED");
 const pinned=p.get("P03L_FRESH_BACKUP_SOURCE");
 if(!pinned||pinned!==p.get("P03L_HEAD"))return no("BACKUP_SOURCE_CHANGED");
 const r=livePortableCaptureStep_(d,{create});
 if(!r.ok||!r.data?.complete)return r;
 try{
  const {service,archiveId,sourceId}=livePortableService_(d,{restore:true}),plan=service.openReadPort().plan;
  if(sourceId!==d.rootId||JSON.stringify(plan.head)!==pinned||pinned!==p.get("P03L_HEAD"))return no("BACKUP_SOURCE_CHANGED");
  const verified=service.verify({makeJournal:port=>livePortableJournal_(d,port)});
  if(!verified.ok)return verified;
  if(verified.data.sourceGeneration!==plan.head.generation||verified.data.snapshotHash!==plan.snapshotHash||verified.data.mediaHash!==plan.mediaHash)return no("INTEGRITY_ERROR");
  p.set("P03L_RECORD_ARCHIVE_VERIFIED",JSON.stringify({release:NYANZ_RECORD_RELEASE_,archiveId,sourceId,head:plan.head,snapshotHash:plan.snapshotHash,mediaHash:plan.mediaHash}));
  return {ok:true,code:"FRESH_BACKUP_VERIFIED",data:{...r.data,originals:verified.data.originals,verified:true}};
 }catch(e){return no(e?.message==="BUSY"?"BUSY":"BACKUP_VERIFY_FAILED")}
}
function liveFreshBackupLog_(r){
 const x=r.data||{};console.log(JSON.stringify({ok:r.ok,code:r.code,complete:x.complete??false,verified:x.verified??false,progress:x.progress??null,total:x.total??null,originals:x.originals??null,sourceGeneration:x.sourceGeneration??null}));return r;
}
// Only aggregate counts and status leave the owner maintenance job.
// The archive identity, HEAD reference and account data remain private.
function liveFreshBackupStatus_(d){
 const p=d.properties,num=x=>Number.isSafeInteger(x)&&x>=0,read=k=>{try{return JSON.parse(p.get(k)||"null")}catch{return null}};
 const pinned=read("P03L_FRESH_BACKUP_SOURCE"),head=read("P03L_HEAD"),saved=read("P03L_FRESH_BACKUP_STATUS"),receipt=read("P03L_RECORD_ARCHIVE_VERIFIED");
 if(!pinned||!num(pinned.generation))return null;
 const sameSource=!!saved&&saved.sourceGeneration===pinned.generation&&saved.sourceHash===d.hash(JSON.stringify(pinned));
 const verified=!!receipt&&JSON.stringify(receipt.head)===JSON.stringify(pinned)&&receipt.sourceId===d.rootId&&typeof receipt.archiveId==="string"&&receipt.archiveId===p.get("P03L_PORTABLE_ROOT_ID")&&receipt.archiveId!==d.rootId&&/^[a-f0-9]{64}$/.test(receipt.snapshotHash??"")&&/^[a-f0-9]{64}$/.test(receipt.mediaHash??"");
 const checkpoint=read("P03L_PORTABLE_PROGRESS");
 const progress=sameSource&&num(saved.progress)?saved.progress:null,total=sameSource&&num(saved.total)&&progress!==null&&saved.total>=progress?saved.total:null;
 return {sourceGeneration:pinned.generation,current:JSON.stringify(head)===JSON.stringify(pinned),paused:p.get("P03L_LEGACY_BACKUP_PAUSED")==="YES",verified,progress,total,at:sameSource&&num(saved.at)?saved.at:null,code:verified?"FRESH_BACKUP_VERIFIED":sameSource&&typeof saved.code==="string"&&/^[A-Z_]{1,60}$/.test(saved.code)?saved.code:"NOT_CHECKED",checkpointPresent:!!checkpoint};
}
function liveFreshBackupRemember_(d,r){
 const p=d.properties,raw=p.get("P03L_FRESH_BACKUP_SOURCE");
 if(!raw)return;
 const h=JSON.parse(raw),sourceHash=d.hash(JSON.stringify(h)),old=liveFreshBackupStatus_(d),x=r.data??{},num=v=>Number.isSafeInteger(v)&&v>=0;
 const valid=num(x.progress)&&num(x.total)&&x.progress<=x.total&&x.sourceGeneration===h.generation;
 // BUSY or a temporary failure must not erase the last recorded counts.
 p.set("P03L_FRESH_BACKUP_STATUS",JSON.stringify({sourceGeneration:h.generation,sourceHash,at:d.nowMs(),code:r.code??"MAINTENANCE",progress:valid?x.progress:old?.progress??null,total:valid?x.total:old?.total??null}));
}
function showNyanzFreshBackup(){const r=liveFreshBackupStatus_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
function tickNyanzFreshBackup(){
 const d=p03gLiveDeps_(),r=liveFreshBackupStep_(d,{create:true});
 // Do not contend with or overwrite the checkpoint of another active run.
 if(r.code!=="BUSY")liveFreshBackupRemember_(d,r);
 if(r.code==="FRESH_BACKUP_VERIFIED"||!r.ok&&r.code!=="BUSY")for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzFreshBackup")ScriptApp.deleteTrigger(t);
 return liveFreshBackupLog_(r);
}
function startNyanzFreshBackup(){
 const d=p03gLiveDeps_(),p=liveFreshBackupPause_(d);if(!p.ok)return liveFreshBackupLog_(p);
 for(const t of ScriptApp.getProjectTriggers())if(["tickNyanzLiveBackup","tickNyanzPortableBackup"].includes(t.getHandlerFunction()))ScriptApp.deleteTrigger(t);
 // Install the retry before the first potentially long copy invocation.
 if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="tickNyanzFreshBackup"))ScriptApp.newTrigger("tickNyanzFreshBackup").timeBased().everyMinutes(1).create();
 return tickNyanzFreshBackup();
}
// The old copy is deliberately retained. This operation can be invoked if
// the owner chooses to postpone migration and return to normal service.
function resumeNyanzLegacyBackup(){
 const d=p03gLiveDeps_(),p=d.properties;
 for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzFreshBackup")ScriptApp.deleteTrigger(t);
 try{createDrivePort(d).withLock(()=>{p.remove("P03L_LEGACY_BACKUP_PAUSED");p.remove("P03L_FRESH_BACKUP_SOURCE")});const r=enableNyanzLive();if(!r.ok)return r;return installNyanzLiveMaintenance()}catch(e){return {ok:false,code:e?.message==="BUSY"?"BUSY":"MAINTENANCE"}}
}


// Owner-only, resumable derivative warmup. Never changes record HEAD or
// originals. Google Drive may not have generated a thumbnail for every file.
function liveThumbnailBatch_(d,port,journal,{reset=false,maxFiles=4,budgetMs=40000}={}){
 const p=d.properties,key="P03L_THUMBNAIL_WARMUP_STATUS",no=code=>({ok:false,code}),started=d.nowMs();
 const eligible=m=>m.mime.startsWith("image/")||m.mime==="application/pdf"||m.mime.startsWith("video/");
 const a=journal.readMediaCurrent("fixture-admin");if(!a.ok)return a;
 const b=journal.readMediaCurrent("fixture-member");if(!b.ok)return b;
 if(a.data.generation!==b.data.generation)return no("STALE_GENERATION");
 const generation=a.data.generation,all=new Map();
 for(const m of [...a.data.media,...b.data.media]){
  if(all.has(m.id)&&JSON.stringify(all.get(m.id))!==JSON.stringify(m))return no("INTEGRITY_ERROR");
  all.set(m.id,m);
 }
 const rows=[...all.values()].filter(eligible).sort((x,y)=>x.id.localeCompare(y.id)),catalogue=d.hash(JSON.stringify(rows.map(m=>[m.id,m.sha256])));
 let s=null;try{s=JSON.parse(p.get(key)||"null")}catch{}
 const valid=n=>Number.isSafeInteger(n)&&n>=0;
 if(reset||!s||s.catalogue!==catalogue||s.total!==rows.length||![s.checked,s.cached,s.native,s.unavailable].every(valid)||s.checked!==s.cached+s.native+s.unavailable||s.checked>s.total)
  s={generation,catalogue,total:rows.length,checked:0,cached:0,native:0,unavailable:0,excluded:all.size-rows.length,at:started};
 s.generation=generation;s.excluded=all.size-rows.length;
 const summary=()=>({generation:s.generation,total:s.total,checked:s.checked,cached:s.cached,native:s.native,unavailable:s.unavailable,excluded:s.excluded,complete:s.checked===s.total,at:s.at});
 const save=()=>{s.at=d.nowMs();p.set(key,JSON.stringify(s))};
 const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,"0")).join("");
 function checkCached(raw,m){
  if(raw===null)return false;const v=JSON.parse(raw);
  if(!liveExact_(v,["schema","originalId","originalSha","hex","sha256"])||v.schema!==1||v.originalId!==m.id||v.originalSha!==m.sha256||typeof v.hex!=="string"||v.hex.length<12||v.hex.length>98304||v.hex.length%2||!/^ffd8ff[0-9a-f]+$/.test(v.hex)||d.hash(v.hex)!==v.sha256)throw Error("INTEGRITY_ERROR");
  const bytes=Uint8Array.from(v.hex.match(/../g),x=>parseInt(x,16));if(p03gDetectMedia_(bytes)?.mime!=="image/jpeg")throw Error("INTEGRITY_ERROR");
  return true;
 }
 try{
  save();if(reset)p.remove("P03L_THUMBNAIL_WARMUP_RESCAN");
  for(let count=0;s.checked<rows.length&&count<maxFiles&&(count===0||d.nowMs()-started<budgetMs);count++){
   const m=rows[s.checked],name=d.hash(JSON.stringify([m.id,m.sha256]));
   const cached=port.withLock(()=>{if(port.readHead().generation!==generation)throw Error("STALE_GENERATION");return checkCached(port.readDerived(name),m)});
   let outcome;
   if(cached)outcome="cached";
   else{
    const z=journal.readOriginalThumbnail(m.id,generation);
    if(!z.ok){if(z.code!=="THUMBNAIL_NOT_FOUND")return z;outcome="unavailable"}
    else if(z.data.mime==="image/jpeg"&&z.data.bytes.length<=48*1024){
     const bytes=hex(z.data.bytes),value=JSON.stringify({schema:1,originalId:m.id,originalSha:m.sha256,hex:bytes,sha256:d.hash(bytes)});
     port.withLock(()=>{if(port.readHead().generation!==generation)throw Error("STALE_GENERATION");checkCached(port.writeDerived(name,value),m)});
     outcome="cached";
    }else outcome="native";
   }
   s[outcome]++;s.checked++;save();
  }
  return {ok:true,code:s.checked===s.total?"THUMBNAIL_CHECK_COMPLETE":"THUMBNAIL_CHECK_PROGRESS",data:summary()};
 }catch(e){return {ok:false,code:["BUSY","STALE_GENERATION","INTEGRITY_ERROR"].includes(e?.message)?e.message:"THUMBNAIL_CHECK_FAILED",data:summary()}}
}
function liveThumbnailWarmup_(d,{reset=false}={}){
 const p=d.properties;
 if(d.mode!=="LIVE_PRIVATE"||p.get("P03L_INIT")!=="COMPLETE"||p.get("P03L_HTTP_ENABLE")!=="LIVE_PRIVATE"||d.nativeOriginals!==true)return {ok:false,code:"NOT_READY"};
 if(reset)p.set("P03L_THUMBNAIL_WARMUP_RESCAN","YES");
 const lock=LockService.getUserLock();if(!lock.tryLock(1000))return {ok:false,code:"BUSY"};
 try{const port=createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true});return liveThumbnailBatch_(d,port,liveRecordJournal_(d,port),{reset:p.get("P03L_THUMBNAIL_WARMUP_RESCAN")==="YES"})}
 finally{lock.releaseLock()}
}
function stopNyanzThumbnailWarmup(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzThumbnailWarmup")ScriptApp.deleteTrigger(t)}
function tickNyanzThumbnailWarmup(){
 const d=p03gLiveDeps_(),r=liveThumbnailWarmup_(d);
 if((r.data?.complete&&d.properties.get("P03L_THUMBNAIL_WARMUP_RESCAN")!=="YES")||!r.ok&&!["BUSY","STALE_GENERATION"].includes(r.code))stopNyanzThumbnailWarmup();
 console.log(JSON.stringify(r));return r;
}
function startNyanzThumbnailWarmup(){
 const r=liveThumbnailWarmup_(p03gLiveDeps_(),{reset:true});
 if((r.ok&&!r.data?.complete||["BUSY","STALE_GENERATION"].includes(r.code))&&!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="tickNyanzThumbnailWarmup"))ScriptApp.newTrigger("tickNyanzThumbnailWarmup").timeBased().everyMinutes(5).create();
 console.log(JSON.stringify(r));return r;
}
function liveThumbnailStatus_(d){
 const p=d.properties,num=n=>Number.isSafeInteger(n)&&n>=0;
 let s=null,h=null;try{s=JSON.parse(p.get("P03L_THUMBNAIL_WARMUP_STATUS")||"null");h=JSON.parse(p.get("P03L_HEAD")||"null")}catch{}
 if(!s||![s.generation,s.total,s.checked,s.cached,s.native,s.unavailable,s.excluded,s.at].every(num)||s.checked!==s.cached+s.native+s.unavailable||s.checked>s.total)return null;
 return {generation:s.generation,total:s.total,checked:s.checked,cached:s.cached,native:s.native,unavailable:s.unavailable,excluded:s.excluded,at:s.at,complete:s.checked===s.total,current:h?.generation===s.generation};
}
function showNyanzThumbnailWarmup(){const s=liveThumbnailStatus_(p03gLiveDeps_());console.log(JSON.stringify(s));return s}


// One read-only owner report. No emails, IDs, token, record bodies or hashes
// appear in the result. This is a status snapshot, not authorization to migrate.
function liveReleaseStatus_(d){
 const p=d.properties,read=k=>{try{return JSON.parse(p.get(k)||"null")}catch{return null}},num=x=>Number.isSafeInteger(x)&&x>=0?x:null;
 const head=read("P03L_HEAD"),trial=read("P03L_RECORD_TRIAL_V2_STATE"),checkpoint=read("P03L_RECORD_MIGRATION_CHECKPOINT");
 let schema=null,schemaCode="NOT_READY",restoreVerified=false,restoreCode="NOT_READY";
 if(head&&d.mode==="LIVE_PRIVATE"&&p.get("P03L_INIT")==="COMPLETE"){
  try{const port=createDrivePort({...d,fastGuard:true,reuseCreatedMeta:true});schema=liveRecordTrialSchema_(d,port);schemaCode="OK"}catch(e){schemaCode=e?.message==="BUSY"?"BUSY":"SCHEMA_UNCONFIRMED"}
 }
 const fresh=liveFreshBackupStatus_(d),receipt=read("P03L_PORTABLE_RESTORE_RECEIPT"),source=read("P03L_FRESH_BACKUP_SOURCE"),archive=read("P03L_RECORD_ARCHIVE_VERIFIED");
 if(receipt&&source&&archive&&p.get("P03L_PORTABLE_ROOT_ID")===archive.archiveId&&JSON.stringify(archive.head)===JSON.stringify(source)){
  try{restoreVerified=liveRestoreReceiptMatches_(d,{archiveId:archive.archiveId,sourceId:archive.sourceId,plan:{head:source,snapshotHash:archive.snapshotHash,mediaHash:archive.mediaHash}});restoreCode=restoreVerified?"OK":"RESTORE_NOT_VERIFIED"}catch{restoreCode="RESTORE_UNCONFIRMED"}
 }
 const trialPassed=liveRecordTrialPassed_(trial);
 const metrics={};for(const phase of ["legacy","record"]){const v=trial?.measurements?.[phase];if(v)metrics[phase]=Object.fromEntries(["viewMs","detailMs","updateMs","operationMs","createMs","uploadMs","attachmentSaveMs","attachmentReadMs"].filter(k=>num(v[k])!==null).map(k=>[k,v[k]]))}
 const profiles={};
 for(const phase of ["legacy","record"]){
  const src=trial?.profiles?.[phase];if(!src)continue;
  const operations={};for(const op of ["view","detail","update","operation","create","upload","attachmentSave","attachmentRead"]){
   if(!src[op])continue;const timings={};
   // Only documented adapter method names and numeric counters are exported.
   for(const method of ["folder","empty","file","readText","createJson","readBinary","createBinary","renameBinary","filesByName","copyFile","readThumbnail","thumbnail"]){
    const v=src[op][method];if(v&&num(v.calls)!==null&&num(v.ms)!==null)timings[method]={calls:v.calls,ms:v.ms};
   }
   operations[op]=timings;
  }profiles[phase]=operations;
 }
 const regressions=["viewMs","detailMs","updateMs","operationMs"].filter(k=>num(metrics.legacy?.[k])!==null&&num(metrics.record?.[k])!==null&&metrics.record[k]>metrics.legacy[k]);
 const http=p.get("P03L_HTTP_ENABLE")==="LIVE_PRIVATE"?"enabled":p.get("P03L_HTTP_ENABLE")==="0"?"disabled":"unknown";
 return {http,storage:{generation:num(head?.generation),schema,schemaCode,recordFormat:p.get("P03L_RECORD_FORMAT")==="8"?8:null},fresh,restore:{verified:restoreVerified,code:restoreCode},trial:{phase:["baseline","legacy","migrate","record","create","attachment","done"].includes(trial?.phase)?trial.phase:null,passed:trialPassed,functionalPassed:trial?.functionalPassed===true,schemas:{legacy:num(trial?.schemas?.legacy),record:num(trial?.schemas?.record)},metrics,profiles,regressions},migration:{checkpointPresent:!!checkpoint},thumbnails:liveThumbnailStatus_(d),readyToPrepareMigration:http==="disabled"&&schema===7&&fresh?.verified===true&&fresh.current===true&&restoreVerified&&trialPassed};
}
function showNyanzReleaseStatus(){const r=liveReleaseStatus_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
