// Offline authenticated command gateway. Fixture accounts only.
// Not a deployed API. The request lock must also serialize all auth mutations
// (login/revocation/logout) in any future server adapter; journal lock is separate.
const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),own=(x,k)=>Object.hasOwn(x,k),exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>own(x,k));
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x),revision=x=>Number.isSafeInteger(x)&&x>=0;
const core=["cat","hospital","visit","chartNumber"],medical=["medicine","examinationType","appointmentPurpose","examination","concern","appointment","membership","examinationPlan","calendarEvent"],notes=["folder","tag","template","note"],types=[...core,...medical,...notes],actions=["record.list","record.get","record.create","record.update","settings.get","settings.update","operation.status"];
const ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code});
const clone=x=>JSON.parse(JSON.stringify(x));
function safe(x,depth=0){if(depth>40)return false;if(x===null||typeof x==="boolean")return true;if(typeof x==="number")return Number.isFinite(x);if(typeof x==="string")return x.length<=262144;if(Array.isArray(x))return x.length<=10000&&x.every(v=>safe(v,depth+1));return plain(x)&&Object.keys(x).length<=1000&&Object.keys(x).every(k=>!["__proto__","prototype","constructor"].includes(k)&&safe(x[k],depth+1))}
function createCommandGateway({auth,journal,makeData,withRequestLock,mode,byteSize}){
 if(mode!=="SYNTHETIC_ONLY"||typeof withRequestLock!=="function")throw Error("DISABLED");
 function locate(s,op){const a=[["domain",s.domain.operations],["medical",s.medical.ops],["notes",s.notes.ops]].filter(([k,m])=>own(m,op));if(a.length>1)throw Error("INTEGRITY_ERROR");if(!a.length)return null;const [kind,m]=a[0],entry=m[op],sig=JSON.parse(entry.signature);return {kind,entry,sig}}
 function resultOf(entry){const r=entry.result;return r.ok?ok(clone(r.item??r.data??null)):no(r.code==="CONFLICT"?"CONFLICT":r.code||"VALIDATION_ERROR")}
 function target(x){return exact(x,["type","id"])&&types.includes(x.type)&&id(x.id)}
 function dispatch(r){
  try{
   if(!exact(r,["apiVersion","requestId","action","auth","payload"])||r.apiVersion!==1||!id(r.requestId)||!plain(r.payload)||!safe(r)||byteSize(JSON.stringify(r))>512*1024)return no("VALIDATION_ERROR");
   if(!actions.includes(r.action))return no("NOT_IMPLEMENTED");
   if(typeof r.auth!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(r.auth))return no("UNAUTHENTICATED");
   return withRequestLock(()=>{
    const a=auth.dispatch({apiVersion:1,action:"session.me",auth:r.auth,payload:{}});if(!a.ok)return no(a.code||"UNAUTHENTICATED");
    const u=a.data?.user,actor=u?.userId;
    // No arbitrary user-ID substitution, no role supplied by caller.
    if(!((actor==="fixture-admin"&&u.role==="admin")||(actor==="fixture-member"&&u.role==="member")))return no("FORBIDDEN");
    const p=r.payload,read=journal.readCurrent();if(!read.ok)return read;
    const {snapshot:s,generation}=read.data,api=makeData(s,actor);
    if(r.action==="record.list"){if(!exact(p,["type"])||!types.includes(p.type))return no("VALIDATION_ERROR");return ok({generation,items:api.list(p.type)})}
    if(r.action==="record.get"){if(!exact(p,["target"])||!target(p.target))return no("VALIDATION_ERROR");const item=api.get(p.target.type,p.target.id);return item?ok({generation,item}):no("NOT_FOUND")}
    if(r.action==="settings.get"){if(!exact(p,[]))return no("VALIDATION_ERROR");return ok({generation,settings:api.settings()})}
    if(r.action==="operation.status"){if(!exact(p,["operationId"])||!id(p.operationId))return no("VALIDATION_ERROR");const prior=locate(s,p.operationId);return prior?.sig.actor===actor?ok({operationId:p.operationId,result:resultOf(prior.entry),generation}):no("NOT_FOUND")}
    let req,kind,old=null;
    if(r.action==="settings.update"){
     if(!exact(p,["operationId","expectedRevision","patch"])||!id(p.operationId)||!revision(p.expectedRevision)||!plain(p.patch))return no("VALIDATION_ERROR");
     kind="notes";req={operationId:p.operationId,revision:p.expectedRevision,patch:p.patch};
    }else{
     const create=r.action==="record.create";
     if(create?(!exact(p,["operationId","type","fields"])||!types.includes(p.type)):(!exact(p,["operationId","target","expectedRevision","fields"])||!target(p.target)||!revision(p.expectedRevision)||p.expectedRevision<1))return no("VALIDATION_ERROR");
     if(!id(p.operationId)||!plain(p.fields))return no("VALIDATION_ERROR");
     const type=create?p.type:p.target.type;
     req={type,id:create?null:p.target.id,revision:create?0:p.expectedRevision,operationId:p.operationId,payload:p.fields};
     kind=core.includes(type)?"domain":medical.includes(type)?"medical":"notes";
    }
    const prior=locate(s,p.operationId),signature=JSON.stringify(kind==="domain"?{actor,req}:{actor,request:req});
    if(prior){if(prior.kind!==kind||prior.entry.signature!==signature)return no("OPERATION_MISMATCH");return resultOf(prior.entry)}
    if(r.action==="record.update"){old=api.get(req.type,req.id);if(!old)return no("NOT_FOUND");old={...old,revision:req.revision}}
    const result=r.action==="settings.update"?api.updateSettings(req.patch,req.revision,req.operationId):api.save(req.type,req.payload,old,req.operationId);
    const next=api.snapshot(),changed=JSON.stringify(next)!==JSON.stringify(s);
    if(!changed)return result.ok?no("INTEGRITY_ERROR"):no(result.code||"VALIDATION_ERROR");
    if(!result.ok&&result.code!=="CONFLICT")return no(result.code||"VALIDATION_ERROR");
    const entry=locate(next,p.operationId);
    if(!entry||entry.kind!==kind||entry.entry.signature!==signature)return no("INTEGRITY_ERROR");
    const write=journal.commit(next,generation);if(!write.ok)return no(write.code||"MAINTENANCE");
    return resultOf(entry.entry);
   })
  }catch(e){return no(e.message==="BUSY"?"BUSY":e.message==="INTEGRITY_ERROR"?"INTEGRITY_ERROR":"MAINTENANCE")}
 }
 return {dispatch};
}
export {createCommandGateway};
