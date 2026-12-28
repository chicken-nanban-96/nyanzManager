// Final cutover is explicitly owner-only and requires actual-environment
// acceptance in addition to the migration proof. It never reopens HTTP.
function nfGcsCutoverRows_(store,plan){
 const ids=plan.entries.map(e=>"gcs-proof-"+e.key),out=[];
 for(let i=0;i<ids.length;i+=100)for(const r of store.getMany(ids.slice(i,i+100))){nfAssert_(r?.value?.kind==="gcsProof","GCS_UNVERIFIED");out.push(r.value)}
 return out
}
function nfGcsCutoverReceipt_(store){return store.get("gcs-cutover-receipt")?.value??null}
function nfGcsResumeGuard_(d){
 if(d.properties.get("P03L_GCS_CUTOVER_STATE")===null)return;
 nfAssert_(nfGcsStorageEnabled_(d)&&d.properties.get("P03L_GCS_CUTOVER_STATE")==="COMPLETE","GCS_CUTOVER_INCOMPLETE");
 const r=nfGcsCutoverReceipt_(nfStore_(d,nfState_(d)));nfAssert_(r?.kind==="gcsCutoverReceipt"&&nfSame_(r.config,nfGcsRequireApproved_(d)),"GCS_CUTOVER_INCOMPLETE")
}
function nfGcsApplyCutoverCandidate_(d){
 return nfLock_(d.lock,()=>{
  const p=d.properties,cfg=nfGcsRequireApproved_(d);
  nfAssert_(nfRoute_(d)&&p.get("P03L_GCS_REAL_TESTS_VERIFIED")==="YES"&&p.get("P03L_GCS_CUTOVER_APPROVED")==="YES","GCS_CUTOVER_APPROVAL_REQUIRED");
  nfAssert_(p.get("P03L_HTTP_ENABLE")==="0","GCS_FREEZE_REQUIRED");
  const backup=nfBackupState_(p),recovery=nfRecoveryState_(d);
  nfAssert_(!backup.active&&!backup.restorePlan&&recovery?.phase!=="restore","GCS_BACKUP_BUSY");
  const store=nfStore_(d,nfState_(d)),planDoc=store.get("gcs-migration-plan")?.value;
  nfAssert_(planDoc?.kind==="gcsMigrationPlan"&&planDoc.cursor===planDoc.plan.count&&nfSame_(planDoc.config,cfg),"GCS_NOT_READY");
  const plan=planDoc.plan,existing=nfGcsCutoverReceipt_(store),docs=store.query({kinds:["head","media"]}),head=docs.find(x=>x.id==="head"),rows=docs.filter(x=>x.value.kind==="media");
  const planHash=d.hash(JSON.stringify(plan.entries));
  const receiptMatches=r=>r?.kind==="gcsCutoverReceipt"&&r.planHash===planHash&&nfSame_(r.config,cfg)&&r.count===plan.count;
  function verifyCommitted(r){
   nfAssert_(receiptMatches(r)&&head?.value?.generation===r.generation&&head.value.mediaCount===plan.count&&head.value.mediaBytes===plan.bytes&&rows.length===plan.count,"GCS_CUTOVER_MISMATCH");
   const byId=new Map(rows.map(x=>[x.value.value.id,x.value.value]));
   for(const e of plan.entries){const m=byId.get(e.id);nfAssert_(m?.raw?.key===e.key&&m.raw.bytes===e.size&&m.raw.sha256===e.sha256&&m.size===e.size&&m.sha256===e.sha256,"GCS_CUTOVER_MISMATCH")}
  }
  if(existing)verifyCommitted(existing);
  else{
   nfAssert_(!nfGcsStorageEnabled_(d),"GCS_CUTOVER_MISMATCH");
   // No active, uncommitted staged upload is allowed during a storage switch.
   const stage=store.get("stage-head")?.value;
   if(stage){
    nfAssert_(stage.kind==="stageHead"&&typeof stage.raw==="string","GCS_STAGE_INTEGRITY");
    const entries=JSON.parse(stage.raw).entries;nfAssert_(Array.isArray(entries),"GCS_STAGE_INTEGRITY");
    for(const x of entries)nfAssert_(store.get("m-"+x.id)||Number.isSafeInteger(x.touched)&&d.nowMs()-x.touched>=3600000,"GCS_STAGE_BUSY");
   }
   for(const x of store.query({kinds:["largeUpload"]})){
    const v=x.value;nfAssert_(v.adopted||store.get("m-"+v.mediaId)||Number.isSafeInteger(v.touched)&&d.nowMs()-v.touched>=3600000,"GCS_STAGE_BUSY")
   }
   const current=nyanzGcsMigration_.inventory(head,rows,d.hash);
   nfAssert_(nfSame_(current.entries,plan.entries)&&current.bytes===plan.bytes&&current.count===plan.count,"GCS_PLAN_CHANGED");
   const proofs=nfGcsCutoverRows_(store,plan),changes=nyanzGcsMigration_.cutoverChanges(head,rows,proofs,d.hash);
   // Confirm that each independently SHA-verified immutable generation still
   // exists at the configured destination before any database reference changes.
   const gcs=nfGcsCandidatePort_(d,cfg);
   for(const proof of proofs){
    const e=proof.entry,o=gcs.completed({key:e.key,size:e.size,mime:e.mime,sha256:e.sha256});
    nfAssert_(o&&nfSame_(o,proof.state.object),"GCS_OBJECT_CHANGED")
   }
   const receipt={kind:"gcsCutoverReceipt",config:cfg,planHash,count:plan.count,generation:head.value.generation+1};
   nfAssert_(changes.length+1<=450,"SIZE_LIMIT");
   // Script Properties and Firestore are not one transaction. Freeze HTTP and
   // record PREPARING first. A lost response is resolved by the atomic receipt.
   p.set("P03L_GCS_CUTOVER_STATE","PREPARING");
   const writes=[...changes,{id:"gcs-cutover-receipt",version:null,value:receipt}];
   try{store.commit(writes)}catch(e){const r=nfGcsCutoverReceipt_(store);nfAssert_(nfSame_(r,receipt),"GCS_CUTOVER_OUTCOME_UNKNOWN")}
   const actual=store.get("head");nfAssert_(actual?.value?.generation===receipt.generation&&nfSame_(nfGcsCutoverReceipt_(store),receipt),"GCS_CUTOVER_OUTCOME_UNKNOWN");
  }
  p.set("P03L_GCS_STORAGE_MODE","GCS");p.set("P03L_GCS_CUTOVER_STATE","COMPLETE");
  // Keep all old Drive originals and keep the app frozen until explicit
  // resume, after the matching UI has been verified. No deletion here.
  return nfOk_({cutover:true,originals:plan.count,bytes:plan.bytes,httpEnabled:false})
 })
}
function applyNyanzGcsCutoverCandidate(){return nfOwner_(nfGcsApplyCutoverCandidate_)}
