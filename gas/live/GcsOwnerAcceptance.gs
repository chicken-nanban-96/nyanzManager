// Owner-only acceptance of the actual configured private bucket. No HTTP route,
// live record creation, approval flag, deployment, or reference cutover.
// Synthetic originals and temporary private Drive folders only.
function nfGcsProbeError_(e){
 const m=String(e?.message||"");
 return /address unavailable/i.test(m)?"ADDRESS_UNAVAILABLE":/dns|resolve host/i.test(m)?"DNS":/response too large|response size|maximum response/i.test(m)?"RESPONSE_TOO_LARGE":/invalid (url|argument)|malformed/i.test(m)?"INVALID_REQUEST":/bandwidth|quota|too many times|rate limit/i.test(m)?"QUOTA":/timed? ?out|timeout/i.test(m)?"TIMEOUT":/ssl|certificate|tls/i.test(m)?"TLS":/not permitted|not allowed|permission|authoriz/i.test(m)?"PERMISSION":/service invoked|internal error|service unavailable|server error/i.test(m)?"SERVICE_ERROR":"OTHER";
}
function nfGcsSignedProbe_(d,link,n){
 nfAssert_(typeof link.url==="string"&&link.url.startsWith("https://storage.googleapis.com/")&&link.url.length<=2082,"GCS_SIGNED_URL_INVALID");
 const opts={method:"get",headers:{Range:"bytes=0-"+(n-1)},followRedirects:false,muteHttpExceptions:true,escaping:false};
 try{
  const res=d.fetch(link.url,opts),status=res.getResponseCode();
  if(status!==206)return {ok:false,code:"GCS_SIGNED_HTTP_"+status};
  const bytes=new Uint8Array(res.getContent());
  return bytes.length===n?{ok:true,bytes}:{ok:false,code:"GCS_SIGNED_SIZE"};
 }catch(e){return {ok:false,code:"GCS_SIGNED_FETCH_EXCEPTION",detail:nfGcsProbeError_(e)}}
}
function nfGcsAcceptance_(d){
 let stage="CONFIG", cleanupStage=null, reports=[], signedFailures=[], readFailures=[];
 try{
 const p=d.properties, cfg=nfGcsRequireApproved_(d), st=nfStore_(d,nfState_(d)), gcs=nfGcsCandidatePort_(d,cfg);
 nfAssert_(p.get("P03L_GCS_STORAGE_MODE")!=="GCS"&&p.get("P03L_GCS_CUTOVER_STATE")===null&&nfGcsWorkerState_(d).phase!=="running","GCS_ACCEPTANCE_STATE");
 stage="CHECK_PLAN";
 const check=nfGcsCheckCutoverCandidate_(d);nfAssert_(check.ok&&check.data.ready,"GCS_NOT_READY");
 const plan=st.get("gcs-migration-plan").value.plan;
 function reserve(kind,n){nfGcsReserveCandidate_(d,st,kind,n)}
 function signedSample(spec,object,n){
  const sampleStage=stage;
  stage=sampleStage+"_BUDGET";reserve("serve",2*n);
  stage=sampleStage+"_SIGN";
  const link=gcs.signedGet(spec,object,{ttl:60,binaryProbe:spec.mime==="image/heic"});
  stage=sampleStage+"_SIGNED_GET";
  // The real browser uses the unchanged signed URL. GAS's HTTP client
  // must not re-escape it. Keep independent authenticated range and write
  // tests running even if GAS's signed GET itself fails.
  const probe=nfGcsSignedProbe_(d,link,n);
  if(!probe.ok)signedFailures.push({stage,...probe});
  stage=sampleStage+"_AUTH_RANGE";
  const ref=gcs.range(spec,object,0,n);
  nfAssert_(ref.length===n,"GCS_AUTH_RANGE_MISMATCH");
  if(probe.ok)nfAssert_(d.hashBytes(probe.bytes)===d.hashBytes(ref),"GCS_SIGNED_RANGE_MISMATCH");
 }
 // One bounded range per actual MIME, no full video downloads, no URL in logs.
 const samples=new Map();
 for(const e of plan.entries)if(!samples.has(e.mime))samples.set(e.mime,e);
 for(const e of samples.values()){
  stage="READ_"+e.mime.replace(/[^a-z0-9]+/gi,"_").toUpperCase()+"_META";
  const r=nfGcsReceipt_(st,e.key);
  nfAssert_(r&&nfSame_(gcs.completed(r.spec),r.object),"GCS_OBJECT_CHANGED");
  stage="READ_"+e.mime.replace(/[^a-z0-9]+/gi,"_").toUpperCase();
  try{
   signedSample(r.spec,r.object,Math.min(65536,e.size));
   reports.push(e.mime)
  }catch(err){
   // A failed sample must not hide results for the remaining MIME types.
   const code=String(err?.message||"");
   readFailures.push({mime:e.mime,stage,code:/^[A-Z_]{3,60}$/.test(code)?code:nfGcsProbeError_(err)});
  }
 }
 // A complete PNG, not a user's image. Use the same upload controller, actual
 // provider transport, verified receipt, backup adapter and restore step.
 const cleanupKey="P03L_GCS_ACCEPTANCE_TEMP", roots=[], objects=[];
 function persist(){p.set(cleanupKey,JSON.stringify({roots,objects}))}
 function clean(temp){
  nfAssert_(Array.isArray(temp.roots)&&temp.roots.length<=1&&Array.isArray(temp.objects)&&temp.objects.length<=2,"GCS_ACCEPTANCE_CLEANUP");
  for(const spec of temp.objects){
   nfAssert_(/^gcs-[a-f0-9]{64}$/.test(spec.key)&&spec.mime==="image/png"&&spec.size<1024&&/^[a-f0-9]{64}$/.test(spec.sha256),"GCS_ACCEPTANCE_CLEANUP");
   const o=gcs.completed(spec);if(!o)continue;
   const u="https://storage.googleapis.com/storage/v1/b/"+encodeURIComponent(cfg.bucket)+"/o/"+encodeURIComponent(spec.key)+"?ifGenerationMatch="+o.generation;
   const res=d.fetch(u,{method:"delete",headers:{Authorization:"Bearer "+ScriptApp.getOAuthToken()},muteHttpExceptions:true,followRedirects:false});
   nfAssert_([204,404].includes(res.getResponseCode()),"GCS_ACCEPTANCE_CLEANUP")
  }
  nfLargeSmokeCleanup_(d,temp.roots);p.remove(cleanupKey)
 }
 stage="STALE_CLEANUP";
 const stale=p.get(cleanupKey);if(stale)clean(JSON.parse(stale));
 stage="SYNTHETIC_SETUP";
 const tag=nfUid_(d), bytes=new Uint8Array(Utilities.base64Decode("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGMMyo1kYGBgYmBgYGBgAAANQwEcCiuxXQAAAABJRU5ErkJggg==")),sha=d.hashBytes(bytes);
 const docs=new Map(), receipts=new Map(), states=new Map();let seq=0,adopted=null;
 const mem={get:k=>docs.get(k)??null,commit:rows=>{for(const r of rows)nfAssert_((docs.get(r.id)?.version??null)===r.version,"GCS_ACCEPTANCE_CAS");for(const r of rows)docs.set(r.id,{id:r.id,version:String(++seq),value:r.value})}};
 const accountReserve=(k,n)=>k==="store"?nfGcsReserveStorage_(d,st,n):reserve(k,n);
 const port=nyanzGcsVerified_.createVerifiedGcsPort({gcs,drive:{},getReceipt:k=>receipts.get(k),saveReceipt:(k,v)=>receipts.set(k,v),reserve:accountReserve,hash:d.hash,hashBytes:d.hashBytes,detectMedia:p03gDetectMedia_});
 const controller=nyanzGcsUpload_.createGcsUploadController({store:mem,gcs,port,hash:d.hash,reserve:accountReserve,committed:()=>false,adopt:m=>{adopted=m},detectMedia:p03gDetectMedia_,now:d.nowMs});
 const actor="fixture-admin",uploadId="smoke-"+tag,mediaId="local-"+actor+"-"+uploadId;
 const spec={key:"gcs-"+d.hash(JSON.stringify(["new",mediaId,sha])),size:bytes.length,mime:"image/png",sha256:sha};
 const restoredSpec={...spec,key:"gcs-"+d.hash(JSON.stringify(["acceptance-restore",tag,sha]))};
 nfAssert_(!gcs.completed(spec)&&!gcs.completed(restoredSpec),"GCS_ACCEPTANCE_COLLISION");
 objects.push(spec,restoredSpec);persist();
 let out,error;
 try{
  stage="UPLOAD_BEGIN";
  const begun=controller.handle(actor,"media.large.begin",{uploadId,name:"smoke.png",mime:spec.mime,size:spec.size,sha256:sha,direct:true});
  nfAssert_(begun.ok,begun.code||"GCS_ACCEPTANCE_BEGIN");
  nfAssert_(begun.data.sessionUrl&&begun.data.offset===0,"GCS_ACCEPTANCE_BEGIN");
  nfAssert_(controller.handle("fixture-member","media.large.status",{uploadId}).code==="NOT_FOUND","GCS_ACCEPTANCE_ACL");
  stage="UPLOAD_BYTES";
  const sent=gcs.chunk(spec,begun.data.sessionUrl,0,bytes);nfAssert_(sent.complete,"GCS_ACCEPTANCE_UPLOAD");
  stage="UPLOAD_FINISH";
  const finish=controller.handle(actor,"media.large.finish",{uploadId});
  nfAssert_(finish.ok,finish.code||"GCS_ACCEPTANCE_FINISH");
  nfAssert_(adopted&&adopted.raw.key===spec.key,"GCS_ACCEPTANCE_FINISH");
  stage="UPLOAD_ACL";
  const m=finish.data, raw=adopted.raw, receipt=port.receipt(raw,m);
  nfAssert_(port.openOriginal(raw,m,"fixture-member",[actor]).code==="NOT_FOUND","GCS_ACCEPTANCE_ACL");
  const member=port.openOriginal(raw,m,"fixture-member",[actor,"fixture-member"]);nfAssert_(member.ok,"GCS_ACCEPTANCE_MEMBER_READ");
  stage="UPLOAD_READ";signedSample(receipt.spec,receipt.object,bytes.length);
  stage="BACKUP_FOLDER";
  const name="NyanzManager-LargeCheck-"+tag+"-archive",root=DriveApp.createFolder(name).getId();roots.push({id:root,name});persist();
  const folder=d.drive.folder(root);nfAssert_(folder.name===name&&livePrivate_(folder,d.ownerEmail)&&d.drive.empty(root),"UNSAFE_ROOT");
  const transfer=nfTransfer_(d),backup=nyanzGcsBackup_.createGcsBackupCopy({gcs,drive:transfer,hash:d.hash,readState:k=>states.get(k),writeState:(k,v)=>states.set(k,v),reserve:n=>reserve("backup",n)});
  const args={source:receipt.spec,object:receipt.object,targetRoot:root,name:"smoke.png",meta:m};
  stage="BACKUP_COPY";
  const backed=backup.step(args);nfAssert_(backed.complete&&backed.raw.sha256===sha,"GCS_ACCEPTANCE_BACKUP");
  nfCheckFile_(d,root,d.drive.file(backed.raw.key),args.name,m);
  nfAssert_(nfSame_(backup.step(args).raw,backed.raw),"GCS_ACCEPTANCE_BACKUP_REPLAY");
  stage="RESTORE";
  nfGcsReserveStorage_(d,st,bytes.length);
  const e={...restoredSpec,id:m.id,source:backed.raw};
  const source={verify:(r,x)=>nfSame_(nfCheckFile_(d,root,d.drive.file(r.key),args.name,m),r),range:(r,o,n)=>transfer.range(r,o,n).bytes};
  let state=nyanzGcsMigration_.initial(e);
  for(let i=0;i<5&&state.phase!=="ready";i++)state=nyanzGcsMigration_.step(e,state,{source,gcs,reserve});
  nfAssert_(state.phase==="ready"&&state.offset===bytes.length,"GCS_ACCEPTANCE_RESTORE");
  const restored=port.remember(m,restoredSpec,state.object,{complete:true,offset:bytes.length,checkpoint:null});
  nfAssert_(d.hashBytes(port.getOriginal(restored,m))===sha,"GCS_ACCEPTANCE_RESTORE_SHA");
  out={originals:plan.count,readTypes:reports,readFailures,signedRead:signedFailures.length===0,signedFailures,upload:true,serverAcl:true,backup:true,restore:true,syntheticBytes:bytes.length,deviceTests:false,cutover:false}
 }catch(e){error=e;cleanupStage=stage}
 stage="CLEANUP";clean({roots,objects});
 if(error){stage=cleanupStage;throw error}
 return readFailures.length?{ok:false,code:"GCS_ORIGINAL_READ_UNVERIFIED",data:out}:signedFailures.length?{ok:false,code:"GCS_SIGNED_READ_UNVERIFIED",data:out}:nfOk_(out)
 }catch(e){
  // Only fixed diagnostic labels. Never expose request URLs, IDs or credentials.
  const message=String(e?.message||""),code=/^[A-Z_]{3,60}$/.test(message)?message:"MAINTENANCE";
  const kind=["TypeError","ReferenceError","RangeError","SyntaxError","Error","Exception"].includes(e?.name)?e.name:"UNKNOWN";
  const detail=/is not a function/.test(message)?"NOT_A_FUNCTION":/is not defined/.test(message)?"UNDEFINED_NAME":/Cannot read propert/.test(message)?"MISSING_PROPERTY":/too many times|quota|rate limit/i.test(message)?"QUOTA":/permission|authoriz|access denied/i.test(message)?"PERMISSION":/timeout|timed out/i.test(message)?"TIMEOUT":/argument|parameter/i.test(message)?"ARGUMENT":"OTHER";
  const frames=String(e?.stack||"").split("\n").map(x=>/\bat\s+([A-Za-z_$][\w$]*)\s+\((?:[^():\n]*):([0-9]+):([0-9]+)\)/.exec(x)).filter(Boolean).slice(0,4).map(x=>({fn:x[1],line:Number(x[2]),column:Number(x[3])}));
  return {ok:false,code,data:{stage,kind,detail,frames,readTypes:reports,readFailures,signedFailures,...(cleanupStage?{failedStage:cleanupStage}:{})}}
 }
}
function verifyNyanzGcsProviderAcceptance(){return nfOwner_(nfGcsAcceptance_)}

