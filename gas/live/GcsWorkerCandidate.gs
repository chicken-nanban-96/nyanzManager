// The only automatic continuation installed is a temporary one-shot trigger.
// It cannot switch the application to GCS, delete Drive data, or enable billing.
const NYANZ_GCS_WORKER_PROP_="P03L_GCS_WORKER_STATE";
const NYANZ_GCS_WORKER_HANDLER_="tickNyanzGcsMigrationCandidate";
function nfGcsWorkerState_(d){
 const raw=d.properties.get(NYANZ_GCS_WORKER_PROP_);
 return nyanzGcsWorker_.trim(raw?JSON.parse(raw):null,d.nowMs())
}
function nfGcsWorkerSave_(d,state){
 const raw=JSON.stringify(state);nfAssert_(d.byteSize(raw)<8000,"GCS_WORKER_STATE");d.properties.set(NYANZ_GCS_WORKER_PROP_,raw)
}
function nfGcsWorkerSchedule_(delay=null,script=ScriptApp){
 // Only the migration trigger is touched. Existing backup and reminder
 // triggers are intentionally not inspected or rewritten.
 const list=script.getProjectTriggers().filter(t=>t.getHandlerFunction()===NYANZ_GCS_WORKER_HANDLER_);
 if(delay!==null){
  nfAssert_(Number.isSafeInteger(delay)&&delay>=60000,"GCS_WORKER_STATE");
  // Create first: if creation fails, preserve any previous watchdog.
  script.newTrigger(NYANZ_GCS_WORKER_HANDLER_).timeBased().after(delay).create()
 }
 for(const t of list)script.deleteTrigger(t)
}
function nfGcsWorkerTick_(d){
 let s=nfGcsWorkerState_(d);
 if(s.phase!=="running"){nfGcsWorkerSchedule_();return nfOk_({phase:s.phase,last:s.last})}
 if(d.properties.get("P03L_GCS_MIGRATION_APPROVED")!=="YES"||d.properties.get("P03L_GCS_CUTOVER_STATE")!==null||d.properties.get("P03L_GCS_STORAGE_MODE")==="GCS"){
  s={...s,phase:"paused",last:{at:d.nowMs(),code:"GCS_APPROVAL_REQUIRED",complete:false}};nfGcsWorkerSave_(d,s);nfGcsWorkerSchedule_();return nfNo_("GCS_APPROVAL_REQUIRED")
 }
 const gate=nyanzGcsWorker_.reserveRun(s,d.nowMs());
 if(!gate.allowed){nfGcsWorkerSchedule_(gate.delay);return nfOk_({phase:"running",code:"GCS_DAILY_BUDGET",nextAt:d.nowMs()+gate.delay,last:s.last})}
 // A successor is scheduled before the first remote byte. If Apps Script
 // kills the execution, the durable cursor and full runtime reservation
 // remain; the next invocation can resume without repeating verified files.
 nfGcsWorkerSave_(d,gate.state);
 nfGcsWorkerSchedule_(Math.max(nyanzGcsWorker_.HARD+60000,nyanzGcsWorker_.INTERVAL));
 let result;
 try{result=nyanzGcsWorker_.runBatch({step:()=>nfGcsStepCandidate_(d),now:d.nowMs,refresh:()=>nfGcsPrepareCandidate_(d)})}
 catch(e){const c=e?.message;result=nfNo_(typeof c==="string"&&/^[A-Z_]{3,60}$/.test(c)?c:"MAINTENANCE")}
 const done=nyanzGcsWorker_.settleRun(gate.state,gate.run,d.nowMs(),result);
 nfGcsWorkerSave_(d,done);
 if(done.phase==="running"){
  const delay=done.retries?Math.max(nyanzGcsWorker_.INTERVAL,done.retries*15*60000):nyanzGcsWorker_.INTERVAL;
  nfGcsWorkerSchedule_(delay)
 }else nfGcsWorkerSchedule_();
 // Only counts and fixed error codes; never session URL, original ID or name.
 return {ok:result.ok,code:result.code,data:{phase:done.phase,steps:result.steps??0,last:done.last}}
}
function startNyanzGcsMigrationCandidate(){return nfOwner_(d=>{
 const plan=nfGcsPrepareCandidate_(d),s=nfGcsWorkerState_(d);
 if(!plan.ok)return plan;
 if(plan.data.complete){nfGcsWorkerSave_(d,{...s,phase:"ready",retries:0});nfGcsWorkerSchedule_();return nfOk_({phase:"ready",count:plan.data.count})}
 nfGcsWorkerSave_(d,{...s,phase:"running",retries:0});
 return nfGcsWorkerTick_(d)
})}
function tickNyanzGcsMigrationCandidate(){return nfOwner_(nfGcsWorkerTick_)}
function pauseNyanzGcsMigrationCandidate(){return nfOwner_(d=>{
 const s=nfGcsWorkerState_(d);nfGcsWorkerSave_(d,{...s,phase:"paused"});nfGcsWorkerSchedule_();return nfOk_({phase:"paused",last:s.last})
})}
function showNyanzGcsMigrationCandidate(){return nfOwner_(d=>{
 const s=nfGcsWorkerState_(d);return nfOk_({phase:s.phase,last:s.last,runtimeReservedMs:s.runs.reduce((n,r)=>n+r.ms,0),runtimeBudgetMs:nyanzGcsWorker_.DAY_BUDGET})
})}
