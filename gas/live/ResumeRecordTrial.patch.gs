
// Existing trial only: the outer UserLock in Step_/Finish_ serializes the
// isolated trial root. A local port lock avoids contention with live HTTP,
// notification and backup jobs. Never pass this port to production code.
function liveRecordTrialResume_(d){
 const p=d.properties,root=p.get("P03L_RECORD_TRIAL_ROOT_ID");
 if(!root||root===d.rootId)return {ok:false,code:"UNSAFE_ROOT"};
 let held=false;
 const isolated={...d,lock:{tryLock(){if(held)return false;held=true;return true},releaseLock(){held=false}}};
 const phase=JSON.parse(p.get("P03L_RECORD_TRIAL_STATE")||"null")?.phase;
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
