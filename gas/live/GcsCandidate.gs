// Owner-only candidate. The active native HTTP routes are deliberately untouched.
// The explicit migration approval property is NOT provisioned by a build.
function nfGcsCandidateConfig_(d){
 const p=d.properties,bucket=p.get("P03L_GCS_CANDIDATE_BUCKET"),signer=p.get("P03L_GCS_CANDIDATE_SIGNER");
 nfAssert_(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket||"")&&/^[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(signer||""),"GCS_CONFIG");
 return {bucket,signer};
}
function nfGcsCandidatePort_(d,cfg){
 let token;return nyanzGcsPort_.createGcsObjectPort({...cfg,hash:d.hash,now:d.nowMs,
  base64Text:s=>Utilities.base64Encode(s,Utilities.Charset.UTF_8),
  base64Hex:s=>Array.from(Utilities.base64Decode(s),b=>(b&255).toString(16).padStart(2,"0")).join(""),
  request:r=>{
   nfAssert_(r.url.startsWith("https://storage.googleapis.com/")||r.url.startsWith("https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/"),"GCS_INVALID");
   const headers={...(r.headers||{}),...(r.authenticated?{Authorization:"Bearer "+(token??(token=ScriptApp.getOAuthToken()))}:{})},options={method:r.method,headers,muteHttpExceptions:true,followRedirects:false};
   if(r.text!==undefined)options.payload=r.text;if(r.bytes!==undefined)options.payload=Array.from(new Int8Array(r.bytes.buffer,r.bytes.byteOffset,r.bytes.byteLength));
   const res=d.fetch(r.url,options);return {status:res.getResponseCode(),headers:res.getAllHeaders(),...(r.binary?{bytes:new Uint8Array(res.getContent())}:{text:res.getContentText()})}
  }});
}
function nfGcsInventoryCandidate_(d){
 nfAssert_(nfRoute_(d),"NOT_READY");
 const store=nfStore_(d,nfState_(d)),docs=store.query({kinds:["head","media"]});
 return nyanzGcsMigration_.inventory(docs.find(x=>x.id==="head"),docs.filter(x=>x.value.kind==="media"),d.hash);
}
function inspectNyanzGcsInventory(){return nfOwner_(d=>{const plan=nfGcsInventoryCandidate_(d);return nfOk_({generation:plan.generation,count:plan.count,bytes:plan.bytes,largest:plan.entries.reduce((n,x)=>Math.max(n,x.size),0)})})}
function nfGcsSaveCandidate_(store,rows){
 try{store.commit(rows)}catch(e){const actual=store.getMany(rows.map(x=>x.id));nfAssert_(rows.every((x,i)=>actual[i]&&nfSame_(actual[i].value,x.value)),"GCS_OUTCOME_UNKNOWN")}
}
function nfGcsRequireApproved_(d){
 nfAssert_(d.properties.get("P03L_GCS_MIGRATION_APPROVED")==="YES","GCS_APPROVAL_REQUIRED");
 return nfGcsCandidateConfig_(d)
}
function nfGcsPrepareCandidate_(d){
 const cfg=nfGcsRequireApproved_(d),store=nfStore_(d,nfState_(d)),plan=nfGcsInventoryCandidate_(d);
 nfAssert_(plan.bytes<=nyanzGcsMigration_.limits.liveStorage,"GCS_BUDGET_LIMIT");
 nfAssert_(d.properties.get("P03L_GCS_STORAGE_MODE")!=="GCS"&&d.properties.get("P03L_GCS_CUTOVER_STATE")===null,"GCS_CUTOVER_INCOMPLETE");
 const id="gcs-migration-plan",old=store.get(id),bid="gcs-storage-budget",budget=store.get(bid);
 if(old){
  nfAssert_(old.value.kind==="gcsMigrationPlan"&&nfSame_(old.value.config,cfg),"GCS_PLAN_CHANGED");
  if(nfSame_(old.value.plan.entries,plan.entries))return nfOk_({count:plan.count,bytes:plan.bytes,cursor:old.value.cursor,complete:old.value.cursor===plan.count});
 }
 const priorKeys=new Set(old?.value?.plan?.entries?.map(e=>e.key)??[]),baseBytes=budget?.value?.reservedBytes??old?.value?.plan?.bytes??0;
 nfAssert_(Number.isSafeInteger(baseBytes)&&baseBytes>=0,"GCS_INTEGRITY");
 const reservedBytes=baseBytes+plan.entries.filter(e=>!priorKeys.has(e.key)).reduce((n,e)=>n+e.size,0);
 nfAssert_(reservedBytes<=nyanzGcsMigration_.limits.liveStorage,"GCS_BUDGET_LIMIT");
 const value={kind:"gcsMigrationPlan",config:cfg,plan,cursor:0,active:null};
 const rows=[{id,version:old?.version??null,value}];
 if(!budget||reservedBytes!==baseBytes)rows.push({id:bid,version:budget?.version??null,value:{kind:"gcsStorageBudget",reservedBytes,reservation:d.uuid()}});
 nfGcsSaveCandidate_(store,rows);return nfOk_({count:plan.count,bytes:plan.bytes,cursor:0,complete:plan.count===0})
}
function prepareNyanzGcsMigrationCandidate(){return nfOwner_(nfGcsPrepareCandidate_)}
function nfGcsReserveCandidate_(d,store,kind,bytes){
 // Conservative per-operation reservations are persisted BEFORE any byte
 // request. An ambiguous or failed request cannot silently spend twice.
 const month=new Date(d.nowMs()).toISOString().slice(0,7),id="gcs-usage-"+month,doc=store.get(id),old=doc?.value?.usage??null;
 // The Tokyo rate is not covered by the US free transfer allocation.
 // Both limits are conservative request reservations, not billing hard caps.
 const tokyo=(d.properties.get("P03L_GCS_CANDIDATE_BUCKET")||"").endsWith("-asia-northeast1"),egressLimit=(tokyo?12:80)*1024**3;
 const limit=kind==="serve"?egressLimit:kind==="backup"?8*1024**3:kind==="copy"||kind==="verify"?4*1024**3:nyanzGcsMigration_.limits.testTransfer;
 const usage=nyanzGcsMigration_.reserveUsage(old,{month,kind,bytes,limit});
 nfAssert_(["serve","backup","verify"].reduce((n,k)=>n+(usage.counts[k]??0),0)<=egressLimit,"GCS_BUDGET_LIMIT");
 nfGcsSaveCandidate_(store,[{id,version:doc?.version??null,value:{kind:"gcsUsage",usage,reservation:d.uuid()}}])
}
function nfGcsStepCandidate_(d){
 const cfg=nfGcsRequireApproved_(d),store=nfStore_(d,nfState_(d)),doc=store.get("gcs-migration-plan"),v=doc?.value;
 nfAssert_(v?.kind==="gcsMigrationPlan"&&nfSame_(cfg,v.config)&&Number.isSafeInteger(v.cursor)&&v.cursor>=0&&v.cursor<=v.plan.count,"GCS_PLAN_CHANGED");
 if(v.cursor===v.plan.count)return nfOk_({complete:true,cursor:v.cursor,count:v.plan.count,bytes:v.plan.bytes});
 const entry=v.plan.entries[v.cursor],sourceRow=store.get(entry.rowId),m=sourceRow?.value?.value;
 nfAssert_(sourceRow?.value.kind==="media"&&m.id===entry.id&&nfSame_(m.raw,entry.source)&&m.size===entry.size&&m.sha256===entry.sha256&&m.mime===entry.mime,"GCS_SOURCE_CHANGED");
 const proof=store.get("gcs-proof-"+entry.key)?.value;
 let next;
 if(proof){
  nfAssert_(proof.kind==="gcsProof"&&nfSame_(proof.entry,entry)&&proof.state.phase==="ready"&&proof.state.offset===entry.size,"GCS_PROOF_CHANGED");
  next=proof.state;
 }else{
  const drive=nfDrive_(d,{lazy:true}),transfer=nfTransfer_(d);
  const source={verify:(r,e)=>drive.withLock(()=>drive.verifyOriginal(r,e))===true,range:(r,o,n)=>transfer.range(r,o,n).bytes};
  next=nyanzGcsMigration_.step(entry,v.active??nyanzGcsMigration_.initial(entry),{source,gcs:nfGcsCandidatePort_(d,cfg),reserve:(k,n)=>nfGcsReserveCandidate_(d,store,k,n)});
 }
 const ready=next.phase==="ready",value={...v,cursor:v.cursor+(ready?1:0),active:ready?null:next},rows=[{id:doc.id,version:doc.version,value}];
 if(ready){const id="gcs-proof-"+entry.key,prior=store.get(id);nfAssert_(!prior||nfSame_(prior.value,{kind:"gcsProof",entry,state:next}),"GCS_PROOF_CHANGED");if(!prior)rows.push({id,version:null,value:{kind:"gcsProof",entry,state:next}})}
 nfGcsSaveCandidate_(store,rows);
 // No signed URLs, session URLs, raw identifiers or credentials in logs.
 return nfOk_({complete:value.cursor===v.plan.count,cursor:value.cursor,count:v.plan.count,phase:next.phase,offset:next.offset,fileBytes:entry.size})
}
function stepNyanzGcsMigrationCandidate(){return nfOwner_(nfGcsStepCandidate_)}
function nfGcsCheckCutoverCandidate_(d){
 const cfg=nfGcsRequireApproved_(d),store=nfStore_(d,nfState_(d)),doc=store.get("gcs-migration-plan"),v=doc?.value;
 nfAssert_(v?.kind==="gcsMigrationPlan"&&v.cursor===v.plan.count&&nfSame_(v.config,cfg),"GCS_NOT_READY");
 const docs=store.query({kinds:["head","media"]}),rows=docs.filter(x=>x.value.kind==="media"),proofs=[];
 const ids=v.plan.entries.map(e=>"gcs-proof-"+e.key);
 for(let i=0;i<ids.length;i+=100)for(const r of store.getMany(ids.slice(i,i+100))){nfAssert_(r?.value?.kind==="gcsProof","GCS_UNVERIFIED");proofs.push(r.value)}
 const changes=nyanzGcsMigration_.cutoverChanges(docs.find(x=>x.id==="head"),rows,proofs,d.hash);
 // Intentionally dry-run only. The live storage adapter, backup and restore
 // must be fully integrated and tested before any reference can be published.
 return nfOk_({ready:true,mediaChanges:changes.length-1,headChanges:1,writesPerformed:0})
}
function checkNyanzGcsCutoverCandidate(){return nfOwner_(nfGcsCheckCutoverCandidate_)}

