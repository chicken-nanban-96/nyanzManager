// Short real-environment speed check, isolated synthetic data. Reuses the
// previous rehearsal GAS and configured lab project, not the old test data.
const NATIVE_QUICK_KEY_="NYANZ_NATIVE_QUICK_V3";
const NATIVE_QUICK_COUNT_=1000;
function nqAssert_(x,code="QUICK_FAILED"){if(!x)throw Error(code)}
function nqProps_(){return PropertiesService.getScriptProperties()}
function nqRead_(){return JSON.parse(nqProps_().getProperty(NATIVE_QUICK_KEY_)||"null")}
function nqSave_(s){const raw=JSON.stringify(s);nqAssert_(raw.length<8000,"STATE_LIMIT");nqProps_().setProperty(NATIVE_QUICK_KEY_,raw)}
function nqGuard_(){const p=nqProps_();for(const k of ["P03L_ENABLE","P03L_ROOT_ID","P03G_ENABLE","P03G_ROOT_ID","P03F_ENABLE","P03F_ROOT_ID","LAB_V2_STATE"])nqAssert_(p.getProperty(k)===null,"REHEARSAL_GAS_ONLY");const project=p.getProperty("NYANZ_FS_REHEARSAL_PROJECT");nqAssert_(/^nyanz-lab-[a-z0-9][a-z0-9-]{2,17}$/.test(project||"")&&!project.endsWith("-"),"LAB_PROJECT_REQUIRED");return project}
function nqStop_(handlers){for(const t of ScriptApp.getProjectTriggers())if(handlers.includes(t.getHandlerFunction()))ScriptApp.deleteTrigger(t)}
function nqEnsureSingle_(){const name="tickNyanzNativeQuick",rows=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===name);for(const t of rows.slice(1))ScriptApp.deleteTrigger(t);if(!rows.length)ScriptApp.newTrigger(name).timeBased().everyMinutes(1).create()}
function auditNyanzNativeQuickTriggers(){nqGuard_();const counts={};for(const t of ScriptApp.getProjectTriggers()){const k=t.getHandlerFunction();counts[k]=(counts[k]||0)+1}const r={ok:true,counts};console.log(JSON.stringify(r));return r}
function nqReport_(s){const report={ok:!s.error,phase:s.phase,complete:s.phase==="done",count:NATIVE_QUICK_COUNT_,seedProgress:s.seedProgress??null,error:s.error??null,measurements:s.measurements,apiCalls:s.apiCalls,checks:s.checks};console.log(JSON.stringify(report));return report}
function statusNyanzNativeQuick(){const s=nqRead_();if(s)return nqReport_(s);const r={ok:false,code:"INIT_FIRST",count:NATIVE_QUICK_COUNT_};console.log(JSON.stringify(r));return r}
function stopNyanzNativeQuick(){nqGuard_();nqStop_(["tickNyanzNativeQuick","tickNyanzFirestoreRehearsal"]);return statusNyanzNativeQuick()}
function startNyanzNativeQuick(){
 const project=nqGuard_(),lock=LockService.getUserLock();if(!lock.tryLock(1000))return {ok:false,code:"BUSY"};
 try{let s=nqRead_();if(!s){s={run:Utilities.getUuid().replace(/-/g,"").slice(0,16),project,phase:"seed",root:null,inFlight:null,measurements:{},apiCalls:{},checks:{},error:null};nqSave_(s)}nqAssert_(s.project===project,"PROJECT_CHANGED");nqStop_(["tickNyanzFirestoreRehearsal"]);if(s.phase==="done"){nqStop_(["tickNyanzNativeQuick"]);return nqReport_(s)}
  s.error=null;nqSave_(s);nqEnsureSingle_()
 }finally{lock.releaseLock()}
 return tickNyanzNativeQuick()
}
function nqEnv_(s){
 const d=p03fGasDependencies_(),p=d.properties,name="NyanzManager-Native-"+s.run+"-SYNTHETIC";
 d.hashBytes=b=>Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,Array.from(b,v=>v>127?v-256:v)).map(x=>(x&255).toString(16).padStart(2,"0")).join("");
 if(!s.root){s.root=DriveApp.createFolder(name).getId();nqSave_(s)}
 const root=d.drive.folder(s.root);nqAssert_(root.id===s.root&&root.name===name&&root.owner===d.ownerEmail&&root.private===true&&!root.trashed&&!root.editors.length&&!root.viewers.length,"UNSAFE_ROOT");
 for(const [k,v] of [["NQU3_ENABLE","SYNTHETIC_ONLY"],["NQU3_ROOT_ID",s.root]]){const old=p.get(k);nqAssert_(old===null||old===v,"UNSAFE_ROOT");if(old===null)p.set(k,v)}
 const port=createDrivePort({...d,rootId:s.root,mode:"SYNTHETIC_ONLY",keyPrefix:"NQU3_",expectedRootName:name,filePrefix:"pnq-",nativeOriginals:true,fastGuard:true,reuseCreatedMeta:true});
 const metrics={get:0,batchGet:0,query:0,commit:0,readDocuments:0,writeDocuments:0,httpMs:0};
 const request=({method,url,body})=>{
  let kind=method==="get"?"get":url.endsWith(":batchGet")?"batchGet":url.endsWith(":runQuery")?"query":"commit";
  metrics[kind]++;if(kind==="get")metrics.readDocuments++;if(kind==="batchGet")metrics.readDocuments+=body.documents.length;if(kind==="commit")metrics.writeDocuments+=body.writes.length;
  nqAssert_(metrics.get+metrics.batchGet+metrics.query+metrics.commit<=80&&metrics.writeDocuments<=500,"QUICK_BUDGET");
  const opts={method,headers:{Authorization:"Bearer "+ScriptApp.getOAuthToken()},muteHttpExceptions:true};if(body!==undefined){opts.contentType="application/json";opts.payload=JSON.stringify(body)}
  const started=Date.now(),res=UrlFetchApp.fetch(url,opts),status=res.getResponseCode(),text=res.getContentText();metrics.httpMs+=Date.now()-started;
  if(kind==="query"&&status===200){let rows;try{rows=JSON.parse(text)}catch{rows=text.trim().split(/\n+/).map(JSON.parse)}metrics.readDocuments+=Math.max(1,(Array.isArray(rows)?rows:[rows]).filter(x=>x.document).length)}
  return {status,text}
 };
 const store=nyanzNativeTransport_.createNativeFirestoreTransport({project:s.project,namespace:"native_"+s.run,request,allowLab:true,byteSize:d.byteSize});
 const cfg={mode:"SYNTHETIC_ONLY",hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03fDetectMedia_,backend:port,store},j=nyanzNativeJournal_.createNativeFirestoreJournal(cfg);
 const token=d.sessionHash("native-"+s.run),member=d.sessionHash("native-member-"+s.run);
 function auth(){const at=Math.floor(Date.now()/1000);port.withLock(()=>port.writeAuth({seq:0,challenges:[],members:[{userId:"fixture-admin",role:"admin",state:"active",displayName:"架空管理者"},{userId:"fixture-member",role:"member",state:"active",displayName:"架空利用者"}],sessions:[{tokenHash:d.sessionHash(token),userId:"fixture-admin",last:at,expires:at+28800},{tokenHash:d.sessionHash(member),userId:"fixture-member",last:at,expires:at+28800}]}))}
 function call(action,payload={},extra={}){const server=createP03fServer_({...cfg,port,deferMedia:true,cacheAuth:true,deltaViews:true,uuid:d.uuid,now:()=>Date.now(),journalFactory:opt=>nyanzNativeJournal_.createNativeFirestoreJournal({...opt,store}),authEnv:{hash:d.sessionHash,equal:(a,b)=>a===b,derive:()=>{throw Error("TEST_ONLY")},exchange:()=>{throw Error("TEST_ONLY")}}});return JSON.parse(server.handle(JSON.stringify({apiVersion:1,requestId:d.uuid(),action,auth:token,payload,...extra})))}
 return {j,store,call,auth,metrics}
}
function nqFixture_(){let i=0;const s=nyanzCandidateData_({uuid:()=>"fixture-"+ ++i,now:()=>"2026-12-25T00:00:00Z"}).snapshot(),rows=s.domain.shards.visit,v=rows[0];for(let n=rows.length;n<NATIVE_QUICK_COUNT_;n++)rows.push({...JSON.parse(JSON.stringify(v)),id:"native-visit-"+n});return s}
function nqOk_(r){nqAssert_(r&&r.ok,r?.code||"QUICK_FAILED");return r.data}
function nqNote_(title){return {title,scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:"架空メモ"}}
function nqOne_(s,e){
 const phase=s.phase,advance=p=>{s.checks[phase]=true;s.phase=p};
 const measure=fn=>{const before={...e.metrics},start=Date.now(),response=fn(),r=nqOk_(response);if(Number.isSafeInteger(response.viewDelta?.generation??response.view?.generation))s.generation=response.viewDelta?.generation??response.view.generation;s.measurements[phase]=Date.now()-start;s.apiCalls[phase]=Object.fromEntries(Object.keys(before).map(k=>[k,e.metrics[k]-before[k]]));return r};
 const mutate=(op,action,payload,extra)=>{nqAssert_(!s.inFlight||s.inFlight===op,"CHECKPOINT_MISMATCH");if(s.inFlight===op){const prior=e.call("operation.status",{operationId:op});if(prior.ok){nqAssert_(prior.data.result.ok,"REPLAY_FAILED");s.measurements[phase]=null;s.generation=prior.data.generation;s.inFlight=null;return prior.data.result.data??prior.data.result.item}nqAssert_(prior.code==="NOT_FOUND",prior.code)}else{s.inFlight=op;nqSave_(s)}const result=measure(()=>e.call(action,{operationId:op,...payload},extra));s.inFlight=null;return result};
 if(phase==="seed"){const before={...e.metrics},start=Date.now(),snapshot=nqFixture_();const r=nqOk_(e.j.initializeStep(snapshot,[],null,{emptyDestination:()=>true}));s.measurements.seed=(s.measurements.seed??0)+Date.now()-start;const total=s.apiCalls.seed??{};for(const k of Object.keys(before))total[k]=(total[k]??0)+e.metrics[k]-before[k];s.apiCalls.seed=total;if(Number.isSafeInteger(r.recordsDone))s.seedProgress={done:r.recordsDone,total:r.recordsTotal};if(r.complete){if(s.seedProgress)s.seedProgress.done=s.seedProgress.total;e.auth();advance("view")}return}
 if(phase==="view"){const v=measure(()=>e.call("view.load",{includeDrafts:true,historyMode:"paged"}));nqAssert_(v.shared.domain.shards.visit.length===NATIVE_QUICK_COUNT_);s.visitId=v.shared.domain.shards.visit[0].id;s.generation=v.generation;advance("detail");return}
 const visitFields=v=>({date:v.date.value,hospitalId:v.hospitalId,doctorKind:v.doctor.kind,doctorName:v.doctor.nameSnapshot??"",cats:v.cats.map(c=>({catId:c.catId,weightGrams:c.weightGrams,body:{value:c.body,attachments:c.attachments},regularCheck:c.regularCheck??null})),commonBody:"Firestore直接更新"});
 if(phase==="detail"){const v=measure(()=>e.call("record.get",{target:{type:"visit",id:s.visitId}}));nqAssert_(v.item.id===s.visitId);s.visitRevision=v.item.revision;s.visitFields=visitFields(v.item);advance("visitUpdate");return}
 if(phase==="visitUpdate"){if(!s.visitFields){const v=nqOk_(e.call("record.get",{target:{type:"visit",id:s.visitId}})).item;s.visitRevision=v.revision;s.visitFields=visitFields(v)}mutate("nq-visit","record.update",{target:{type:"visit",id:s.visitId},expectedRevision:s.visitRevision,fields:s.visitFields},{includeView:true,historyMode:"paged",deltaBase:s.generation,compactDelta:true});delete s.visitFields;delete s.visitRevision;advance("noteCreate");return}
 if(phase==="noteCreate"){const n=mutate("nq-note","record.create",{type:"note",fields:nqNote_("架空新規")},{includeView:true,historyMode:"paged",deltaBase:s.generation,compactDelta:true});s.noteId=n.id;s.noteRevision=n.revision;advance("noteUpdate");return}
 if(phase==="noteUpdate"){if(!Number.isSafeInteger(s.noteRevision))s.noteRevision=nqOk_(e.call("record.get",{target:{type:"note",id:s.noteId}})).item.revision;mutate("nq-edit","record.update",{target:{type:"note",id:s.noteId},expectedRevision:s.noteRevision,fields:nqNote_("架空変更")},{includeView:true,historyMode:"paged",deltaBase:s.generation,compactDelta:true});advance("done");return}
 throw Error("INVALID_PHASE")
}
function tickNyanzNativeQuick(){
 nqGuard_();const lock=LockService.getUserLock();if(!lock.tryLock(1000))return {ok:false,code:"BUSY"};let s;
 try{s=nqRead_();nqAssert_(s&&s.project===nqGuard_(),"NOT_READY");if(s.phase==="done"){nqStop_(["tickNyanzNativeQuick"]);return nqReport_(s)}if(s.error){nqStop_(["tickNyanzNativeQuick"]);return nqReport_(s)}
 const started=Date.now(),env=nqEnv_(s);while(s.phase!=="done"&&Date.now()-started<75000&&env.metrics.writeDocuments<400&&env.metrics.get+env.metrics.batchGet+env.metrics.query+env.metrics.commit<65){nqOne_(s,env);nqSave_(s)}
 if(s.phase==="done")nqStop_(["tickNyanzNativeQuick"]);return nqReport_(s)
 }catch(e){if(!s){nqStop_(["tickNyanzNativeQuick"]);return {ok:false,code:"NOT_READY"}};s.error=/^[A-Z0-9_]{1,80}$/.test(e?.message||"")?e.message:"QUICK_RUNTIME_ERROR";nqSave_(s);nqStop_(["tickNyanzNativeQuick"]);return nqReport_(s)}finally{lock.releaseLock()}
}
