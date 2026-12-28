// Integration boundary. Synthetic fixtures only; no HTTP deployment or real account mapping.
import {createP02b} from "../p02b/core.mjs";
import {createSnapshotJournal} from "./snapshot-journal.mjs";
import {createCommandGateway} from "./command-gateway.mjs";
import {createStagingStore} from "./staging-store.mjs";
import {createDemoData} from "../app/data.mjs";
import {detectMedia} from "../app/media.mjs";
import {createP03} from "../p03/domain-v012.mjs";
import {createNotifications} from "../p08/notifications.mjs";
import {createRichCodec} from "../app/rich.mjs";

const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
const own=(x,k)=>Object.hasOwn(x,k);
const ident=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const clone=x=>JSON.parse(JSON.stringify(x));
const no=code=>({ok:false,code});
const authActions=["session.challenge","session.login","session.me","session.logout","admin.members","session.driveToken"];
const anonymous=["session.challenge","session.login"];
const volatileMedia=["media.begin","media.chunk","media.finish","media.discard","media.upload"];
const inlineActions=["session.login","record.create","record.update","settings.update","trash.delete","trash.restore","trash.purge","relation.link","relation.unlink","tags.set","tags.merge","tags.remove","settings.mark","folder.remove","template.remove","concern.append","concern.editEntry","benefit.use","plan.createRecord","appointment.createVisit","notification.settings.update","notification.settings.reset","notification.mark","notification.markAll","draft.save","draft.remove","draft.submit","note.duplicate","record.move","settings.moveFavorite","settings.rememberSearch","cat.appearance"];
function createSyntheticServer({mode,port,hash,hashBytes,byteSize,authEnv,uuid,now=()=>Date.now(),allowVolatileMedia=false,authPolicy="FIXTURE",reuseParts=false,compact=false,deferMedia=false,cacheAuth=false,cacheHead=false,maxCommittedBytes=24*1024*1024,maxCommittedCount=100,maxOriginalBytes=12*1024*1024,storageQuota=null,deltaViews=false,backupControl=null,binaryTransfer=null,stagePortFactory=null,recordOriented=false,journalPort=null,journalFactory=createSnapshotJournal,largeMediaFactory=null,maxStageBytes=24*1024*1024}){
 if(mode!=="SYNTHETIC_ONLY"||!["FIXTURE","GOOGLE_BOUND"].includes(authPolicy)||!port||!authEnv||[hash,hashBytes,byteSize,uuid,now,authEnv.hash,authEnv.equal].some(f=>typeof f!=="function"))throw Error("DISABLED");
 const dataPort=journalPort??port;
 if(journalPort&&[dataPort.withLock,dataPort.readHead,dataPort.writeHead,dataPort.putBlob,dataPort.getBlob].some(f=>typeof f!=="function"))throw Error("DISABLED");
 let requestHeld=false,journalHeld=false,requestCache=null,cachedUnits=0,requestAuth=null,requestHead=undefined,requestToken=null;
 const requireRequest=()=>{if(!requestHeld)throw Error("LOCK_REQUIRED")};
 function withRequest(fn){
  if(requestHeld)throw Error("BUSY");
  return dataPort.withLock(()=>{requestHeld=true;requestToken={};requestCache=new Map();cachedUnits=0;requestAuth=null;requestHead=undefined;try{return fn()}finally{journal.clearRequestCache();requestToken=null;requestCache.clear();requestCache=null;cachedUnits=0;requestAuth=null;requestHead=undefined;requestHeld=false}});
 }
 const backend={
  withLock(fn){requireRequest();if(journalHeld)throw Error("BUSY");journalHeld=true;try{return fn()}finally{journalHeld=false}},
  ...(typeof dataPort.putOriginal==="function"&&typeof dataPort.getOriginal==="function"?{putOriginal(m,b){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.putOriginal(m,b)},getOriginal(r,m){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.getOriginal(r,m)}}:{}),
  ...(typeof dataPort.getOriginalRange==="function"?{...(dataPort.rangeReadLimit?{rangeReadLimit:dataPort.rangeReadLimit}:{}),getOriginalRange(r,m,offset,length){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.getOriginalRange(r,m,offset,length)}}:{}),
  ...(typeof dataPort.getOriginalForDisplay==="function"?{getOriginalForDisplay(r,m){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.getOriginalForDisplay(r,m)}}:{}),
  ...(typeof dataPort.shareOriginal==="function"?{shareOriginal(r,m,readers){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.shareOriginal(r,m,readers)}}:{}),
  ...(typeof dataPort.openOriginal==="function"?{openOriginal(r,m,actor,readers){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.openOriginal(r,m,actor,readers)}}:{}),
  ...(typeof dataPort.getOriginalThumbnail==="function"?{getOriginalThumbnail(r,m){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.getOriginalThumbnail(r,m)}}:{}),
  ...(typeof dataPort.renameOriginal==="function"?{renameOriginal(r,m,n){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.renameOriginal(r,m,n)}}:{}),
  ...(typeof dataPort.beginBatch==="function"?{beginBatch(){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.beginBatch()}}:{}),
  ...(typeof dataPort.flushBatch==="function"?{flushBatch(){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.flushBatch()}}:{}),
  ...(typeof dataPort.prefetchBlobs==="function"?{prefetchBlobs(refs){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.prefetchBlobs(refs)}}:{}),
  putBlob(v){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return dataPort.putBlob(v)},
  // Immutable JSON blobs: reuse only within the same physical lock. Every request starts cold.
  // New writes still require an actual Drive read-back; never cache an unverified put.
  getBlob(k){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");if(requestCache.has(k))return requestCache.get(k);const raw=dataPort.getBlob(k);if(typeof raw==="string"&&cachedUnits+raw.length<=8*1024*1024){requestCache.set(k,raw);cachedUnits+=raw.length}return raw},
  readHead(){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");if(cacheHead&&requestHead!==undefined)return clone(requestHead);const h=dataPort.readHead();if(cacheHead)requestHead=clone(h);return h},
  // Port still checks prior generation. Invalidate BEFORE write, including ambiguous failures;
  // the next read is always a real persisted head read-back, never the proposed value.
  writeHead(v){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");requestHead=undefined;return dataPort.writeHead(v)}
 };
 // GOOGLE_BOUND is a dedicated synthetic-only OAuth integration candidate:
 // unlike the owner smoke, every active principal must have a verified subject.
 const bound=authPolicy==="GOOGLE_BOUND",cfg=authEnv.config;
 if(bound&&(!cfg||typeof cfg.clientId!=="string"||!/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(cfg.clientId)||typeof cfg.redirectUri!=="string"||!/^https:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9_./-]+$/.test(cfg.redirectUri)||typeof authEnv.derive!=="function"||typeof authEnv.exchange!=="function"))throw Error("DISABLED");
 const opaque=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{43}$/.test(x),digest=x=>opaque(x)||!bound&&typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
 const subject=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,255}$/.test(x);
 const email=x=>typeof x==="string"&&x.length<=254&&/^[a-z0-9._+%-]+@gmail\.com$/.test(x);
 const ts=x=>Number.isSafeInteger(x)&&x>=0,unique=a=>new Set(a).size===a.length;
 const checkAuth=s=>{
  if(!plain(s)||!ts(s.seq)||!Array.isArray(s.challenges)||s.challenges.length>8||!Array.isArray(s.sessions)||s.sessions.length>32||!Array.isArray(s.members)||s.members.length!==2)throw Error("STATE");
  for(const [id,role] of [["fixture-admin","admin"],["fixture-member","member"]]){
   if(s.members.filter(u=>plain(u)&&u.userId===id&&u.role===role).length!==1)throw Error("STATE");
  }
  for(const u of s.members){
   if(!["invited","active","disabled"].includes(u.state)||typeof u.displayName!=="string"||!u.displayName.trim()||u.displayName.length>100||own(u,"subject")&&!subject(u.subject))throw Error("STATE");
   if(u.state==="invited"&&(own(u,"subject")||!email(u.email)||!ts(u.inviteExpires)))throw Error("STATE");
   if(bound&&u.state==="active"&&(!subject(u.subject)||own(u,"email")||own(u,"inviteExpires")))throw Error("STATE");
   if(own(u,"verifiedEmail")&&(!u.subject||!email(u.verifiedEmail)))throw Error("STATE");
  }
  if(!unique(s.members.filter(u=>u.subject).map(u=>u.subject))||!unique(s.members.filter(u=>u.state==="invited").map(u=>u.email)))throw Error("STATE");
  for(const c of s.challenges)if(!plain(c)||!digest(c.stateHash)||!opaque(c.nonce)||!opaque(c.codeChallenge)||!ts(c.expires))throw Error("STATE");
  if(!unique(s.challenges.map(c=>c.stateHash)))throw Error("STATE");
  for(const x of s.sessions)if(!plain(x)||!digest(x.tokenHash)||!ts(x.last)||!ts(x.expires)||x.last>=x.expires||!s.members.some(u=>u.userId===x.userId&&u.state!=="invited"))throw Error("STATE");
  if(!unique(s.sessions.map(x=>x.tokenHash)))throw Error("STATE");
  if(own(s,"window")&&(!plain(s.window)||!ts(s.window.start)||!ts(s.window.count)||s.window.count>12))throw Error("STATE");
 };
 const auth=createP02b({...authEnv,now:()=>Math.floor(now()/1000),uuid,tx(fn){
  requireRequest();const old=cacheAuth&&requestAuth!==null?requestAuth:port.readAuth();checkAuth(old);const next=clone(old),result=fn(next);checkAuth(next);
  if(JSON.stringify(old)!==JSON.stringify(next))port.writeAuth(next);if(cacheAuth)requestAuth=next;return result;
 }});
 const journal=journalFactory({backend,mode,hash,hashBytes,byteSize,detectMedia,reuseParts,compact,deferMedia,recordOriented,requestScope:()=>requestHeld?requestToken:null,maxCommittedBytes,maxCommittedCount,maxOriginalBytes});
 const baseStaging=typeof port.readStageHead==="function"&&typeof port.writeStageHead==="function"?createStagingStore({port,mode,hash,hashBytes,byteSize,detectMedia,maxOriginalBytes,maxStageBytes}):null;
 const staging=baseStaging&&typeof stagePortFactory==="function"?{native:baseStaging.native,open:()=>createStagingStore({port:stagePortFactory(port),mode,hash,hashBytes,byteSize,detectMedia,maxOriginalBytes,maxStageBytes}).open()}:baseStaging;
 function prepareVisit(snapshot,actor,req,lookup,t){
  const domain=createP03({initialState:snapshot.domain,actor,uuid,now:()=>new Date(t).toISOString(),richCodec:createRichCodec(lookup)});
  const z=domain.save(req);if(!z.ok)return z;
  const notifications=createNotifications({initialState:snapshot.notifications,now:()=>t});
  const n=notifications.generate([{kind:"other_update",occurrenceId:req.operationId,at:t,recipients:["fixture-admin","fixture-member"],actor,target:{type:"visit",id:z.item.id}}]);if(!n.ok)return n;
  const next={domain:domain.snapshot(),notifications:notifications.snapshot()},entry=next.domain.operations[req.operationId];
  return entry?{ok:true,snapshot:next,entry}:no("INTEGRITY_ERROR");
 }
 const largeMedia=typeof largeMediaFactory==="function"?largeMediaFactory({staging,journal}):null;
 const gateway=createCommandGateway({auth,journal,largeMedia,maxStageBytes,prepareVisit,makeNotifications:initialState=>createNotifications({initialState,now}),mode,byteSize,detectMedia,staging,now,hashBytes,binaryTransfer,deferMedia,storageQuota,deltaViews,backupControl,thumbnailStore:deferMedia&&typeof port.readDerived==="function"&&typeof port.writeDerived==="function"?{hash,read:port.readDerived,write:port.writeDerived,...(typeof port.repairDerived==="function"?{repair:port.repairDerived}:{}),cacheProvider:port.cacheProvider===true}:null,withRequestLock(fn){requireRequest();return fn()},makeData:(initialState,actor,mediaLookup,recordCounts)=>createDemoData({initialState,actor,mediaLookup,recordCounts,uuid,now:()=>new Date(now()).toISOString()})});
 // Owner-only method. Never exposed through the request router.
 function initializeFixtures(){try{return withRequest(()=>{checkAuth(port.readAuth());const data=createDemoData({uuid,now:()=>new Date(now()).toISOString()});return journal.initialize(data.snapshot())})}catch(e){return no(e.message==="BUSY"?"BUSY":"MAINTENANCE")}}
 // Owner-only tick, suitable for a time-driven GAS trigger. No HTTP route.
 function runScheduledNotifications({daily=false,sparse=false}={}){
  try{return withRequest(()=>{
   checkAuth(port.readAuth());let bounded=false,current;if(typeof journal.readScheduledCurrent==="function"&&typeof journal.commitScheduledNotifications==="function"){current=journal.readScheduledCurrent({daily,targetedOnly:sparse});bounded=current.ok;if(!bounded&&current.code!=="NOT_IMPLEMENTED")return current}if(!bounded)current=journal.readCurrent({metadataOnly:deferMedia});if(!current.ok)return current;
   const {snapshot,generation,media,mediaQuota=null}=current.data,originals=new Map(media.map(m=>[m.id,m]));
   const model=createDemoData({initialState:snapshot,actor:"fixture-admin",mediaLookup:id=>originals.get(id),uuid,now:()=>new Date(now()).toISOString()});
   const z=model.notificationPreview({daily,includeNextDue:sparse});if(!z.ok)return z;
   // Operational alerts use the same per-recipient preferences and daily JST deduplication.
   // Optional quota/status failures must not interrupt appointment notifications.
   const at=now(),dayKey=t=>Number.isSafeInteger(t)&&t>=0&&t<=at?new Date(t+9*3600000).toISOString().slice(0,10):null,day=dayKey(at),events=[];
   const add=(kind,occurrenceDay=day)=>events.push({kind,occurrenceId:occurrenceDay,at,recipients:["fixture-admin","fixture-member"],target:null});
   const backupDay=t=>{const key=dayKey(t);return key&&(key===day||(daily||sparse)&&key===new Date(at-86400000+9*3600000).toISOString().slice(0,10))?key:null};
   const bytes=mediaQuota?.bytes??media.reduce((n,m)=>n+(m.size??m.bytes?.length??0),0);
   let warning=bytes>=maxCommittedBytes*0.8||(mediaQuota?.count??media.length)>=maxCommittedCount*0.8;
   if(typeof storageQuota==="function")try{const q=storageQuota();if(Number.isFinite(q?.used)&&Number.isFinite(q?.limit)&&q.limit>0&&q.used>=0)warning=warning||q.used>=q.limit*0.8}catch{}
   if(warning)add("storage_warning");
   if(typeof backupControl==="function")try{
    const r=backupControl("status"),b=r.ok?r.data:null;
    if(b?.configured){
     const completed=backupDay(b.lastCompleteAt);if(completed)add("backup_success",completed);
     const last=b.lastStep,failed=last&&backupDay(last.at);
     if(failed&&!["OK","BUSY","STALE_GENERATION","DISABLED"].includes(last.code))add("backup_failure",failed);
    }
   }catch{}
   const extra=model.notifications.generate(events);if(!extra.ok)return extra;
   const count=z.data.count+extra.data.count;
   if(!count)return {ok:true,code:"OK",data:{created:0,generation,...(sparse?{nextDue:z.data.nextDue}:{})}};
   const next=model.snapshot(),write=bounded?journal.commitScheduledNotifications(next.notifications,generation):journal.commit(next,generation);
   return write.ok?{ok:true,code:"OK",data:{created:write.data.created??count,generation:write.data.generation,...(sparse?{nextDue:z.data.nextDue}:{})}}:write;
  })}catch(e){return no(["BUSY","DISABLED","INTEGRITY_ERROR","SIZE_LIMIT","FIRESTORE_QUOTA","FIRESTORE_ACCESS"].includes(e.message)?e.message:"MAINTENANCE")}
 }
 // Deltas only compare two authorized projections inside the same request lock.
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 function rowDelta(before,after){
  const a=new Map(before.map(r=>[r.id,r])),b=new Map(after.map(r=>[r.id,r]));
  const upsert=after.filter(r=>!a.has(r.id)||!same(a.get(r.id),r)),remove=before.filter(r=>!b.has(r.id)).map(r=>r.id);
  const order=after.map(r=>r.id),prior=before.map(r=>r.id);
  return {upsert,remove,...(!same(order,prior)?{order}:{})};
 }
 function projectionDelta(base,next){
  if(base.actor!==next.actor||base.historyMode!==next.historyMode||next.generation<base.generation)return null;
  const patch={baseGeneration:base.generation,generation:next.generation,actor:next.actor,shared:{}};
  for(const [group,key] of [["domain","shards"],["medical","records"],["notes","records"]]){
   const a=base.shared[group],b=next.shared[group];if(same(a,b))continue;
   if(!same(Object.keys(a[key]),Object.keys(b[key])))return null;
   const rows={};for(const k of Object.keys(b[key]))if(!same(a[key][k],b[key][k]))rows[k]=rowDelta(a[key][k],b[key][k]);
   const prefix=a.history.length<=b.history.length&&a.history.every((x,i)=>same(x,b.history[i]));
   patch.shared[group]={generation:b.generation,rows,history:prefix?{baseLength:a.history.length,append:b.history.slice(a.history.length)}:{replace:b.history}};
  }
  for(const key of ["settings","notification","drafts","mediaLimits","publicProfiles"])if(!same(base[key],next[key]))patch[key]=next[key];
  if(!same(base.media,next.media))patch.media=rowDelta(base.media,next.media);
  return patch;
 }
 function handle(body){
  let requestId=null;
  const reply=result=>JSON.stringify({apiVersion:1,requestId,...result});
  try{
   if(typeof body!=="string")return reply(no("VALIDATION_ERROR"));
   const limit=binaryTransfer?34*1024*1024:524288;if(body.length>limit)return reply(no("PAYLOAD_TOO_LARGE"));
   let r;try{r=JSON.parse(body)}catch{return reply(no("VALIDATION_ERROR"))}
   const payloadLimit=r?.action==="media.upload"&&binaryTransfer?34*1024*1024:r?.action==="media.large.chunk"&&largeMedia?3*1024*1024:524288;if(body.length>payloadLimit||byteSize(body)>payloadLimit)return reply(no("PAYLOAD_TOO_LARGE"));
   if(!plain(r)||!ident(r.requestId))return reply(no("VALIDATION_ERROR"));requestId=r.requestId;
   const unauth=anonymous.includes(r.action),keys=unauth?["apiVersion","requestId","action","payload"]:["apiVersion","requestId","action","auth","payload"];
   const inline=own(r,"includeView");if(inline){if(r.includeView!==true||!inlineActions.includes(r.action))return reply(no("VALIDATION_ERROR"));keys.push("includeView")}
   const paged=own(r,"historyMode");if(paged){if(!inline||r.historyMode!=="paged")return reply(no("VALIDATION_ERROR"));keys.push("historyMode")}
   const delta=own(r,"deltaBase");if(delta){if(!deltaViews||!inline||unauth||!Number.isSafeInteger(r.deltaBase)||r.deltaBase<0)return reply(no("VALIDATION_ERROR"));keys.push("deltaBase")}
   const compactReply=own(r,"compactDelta");if(compactReply){if(!paged||!delta||r.compactDelta!==true||typeof journal.tryRecordWrite!=="function")return reply(no("VALIDATION_ERROR"));keys.push("compactDelta")}
   const notificationPatch=own(r,"notificationPatch");if(notificationPatch){if(!compactReply||r.notificationPatch!==true||!["notification.mark","notification.settings.update","notification.settings.reset"].includes(r.action))return reply(no("VALIDATION_ERROR"));keys.push("notificationPatch")}
   if(r.apiVersion!==1||typeof r.action!=="string"||!plain(r.payload)||Object.keys(r).length!==keys.length||!keys.every(k=>own(r,k)))return reply(no("VALIDATION_ERROR"));
   const deltaBase=delta?r.deltaBase:null;if(delta)delete r.deltaBase;if(inline)delete r.includeView;if(paged)delete r.historyMode;if(compactReply)delete r.compactDelta;if(notificationPatch)delete r.notificationPatch;
   if(!unauth&&(typeof r.auth!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(r.auth)))return reply(no("UNAUTHENTICATED"));
   const result=withRequest(()=>{
    let z,base=null;
    // A different record changing the shared generation is not a conflict. A native bounded mutation can still succeed; refresh only the current projection after it.
    const finishFast=fast=>{if(!compactReply||!inline||fast.viewDelta?.baseGeneration===deltaBase||!fast.ok&&!["STALE_REVISION","STALE_NOTIFICATION_GENERATION","STALE_GENERATION"].includes(fast.code))return fast;const {viewDelta,...result}=fast;try{const view=gateway.dispatch({apiVersion:1,requestId:r.requestId,action:"view.load",auth:r.auth,payload:{includeDrafts:true,historyMode:"paged"}});return view.ok?{...result,view:view.data}:{...result,viewCode:view.code}}catch{return {...result,viewCode:"MAINTENANCE"}}};
    if(typeof journal.trySettingsWrite==="function"&&["settings.update","settings.mark","settings.moveFavorite","settings.rememberSearch"].includes(r.action)&&(!inline||compactReply&&paged&&delta)){
     const fast=gateway.dispatch(r,{nativeSettingsOnly:true,deltaBase:delta?deltaBase:null});if(fast.code!=="FAST_PATH_UNAVAILABLE")return finishFast(fast);
    }
    if(typeof journal.tryNotificationCommand==="function"&&["notification.settings.update","notification.settings.reset","notification.mark","notification.markAll"].includes(r.action)&&(!inline||compactReply&&paged&&delta)){
     const fast=gateway.dispatch(r,{nativeNotificationOnly:true,deltaBase:delta?deltaBase:null,notificationPatch});if(fast.code!=="FAST_PATH_UNAVAILABLE")return finishFast(fast);
    }
    if(typeof journal.tryRecordWrite==="function"&&["record.create","record.update","concern.append","concern.editEntry"].includes(r.action)&&(!inline||compactReply&&paged&&delta)){
     const fast=gateway.dispatch(r,{nativeFastOnly:true,deltaBase:delta?deltaBase:null});if(fast.code!=="FAST_PATH_UNAVAILABLE")return finishFast(fast);
    }
    if(recordOriented&&(r.action==="record.update"&&r.payload?.target?.type==="visit"||r.action==="record.create"&&r.payload?.type==="visit")&&(!inline||paged&&delta)){
     const fast=gateway.dispatch(r,{fastOnly:true,deltaBase:delta?deltaBase:null});
     if(fast.code!=="FAST_PATH_UNAVAILABLE")return fast;
    }
    if(delta){if(!compactReply)try{const authorized=auth.dispatch({apiVersion:1,action:"session.me",auth:r.auth,payload:{}});if(!authorized.ok)return no(authorized.code||"UNAUTHENTICATED");if(typeof journal.prefetchForDelta==="function")journal.prefetchForDelta();const a=gateway.dispatch({apiVersion:1,requestId:r.requestId,action:"view.load",auth:r.auth,payload:{includeDrafts:true,...(paged?{historyMode:"paged"}:{})}});if(a.ok&&a.data.generation===deltaBase)base=a.data}catch{}}
    if(authActions.includes(r.action))z=auth.dispatch(r);
    else if(!staging&&!allowVolatileMedia&&volatileMedia.includes(r.action)){const a=auth.dispatch({apiVersion:1,action:"session.me",auth:r.auth,payload:{}});return a.ok?no("STAGING_NOT_CONNECTED"):a}
    else z=gateway.dispatch(r,compactReply?{deltaBase}:{});
    // Announce optional protocol only after a successful request.
    if(r.action==="session.challenge"&&z.ok)z={...z,data:{...z.data,inlineView:true,pagedHistory:true}};
    if(compactReply&&z.viewDelta?.baseGeneration===deltaBase)return z;
    if(!inline||!(z.ok||["CONFLICT","STALE_REVISION","STALE_NOTIFICATION_GENERATION","STALE_GENERATION"].includes(z.code)))return z;
    // Same physical lock and request-local verified blob cache. Never repeat the mutation.
    // Preserve confirmed mutation/login result even if projection construction fails.
    const token=r.action==="session.login"?z.data?.session:r.auth;
    try{const v=gateway.dispatch({apiVersion:1,requestId:r.requestId,action:"view.load",auth:token,payload:{includeDrafts:true,...(paged?{historyMode:"paged"}:{})}});if(!v.ok)return {...z,viewCode:v.code};const diff=base?projectionDelta(base,v.data):null;return diff&&byteSize(JSON.stringify(diff))<byteSize(JSON.stringify(v.data))?{...z,viewDelta:diff}:{...z,view:v.data}}catch{return {...z,viewCode:"MAINTENANCE"}}
   });
   return reply(result);
  }catch(e){return reply(no(e.message==="BUSY"?"BUSY":"MAINTENANCE"))}
 }
 return {handle,initializeFixtures,runScheduledNotifications};
}
export {createSyntheticServer};