// Preserve known provider failures instead of letting the journal turn them
// into a generic MAINTENANCE response. Do not expose provider response bodies.
function nfGcsReadError_(e){
 const code=String(e?.message||"");
 return nfNo_(["GCS_NOT_READY","GCS_CONFIG","GCS_APPROVAL_REQUIRED","GCS_UNVERIFIED","GCS_INTEGRITY","GCS_INVALID_SIGN","GCS_INVALID_SIGNATURE","GCS_INVALID_RESPONSE","GCS_SIGN_DENIED","GCS_ACCESS","GCS_OUTCOME_UNKNOWN","GCS_BUDGET_LIMIT","FIRESTORE_QUOTA","FIRESTORE_ACCESS","BUSY"].includes(code)?code:"MAINTENANCE")
}
function nfGcsReadTrialPort_(d,store,drive){
 const p=d.properties;
 if(p.get("P03L_GCS_READ_TRIAL")!=="YES")return drive;
 const cfg=nfGcsRequireApproved_(d);
 const gcs=nfGcsCandidatePort_(d,cfg),priorOpen=drive.openOriginal;
 return {...drive,openOriginal:(raw,m,actor,readers)=>{
  if(!Array.isArray(readers)||!readers.includes(actor))return nfNo_("NOT_FOUND");
  try{
  const key="gcs-"+d.hash(JSON.stringify([m.id,raw.key,m.sha256])),[planDoc,proofDoc]=store.getMany(["gcs-migration-plan","gcs-proof-"+key]),plan=planDoc?.value,proof=proofDoc?.value;
  nfAssert_(plan?.kind==="gcsMigrationPlan"&&nfSame_(plan.config,cfg),"GCS_NOT_READY");
  if(!proof)return typeof priorOpen==="function"?priorOpen(raw,m,actor,readers):nfNo_("NOT_IMPLEMENTED");
  const e=proof.entry,s=proof.state;
  nfAssert_(proof.kind==="gcsProof"&&e.id===m.id&&e.key===key&&nfSame_(e.source,raw)&&e.size===m.size&&e.mime===m.mime&&e.sha256===m.sha256&&s.phase==="ready"&&s.offset===m.size&&s.object.key===key&&s.object.bytes===m.size&&s.object.sha256===m.sha256,"GCS_UNVERIFIED");
  nfGcsReserveCandidate_(d,store,"serve",m.size);
  const z=gcs.signedGet(e,s.object);
  return nfOk_({id:m.id,mime:m.mime,size:m.size,...z})
  }catch(e){return nfGcsReadError_(e)}
 }}
}
