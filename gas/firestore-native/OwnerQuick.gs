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
function nqEnv_(s,profile=null,codec=null){
 const timed=(key,fn)=>{if(!profile)return fn();const at=Date.now();try{return fn()}finally{const v=profile[key]??(profile[key]=[0,0]);v[0]++;v[1]+=Date.now()-at}};
 const d=p03fGasDependencies_(),p=d.properties,name="NyanzManager-Native-"+s.run+"-SYNTHETIC";
 d.hashBytes=b=>npDigest_(b,codec?.sha??"array");
 if(!s.root){s.root=DriveApp.createFolder(name).getId();nqSave_(s)}
 const root=d.drive.folder(s.root);nqAssert_(root.id===s.root&&root.name===name&&root.owner===d.ownerEmail&&root.private===true&&!root.trashed&&!root.editors.length&&!root.viewers.length,"UNSAFE_ROOT");
 for(const [k,v] of [["NQU3_ENABLE","SYNTHETIC_ONLY"],["NQU3_ROOT_ID",s.root]]){const old=p.get(k);nqAssert_(old===null||old===v,"UNSAFE_ROOT");if(old===null)p.set(k,v)}
 if(codec?.checksum){d.drive.checksum=key=>timed("drive.checksum",()=>{let r;try{r=UrlFetchApp.fetch("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(key)+"?fields=id,sha256Checksum",{method:"get",headers:{Authorization:"Bearer "+ScriptApp.getOAuthToken()},muteHttpExceptions:true})}catch{return null}if(r.getResponseCode()!==200)return null;let data;try{data=JSON.parse(r.getContentText())}catch{return null}if(data.id!==key)throw Error("INTEGRITY_ERROR");if(data.sha256Checksum==null)return null;if(!/^[a-f0-9]{64}$/.test(data.sha256Checksum))throw Error("INTEGRITY_ERROR");return data.sha256Checksum})}
 if(profile){for(const key of ["folder","file","filesByName","createJson","readText","createBinary","readBinary","renameBinary"]){const original=d.drive[key];d.drive[key]=(...args)=>timed("drive."+key,()=>original(...args))}for(const key of ["hashBytes","hash","byteSize","sessionHash"]){const original=d[key];d[key]=(...args)=>timed(key,()=>original(...args))}}
 const port=createDrivePort({...d,rootId:s.root,mode:"SYNTHETIC_ONLY",keyPrefix:"NQU3_",expectedRootName:name,filePrefix:"pnq-",nativeOriginals:true,fastGuard:true,reuseCreatedMeta:true,lazyDriveRoot:true,reuseVerifiedOriginalMeta:true});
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
 const cfg={mode:"SYNTHETIC_ONLY",hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03fDetectMedia_,backend:port,store,leanHead:!!codec,...(codec?{maxCommittedBytes:64*1024*1024}:{})},j=nyanzNativeJournal_.createNativeFirestoreJournal(cfg);
 const token=d.sessionHash("native-"+s.run),member=d.sessionHash("native-member-"+s.run);
 function auth(){const at=Math.floor(Date.now()/1000);port.withLock(()=>port.writeAuth({seq:0,challenges:[],members:[{userId:"fixture-admin",role:"admin",state:"active",displayName:"架空管理者"},{userId:"fixture-member",role:"member",state:"active",displayName:"架空利用者"}],sessions:[{tokenHash:d.sessionHash(token),userId:"fixture-admin",last:at,expires:at+28800},{tokenHash:d.sessionHash(member),userId:"fixture-member",last:at,expires:at+28800}]}))}
 function call(action,payload={},extra={},asMember=false){const server=createP03fServer_({...cfg,port,stagePortFactory:port=>nyanzNativeStage_.createNativeStagePort({port,store}),binaryTransfer:{encode:b=>timed("base64Encode",()=>npEncode_(b,codec?.base64??"array")),decode:s=>timed("base64Decode",()=>new Uint8Array(Utilities.base64Decode(s)))},deferMedia:true,cacheAuth:true,deltaViews:true,uuid:d.uuid,now:()=>Date.now(),journalFactory:opt=>nyanzNativeJournal_.createNativeFirestoreJournal({...opt,store,leanHead:!!codec}),authEnv:{sessionTouchInterval:60,hash:d.sessionHash,equal:(a,b)=>a===b,derive:()=>{throw Error("TEST_ONLY")},exchange:()=>{throw Error("TEST_ONLY")}}});const body=timed("requestJSON",()=>JSON.stringify({apiVersion:1,requestId:d.uuid(),action,auth:asMember?member:token,payload,...extra})),raw=server.handle(body);return timed("responseJSON",()=>JSON.parse(raw))}
 return {j,store,call,auth,metrics,hashBytes:d.hashBytes}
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

/* Separate attachment trial in the completed V3 synthetic namespace. */
const NATIVE_MEDIA_KEY_="NYANZ_NATIVE_MEDIA_V2";
function nmRead_(){return JSON.parse(nqProps_().getProperty(NATIVE_MEDIA_KEY_)||"null")}
function nmSave_(s){const raw=JSON.stringify(s);nqAssert_(raw.length<8000,"STATE_LIMIT");nqProps_().setProperty(NATIVE_MEDIA_KEY_,raw)}
function nmReport_(s){const r=s?{ok:!s.error,phase:s.phase,complete:s.phase==="done",count:1000,error:s.error??null,measurements:s.measurements,apiCalls:s.apiCalls,checks:s.checks,thumbnail:s.thumbnail}: {ok:false,code:"INIT_FIRST"};console.log(JSON.stringify(r));return r}
function statusNyanzNativeMedia(){return nmReport_(nmRead_())}
function stopNyanzNativeMedia(){nqGuard_();nqStop_(["tickNyanzNativeMedia"]);return statusNyanzNativeMedia()}
function nmBase_(){const q=nqRead_();nqAssert_(q?.phase==="done"&&q.project===nqGuard_()&&q.root&&q.visitId&&Number.isSafeInteger(q.generation),"COMPLETE_1000_FIRST");return q}
function startNyanzNativeMedia(){return nmStart_([1048576,5242880,1048576,1048576])}
function nmStart_(sizes){const q=nmBase_(),lock=LockService.getUserLock();if(!lock.tryLock(1000))return {ok:false,code:"BUSY"};try{let s=nmRead_();if(!s){s={run:q.run,sizes,phase:"prepare",generation:q.generation,measurements:{},apiCalls:{},checks:{},thumbnail:{},error:null};nmSave_(s)}nqAssert_(s.run===q.run,"RUN_CHANGED");if(s.phase==="done"){nqStop_(["tickNyanzNativeMedia"]);return nmReport_(s)}s.error=null;nmSave_(s);const rows=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==="tickNyanzNativeMedia");for(const t of rows.slice(1))ScriptApp.deleteTrigger(t);if(!rows.length)ScriptApp.newTrigger("tickNyanzNativeMedia").timeBased().everyMinutes(1).create()}finally{lock.releaseLock()}return tickNyanzNativeMedia()}
function nmPdf_(size){
 let p="%PDF-1.4\n",offsets=[0];const stream="BT /F1 12 Tf 20 40 Td (Synthetic Nyanz PDF) Tj ET\n",objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>","<< /Length "+stream.length+" >>\nstream\n"+stream+"endstream"];
 objects.forEach((v,i)=>{offsets.push(p.length);p+=(i+1)+" 0 obj\n"+v+"\nendobj\n"});
 const tail=x=>"xref\n0 6\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+x+"\n%%EOF\n";
 let pad=size-p.length-tail(size).length;for(let i=0;i<3;i++)pad=size-p.length-tail(p.length+pad).length;
 nqAssert_(pad>=2,"PDF_SIZE");p+="%"+("x".repeat(78)+"\n%").repeat(Math.floor((pad-2)/80))+"x".repeat((pad-2)%80)+"\n";p+=tail(p.length);nqAssert_(p.length===size,"PDF_SIZE");return new Uint8Array(Utilities.newBlob(p).getBytes())
}
function nmPacket_(ids,body=""){ids=Array.isArray(ids)?ids:[ids];return {value:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[...(body?[{type:"text",text:body}]:[]),...ids.map((_,i)=>({type:"attachment",attrs:{useId:"fixture-media-use-"+i}}))]}]}},attachments:ids.map((id,i)=>({id:"fixture-media-use-"+i,attachmentId:id,placement:"inline",displayMode:"card",previewSize:"medium"}))}}
function nmOne_(s,q,e){
 const phase=s.phase,advance=p=>{s.checks[phase]=true;s.phase=p},extra=()=>({includeView:true,historyMode:"paged",deltaBase:s.generation,compactDelta:true});
 function measure(fn,allowMissing=false){const before={...e.metrics},at=Date.now(),response=fn();s.measurements[phase]=Date.now()-at;s.apiCalls[phase]=Object.fromEntries(Object.keys(before).map(k=>[k,e.metrics[k]-before[k]]));const gen=response.viewDelta?.generation??response.view?.generation;if(Number.isSafeInteger(gen))s.generation=gen;if(allowMissing&&["THUMBNAIL_NOT_FOUND","NOT_IMPLEMENTED","THUMBNAIL_UNAVAILABLE"].includes(response.code))return response;return nqOk_(response)}
 function mutate(action,payload){const operationId="nm2-"+phase;if(s.inFlight===operationId){const prior=e.call("operation.status",{operationId});if(prior.ok){nqAssert_(prior.data.result.ok,"REPLAY_FAILED");s.measurements[phase]=null;s.generation=prior.data.generation;s.inFlight=null;return prior.data.result.data??prior.data.result.item}nqAssert_(prior.code==="NOT_FOUND",prior.code)}else{s.inFlight=operationId;nmSave_(s)}const result=measure(()=>e.call(action,{operationId,...payload},extra()));s.inFlight=null;return result}
 function upload(index){const bytes=nmPdf_(s.sizes[index]),sha256=e.hashBytes(bytes),base64=Utilities.base64Encode(Array.from(new Int8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength))),id="nm2-pdf-"+(index+1);const data=measure(()=>e.call("media.upload",{uploadId:id,name:id+".pdf",mime:"application/pdf",size:bytes.length,sha256,base64}));nqAssert_(data.size===bytes.length,"UPLOAD_SIZE");s["id"+(index+1)]=data.id;s["sha"+(index+1)]=sha256}
 function read(index){const id=s["id"+(index+1)],r=measure(()=>e.call("media.readNative",{id},{},true)),bytes=new Uint8Array(Utilities.base64Decode(r.base64));nqAssert_(bytes.length===s.sizes[index]&&r.sha256===s["sha"+(index+1)]&&e.hashBytes(bytes)===r.sha256,"ORIGINAL_MISMATCH")}
 function thumb(index){const r=measure(()=>e.call("media.thumbnail.get",{id:s["id"+(index+1)]},{},true),true);s.thumbnail[phase]=r.code??(r.hex?"AVAILABLE":"UNKNOWN");if(r.hex)nqAssert_(r.hex.length>0,"THUMBNAIL_EMPTY")}
 if(phase==="prepare"){const h=e.store.get("head");nqAssert_(h&&Number.isSafeInteger(h.value.generation),"NOT_READY");s.generation=h.value.generation;advance("upload1");return}
 if(phase==="upload1"){upload(0);advance("noteCreate");return}
 if(phase==="noteCreate"){const n=mutate("record.create",{type:"note",fields:{...nqNote_("架空PDF添付試験"),body:nmPacket_(s.id1)}});nqAssert_(n.attachments.some(x=>x.attachmentId===s.id1),"ATTACHMENT_MISSING");s.noteId=n.id;s.noteRevision=n.revision;advance("read1");return}
 if(phase==="read1"){read(0);advance("thumb1");return}
 if(phase==="thumb1"){thumb(0);advance("noteBody");return}
 if(phase==="noteBody"){const n=mutate("record.update",{target:{type:"note",id:s.noteId},expectedRevision:s.noteRevision,fields:{...nqNote_("架空本文更新"),body:nmPacket_(s.id1,"本文変更")}});s.noteRevision=n.revision;nqAssert_(n.attachments.length===1&&n.attachments[0].attachmentId===s.id1,"ATTACHMENT_MISSING");advance("uploadAdd");return}
 if(phase==="uploadAdd"){upload(2);advance("noteAdd");return}
 if(phase==="noteAdd"){const n=mutate("record.update",{target:{type:"note",id:s.noteId},expectedRevision:s.noteRevision,fields:{...nqNote_("架空添付追加"),body:nmPacket_([s.id1,s.id3])}});s.noteRevision=n.revision;nqAssert_(n.attachments.length===2,"ATTACHMENT_MISSING");advance("upload5");return}
 if(phase==="upload5"){upload(1);advance("noteReplace");return}
 if(phase==="noteReplace"){const n=mutate("record.update",{target:{type:"note",id:s.noteId},expectedRevision:s.noteRevision,fields:{...nqNote_("架空PDF添付差替"),body:nmPacket_([s.id2,s.id3])}});s.noteRevision=n.revision;nqAssert_(n.attachments.length===2&&n.attachments.some(x=>x.attachmentId===s.id2),"ATTACHMENT_MISSING");advance("read5");return}
 if(phase==="read5"){read(1);advance("thumb5");return}
 if(phase==="thumb5"){thumb(1);advance("historyOriginal");return}
 if(phase==="historyOriginal"){read(0);advance("noteRemove");return}
 if(phase==="noteRemove"){const n=mutate("record.update",{target:{type:"note",id:s.noteId},expectedRevision:s.noteRevision,fields:{...nqNote_("架空添付削除"),body:nmPacket_(s.id2)}});s.noteRevision=n.revision;nqAssert_(n.attachments.length===1&&n.attachments[0].attachmentId===s.id2,"ATTACHMENT_MISSING");advance("uploadVisit");return}
 if(phase==="uploadVisit"){upload(3);advance("visitAttach");return}
 if(phase==="visitAttach"){const visitId="native-visit-999",v=nqOk_(e.call("record.get",{target:{type:"visit",id:visitId}})).item;if(!s.visitRevision){s.visitRevision=v.revision;nmSave_(s)}const fields={date:v.date.value,hospitalId:v.hospitalId,doctorKind:v.doctor.kind,doctorName:v.doctor.nameSnapshot??"",cats:v.cats.map(c=>({catId:c.catId,weightGrams:c.weightGrams,body:{value:c.body,attachments:c.attachments},regularCheck:c.regularCheck??null})),commonBody:nmPacket_(s.id4)};const z=mutate("record.update",{target:{type:"visit",id:visitId},expectedRevision:s.visitRevision,fields});nqAssert_(z.commonAttachments?.some(x=>x.attachmentId===s.id4),"ATTACHMENT_MISSING");advance("done");return}
 throw Error("INVALID_PHASE")
}
function tickNyanzNativeMedia(){const q=nmBase_(),lock=LockService.getUserLock();if(!lock.tryLock(1000))return {ok:false,code:"BUSY"};let s;try{s=nmRead_();nqAssert_(s&&s.run===q.run,"NOT_READY");if(s.error||s.phase==="done"){nqStop_(["tickNyanzNativeMedia"]);return nmReport_(s)}const e=nqEnv_(q);e.auth();const at=Date.now();while(s.phase!=="done"&&Date.now()-at<50000){nmOne_(s,q,e);nmSave_(s)}if(s.phase==="done")nqStop_(["tickNyanzNativeMedia"]);return nmReport_(s)}catch(e){nqStop_(["tickNyanzNativeMedia"]);if(!s)return {ok:false,code:"NOT_READY"};s.error=/^[A-Z0-9_]{1,80}$/.test(e?.message||"")?e.message:"MEDIA_RUNTIME_ERROR";nmSave_(s);return nmReport_(s)}finally{lock.releaseLock()}}

