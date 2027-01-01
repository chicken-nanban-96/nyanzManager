// Connected read model and explicit async writes. Never falls back to demo data.
import {createDemoData} from "./data.mjs";
import {createConnectedMedia} from "./connected-media.mjs";
import {prepareBackupZip} from "./zip.mjs";
const clone=x=>JSON.parse(JSON.stringify(x)),plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),no=code=>({ok:false,code}),actorIds=["fixture-admin","fixture-member"];
const readMethods=["list","get","ids","title","date","text","body","matches","filterRecords","medicalList","search","folderName","noteQuery","calendar","calendarPartial","catMaterials","allRecords","trash","partialPlans","exportCalendar","relations","compatible","planStatus","concernParts","concernExcerpt","historyFor","folderImpact","tagImpact","recordTags","tagAssignment","latest","remaining","benefitUses"];
const ref=r=>({type:r.type,id:r.id}),revRef=r=>({...ref(r),revision:r.revision});
function createConnectedData({client,uuid,now=()=>new Date().toISOString(),onChange=()=>{},mediaOptions={},preferPagedHistory=false,busyDelay=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
 if(!client||typeof client.call!=="function"||typeof uuid!=="function")throw Error("INVALID_CONFIG");
 let model=null,projection=null,phase="disconnected",lastCode=null,held=false,epoch=0,pending=null,draftRows=[],inlineView=false,deltaView=false,wantPaged=preferPagedHistory===true;
 const state=()=>({phase,lastCode,generation:projection?.generation??null,actor:projection?.actor??null,historyMode:projection?.historyMode??"full",pending:pending?{action:pending.action,operationId:pending.payload.operationId??null}:null});
 function notify(){try{onChange(state())}catch{}}
 function status(p,code=null){phase=p;lastCode=code;notify()}
 function disconnect(){epoch++;previewAbort?.abort();previewQuotaBlocked=false;media.clear();localSearchCache.clear();model=null;projection=null;pending=null;draftRows=[];status("disconnected")}
 function requireModel(){if(!model)throw Error("NOT_CONNECTED");return model}
 function install(v){
  if(!plain(v)||!actorIds.includes(v.actor)||!Number.isSafeInteger(v.generation)||v.generation<0||!plain(v.shared)||!plain(v.settings)||!plain(v.notification)||!Array.isArray(v.media))throw Error("INVALID_VIEW");
  const a=v.actor,b=actorIds.find(x=>x!==a),s=v.shared,n=v.notification;
  if(projection&&(projection.actor!==a||v.generation<projection.generation))throw Error("STALE_VIEW");
  for(const [key,part] of [["shards",s.domain],["records",s.medical],["records",s.notes]])if(!plain(part)||!plain(part[key])||!Array.isArray(part.history)||!Number.isSafeInteger(part.generation))throw Error("INVALID_VIEW");
  const meta=new Map(v.media.map(m=>[m.id,m]));
  // The other user's local placeholder settings contain no actual other-user data.
  const initialState={schemaVersion:2,mode:"SYNTHETIC_ONLY",domain:{...s.domain,conflicts:[],operations:{}},medical:{...s.medical,conflicts:[],ops:{}},notes:{...s.notes,conflicts:[],ops:{},settings:{[a]:v.settings,[b]:{...clone(v.settings),favorites:[],notePins:[],searchHistory:[],savedSearches:[]}}},notifications:{generation:n.generation,sequence:n.sequence,settings:{[a]:n.settings,[b]:clone(n.settings)},inbox:{[a]:n.inbox,[b]:[]}}};
  const next=createDemoData({uuid,now,actor:a,initialState,mediaLookup:id=>meta.get(id)});
  model=next;projection=clone(v);if(v.historyMode==="paged")wantPaged=true;delete projection.drafts;inlineView=v.inlineView===true;deltaView=inlineView&&v.deltaView===true;media.configure(v.mediaLimits);media.reconcile(v.media);
 }
 const invalidSession=z=>["UNAUTHENTICATED","SESSION_EXPIRED"].includes(z.code);
 // FORBIDDEN can mean a valid member attempted an admin-only action. Only a
 // failed session check may turn that response into a logout.
 const expired=z=>invalidSession(z)||z.code==="FORBIDDEN";
 async function confirmSessionLost(z,e){
  if(e!==epoch)return false;
  if(invalidSession(z))return true;
  if(z.code!=="FORBIDDEN")return false;
  try{const me=await client.call("session.me",{});return e===epoch&&!me.ok&&expired(me)}catch{return false}
 }
 async function auxiliary(fn,signal){
  if(held)return no("BUSY");if(!model||phase!=="ready"||pending)return no("REFRESH_REQUIRED");
  held=true;const e=epoch;
  const call=async(a,p,options={})=>{if(e!==epoch||signal?.aborted)return no("CANCELLED");const z=typeof a==="string"&&(a.startsWith("media.")||a==="trash.purgePreview")?await callBusy(a,p,options,e):await client.call(a,p);if(e!==epoch||signal?.aborted)return no("CANCELLED");if(await confirmSessionLost(z,e))disconnect();return e===epoch||expired(z)?z:no("CANCELLED")};
  try{if(!await waitPreview(e)||signal?.aborted)return no("CANCELLED");return await fn(call)}catch{return no("OUTCOME_UNKNOWN")}finally{held=false}
 }
 let previewHeld=false,previewRequest=null,previewAbort=null,previewQuotaBlocked=false;
 // Reserve foreground access before awaiting the last already-issued thumbnail request.
 // Do not wait for an entire thumbnail queue, and do not start another preview while held.
 async function waitPreview(e){const p=previewRequest;if(p){previewAbort?.abort();try{await p}catch{}}return e===epoch}
 async function callBusy(action,payload,options,e,retry=true){
  const delays=[600,1200,2400];let z;
  for(let i=0;;i++){
   if(e!==epoch||options.signal?.aborted)return no("CANCELLED");
   z=await client.call(action,payload,options);
   if(e!==epoch||options.signal?.aborted)return no("CANCELLED");
   if(z.code!=="BUSY"||!retry||i>=delays.length)return z;
   await busyDelay(delays[i]);
  }
 }

 async function previewRead(fn){
  if(previewQuotaBlocked)return no("FIRESTORE_QUOTA");
  if(previewHeld||held||phase!=="ready"||pending)return no("BUSY");previewHeld=true;const e=epoch;
  const call=async(action,p)=>{if(previewQuotaBlocked)return no("FIRESTORE_QUOTA");if(!["media.info","media.read","media.readNative","media.thumbnail.get","media.thumbnail.put","media.preview.batch","media.openDrive"].includes(action)||held||phase!=="ready"||pending||e!==epoch)return no("CANCELLED");let z;for(let i=0;i<3;i++){if(e!==epoch||held||phase!=="ready"||pending)return no("CANCELLED");const controller=["media.info","media.read","media.readNative","media.thumbnail.get","media.preview.batch","media.openDrive"].includes(action)?new AbortController():null;const request=Promise.resolve().then(()=>client.call(action,p,controller?{signal:controller.signal}:{}));previewRequest=request;previewAbort=controller;try{z=await request}finally{if(previewRequest===request){previewRequest=null;previewAbort=null}}if(e!==epoch||held||phase!=="ready"||pending)return no("CANCELLED");if(invalidSession(z)){disconnect();return z}if(z.code==="FIRESTORE_QUOTA"||z.data?.items?.some?.(item=>item?.code==="FIRESTORE_QUOTA"))previewQuotaBlocked=true;if(z.code!=="BUSY"||i===2)return z;await busyDelay(1000*2**i)}return z};
  try{return await fn(call)}catch{return no("OUTCOME_UNKNOWN")}finally{previewHeld=false}
 }
 // Capacity-only refresh: retain the user's current inputs and record base,
 // even if a concurrent edit has changed the shared record generation.
 async function refreshMediaLimits(){
  return auxiliary(async call=>{
   const z=projection?.mediaLimits?.limitsOnly===true?await call("media.limits",{}):await call("view.load",{includeDrafts:true,...(wantPaged?{historyMode:"paged"}:{}),...(deltaView&&projection?{knownGeneration:projection.generation}:{})});
   if(!z.ok)return z;
   const v=z.data,l=v?.mediaLimits;
   if(!projection||v?.actor!==projection.actor||!plain(l)||!Number.isSafeInteger(l.maxFile)||l.maxFile<1)return no("INVALID_MEDIA_LIMIT");
   media.configure(l);projection.mediaLimits=clone(l);return {ok:true,code:"OK",data:clone(l)};
  })
 }
 const media=createConnectedMedia({run:auxiliary,previewRun:previewRead,refreshLimits:refreshMediaLimits,uuid,...mediaOptions});
 // Legacy values are read-only in the current client.
 const isImportCheckpoint=r=>typeof r?.id==="string"&&r.id.startsWith("import-stage-")&&r.value?.kind==="migration-media-v1";
 const drafts={items:()=>clone(draftRows.filter(r=>!isImportCheckpoint(r)))};
 // Import checkpoints pin staged originals across interrupted bulk imports.
 // They are not user drafts; ordinary editing cannot call these wrappers.
 const importCheckpoints={
  items:()=>clone(draftRows.filter(isImportCheckpoint)),
  save:(id,expectedRevision,value)=>{
   if(typeof id!=="string"||!/^import-stage-[A-Za-z0-9_-]+$/.test(id)||value?.kind!=="migration-media-v1"||id!=="import-stage-"+value.operationId||!Array.isArray(value.originals)||!projection||!value.originals.every(r=>typeof r?.attachmentId==="string"&&r.attachmentId.startsWith("local-"+projection.actor+"-imp-")))return Promise.resolve(no("VALIDATION_ERROR"));
   return write("draft.save",{id,expectedRevision,value})
  },
  remove:(id,expectedRevision)=>draftRows.some(r=>r.id===id&&isImportCheckpoint(r))?write("draft.remove",{id,expectedRevision}):Promise.resolve(no("NOT_FOUND"))
 };
 function acceptInline(v){
  try{if(!plain(v)||v.drafts?.generation!==v.generation||!Array.isArray(v.drafts?.items))throw Error("INVALID_VIEW");install(v);draftRows=clone(v.drafts.items);status(pending?"unknown":"ready");return {ok:true,code:"OK",data:v}}catch(err){media.clear();model=null;projection=null;draftRows=[];status("stale",err.message);return no(err.message)}
 }
 function acceptDelta(p){
  try{
   if(!plain(p)||!projection||!deltaView||p.actor!==projection.actor||p.baseGeneration!==projection.generation||!Number.isSafeInteger(p.generation)||p.generation<p.baseGeneration||!plain(p.shared))throw Error("INVALID_DELTA");
   if(Object.keys(p).some(k=>!["baseGeneration","generation","actor","shared","settings","notification","notificationMeta","notificationPatch","drafts","media","mediaPrune","mediaLimits","publicProfiles"].includes(k)))throw Error("INVALID_DELTA");
   function patchRows(rows,patch){
    if(!Array.isArray(rows)||!plain(patch)||!Array.isArray(patch.upsert)||!Array.isArray(patch.remove)||Object.keys(patch).some(k=>!["upsert","remove","order","append"].includes(k)))throw Error("INVALID_DELTA");
    const map=new Map(rows.map(r=>[r.id,r])),ids=new Set();
    for(const id of patch.remove){if(typeof id!=="string"||!map.delete(id))throw Error("INVALID_DELTA")}
    for(const row of patch.upsert){if(!plain(row)||typeof row.id!=="string"||ids.has(row.id))throw Error("INVALID_DELTA");ids.add(row.id);map.set(row.id,row)}
    if(Object.hasOwn(patch,"append")&&(patch.append!==true||Object.hasOwn(patch,"order")||projection.compactDelta!==true))throw Error("INVALID_DELTA");
    const order=patch.append===true?[...rows.map(r=>r.id).filter(id=>map.has(id)&&!ids.has(id)),...patch.upsert.map(r=>r.id)]:Object.hasOwn(patch,"order")?patch.order:rows.map(r=>r.id);
    if(!Array.isArray(order)||order.length!==map.size||new Set(order).size!==map.size||order.some(id=>!map.has(id)))throw Error("INVALID_DELTA");
    return order.map(id=>map.get(id));
   }
   const v=clone(projection);v.generation=p.generation;v.drafts={generation:p.generation,items:clone(draftRows)};
   const groups={domain:"shards",medical:"records",notes:"records"};
   for(const [name,patch] of Object.entries(p.shared)){
    if(!Object.hasOwn(groups,name)||!plain(patch)||!plain(patch.rows)||!plain(patch.history)||!Number.isSafeInteger(patch.generation)||patch.generation<v.shared[name].generation)throw Error("INVALID_DELTA");
    const group=v.shared[name],key=groups[name];group.generation=patch.generation;
    for(const [k,rowPatch] of Object.entries(patch.rows)){if(!Object.hasOwn(group[key],k))throw Error("INVALID_DELTA");group[key][k]=patchRows(group[key][k],rowPatch)}
    if(Object.hasOwn(patch.history,"unchanged")){if(patch.history.unchanged!==true||Object.keys(patch.history).length!==1||projection.compactDelta!==true)throw Error("INVALID_DELTA")}
    else if(Object.hasOwn(patch.history,"appendStatus")){const rows=patch.history.appendStatus;if(projection.compactDelta!==true||name!=="medical"||projection.historyMode!=="paged"||Object.keys(patch.history).length!==1||!Array.isArray(rows)||rows.length!==1||rows.some(h=>h?.type!=="concern"||typeof h.recordId!=="string"||typeof h.before?.status!=="string"||typeof h.after?.status!=="string"||h.before.status===h.after.status))throw Error("INVALID_DELTA");group.history.push(...rows)}
    else if(Object.hasOwn(patch.history,"replace")){if(!Array.isArray(patch.history.replace))throw Error("INVALID_DELTA");group.history=patch.history.replace}
    else{if(patch.history.baseLength!==group.history.length||!Array.isArray(patch.history.append))throw Error("INVALID_DELTA");group.history.push(...patch.history.append)}
   }
   for(const k of ["settings","notification","drafts","mediaLimits","publicProfiles"])if(Object.hasOwn(p,k))v[k]=p[k];
   if(Object.hasOwn(p,"notificationPatch")){const n=p.notificationPatch;if(projection.compactDelta!==true||Object.hasOwn(p,"notification")||Object.hasOwn(p,"notificationMeta")||!plain(n)||Object.keys(n).some(k=>!["generation","sequence","settings","upsert"].includes(k))||!Number.isSafeInteger(n.generation)||n.generation<v.notification.generation||n.sequence!==v.notification.sequence)throw Error("INVALID_DELTA");const inbox=v.notification.inbox.slice();if(Object.hasOwn(n,"upsert")){if(!Array.isArray(n.upsert)||n.upsert.length>1)throw Error("INVALID_DELTA");for(const row of n.upsert){const i=inbox.findIndex(x=>x.id===row?.id);if(i<0||row.userId!==projection.actor||JSON.stringify({...inbox[i],readAt:row.readAt})!==JSON.stringify(row))throw Error("INVALID_DELTA");inbox[i]=row}}v.notification={...v.notification,generation:n.generation,sequence:n.sequence,...(Object.hasOwn(n,"settings")?{settings:n.settings}:{}),inbox}}
   if(Object.hasOwn(p,"notificationMeta")){const n=p.notificationMeta;if(projection.compactDelta!==true||Object.hasOwn(p,"notification")||!plain(n)||Object.keys(n).length!==2||!Number.isSafeInteger(n.generation)||n.generation<v.notification.generation||!Number.isSafeInteger(n.sequence)||n.sequence<v.notification.sequence)throw Error("INVALID_DELTA");v.notification={...v.notification,generation:n.generation,sequence:n.sequence}}
   if(Object.hasOwn(p,"media"))v.media=patchRows(v.media,p.media);
   if(Object.hasOwn(p,"mediaPrune")){
    const candidates=p.mediaPrune;if(projection.compactDelta!==true||projection.historyMode!=="paged"||!Array.isArray(candidates)||candidates.length>100||new Set(candidates).size!==candidates.length||candidates.some(k=>typeof k!=="string"||!/^local-[A-Za-z0-9_-]+$/.test(k)||!projection.media.some(m=>m.id===k)))throw Error("INVALID_DELTA");
    // Match the server's paged projection. Other current records, public
    // profiles and private recovery/checkpoints may still refer to this file.
    const referenced=new Set(),walk=x=>{if(!x||typeof x!=="object")return;if(Object.hasOwn(x,"attachmentId"))referenced.add(x.attachmentId);for(const y of Object.values(x))walk(y)};
    walk(v.shared);walk(v.publicProfiles);walk(v.drafts.items);
    const remove=new Set(candidates.filter(k=>!referenced.has(k)));v.media=v.media.filter(m=>!remove.has(m.id))
   }
   return acceptInline(v);
  }catch{media.clear();model=null;projection=null;draftRows=[];status("stale","INVALID_DELTA");return no("INVALID_DELTA")}
 }
 async function refreshInner(e,forceFull=false){
  // All supported paired deployments use one generation-consistent view.
  const params={includeDrafts:true,...(wantPaged?{historyMode:"paged"}:{}),...(!forceFull&&deltaView&&projection&&model&&(projection.historyMode==="paged")===wantPaged?{knownGeneration:projection.generation}:{})};
  const z=await callBusy("view.load",params,{},e);
  if(e!==epoch)return no("CANCELLED");
  if(z.ok){previewQuotaBlocked=false;media.resetPreviewFailures()}
  if(!z.ok){if(expired(z)){disconnect();return z}status("stale",z.code);return z}
  if(z.data?.notModified===true){
   if(!deltaView||!projection||!model||z.data.actor!==projection.actor||z.data.generation!==projection.generation||(z.data.historyMode??"full")!==(projection.historyMode??"full")){status("stale","INVALID_VIEW");return no("INVALID_VIEW")}
   try{media.configure(z.data.mediaLimits);if(z.data.mediaLimits)projection.mediaLimits=clone(z.data.mediaLimits)}catch{status("stale","INVALID_MEDIA_LIMIT");return no("INVALID_MEDIA_LIMIT")}
   status(pending?"unknown":"ready");return {ok:true,code:"OK",data:{...clone(projection),drafts:{generation:projection.generation,items:clone(draftRows)}}}
  }
  return acceptInline(z.data);
 }
 async function refresh(initialView=null){
  if(held)return no("BUSY");held=true;const e=epoch;status("loading");
  try{if(!await waitPreview(e))return no("CANCELLED");if(initialView!==null){const z=acceptInline(initialView);if(z.ok)return z}return await refreshInner(e)}finally{held=false}
 }
 async function write(action,payload){
  if(held)return no("BUSY");
  if(!model||phase!=="ready"||pending)return no("REFRESH_REQUIRED");
  held=true;const e=epoch;status("saving");
  try{
   const trashWrite=["trash.delete","trash.restore","trash.purge"].includes(action);
   if(!await waitPreview(e))return no("CANCELLED");
   // Soft delete/restore can use a verified compact delta. Purge and older
   // backends still require a complete projection.
   const options=inlineView?{includeView:true,...(projection.historyMode==="paged"?{historyMode:"paged"}:{}),...((!trashWrite||action!=="trash.purge"&&projection.mediaLimits?.trashDelta===true&&projection.compactDelta===true&&projection.historyMode==="paged")&&deltaView?{deltaBase:projection.generation,...(projection.compactDelta===true&&projection.historyMode==="paged"?{compactDelta:true,...(projection.mediaLimits?.notificationPatch===true&&["notification.mark","notification.settings.update","notification.settings.reset"].includes(action)?{notificationPatch:true}:{})}:{})}:{})}:{};
   // Only ledger-backed record writes retry a definitive BUSY, with identical payload/revision/operationId.
   const z=await callBusy(action,payload,options,e,["record.create","record.update","settings.update","trash.purge"].includes(action)&&typeof payload.operationId==="string");if(e!==epoch)return no("CANCELLED");
   if(await confirmSessionLost(z,e)){disconnect();return z}if(e!==epoch)return no("CANCELLED");
   if(z.code==="OUTCOME_UNKNOWN"){pending={action,payload:clone(payload)};status("unknown",z.code);return z}
   // Re-read on known success or conflict. A failed refresh never converts a
   // confirmed mutation into a retryable failure.
   if(z.ok||["CONFLICT","STALE_REVISION","STALE_NOTIFICATION_GENERATION","STALE_GENERATION"].includes(z.code)){
    // The server already attempted this projection and hit the provider quota.
    // Do not repeat the same expensive read; the mutation result stays confirmed.
    if(z.viewCode==="FIRESTORE_QUOTA"&&!Object.hasOwn(z,"view")&&!Object.hasOwn(z,"viewDelta")){status("stale","FIRESTORE_QUOTA");return {...z,refreshRequired:true,refreshCode:"FIRESTORE_QUOTA"}}
    const inlineTrash=trashWrite&&Object.hasOwn(z,"view");
    let r=Object.hasOwn(z,"viewDelta")?acceptDelta(z.viewDelta):trashWrite?(inlineTrash?acceptInline(z.view):await refreshInner(e,true)):Object.hasOwn(z,"view")?acceptInline(z.view):await refreshInner(e);
    if(trashWrite&&!r.ok&&r.code!=="FIRESTORE_QUOTA"&&(inlineTrash||Object.hasOwn(z,"viewDelta"))&&e===epoch)r=await refreshInner(e,true);
    if(z.ok&&trashWrite){
     const targets=action==="trash.purge"?payload.targets:[payload.target],matches=()=>!!model&&targets.every(t=>{const inTrash=model.trash().some(x=>x.type===t.type&&x.id===t.id),active=!!model.get(t.type,t.id);return action==="trash.delete"?inTrash&&!active:action==="trash.restore"?!inTrash&&active:!inTrash&&!active});
     // A stale or inconsistent response cannot silently finish the operation.
     // A fresh full read is still the fallback; never repeat the mutation.
     if(r.ok&&!matches()&&e===epoch)r=await refreshInner(e,true);
     if(r.ok&&!matches()){status("stale","TRASH_VIEW_MISMATCH");r=no("TRASH_VIEW_MISMATCH")}
    }
    if(!r.ok)return {...z,refreshRequired:true,refreshCode:r.code};
   }else status("ready",z.code);
   return z;
  }finally{held=false}
 }
 async function resolveUnknown(){
  if(held)return no("BUSY");if(!pending)return no("NOT_FOUND");
  const op=pending.payload.operationId;
  if(!op)return no("MANUAL_RECONCILIATION_REQUIRED");
  held=true;const e=epoch;
  try{
   const z=await client.call("operation.status",{operationId:op});if(e!==epoch)return no("CANCELLED");
   if(await confirmSessionLost(z,e)){disconnect();return z}if(e!==epoch)return no("CANCELLED");
   if(!z.ok){status("unknown",z.code);return z}
   pending=null;const r=await refreshInner(e);return {...z.data.result,...(!r.ok?{refreshRequired:true,refreshCode:r.code}:{})};
  }finally{held=false}
 }
 async function retryUnknown(){
  if(held)return no("BUSY");if(!pending?.payload.operationId)return no("MANUAL_RECONCILIATION_REQUIRED");
  const saved=clone(pending),e=epoch;
  const checked=await resolveUnknown();if(checked.code!=="NOT_FOUND")return checked;
  if(e!==epoch||!pending||pending.payload.operationId!==saved.payload.operationId)return no("CANCELLED");
  const refreshed=await acknowledgeUnknown();if(!refreshed.ok)return refreshed;
  if(e!==epoch)return no("CANCELLED");
  // Reuse the identical command, original revision and operation ID; no new record ID.
  return write(saved.action,saved.payload);
 }
 // An unresolved non-ledger command is never silently reissued.
 async function acknowledgeUnknown(){if(held)return no("BUSY");if(!pending)return no("NOT_FOUND");held=true;const e=epoch;try{const r=await refreshInner(e);if(r.ok){pending=null;status("ready")}return r}finally{held=false}}
 const localSearchCache=new Map(),searchKey=()=> "nyanz-search-v1:"+String(globalThis.location?.pathname??"")+":"+projection?.actor;
 const searchNorm=s=>String(s??"").normalize("NFKC").trim().toLowerCase();
 function readLocalSearch(){const key=searchKey();if(localSearchCache.has(key))return localSearchCache.get(key);let rows=[];try{const value=JSON.parse(globalThis.localStorage?.getItem(key)??"[]");if(Array.isArray(value))rows=value.filter(x=>typeof x?.keywords==="string"&&x.keywords.trim()&&x.keywords.length<=1000&&typeof x.usedAt==="string").slice(0,30)}catch{}localSearchCache.set(key,rows);return rows}
 function mergedSearch(remote){const rows=[...readLocalSearch(),...remote].sort((a,b)=>String(b.usedAt).localeCompare(String(a.usedAt))),seen=new Set();return rows.filter(x=>{const k=searchNorm(x.keywords);if(seen.has(k))return false;seen.add(k);return true}).slice(0,30)}
 const settings=()=>{const s=requireModel().settings();return projection?.localSearchHistory===true?{...s,searchHistory:mergedSearch(s.searchHistory)}:s},op=()=>uuid();
 function rememberSearch(keywords,operationId){if(!keywords.trim())return Promise.resolve({ok:true});if(projection?.localSearchHistory!==true)return settingCommand("settings.rememberSearch",{keywords},settings().revision,operationId);if(phase!=="ready"||!model)return Promise.resolve(no("REFRESH_REQUIRED"));if(keywords.length>1000)return Promise.resolve(no("VALIDATION_ERROR"));const key=searchKey(),rows=[{keywords,filters:{},usedAt:now()},...readLocalSearch().filter(x=>searchNorm(x.keywords)!==searchNorm(keywords))].slice(0,30);localSearchCache.set(key,rows);try{globalThis.localStorage?.setItem(key,JSON.stringify(rows))}catch{}return Promise.resolve({ok:true,code:"OK"})}
 const resultItem=z=>z.ok?{...z,item:z.data}:z;
 const save=(type,fields,old=null,operationId=op())=>write(old?"record.update":"record.create",old?{operationId,target:ref(old),expectedRevision:old.revision,fields}:{operationId,type,fields}).then(resultItem);
 const targetCommand=(action,r,extra={},operationId=op())=>write(action,{operationId,target:ref(r),expectedRevision:r.revision,...extra});
 const idCommand=(action,r,extra={},operationId=op())=>write(action,{operationId,id:r.id,expectedRevision:r.revision,...extra});
 const settingCommand=(action,extra,expectedRevision=settings().revision,operationId=op())=>write(action,{operationId,expectedRevision,...extra});
 const methods={
  save,createTagged:(type,fields,initialTagIds,operationId=op())=>write("record.create",{operationId,type,fields,initialTagIds}).then(resultItem),updateSettings:(patch,revision=settings().revision,operationId=op())=>settingCommand("settings.update",{patch},revision,operationId),
  trashChange:(r,restore=false,operationId=op())=>targetCommand(restore?"trash.restore":"trash.delete",r,{},operationId),
  purgePreview:targets=>auxiliary(call=>call("trash.purgePreview",{targets})),purgeTrash:(targets,expectedGeneration,operationId=op())=>write("trash.purge",{operationId,targets,expectedGeneration}),
  setRecordTags:(r,tagIds,expectedRevision,operationId=op())=>write("tags.set",{operationId,target:ref(r),expectedRevision,tagIds}),
  link:(r,other,kind,operationId=op())=>{const pair=requireModel().relationKinds[kind];if(!pair)return Promise.resolve(no("VALIDATION_ERROR"));const [a,b]=r.type===pair[0]?[r,other]:[other,r];return write("relation.link",{operationId,kind,from:revRef(a),to:revRef(b)})},
  unlink:(r,operationId=op())=>idCommand("relation.unlink",r,{},operationId),
  catAppearance:(r,fields,operationId=op())=>idCommand("cat.appearance",r,fields,operationId),
  duplicateNote:(r,operationId=op())=>idCommand("note.duplicate",r,{},operationId).then(resultItem),
  moveRecord:(r,direction,operationId=op())=>targetCommand("record.move",r,{direction},operationId),
  removeFolder:(r,operationId=op())=>idCommand("folder.remove",r,{},operationId),
  removeTemplate:(r,operationId=op())=>idCommand("template.remove",r,{},operationId),
  removeTag:(r,operationId=op())=>idCommand("tags.remove",r,{},operationId),
  mergeTags:(a,b,operationId=op())=>write("tags.merge",{operationId,sourceId:a.id,targetId:b.id,sourceRevision:a.revision,targetRevision:b.revision}),
  mark:(r,kind)=>{const s=settings(),enabled=kind==="pin"?!s.notePins.some(x=>x.noteId===r.id):!s.favorites.some(x=>x.target.type===r.type&&x.target.id===r.id);return settingCommand("settings.mark",{kind,target:ref(r),enabled},s.revision)},
  moveFavorite:(r,direction,operationId=op(),revision=settings().revision)=>settingCommand("settings.moveFavorite",{target:ref(r),direction},revision,operationId),
  rememberSearch:(keywords,operationId=op())=>rememberSearch(keywords,operationId),
  saveSearch:(name,keywords,catIds,filters)=>settingCommand("settings.update",{patch:{savedSearches:[...settings().savedSearches,{id:op(),name:name.trim(),keywords,catIds,filters}]}}),
  removeSearch:id=>settingCommand("settings.update",{patch:{savedSearches:settings().savedSearches.filter(x=>x.id!==id)}}),
  appendConcern:(r,body,occurredAt,operationId=op())=>idCommand("concern.append",r,{body,occurredAt},operationId),
  editConcernEntry:(r,entryId,body,occurredAt,operationId=op())=>idCommand("concern.editEntry",r,{entryId,body,occurredAt},operationId),
  useBenefits:(r,benefitIds,usedDate,memo,operationId=op(),expectedRevision=r.revision)=>write("benefit.use",{operationId,membershipId:r.id,expectedRevision,benefitIds,usedDate,memo}),
  createFromPlan:(planId,expectedRevision,type,fields,operationId=op())=>write("plan.createRecord",{operationId,planId,expectedRevision,type,fields}).then(resultItem),
  visitFromAppointment:(appointmentId,expectedRevision,fields,operationId=op())=>write("appointment.createVisit",{operationId,appointmentId,expectedRevision,fields}).then(resultItem),
  notificationPreview:()=>Promise.resolve(no("SERVER_SCHEDULER_NOT_CONNECTED"))
 };
 const notifications={
  list:(actor,unread=false)=>actor===projection?.actor?requireModel().notifications.list(actor,unread):no("FORBIDDEN"),
  getSettings:actor=>actor===projection?.actor?requireModel().notifications.getSettings(actor):no("FORBIDDEN"),
  mark:(actor,id)=>actor===projection?.actor?write("notification.mark",{id}).then(z=>z.ok?{...z,data:z.data.result}:z):Promise.resolve(no("FORBIDDEN")),
  markAll:actor=>actor===projection?.actor?write("notification.markAll",{expectedGeneration:projection.notification.generation}):Promise.resolve(no("FORBIDDEN")),
  setMany:(actor,patches)=>actor===projection?.actor?write("notification.settings.update",{expectedGeneration:projection.notification.generation,patches}):Promise.resolve(no("FORBIDDEN")),
  reset:actor=>actor===projection?.actor?write("notification.settings.reset",{expectedGeneration:projection.notification.generation}):Promise.resolve(no("FORBIDDEN"))
 };
 const push={status:deviceId=>auxiliary(call=>call("push.status",{deviceId})),register:(deviceId,token)=>auxiliary(call=>call("push.register",{deviceId,token})),remove:deviceId=>auxiliary(call=>call("push.remove",{deviceId})),prefs:(deviceId,prefs)=>auxiliary(call=>call("push.prefs",{deviceId,prefs})),test:deviceId=>auxiliary(call=>call("push.test",{deviceId}))};
 const operationStatus=operationId=>auxiliary(call=>call("operation.status",{operationId}));
 const deviceNotifications=()=>{const n=projection?.notification;return (n?.inbox??[]).map(r=>({id:r.id,unread:!r.readAt,enabled:n.settings?.[r.kind]?.push===true&&r.delivery?.pushState==="not_connected"}))};
 const storageUsage=()=>auxiliary(call=>call("storage.usage",{}));
 const storageAudit=()=>auxiliary(call=>call("storage.auditStatus",{}));
 const recordPages={
  list:(type,offset=0,generation=null)=>auxiliary(call=>call("record.page",{type,offset,limit:30,generation})),
  search:(catIds,keywords,filters,offset=0,generation=null)=>auxiliary(call=>call("record.searchPage",{catIds,keywords,filters,offset,limit:30,generation})),
  history:(type,id,offset=0,generation=null)=>auxiliary(call=>call("record.historyPage",{target:{type,id},offset,limit:30,generation}))
 };
 const backups={prepareZip:progress=>auxiliary(call=>prepareBackupZip(call,progress)),status:()=>auxiliary(call=>call("backup.status",{})),request:(fresh=false)=>auxiliary(call=>call("backup.request",fresh?{fresh:true}:{})),schedule:schedule=>auxiliary(call=>call("backup.schedule",{schedule})),restoreList:(offset=0,generation=null)=>auxiliary(call=>call("backup.restoreList",{offset,limit:30,generation})),restorePreview:(selection,generation)=>auxiliary(call=>call("backup.restorePreview",{selection,generation})),restorePlan:(selection,generation)=>auxiliary(call=>call("backup.restorePlan",{selection,generation}))};
 const conflicts={list:(offset=0,limit=30)=>auxiliary(call=>call("conflict.list",{offset,limit})),get:id=>auxiliary(call=>call("conflict.get",{id}))};
 const mediaLimits=()=>clone(projection?.mediaLimits??{maxFile:12*1024*1024,maxCommittedBytes:24*1024*1024,maxCommittedCount:100,maxStageBytes:24*1024*1024});
 const reservationSearch=criteria=>auxiliary(call=>call("reservation.search",criteria));
 const reservationOpenWeek=selection=>auxiliary(call=>call("reservation.openWeek",selection));
 const api={mode:"CONNECTED_SYNTHETIC_ONLY",reservationSearch,reservationOpenWeek,publicProfile:id=>clone(projection?.publicProfiles?.[id]??(id===projection?.actor?projection?.settings?.userProfile??null:null)),operationStatus,deviceNotifications,storageUsage,storageAudit,recordPages,backups,conflicts,mediaLimits,refresh,disconnect,state,write,resolveUnknown,retryUnknown,acknowledgeUnknown,settings,notifications,push,media,drafts,importCheckpoints,...methods};
 for(const k of readMethods)api[k]=(...args)=>requireModel()[k](...args);
 for(const k of ["actor","otherActor","names","visible","trashTypes","relationKinds"])Object.defineProperty(api,k,{get:()=>requireModel()[k],enumerable:true});
 return api;
}
export {createConnectedData};
