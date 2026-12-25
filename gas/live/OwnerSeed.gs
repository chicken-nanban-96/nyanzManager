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
  const before=d.nowMs(),previous=result;
  result=step(d);count++;longest=Math.max(longest,d.nowMs()-before);
  if(!result?.ok||result.data?.complete===true)break;
  if(!Number.isSafeInteger(result.data?.progress)||!Number.isSafeInteger(result.data?.total)||result.data.progress<0||result.data.progress>result.data.total)break;
  if(previous&&(previous.data.sourceGeneration!==result.data.sourceGeneration||result.data.progress<=previous.data.progress))break;
 }
 return {...(result||{ok:false,code:"MAINTENANCE"}),batchSteps:count,elapsedMs:d.nowMs()-started};
}
function tickNyanzLiveBackup(){
 const d=p03gLiveDeps_(),p=d.properties;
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
  const names=ScriptApp.getProjectTriggers().map(x=>x.getHandlerFunction());
  if(!names.includes("tickNyanzLiveBackup"))ScriptApp.newTrigger("tickNyanzLiveBackup").timeBased().everyMinutes(5).create();
  if(!names.includes("runP03gNotifications"))ScriptApp.newTrigger("runP03gNotifications").timeBased().everyMinutes(15).create();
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