// Read-only transport matrix. No upload, deletion, reference switch or approval.
// Small existing verified originals only. Charge reservation covers a full
// response even if a server ignores the range header.
function nfGcsTransportDiagnostic_(d){
 const p=d.properties,cfg=nfGcsRequireApproved_(d),st=nfStore_(d,nfState_(d)),gcs=nfGcsCandidatePort_(d,cfg);
 nfAssert_(p.get("P03L_GCS_STORAGE_MODE")!=="GCS"&&p.get("P03L_GCS_CUTOVER_STATE")===null&&nfGcsWorkerState_(d).phase!=="running","GCS_ACCEPTANCE_STATE");
 const doc=st.get("gcs-migration-plan")?.value;
 nfAssert_(doc?.kind==="gcsMigrationPlan"&&doc.cursor===doc.plan.count&&nfSame_(doc.config,cfg),"GCS_NOT_READY");
 const sorted=doc.plan.entries.filter(e=>e.size<=8*1024*1024).sort((a,b)=>a.size-b.size);
 nfAssert_(sorted.length>0,"GCS_DIAG_NO_SMALL_FILE");
 const e=sorted.find(x=>x.mime==="image/heic")||sorted[0],r=nfGcsReceipt_(st,e.key);
 nfAssert_(r&&nfSame_(gcs.completed(r.spec),r.object),"GCS_OBJECT_CHANGED");
 const b=encodeURIComponent(cfg.bucket),k=encodeURIComponent(e.key),g=encodeURIComponent(r.object.generation);
 const jsonPath="/storage/v1/b/"+b+"/o/"+k+"?alt=media&generation="+g;
 const xmlPath="/"+b+"/"+k+"?generation="+g;
 const downloadPath="/download"+jsonPath;
 const token=ScriptApp.getOAuthToken(),n=Math.min(e.size,65536),results=[];
 const auth={Authorization:"Bearer "+token};
 let signed=null;
 try{signed=gcs.signedGet(r.spec,r.object,{ttl:300})}catch(err){results.push({test:"SIGN",error:nfGcsDiagException_(err)})}
 const probes=[
 ["JSON_RANGE","https://storage.googleapis.com"+jsonPath,true,true],
 ["DOWNLOAD_RANGE","https://storage.googleapis.com"+downloadPath,true,true],
 ["GOOGLEAPIS_RANGE","https://www.googleapis.com"+jsonPath,true,true],
 ["XML_RANGE","https://storage.googleapis.com"+xmlPath,true,true]
 ];
 if(signed)probes.push(["SIGNED_RANGE",signed.url,false,true]);
 // Full-response controls on small files only, independently digest-verified.
 if(e.size<=2*1024*1024){
  probes.push(["DOWNLOAD_FULL","https://storage.googleapis.com"+downloadPath,true,false]);
  if(signed)probes.push(["SIGNED_FULL",signed.url,false,false])
 }
 const hashes=new Map();
 for(const [test,url,authenticated,range] of probes){
  const headers={...(authenticated?auth:{}),...(range?{Range:"bytes=0-"+(n-1)}:{})};
  nfGcsReserveCandidate_(d,st,"serve",e.size);
  const z=nfGcsDiagRequest_(d,url,headers,range,n,e.size,e.sha256);
  const {digest,...safe}=z;
  results.push({test,...safe});
  if(digest)hashes.set(test,digest)
 }
 const rangeHashes=results.filter(x=>x.ok&&x.range).map(x=>hashes.get(x.test));
 const agreement=rangeHashes.length>=2?new Set(rangeHashes).size===1:null;
 return nfOk_({diagnostic:true,mime:e.mime,bytes:e.size,sampleBytes:n,agreement,results,cutover:false})
}
function nfGcsDiagException_(e){
 const m=String(e?.message||"");
 return /bandwidth quota exceeded/i.test(m)?"BANDWIDTH_QUOTA":/response too large|response size|maximum response|limit exceeded.*urlfetch/i.test(m)?"RESPONSE_LIMIT":/address unavailable/i.test(m)?"ADDRESS_UNAVAILABLE":/could not fetch|failed to fetch/i.test(m)?"FETCH_FAILED":/unexpected error/i.test(m)?"UNEXPECTED_ERROR":nfGcsProbeError_(e)
}
function nfGcsDiagRequest_(d,url,headers,range,n,size,sha){
 const start=d.nowMs();
 try{
  const res=d.fetch(url,{method:"get",headers,escaping:false,followRedirects:false,muteHttpExceptions:true});
  const status=res.getResponseCode(),ms=d.nowMs()-start;
  if(status!==(range?206:200))return {ok:false,range,status,ms};
  const bytes=new Uint8Array(res.getContent());
  const digest=d.hashBytes(bytes);
  const h=res.getAllHeaders(),raw=Object.entries(h).find(([k])=>k.toLowerCase()==="content-range")?.[1];
  const contentRange=Array.isArray(raw)?raw.length===1?String(raw[0]):null:raw==null?null:String(raw);
  const ok=range?bytes.length===n&&contentRange==="bytes 0-"+(n-1)+"/"+size:bytes.length===size&&digest===sha;
  return {ok,range,status,ms,bytes:bytes.length,...(ok?{digest}:{})}
 }catch(e){return {ok:false,range,error:nfGcsDiagException_(e),ms:d.nowMs()-start}}
}
function diagnoseNyanzGcsTransport(){return nfOwner_(nfGcsTransportDiagnostic_)}