/* Focused profiler: 1 and 5 MiB, one new note and its replacement. */
const NATIVE_PROFILE_KEY_="NYANZ_NATIVE_MEDIA_PROFILE_V4";
function npRead_(){return JSON.parse(nqProps_().getProperty(NATIVE_PROFILE_KEY_)||"null")}
function npSave_(s){const raw=JSON.stringify(s);nqAssert_(raw.length<8000,"STATE_LIMIT");nqProps_().setProperty(NATIVE_PROFILE_KEY_,raw)}
function npReport_(s){const r=s?{ok:!s.error,complete:s.phase==="done",phase:s.phase,error:s.error??null,units:"ms",format:"[calls,ms]",sizes:s.sizes,codec:s.codec??null,calibration:s.calibration??null,results:s.results}: {ok:false,code:"INIT_FIRST"};console.log(JSON.stringify(r));return r}
function statusNyanzNativeMediaProfile(){return npReport_(npRead_())}
function stopNyanzNativeMediaProfile(){nqGuard_();nqStop_(["tickNyanzNativeMediaProfile"]);return statusNyanzNativeMediaProfile()}
function startNyanzNativeMediaProfile(){return npStart_([1048576,5242880])}
function npStart_(sizes){const q=nmBase_(),lock=LockService.getUserLock();if(!lock.tryLock(1000))return {ok:false,code:"BUSY"};try{let s=npRead_();if(!s){nqAssert_(nmRead_()?.phase==="done","COMPLETE_MEDIA_FIRST");s={run:q.run,sizes,phase:"calibrate",results:{},error:null};npSave_(s)}nqAssert_(s.run===q.run,"RUN_CHANGED");if(s.phase==="done"){nqStop_(["tickNyanzNativeMediaProfile"]);return npReport_(s)}s.error=null;npSave_(s);const rows=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==="tickNyanzNativeMediaProfile");for(const t of rows.slice(1))ScriptApp.deleteTrigger(t);if(!rows.length)ScriptApp.newTrigger("tickNyanzNativeMediaProfile").timeBased().everyMinutes(1).create()}finally{lock.releaseLock()}return tickNyanzNativeMediaProfile()}
function npOne_(s,q){
 const phase=s.phase;if(phase==="calibrate"){const a=npCalibrate_(Math.min(s.sizes[0],1048576));s.codec={...a.codec,checksum:true};s.calibration=a.timings;s.phase="upgrade";return}if(phase==="upgrade"){const e=nqEnv_(q,null,s.codec);nqOk_(e.j.upgradeLeanHead());s.phase="upload1";return}const profile={},e=nqEnv_(q,profile,s.codec);e.auth();
 function measure(fn){for(const k of Object.keys(profile))delete profile[k];const before={...e.metrics},at=Date.now(),response=fn(),total=Date.now()-at;const counts=Object.fromEntries(Object.keys(before).map(k=>[k,e.metrics[k]-before[k]]));const sum=Object.values(profile).reduce((a,x)=>a+x[1],0);s.results[phase]={total,fsMs:counts.httpMs,reads:counts.readDocuments,writes:counts.writeDocuments,parts:Object.fromEntries(Object.entries(profile).map(([k,v])=>[k,v.slice()])),otherMs:Math.max(0,total-counts.httpMs-sum)};const gen=response.viewDelta?.generation??response.view?.generation;if(Number.isSafeInteger(gen))s.generation=gen;return nqOk_(response)}
 function upload(i){const bytes=nmPdf_(s.sizes[i]),sha256=e.hashBytes(bytes),base64=Utilities.base64Encode(Array.from(new Int8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength))),id="np4-pdf-"+(i+1);const d=measure(()=>e.call("media.upload",{uploadId:id,name:id+".pdf",mime:"application/pdf",size:bytes.length,sha256,base64}));nqAssert_(d.size===bytes.length,"UPLOAD_SIZE");s["id"+(i+1)]=d.id;s["sha"+(i+1)]=sha256}
 function save(i){const op="np4-"+phase;let result;if(s.inFlight===op){const prior=e.call("operation.status",{operationId:op});if(prior.ok){nqAssert_(prior.data.result.ok,"REPLAY_FAILED");s.generation=prior.data.generation;s.results[phase]={recovered:true};result=prior.data.result.data??prior.data.result.item}else nqAssert_(prior.code==="NOT_FOUND",prior.code)}else{s.inFlight=op;npSave_(s)}
 if(!result){const h=e.store.get("head");nqAssert_(h&&Number.isSafeInteger(h.value.generation),"NOT_READY");s.generation=h.value.generation;const fields={...nqNote_("架空速度内訳"),body:nmPacket_(s["id"+(i+1)])};const payload=i?{operationId:op,target:{type:"note",id:s.noteId},expectedRevision:s.noteRevision,fields}:{operationId:op,type:"note",fields};result=measure(()=>e.call(i?"record.update":"record.create",payload,{includeView:true,historyMode:"paged",deltaBase:s.generation,compactDelta:true}))}nqAssert_(result.attachments.some(x=>x.attachmentId===s["id"+(i+1)]),"ATTACHMENT_MISSING");s.noteId=result.id;s.noteRevision=result.revision;s.inFlight=null}
 function read(i){const d=measure(()=>e.call("media.readNative",{id:s["id"+(i+1)]},{},true));const bytes=new Uint8Array(Utilities.base64Decode(d.base64));nqAssert_(bytes.length===s.sizes[i]&&d.sha256===s["sha"+(i+1)]&&e.hashBytes(bytes)===d.sha256,"ORIGINAL_MISMATCH")}
 if(phase==="upload1"){upload(0);s.phase="save1"}else if(phase==="save1"){save(0);s.phase="read1"}else if(phase==="read1"){read(0);s.phase="upload5"}else if(phase==="upload5"){upload(1);s.phase="save5"}else if(phase==="save5"){save(1);s.phase="read5"}else if(phase==="read5"){read(1);s.phase="done"}else throw Error("INVALID_PHASE")
}
function tickNyanzNativeMediaProfile(){const q=nmBase_(),lock=LockService.getUserLock();if(!lock.tryLock(1000))return {ok:false,code:"BUSY"};let s;try{s=npRead_();nqAssert_(s&&s.run===q.run,"NOT_READY");if(s.error||s.phase==="done"){nqStop_(["tickNyanzNativeMediaProfile"]);return npReport_(s)}const at=Date.now();while(s.phase!=="done"&&Date.now()-at<45000){npOne_(s,q);npSave_(s)}if(s.phase==="done")nqStop_(["tickNyanzNativeMediaProfile"]);return npReport_(s)}catch(e){nqStop_(["tickNyanzNativeMediaProfile"]);if(!s)return {ok:false,code:"NOT_READY"};s.error=/^[A-Z0-9_]{1,80}$/.test(e?.message||"")?e.message:"PROFILE_RUNTIME_ERROR";npSave_(s);return npReport_(s)}finally{lock.releaseLock()}}

