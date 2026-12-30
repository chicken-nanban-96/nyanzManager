// Backup controller for the existing authorized API. No HTTP entry point.
// control() is called by the gateway under the state lock; tick() owns a
// separate worker lock and acquires the state lock only for state transitions.
const ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code}),int=x=>Number.isSafeInteger(x)&&x>=0,copy=x=>JSON.parse(JSON.stringify(x)),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const schedules={off:0,daily:1,weekly:7,monthly:30};
function createLogicalBackupController({archive,sourceJournal,sourcePort,readState,writeState,withStateLock,withWorkerLock,uuid,packSelection=selection=>({selection:copy(selection)}),readSelection=plan=>plan.selection,now=()=>Date.now()}){
 const initial=()=>({schedule:"weekly",requestedAt:null,lastStep:null,lastCompleteAt:null,lastCompleteGeneration:null,lastCheckedAt:null,history:[],active:null,next:0,restorePlan:null});
 const state=()=>{const s=readState()??initial();if(!Object.hasOwn(schedules,s.schedule)||!int(s.next)||!Array.isArray(s.history)||s.history.length>12)throw Error("INTEGRITY_ERROR");return copy(s)};
 const save=s=>writeState(copy(s)),status=s=>({configured:true,manualImmediate:true,restartRequested:s.restartRequested===true,schedule:s.schedule,requestedAt:s.requestedAt,lastStep:s.lastStep,lastCompleteAt:s.lastCompleteAt,lastCompleteGeneration:s.lastCompleteGeneration,lastCheckedAt:s.lastCheckedAt,active:s.active?{phase:s.active.phase,offset:s.active.offset,paused:s.active.paused,generation:s.active.generation}:null,history:s.history.map(({run,...v})=>v)});
 const current=s=>s.history.at(-1)??null;
 const report=(r,extra={})=>r.ok?ok({...r.data,...extra}):r;
 function control(action,p={}){
  try{const s=state(),last=current(s);
   if(action==="status")return ok(status(s));
   if(action==="request"){
    if(p.fresh===true&&s.active){s.restartRequested=true;s.requestedAt=now()}
    else if(s.requestedAt===null)s.requestedAt=now();
    if(s.active)s.active.paused=false;save(s);return ok(status(s))
   }
   if(action==="schedule"){if(!Object.hasOwn(schedules,p.schedule))return no("VALIDATION_ERROR");s.schedule=p.schedule;save(s);return ok(status(s))}
   if(action==="purgeGuard"){
    if(s.active?.paused)return no("BACKUP_PAUSED");
    if(s.active||s.requestedAt!==null)return no("BACKUP_IN_PROGRESS");
    if(!last)return no("BACKUP_REQUIRED");
    if(s.lastCompleteGeneration!==last.backupGeneration||!int(last.sourceGeneration)||!int(last.originals))return no("BACKUP_INVALID");
    // The preview must not perform remote archive IO. Apply rechecks the
    // actual snapshot and final seal, under the existing state lock.
    if(p.preview===true)return ok({});
    const v=archive.verifyReady(last.run,{summaryOnly:true});
    if(!v.ok)return no(v.code==="BUSY"?"BUSY":["INTEGRITY_ERROR","SOURCE_MISMATCH","BACKUP_NOT_VERIFIED","NOT_READY"].includes(v.code)?"BACKUP_INVALID":"BACKUP_CHECK_FAILED");
    return v.data?.sourceGeneration===last.sourceGeneration&&v.data?.originals===last.originals?ok({}):no("BACKUP_INVALID")
   }
   if(action==="auditStatus")return ok(null);
   // A pending restore stays pinned even when newer backups roll the display history forward.
   if(action==="restorePlan"&&s.restorePlan){const plan=s.restorePlan;if(plan.backupGeneration!==p.generation||!same(readSelection(plan),p.selection))return no("RESTORE_PLAN_EXISTS");return report(archive.restorePreview(plan.run,p.selection),{backupGeneration:plan.backupGeneration,requestedAt:plan.requestedAt})}
   if(!last)return no("BACKUP_REQUIRED");
   if(p.generation!==undefined&&p.generation!==null&&p.generation!==last.backupGeneration)return no("STALE_GENERATION");
   const g=last.backupGeneration,run=last.run;
   if(action==="exportManifest")return report(archive.exportManifest(run),{backupGeneration:g});
   if(action==="exportSnapshot")return report(archive.exportSnapshot(run,p.offset),{generation:g});
   if(action==="exportOriginal")return report(archive.exportOriginal(run,p.id,p.offset),{generation:g});
   if(action==="restoreList")return report(archive.catalogue(run,p.offset,p.limit),{backupGeneration:g});
   if(action==="restorePreview"||action==="restorePlan"){
    const preview=archive.restorePreview(run,p.selection);if(!preview.ok)return preview;
    if(action==="restorePreview")return report(preview,{backupGeneration:g});
    s.restorePlan={backupGeneration:g,run,...packSelection(p.selection),requestedAt:now()};save(s);return report(preview,{backupGeneration:g,requestedAt:s.restorePlan.requestedAt})
   }
   return no("VALIDATION_ERROR")
  }catch{return no("MAINTENANCE")}
 }
 function tick({manual=false}={}){
  try{return withWorkerLock(()=>{
   const plan=withStateLock(()=>{
    const s=state(),days=schedules[s.schedule],due=s.requestedAt!==null||days&&(s.lastCheckedAt===null||now()-s.lastCheckedAt>=days*86400000);
    if(!s.active&&!due&&!s.restartRequested)return null;
    let fresh=false;
    if(!s.active||s.restartRequested===true){const run=uuid();if(typeof run!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(run))throw Error("INVALID_CONFIG");s.active={run,generation:s.next++,phase:"capture",offset:0,paused:false};delete s.restartRequested;fresh=true;save(s)}
    if(s.active.paused)return null;return {...copy(s.active),fresh}
   });if(!plan)return {ok:true,code:"NOT_DUE"};
   const at=now();let r;
   try{r=plan.phase==="capture"?archive.captureStep({run:plan.run,sourceJournal,sourcePort,maxFiles:manual?(plan.fresh?0:1):2,offset:plan.offset}):archive.verifyStep(plan.run,plan.offset,2,{sequential:true})}catch{r=no("MAINTENANCE")}
   // Independent final archive verification may read many files. Never hold the application state lock for it.
   if(r.ok&&r.data?.complete&&plan.phase==="verify"){try{const v=archive.verifyReady(plan.run);if(!v.ok)r=v}catch{r=no("MAINTENANCE")}}
   return withStateLock(()=>{
    const s=state();if(!s.active||s.active.run!==plan.run)return no("STALE_GENERATION");
    const x=r.data??{},complete=r.ok&&x.complete&&plan.phase==="verify";
    const prev=s.lastStep,matching=prev?.backupGeneration===plan.generation&&prev?.phase===plan.phase;
    s.lastStep={at,code:r.ok?"OK":r.code,phase:plan.phase,complete:!!complete,progress:x.progress??(matching?prev.progress:null),total:x.total??(matching?prev.total:null),sourceGeneration:x.sourceGeneration??(matching?prev.sourceGeneration:null),backupGeneration:plan.generation,reason:x.reason??null,fileProgress:x.fileProgress??null,fileBytes:x.fileBytes??null};
    if(!r.ok){
     if(r.code==="BUSY"&&plan.phase==="capture"&&int(x.progress)&&int(x.total)&&x.progress>=plan.offset&&x.progress<=x.total)s.active.offset=x.progress;
     if(r.code!=="BUSY")s.active.paused=true;
     save(s);return r
    }
    if(plan.phase==="capture"){s.active.offset=x.progress;if(x.complete){s.active.phase="verify";s.active.offset=0}}
    else if(plan.phase==="verify"){s.active.offset=x.progress;if(complete){
     s.history.push({at:now(),backupGeneration:plan.generation,sourceGeneration:x.sourceGeneration,originals:x.total,run:plan.run});s.history=s.history.slice(-12);s.lastCompleteAt=now();s.lastCheckedAt=now();s.lastCompleteGeneration=plan.generation;s.active=null;if(s.requestedAt!==null&&s.requestedAt<=at&&!s.restartRequested)s.requestedAt=null;
    }}
    save(s);return ok({...x,complete:!!complete})
   })
  })}catch(e){return no(e?.message==="BUSY"?"BUSY":"MAINTENANCE")}
 }
 // Owner may abandon a failed attempt without deleting files. A subsequent
 // run gets a new ID; prior verified history and original dedup are retained.
 function abandon(){return withWorkerLock(()=>withStateLock(()=>{const s=state();if(!s.active?.paused)return no("NOT_PAUSED");s.active=null;s.requestedAt=null;delete s.restartRequested;s.lastCheckedAt=now();save(s);return ok(status(s))}))}
 return {control,tick,abandon}
}
export {createLogicalBackupController};
