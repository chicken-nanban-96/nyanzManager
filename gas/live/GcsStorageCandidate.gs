// Disabled until the separately verified storage cutover. Never toggle this
// flag merely to test: use the read trial and isolated offline tests instead.
function nfGcsStorageEnabled_(d){return d.properties.get("P03L_GCS_STORAGE_MODE")==="GCS"}
function nfGcsReserveStorage_(d,store,bytes){
 nfAssert_(Number.isSafeInteger(bytes)&&bytes>0,"GCS_BUDGET_LIMIT");
 const id="gcs-storage-budget",old=store.get(id),plan=old?null:store.get("gcs-migration-plan")?.value;
 const prior=old?.value?.reservedBytes??plan?.plan?.bytes;
 nfAssert_(Number.isSafeInteger(prior)&&prior>=0&&prior+bytes<=nyanzGcsMigration_.limits.liveStorage,"GCS_BUDGET_LIMIT");
 nfGcsSaveCandidate_(store,[{id,version:old?.version??null,value:{kind:"gcsStorageBudget",reservedBytes:prior+bytes,reservation:d.uuid()}}])
}
function nfGcsReserveLive_(d,store,kind,bytes){
 if(kind==="store")return nfGcsReserveStorage_(d,store,bytes);
 return nfGcsReserveCandidate_(d,store,kind,bytes)
}
function nfGcsReceipt_(store,key){
 const r=store.get("gcs-original-"+key)?.value;if(r)return r;
 const p=store.get("gcs-proof-"+key)?.value;if(!p)return null;
 const e=p.entry,s=p.state;
 nfAssert_(p.kind==="gcsProof"&&e.key===key&&s.phase==="ready"&&s.key===key&&s.offset===e.size&&s.checkpoint===null,"GCS_UNVERIFIED");
 return {kind:"gcsVerifiedOriginal",id:e.id,spec:{key,size:e.size,mime:e.mime,sha256:e.sha256},object:s.object}
}
function nfGcsReceiptSave_(store,key,r){
 const id="gcs-original-"+key,old=store.get(id);
 if(old){nfAssert_(nfSame_(old.value,r),"GCS_PROOF_CHANGED");return}
 nfGcsSaveCandidate_(store,[{id,version:null,value:r}])
}
function nfGcsStoragePort_(d,store,drive,{budgetStore=store}={}){
 const cfg=nfGcsRequireApproved_(d);
 const port=nyanzGcsVerified_.createVerifiedGcsPort({gcs:nfGcsCandidatePort_(d,cfg),drive,hash:d.hash,hashBytes:d.hashBytes,detectMedia:p03gDetectMedia_,
  getReceipt:key=>nfGcsReceipt_(store,key),saveReceipt:(key,r)=>nfGcsReceiptSave_(store,key,r),
  reserve:(kind,n)=>nfGcsReserveLive_(d,budgetStore,kind,n)});
 return {...port,openOriginal(...args){try{return port.openOriginal(...args)}catch(e){return nfGcsReadError_(e)}}}
}
function nfGcsLivePort_(d,store,drive){
 if(!nfGcsStorageEnabled_(d))return nfGcsReadTrialPort_(d,store,drive);
 nfAssert_(d.properties.get("P03L_GCS_CUTOVER_STATE")==="COMPLETE","GCS_CUTOVER_INCOMPLETE");
 return nfGcsStoragePort_(d,store,drive)
}
function nfGcsLargeFactoryCandidate_(d,store,port){
 if(!nfGcsStorageEnabled_(d))return nfLargeFactory_(d,store,port);
 const cfg=nfGcsRequireApproved_(d);
 return ({staging})=>{
  const committed=key=>store.get("m-"+key)!==null;
  return nyanzGcsUpload_.createGcsUploadController({store,gcs:nfGcsCandidatePort_(d,cfg),port,hash:d.hash,now:d.nowMs,decode:d.binaryTransfer.decode,detectMedia:p03gDetectMedia_,reserve:(k,n)=>nfGcsReserveLive_(d,store,k,n),committed,
   adopt:m=>{
    const staged=staging.open();for(const [key,x] of staged.pending)if(key!==m.id&&(d.nowMs()-x.touched>3600000||committed(key)))staged.pending.delete(key);
    nfAssert_(staged.pending.has(m.id)||staged.pending.size<100,"MEDIA_LIMIT");staged.adoptVerified(m);staged.save()
   }})
 }
}
function nfGcsBackupSourcePort_(d,s,drive){
 return nfGcsStorageEnabled_(d)?nfGcsStoragePort_(d,nfStore_(d,s),drive):drive
}
function nfGcsArchiveCopyCandidate_(d,sourceRoot,raw,targetRoot,name,m){
 if(!/^gcs-[a-f0-9]{64}$/.test(raw.key))return nfCopyVerified_(d,sourceRoot,raw,targetRoot,name,m);
 nfAssert_(nfGcsStorageEnabled_(d),"GCS_NOT_READY");
 const s=nfState_(d),store=nfStore_(d,s),root=d.drive.folder(targetRoot);
 nfAssert_(root.id===targetRoot&&livePrivate_(root,d.ownerEmail)&&targetRoot!==sourceRoot,"UNSAFE_ROOT");
 const port=nfGcsStoragePort_(d,store,nfDrive_(d,{lazy:true})),r=port.receipt(raw,m);
 const cfg=nfGcsRequireApproved_(d),copy=nyanzGcsBackup_.createGcsBackupCopy({gcs:nfGcsCandidatePort_(d,cfg),drive:nfTransfer_(d),hash:d.hash,
  readState:k=>store.get("gcs-backup-"+k)?.value?.state??null,
  writeState:(k,state)=>{const id="gcs-backup-"+k,old=store.get(id);nfGcsSaveCandidate_(store,[{id,version:old?.version??null,value:{kind:"gcsBackupCopy",state}}])},
  reserve:n=>nfGcsReserveLive_(d,store,"backup",n)});
 const z=copy.step({source:r.spec,object:r.object,targetRoot,name,meta:m});
 // BUSY is a resumable continuation in the existing backup controller,
 // not a completed backup or a failed copy. No incomplete receipt.
 if(!z.complete)throw Error("BUSY");
 return nfCheckFile_(d,targetRoot,d.drive.file(z.raw.key),name,m)
}
function nfGcsRecoveryPort_(d,s,store,drive){
 return nfGcsStorageEnabled_(d)?nfGcsStoragePort_(d,store,drive,{budgetStore:nfStore_(d,s)}):drive
}
function nfGcsRestoreCopyCandidate_(d,s,store,namespace,root,raw,m,port){
 if(!nfGcsStorageEnabled_(d))return nfCopyVerified_(d,s.archiveId,raw,root,"p03l-fsc-raw-"+d.hash(m.id).slice(0,40)+"."+m.ext,m);
 const archive=d.drive.folder(s.archiveId);nfAssert_(archive.id===s.archiveId&&livePrivate_(archive,d.ownerEmail),"UNSAFE_ROOT");
 const e={id:m.id,source:raw,size:m.size,mime:m.mime,sha256:m.sha256,key:"gcs-"+d.hash(JSON.stringify(["restore",namespace,m.id,m.sha256]))},id="gcs-restore-"+e.key,old=store.get(id),budgetStore=nfStore_(d,s);
 const existing=old?.value;
 if(existing)nfAssert_(existing.kind==="gcsRestoreCopy"&&nfSame_(existing.entry,e),"RESTORE_MISMATCH");
 else {
  nfGcsReserveStorage_(d,budgetStore,m.size);
  nfGcsSaveCandidate_(store,[{id,version:null,value:{kind:"gcsRestoreCopy",entry:e,state:nyanzGcsMigration_.initial(e)}}])
 }
 const row=store.get(id),v=row.value.state,t=nfTransfer_(d);
 const source={verify:(r,meta)=>{const f=d.drive.file(r.key);return nfSame_(nfCheckFile_(d,s.archiveId,f,f.name,meta),r)},range:(r,o,n)=>t.range(r,o,n).bytes};
 const next=v.phase==="ready"?v:nyanzGcsMigration_.step(e,v,{source,gcs:nfGcsCandidatePort_(d,nfGcsRequireApproved_(d)),reserve:(k,n)=>nfGcsReserveLive_(d,budgetStore,k,n)});
 if(!nfSame_(v,next))nfGcsSaveCandidate_(store,[{id,version:row.version,value:{...row.value,state:next}}]);
 if(next.phase!=="ready")throw Error("BUSY");
 return port.remember(m,{key:e.key,size:e.size,mime:e.mime,sha256:e.sha256},next.object,{complete:true,offset:e.size,checkpoint:null})
}
