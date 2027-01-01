// Offline authenticated command gateway. Fixture accounts only.
// Not a deployed API. The request lock must also serialize all auth mutations
// (login/revocation/logout) in any future server adapter; journal lock is separate.
const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),own=(x,k)=>Object.hasOwn(x,k),exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>own(x,k));
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x),revision=x=>Number.isSafeInteger(x)&&x>=0;
const core=["cat","hospital","visit","chartNumber"],medical=["medicine","examinationType","appointmentPurpose","examination","concern","appointment","membership","examinationPlan","calendarEvent"],notes=["folder","tag","template","note"],types=[...core,...medical,...notes],actions=["record.list","record.get","record.page","record.searchPage","record.historyPage","record.create","record.update","settings.get","settings.update","operation.status","trash.list","trash.delete","trash.restore","trash.purgePreview","trash.purge","relation.list","relation.link","relation.unlink","tags.get","tags.set","tags.merge","tags.remove","settings.mark","folder.remove","template.remove","concern.append","concern.editEntry","benefit.list","benefit.use","plan.createRecord","appointment.createVisit","notification.list","notification.settings.get","notification.settings.update","notification.settings.reset","notification.mark","notification.markAll","media.begin","media.chunk","media.finish","media.discard","media.info","media.read","media.upload","media.readNative","media.limits","media.thumbnail.get","media.thumbnail.put","storage.usage","storage.auditStatus","backup.status","backup.request","backup.schedule","push.status","push.register","push.remove","push.prefs","push.test","backup.restoreList","backup.restorePreview","backup.restorePlan","backup.exportManifest","backup.exportSnapshot","backup.exportOriginal","conflict.list","conflict.get","draft.list","draft.get","draft.save","draft.remove","draft.submit","note.duplicate","record.move","settings.moveFavorite","settings.rememberSearch","cat.appearance","view.load"];
const ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code});
const clone=x=>JSON.parse(JSON.stringify(x));
function safe(x,depth=0){if(depth>40)return false;if(x===null||typeof x==="boolean")return true;if(typeof x==="number")return Number.isFinite(x);if(typeof x==="string")return x.length<=262144;if(Array.isArray(x))return x.length<=10000&&x.every(v=>safe(v,depth+1));return plain(x)&&Object.keys(x).length<=1000&&Object.keys(x).every(k=>!["__proto__","prototype","constructor"].includes(k)&&safe(x[k],depth+1))}
function createCommandGateway({auth,journal,makeData,withRequestLock,mode,byteSize,detectMedia,staging=null,now=()=>Date.now(),deferMedia=false,storageQuota=null,deltaViews=false,backupControl=null,thumbnailStore=null,hashBytes=null,binaryTransfer=null,prepareVisit=null,makeNotifications=null,largeMedia=null,maxStageBytes=24*1024*1024}){
 if(mode!=="SYNTHETIC_ONLY"||typeof withRequestLock!=="function")throw Error("DISABLED");
 // Private staging is deliberately volatile until a record commits the original.
 const volatilePending=new Map(),chunkLimit=65536,uploadChunkLimit=131072,fileLimit=journal.mediaLimits?.maxFile??12*1024*1024,stageLimit=maxStageBytes,totalLimit=journal.mediaLimits?.maxCommittedBytes??stageLimit,countLimit=journal.mediaLimits?.maxCommittedCount??100;
 const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
 const meta=m=>({id:m.id,name:m.name,mime:m.mime,ext:m.ext,size:m.size??m.bytes.length});
 function notificationCommand(n,actor,action,p,version){
  if(action==="notification.list"){if(!exact(p,["unreadOnly"])||typeof p.unreadOnly!=="boolean")return no("VALIDATION_ERROR");return n.list(actor,p.unreadOnly)}
  if(action==="notification.settings.get"){if(!exact(p,[]))return no("VALIDATION_ERROR");return n.getSettings(actor)}
  if(action==="notification.mark"){if(!exact(p,["id"])||!id(p.id))return no("VALIDATION_ERROR");return n.mark(actor,p.id)}
  const update=action==="notification.settings.update";
  if(!exact(p,update?["expectedGeneration","patches"]:["expectedGeneration"])||!revision(p.expectedGeneration)||update&&(!plain(p.patches)||!Object.keys(p.patches).length||Object.values(p.patches).some(x=>!plain(x)||!Object.keys(x).length)))return no("VALIDATION_ERROR");
  if(p.expectedGeneration!==version)return no("STALE_NOTIFICATION_GENERATION");
  return update?n.setMany(actor,p.patches):action==="notification.settings.reset"?n.reset(actor):n.markAll(actor)
 }
 function locate(s,op){const a=[["domain",s.domain.operations],["medical",s.medical.ops],["notes",s.notes.ops]].filter(([k,m])=>own(m,op));if(a.length>1)throw Error("INTEGRITY_ERROR");if(!a.length)return null;const [kind,m]=a[0],entry=m[op],sig=JSON.parse(entry.signature);return {kind,entry,sig}}
 function resultOf(entry){const r=entry.result;return r.ok?ok(clone(r.item??r.data??null)):no(r.code==="CONFLICT"?"CONFLICT":r.code||"VALIDATION_ERROR")}
 function target(x){return exact(x,["type","id"])&&[...types,"benefitUse"].includes(x.type)&&id(x.id)}
 function readCommittedMedia(action,p,generation,originalRow,actor){
     if(action==="media.openDrive"){if(!exact(p,["id"]))return no("VALIDATION_ERROR");if(!originalRow)return no("NOT_FOUND");return typeof journal.readOriginalLink==="function"?journal.readOriginalLink(originalRow.id,generation,actor):no("NOT_IMPLEMENTED")}
     if(action==="media.thumbnail.get"||action==="media.thumbnail.put"){
      const put=action==="media.thumbnail.put";
      if(!exact(p,put?["id","hex"]:["id"]))return no("VALIDATION_ERROR");
      const original=originalRow;
      if(!original)return no("NOT_FOUND");
      if(!original.mime.startsWith("image/")&&original.mime!=="application/pdf"&&!original.mime.startsWith("video/"))return no("MEDIA_TYPE");
      if(put&&!original.mime.startsWith("image/")&&!original.mime.startsWith("video/"))return no("MEDIA_TYPE");
      if(!thumbnailStore||!original.sha256)return no("NOT_IMPLEMENTED");
      const validHex=v=>typeof v==="string"&&v.length>=12&&v.length<=98304&&v.length%2===0&&/^[a-f0-9]+$/.test(v);
      const previewType=v=>{const sample=v.length>70?v.slice(0,66)+v.slice(-4):v,b=new Uint8Array(sample.length/2);for(let i=0;i<b.length;i++)b[i]=parseInt(sample.slice(i*2,i*2+2),16);return detectMedia(b)?.mime};
      const jpeg=v=>validHex(v)&&previewType(v)==="image/jpeg";
      try{
       const key=thumbnailStore.hash(JSON.stringify([original.id,original.sha256])),parse=raw=>{
        if(raw===null)return null;const v=JSON.parse(raw);
        if(v?.schema===2){if(!exact(v,["schema","originalId","originalSha","mime","hex","sha256"])||!["image/jpeg","image/png"].includes(v.mime)||typeof v.hex!=="string"||v.hex.length<12||v.hex.length>262144||v.hex.length%2||!/^[a-f0-9]+$/.test(v.hex))throw Error("INTEGRITY_ERROR")}else if(!exact(v,["schema","originalId","originalSha","hex","sha256"])||v.schema!==1||!jpeg(v.hex))throw Error("INTEGRITY_ERROR");if(v.originalId!==original.id||v.originalSha!==original.sha256||previewType(v.hex)!==(v.mime??"image/jpeg")||thumbnailStore.hash(v.hex)!==v.sha256)throw Error("INTEGRITY_ERROR");
        return v;
       };
       let raw=null,v=null,repair=false;
       try{raw=thumbnailStore.read(key)}catch(e){if(e.message!=="INTEGRITY_ERROR"||typeof thumbnailStore.repair!=="function")throw e;repair=true}
       if(!repair)try{v=parse(raw)}catch(e){if(typeof thumbnailStore.repair!=="function")throw e;repair=true}
       const save=proposed=>parse((repair?thumbnailStore.repair:thumbnailStore.write)(key,JSON.stringify(proposed)));
       if(!v&&put){if(!jpeg(p.hex))return no("MEDIA_TYPE");const proposed={schema:1,originalId:original.id,originalSha:original.sha256,hex:p.hex,sha256:thumbnailStore.hash(p.hex)};v=save(proposed)}
       if(!v&&!put&&typeof journal.readOriginalThumbnail==="function"){const z=journal.readOriginalThumbnail(original.id,generation);if(z.ok){const h=hex(z.data.bytes),sha256=thumbnailStore.hash(h),proposed={schema:2,originalId:original.id,originalSha:original.sha256,mime:z.data.mime,hex:h,sha256};if(thumbnailStore.cacheProvider===true)try{save(proposed)}catch{}return ok({id:original.id,mime:z.data.mime,hex:h,sha256})}if(!["THUMBNAIL_NOT_FOUND","NOT_IMPLEMENTED"].includes(z.code))return z}
       if(!v)return no("THUMBNAIL_NOT_FOUND");
       return ok({id:original.id,mime:v.mime??"image/jpeg",hex:v.hex,sha256:v.sha256});
      }catch(e){return no(["NOT_IMPLEMENTED","FIRESTORE_QUOTA","FIRESTORE_ACCESS"].includes(e.message)?e.message:"THUMBNAIL_UNAVAILABLE")}
     }
     if(action==="media.readLarge"){
      if(!largeMedia||!binaryTransfer||!exact(p,["id","offset","length"])||!revision(p.offset)||!Number.isSafeInteger(p.length)||p.length<1||p.length>(journal.mediaLimits?.rangeReadLimit??2*1024*1024))return no("VALIDATION_ERROR");
      const x=originalRow;if(!x)return no("NOT_FOUND");if(p.offset>=x.size||typeof journal.readOriginalRange!=="function")return no("VALIDATION_ERROR");
      const z=journal.readOriginalRange(x.id,generation,p.offset,p.length);if(!z.ok)return z;return ok({...meta(x),sha256:x.sha256,offset:p.offset,base64:binaryTransfer.encode(z.data.bytes),eof:p.offset+z.data.bytes.length===x.size});
     }
     if(action==="media.readNative"){
      if(!binaryTransfer||!journal.mediaLimits?.nativeOriginals)return no("NOT_IMPLEMENTED");if(!exact(p,["id"]))return no("VALIDATION_ERROR");const x=originalRow;if(!x)return no("NOT_FOUND");if(x.size>24*1024*1024)return no("RANGE_REQUIRED");const z=typeof journal.readOriginalForDisplay==="function"?journal.readOriginalForDisplay(x.id,generation):journal.readOriginal(x.id,generation);if(!z.ok)return z;return ok({...meta(x),sha256:x.sha256,base64:binaryTransfer.encode(z.data.bytes)})
     }
     if(action==="media.info"||action==="media.read"){
      // Only committed originals can be read across the two household accounts.
      if(!exact(p,action==="media.info"?["id"]:["id","offset","length"]))return no("VALIDATION_ERROR");
      const x=originalRow;if(!x)return no("NOT_FOUND");
      if(action==="media.info")return ok({...meta(x),...(deferMedia&&x.sha256?{sha256:x.sha256,readChunkLimit:131072}:{})});
      const size=x.size??x.bytes.length;if(!revision(p.offset)||!Number.isInteger(p.length)||p.length<1||p.length>(deferMedia?131072:chunkLimit)||p.offset>=size)return no("VALIDATION_ERROR");
      const end=Math.min(size,p.offset+p.length);if(deferMedia){const r=journal.readOriginalRange(x.id,generation,p.offset,p.length);if(!r.ok)return r;return ok({id:x.id,offset:p.offset,hex:hex(r.data.bytes),eof:end===size})}return ok({id:x.id,offset:p.offset,hex:hex(x.bytes.subarray(p.offset,end)),eof:end===size});
     }
  return no("NOT_IMPLEMENTED");
 }
 function dispatch(r,options={}){
  try{
   const large=!!largeMedia&&["media.large.begin","media.large.chunk","media.large.status","media.large.finish"].includes(r?.action),direct=r?.action==="media.upload"&&binaryTransfer&&staging?.native||large&&r.action==="media.large.chunk";
   if(!exact(r,["apiVersion","requestId","action","auth","payload"])||r.apiVersion!==1||!id(r.requestId)||!plain(r.payload)||!safe(direct?{...r,payload:{...r.payload,base64:""}}:r)||(!direct&&byteSize(JSON.stringify(r))>512*1024))return no("VALIDATION_ERROR");
   if(!actions.includes(r.action)&&!large&&!(largeMedia&&r.action==="media.readLarge")&&!(journal.mediaLimits?.directView===true&&r.action==="media.openDrive")&&!(r.action==="media.preview.batch"&&typeof journal.readMediaItemsCurrent==="function"&&binaryTransfer))return no("NOT_IMPLEMENTED");
   if(typeof r.auth!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(r.auth))return no("UNAUTHENTICATED");
   return withRequestLock(()=>{
    const a=auth.dispatch({apiVersion:1,action:"session.me",auth:r.auth,payload:{}});if(!a.ok)return no(a.code||"UNAUTHENTICATED");
    const u=a.data?.user,actor=u?.userId;
    // No arbitrary user-ID substitution, no role supplied by caller.
    if(!((actor==="fixture-admin"&&u.role==="admin")||(actor==="fixture-member"&&u.role==="member")))return no("FORBIDDEN");
    if(large)return largeMedia.handle(actor,r.action,r.payload);
    let p=r.payload,submitted=null;
    if(options.nativeNotificationOnly||r.action.startsWith("notification.")&&["notification.list","notification.settings.get"].includes(r.action)){
     if(typeof journal.tryNotificationCommand==="function"&&typeof makeNotifications==="function"){
      const read=r.action==="notification.list"||r.action==="notification.settings.get";
      const fast=journal.tryNotificationCommand({actor,action:r.action,payload:p,deltaBase:options.deltaBase??null,notificationPatch:options.notificationPatch===true,prepare:state=>{
       const n=makeNotifications(state),result=notificationCommand(n,actor,r.action,p,state.generation);if(!result.ok)return result;return {ok:true,result:result.data,...(read?{}:{snapshot:n.snapshot()})}
      }});
      if(fast.ok){const x=fast.data,data={generation:x.generation,notificationGeneration:x.notificationGeneration,...(read?(r.action==="notification.list"?x.result:{settings:x.result}):{result:x.result})};return {...ok(data),...(options.deltaBase!==null&&options.deltaBase!==undefined&&x.delta?{viewDelta:x.delta}:{})}}
      if(fast.code!=="NOT_IMPLEMENTED")return fast;
     }
     if(options.nativeNotificationOnly)return no("FAST_PATH_UNAVAILABLE");
    }
    if(options.nativeSettingsOnly){
     if(typeof journal.trySettingsWrite!=="function")return no("FAST_PATH_UNAVAILABLE");
     const op=p.operationId,rev=p.expectedRevision,action=r.action,dependencies=[];
     if(!id(op)||!revision(rev))return no("VALIDATION_ERROR");
     let req;
     if(action==="settings.update"){
      if(!exact(p,["operationId","expectedRevision","patch"])||!plain(p.patch))return no("VALIDATION_ERROR");
      if(own(p.patch,"userProfile"))return no("FAST_PATH_UNAVAILABLE");
      if(own(p.patch,"savedSearches")){if(!Array.isArray(p.patch.savedSearches)||p.patch.savedSearches.length>30)return no("VALIDATION_ERROR");for(const q of p.patch.savedSearches){if(!Array.isArray(q?.catIds)||!Array.isArray(q?.filters?.tagIds))return no("VALIDATION_ERROR");for(const key of q.catIds){if(!id(key))return no("VALIDATION_ERROR");dependencies.push({type:"cat",id:key})}for(const key of q.filters.tagIds){if(!id(key))return no("VALIDATION_ERROR");dependencies.push({type:"tag",id:key})}if(q.filters.hospitalId){if(!id(q.filters.hospitalId))return no("VALIDATION_ERROR");dependencies.push({type:"hospital",id:q.filters.hospitalId})}}}
      req={operationId:op,revision:rev,patch:p.patch};
     }else if(action==="settings.rememberSearch"){
      if(!exact(p,["operationId","expectedRevision","keywords"])||rev<1||typeof p.keywords!=="string"||!p.keywords.trim()||p.keywords.length>1000)return no("VALIDATION_ERROR");req={operationId:op,revision:rev,keywords:p.keywords};
     }else if(action==="settings.mark"){
      if(!exact(p,["operationId","expectedRevision","kind","target","enabled"])||!["favorite","pin"].includes(p.kind)||!target(p.target)||typeof p.enabled!=="boolean")return no("VALIDATION_ERROR");req={operationId:op,revision:rev,kind:p.kind,target:{type:p.target.type,id:p.target.id},enabled:p.enabled};dependencies.push(req.target);
     }else if(action==="settings.moveFavorite"){
      if(!exact(p,["operationId","target","expectedRevision","direction"])||rev<1||!target(p.target)||![-1,1].includes(p.direction))return no("VALIDATION_ERROR");req={operationId:op,revision:rev,target:{type:p.target.type,id:p.target.id},direction:p.direction};dependencies.push(req.target);
     }else return no("FAST_PATH_UNAVAILABLE");
     const fast=journal.trySettingsWrite({actor,req,dependencies,deltaBase:options.deltaBase??null,prepare:snapshot=>{
      const api=makeData(snapshot,actor,()=>null),r=req.target?api.get(req.target.type,req.target.id):null;
      const result=action==="settings.update"?api.updateSettings(req.patch,rev,op):action==="settings.rememberSearch"?api.rememberSearch(req.keywords,op,rev):!r?no("NOT_FOUND"):action==="settings.mark"?api.setMark(r,req.kind,req.enabled,rev,op):api.moveFavorite(r,req.direction,op,rev);
      if(!result.ok)return result;const next=api.snapshot(),entry=locate(next,op);return entry?{ok:true,snapshot:next,entry:entry.entry}:no("INTEGRITY_ERROR");
     }});
     if(fast.code==="NOT_IMPLEMENTED")return no("FAST_PATH_UNAVAILABLE");if(!fast.ok)return fast;
     return {...resultOf(fast.data.entry),...(options.deltaBase!==null&&options.deltaBase!==undefined?{viewDelta:fast.data.delta}:{})};
    }
    if(["trash.delete","trash.restore"].includes(r.action)&&typeof journal.tryTrashWrite==="function"){
     if(!exact(p,["operationId","target","expectedRevision"])||!target(p.target)||!id(p.operationId)||!revision(p.expectedRevision))return no("VALIDATION_ERROR");
     const {type,id:key}=p.target,restore=r.action==="trash.restore",op=p.operationId,t=now();
     const fast=journal.tryTrashWrite({actor,type,key,revision:p.expectedRevision,operationId:op,restore,deltaBase:options.deltaBase??null,prepare:snapshot=>{
      const api=makeData(snapshot,actor,()=>null),row=restore?api.trash().find(x=>x.type===type&&x.id===key):api.get(type,key);if(!row)return no("NOT_FOUND");const result=api.trashChange({...row,revision:p.expectedRevision},restore,op);if(!result.ok)return result;
      const targetType=type==="benefitUse"?"membership":type,targetId=type==="benefitUse"?row.membershipId:key;
      if(api.visible.includes(targetType)&&id(targetId)){const n=api.notifications.generate([{kind:"other_update",occurrenceId:op,at:t,recipients:["fixture-admin","fixture-member"],actor,target:api.get(targetType,targetId)?{type:targetType,id:targetId}:null}]);if(!n.ok)throw Error("INTEGRITY_ERROR")}
      const next=api.snapshot(),entry=locate(next,op);return entry?{ok:true,snapshot:next,entry:entry.entry}:no("INTEGRITY_ERROR")
     }});if(fast.ok)return fast.data.delta?{...resultOf(fast.data.entry),viewDelta:fast.data.delta}:resultOf(fast.data);if(fast.code!=="NOT_IMPLEMENTED")return fast;
    }
    if(options.nativeFastOnly){
     const entryCommand=["concern.append","concern.editEntry"].includes(r.action),create=r.action==="record.create",type=entryCommand?"concern":create?p.type:p.target?.type;
     if(!["visit","examination","note","concern","appointment","examinationPlan","calendarEvent","medicine","examinationType","appointmentPurpose","cat","hospital","chartNumber","membership","folder","tag","template"].includes(type)||!entryCommand&&!create&&r.action!=="record.update"||typeof journal.tryRecordWrite!=="function")return no("FAST_PATH_UNAVAILABLE");
     const initialTags=create&&own(p,"initialTagIds")?p.initialTagIds:null;if(initialTags!==null&&(type==="note"||!["cat","hospital","visit","examination","concern","appointment","membership","examinationPlan","calendarEvent","medicine"].includes(type)||!id(p.operationId)||p.operationId.length>90||!Array.isArray(initialTags)||!initialTags.length||initialTags.length>100||!initialTags.every(id)||new Set(initialTags).size!==initialTags.length))return no("VALIDATION_ERROR");
     if(entryCommand){const edit=r.action==="concern.editEntry";if(!exact(p,["operationId","id","expectedRevision","body","occurredAt",...(edit?["entryId"]:[])])||!id(p.operationId)||!id(p.id)||!revision(p.expectedRevision)||p.expectedRevision<1||edit&&!id(p.entryId)||!(typeof p.body==="string"||plain(p.body))||!(p.occurredAt===null||typeof p.occurredAt==="string"))return no("VALIDATION_ERROR")}
     else if((create?!exact(p,["operationId","type","fields",...(initialTags!==null?["initialTagIds"]:[])]):!exact(p,["operationId","target","expectedRevision","fields"])||!target(p.target)||!revision(p.expectedRevision)||p.expectedRevision<1)||!id(p.operationId)||!plain(p.fields)||own(p.fields,"primaryDoctorSnapshot"))return no("VALIDATION_ERROR");
     const req={type,id:entryCommand?p.id:create?null:p.target.id,revision:create?0:p.expectedRevision,operationId:p.operationId,payload:entryCommand?{body:p.body,occurredAt:p.occurredAt,...(r.action==="concern.editEntry"?{entryId:p.entryId}:{})}:p.fields},t=now();
     let fastPending=null;const resolveStaged=key=>{if(!key.startsWith("local-"+actor+"-"))return null;if(fastPending===null)fastPending=staging?.open().pending??volatilePending;const m=fastPending.get(key);return m?.id===key&&m.actor===actor&&m.ready&&Number.isFinite(m.touched)&&t-m.touched<=3600000?m:null};
     const fast=journal.tryRecordWrite({actor,req,command:entryCommand?r.action:null,deltaBase:options.deltaBase??null,resolveStaged,initialTags,prepare:(snapshot,lookup,recordCounts)=>{
      const api=makeData(snapshot,actor,lookup,recordCounts),old=req.id===null?null:api.get(req.type,req.id);
      if(req.id!==null&&!old)return no("NOT_FOUND");
      const result=entryCommand?(r.action==="concern.append"?api.appendConcern({...old,revision:req.revision},req.payload.body,req.payload.occurredAt,req.operationId):api.editConcernEntry({...old,revision:req.revision},req.payload.entryId,req.payload.body,req.payload.occurredAt,req.operationId)):api.save(req.type,req.payload,old?{...old,revision:req.revision}:null,req.operationId);
      if(!result.ok)return result;
      const record=result.item??result.data;if(initialTags!==null){const assigned=api.setRecordTags(record,initialTags,0,req.operationId+"-tags");if(!assigned.ok)return assigned}if(api.visible.includes(record.type)){const notice=api.notifications.generate([{kind:"other_update",occurrenceId:req.operationId,at:t,recipients:["fixture-admin","fixture-member"],actor,target:{type:record.type,id:record.id}}]);if(!notice.ok)throw Error("INTEGRITY_ERROR")}
      const next=api.snapshot(),entry=locate(next,req.operationId);if(initialTags!==null){const tag=locate(next,req.operationId+"-tags");if(!entry||tag?.kind!=="notes"||tag.sig.actor!==actor||tag.entry.result.data?.target?.id!==record.id)return no("INTEGRITY_ERROR");entry.entry.signature=JSON.stringify({actor,taggedCreate:req,tagIds:initialTags});tag.entry.signature=JSON.stringify({actor,internalFor:req.operationId})}return entry?{ok:true,snapshot:next,entry:entry.entry}:no("INTEGRITY_ERROR");
     }});
     if(["NOT_IMPLEMENTED","INVALID_REFERENCE"].includes(fast.code))return no("FAST_PATH_UNAVAILABLE");if(!fast.ok)return fast;
     return {...resultOf(fast.data.entry),...(options.deltaBase!==null&&options.deltaBase!==undefined?{viewDelta:fast.data.delta}:{})};
    }
    if(options.fastOnly){
     const create=r.action==="record.create";
     if((create?p.type!=="visit"||own(p,"initialTagIds"):r.action!=="record.update"||p.target?.type!=="visit")||typeof journal.tryVisitUpdate!=="function"||typeof prepareVisit!=="function")return no("FAST_PATH_UNAVAILABLE");
     if((create?!exact(p,["operationId","type","fields"]):!exact(p,["operationId","target","expectedRevision","fields"])||!target(p.target)||!revision(p.expectedRevision)||p.expectedRevision<1)||!id(p.operationId)||!plain(p.fields)||own(p.fields,"primaryDoctorSnapshot"))return no("VALIDATION_ERROR");
     const req={type:"visit",id:create?null:p.target.id,revision:create?0:p.expectedRevision,operationId:p.operationId,payload:p.fields},t=now();
     const fast=journal.tryVisitUpdate({actor,req,deltaBase:options.deltaBase??null,prepare:(snapshot,lookup)=>prepareVisit(snapshot,actor,req,lookup,t)});
     if(fast.code==="NOT_IMPLEMENTED")return no("FAST_PATH_UNAVAILABLE");if(!fast.ok)return fast;
     return {...resultOf(fast.data.entry),...(options.deltaBase!==null&&options.deltaBase!==undefined?{viewDelta:fast.data.delta}:{})};
    }
    if(["backup.exportManifest","backup.exportSnapshot","backup.exportOriginal"].includes(r.action)){
     if(u.role!=="admin")return no("FORBIDDEN");
     if(typeof backupControl!=="function")return no("NOT_IMPLEMENTED");
     if(r.action==="backup.exportManifest"){if(!exact(p,[]))return no("VALIDATION_ERROR");return backupControl("exportManifest",p)}
     const original=r.action==="backup.exportOriginal";
     if(!exact(p,original?["generation","id","offset"]:["generation","offset"])||!revision(p.generation)||!revision(p.offset)||original&&!id(p.id))return no("VALIDATION_ERROR");
     return backupControl(original?"exportOriginal":"exportSnapshot",p);
    }
    if(["backup.restoreList","backup.restorePreview","backup.restorePlan"].includes(r.action)){
     if(u.role!=="admin")return no("FORBIDDEN");
     if(typeof backupControl!=="function")return no("NOT_IMPLEMENTED");
     const list=r.action==="backup.restoreList";
     if(list){if(!exact(p,["offset","limit","generation"])||!revision(p.offset)||!revision(p.limit)||p.limit<1||p.limit>30||!(p.generation===null||revision(p.generation)))return no("VALIDATION_ERROR")}
     else if(!exact(p,["selection","generation"])||!revision(p.generation)||!(p.selection===null||Array.isArray(p.selection)&&p.selection.length>=1&&p.selection.length<=50&&p.selection.every(id)&&new Set(p.selection).size===p.selection.length))return no("VALIDATION_ERROR");
     return backupControl(list?"restoreList":r.action==="backup.restorePreview"?"restorePreview":"restorePlan",p);
    }
    if(r.action==="backup.schedule"){
     if(u.role!=="admin")return no("FORBIDDEN");
     if(!exact(p,["schedule"])||!["off","daily","weekly","monthly"].includes(p.schedule))return no("VALIDATION_ERROR");
     return typeof backupControl==="function"?backupControl("schedule",p):no("NOT_IMPLEMENTED");
    }
    if(r.action==="backup.status"||r.action==="backup.request"){
     const request=r.action==="backup.request";
     if(!exact(p,[])&&!(request&&exact(p,["fresh"])&&typeof p.fresh==="boolean"))return no("VALIDATION_ERROR");
     if(typeof backupControl!=="function")return no("NOT_IMPLEMENTED");
     if(request&&u.role!=="admin")return no("FORBIDDEN");
     return backupControl(request?"request":"status",p);
    }
    if(r.action.startsWith("push.")){return typeof backupControl==="function"?backupControl("push",{actor,action:r.action.slice(5),payload:p}):no("NOT_IMPLEMENTED")}
    if(r.action==="storage.auditStatus"){
     if(!exact(p,[]))return no("VALIDATION_ERROR");if(typeof backupControl!=="function")return no("NOT_IMPLEMENTED");return backupControl("auditStatus");
    }
    const mediaLimits={limitsOnly:true,...(journal.trashDelta===true?{notificationPatch:true}:{}),...(journal.trashDelta===true?{trashDelta:true}:{}),...(typeof journal.readMediaItemsCurrent==="function"&&binaryTransfer?{batchPreview:true}:{}),...(journal.mediaLimits?.directView===true?{directView:true}:{}),maxFile:fileLimit,maxCommittedBytes:totalLimit,maxCommittedCount:countLimit,maxStageBytes:stageLimit,...(largeMedia?{largeUploads:true,...(largeMedia.directUploads===true?{directUploads:true}:{}),...(journal.mediaLimits?.rangeReadLimit?{rangeReadLimit:journal.mediaLimits.rangeReadLimit}:{})}:{}),...(binaryTransfer&&staging?.native&&journal.mediaLimits?.nativeOriginals?{nativeOriginals:true}:{})};
    if(r.action==="media.limits"){if(!exact(p,[]))return no("VALIDATION_ERROR");return ok({actor,mediaLimits})}
    // A matching committed generation requires no record/history reads.
    if(r.action==="view.load"&&deltaViews&&typeof journal.readGeneration==="function"&&p.includeDrafts===true&&revision(p.knownGeneration)&&(exact(p,["includeDrafts","knownGeneration"])||exact(p,["includeDrafts","knownGeneration","historyMode"])&&p.historyMode==="paged")){
     const g=journal.readGeneration();if(!g.ok)return g;if(g.data===p.knownGeneration)return ok({generation:g.data,actor,notModified:true,mediaLimits,...(p.historyMode==="paged"?{historyMode:"paged"}:{})});
    }
    if(r.action==="media.preview.batch"){
     if(!exact(p,["ids"])||!Array.isArray(p.ids)||p.ids.length<1||p.ids.length>4||new Set(p.ids).size!==p.ids.length||p.ids.some(k=>!id(k)||!k.startsWith("local-")))return no("VALIDATION_ERROR");
     const z=journal.readMediaItemsCurrent(actor,p.ids);if(!z.ok)return z;const byId=new Map(z.data.media.map(m=>[m.id,m]));
     return ok({items:p.ids.map(key=>{const m=byId.get(key);if(!m)return {id:key,...no("NOT_FOUND")};const full=m.mime.startsWith("image/")&&m.size<=1024*1024;return {id:key,original:full,...readCommittedMedia(full?"media.readNative":"media.thumbnail.get",{id:key},z.data.generation,m,actor)}})});
    }
    if(deferMedia&&["media.thumbnail.get","media.thumbnail.put","media.info","media.read","media.readNative","media.readLarge","media.openDrive"].includes(r.action)&&typeof journal.readMediaCurrent==="function"){
     if(typeof detectMedia!=="function")return no("NOT_IMPLEMENTED");if(!id(p.id)||!p.id.startsWith("local-"))return no("VALIDATION_ERROR");
     const z=typeof journal.readMediaItemCurrent==="function"?journal.readMediaItemCurrent(actor,p.id):journal.readMediaCurrent(actor);if(z.ok)return readCommittedMedia(r.action,p,z.data.generation,z.data.media.find(x=>x.id===p.id)??null,actor);if(z.code!=="NOT_IMPLEMENTED")return z;
    }
    if(r.action==="record.get"&&typeof journal.readRecordCurrent==="function"){
     if(!exact(p,["target"])||!target(p.target))return no("VALIDATION_ERROR");
     const z=journal.readRecordCurrent(p.target.type,p.target.id);
     if(z.ok)return z.data.item.deletedAt?no("NOT_FOUND"):ok(z.data);
     if(z.code!=="NOT_IMPLEMENTED"&&z.code!=="VALIDATION_ERROR")return z;
    }
    if(r.action==="trash.list"&&typeof journal.readTrashCurrent==="function"){if(!exact(p,[]))return no("VALIDATION_ERROR");const z=journal.readTrashCurrent();if(z.ok)return ok(z.data);if(z.code!=="NOT_IMPLEMENTED")return z}
    if(r.action==="record.historyPage"&&typeof journal.readHistoryCurrent==="function"){
     if(!exact(p,["offset","limit","generation","target"])||!exact(p.target,["type","id"])||![...types,"benefitUse"].includes(p.target.type)||!id(p.target.id)||!revision(p.offset)||!Number.isSafeInteger(p.limit)||p.limit<1||p.limit>30||!(p.generation===null||revision(p.generation)))return no("VALIDATION_ERROR");
     const z=journal.readHistoryCurrent({type:p.target.type,key:p.target.id,offset:p.offset,limit:p.limit,generation:p.generation});if(z.ok)return ok(z.data);if(z.code!=="NOT_IMPLEMENTED")return z;
    }
    if(r.action==="operation.status"&&typeof journal.readOperationCurrent==="function"){
     if(!exact(p,["operationId"])||!id(p.operationId))return no("VALIDATION_ERROR");
     const z=journal.readOperationCurrent(actor,p.operationId);if(z.ok)return ok({operationId:p.operationId,result:resultOf(z.data.entry),generation:z.data.generation});if(z.code!=="NOT_IMPLEMENTED")return z;
    }
    if(r.action==="settings.get"&&typeof journal.readSettingsCurrent==="function"){if(!exact(p,[]))return no("VALIDATION_ERROR");const z=journal.readSettingsCurrent(actor);return z.ok?ok(z.data):z}
    if(["draft.list","draft.get"].includes(r.action)&&typeof journal.readDraftsCurrent==="function"){const get=r.action==="draft.get";if(get?!exact(p,["id"])||!id(p.id)||["__proto__","constructor","prototype"].includes(p.id):!exact(p,[]))return no("VALIDATION_ERROR");const z=journal.readDraftsCurrent(actor,get?p.id:null);return z.ok?ok(z.data):z}
    if(["record.list","record.page"].includes(r.action)&&typeof journal.readTypeCurrent==="function"){
     const page=r.action==="record.page";if(page?!exact(p,["type","offset","limit","generation"])||!revision(p.offset)||!Number.isSafeInteger(p.limit)||p.limit<1||p.limit>30||!(p.generation===null||revision(p.generation)):!exact(p,["type"]))return no("VALIDATION_ERROR");
     if(!types.includes(p.type))return no("VALIDATION_ERROR");const z=journal.readTypeCurrent(p.type);
     if(z.ok){if(!page)return ok(z.data);const {generation,items:rows}=z.data;if(p.generation!==null&&p.generation!==generation)return no("STALE_GENERATION");let bytes=0;const items=[];for(const row of rows.slice(p.offset,p.offset+p.limit)){const n=byteSize(JSON.stringify(row));if(n>2*1024*1024)return no("PAGE_ITEM_TOO_LARGE");if(items.length&&bytes+n>2*1024*1024)break;items.push(row);bytes+=n}return ok({generation,total:rows.length,offset:p.offset,nextOffset:p.offset+items.length<rows.length?p.offset+items.length:null,items})}
     if(z.code!=="NOT_IMPLEMENTED")return z;
    }
    if(r.action==="relation.list"&&typeof journal.readRelationsCurrent==="function"){if(!exact(p,["target"])||!target(p.target))return no("VALIDATION_ERROR");const z=journal.readRelationsCurrent(p.target.type,p.target.id);if(z.ok)return ok(z.data);if(z.code!=="NOT_IMPLEMENTED")return z}
    const currentOnly=typeof journal.tryRecordWrite==="function"&&["record.list","record.page","record.searchPage","settings.get","trash.list","relation.list","tags.get","benefit.list","notification.list","notification.settings.get","draft.list","draft.get","storage.usage"].includes(r.action);
    const conflictOnly=typeof journal.readConflictsCurrent==="function"&&["conflict.list","conflict.get"].includes(r.action);
    const inventoryOnly=typeof journal.readMediaInventoryCurrent==="function"&&["storage.usage","media.upload","media.begin","media.chunk","media.finish","media.discard"].includes(r.action);
    const scoped=typeof journal.readScopedCommand==="function"?journal.readScopedCommand(actor,r.action,p):null;if(scoped&&!scoped.ok&&scoped.code!=="NOT_IMPLEMENTED")return scoped;
    const read=scoped?.ok?scoped:conflictOnly?journal.readConflictsCurrent(actor):inventoryOnly?journal.readMediaInventoryCurrent({compact:true}):(currentOnly||r.action==="view.load"&&p.historyMode==="paged"&&p.includeDrafts===true)&&typeof journal.readViewCurrent==="function"&&deferMedia?journal.readViewCurrent():journal.readCurrent(deferMedia?{metadataOnly:true}:undefined);if(!read.ok)return read;
    const {snapshot:s,generation,media=[],mediaQuota=null}=read.data,committed=new Map(media.map(m=>[m.id,m])),t=now();
    const draftState=s?.drafts||{generation:0,owners:{"fixture-admin":{},"fixture-member":{}}};
    function refs(x,out){if(!x||typeof x!=="object")return;if(own(x,"attachmentId"))out.add(x.attachmentId);for(const v of Object.values(x))refs(v,out)}
    if(r.action==="view.load"){
     const paged=p.historyMode==="paged",keys=Object.keys(p).filter(k=>k!=="historyMode");if(Object.hasOwn(p,"historyMode")&&(!paged||p.includeDrafts!==true))return no("VALIDATION_ERROR");
     const bare=Object.fromEntries(keys.map(k=>[k,p[k]]));
     if(!exact(bare,[])&&!(exact(bare,["includeDrafts"])&&p.includeDrafts===true)&&!(deltaViews&&exact(bare,["includeDrafts","knownGeneration"])&&p.includeDrafts===true&&revision(p.knownGeneration)))return no("VALIDATION_ERROR");
     if(deltaViews&&p.knownGeneration===generation)return ok({generation,actor,notModified:true,mediaLimits,...(paged?{historyMode:"paged"}:{})});
     // A negotiated lightweight projection preserves the concern status timeline.
     // Full before/after bodies remain in the journal and history page endpoint.
     const part=(x,key)=>({generation:x.generation,[key]:x[key],history:paged?(x===s.medical?x.history.filter(h=>h.type==="concern"&&h.before&&h.before.status!==h.after?.status).map(h=>({type:h.type,recordId:h.recordId,at:h.at,actor:h.actor,before:{status:h.before.status},after:{status:h.after.status,statusReason:h.after.statusReason??""}})):[]):x.history});
     const notification=s.notifications;
     const visibleMedia=new Set(),shared={domain:part(s.domain,"shards"),medical:part(s.medical,"records"),notes:part(s.notes,"records")};
     const publicProfiles=Object.fromEntries(Object.entries(s.notes.settings).map(([id,setting])=>[id,setting.userProfile??null]));
     refs(shared,visibleMedia);refs(publicProfiles,visibleMedia);refs(draftState.owners[actor],visibleMedia);
     return ok(clone({generation,actor,shared,publicProfiles,...(paged?{historyMode:"paged"}:{}),settings:s.notes.settings[actor],notification:{generation:notification.generation,sequence:notification.sequence,settings:notification.settings[actor],inbox:notification.inbox[actor]},media:media.filter(m=>visibleMedia.has(m.id)).map(meta),...(p.includeDrafts===true?{drafts:{generation,items:Object.values(draftState.owners[actor])},inlineView:true,...(journal.localSearchHistory?{localSearchHistory:true}:{}),...(deltaViews?{deltaView:true,mediaLimits,...(typeof journal.tryRecordWrite==="function"?{compactDelta:true}:{})}:{})}:{})}));
    }
    // Conflicts are private to the authenticated author. Shared projections
    // never include either user's attempted payload.
    if(r.action==="conflict.list"||r.action==="conflict.get"){
     const rows=conflictOnly?read.data.conflicts:[...s.domain.conflicts,...s.medical.conflicts,...s.notes.conflicts].filter(c=>(c.actor??c.createdBy)===actor);
     const describe=c=>({id:c.id,type:c.type,recordId:c.recordId??c.current?.id??null,at:c.at??c.createdAt,baseRevision:c.baseRevision??null,currentRevision:c.current?.revision??null});
     if(r.action==="conflict.list"){
      if(!exact(p,["offset","limit"])||!revision(p.offset)||!Number.isSafeInteger(p.limit)||p.limit<1||p.limit>30)return no("VALIDATION_ERROR");
      const sorted=rows.map(describe).sort((a,b)=>String(b.at).localeCompare(String(a.at))||a.id.localeCompare(b.id));
      return ok({generation,total:sorted.length,items:sorted.slice(p.offset,p.offset+p.limit)});
     }
     if(!exact(p,["id"])||!id(p.id))return no("VALIDATION_ERROR");
     const matches=rows.filter(c=>c.id===p.id);if(matches.length!==1)return no("NOT_FOUND");
     const c=matches[0];return ok(clone({...describe(c),current:c.current,draft:c.draft}));
    }
    if(r.action==="storage.usage"){
     if(!exact(p,[]))return no("VALIDATION_ERROR");
     const committedBytes=mediaQuota?.bytes??media.reduce((n,m)=>n+(m.size??m.bytes.length),0);let drive=null;
     if(typeof storageQuota==="function")try{const q=storageQuota();if(Number.isSafeInteger(q?.used)&&q.used>=0&&Number.isSafeInteger(q?.limit)&&q.limit>0)drive={used:q.used,limit:q.limit,free:Math.max(0,q.limit-q.used)}}catch{}
     return ok({committedBytes,committedCount:mediaQuota?.count??media.length,limits:{maxFile:fileLimit,maxCommittedBytes:totalLimit,maxCommittedCount:countLimit,maxStageBytes:stageLimit},drive,checkedAt:new Date(t).toISOString()});
    }
    let staged=null,pending=null;
    function openPending(){if(pending===null){staged=staging?.open();pending=staged?.pending||volatilePending;for(const [key,m] of pending)if(t-m.touched>3600000)pending.delete(key);if(mediaQuota){const keys=[...pending.keys()];if(id(p.uploadId)&&p.uploadId.length<=70)keys.push("local-"+actor+"-"+p.uploadId);else if(id(p.id)&&p.id.startsWith("local-"))keys.push(p.id);const z=journal.readCommittedIdsCurrent([...new Set(keys)],generation);if(!z.ok)throw Error(z.code);for(const m of z.data)committed.set(m.id,m)}for(const key of pending.keys())if(committed.has(key))pending.delete(key)}return pending}
    const persist=()=>{if(staged)staged.save()};
    const sharedRefs=new Set(),ownRefs=new Set();
    // Only formally shared records and their history grant household access.
    // Conflict copies and operation results are not published records.
    if(!inventoryOnly){for(const [k,records] of [["domain","shards"],["medical","records"],["notes","records"]]){
     refs(s[k][records],sharedRefs);refs(s[k].history,sharedRefs);
     for(const c of s[k].conflicts)if((c.actor??c.createdBy)===actor)refs(c,ownRefs);
     for(const e of Object.values(s[k][k==="domain"?"operations":"ops"]))if(JSON.parse(e.signature).actor===actor)refs(e.result,ownRefs);
    }
    for(const setting of Object.values(s.notes.settings))refs(setting.userProfile,sharedRefs);
    refs(draftState.owners[actor],ownRefs);}
    const allowed=key=>sharedRefs.has(key)||ownRefs.has(key);
    const ownPending=key=>{const m=openPending().get(key);return m?.actor===actor?m:null};
    const lookup=key=>(allowed(key)?committed.get(key):null)||(ownPending(key)?.ready?ownPending(key):null);
    if(r.action.startsWith("media.")){
     if(typeof detectMedia!=="function"||!Number.isFinite(t))return no("NOT_IMPLEMENTED");
     if(r.action==="media.upload"){
      if(!binaryTransfer||!staging?.native||typeof hashBytes!=="function")return no("NOT_IMPLEMENTED");
      if(!exact(p,["uploadId","name","mime","size","sha256","base64"])||!id(p.uploadId)||p.uploadId.length>70||typeof p.name!=="string"||p.name.length<1||p.name.length>180||/[\x00-\x1f\x7f\\/]/.test(p.name)||typeof p.mime!=="string"||!Number.isSafeInteger(p.size)||p.size<1||p.size>fileLimit||!/^[a-f0-9]{64}$/.test(p.sha256)||typeof p.base64!=="string"||p.base64.length!==4*Math.ceil(p.size/3)||/[^A-Za-z0-9+/=]/.test(p.base64))return no("VALIDATION_ERROR");
      const key="local-"+actor+"-"+p.uploadId,old=ownPending(key);
      if(committed.has(key))return no("ALREADY_COMMITTED");
      let bytes;try{bytes=binaryTransfer.decode(p.base64)}catch{return no("VALIDATION_ERROR")}
      const type=bytes instanceof Uint8Array&&bytes.length===p.size?detectMedia(bytes,p.mime):null;
      if(!type||type.mime!==p.mime||old&&hashBytes(bytes)!==p.sha256)return no("INTEGRITY_ERROR"); // New input is verified once by createComplete, before Drive write.
      if(old){if(!old.ready||!old.raw||old.name!==p.name||old.mime!==p.mime||old.size!==p.size||old.raw.sha256!==p.sha256)return no("OPERATION_MISMATCH");old.touched=t;persist();return ok(meta(old))}
      const stagedBytes=[...pending.values()].reduce((n,m)=>n+(m.size??m.bytes.length),0),committedBytes=mediaQuota?.bytes??media.reduce((n,m)=>n+(m.size??m.bytes.length),0);
      if(pending.size>=100||stagedBytes+p.size>stageLimit||pending.size+(mediaQuota?.count??committed.size)>=countLimit||stagedBytes+committedBytes+p.size>totalLimit)return no("MEDIA_LIMIT");
      const row=staged.createComplete({id:key,actor,name:p.name,mime:p.mime,size:p.size,touched:t},bytes,p.sha256);persist();return ok(meta(row));
     }
     if(r.action==="media.begin"){
      openPending();
      if(!exact(p,["uploadId","name","mime","size"])||!id(p.uploadId)||p.uploadId.length>70||typeof p.name!=="string"||p.name.length<1||p.name.length>180||/[\x00-\x1f\x7f\\/]/.test(p.name)||!["image/png","image/jpeg","image/gif","image/heic","image/heif","image/avif","application/pdf","video/mp4","video/quicktime","audio/mp4"].includes(p.mime)||!Number.isSafeInteger(p.size)||p.size<1||p.size>fileLimit)return no("VALIDATION_ERROR");
      const key="local-"+actor+"-"+p.uploadId,old=ownPending(key);
      if(committed.has(key))return no("ALREADY_COMMITTED");
      if(old){if(old.name!==p.name||old.mime!==p.mime||(old.size??old.bytes.length)!==p.size)return no("OPERATION_MISMATCH");old.touched=t;persist();return ok({id:key,received:old.received,ready:old.ready,chunkLimit:uploadChunkLimit})}
      const stagedBytes=[...pending.values()].reduce((n,m)=>n+(m.size??m.bytes.length),0),committedBytes=mediaQuota?.bytes??media.reduce((n,m)=>n+(m.size??m.bytes.length),0);
      if(pending.size>=100||stagedBytes+p.size>stageLimit||pending.size+(mediaQuota?.count??committed.size)>=countLimit||stagedBytes+committedBytes+p.size>totalLimit)return no("MEDIA_LIMIT");
      const row={id:key,actor,name:p.name,mime:p.mime,size:p.size,received:0,ready:false,touched:t};if(staged)staged.create(row);else pending.set(key,{...row,bytes:new Uint8Array(p.size)});persist();return ok({id:key,received:0,ready:false,chunkLimit:uploadChunkLimit});
     }
     if(!id(p.id)||!p.id.startsWith("local-"))return no("VALIDATION_ERROR");
     if(["media.thumbnail.get","media.thumbnail.put","media.info","media.read","media.readNative","media.readLarge","media.openDrive"].includes(r.action))return readCommittedMedia(r.action,p,generation,allowed(p.id)?committed.get(p.id):null,actor);
     const m=ownPending(p.id);if(!m)return no("NOT_FOUND");
     if(r.action==="media.discard"){if(!exact(p,["id"]))return no("VALIDATION_ERROR");pending.delete(p.id);persist();return ok({id:p.id})}
     if(r.action==="media.finish"){
      if(!exact(p,["id"]))return no("VALIDATION_ERROR");if(m.received!==(m.size??m.bytes.length))return no("UPLOAD_INCOMPLETE");
      const type=detectMedia(m.bytes);if(!type||type.mime!==m.mime){pending.delete(p.id);persist();return no("MEDIA_TYPE")}
      m.ext=type.ext;m.ready=true;m.touched=t;persist();return ok(meta(m));
     }
     if(!exact(p,["id","offset","hex"])||!revision(p.offset)||typeof p.hex!=="string"||!p.hex.length||p.hex.length>uploadChunkLimit*2||p.hex.length%2||!/^[0-9a-f]+$/.test(p.hex))return no("VALIDATION_ERROR");
     const length=p.hex.length/2,end=p.offset+length;if(end>(m.size??m.bytes.length)||p.offset>m.received)return no("INVALID_OFFSET");
     if(p.offset<m.received){if(end>m.received||(staged?!staged.compare(m,p.offset,p.hex):hex(m.bytes.subarray(p.offset,end))!==p.hex))return no("OPERATION_MISMATCH");m.touched=t;persist();return ok({id:m.id,received:m.received})}
     if(m.ready)return no("UPLOAD_COMPLETE");
     if(staged)staged.append(m,p.offset,p.hex);else{for(let i=0;i<length;i++)m.bytes[p.offset+i]=parseInt(p.hex.slice(i*2,i*2+2),16);m.received=end;}
     m.touched=t;persist();return ok({id:m.id,received:m.received});
    }
    if(r.action.startsWith("draft.")){
     const rows=draftState.owners[actor];
     if(r.action==="draft.list")return exact(p,[])?ok({generation,items:Object.values(rows)}):no("VALIDATION_ERROR");
     if(!id(p.id)||["__proto__","constructor","prototype"].includes(p.id))return no("VALIDATION_ERROR");
     const old=own(rows,p.id)?rows[p.id]:null;
     if(r.action==="draft.get")return !exact(p,["id"])?no("VALIDATION_ERROR"):old?ok(old):no("NOT_FOUND");
     if(r.action==="draft.submit"){
      if(!exact(p,["id","expectedRevision","operationId"])||!revision(p.expectedRevision)||!id(p.operationId))return no("VALIDATION_ERROR");
      if(!old)return no("NOT_FOUND");if(old.revision!==p.expectedRevision)return no("CONFLICT");
      const v=old.value;if(!(exact(v,["action","payload"])||exact(v,["action","payload","form"])&&plain(v.form))||!["record.create","record.update","concern.append","concern.editEntry","benefit.use","plan.createRecord","appointment.createVisit"].includes(v.action)||!plain(v.payload)||v.payload.operationId!==p.operationId)return no("VALIDATION_ERROR");
      if(locate(s,p.operationId))return no("OPERATION_MISMATCH");
      submitted={id:old.id};r={...r,action:v.action,payload:v.payload};p=v.payload;
     }else{
     const save=r.action==="draft.save";
     if(!exact(p,save?["id","expectedRevision","value"]:["id","expectedRevision"])||!revision(p.expectedRevision)||save&&(!plain(p.value)||byteSize(JSON.stringify(p.value))>32768))return no("VALIDATION_ERROR");
     if((old?.revision||0)!==p.expectedRevision)return no("CONFLICT");
     if(!save&&!old)return no("NOT_FOUND");
     if(save&&!old&&Object.keys(rows).length>=30)return no("DRAFT_LIMIT");
     if(save){const ids=new Set();refs(p.value,ids);for(const key of ids)if(!["sample-photo","sample-pdf","sample-video"].includes(key)&&!lookup(key))return no("MEDIA_NOT_CONNECTED")}
     const drafts=clone(draftState),target=drafts.owners[actor];drafts.generation++;
     if(save)target[p.id]={id:p.id,revision:drafts.generation,value:clone(p.value),updatedAt:new Date(t).toISOString()};else delete target[p.id];
     const write=journal.commit({...s,drafts},generation,lookup);
     return write.ok?ok(save?target[p.id]:{id:p.id}):no(write.code);
     }
    }
    const consumeDraft=(next,result)=>{if(submitted&&result.ok){next.drafts=clone(draftState);next.drafts.generation++;delete next.drafts.owners[actor][submitted.id]}};
    // A single-generation, read-only view. Never return operation ledgers,
    // other users' settings, private drafts or conflict payloads.
    const api=makeData(s,actor,lookup);
    // Produce the other household member's update notification only for an
    // authenticated successful shared mutation, in the same journal commit.
    // No drafts, private settings, failed operations or bulk import creations.
    function notifyShared(result,record){
     if(!result.ok||!record||!api.visible.includes(record.type)||!id(record.id)||!id(p.operationId))return;
     const target=api.get(record.type,record.id)?{type:record.type,id:record.id}:null;
     const n=api.notifications.generate([{kind:"other_update",occurrenceId:p.operationId,at:t,recipients:["fixture-admin","fixture-member"],actor,target}]);
     if(!n.ok)throw Error("INTEGRITY_ERROR");
    }
    // Bounded read-only pages, bound to a shared generation to prevent skipped or
    // duplicated rows when the other household member changes the dataset.
    if(["record.page","record.searchPage","record.historyPage"].includes(r.action)){
     const pageKeys=["offset","limit","generation"],validPage=revision(p.offset)&&Number.isSafeInteger(p.limit)&&p.limit>=1&&p.limit<=30&&(p.generation===null||revision(p.generation));
     if(!validPage)return no("VALIDATION_ERROR");
     if(p.generation!==null&&p.generation!==generation)return no("STALE_GENERATION");
     let rows;
     if(r.action==="record.page"){
      if(!exact(p,[...pageKeys,"type"])||!types.includes(p.type))return no("VALIDATION_ERROR");
      rows=api.list(p.type);
     }else if(r.action==="record.historyPage"){
      if(!exact(p,[...pageKeys,"target"])||!exact(p.target,["type","id"])||![...types,"benefitUse"].includes(p.target.type)||!id(p.target.id))return no("VALIDATION_ERROR");
      if(!api.get(p.target.type,p.target.id)&&!api.trash().some(x=>x.type===p.target.type&&x.id===p.target.id))return no("NOT_FOUND");
      rows=api.historyFor(p.target.type,p.target.id);
     }else{
      if(!exact(p,[...pageKeys,"catIds","keywords","filters"])||!Array.isArray(p.catIds)||p.catIds.length>100||!p.catIds.every(id)||new Set(p.catIds).size!==p.catIds.length||typeof p.keywords!=="string"||p.keywords.length>1000||!exact(p.filters,["hospitalId","from","to","type","tagIds"]))return no("VALIDATION_ERROR");
      const q=p.filters,date=x=>typeof x==="string"&&(x===""||/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+"T00:00:00Z"))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x);
      if(!(q.hospitalId===""||id(q.hospitalId))||!date(q.from)||!date(q.to)||q.from&&q.to&&q.from>q.to||!(q.type===""||api.visible.includes(q.type))||!Array.isArray(q.tagIds)||q.tagIds.length>100||!q.tagIds.every(id)||new Set(q.tagIds).size!==q.tagIds.length)return no("VALIDATION_ERROR");
      rows=api.search(p.catIds,p.keywords,q);
     }
     // History rows may include large before/after bodies. Limit response bytes too.
     const items=[];let bytes=0;
     for(const row of rows.slice(p.offset,p.offset+p.limit)){
      const n=byteSize(JSON.stringify(row));if(n>2*1024*1024)return no("PAGE_ITEM_TOO_LARGE");
      if(items.length&&bytes+n>2*1024*1024)break;items.push(row);bytes+=n;
     }
     const nextOffset=p.offset+items.length<rows.length?p.offset+items.length:null;
     return ok({generation,total:rows.length,offset:p.offset,nextOffset,items});
    }
    if(r.action==="record.list"){if(!exact(p,["type"])||!types.includes(p.type))return no("VALIDATION_ERROR");return ok({generation,items:api.list(p.type)})}
    if(r.action==="record.get"){if(!exact(p,["target"])||!target(p.target))return no("VALIDATION_ERROR");const item=api.get(p.target.type,p.target.id);return item?ok({generation,item}):no("NOT_FOUND")}
    if(r.action==="settings.get"){if(!exact(p,[]))return no("VALIDATION_ERROR");return ok({generation,settings:api.settings()})}
    if(r.action==="operation.status"){if(!exact(p,["operationId"])||!id(p.operationId))return no("VALIDATION_ERROR");const prior=locate(s,p.operationId);return prior?.sig.actor===actor&&!prior.sig.internalFor?ok({operationId:p.operationId,result:resultOf(prior.entry),generation}):no("NOT_FOUND")}
    if(r.action==="trash.list"){if(!exact(p,[]))return no("VALIDATION_ERROR");return ok({generation,items:api.trash()})}
    if(r.action==="trash.purgePreview"||r.action==="trash.purge"){
     if(u.role!=="admin")return no("FORBIDDEN");
     const apply=r.action==="trash.purge";
     if(!exact(p,apply?["operationId","targets","expectedGeneration"]:["targets"])||!Array.isArray(p.targets)||p.targets.length<1||p.targets.length>50||p.targets.some(x=>!exact(x,["type","id","revision"])||!api.trashTypes.includes(x.type)||!id(x.id)||!revision(x.revision)||x.revision<1)||new Set(p.targets.map(x=>x.id)).size!==p.targets.length||apply&&(!id(p.operationId)||!revision(p.expectedGeneration)))return no("VALIDATION_ERROR");
     const signature=apply?JSON.stringify({actor,request:{purge:p.targets,generation:p.expectedGeneration}}):null;
     if(apply){const prior=locate(s,p.operationId);if(prior)return prior.kind==="notes"&&prior.entry.signature===signature?resultOf(prior.entry):no("OPERATION_MISMATCH");if(p.expectedGeneration!==generation)return no("STALE_GENERATION")}
     // Production requires a completed independent backup and no incomplete
     // backup capture. Never delete any Drive file or historical generation.
     if(typeof backupControl==="function"){const gate=backupControl("purgeGuard",{preview:!apply});if(!gate.ok)return gate}
     const trash=api.trash(),chosen=new Set(p.targets.map(x=>x.id));
     if(p.targets.some(x=>!trash.some(y=>x.id===y.id&&x.type===y.type&&x.revision===y.revision)))return no("STALE_REVISION");
     const groups=[["domain","shards","operations"],["medical","records","ops"],["notes","records","ops"]],next=clone(s);
     const contains=(x,ids)=>typeof x==="string"?ids.has(x):!!x&&typeof x==="object"&&Object.values(x).some(v=>contains(v,ids));
     // Inactive relations and tag assignments owned by selected records are
     // removed together. Unrelated active records, histories and drafts block.
     for(const x of next.medical.records.relation){if(chosen.has(x.from?.id)||chosen.has(x.to?.id)){if(!x.deletedAt)return no("DEPENDENCY_EXISTS");chosen.add(x.id)}}
     for(const x of next.notes.records.tagAssignment||[])if(chosen.has(x.target?.id))chosen.add(x.id);
     let histories=0,conflicts=0,ledger=0;
     for(const [k,rows,ops] of groups){const group=next[k];
      for(const key of Object.keys(group[rows])){if(group[rows][key].some(x=>!chosen.has(x.id)&&contains(x,chosen)))return no("DEPENDENCY_EXISTS");group[rows][key]=group[rows][key].filter(x=>!chosen.has(x.id))}
      if(group.history.some(x=>!chosen.has(x.recordId)&&contains(x,chosen)))return no("DEPENDENCY_EXISTS");
      histories+=group.history.filter(x=>chosen.has(x.recordId)).length;group.history=group.history.filter(x=>!chosen.has(x.recordId));
      if(group.conflicts.some(x=>!chosen.has(x.recordId??x.current?.id)&&contains(x,chosen)))return no("DEPENDENCY_EXISTS");
      conflicts+=group.conflicts.filter(x=>chosen.has(x.recordId??x.current?.id)).length;group.conflicts=group.conflicts.filter(x=>!chosen.has(x.recordId??x.current?.id));
      // Preserve replay protection without retaining the removed record body.
      for(const [op,entry] of Object.entries(group[ops])){const old=JSON.parse(entry.signature);if(contains(old,chosen)||contains(entry.result,chosen)){group[ops][op]={signature:JSON.stringify({actor:old.actor,purged:true}),result:{ok:false,code:"PURGED"}};ledger++}}
      group.generation++;
     }
     if(next.drafts&&contains(next.drafts,chosen))return no("DRAFT_DEPENDENCY_EXISTS");
     for(const setting of Object.values(next.notes.settings)){const f=setting.favorites.filter(x=>!chosen.has(x.target?.id)),n=setting.notePins.filter(x=>!chosen.has(x.noteId));if(f.length!==setting.favorites.length||n.length!==setting.notePins.length){setting.favorites=f.map((x,rank)=>({...x,rank}));setting.notePins=n.map((x,rank)=>({...x,rank}));setting.revision++}}
     for(const actorId of Object.keys(next.notifications.inbox))next.notifications.inbox[actorId]=next.notifications.inbox[actorId].filter(x=>!contains(x.target,chosen));
     next.notifications.generation++;
     const retained=new Set();refs(next,retained);const released=media.filter(x=>!retained.has(x.id));
     const result={generation,count:p.targets.length,relatedRows:chosen.size-p.targets.length,histories,conflicts,ledger,unreferencedOriginals:released.length,unreferencedBytes:released.reduce((n,m)=>n+(m.size??m.bytes.length),0),physicalDeletion:false};
     if(!apply)return ok(result);
     next.notes.ops[p.operationId]={signature,result:ok(result)};
     const write=journal.commit(next,generation,lookup);return write.ok?ok(result):no(write.code||"MAINTENANCE");
    }
    const ref=x=>exact(x,["type","id"])&&[...types,"benefitUse"].includes(x.type)&&id(x.id);
    if(r.action==="relation.list"){if(!exact(p,["target"])||!ref(p.target))return no("VALIDATION_ERROR");const record=api.get(p.target.type,p.target.id);return record?ok({generation,items:api.relations(record)}):no("NOT_FOUND")}
    if(r.action==="tags.get"){if(!exact(p,["target"])||!target(p.target)||!api.visible.includes(p.target.type))return no("VALIDATION_ERROR");const record=api.get(p.target.type,p.target.id);if(!record)return no("NOT_FOUND");return ok({generation,tagIds:api.recordTags(record),revision:record.type==="note"?record.revision:api.tagAssignment(record)?.revision??0})}
    if(r.action==="benefit.list"){if(!exact(p,["membershipId"])||!id(p.membershipId))return no("VALIDATION_ERROR");if(!api.get("membership",p.membershipId))return no("NOT_FOUND");return ok({generation,remaining:api.remaining(p.membershipId),uses:api.benefitUses(p.membershipId)})}
    // Notification mutations use explicit desired state or a generation check.
    // Never accept a recipient, event candidate, delivery result or arbitrary inbox from a client.
    if(r.action.startsWith("notification.")){
     const n=api.notifications,version=s.notifications.generation,result=notificationCommand(n,actor,r.action,p,version);
     if(!result.ok)return no(result.code||"VALIDATION_ERROR");
     if(r.action==="notification.list")return ok({generation,notificationGeneration:version,...result.data});
     if(r.action==="notification.settings.get")return ok({generation,notificationGeneration:version,settings:result.data});
     const next=api.snapshot(),write=journal.commit(next,generation,lookup);
     if(!write.ok)return no(write.code||"MAINTENANCE");
     return ok({generation:write.data.generation,notificationGeneration:next.notifications.generation,result:result.data});
    }
    if(r.action==="appointment.createVisit"){
     if(!exact(p,["operationId","appointmentId","expectedRevision","fields"])||!id(p.operationId)||p.operationId.length>90||!id(p.appointmentId)||!revision(p.expectedRevision)||p.expectedRevision<1||!plain(p.fields)||own(p.fields,"primaryDoctorSnapshot"))return no("VALIDATION_ERROR");
     const op=p.operationId,signature=JSON.stringify({actor,request:{appointmentId:p.appointmentId,expectedRevision:p.expectedRevision,fields:p.fields}}),prior=locate(s,op);
     if(prior)return prior.kind==="domain"&&prior.entry.signature===signature?resultOf(prior.entry):no("OPERATION_MISMATCH");
     if(locate(s,op+"-link"))return no("OPERATION_MISMATCH");
     const result=api.visitFromAppointment(p.appointmentId,p.expectedRevision,p.fields,op);if(!result.ok)return no(result.code||"VALIDATION_ERROR");
     notifyShared(result,result.item??result.data);
     const next=api.snapshot(),entry=locate(next,op),link=locate(next,op+"-link");
     if(entry?.kind!=="domain"||link?.kind!=="medical"||entry.sig.actor!==actor||link.sig.actor!==actor||entry.entry.result.item?.id!==result.item?.id||link.entry.result.data?.to?.id!==result.item.id)return no("INTEGRITY_ERROR");
     // Bind the compound operation to the source reservation and prevent
     // its internal link ID from being replayed as an independent command.
     entry.entry.signature=signature;link.entry.signature=JSON.stringify({actor,internalFor:op});
     consumeDraft(next,result);const write=read.data.scoped?journal.commitScopedCommand(next,generation,read.data.scoped,options.deltaBase??null):journal.commit(next,generation,lookup);return write.ok?{...resultOf(entry.entry),...(write.data?.delta?{viewDelta:write.data.delta}:{})}:no(write.code||"MAINTENANCE");
    }
    if(!["record.create","record.update","settings.update"].includes(r.action)){
     if(!id(p.operationId))return no("VALIDATION_ERROR");
     const rev=x=>revision(x)&&x>0,recordAt=(ref,revision)=>{const a=api.get(ref.type,ref.id);return a?{...a,revision}:null};
     let kind,signature,run;
     const op=p.operationId;
     if(["trash.delete","trash.restore"].includes(r.action)){
      if(!exact(p,["operationId","target","expectedRevision"])||!target(p.target)||!api.trashTypes.includes(p.target.type)||!rev(p.expectedRevision))return no("VALIDATION_ERROR");
      const restore=r.action==="trash.restore",type=p.target.type,q={id:p.target.id,revision:p.expectedRevision,operationId:op};
      kind=core.includes(type)?"domain":type==="note"?"notes":"medical";
      signature=JSON.stringify(kind==="domain"?{actor,trash:restore,type,req:q}:{actor,request:{trash:restore,req:kind==="medical"?{...q,type}:q}});
      run=()=>{const a=restore?api.trash().find(x=>x.type===type&&x.id===q.id):api.get(type,q.id);return a?api.trashChange({...a,revision:q.revision},restore,op):no("NOT_FOUND")};
     }else if(r.action==="relation.link"){
      if(!exact(p,["operationId","kind","from","to"])||!own(api.relationKinds,p.kind)||![p.from,p.to].every(x=>exact(x,["type","id","revision"])&&ref({type:x.type,id:x.id})&&rev(x.revision))||api.relationKinds[p.kind][0]!==p.from.type||api.relationKinds[p.kind][1]!==p.to.type)return no("VALIDATION_ERROR");
      const from={type:p.from.type,id:p.from.id,revision:p.from.revision},to={type:p.to.type,id:p.to.id,revision:p.to.revision},req={operationId:op,kind:p.kind,from,to};
      kind="medical";signature=JSON.stringify({actor,request:{link:req}});
      run=()=>{const a=recordAt(from,from.revision),b=recordAt(to,to.revision);return a&&b?api.link(a,b,p.kind,op):no("NOT_FOUND")};
     }else if(r.action==="relation.unlink"){
      if(!exact(p,["operationId","id","expectedRevision"])||!id(p.id)||!rev(p.expectedRevision))return no("VALIDATION_ERROR");
      kind="medical";const req={operationId:op,id:p.id,revision:p.expectedRevision};signature=JSON.stringify({actor,request:{unlink:req}});
      run=()=>{const a=api.allRecords().find(x=>x.type==="relation"&&x.id===p.id&&!x.deletedAt);return a?api.unlink({...a,revision:p.expectedRevision},op):no("NOT_FOUND")};
     }else if(r.action==="tags.set"){
      if(!exact(p,["operationId","target","expectedRevision","tagIds"])||!target(p.target)||p.target.type==="note"||!api.visible.includes(p.target.type)||!revision(p.expectedRevision)||!Array.isArray(p.tagIds)||!p.tagIds.every(id)||new Set(p.tagIds).size!==p.tagIds.length)return no("VALIDATION_ERROR");
      kind="notes";const req={operationId:op,revision:p.expectedRevision,target:{type:p.target.type,id:p.target.id},tagIds:p.tagIds};signature=JSON.stringify({actor,request:req});run=()=>api.setRecordTags(api.get(p.target.type,p.target.id),p.tagIds,p.expectedRevision,op);
     }else if(r.action==="tags.merge"){
      if(!exact(p,["operationId","sourceId","targetId","sourceRevision","targetRevision"])||!id(p.sourceId)||!id(p.targetId)||!rev(p.sourceRevision)||!rev(p.targetRevision)||p.sourceId===p.targetId)return no("VALIDATION_ERROR");
      kind="notes";const req={sourceId:p.sourceId,targetId:p.targetId,sourceRevision:p.sourceRevision,targetRevision:p.targetRevision,operationId:op};signature=JSON.stringify({actor,request:req});
      run=()=>api.mergeTags(recordAt({type:"tag",id:p.sourceId},p.sourceRevision),recordAt({type:"tag",id:p.targetId},p.targetRevision),op);
     }else if(["tags.remove","folder.remove","template.remove"].includes(r.action)){
      if(!exact(p,["operationId","id","expectedRevision"])||!id(p.id)||!rev(p.expectedRevision))return no("VALIDATION_ERROR");
      const [type,method]=({"tags.remove":["tag","removeTag"],"folder.remove":["folder","removeFolder"],"template.remove":["template","removeTemplate"]})[r.action];
      kind="notes";const req={id:p.id,revision:p.expectedRevision,operationId:op};signature=JSON.stringify({actor,request:req});run=()=>api[method](recordAt({type,id:p.id},p.expectedRevision),op);
     }else if(["concern.append","concern.editEntry"].includes(r.action)){
      const edit=r.action==="concern.editEntry";
      if(!exact(p,["operationId","id","expectedRevision","body","occurredAt",...(edit?["entryId"]:[])])||!id(p.id)||!rev(p.expectedRevision)||edit&&!id(p.entryId)||!(typeof p.body==="string"||plain(p.body))||!(p.occurredAt===null||typeof p.occurredAt==="string"))return no("VALIDATION_ERROR");
      kind="medical";const req=edit?{id:p.id,revision:p.expectedRevision,entryId:p.entryId,body:p.body,occurredAt:p.occurredAt,operationId:op}:{id:p.id,revision:p.expectedRevision,body:p.body,occurredAt:p.occurredAt};
      signature=JSON.stringify({actor,request:edit?{editConcernEntry:req}:req});
      run=()=>{const a=recordAt({type:"concern",id:p.id},p.expectedRevision);return !a?no("NOT_FOUND"):edit?api.editConcernEntry(a,p.entryId,p.body,p.occurredAt,op):api.appendConcern(a,p.body,p.occurredAt,op)};
     }else if(r.action==="benefit.use"){
      if(!exact(p,["operationId","membershipId","expectedRevision","benefitIds","usedDate","memo"])||!id(p.membershipId)||!rev(p.expectedRevision)||!Array.isArray(p.benefitIds)||!p.benefitIds.length||!p.benefitIds.every(id)||new Set(p.benefitIds).size!==p.benefitIds.length||typeof p.usedDate!=="string"||typeof p.memo!=="string")return no("VALIDATION_ERROR");
      kind="medical";const req={membershipId:p.membershipId,benefitIds:p.benefitIds,usedDate:p.usedDate,memo:p.memo,expectedRevision:p.expectedRevision};signature=JSON.stringify({actor,request:req});
      run=()=>{const a=api.get("membership",p.membershipId);return a?api.useBenefits(a,p.benefitIds,p.usedDate,p.memo,op,p.expectedRevision):no("NOT_FOUND")};
     }else if(r.action==="plan.createRecord"){
      if(!exact(p,["operationId","planId","expectedRevision","type","fields"])||!id(p.planId)||!rev(p.expectedRevision)||!["appointment","examination"].includes(p.type)||!plain(p.fields))return no("VALIDATION_ERROR");
      kind="medical";const req={operationId:op,planId:p.planId,planRevision:p.expectedRevision,type:p.type,payload:p.fields};signature=JSON.stringify({actor,request:{createFromPlan:req}});
      run=()=>api.createFromPlan(p.planId,p.expectedRevision,p.type,p.fields,op);
     }else if(r.action==="note.duplicate"){
      if(!exact(p,["operationId","id","expectedRevision"])||!id(p.id)||!rev(p.expectedRevision))return no("VALIDATION_ERROR");
      kind="notes";const req={operationId:op,id:p.id,revision:p.expectedRevision};signature=JSON.stringify({actor,request:req});
      run=()=>api.duplicateNote(recordAt({type:"note",id:p.id},p.expectedRevision),op);
     }else if(r.action==="record.move"){
      if(!exact(p,["operationId","target","expectedRevision","direction"])||!target(p.target)||!["folder","tag","template","note","medicine"].includes(p.target.type)||!rev(p.expectedRevision)||![-1,1].includes(p.direction))return no("VALIDATION_ERROR");
      kind=p.target.type==="medicine"?"medical":"notes";const req={type:p.target.type,id:p.target.id,revision:p.expectedRevision,direction:p.direction,operationId:op};signature=JSON.stringify({actor,request:req});
      run=()=>api.moveRecord(recordAt(p.target,p.expectedRevision),p.direction,op);
     }else if(r.action==="settings.moveFavorite"){
      if(!exact(p,["operationId","target","expectedRevision","direction"])||!target(p.target)||!rev(p.expectedRevision)||![-1,1].includes(p.direction))return no("VALIDATION_ERROR");
      kind="notes";const req={operationId:op,revision:p.expectedRevision,target:{type:p.target.type,id:p.target.id},direction:p.direction};signature=JSON.stringify({actor,request:req});
      run=()=>{const a=api.get(p.target.type,p.target.id);return a?api.moveFavorite(a,p.direction,op,p.expectedRevision):no("NOT_FOUND")};
     }else if(r.action==="settings.rememberSearch"){
      if(!exact(p,["operationId","expectedRevision","keywords"])||!rev(p.expectedRevision)||typeof p.keywords!=="string"||!p.keywords.trim()||p.keywords.length>1000)return no("VALIDATION_ERROR");
      kind="notes";const req={operationId:op,revision:p.expectedRevision,keywords:p.keywords};signature=JSON.stringify({actor,request:req});run=()=>api.rememberSearch(p.keywords,op,p.expectedRevision);
     }else if(r.action==="cat.appearance"){
      if(!exact(p,["operationId","id","expectedRevision","color","photoShape","rank"])||!id(p.id)||!rev(p.expectedRevision)||typeof p.color!=="string"||typeof p.photoShape!=="string"||!revision(p.rank))return no("VALIDATION_ERROR");
      kind="domain";const req={id:p.id,revision:p.expectedRevision,operationId:op,color:p.color,photoShape:p.photoShape,rank:p.rank};signature=JSON.stringify({actor,appearance:req});run=()=>api.catAppearance(recordAt({type:"cat",id:p.id},p.expectedRevision),{color:p.color,photoShape:p.photoShape,rank:p.rank},op);
     }else if(r.action==="settings.mark"){
      if(!exact(p,["operationId","expectedRevision","kind","target","enabled"])||!revision(p.expectedRevision)||!["favorite","pin"].includes(p.kind)||!target(p.target)||typeof p.enabled!=="boolean")return no("VALIDATION_ERROR");
      kind="notes";const req={operationId:op,revision:p.expectedRevision,kind:p.kind,target:{type:p.target.type,id:p.target.id},enabled:p.enabled};signature=JSON.stringify({actor,request:req});run=()=>{const a=api.get(p.target.type,p.target.id);return a?api.setMark(a,p.kind,p.enabled,p.expectedRevision,op):no("NOT_FOUND")};
     }else return no("NOT_IMPLEMENTED");
     const prior=locate(s,op);
     if(prior)return prior.kind===kind&&prior.entry.signature===signature?resultOf(prior.entry):no("OPERATION_MISMATCH");
     const result=run();if(!result.ok&&result.code!=="CONFLICT")return no(result.code||"VALIDATION_ERROR");
     if(result.ok){
      let record=null;
      if(["trash.delete","trash.restore","tags.set","record.move"].includes(r.action))record=p.target.type==="benefitUse"?{type:"membership",id:s.medical.records.benefitUse.find(x=>x.id===p.target.id)?.membershipId}:p.target;
      else if(["concern.append","concern.editEntry"].includes(r.action))record={type:"concern",id:p.id};
      else if(r.action==="benefit.use")record={type:"membership",id:p.membershipId};
      else if(r.action==="cat.appearance")record={type:"cat",id:p.id};
      else if(["plan.createRecord","note.duplicate"].includes(r.action))record=result.item??result.data;
      else if(r.action==="relation.link")record=p.from;
      else if(r.action==="relation.unlink")record=s.medical.records.relation?.find(x=>x.id===p.id)?.from;
      notifyShared(result,record);
     }
     const next=api.snapshot(),entry=locate(next,op);
     if(!entry||entry.kind!==kind||entry.entry.signature!==signature)return no("INTEGRITY_ERROR");
     consumeDraft(next,result);const write=read.data.scoped?journal.commitScopedCommand(next,generation,read.data.scoped,options.deltaBase??null):journal.commit(next,generation,lookup);return write.ok?{...resultOf(entry.entry),...(write.data?.delta?{viewDelta:write.data.delta}:{})}:no(write.code||"MAINTENANCE");
    }
    let req,kind,old=null,initialTags=null;
    if(r.action==="settings.update"){
     if(!exact(p,["operationId","expectedRevision","patch"])||!id(p.operationId)||!revision(p.expectedRevision)||!plain(p.patch))return no("VALIDATION_ERROR");
     kind="notes";req={operationId:p.operationId,revision:p.expectedRevision,patch:p.patch};
    }else{
     const create=r.action==="record.create";
     if(create?(!(exact(p,["operationId","type","fields"])||exact(p,["operationId","type","fields","initialTagIds"]))||!types.includes(p.type)):(!exact(p,["operationId","target","expectedRevision","fields"])||!target(p.target)||!revision(p.expectedRevision)||p.expectedRevision<1))return no("VALIDATION_ERROR");
     if(!id(p.operationId)||!plain(p.fields)||own(p.fields,"primaryDoctorSnapshot"))return no("VALIDATION_ERROR");
     const type=create?p.type:p.target.type;
     if(create&&own(p,"initialTagIds")){
      if(type==="note"||!api.visible.includes(type)||p.operationId.length>90||!Array.isArray(p.initialTagIds)||!p.initialTagIds.length||p.initialTagIds.length>100||!p.initialTagIds.every(id)||new Set(p.initialTagIds).size!==p.initialTagIds.length)return no("VALIDATION_ERROR");
      initialTags=p.initialTagIds;
     }
     req={type,id:create?null:p.target.id,revision:create?0:p.expectedRevision,operationId:p.operationId,payload:p.fields};
     kind=core.includes(type)?"domain":medical.includes(type)||type==="benefitUse"?"medical":"notes";
    }
    const prior=locate(s,p.operationId),baseSignature=JSON.stringify(kind==="domain"?{actor,req}:{actor,request:req}),signature=initialTags?JSON.stringify({actor,taggedCreate:req,tagIds:initialTags}):baseSignature;
    if(prior){if(prior.kind!==kind||prior.entry.signature!==signature)return no("OPERATION_MISMATCH");return resultOf(prior.entry)}
    if(initialTags&&(locate(s,p.operationId+"-tags")||initialTags.some(tag=>!api.get("tag",tag))))return no("VALIDATION_ERROR");
    if(r.action==="record.update"){old=api.get(req.type,req.id);if(!old)return no("NOT_FOUND");old={...old,revision:req.revision}}
    const result=r.action==="settings.update"?api.updateSettings(req.patch,req.revision,req.operationId):api.save(req.type,req.payload,old,req.operationId);
    if(initialTags&&result.ok){
     const record=result.item??result.data,assigned=api.setRecordTags(record,initialTags,0,p.operationId+"-tags");
     if(!assigned.ok)return no(assigned.code||"VALIDATION_ERROR");
    }
    if(r.action==="record.update"||r.action==="record.create"&&!req.payload.importSource)notifyShared(result,req.type==="benefitUse"?{type:"membership",id:old?.membershipId}:result.item??result.data);
    const next=api.snapshot(),changed=JSON.stringify(next)!==JSON.stringify(s);
    if(!changed)return result.ok?no("INTEGRITY_ERROR"):no(result.code||"VALIDATION_ERROR");
    if(!result.ok&&result.code!=="CONFLICT")return no(result.code||"VALIDATION_ERROR");
    const entry=locate(next,p.operationId);
    if(!entry||entry.kind!==kind||entry.entry.signature!==baseSignature)return no("INTEGRITY_ERROR");
    if(initialTags){
     const tag=locate(next,p.operationId+"-tags"),tagged=result.item??result.data;
     if(!result.ok||tag?.kind!=="notes"||tag.sig.actor!==actor||tag.entry.result.data?.target?.id!==tagged?.id)return no("INTEGRITY_ERROR");
     entry.entry.signature=signature;tag.entry.signature=JSON.stringify({actor,internalFor:p.operationId});
    }
    consumeDraft(next,result);
    const write=journal.commit(next,generation,lookup);if(!write.ok)return no(write.code||"MAINTENANCE");
    return resultOf(entry.entry);
   })
  }catch(e){return no(["BUSY","INTEGRITY_ERROR","WRITE_FAILED","OUTCOME_UNKNOWN","SIZE_LIMIT","STALE_GENERATION","FIRESTORE_QUOTA","FIRESTORE_ACCESS"].includes(e.message)?e.message:"MAINTENANCE")}
 }
 return {dispatch};
}
export {createCommandGateway};