/* Runtime compatibility and speed gate, using identical binary data. */
function npSigned_(b,mode){const v=new Int8Array(b.buffer,b.byteOffset,b.byteLength);if(mode==="typed")return v;if(mode==="loop"){const a=new Array(v.length);for(let i=0;i<v.length;i++)a[i]=v[i];return a}return Array.from(v)}
function npDigest_(b,mode){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,npSigned_(b,mode)).map(x=>(x&255).toString(16).padStart(2,"0")).join("")}
function npEncode_(b,mode){return Utilities.base64Encode(npSigned_(b,mode))}
function npCalibrate_(size){const buf=new Uint8Array(size+7);for(let i=0;i<buf.length;i++)buf[i]=(i*73+193)&255;const bytes=buf.subarray(3,3+size),small=buf.subarray(1,258),timings={},codec={};
 for(const [name,fn] of [["sha",npDigest_],["base64",npEncode_]]){const expectedSmall=fn(small,"array"),expected=fn(bytes,"array"),rows={};for(const mode of ["array","loop","typed"]){try{if(fn(small,mode)!==expectedSmall){rows[mode]=null;continue}let best=Infinity;for(let i=0;i<2;i++){const at=Date.now(),actual=fn(bytes,mode);const ms=Date.now()-at;if(actual!==expected)throw Error("CODEC_MISMATCH");best=Math.min(best,ms)}rows[mode]=best}catch(e){rows[mode]=null}}nqAssert_(rows.array!==null,"CODEC_BASELINE");const supported=Object.keys(rows).filter(k=>rows[k]!==null);supported.sort((a,b)=>rows[a]-rows[b]);codec[name]=supported[0];timings[name]=rows}
 return {codec,timings}
}