// Distinguish transport, HTTP status and response accessor failures. Use only
// verified small existing media, never print media contents or bearer URLs.
function nfGcsSafeProbeMessage_(e,secrets=[]){
 let m=String(e?.message||"");
 for(const v of secrets.filter(x=>typeof x==="string"&&x.length>=8).sort((a,b)=>b.length-a.length))m=m.split(v).join("[redacted]");
 m=m.replace(/https?:(?:\/\/|%2[fF]%2[fF])[^\s"'<>]*/gi,"[URL]").replace(/Bearer\s+[^\s"'<>]+/gi,"[token]").replace(/[\w.+%-]+@[\w.-]+\.[a-z]{2,}/gi,"[email]").replace(/[A-Za-z0-9_+%/=-]{24,}/g,"[redacted]").replace(/[\r\n\t]+/g," ");
 // Do not return provider response bodies, arbitrary JSON, or media strings.
 m=m.split(/(?:truncated server response|response body|response content|response text|payload|<\?xml|<html|<Error>|\{)/i)[0];
 return m.slice(0,180);
}
function nfGcsDetailedRead_(fetch,url,opts,expected,expectedBytes,hashBytes,sha,secrets){
 const result={ok:false,phase:"FETCH"};
 try{
  const res=fetch(url,opts);
  result.phase="STATUS";result.status=res.getResponseCode();
  if(result.status!==expected)return result;
  result.phase="CONTENT";
  const bytes=res.getContent();
  result.bytes=bytes.length;
  result.phase="DIGEST";
  const hash=hashBytes(new Uint8Array(bytes));
  result.ok=result.bytes===expectedBytes&&(!sha||hash===sha);
  result.phase="DONE";
  return result
 }catch(e){return {...result,error:nfGcsDiagException_(e),message:nfGcsSafeProbeMessage_(e,[url,...secrets])}}
}
function nfGcsBinaryDiagnostic_(d){
 const p=d.properties,cfg=nfGcsRequireApproved_(d),st=nfStore_(d,nfState_(d)),gcs=nfGcsCandidatePort_(d,cfg);
 nfAssert_(p.get("P03L_GCS_STORAGE_MODE")!=="GCS"&&p.get("P03L_GCS_CUTOVER_STATE")===null&&nfGcsWorkerState_(d).phase!=="running","GCS_ACCEPTANCE_STATE");
 const doc=st.get("gcs-migration-plan")?.value;
 nfAssert_(doc?.kind==="gcsMigrationPlan"&&doc.cursor===doc.plan.count&&nfSame_(doc.config,cfg),"GCS_NOT_READY");
 const sorted=doc.plan.entries.filter(e=>e.size<=2*1024*1024).sort((a,b)=>a.size-b.size),results=[];
 const token=ScriptApp.getOAuthToken(),auth={Authorization:"Bearer "+token};
 // Direct calls to the official service, independent of application adapters.
 const fetch=(url,opts)=>UrlFetchApp.fetch(url,opts);
 const probe=(test,url,opts,status,n,sha,secrets=[])=>results.push({test,...nfGcsDetailedRead_(fetch,url,{method:"get",muteHttpExceptions:true,followRedirects:false,...opts},status,n,d.hashBytes,sha,[token,cfg.bucket,cfg.signer,...secrets])});
 // A public text control, with no user data or credentials.
 try{
  const z=fetch("https://www.google.com/generate_204",{muteHttpExceptions:true,followRedirects:false});
  results.push({test:"PUBLIC_CONTROL",status:z.getResponseCode()})
 }catch(e){results.push({test:"PUBLIC_CONTROL",error:nfGcsDiagException_(e),message:nfGcsSafeProbeMessage_(e)})}
 const samples=[sorted.find(e=>e.mime==="image/heic"),sorted.find(e=>e.mime==="image/jpeg"||e.mime==="image/png"),sorted.find(e=>e.mime==="application/pdf")].filter(Boolean);
 nfAssert_(samples.length>0,"GCS_DIAG_NO_SMALL_FILE");
 for(const e of samples){
  const r=nfGcsReceipt_(st,e.key);
  nfAssert_(r&&nfSame_(gcs.completed(r.spec),r.object),"GCS_OBJECT_CHANGED");
  const b=encodeURIComponent(cfg.bucket),k=encodeURIComponent(e.key),g=encodeURIComponent(r.object.generation),n=Math.min(e.size,65536);
  const url="https://storage.googleapis.com/download/storage/v1/b/"+b+"/o/"+k+"?alt=media&generation="+g;
  const label=e.mime.replace(/[^a-z0-9]+/gi,"_").toUpperCase(),secrets=[e.key,e.source.key,e.name,r.object.generation];
  // Compare direct authenticated full and partial media, and signed full
  // reads. Reserve the full object size before each possible download.
  for(const range of [false,true]){
   nfGcsReserveCandidate_(d,st,"serve",e.size);
   probe(label+(range?"_RANGE":"_FULL"),url,{headers:{...auth,...(range?{Range:"bytes=0-"+(n-1)}:{})}},range?206:200,range?n:e.size,range?null:e.sha256,secrets)
  }
  try{
   const link=gcs.signedGet(r.spec,r.object,{ttl:300});
   nfGcsReserveCandidate_(d,st,"serve",e.size);
   probe(label+"_SIGNED_FULL",link.url,{escaping:false},200,e.size,e.sha256,secrets)
  }catch(e){results.push({test:label+"_SIGN",error:nfGcsDiagException_(e),message:nfGcsSafeProbeMessage_(e,[token,cfg.bucket,cfg.signer,...secrets])})}
 }
 return nfOk_({diagnostic:true,results,cutover:false})
}
function diagnoseNyanzGcsBinary(){return nfOwner_(nfGcsBinaryDiagnostic_)}


// Test a documented XML API response type override without modifying the object.
// Only bounded HEIC samples, no mutation or approval; full read is SHA-verified.
function nfGcsHeicOverride_(d){
 const p=d.properties,cfg=nfGcsRequireApproved_(d),st=nfStore_(d,nfState_(d)),gcs=nfGcsCandidatePort_(d,cfg);
 nfAssert_(p.get("P03L_GCS_STORAGE_MODE")!=="GCS"&&p.get("P03L_GCS_CUTOVER_STATE")===null&&nfGcsWorkerState_(d).phase!=="running","GCS_ACCEPTANCE_STATE");
 const doc=st.get("gcs-migration-plan")?.value;
 nfAssert_(doc?.kind==="gcsMigrationPlan"&&doc.cursor===doc.plan.count&&nfSame_(doc.config,cfg),"GCS_NOT_READY");
 const all=doc.plan.entries.filter(e=>e.mime==="image/heic"),samples=all.filter(e=>e.size<=4*1024*1024).sort((a,b)=>a.size-b.size).slice(0,2),results=[];
 nfAssert_(samples.length>0,"GCS_DIAG_NO_SMALL_FILE");
 const token=ScriptApp.getOAuthToken();
 for(const e of samples){
  const r=nfGcsReceipt_(st,e.key);
  nfAssert_(r&&nfSame_(gcs.completed(r.spec),r.object),"GCS_OBJECT_CHANGED");
  const url="https://storage.googleapis.com/"+encodeURIComponent(cfg.bucket)+"/"+encodeURIComponent(e.key)+"?generation="+encodeURIComponent(r.object.generation)+"&response-content-type=application%2Foctet-stream",n=Math.min(e.size,65536),headers={Authorization:"Bearer "+token};
  const tests=[];
  for(const range of [false,true]){
   nfGcsReserveCandidate_(d,st,"serve",e.size);
   const z=nfGcsDiagRequest_(d,url,{...headers,...(range?{Range:"bytes=0-"+(n-1)}:{})},range,n,e.size,e.sha256);
   const {digest,...safe}=z;tests.push({test:range?"OCTET_RANGE":"OCTET_FULL",...safe})
  }
  results.push({size:e.size,tests})
 }
 return nfOk_({diagnostic:true,heicCount:all.length,sampled:results.length,results,cutover:false})
}
function diagnoseNyanzGcsHeicOverride(){return nfOwner_(nfGcsHeicOverride_)}

// Narrow real-provider acceptance for the patched production adapter only.
// Browser MIME and original object metadata remain unchanged.
function verifyNyanzGcsHeicAdapter(){return nfOwner_(d=>{
 const p=d.properties,cfg=nfGcsRequireApproved_(d),st=nfStore_(d,nfState_(d)),gcs=nfGcsCandidatePort_(d,cfg);
 nfAssert_(p.get("P03L_GCS_STORAGE_MODE")!=="GCS"&&p.get("P03L_GCS_CUTOVER_STATE")===null&&nfGcsWorkerState_(d).phase!=="running","GCS_ACCEPTANCE_STATE");
 const doc=st.get("gcs-migration-plan")?.value;
 nfAssert_(doc?.kind==="gcsMigrationPlan"&&doc.cursor===doc.plan.count&&nfSame_(doc.config,cfg),"GCS_NOT_READY");
 const all=doc.plan.entries.filter(e=>e.mime==="image/heic"),samples=all.filter(e=>e.size<=4*1024*1024).sort((a,b)=>a.size-b.size).slice(0,2),results=[];
 nfAssert_(samples.length>0,"GCS_DIAG_NO_SMALL_FILE");
 for(const e of samples){
  const r=nfGcsReceipt_(st,e.key);
  nfAssert_(r&&nfSame_(gcs.completed(r.spec),r.object),"GCS_OBJECT_CHANGED");
  const n=Math.min(65536,e.size);
  nfGcsReserveCandidate_(d,st,"serve",e.size+n);
  const full=gcs.range(r.spec,r.object,0,e.size);
  nfAssert_(d.hashBytes(full)===e.sha256,"GCS_HASH_MISMATCH");
  const probe=nfGcsSignedProbe_(d,gcs.signedGet(r.spec,r.object,{ttl:60,binaryProbe:true}),n);
  if(!probe.ok)return {ok:false,code:probe.code,data:{detail:probe.detail??null,results,cutover:false}};
  nfAssert_(d.hashBytes(probe.bytes)===d.hashBytes(full.subarray(0,n)),"GCS_SIGNED_RANGE_MISMATCH");
  results.push({size:e.size,hashVerified:true,signedRange:true})
 }
 return nfOk_({heicCount:all.length,sampled:results.length,results,deviceTests:false,cutover:false})
})}


// Read the same live journal/port used by the app, focusing on the reported
// 3.4 MiB PDF. No file/record changes, no credentials, names or URLs in logs.
function diagnoseNyanzGcsLivePdf(){return nfOwner_(d=>{
 const p=d.properties,s=nfState_(d),store=nfStore_(d,s),trial=p.get("P03L_GCS_READ_TRIAL")==="YES",cutover=nfGcsStorageEnabled_(d);
 nfAssert_(nfRoute_(d),"NOT_READY");
 const port=nfGcsLivePort_(d,store,nfDrive_(d,{lazy:true})),j=nfJournal_(d,s,port,store);
 const pdf=store.query({kinds:["media"]}).filter(r=>r.value.value?.mime==="application/pdf"),target=3.4*1048576;
 const matches=pdf.filter(r=>Math.abs(r.value.value.size-target)<0.051*1048576);
 const selected=(matches.length?matches:pdf.slice().sort((a,b)=>Math.abs(a.value.value.size-target)-Math.abs(b.value.value.size-target))).slice(0,3),results=[];
 for(const row of selected){
  const m=row.value.value,actor=row.value.access?.[0],out={bytes:m.size,match:matches.includes(row),stage:"metadata"};
  const t=d.nowMs();
  try{
   if(!actor){out.code="NO_READER";results.push(out);continue}
   const item=j.readMediaItemCurrent(actor,m.id);out.metadataMs=d.nowMs()-t;
   if(!item.ok||!item.data.media.length){out.code=item.code;results.push(out);continue}
   out.stage="link";const at=d.nowMs(),z=j.readOriginalLink(m.id,item.data.generation,actor);out.linkMs=d.nowMs()-at;out.code=z.code??(z.ok?"OK":"UNKNOWN");
   if(!z.ok){results.push(out);continue}
   out.route=z.data?.url?"GCS":z.data?.driveId?"DRIVE":"UNKNOWN";
   if(out.route!=="GCS"){out.code="GCS_DIRECT_UNAVAILABLE";results.push(out);continue}
   out.stage="signedRange";const n=Math.min(m.size,65536),probe=nfGcsSignedProbe_(d,z.data,n);out.rangeOk=probe.ok;out.rangeCode=probe.ok?"OK":probe.code;
   if(!probe.ok){out.code=probe.code;results.push(out);continue}
   // Reserve an additional full read before testing bytes; never expose them.
   if(m.size<=8*1048576){out.stage="full";nfGcsReserveCandidate_(d,store,"serve",m.size);const z2=nfGcsDiagRequest_(d,z.data.url,{},false,n,m.size,m.sha256);const {digest,...safe}=z2;out.full=safe;out.code=z2.ok?"OK":"GCS_FULL_UNVERIFIED"}
   out.stage="done";results.push(out)
  }catch(e){out.code=nfGcsReadError_(e).code;results.push(out)}
 }
 return nfOk_({trial,cutover,directView:j.mediaLimits?.directView===true,pdfCount:pdf.length,matchingCount:matches.length,results})
})}
