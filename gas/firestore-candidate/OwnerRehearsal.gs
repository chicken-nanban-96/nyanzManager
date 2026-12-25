// Owner-only isolated rehearsal. Never use the existing production GAS.
const FSR_KEY_="NYANZ_FS_REHEARSAL_V1";
function fsrAssert_(x,code="REHEARSAL_FAILED"){if(!x)throw Error(code)}
function fsrOk_(r){fsrAssert_(r&&r.ok,r?.code||"REHEARSAL_FAILED");return r.data}
function fsrProps_(){return PropertiesService.getScriptProperties()}
function fsrRead_(){return JSON.parse(fsrProps_().getProperty(FSR_KEY_)||"null")}
function fsrSave_(s){const raw=JSON.stringify(s);fsrAssert_(raw.length<8500,"STATE_LIMIT");fsrProps_().setProperty(FSR_KEY_,raw)}
function fsrStop_(){for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="tickNyanzFirestoreRehearsal")ScriptApp.deleteTrigger(t)}
function fsrLog_(s){const report={ok:!s.error,count:s.count,phase:s.phase,complete:s.phase==="done",error:s.error||null,measurements:s.measurements,checks:s.checks,budget:s.budget};console.log(JSON.stringify(report));return report}
function statusNyanzFirestoreRehearsal(){const s=fsrRead_();return s?fsrLog_(s):{ok:false,code:"INIT_FIRST"}}
function stopNyanzFirestoreRehearsal(){fsrStop_();return statusNyanzFirestoreRehearsal()}
function fsrGuard_(){const p=fsrProps_();for(const k of ["P03L_ENABLE","P03L_ROOT_ID","P03G_ENABLE","P03G_ROOT_ID","P03F_ENABLE","P03F_ROOT_ID","LAB_V2_STATE"])fsrAssert_(p.getProperty(k)===null,"NEW_STANDALONE_GAS_REQUIRED")}
function fsrProject_(){const p=fsrProps_().getProperty("NYANZ_FS_REHEARSAL_PROJECT");fsrAssert_(/^nyanz-(?:lab|fs)-[a-z0-9][a-z0-9-]{2,17}$/.test(p||"")&&!p.endsWith("-"),"INVALID_CONFIG");return p}
function startNyanzFirestoreRehearsal(){
 fsrGuard_();const project=fsrProject_();const lock=LockService.getUserLock();if(!lock.tryLock(1000))return {ok:false,code:"BUSY"};
 try{let s=fsrRead_();if(!s){s={run:Utilities.getUuid().replace(/-/g,"").slice(0,16),project,count:100,phase:"seed",roots:{},measurements:{},checks:{},budget:{day:"",reads:0,writes:0},error:null};fsrSave_(s)}
 fsrAssert_(s.project===project,"PROJECT_CHANGED");if(s.phase==="done")return fsrLog_(s);s.error=null;fsrSave_(s);if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="tickNyanzFirestoreRehearsal"))ScriptApp.newTrigger("tickNyanzFirestoreRehearsal").timeBased().everyMinutes(1).create()}finally{lock.releaseLock()}
 return tickNyanzFirestoreRehearsal()
}
function fsrFolder_(d,s,label){
 const name="NyanzManager-Fsr-"+s.run+"-"+label+"-SYNTHETIC";let id=s.roots[label];
 if(!id){const f=DriveApp.createFolder(name);id=f.getId();s.roots[label]=id;fsrSave_(s)}
 const m=d.drive.folder(id);fsrAssert_(m&&m.id===id&&m.name===name&&m.owner===d.ownerEmail&&m.private===true&&!m.trashed&&m.editors.length===0&&m.viewers.length===0,"UNSAFE_ROOT");return {id,name}
}
function fsrArchive_(d,root){
 const valid=n=>/^(?:nyanz-[A-Za-z0-9_-]{1,220}\.json|original-[a-f0-9]{64}\.[a-z0-9]{1,8})$/.test(n);
 function find(n){fsrAssert_(valid(n),"INVALID_FILENAME");const rows=d.drive.filesByName(root.id,n);fsrAssert_(rows.length<=1,"DUPLICATE");if(!rows.length)return null;const f=rows[0];fsrAssert_(f.name===n&&f.owner===d.ownerEmail&&f.private===true&&!f.trashed&&f.editors.length===0&&f.viewers.length===0&&f.parents.length===1&&f.parents[0]===root.id,"UNSAFE_ROOT");return f}
 function readText(n){const f=find(n);if(!f)return null;fsrAssert_(f.mimeType==="application/json"&&f.bytes<=16*1024*1024,"INTEGRITY_ERROR");return d.drive.readText(f.id)}
 function readBinary(n){const f=find(n);if(!f)return null;fsrAssert_(f.bytes<=24*1024*1024,"SIZE_LIMIT");return d.drive.readBinary(f.id)}
 return {readText,readBinary,putText(n,v){fsrAssert_(!find(n),"ALREADY_EXISTS");d.drive.createJson(root.id,n,v);fsrAssert_(readText(n)===v,"WRITE_FAILED")},putBinary(n,v,mime){fsrAssert_(!find(n),"ALREADY_EXISTS");d.drive.createBinary(root.id,n,mime,v);fsrAssert_(d.hashBytes(readBinary(n))===d.hashBytes(v),"WRITE_FAILED")}}
}
// This measures actual GAS API execution, not browser transport or OAuth login.
function fsrEnv_(s){
 const d=p03fGasDependencies_();d.nowMs=()=>Date.now();d.hashBytes=b=>Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,Array.from(b,v=>v>127?v-256:v)).map(x=>(x&255).toString(16).padStart(2,"0")).join("");
 const suffix=String(s.count),src=fsrFolder_(d,s,"source-"+suffix),arc=fsrFolder_(d,s,"archive");
 const makeDrive=(root,label)=>{const prefix="FSR_"+label.toUpperCase().replace(/-/g,"_")+"_";const p=d.properties;for(const [k,v] of [[prefix+"ENABLE","SYNTHETIC_ONLY"],[prefix+"ROOT_ID",root.id]]){const old=p.get(k);fsrAssert_(old===null||old===v,"UNSAFE_ROOT");if(old===null)p.set(k,v)}
 return createDrivePort({...d,mode:"SYNTHETIC_ONLY",rootId:root.id,keyPrefix:prefix,expectedRootName:root.name,filePrefix:"pfsr-"+label+"-",nativeOriginals:true,fastGuard:true,reuseCreatedMeta:true})};
 const sourcePort=makeDrive(src,"source-"+suffix),namespace="candidate_"+s.run+suffix,project=s.project;
 const day=Utilities.formatDate(new Date(),"America/Los_Angeles","yyyy-MM-dd");if(s.budget.day!==day){s.budget={day,reads:0,writes:0};fsrSave_(s)}
 // Reserve conservative per-request counts before execution. No billing setting
 // is changed, provider quotas can still differ, including earlier lab use.
 function request({method,url,body}){let reads=0,writes=0;if(url.endsWith(":commit"))writes=body.writes.length;else reads=body?.documents?.length??1;
  if(s.budget.reads+reads>30000||s.budget.writes+writes>12000)throw Error("DAILY_BUDGET");
  s.budget.reads+=reads;s.budget.writes+=writes;fsrSave_(s);
  const opts={method,headers:{Authorization:"Bearer "+ScriptApp.getOAuthToken()},muteHttpExceptions:true};if(body!==undefined){opts.contentType="application/json";opts.payload=JSON.stringify(body)}
  const x=UrlFetchApp.fetch(url,opts);return {status:x.getResponseCode(),text:x.getContentText()}
 }
 const storeFor=ns=>nyanzFirestorePort_.createFirestoreTransport({project,namespace:ns,request,allowLab:true});
 const targetPort=nyanzFirestorePort_.createFirestoreJournalPort({store:storeFor(namespace),drivePort:sourcePort,hash:d.hash,byteSize:d.byteSize,enabled:()=>fsrProject_()===project});
 const cfg={mode:"SYNTHETIC_ONLY",hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03fDetectMedia_,compact:true,reuseParts:true,deferMedia:true};
 const sourceJournal=createP03fJournal_({...cfg,backend:sourcePort,selectiveReads:true}),targetJournal=createP03fJournal_({...cfg,backend:targetPort,recordOriented:true});
 const archive=fsrArchive_(d,arc),archiveFor=sourceId=>nyanzLogicalArchive_.createLogicalArchive({archive,sourceId,archiveId:arc.id,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize});
 const token=d.sessionHash("fixture-"+s.run+"-"+suffix),member=d.sessionHash("fixture-member-"+s.run+"-"+suffix);
 const binaryTransfer={decode:v=>new Uint8Array(Utilities.base64Decode(v)),encode:v=>Utilities.base64Encode(Array.from(new Int8Array(v.buffer,v.byteOffset,v.byteLength)))};
 const auth=()=>{const at=Math.floor(Date.now()/1000);sourcePort.withLock(()=>sourcePort.writeAuth({seq:0,challenges:[],members:[{userId:"fixture-admin",role:"admin",state:"active",displayName:"架空管理者"},{userId:"fixture-member",role:"member",state:"active",displayName:"架空利用者"}],sessions:[{tokenHash:d.sessionHash(token),userId:"fixture-admin",last:at,expires:at+28800},{tokenHash:d.sessionHash(member),userId:"fixture-member",last:at,expires:at+28800}]}))};
 const call=(action,payload={},extra={},asMember=false)=>{const server=createP03fServer_({...cfg,port:sourcePort,journalPort:targetPort,recordOriented:true,deltaViews:true,cacheHead:true,cacheAuth:true,binaryTransfer,uuid:d.uuid,now:d.nowMs,authEnv:{hash:d.sessionHash,equal:(a,b)=>a===b,derive:()=>{throw Error("TEST_ONLY")},exchange:()=>{throw Error("TEST_ONLY")}}});return JSON.parse(server.handle(JSON.stringify({apiVersion:1,requestId:d.uuid(),action,auth:asMember?member:token,payload,...extra})))};
 const backup=archiveFor(src.id),afterBackup=archiveFor(namespace);
 const planKey="FSR_PLAN_"+suffix,migration=nyanzLogicalArchive_.createFirestoreMigration({sourceJournal,sourcePort,destinationJournal:targetJournal,sourceId:src.id,destinationId:namespace,archiveService:backup,run:"before-"+suffix,emptyDestination:()=>targetPort.empty(),hash:d.hash,hashBytes:d.hashBytes,readPlan:()=>JSON.parse(d.properties.get(planKey)||"null"),writePlan:v=>d.properties.set(planKey,JSON.stringify(v))});
 function restore(selection){const label=selection?"select":"restore",root=fsrFolder_(d,s,label+"-"+suffix),dp=makeDrive(root,label+"-"+suffix),ns="candidate_"+s.run+(selection?"s":"r")+suffix,jp=nyanzFirestorePort_.createFirestoreJournalPort({store:storeFor(ns),drivePort:dp,hash:d.hash,byteSize:d.byteSize,enabled:()=>fsrProject_()===project}),journal=createP03fJournal_({...cfg,backend:jp,recordOriented:true});
 return afterBackup.restoreStep({run:"after-"+suffix,destinationId:ns,destinationJournal:journal,emptyDestination:()=>jp.empty(),selection})}
 return {d,sourceJournal,sourcePort,targetJournal,targetPort,backup,afterBackup,migration,call,auth,restore,binaryTransfer}
}
function fsrFixture_(count){
 let i=0;const model=nyanzCandidateData_({uuid:()=>"fixture-seed-"+(++i),now:()=>"2026-12-25T00:00:00Z"}),snapshot=model.snapshot(),rows=snapshot.domain.shards.visit,fixture=rows[0];
 for(let n=rows.length;n<count;n++)rows.push({...JSON.parse(JSON.stringify(fixture)),id:"rehearsal-visit-"+n,revision:1,commonBody:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[{type:"text",text:"架空診察記録 "+n+" 日本語🐾"}]}]}}});
 return snapshot
}
function fsrNote_(title,id=null){return {title,scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:id?{value:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[{type:"attachment",attrs:{useId:"fsr-use"}}]}]}},attachments:[{id:"fsr-use",attachmentId:id,placement:"inline",displayMode:"card",previewSize:"medium"}]}:"架空メモ"}}
function fsrPdf_(){const text="%PDF-1.4\n";let s=text,offset=[0];const add=(i,v)=>{offset[i]=s.length;s+=i+" 0 obj\n"+v+"\nendobj\n"};add(1,"<< /Type /Catalog /Pages 2 0 R >>");add(2,"<< /Type /Pages /Kids [3 0 R] /Count 1 >>");add(3,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Contents 4 0 R >>");add(4,"<< /Length 4 >>\nstream\nq\nQ\nendstream");const pad=1024*1024-600;add(5,"<< /Length "+pad+" >>\nstream\n"+"x".repeat(pad)+"\nendstream");const at=s.length;s+="xref\n0 6\n0000000000 65535 f \n"+offset.slice(1).map(x=>String(x).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+at+"\n%%EOF\n";return new Uint8Array(Utilities.newBlob(s).getBytes())}
function fsrOne_(s,e){
 const k=String(s.count),check=(key)=>{s.checks[k+"-"+key]=true},advance=p=>{s.phase=p},measure=(key,fn)=>{const start=Date.now(),r=fn();const data=fsrOk_(r);s.measurements[k+"-"+key]=Date.now()-start;return data};
 const mutate=(key,action,payload,extra={})=>{const prior=e.call("operation.status",{operationId:payload.operationId});if(prior.ok){fsrAssert_(prior.data.result.ok,"REPLAY_FAILED");s.measurements[k+"-"+key]=null;return prior.data.result.data??prior.data.result.item}fsrAssert_(prior.code==="NOT_FOUND","OPERATION_STATUS_FAILED");return measure(key,()=>e.call(action,payload,extra))};
 if(s.phase==="seed"){const snapshot=fsrFixture_(s.count),r=e.sourceJournal.readCurrent({metadataOnly:true});if(r.ok)fsrAssert_(JSON.stringify(r.data.snapshot)===JSON.stringify(snapshot),"SEED_MISMATCH");else{fsrOk_(e.sourceJournal.initialize(snapshot));}check("seed");advance("capture");return}
 if(s.phase==="capture"){const z=fsrOk_(e.backup.captureStep({run:"before-"+k,sourceJournal:e.sourceJournal,sourcePort:e.sourcePort,maxFiles:1}));if(z.complete){check("backup");advance("verify")}return}
 if(s.phase==="verify"){const z=fsrOk_(e.backup.verifyStep("before-"+k,0,1));if(z.complete){check("verify");advance("migrate")}return}
 if(s.phase==="migrate"){const start=Date.now(),z=fsrOk_(e.migration.step());s.measurements[k+"-migrationLastStep"]=Date.now()-start;if(z.complete){check("migration");advance("auth")}return}
 if(s.phase==="auth"){e.auth();advance("view");return}
 if(s.phase==="view"){const z=measure("view",()=>e.call("view.load",{includeDrafts:true,historyMode:"paged"}));const v=z.shared.domain.shards.visit[0];s.visitId=v.id;check("view");advance("detail");return}
 if(s.phase==="detail"){measure("detail",()=>e.call("record.get",{target:{type:"visit",id:s.visitId}}));check("detail");advance("visitUpdate");return}
 if(s.phase==="visitUpdate"){const v=fsrOk_(e.call("record.get",{target:{type:"visit",id:s.visitId}})).item,view=fsrOk_(e.call("view.load",{includeDrafts:true,historyMode:"paged"}));const f={date:v.date.value,hospitalId:v.hospitalId,doctorKind:v.doctor.kind,doctorName:v.doctor.nameSnapshot??"",cats:v.cats.map(c=>({catId:c.catId,weightGrams:c.weightGrams,body:{value:c.body,attachments:c.attachments},regularCheck:c.regularCheck??null})),commonBody:"Firestore架空更新"};mutate("visitUpdate","record.update",{operationId:"fsr-visit-update",target:{type:"visit",id:v.id},expectedRevision:v.revision,fields:f},{includeView:true,historyMode:"paged",deltaBase:view.generation});check("visitUpdate");advance("noteCreate");return}
 if(s.phase==="noteCreate"){const n=mutate("noteCreate","record.create",{operationId:"fsr-note-create",type:"note",fields:fsrNote_("架空メモ")},{includeView:true,historyMode:"paged"});s.noteId=n.id;check("noteCreate");advance("noteUpdate");return}
 if(s.phase==="noteUpdate"){const n=fsrOk_(e.call("record.get",{target:{type:"note",id:s.noteId}})).item;mutate("noteUpdate","record.update",{operationId:"fsr-note-update",target:{type:"note",id:n.id},expectedRevision:n.revision,fields:fsrNote_("架空メモ更新")},{includeView:true,historyMode:"paged"});check("noteUpdate");advance(s.count===100?"upload":"doneCount");return}
 if(s.phase==="upload"){const bytes=fsrPdf_();const payload={uploadId:"fsr-pdf",name:"fixture.pdf",mime:"application/pdf",size:bytes.length,sha256:e.d.hashBytes(bytes),base64:e.binaryTransfer.encode(bytes)};const n=measure("upload",()=>e.call("media.upload",payload));s.mediaId=n.id;s.mediaHash=payload.sha256;check("upload");advance("attach");return}
 if(s.phase==="attach"){const n=mutate("attach","record.create",{operationId:"fsr-attached-note",type:"note",fields:fsrNote_("架空PDF",s.mediaId)},{includeView:true,historyMode:"paged"});s.attachedNote=n.id;check("attach");advance("readOriginal");return}
 if(s.phase==="readOriginal"){const n=measure("readOriginal",()=>e.call("media.readNative",{id:s.mediaId},{},true));fsrAssert_(n.sha256===s.mediaHash&&e.d.hashBytes(e.binaryTransfer.decode(n.base64))===s.mediaHash,"ORIGINAL_MISMATCH");check("readOriginal");advance("targetBackup");return}
 if(s.phase==="targetBackup"){const z=fsrOk_(e.afterBackup.captureStep({run:"after-"+k,sourceJournal:e.targetJournal,sourcePort:e.targetPort,maxFiles:1}));if(z.complete){check("targetBackup");advance("targetVerify")}return}
 if(s.phase==="targetVerify"){const z=fsrOk_(e.afterBackup.verifyStep("after-"+k,0,1));if(z.complete){check("targetVerify");advance("fullRestore")}return}
 if(s.phase==="fullRestore"){const z=fsrOk_(e.restore(null));if(z.complete){check("fullRestore");advance("selectedRestore")}return}
 if(s.phase==="selectedRestore"){const z=fsrOk_(e.restore([s.attachedNote]));if(z.complete){check("selectedRestore");advance("doneCount")}return}
 if(s.phase==="doneCount"){if(s.count===100){s.count=1000;s.visitId=null;s.noteId=null;s.mediaId=null;s.attachedNote=null;s.mediaHash=null;advance("seed")}else advance("done");return}
 throw Error("INVALID_PHASE")
}
function tickNyanzFirestoreRehearsal(){
 fsrGuard_();const lock=LockService.getUserLock();if(!lock.tryLock(1000))return {ok:false,code:"BUSY"};let s;
 try{s=fsrRead_();fsrAssert_(s&&s.project===fsrProject_(),"NOT_READY");if(s.phase==="done"){fsrStop_();return fsrLog_(s)}if(s.error)return fsrLog_(s);
 const started=Date.now();for(let i=0;i<2;i++){if(s.phase==="done")break;fsrOne_(s,fsrEnv_(s));fsrSave_(s);if(Date.now()-started>=45000)break}
 if(s.phase==="done")fsrStop_();return fsrLog_(s)
 }catch(e){if(!s)return {ok:false,code:"NOT_READY"};s.error=/^[A-Z0-9_]{1,80}$/.test(e.message||"")?e.message:"REHEARSAL_RUNTIME_ERROR";fsrSave_(s);fsrStop_();return fsrLog_(s)}finally{lock.releaseLock()}
}
