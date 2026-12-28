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
function nfStore_(d,s,namespace=s.namespace){let token;return nyanzLiveTransport_.createNativeFirestoreTransport({project:s.project,namespace,byteSize:d.byteSize,request:({method,url,body})=>{const opts={method,headers:{Authorization:"Bearer "+(token??(token=ScriptApp.getOAuthToken()))},muteHttpExceptions:true};if(body!==undefined){opts.contentType="application/json";opts.payload=JSON.stringify(body)}const res=d.fetch(url,opts);return {status:res.getResponseCode(),text:res.getContentText()}}})}
// Large-file support is dormant until the real owner smoke test succeeds.
function nfLargeEnabled_(p){return p.get("P03L_LARGE_MEDIA_ENABLE")==="VERIFIED"}
function nfCapacity_(p){return nfLargeEnabled_(p)?{maxOriginalBytes:Number.MAX_SAFE_INTEGER,maxCommittedBytes:Number.MAX_SAFE_INTEGER,maxCommittedCount:10000,maxStageBytes:Number.MAX_SAFE_INTEGER}:p03gCapacityProfile_(p)}
function nfTransfer_(d){
 let token;return nyanzLargeTransfer_.createDriveResumable({request:r=>{
  const headers={...r.headers,Authorization:"Bearer "+(token??(token=ScriptApp.getOAuthToken()))},opts={method:r.method,headers,muteHttpExceptions:true,followRedirects:false};
  if(r.text!==undefined)opts.payload=r.text;
  if(r.bytes!==undefined)opts.payload=Array.from(new Int8Array(r.bytes.buffer,r.bytes.byteOffset,r.bytes.byteLength));
  const z=d.fetch(r.url,opts);return {status:z.getResponseCode(),headers:z.getAllHeaders(),...(r.headers?.Range?{bytes:new Uint8Array(z.getContent())}:{text:z.getContentText()})}
 }})
}
// Share only committed originals with the owner-authorized household.
// Drive permissions are reconciled on record changes and the one-time
// migration. Opening an original never contacts Drive or modifies its ACL.
function nfViewMembers_(d){
 const raw=d.properties.get("P03L_AUTH");if(!raw)return [];
 const a=JSON.parse(raw),valid=x=>typeof x==="string"&&x.length<=254&&/^[a-z0-9._+%-]+@gmail\.com$/.test(x);
 nfAssert_(Array.isArray(a.members)&&a.members.length===2,"INVALID_CONFIG");
 return a.members.filter(x=>["fixture-admin","fixture-member"].includes(x.userId)).map(x=>{
  // Older bound accounts discarded their invitation email. The owner may
  // explicitly configure the previously approved recipient for Drive sharing.
  // This is not a login credential and does not change the bound Google subject.
  const active=x.state==="active"&&typeof x.subject==="string",invited=x.state==="invited";
  const known=active?x.verifiedEmail:invited?x.email:null;
  const property=x.userId==="fixture-admin"?"P03L_ORIGINAL_SHARE_ADMIN_EMAIL":"P03L_ORIGINAL_SHARE_MEMBER_EMAIL";
  const configured=(d.properties.get(property)||"").trim().toLowerCase();
  if((active||invited)&&configured){
   nfAssert_(valid(configured),"INVALID_SHARING_EMAIL");
   nfAssert_(!valid(known)||known===configured,"SHARING_ACCOUNT_MISMATCH");
  }
  const email=(active||invited)?(valid(known)?known:configured):null;
  return {...x,viewEmail:valid(email)?email:null};
 });
}
function nfOriginalPrivate_(d,root,file){
 if(livePrivate_(file,d.ownerEmail))return true;
 if(root!==d.rootId||!file||file.owner!==d.ownerEmail||file.private!==true||file.trashed||!Array.isArray(file.editors)||file.editors.length||!Array.isArray(file.viewers)||file.parents?.length!==1||file.parents[0]!==root)return false;
 const allowed=new Set(nfViewMembers_(d).map(x=>x.viewEmail).filter(Boolean));
 return file.viewers.every(email=>allowed.has(String(email).toLowerCase()));
}
function nfGrantOriginalReader_(d,key,email){
 nfAssert_(/^[A-Za-z0-9_-]{1,200}$/.test(key),"ORIGINAL_INTEGRITY");
 const opts={method:"post",headers:{Authorization:"Bearer "+ScriptApp.getOAuthToken()},contentType:"application/json",payload:JSON.stringify({type:"user",role:"reader",emailAddress:email}),muteHttpExceptions:true,followRedirects:false};
 const r=d.fetch("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(key)+"/permissions?sendNotificationEmail=false&fields=id",opts);
 return r.getResponseCode()>=200&&r.getResponseCode()<300;
}
function nfShareOriginal_(d,port,ref,m,readers){
 nfAssert_(Array.isArray(readers)&&readers.every(x=>["fixture-admin","fixture-member"].includes(x)),"FORBIDDEN");
 const members=nfViewMembers_(d),owner=String(d.ownerEmail).toLowerCase();
 // Never guess an existing member's identity. A previously authorized
 // invited member can be shared with before their first login.
 const targets=members.filter(x=>readers.includes(x.userId)&&["active","invited"].includes(x.state));
 nfAssert_(targets.every(x=>x.viewEmail!==null),"DIRECT_LOGIN_REQUIRED");
 const desired=new Set(targets.map(x=>x.viewEmail).filter(x=>x&&x!==owner));
 const file=port.getOriginalMeta(ref,m),present=new Set(file.viewers.map(x=>String(x).toLowerCase()));
 const remove=[...present].filter(x=>!desired.has(x)),add=[...desired].filter(x=>!present.has(x));
 if(remove.length||add.length){
  // Only known household readers on this original may be removed.
  for(const email of remove)DriveApp.getFileById(ref.key).removeViewer(email);
  for(const email of add){try{nfGrantOriginalReader_(d,ref.key,email)}catch{}}
  // Read once after the change, including ambiguous provider responses.
  const actual=d.drive.file(ref.key);
  nfAssert_(nfOriginalPrivate_(d,d.rootId,actual)&&actual.id===ref.key&&actual.mimeType===m.mime&&actual.bytes===m.size,"DIRECT_PERMISSION_UNAVAILABLE");
  const after=new Set(actual.viewers.map(x=>String(x).toLowerCase()));
  nfAssert_(after.size===desired.size&&[...desired].every(x=>after.has(x)),"DIRECT_PERMISSION_UNAVAILABLE");
 }
 return {ready:targets.every(x=>x.viewEmail!==null)};
}
function nfOpenOriginal_(ref,m){
 // The journal already authenticated the user, checked the original ID,
 // and authorized their record access. No Drive service calls here.
 return nfOk_({id:m.id,driveId:ref.key,mime:m.mime});
}
// One-time, owner-only migration of existing committed originals.
// No recurring trigger. Resume only if the initial run hits its time limit.
function nfPrepareOriginalSharing_(d){
 nfAssert_(nfRoute_(d)&&nfLargeEnabled_(d.properties),"NOT_READY");
 const members=nfViewMembers_(d);
 const missing=members.filter(x=>["active","invited"].includes(x.state)&&!x.viewEmail).map(x=>x.userId==="fixture-admin"?"P03L_ORIGINAL_SHARE_ADMIN_EMAIL":"P03L_ORIGINAL_SHARE_MEMBER_EMAIL");
 if(missing.length)return {...nfNo_("SHARING_EMAIL_REQUIRED"),missing};
 const stamp=d.hash(JSON.stringify(members.map(x=>[x.userId,x.viewEmail]))),key="P03L_ORIGINAL_SHARING_SETUP",p=d.properties;
 const port=nfDrive_(d,{lazy:true}),store=nfStore_(d,nfState_(d));
 return port.withLock(()=>{
  const raw=p.get(key),old=raw?JSON.parse(raw):null;
  if(old?.stamp===stamp&&old.complete===true)return nfOk_({complete:true,alreadyComplete:true});
  const cursor=old?.stamp===stamp?old.cursor??"": "",deadline=d.nowMs()+150000;
  const rows=store.query({kinds:["media"]}).sort((a,b)=>a.id.localeCompare(b.id));
  const remaining=rows.filter(x=>x.id.localeCompare(cursor)>0);let done=0,last=cursor;
  for(const row of remaining){
   if(done&&d.nowMs()>=deadline)break;
   const m=row.value.value,readers=row.value.access;
   nfAssert_(row.value.kind==="media"&&row.id==="m-"+m.id&&Array.isArray(readers)&&m.raw&&m.raw.sha256===m.sha256&&m.raw.bytes===m.size,"ORIGINAL_INTEGRITY");
   nfAssert_(nfShareOriginal_(d,port,m.raw,m,readers).ready,"DIRECT_LOGIN_REQUIRED");
   last=row.id;done++;
   p.set(key,JSON.stringify({stamp,cursor:last,complete:false}));
  }
  const complete=done===remaining.length;
  p.set(key,JSON.stringify({stamp,cursor:last,complete}));
  return nfOk_({complete,processed:done,remaining:remaining.length-done,total:rows.length});
 });
}
function prepareNyanzOriginalSharing(){return nfOwner_(nfPrepareOriginalSharing_)}
 // Explicit owner-only cleanup. No deletion of data, files, auth or backup state.
 function nfCleanupRetiredProperties_(d,props,triggerNames){
  return nfLock_(d.lock,()=>{
   nfAssert_(nfRoute_(d)&&d.properties.get("P03L_INIT")==="COMPLETE","NOT_READY");
   const prefix="P03L_RECORD_TRIAL_",keys=new Set(props.getKeys()),remove=[],skipped=[],state=props.getProperty(prefix+"STATE");
   const trialKeys=["AUTH","ENABLE","HEAD","INITIALIZED","LEGACY_HEAD","MIGRATION","ROOT_ID","STAGE_HEAD","STAGE_INITIALIZED","STATE"].map(x=>prefix+x);
   if(trialKeys.some(k=>keys.has(k))){
    const root=props.getProperty(prefix+"ROOT_ID"),safeRoot=root&&root!==d.rootId&&root!==props.getProperty("P03L_FS_ARCHIVE_ROOT_ID")&&root!==props.getProperty("P03L_FS_RESTORE_ROOT_ID")&&root!==props.getProperty("P03L_BACKUP_ROOT_ID");
    let retired=false;try{retired=!!state&&JSON.parse(state).phase==="done"}catch{}
    if(retired&&safeRoot&&!triggerNames.includes("tickNyanzRecordTrial")&&!triggerNames.includes("resumeNyanzRecordTrial"))remove.push(...trialKeys.filter(k=>keys.has(k)));
    else skipped.push("RECORD_TRIAL_NOT_CONFIRMED_RETIRED");
   }
   if(!triggerNames.includes("tickNyanzOriginalNames"))remove.push(...["P03L_NAME_GENERATION","P03L_NAME_OFFSET"].filter(k=>keys.has(k)));else skipped.push("LEGACY_NAME_TRIGGER_PRESENT");
   if(props.getProperty("P03L_DAILY_MAINTENANCE")==="v2"&&!triggerNames.includes("tickNyanzDailyNotifications")&&keys.has("P03L_NOTIFICATION_DAILY_ATTEMPT"))remove.push("P03L_NOTIFICATION_DAILY_ATTEMPT");
   for(const k of remove)props.deleteProperty(k);return nfOk_({deleted:remove.length,keys:remove,remaining:props.getKeys().length,skipped});
  });
 }
 function cleanupOldProperties(){return nfOwner_(d=>nfCleanupRetiredProperties_(d,PropertiesService.getScriptProperties(),ScriptApp.getProjectTriggers().map(t=>t.getHandlerFunction())))}
// Compatibility only: a ver.46 trigger, if installed, retires itself once.
function tickNyanzDirectViewLeases(){
 const d=p03gLiveDeps_();return nfLock_(d.lock,()=>{
  const key="P03L_DIRECT_VIEW_LEASES",raw=d.properties.get(key);
  if(raw){const entries=JSON.parse(raw),allowed=new Set(nfViewMembers_(d).map(x=>x.viewEmail));nfAssert_(Array.isArray(entries)&&entries.every(x=>allowed.has(x.email)),"LEGACY_VIEW_PERMISSION_REVIEW");d.properties.remove(key)}
  for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzDirectViewLeases")ScriptApp.deleteTrigger(t);
  return nfOk_({retired:true})
 })
}
function nfCheckFile_(d,root,file,name,m){
 nfAssert_(nfOriginalPrivate_(d,root,file)&&file.name===name&&file.parents?.length===1&&file.parents[0]===root&&file.mimeType===m.mime&&file.bytes===m.size,"ORIGINAL_INTEGRITY");
 const raw={key:file.id,bytes:m.size,sha256:m.sha256},verified=nfTransfer_(d).completed({fileId:file.id,rootId:root,name,mime:m.mime,size:m.size,sha256:m.sha256});nfAssert_(verified&&nfSame_(verified,raw),"ORIGINAL_INTEGRITY");return raw
}
function nfCopyVerified_(d,sourceRoot,raw,targetRoot,name,m){
 nfAssert_(sourceRoot!==targetRoot&&raw.bytes===m.size&&raw.sha256===m.sha256,"UNSAFE_ROOT");
 for(const root of [sourceRoot,targetRoot]){const v=d.drive.folder(root);nfAssert_(v.id===root&&livePrivate_(v,d.ownerEmail),"UNSAFE_ROOT")}
 const src=d.drive.file(raw.key);nfCheckFile_(d,sourceRoot,src,src.name,m);
 const existing=()=>{const rows=d.drive.filesByName(targetRoot,name);nfAssert_(rows.length<=1,"INTEGRITY_ERROR");return rows.length?nfCheckFile_(d,targetRoot,rows[0],name,m):null};
 const p=d.properties,k="P03L_COPY_"+d.hash(JSON.stringify([sourceRoot,raw.key,targetRoot,name])).slice(0,40);
 const prior=existing();if(prior){p.remove(k);return prior}
 // Keep a stable reserved copy ID through ambiguous responses, without
 // placing upload credentials or additional files in the user's folders.
 const t=nfTransfer_(d);
 let fileId=p.get(k);if(!fileId){fileId=t.reserve();p.set(k,fileId)}
 const dest={fileId,rootId:targetRoot,name,mime:m.mime,size:m.size,sha256:m.sha256},created=t.completed(dest)??t.copyVerified(raw,dest);
 const checked=nfCheckFile_(d,targetRoot,d.drive.file(created.key),name,m);p.remove(k);return checked
}
function nfLargeFactory_(d,store,port){
 return ({staging})=>{
  const transfer=nfTransfer_(d),rootId=d.rootId;
  const checkPrivate=(root,raw,m)=>{const r=d.drive.folder(root);nfAssert_(root===rootId&&r.id===rootId&&r.name==="NyanzManager-P03l-LIVE"&&livePrivate_(r,d.ownerEmail),"UNSAFE_ROOT");if(raw)nfAssert_(port.verifyOriginal(raw,m)===true,"ORIGINAL_INTEGRITY")};
  const verifyType=(raw,m)=>{const end=Math.min(raw.bytes,256*1024),a=transfer.range(raw,0,end).bytes,b=end<raw.bytes?transfer.range(raw,Math.max(end,raw.bytes-2),Math.min(2,raw.bytes-end)).bytes:new Uint8Array(0),head=new Uint8Array(a.length+b.length);head.set(a);head.set(b,a.length);const t=p03gDetectMedia_(head);return t?.mime===m.mime&&t.ext===m.ext};
  const committed=key=>store.get("m-"+key)!==null;
  return nyanzLargeController_.createLargeMediaController({store,transfer,rootId,now:d.nowMs,checkPrivate,verifyType,committed,decode:d.binaryTransfer.decode,directOrigin:"https://chicken-nanban-96.github.io",adopt:m=>{
   const staged=staging.open();for(const [key,x] of staged.pending)if(key!==m.id&&(d.nowMs()-x.touched>3600000||committed(key)))staged.pending.delete(key);
   nfAssert_(staged.pending.has(m.id)||staged.pending.size<100,"MEDIA_LIMIT");staged.adoptVerified(m);staged.save()
  }})
 }
}
function nfDrive_(d,{restoreId=null,lazy=false,recovery=false}={}){
 let token;const drive={...d.drive,checksum:key=>{let r;try{r=d.fetch("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(key)+"?fields=id,sha256Checksum",{method:"get",headers:{Authorization:"Bearer "+(token??(token=ScriptApp.getOAuthToken()))},muteHttpExceptions:true})}catch{return null}if(r.getResponseCode()!==200)return null;const z=JSON.parse(r.getContentText());nfAssert_(z.id===key);if(z.sha256Checksum==null)return null;nfAssert_(/^[a-f0-9]{64}$/.test(z.sha256Checksum));return z.sha256Checksum}};
 const port=createDrivePort({...d,drive,nativeOriginals:true,fastGuard:true,reuseCreatedMeta:true,reuseVerifiedOriginalMeta:lazy,lazyDriveRoot:lazy,...(!restoreId?{allowOriginalReaders:f=>nfOriginalPrivate_(d,d.rootId,f)}:{}),...(restoreId?{rootId:restoreId,keyPrefix:recovery?"P03L_FS_RECOVERY_":"P03L_FS_RESTORE_",expectedRootName:recovery?"NyanzManager-FirestoreRecovery-LIVE":"NyanzManager-FirestoreRestore-LIVE",filePrefix:recovery?"p03l-fsc-":"p03l-fsr-"}:{})});
 if(!nfLargeEnabled_(d.properties))return port;return {...port,getOriginalForDisplay:(r,m)=>port.getOriginal(r,m),...(!restoreId?{openOriginal:(r,m)=>nfOpenOriginal_(r,m),shareOriginal:(r,m,readers)=>nfShareOriginal_(d,port,r,m,readers)}:{}),rangeReadLimit:24*1024*1024,getOriginalRange:(r,m,offset,length)=>{if(offset===0){/* Provider checksum, if available, is checked once. A mismatch still fails. */port.verifyOriginal(r,m)}else port.getOriginalMeta(r,m);/* Every request checks the private root, file identity, type, size and ACL. The client verifies the complete SHA-256 before displaying the original. */return nfTransfer_(d).range(r,offset,length).bytes}}
}
function nfJournal_(d,s,port,store=nfStore_(d,s)){return nyanzLiveJournal_.createNativeFirestoreJournal({mode:"LIVE_PRIVATE",backend:port,store,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,leanHead:true,...nfCapacity_(d.properties)})}
function nfArchiveAdapter_(d,root){
 const check=(m,name,mime)=>{nfAssert_(livePrivate_(m,d.ownerEmail)&&m.name===name&&m.parents?.length===1&&m.parents[0]===root&&(!mime||m.mimeType===mime),"UNSAFE_ROOT");return m};
 const find=(name,mime)=>{nfAssert_(/^(nyanz-[A-Za-z0-9_-]{1,230}\.json|original-[a-f0-9]{64}\.[a-z0-9]{1,8})$/.test(name),"INVALID_REFERENCE");const rows=d.drive.filesByName(root,name);nfAssert_(Array.isArray(rows)&&rows.length<=1);return rows.length?check(rows[0],name,mime):null};
 const readText=name=>{const m=find(name,"application/json");return m?d.drive.readText(m.id):null};
 const readBinary=name=>{const m=find(name);return m?d.drive.readBinary(m.id):null};
 const provider=nfLargeEnabled_(d.properties)?{inspectOriginal:(name,m)=>{const f=find(name,m.mime);return f?nfCheckFile_(d,root,f,name,m):null},copyOriginal:(name,raw,m)=>nfCopyVerified_(d,d.rootId,raw,root,name,m),readOriginalRange:(raw,m,offset,length)=>{const f=d.drive.file(raw.key);nfCheckFile_(d,root,f,f.name,m);return nfTransfer_(d).range(raw,offset,length).bytes}}:{};
 return {readText,readBinary,...provider,putText:(name,text)=>{nfAssert_(typeof text==="string"&&d.byteSize(text)<=16*1024*1024,"SIZE_LIMIT");const old=find(name,"application/json");if(old)nfAssert_(d.drive.readText(old.id)===text);else check(d.drive.createJson(root,name,text),name,"application/json")},putBinary:(name,bytes,mime)=>{nfAssert_(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=24*1024*1024,"SIZE_LIMIT");const old=find(name,mime);if(old)nfAssert_(d.hashBytes(readBinary(name))===d.hashBytes(bytes));else check(d.drive.createBinary(root,name,mime,bytes),name,mime)}}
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
 if(s.phase==="capture"){z=archive.captureStep({run:s.run,sourceJournal:source,sourcePort:port,maxFiles:2,offset:s.offset});if(z.ok){s.offset=z.data.progress;if(z.data.complete){s.phase="verify";s.offset=0}}}
 else if(s.phase==="verify"){z=archive.verifyStep(s.run,s.offset,2,{sequential:true});if(z.ok){s.offset=z.data.progress;if(z.data.complete)s.phase="migrate"}}
 else if(s.phase==="migrate"){const store=nfStore_(d,s),destination=nfJournal_(d,s,port,store),migration=nyanzLiveArchive_.createFirestoreMigration({sourceJournal:source,sourcePort:port,destinationJournal:destination,sourceId:s.sourceId,destinationId:s.namespace,archiveService:archive,run:s.run,emptyDestination:()=>store.query().length===0,hash:d.hash,hashBytes:d.hashBytes,readPlan:()=>s.plan,writePlan:v=>{s.plan=v;nfSave_(d,s)},readFrozenHead:()=>port.withLock(()=>port.readHead()),reuseNativeOriginals:true});z=migration.step();if(z.ok&&z.data.complete){s.proof={snapshotHash:z.data.snapshotHash,mediaHash:z.data.mediaHash,sourceGeneration:z.data.sourceGeneration};s.phase="restore"}}
 else if(s.phase==="restore"){const restoreId=livePortableFolder_(d,"P03L_FS_RESTORE_ROOT_ID",true,"NyanzManager-FirestoreRestore-LIVE"),restorePort=nfDrive_(d,{restoreId}),store=nfStore_(d,s,s.restoreNamespace);nfAssert_(!s.restoreId||s.restoreId===restoreId,"RESTORE_MISMATCH");s.restoreId=restoreId;nfLock_(d.lock,()=>{const p=d.properties;for(const [k,v] of [["P03L_FS_RESTORE_ENABLE","LIVE_PRIVATE"],["P03L_FS_RESTORE_ROOT_ID",restoreId]]){const old=p.get(k);nfAssert_(old===null||old===v,"UNSAFE_ROOT");if(old===null)p.set(k,v)}});z=archive.restoreStep({run:s.run,destinationId:restoreId,destinationJournal:nfJournal_(d,s,restorePort,store),emptyDestination:()=>store.query().length===0&&d.drive.empty(restoreId),providerChecksum:true});if(z.ok&&z.data.complete){nfAssert_(z.data.snapshotHash===s.proof.snapshotHash);s.phase="ready"}}
 if(!z.ok)return z;nfSave_(d,s);return nfOk_({phase:s.phase,complete:s.phase==="ready",progress:z.data.progress??null,total:z.data.total??null,recordsDone:z.data.recordsDone??null,recordsTotal:z.data.recordsTotal??null})
}
function nfActivate_(d){
 const s=nfState_(d),p=d.properties;if(s?.phase==="active"&&p.get("P03L_HTTP_ENABLE")==="0"){const backend=p.get(NYANZ_FS_LIVE_BACKEND_);nfAssert_(["DRIVE","NATIVE"].includes(backend),"INVALID_CONFIG");const current=nfJournal_(d,s,nfDrive_(d)).readPortableCurrent();nfAssert_(current.ok&&current.data.inventory.snapshotHash===s.proof?.snapshotHash&&current.data.inventory.mediaHash===s.proof?.mediaHash,"STALE_GENERATION");return nfLock_(d.lock,()=>{nfAssert_(nfSame_(s,nfState_(d))&&p.get("P03L_HTTP_ENABLE")==="0","STALE_GENERATION");p.set(NYANZ_FS_LIVE_BACKEND_,"NATIVE");p.set("P03L_LEGACY_BACKUP_PAUSED","YES");p.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");return nfOk_({phase:"active"})})}nfAssert_(s?.phase==="ready"&&p.get("P03L_HTTP_ENABLE")==="0"&&p.get(NYANZ_FS_LIVE_BACKEND_)==="DRIVE"&&s.plan&&s.proof,"NOT_READY");
 nfAssert_(s.archiveId===p.get("P03L_FS_ARCHIVE_ROOT_ID")&&s.restoreId===p.get("P03L_FS_RESTORE_ROOT_ID"),"RESTORE_MISMATCH");const archive=nfArchive_(d,s),verified=archive.verifyReady(s.run);nfAssert_(verified.ok&&verified.data.snapshotHash===s.proof.snapshotHash&&verified.data.mediaHash===s.proof.mediaHash,"BACKUP_NOT_VERIFIED");
 const port=nfDrive_(d),source=livePortableJournal_(d,port).readPortableCurrent(),destination=nfJournal_(d,s,port).readPortableCurrent();nfAssert_(source.ok&&destination.ok&&nfSame_(source.data.inventory.head,s.plan.head)&&nfSame_(source.data.snapshot,destination.data.snapshot)&&nfSame_(source.data.media,destination.data.media)&&source.data.inventory.snapshotHash===s.proof.snapshotHash&&destination.data.inventory.snapshotHash===s.proof.snapshotHash&&destination.data.inventory.mediaHash===s.proof.mediaHash,"STALE_GENERATION");const restored=nfJournal_(d,s,nfDrive_(d,{restoreId:s.restoreId}),nfStore_(d,s,s.restoreNamespace)).readPortableCurrent();nfAssert_(restored.ok&&restored.data.inventory.snapshotHash===s.proof.snapshotHash&&restored.data.inventory.mediaHash===s.proof.mediaHash,"RESTORE_MISMATCH");
 return port.withLock(()=>{nfAssert_(nfSame_(port.readHead(),s.plan.head)&&nfSame_(nfState_(d),s)&&p.get("P03L_HTTP_ENABLE")==="0","STALE_GENERATION");const auth=port.readAuth();auth.sessions=[];auth.challenges=[];port.writeAuth(auth);s.phase="active";p.set(NYANZ_FS_LIVE_STATE_,JSON.stringify(s));p.set(NYANZ_FS_LIVE_BACKEND_,"NATIVE");p.set("P03L_LEGACY_BACKUP_PAUSED","YES");p.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");return nfOk_({phase:"active"})})
}
function nfCancel_(d){return nfLock_(d.lock,()=>{const s=nfState_(d),p=d.properties;nfAssert_(s&&s.phase!=="active"&&s.phase!=="cancelled"&&p.get(NYANZ_FS_LIVE_BACKEND_)==="DRIVE"&&p.get("P03L_HTTP_ENABLE")==="0","NOT_READY");s.phase="cancelled";p.set(NYANZ_FS_LIVE_STATE_,JSON.stringify(s));p.set("P03L_HTTP_ENABLE",s.previousHttp);return nfOk_({phase:s.phase})})}
// Lightweight timed reminders: only read the head unless due, changed or a new day.
function nfBackupState_(p){const raw=p.get("P03L_FS_BACKUP_STATE");if(raw!==null)return JSON.parse(raw);const setting=p.get("P03L_BACKUP_SCHEDULE");return {schedule:["off","daily","weekly","monthly"].includes(setting)?setting:"weekly",requestedAt:null,lastStep:null,lastCompleteAt:null,lastCompleteGeneration:null,lastCheckedAt:null,history:[],active:null,next:0,restorePlan:null}}
function nfBackupDue_(s,now){const days={off:0,daily:1,weekly:7,monthly:30}[s.schedule];return !!(s.active?!s.active.paused:s.requestedAt!==null||days&&(s.lastCheckedAt===null||now-s.lastCheckedAt>=days*86400000))}
function nfBackupContinuation_(d){const s=nfBackupState_(d.properties);liveReconcileMaintenanceTrigger_("tickNyanzBackupContinuation",!!(s.active?!s.active.paused:s.requestedAt!==null),5)}
function nfDailyMaintenance_(d,force=false){return nfLock_(d.lock,()=>{const p=d.properties;if(!force&&p.get("P03L_DAILY_MAINTENANCE")==="v2")return nfOk_({unchanged:true});const daily="tickNyanzDailyBackup",timed="tickNyanzTimedNotifications",obsolete=new Set(["tickNyanzDailyNotifications","runP03gNotifications","tickNyanzLiveBackup","tickNyanzLiveImport","tickNyanzOriginalNames","tickNyanzPortableBackup","tickNyanzPortableRestore","tickNyanzRecordTrial","tickNyanzRecordMigration","tickNyanzFreshBackup","tickNyanzThumbnailWarmup","tickNyanzLiveStorageOptimization","resumeNyanzRecordTrial","tickNyanzFirestoreMigration"]),rows=ScriptApp.getProjectTriggers();
 const backups=rows.filter(t=>t.getHandlerFunction()===daily),notices=rows.filter(t=>t.getHandlerFunction()===timed);
 if(!backups.length)ScriptApp.newTrigger(daily).timeBased().atHour(9).everyDays(1).inTimezone("Asia/Tokyo").create();
 if(!notices.length)ScriptApp.newTrigger(timed).timeBased().everyMinutes(15).create();
 for(const t of [...backups.slice(1),...notices.slice(1),...rows.filter(t=>obsolete.has(t.getHandlerFunction()))])ScriptApp.deleteTrigger(t);
 nfBackupContinuation_(d);p.set("P03L_DAILY_MAINTENANCE","v2");return nfOk_({notificationIntervalMinutes:15,backupChecksPerDay:1})})}
function nfNotificationTick_(d){try{nfAssert_(nfRoute_(d)&&p03gHttpEnabled_(d.properties),"DISABLED");nfDailyMaintenance_(d);return nfLock_(LockService.getUserLock(),()=>{
 const p=d.properties,now=d.nowMs(),day=new Date(now+9*3600000).toISOString().slice(0,10),key="P03L_NOTIFICATION_SCHEDULE_V2",raw=p.get(key);let prior=null;try{prior=raw?JSON.parse(raw):null}catch{}
 if(Number.isFinite(prior?.retryAt)&&prior.retryAt>now)return {ok:true,code:"NOTIFICATION_BACKOFF"};
 const defer=code=>{if(code==="FIRESTORE_QUOTA"||code==="FIRESTORE_ACCESS")nfLock_(d.lock,()=>p.set(key,JSON.stringify({...prior,retryAt:now+3600000})));return nfNo_(code)};
 let h;try{h=nfStore_(d,nfState_(d)).get("head")}catch(e){return defer(nfError_(e).code)}
 const generation=h?.value?.generation;nfAssert_(Number.isSafeInteger(generation)&&generation>=0,"INTEGRITY_ERROR");
 if(prior?.day===day&&prior.generation===generation&&(prior.nextDue===null||Number.isFinite(prior.nextDue)&&prior.nextDue>now))return {ok:true,code:"NOT_DUE"};
 const r=nfServer_(d,{http:true}).runScheduledNotifications({sparse:true});if(!r.ok)return defer(r.code);
 const nextDue=r.data.nextDue;nfAssert_(nextDue===null||Number.isFinite(nextDue)&&nextDue>now,"INTEGRITY_ERROR");
 nfLock_(d.lock,()=>p.set(key,JSON.stringify({day,generation:r.data.generation,nextDue})));return r
 })}catch(e){return nfError_(e)}}
function tickNyanzTimedNotifications(){const r=nfNotificationTick_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
function tickNyanzDailyNotifications(){return tickNyanzTimedNotifications()}
function tickNyanzDailyBackup(){const r=nfBackupTick_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
function tickNyanzBackupContinuation(){return tickNyanzDailyBackup()}
function nfBackup_(d,s,{worker=false}={}){
 const p=d.properties,port=worker?nfDrive_(d):null;let opened;const archive=Object.fromEntries(["captureStep","verifyStep","verifyReady","exportManifest","exportSnapshot","exportOriginal","catalogue","restorePreview"].map(k=>[k,(...args)=>(opened??(opened=nfArchive_(d,s)))[k](...args)]));
 return nyanzLiveBackup_.createLogicalBackupController({archive,sourceJournal:worker?nfJournal_(d,s,port):null,sourcePort:port,readState:()=>nfBackupState_(p),writeState:v=>{const raw=JSON.stringify(v);nfAssert_(d.byteSize(raw)<8000,"SIZE_LIMIT");p.set("P03L_FS_BACKUP_STATE",raw)},withStateLock:fn=>nfLock_(d.lock,fn),withWorkerLock:fn=>nfLock_(LockService.getUserLock(),fn),uuid:d.uuid,packSelection:selection=>nfPackSelection_(d,selection),readSelection:plan=>nfReadSelection_(d,plan),now:d.nowMs})
}
// Generated previews are independent, regenerable Firestore documents.
// They do not alter record generations, original files or backup manifests.
function nfPreviewStore_(store,port){
 const key=k=>{nfAssert_(/^[a-f0-9]{64}$/.test(k),"VALIDATION_ERROR");return "preview-"+k};
 const memo=new Map(),get=k=>{const id=key(k),row=store.get(id);memo.set(id,row);return row};
 const decode=(k,row)=>{if(!row)return null;nfAssert_(row.value.kind==="preview"&&row.value.key===k&&typeof row.value.text==="string"&&row.value.text.length<=280000,"INTEGRITY_ERROR");return row.value.text};
 const read=k=>decode(k,get(k));
 const write=(k,text)=>{nfAssert_(typeof text==="string"&&text.length<=280000,"SIZE_LIMIT");const id=key(k),row=memo.has(id)?memo.get(id):get(k);memo.delete(id);const old=decode(k,row);if(old!==null)return old;try{store.commit([{id:key(k),version:null,value:{kind:"preview",key:k,text}}]);memo.delete(key(k));return text}catch(e){memo.delete(key(k));const actual=read(k);if(actual!==null)return actual;throw e}};
 const repair=(k,text)=>{nfAssert_(typeof text==="string"&&text.length<=280000,"SIZE_LIMIT");const id=key(k),old=store.get(id);memo.delete(id);if(old!==null)nfAssert_(old.value.kind==="preview"&&old.value.key===k,"INTEGRITY_ERROR");store.commit([{id,version:old?.version??null,value:{kind:"preview",key:k,text}}]);memo.delete(id);return text};
 return {cacheProvider:true,readDerived(k){const cached=read(k);if(cached!==null)return cached;const legacy=port.readDerived(k);if(legacy!==null)try{return write(k,legacy)}catch{}return legacy},writeDerived:write,repairDerived:repair};
}
function nfServer_(d,{http=false}={}){
 const s=nfState_(d),p=d.properties;nfAssert_(nfRoute_(d),"NOT_READY");const config=p03gConfig_(p),store=nfStore_(d,s),raw=nfDrive_(d,{lazy:true}),port={...raw,...nfPreviewStore_(store,raw),withLock:fn=>raw.withLock(()=>{nfAssert_(nfRoute_(d)&&nfSame_(nfState_(d),s)&&p.get("P03L_INIT")==="COMPLETE"&&(!http||p03gHttpEnabled_(p)),"DISABLED");return fn()})};
 return createP03gServer_({mode:"LIVE_PRIVATE",authPolicy:"GOOGLE_BOUND",deferMedia:true,cacheAuth:true,deltaViews:true,...nfCapacity_(p),...(nfLargeEnabled_(p)?{largeMediaFactory:nfLargeFactory_(d,store,raw)}:{}),storageQuota:d.storageQuota,binaryTransfer:d.binaryTransfer,backupControl:(action,payload)=>{const r=nfBackup_(d,s).control(action,payload);if(r.ok&&action==="request")try{nfBackupContinuation_(d)}catch{}return r},stagePortFactory:port=>nyanzLiveStage_.createNativeStagePort({port,store}),journalFactory:cfg=>nyanzLiveJournal_.createNativeFirestoreJournal({...cfg,store,leanHead:true}),port,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,uuid:d.uuid,now:d.nowMs,authEnv:{config,sessionTouchInterval:60,retainVerifiedEmail:true,driveGrants:liveSessionDriveGrants_(d,config),hash:d.sessionHash,equal:(a,b)=>{if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0},derive:x=>d.derive(x,config.seed),exchange:(code,verifier)=>liveVerifiedExchange_(d,config,code,verifier,{driveGrant:true})}})
}
function nfBackupTick_(d){try{nfAssert_(nfRoute_(d)&&p03gHttpEnabled_(d.properties),"DISABLED");nfDailyMaintenance_(d);const due=nfBackupDue_(nfBackupState_(d.properties),d.nowMs());const r=due?nfBackup_(d,nfState_(d),{worker:true}).tick():{ok:true,code:"NOT_DUE"};nfLock_(d.lock,()=>nfBackupContinuation_(d));return r}catch(e){return nfError_(e)}}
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
function nfSelectionAdapter_(d){return nfArchiveAdapter_(d,livePortableFolder_(d,"P03L_FS_ARCHIVE_ROOT_ID",false,"NyanzManager-FirestoreArchive-LIVE"))}
function nfPackSelection_(d,selection){if(selection===null)return {selection:null};const raw=JSON.stringify(selection),digest=d.hash(raw),name="nyanz-selection-"+digest+".json";const adapter=nfSelectionAdapter_(d);adapter.putText(name,raw);nfAssert_(adapter.readText(name)===raw,"WRITE_FAILED");return {selectionRef:digest}}
function nfReadSelection_(d,plan){if(Object.hasOwn(plan,"selection"))return plan.selection;nfAssert_(/^[a-f0-9]{64}$/.test(plan.selectionRef||""));const raw=nfSelectionAdapter_(d).readText("nyanz-selection-"+plan.selectionRef+".json");nfAssert_(typeof raw==="string"&&d.hash(raw)===plan.selectionRef);const selection=JSON.parse(raw);nfAssert_(Array.isArray(selection)&&selection.length>0&&selection.every(x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x))&&new Set(selection).size===selection.length);return selection}
function nfPrepareRecovery_(d,selected=false){
 return nfLock_(d.lock,()=>{const p=d.properties,s=nfState_(d),old=nfRecoveryState_(d);nfAssert_(nfRoute_(d)&&(!old||old.phase==="complete"||old.phase==="cancelled"),"NOT_READY");
 const backup=JSON.parse(p.get("P03L_FS_BACKUP_STATE")||"null");nfAssert_(backup&&Array.isArray(backup.history)&&backup.history.length,"BACKUP_REQUIRED");
 const plan=backup.restorePlan??null,selection=plan?nfReadSelection_(d,plan):null;nfAssert_(!plan||(selected?Array.isArray(selection)&&selection.length>0:selection===null),"RESTORE_PLAN_EXISTS");const last=plan??(selected?null:backup.history.at(-1));
 nfAssert_(last&&(!selected||Array.isArray(selection)&&selection.length>0),"BACKUP_REQUIRED");
 const state={phase:"restore",namespace:"native_"+nfUid_(d),project:s.project,run:last.run,backupGeneration:last.backupGeneration,...(selected?(plan.selectionRef?{selectionRef:plan.selectionRef}:nfPackSelection_(d,selection)):{selection:null}),root:null,proof:null};
 nfAssert_(state.namespace!==s.namespace&&state.namespace!==s.restoreNamespace,"UNSAFE_ROOT");
 p.remove("P03L_FS_RECOVERY_ROOT_ID");p.remove("P03L_FS_RECOVERY_ENABLE");p.set("P03L_FS_RECOVERY_STATE",JSON.stringify(state));return nfOk_({phase:state.phase,backupGeneration:state.backupGeneration})})
}
function nfRecoveryStep_(d){
 const p=d.properties,s=nfState_(d),r=nfRecoveryState_(d);nfAssert_(nfRoute_(d)&&r?.phase==="restore"&&r.project===s.project&&r.namespace!==s.namespace&&r.namespace!==s.restoreNamespace,"NOT_READY");
 const archive=nfArchive_(d,s);if(!r.root){const check=archive.verifyReady(r.run);if(!check.ok)return check}
 const root=livePortableFolder_(d,"P03L_FS_RECOVERY_ROOT_ID",true,"NyanzManager-FirestoreRecovery-LIVE");
 nfAssert_(![s.archiveId,s.restoreId,s.sourceId].includes(root)&&(!r.root||r.root===root),"UNSAFE_ROOT");r.root=root;
 nfLock_(d.lock,()=>{p.set("P03L_FS_RECOVERY_ENABLE","LIVE_PRIVATE");p.set("P03L_FS_RECOVERY_STATE",JSON.stringify(r))});
 const port=nfDrive_(d,{restoreId:root,recovery:true}),store=nfStore_(d,s,r.namespace),journal=nfJournal_(d,s,port,store),z=archive.restoreStep({run:r.run,destinationId:root,destinationJournal:journal,emptyDestination:()=>store.query().length===0&&d.drive.empty(root),selection:nfReadSelection_(d,r),...(nfLargeEnabled_(p)?{restoreOriginal:(raw,m)=>nfCopyVerified_(d,s.archiveId,raw,root,"p03l-fsc-raw-"+d.hash(m.id).slice(0,40)+"."+m.ext,m)}:{})});
 if(!z.ok)return z;if(z.data.complete){const check=archive.verifyReady(r.run);if(!check.ok)return check;const actual=journal.readPortableCurrent();nfAssert_(actual.ok&&actual.data.inventory.snapshotHash===z.data.snapshotHash,"RESTORE_MISMATCH");r.phase="complete";r.proof={snapshotHash:actual.data.inventory.snapshotHash,mediaHash:actual.data.inventory.mediaHash};nfLock_(d.lock,()=>{p.set("P03L_FS_RECOVERY_STATE",JSON.stringify(r));const backup=JSON.parse(p.get("P03L_FS_BACKUP_STATE")||"null"),plan=backup?.restorePlan;if(plan&&plan.run===r.run&&plan.backupGeneration===r.backupGeneration&&(plan.selectionRef&&r.selectionRef?plan.selectionRef===r.selectionRef:nfSame_(nfReadSelection_(d,plan),nfReadSelection_(d,r)))){backup.restorePlan=null;p.set("P03L_FS_BACKUP_STATE",JSON.stringify(backup))}})}
 return nfOk_({phase:r.phase,complete:r.phase==="complete",progress:z.data.progress??null,total:z.data.total??null,recordsDone:z.data.recordsDone??null,recordsTotal:z.data.recordsTotal??null})
}
// Cancel only the pending intent / isolated recovery; retain every archived and restored file.
function nfCancelRecovery_(d){return nfLock_(d.lock,()=>{nfAssert_(nfRoute_(d),"NOT_READY");const p=d.properties,r=nfRecoveryState_(d),backup=JSON.parse(p.get("P03L_FS_BACKUP_STATE")||"null");if(r?.phase==="restore"){r.phase="cancelled";p.set("P03L_FS_RECOVERY_STATE",JSON.stringify(r))}if(backup?.restorePlan){backup.restorePlan=null;p.set("P03L_FS_BACKUP_STATE",JSON.stringify(backup))}return nfOk_({cancelled:true})})}
function cancelNyanzFirestoreRecovery(){return nfOwner_(nfCancelRecovery_)}
function prepareNyanzFirestoreFullRecovery(){return nfOwner_(d=>nfPrepareRecovery_(d,false))}
function prepareNyanzFirestoreSelectedRecovery(){return nfOwner_(d=>nfPrepareRecovery_(d,true))}
function stepNyanzFirestoreRecovery(){return nfOwner_(nfRecoveryStep_)}
function showNyanzFirestoreRecovery(){return nfOwner_(d=>{const r=nfRecoveryState_(d);return nfOk_({phase:r?.phase??"not_started",backupGeneration:r?.backupGeneration??null,complete:r?.phase==="complete"})})}

// Reopen the existing native store after an intentional pause, not the old Drive HEAD.
function nfResumeNative_(d){const p=d.properties,s=nfState_(d);nfAssert_(nfRoute_(d)&&p.get("P03L_HTTP_ENABLE")==="0","NOT_READY");const port=nfDrive_(d),current=nfJournal_(d,s,port).readPortableCurrent();if(!current.ok)return current;return nfLock_(d.lock,()=>{nfAssert_(nfSame_(nfState_(d),s)&&p.get(NYANZ_FS_LIVE_BACKEND_)==="NATIVE"&&p.get("P03L_HTTP_ENABLE")==="0","STALE_GENERATION");p.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");return nfOk_({phase:"active",generation:current.data.generation})})}
function resumeNyanzFirestoreLive(){const r=nfOwner_(nfResumeNative_);if(!r.ok)return r;return {...r,maintenance:installNyanzLiveMaintenance()}}


// Owner-only real-provider check. The temporary roots contain generated bytes
// exclusively and are isolated from all production and archived data.
function nfLargeSmokeCleanup_(d,roots){
 nfAssert_(Array.isArray(roots)&&roots.length<=3,"SMOKE_CLEANUP_REQUIRED");
 const protectedIds=[d.rootId,d.properties.get("P03L_FS_ARCHIVE_ROOT_ID"),d.properties.get("P03L_FS_RECOVERY_ROOT_ID"),d.properties.get("P03L_FS_RESTORE_ROOT_ID"),d.properties.get("P03L_BACKUP_ROOT_ID"),d.properties.get("P03L_RESTORE_ROOT_ID")];
 for(const item of roots){
  nfAssert_(item&&/^[A-Za-z0-9_-]{1,100}$/.test(item.id)&&/^NyanzManager-LargeCheck-[a-z0-9]{12,32}-(source|archive|restore)$/.test(item.name)&&!protectedIds.includes(item.id),"SMOKE_CLEANUP_REQUIRED");
  const headers={Authorization:"Bearer "+ScriptApp.getOAuthToken()},url="https://www.googleapis.com/drive/v3/files/"+item.id,probe=d.fetch(url+"?fields=id,name,trashed",{method:"get",headers,muteHttpExceptions:true});
  if(probe.getResponseCode()===404)continue;
  nfAssert_(probe.getResponseCode()===200,"SMOKE_CLEANUP_REQUIRED");const p=JSON.parse(probe.getContentText());nfAssert_(p.id===item.id&&p.name===item.name,"SMOKE_CLEANUP_REQUIRED");
  const folder=d.drive.folder(item.id);nfAssert_(folder.id===item.id&&folder.name===item.name&&livePrivate_(folder,d.ownerEmail),"SMOKE_CLEANUP_REQUIRED");
  const removed=d.fetch(url,{method:"delete",headers,muteHttpExceptions:true});nfAssert_([204,404].includes(removed.getResponseCode()),"SMOKE_CLEANUP_REQUIRED");
 }
}
function nfVerifyAndEnableLargeMedia_(d){
 const p=d.properties,s=nfState_(d);nfAssert_(nfRoute_(d)&&s.phase==="active"&&p03gHttpEnabled_(p),"NOT_READY");
 if(nfLargeEnabled_(p))return nfOk_({enabled:true,alreadyEnabled:true});
 const cleanupKey="P03L_LARGE_SMOKE_ROOTS",stale=p.get(cleanupKey);if(stale){nfLargeSmokeCleanup_(d,JSON.parse(stale));p.remove(cleanupKey)}
 const roots=[],tag=nfUid_(d),size=25*1024*1024+17,unit=2*1024*1024,transfer=nfTransfer_(d);
 const makeRoot=role=>{const name="NyanzManager-LargeCheck-"+tag+"-"+role,folder=DriveApp.createFolder(name),id=folder.getId();roots.push({id,name});p.set(cleanupKey,JSON.stringify(roots));const v=d.drive.folder(id);nfAssert_(v.id===id&&v.name===name&&livePrivate_(v,d.ownerEmail)&&d.drive.empty(id),"UNSAFE_ROOT");return id};
 const piece=(offset,length)=>{const a=new Uint8Array(length);a.fill(42);if(offset===0)a.set([37,80,68,70,45,49,46,55]);return a};
 let copyKeys=[],out=null,error=null;
 try{
  const source=makeRoot("source"),archive=makeRoot("archive"),restore=makeRoot("restore");
  const digest=nyanzLargeHash_.createIncrementalSHA256();for(let off=0;off<size;off+=unit)digest.update(piece(off,Math.min(unit,size-off)));
  const m={id:"local-smoke",name:"check.pdf",mime:"application/pdf",ext:"pdf",size,sha256:digest.digest()},spec={fileId:transfer.reserve(),rootId:source,name:"check.pdf",mime:m.mime,size,sha256:m.sha256},session=transfer.start(spec);
  let z;for(let off=0;off<size;){const bytes=piece(off,Math.min(unit,size-off));z=transfer.chunk(spec,session,off,bytes);nfAssert_(z.offset===off+bytes.length,"TRANSFER_OUTCOME_UNKNOWN");off=z.offset;if(off===unit){const confirmed=transfer.status(spec,session);nfAssert_(confirmed.offset===off&&!confirmed.complete,"TRANSFER_OUTCOME_UNKNOWN")}}
  nfAssert_(z.complete&&z.raw,"ORIGINAL_INTEGRITY");const raw=nfCheckFile_(d,source,d.drive.file(z.raw.key),spec.name,m);
  const first=transfer.range(raw,0,16).bytes,last=transfer.range(raw,size-17,17).bytes;nfAssert_(nfSame_(Array.from(first),Array.from(piece(0,16)))&&nfSame_(Array.from(last),Array.from(piece(size-17,17))),"ORIGINAL_INTEGRITY");
  const name="original-"+m.sha256+".pdf",key=(a,r,b,n)=>"P03L_COPY_"+d.hash(JSON.stringify([a,r.key,b,n])).slice(0,40);
  copyKeys.push(key(source,raw,archive,name));const backed=nfCopyVerified_(d,source,raw,archive,name,m);
  copyKeys.push(key(archive,backed,restore,"check.pdf"));const restored=nfCopyVerified_(d,archive,backed,restore,"check.pdf",m);
  nfAssert_(new Set([raw.key,backed.key,restored.key]).size===3&&restored.sha256===m.sha256,"RESTORE_MISMATCH");
  out={enabled:true,providerUpload:true,rangeRead:true,backupCopy:true,restoreCopy:true,verifiedBytes:size}
 }catch(e){error=e}
 // Never enable if cleanup or verification failed. A retry first removes
 // only the exact generated test folders recorded above.
 nfLargeSmokeCleanup_(d,roots);p.remove(cleanupKey);for(const k of copyKeys)p.remove(k);
 if(error)throw error;
 nfAssert_(out,"ORIGINAL_INTEGRITY");
 return nfLock_(d.lock,()=>{nfAssert_(nfRoute_(d)&&nfSame_(s,nfState_(d))&&p03gHttpEnabled_(p),"STALE_GENERATION");p.set("P03L_LARGE_MEDIA_ENABLE","VERIFIED");return nfOk_(out)})
}
function verifyAndEnableNyanzLargeMedia(){return nfOwner_(nfVerifyAndEnableLargeMedia_)}
