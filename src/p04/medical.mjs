// P04 synthetic medical model; isolated from P03 storage and real authentication.
// All actor IDs, cats, hospitals and records are fixtures. No persistence/network.
function createMedical({uuid=()=>crypto.randomUUID(),now=()=>new Date().toISOString(),cats=[],hospitals=[],richCodec=null,resolveExternal=()=>null,initialState=null,recordCounts=null}={}){
 const clone=x=>JSON.parse(JSON.stringify(x)),ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code});
 const types=["medicine","examinationType","appointmentPurpose","examination","concern","appointment","membership","examinationPlan","calendarEvent","benefitUse","relation"];
 const statuses=["unconfirmed","confirmed","in_progress","observing","resolved","unneeded"];
 const knownCat=id=>cats.some(c=>c.id===id),knownHospital=id=>hospitals.find(h=>h.id===id);
 const plain=o=>o&&typeof o==="object"&&!Array.isArray(o),exact=(o,k)=>plain(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
 const str=(x,max=50000)=>typeof x==="string"&&x.length<=max,required=x=>str(x,200)&&!!x.trim();
 const sourceDate=x=>x===null||typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
 const sourceOK=x=>exact(x,["path","sourceHash","start","end","originalTitle","createdAt","updatedAt","fileModifiedAt"])&&str(x.path,1024)&&!!x.path&&!/[\u0000-\u001f\u007f\\:%?#]/.test(x.path)&&x.path.split("/").every(p=>p&&p!=="."&&p!=="..")&&(x.path.toLowerCase().endsWith(".md")||x.start===0&&x.end===0)&&typeof x.sourceHash==="string"&&/^[a-f0-9]{64}$/.test(x.sourceHash)&&Number.isSafeInteger(x.start)&&x.start>=0&&Number.isSafeInteger(x.end)&&x.end>=x.start&&str(x.originalTitle,1024)&&!!x.originalTitle&&!/[\u0000-\u001f\u007f]/.test(x.originalTitle)&&sourceDate(x.createdAt)&&sourceDate(x.updatedAt)&&sourceDate(x.fileModifiedAt)&&(x.createdAt===null||x.updatedAt===null||x.createdAt<=x.updatedAt);
 const date=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&x.slice(0,4)!=="0000"&&!isNaN(Date.parse(x+"T00:00:00Z"))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
 const time=x=>typeof x==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(x);
 const partial=p=>exact(p,["value","precision","estimated"])&&typeof p.estimated==="boolean"&&(p.precision==="day"?date(p.value):p.precision==="month"?date(p.value+"-01"):p.precision==="year"?typeof p.value==="string"&&/^\d{4}$/.test(p.value)&&p.value!=="0000":p.precision==="unknown"&&p.value===null);
 const day=value=>({value,precision:"day",estimated:false});
 const richInput=v=>!!richCodec&&richCodec.validate(v);
 const bodyOK=v=>typeof v==="string"&&v.length<=50000||richInput(v);
 const bodyText=v=>typeof v==="string"?v:richCodec?.plain(v.value)??"";
 const uses=v=>richInput(v)?clone(v.attachments):[];
 const rich=s=>richInput(s)?clone(s.value):({editorSchemaVersion:1,doc:{type:"doc",content:s.split("\n").map(t=>({type:"paragraph",content:t?[{type:"text",text:t}]:[]}))}});
 const text=r=>r?.doc&&richCodec?richCodec.plain(r):r?.doc?.content?.map(p=>(p.content||[]).map(x=>x.text||"").join("")).join("\n")||"";
 const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
 const scope=(p,none=false)=>exact(p,["mode","catIds"])&&unique(p.catIds)&&p.catIds.every(knownCat)&&(p.mode==="selected"?p.catIds.length>0:p.catIds.length===0&&(p.mode==="all"||none&&p.mode==="none"));
 const scopeIds=p=>p.mode==="all"?cats.map(c=>c.id):p.catIds;
 const norm=x=>String(x??"").normalize("NFKC").toLowerCase();
 const actorOK=a=>["fixture-admin","fixture-member"].includes(a);
 let state=initialState?clone(initialState):{generation:0,records:Object.fromEntries(types.map(t=>[t,[]])),history:[],conflicts:[],ops:{}},fault=false;
 const find=(s,t,id)=>s.records[t]?.find(x=>x.id===id&&!x.deletedAt);
 const doctor=(h,p,old)=>{if(!exact(p,["kind","name"])||!["none","primary","other"].includes(p.kind)||!str(p.name,200))return undefined;if(p.kind==="none")return null;if(p.kind==="other")return {kind:"other",nameSnapshot:p.name.trim()||null};const n=old?.hospitalId===h.id&&old.doctor?.kind==="primary"?old.doctor.nameSnapshot:h.primaryDoctorName;if(!n)return undefined;return {kind:"primary",nameSnapshot:n}};
 const hospitalSnapshot=(h,old)=>old?.hospitalId===h.id?old.hospitalNameSnapshot:h.name;
 function fields(s,t,p,old){
  const source=old?.importSource??p?.importSource,imported=source?{importSource:clone(source)}:{};
  if(p&&Object.hasOwn(p,"importSource")){if(old||!["examination","concern","medicine","appointment","examinationPlan"].includes(t)||!sourceOK(p.importSource))return null;p={...p};delete p.importSource}
  let period=old?.importPeriod??null;if(p&&Object.hasOwn(p,"importPeriod")){if(old||t!=="examination"||!source||!exact(p.importPeriod,["start","end"])||!date(p.importPeriod.start)||!date(p.importPeriod.end)||p.importPeriod.start>p.importPeriod.end)return null;period=clone(p.importPeriod);p={...p};delete p.importPeriod}
  if(["medicine","examinationType","appointmentPurpose"].includes(t)){
   if(!exact(p,["name","memo"])||!required(p.name)||!(t==="medicine"?bodyOK(p.memo):str(p.memo))||t==="medicine"&&old?.attachments?.length&&typeof p.memo==="string")return null;
   return {name:p.name.trim(),memo:rich(p.memo),rank:old?.rank??recordCounts?.[t]??s.records[t].length,attachments:uses(p.memo),...imported};
  }
  if(t==="benefitUse"){
   if(!old||!exact(p,["usedDate","memo"])||!date(p.usedDate)||!str(p.memo))return null;
   return {membershipId:old.membershipId,benefitId:old.benefitId,usedDate:p.usedDate,memo:rich(p.memo)};
  }
  if(t==="examination"){
   if(!exact(p,["catId","date","hospitalId","examinationTypeId","title","body"])||!knownCat(p.catId)||!(date(p.date)||source&&p.date===null&&period)||!str(p.title,200)||!bodyOK(p.body))return null;
   const h=knownHospital(p.hospitalId),e=find(s,"examinationType",p.examinationTypeId);if((!h&&!(source&&p.hospitalId===null))||!e)return null;
   return {catId:p.catId,date:p.date===null?{value:null,precision:"unknown",estimated:false}:day(p.date),hospitalId:h?.id??null,hospitalNameSnapshot:h?hospitalSnapshot(h,old):"病院未特定",examinationTypeId:e.id,typeNameSnapshot:old?.examinationTypeId===e.id?old.typeNameSnapshot:e.name,title:p.title,body:rich(p.body),attachments:uses(p.body),...imported,...(period?{importPeriod:period}:{})};
  }
  if(t==="concern"){
   if(!(exact(p,["scope","title","body","status","statusReason","lineSent"])||exact(p,["scope","title","body","status","statusReason","lineSent","lineAttachments"]))||!scope(p.scope,!!source)||!required(p.title)||!bodyOK(p.body)||!statuses.includes(p.status)||!str(p.statusReason)||typeof p.lineSent!=="boolean")return null;
   const line=Object.hasOwn(p,"lineAttachments")?p.lineAttachments:old?.lineAttachments||[];
   if(!Array.isArray(line)||line.some(a=>!a||a.placement!=="standalone")||(Object.hasOwn(p,"lineAttachments")&&line.length&&(!richCodec?.isImage||!line.every(a=>richCodec.isImage(a.attachmentId))||!richCodec.validate({value:rich(""),attachments:line}))))return null;
   return {scope:clone(p.scope),title:p.title.trim(),body:rich(p.body),status:p.status,statusReason:p.statusReason,lineSent:p.lineSent,entries:old?.entries||[],attachments:uses(p.body),lineAttachments:clone(line),...imported};
  }
  if(t==="appointment"){
   if(!exact(p,["scope","hospitalId","date","time","doctor","purposeIds","purposeText","body"])||!scope(p.scope)||!date(p.date)||!time(p.time)||!unique(p.purposeIds)||!str(p.purposeText,200)||!bodyOK(p.body))return null;
   const h=knownHospital(p.hospitalId);if(!h)return null;const d=doctor(h,p.doctor,old);if(d===undefined)return null;
   const ps=p.purposeIds.map(id=>find(s,"appointmentPurpose",id));if(ps.some(x=>!x))return null;
   return {scope:clone(p.scope),hospitalId:h.id,hospitalNameSnapshot:hospitalSnapshot(h,old),scheduled:{date:p.date,time:p.time,timeZone:"Asia/Tokyo"},doctor:d,purposes:ps.map(x=>old?.purposes?.find(y=>y.purposeId===x.id)||{purposeId:x.id,nameSnapshot:x.name}),purposeText:p.purposeText,body:rich(p.body),attachments:uses(p.body),...imported};
  }
  if(t==="examinationPlan"){
   if(!exact(p,["catId","hospitalId","examinationTypeId","plannedDate","title","body"])||!knownCat(p.catId)||!partial(p.plannedDate)||!["day","month","unknown"].includes(p.plannedDate.precision)||!str(p.title,200)||!bodyOK(p.body)||!(p.hospitalId===null||knownHospital(p.hospitalId)))return null;
   const e=find(s,"examinationType",p.examinationTypeId);if(!e)return null;
   return {...p,typeNameSnapshot:old?.examinationTypeId===e.id?old.typeNameSnapshot:e.name,body:rich(p.body),attachments:uses(p.body),...imported};
  }
  if(t==="calendarEvent"){
   if(!exact(p,["scope","title","eventDate","time","body"])||!scope(p.scope,true)||!required(p.title)||!date(p.eventDate)||!(p.time===null||time(p.time))||!bodyOK(p.body))return null;
   return {...p,title:p.title.trim(),body:rich(p.body),attachments:uses(p.body)};
  }
  if(t==="membership"){
   if(!exact(p,["catId","hospitalId","courseName","joinedDate","renewalDate","expiryDate","feeYen","membershipNo","previousMembershipId","benefits","body"])||!knownCat(p.catId)||!str(p.courseName,200)||![p.joinedDate,p.renewalDate,p.expiryDate].every(x=>x===null||partial(x))||!(p.feeYen===null||Number.isSafeInteger(p.feeYen)&&p.feeYen>=0)||!str(p.membershipNo,200)||!bodyOK(p.body)||!Array.isArray(p.benefits)||p.benefits.length>100)return null;
   const h=knownHospital(p.hospitalId);if(!h)return null;
   const prev=p.previousMembershipId===null?null:find(s,"membership",p.previousMembershipId);if(p.previousMembershipId!==null&&(!prev||prev.catId!==p.catId||prev.id===old?.id||prev.hospitalId!==h.id))return null;
   if(old&&old.previousMembershipId!==p.previousMembershipId)return null;
   if(!old&&prev&&s.records.membership.some(x=>!x.deletedAt&&x.previousMembershipId===prev.id))return null;
   if(p.benefits.some(b=>!exact(b,["id","name","examinationTypeId","allowedCount"])||!required(b.name)||!(b.examinationTypeId===null||find(s,"examinationType",b.examinationTypeId))||!Number.isSafeInteger(b.allowedCount)||b.allowedCount<1||!(b.id===null||old?.benefits.some(x=>x.id===b.id))))return null;
   const ids=p.benefits.filter(b=>b.id!==null).map(b=>b.id);if(!unique(ids))return null;
   if(old){for(const u of s.records.benefitUse.filter(u=>!u.deletedAt&&u.membershipId===old.id)){
    const next=p.benefits.find(b=>b.id===u.benefitId);
    if(p.catId!==old.catId||p.hospitalId!==old.hospitalId)return null;
    for(const rel of s.records.relation.filter(r=>!r.deletedAt&&r.kind==="benefit_examination"&&r.from.id===u.id)){
     const e=find(s,"examination",rel.to.id);if(!e||!next||next.examinationTypeId&&next.examinationTypeId!==e.examinationTypeId)return null;
    }
   }}
   if(old&&s.records.benefitUse.filter(u=>u.membershipId===old.id).some(u=>!ids.includes(u.benefitId)))return null;
   if(old&&p.benefits.some(b=>b.id&&s.records.benefitUse.filter(u=>!u.deletedAt&&u.membershipId===old.id&&u.benefitId===b.id).length>b.allowedCount))return null;
   const benefits=p.benefits.map(b=>({id:b.id||uuid(),examinationTypeId:b.examinationTypeId,nameSnapshot:b.name.trim(),allowedCount:b.allowedCount}));
   return {...p,hospitalNameSnapshot:hospitalSnapshot(h,old),benefits,body:rich(p.body),attachments:uses(p.body)};
  }
  return null;
 }
 function record(t,fields,old,actor,at){return {...fields,id:old?.id||uuid(),type:t,schemaVersion:1,revision:(old?.revision||0)+1,createdAt:old?.createdAt||at,createdBy:old?.createdBy||actor,updatedAt:at,updatedBy:actor,deletedAt:null,deletedBy:null,tagIds:old?.tagIds||[]}}
 function apply(actor,op,request,fn){
  if(!actorOK(actor))return no("UNAUTHENTICATED");if(typeof op!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(op))return no("VALIDATION_ERROR");
  const signature=JSON.stringify({actor,request});
  if(Object.hasOwn(state.ops,op)){const x=state.ops[op];return x.signature===signature?clone(x.result):no("OPERATION_MISMATCH")}
  const next=clone(state),r=fn(next,now());if(!r.ok&&r.code!=="CONFLICT")return r;
  next.generation++;Object.defineProperty(next.ops,op,{value:{signature,result:r},enumerable:true,writable:true,configurable:true});
  if(fault){fault=false;return no("WRITE_FAILED")}state=next;return clone(r);
 }
 function put(s,t,item,old,actor,at){s.records[t]=s.records[t].filter(x=>x.id!==item.id).concat(item);s.history.push({type:t,recordId:item.id,before:old?clone(old):null,after:clone(item),actor,at})}
 function save(actor,req){
  if(!exact(req,["type","id","revision","operationId","payload"])||!types.includes(req.type)||req.type==="relation"||req.type==="benefitUse"&&req.id===null||!(req.id===null||typeof req.id==="string")||!Number.isSafeInteger(req.revision)||req.revision<0)return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{
   const t=req.type,old=req.id===null?null:find(s,t,req.id);if(req.id!==null&&!old)return no("NOT_FOUND");if(!old&&req.revision!==0)return no("VALIDATION_ERROR");
   const f=fields(s,t,req.payload,old);if(!f)return no("VALIDATION_ERROR");
   if(old&&old.revision!==req.revision){const c={id:uuid(),type:t,recordId:old.id,current:clone(old),draft:clone(req.payload),actor,at};s.conflicts.push(c);return {ok:false,code:"CONFLICT",data:clone(c)}}
   if(t==="benefitUse"&&old)for(const rel of s.records.relation.filter(r=>!r.deletedAt&&r.kind==="benefit_examination"&&r.from.id===old.id)){
    const e=find(s,"examination",rel.to.id);if(!e||e.date.value!==f.usedDate)return no("LINKED_BENEFIT_MISMATCH");
   }
   if(t==="examination"&&old)for(const rel of s.records.relation.filter(r=>!r.deletedAt&&r.kind==="benefit_examination"&&r.to.id===old.id)){
    const u=find(s,"benefitUse",rel.from.id),m=u&&find(s,"membership",u.membershipId),b=m?.benefits.find(b=>b.id===u.benefitId);
    if(!u||!m||!b||m.catId!==f.catId||m.hospitalId!==f.hospitalId||u.usedDate!==f.date.value||b.examinationTypeId&&b.examinationTypeId!==f.examinationTypeId)return no("LINKED_BENEFIT_MISMATCH");
   }
   const item=record(t,f,old,actor,at);put(s,t,item,old,actor,at);return ok(item);
  });
 }
 function appendConcern(actor,{operationId,id,revision,body,occurredAt}){
  if(!bodyOK(body)||(!bodyText(body).trim()&&!uses(body).length)||!(occurredAt===null||date(occurredAt)))return no("VALIDATION_ERROR");
  return apply(actor,operationId,{id,revision,body,occurredAt},(s,at)=>{
   const old=find(s,"concern",id);if(!old)return no("NOT_FOUND");
   if(old.revision!==revision){const c={id:uuid(),type:"concern",recordId:id,current:clone(old),draft:{body,occurredAt},actor,at};s.conflicts.push(c);return {ok:false,code:"CONFLICT",data:c}}
   const item={...old,revision:old.revision+1,updatedAt:at,updatedBy:actor,entries:[...old.entries,{id:uuid(),body:rich(body),occurredAt,createdAt:at,createdBy:actor,updatedAt:at,updatedBy:actor,attachments:uses(body)}]};
   put(s,"concern",item,old,actor,at);return ok(item);
  });
 }
 function editConcernEntry(actor,req){
  if(!exact(req,["operationId","id","revision","entryId","body","occurredAt"])||typeof req.id!=="string"||typeof req.entryId!=="string"||!Number.isSafeInteger(req.revision)||!bodyOK(req.body)||(!bodyText(req.body).trim()&&!uses(req.body).length)||!(req.occurredAt===null||date(req.occurredAt)))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,{editConcernEntry:req},(s,at)=>{
   const old=find(s,"concern",req.id);if(!old)return no("NOT_FOUND");
   const entry=old.entries.find(x=>x.id===req.entryId);if(!entry)return no("NOT_FOUND");
   if(old.revision!==req.revision){const c={id:uuid(),type:"concern",recordId:old.id,current:clone(old),draft:clone(req),actor,at};s.conflicts.push(c);return {ok:false,code:"CONFLICT",data:clone(c)}}
   const edited={...entry,body:rich(req.body),occurredAt:req.occurredAt,attachments:uses(req.body),updatedAt:at,updatedBy:actor};
   const item={...old,revision:old.revision+1,updatedAt:at,updatedBy:actor,entries:old.entries.map(x=>x.id===entry.id?edited:x)};
   put(s,"concern",item,old,actor,at);return ok(item);
  });
 }
 function useBenefits(actor,{operationId,membershipId,benefitIds,usedDate,memo="",expectedRevision=null}){
  if(!unique(benefitIds)||!benefitIds.length||!date(usedDate)||!str(memo)||expectedRevision!==null&&(!Number.isSafeInteger(expectedRevision)||expectedRevision<1))return no("VALIDATION_ERROR");
  return apply(actor,operationId,{membershipId,benefitIds,usedDate,memo,...(expectedRevision===null?{}:{expectedRevision})},(s,at)=>{
   const m=find(s,"membership",membershipId);if(!m)return no("NOT_FOUND");if(expectedRevision!==null&&m.revision!==expectedRevision)return no("STALE_REVISION");
   if(benefitIds.some(id=>!m.benefits.some(b=>b.id===id)))return no("VALIDATION_ERROR");
   if(benefitIds.some(id=>s.records.benefitUse.filter(u=>!u.deletedAt&&u.membershipId===m.id&&u.benefitId===id).length>=m.benefits.find(b=>b.id===id).allowedCount))return no("BENEFIT_LIMIT");
   const rows=benefitIds.map(benefitId=>record("benefitUse",{membershipId,benefitId,usedDate,memo:rich(memo)},null,actor,at));
   for(const r of rows)put(s,"benefitUse",r,null,actor,at);return ok(rows);
  });
 }
 const relationKinds={appointment_visit:["appointment","visit"],visit_examination:["visit","examination"],visit_concern:["visit","concern"],plan_appointment:["examinationPlan","appointment"],plan_examination:["examinationPlan","examination"],benefit_examination:["benefitUse","examination"]};
 const relationRef=x=>exact(x,["type","id","revision"])&&typeof x.id==="string"&&Number.isSafeInteger(x.revision);
 function link(actor,req){
  if(!exact(req,["operationId","kind","from","to"])||!Object.hasOwn(relationKinds,req.kind)||!relationRef(req.from)||!relationRef(req.to)||relationKinds[req.kind][0]!==req.from.type||relationKinds[req.kind][1]!==req.to.type)return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,{link:req},(s,at)=>{
   const resolve=x=>x.type==="visit"?resolveExternal(x.type,x.id):find(s,x.type,x.id),a=resolve(req.from),b=resolve(req.to);if(!a||!b||a.revision!==req.from.revision||b.revision!==req.to.revision)return no("STALE_REVISION");
   const ids=r=>r.cats?r.cats.map(x=>x.catId):r.catId?[r.catId]:r.scope?.mode==="all"?cats.map(c=>c.id):r.scope?.catIds||[];
   if(req.kind==="benefit_examination"){
    const m=find(s,"membership",a.membershipId),benefit=m?.benefits.find(x=>x.id===a.benefitId);
    if(!m||!benefit)return no("DEPENDENCY_MISSING");
    if(m.catId!==b.catId)return no("CAT_MISMATCH");
    if(m.hospitalId!==b.hospitalId)return no("HOSPITAL_MISMATCH");
    if(benefit.examinationTypeId&&benefit.examinationTypeId!==b.examinationTypeId)return no("EXAMINATION_TYPE_MISMATCH");
    if(a.usedDate!==b.date.value)return no("DATE_MISMATCH");
    if(s.records.relation.some(r=>!r.deletedAt&&r.kind===req.kind&&r.from.id===a.id&&r.to.id!==b.id))return no("UNLINK_FIRST");
   }
   const x=ids(a),y=ids(b);if(x.length&&y.length&&!x.some(id=>y.includes(id)))return no("CAT_MISMATCH");
   if(a.hospitalId&&b.hospitalId&&a.hospitalId!==b.hospitalId)return no("HOSPITAL_MISMATCH");
   if(req.kind==="plan_examination"&&a.examinationTypeId!==b.examinationTypeId)return no("EXAMINATION_TYPE_MISMATCH");
   const existing=s.records.relation.filter(r=>!r.deletedAt&&r.kind===req.kind&&r.from.id===a.id);if(existing.some(r=>r.to.id===b.id))return no("DUPLICATE_RELATION");if((req.kind.startsWith("plan_")||req.kind==="appointment_visit")&&existing.length)return no("UNLINK_FIRST");
   const item=record("relation",{kind:req.kind,from:{type:req.from.type,id:a.id},to:{type:req.to.type,id:b.id}},null,actor,at);put(s,"relation",item,null,actor,at);return ok(item)
  })
 }
 function createFromPlan(actor,req){
  if(!exact(req,["operationId","planId","planRevision","type","payload"])||!["appointment","examination"].includes(req.type)||typeof req.planId!=="string"||!Number.isSafeInteger(req.planRevision))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,{createFromPlan:req},(s,at)=>{
   const plan=find(s,"examinationPlan",req.planId);if(!plan||plan.revision!==req.planRevision)return no("STALE_REVISION");
   const t=req.type,kind=t==="appointment"?"plan_appointment":"plan_examination";
   if(s.records.relation.some(x=>!x.deletedAt&&x.kind===kind&&x.from.id===plan.id))return no("UNLINK_FIRST");
   const f=fields(s,t,req.payload,null);if(!f)return no("VALIDATION_ERROR");
   if(!(t==="appointment"?scopeIds(f.scope).includes(plan.catId):f.catId===plan.catId))return no("CAT_MISMATCH");
   if(plan.hospitalId&&f.hospitalId!==plan.hospitalId)return no("HOSPITAL_MISMATCH");
   if(t==="examination"&&f.examinationTypeId!==plan.examinationTypeId)return no("EXAMINATION_TYPE_MISMATCH");
   const item=record(t,f,null,actor,at),rel=record("relation",{kind,from:{type:"examinationPlan",id:plan.id},to:{type:t,id:item.id}},null,actor,at);
   put(s,t,item,null,actor,at);put(s,"relation",rel,null,actor,at);return ok(item);
  })
 }
 function unlink(actor,req){if(!exact(req,["operationId","id","revision"]))return no("VALIDATION_ERROR");return apply(actor,req.operationId,{unlink:req},(s,at)=>{const r=find(s,"relation",req.id);if(!r||r.revision!==req.revision)return no("STALE_REVISION");const item={...r,revision:r.revision+1,deletedAt:at,deletedBy:actor,updatedAt:at,updatedBy:actor};put(s,"relation",item,r,actor,at);return ok(item)})}
 function trashChange(actor,req,restore=false){
  if(!exact(req,["operationId","type","id","revision"])||!["examination","concern","appointment","examinationPlan","calendarEvent","medicine","benefitUse"].includes(req.type)||typeof req.id!=="string"||!Number.isSafeInteger(req.revision))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,{trash:restore,req},(s,at)=>{
   const r=s.records[req.type].find(x=>x.id===req.id);if(!r||r.revision!==req.revision||!!r.deletedAt!==restore)return no("STALE_REVISION");
   if(s.records.relation.some(x=>!x.deletedAt&&(x.from?.type===req.type&&x.from.id===r.id||x.to?.type===req.type&&x.to.id===r.id)))return no("DEPENDENCY_EXISTS");
   if(restore&&((r.catId&&!knownCat(r.catId))||(r.scope?.catIds||[]).some(id=>!knownCat(id))||(r.hospitalId&&!knownHospital(r.hospitalId))||(r.examinationTypeId&&!find(s,"examinationType",r.examinationTypeId))||(r.purposes||[]).some(x=>!find(s,"appointmentPurpose",x.purposeId))))return no("DEPENDENCY_MISSING");
   if(restore&&req.type==="benefitUse"){const membership=find(s,"membership",r.membershipId),benefit=membership?.benefits.find(b=>b.id===r.benefitId);if(!benefit)return no("DEPENDENCY_MISSING");if(s.records.benefitUse.filter(u=>!u.deletedAt&&u.membershipId===r.membershipId&&u.benefitId===r.benefitId).length>=benefit.allowedCount)return no("BENEFIT_LIMIT")}
   const item={...r,revision:r.revision+1,deletedAt:restore?null:at,deletedBy:restore?null:actor,updatedAt:at,updatedBy:actor};put(s,req.type,item,r,actor,at);return ok(item)
  })
 }
 function moveRecord(actor,req){
  if(!exact(req,["operationId","type","id","revision","direction"])||req.type!=="medicine"||![-1,1].includes(req.direction)||!Number.isSafeInteger(req.revision))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{
   const rows=s.records.medicine.filter(r=>!r.deletedAt).sort((a,b)=>a.rank-b.rank||a.id.localeCompare(b.id)),i=rows.findIndex(r=>r.id===req.id),j=i+req.direction;
   if(i<0)return no("NOT_FOUND");if(rows[i].revision!==req.revision)return no("STALE_REVISION");if(j<0||j>=rows.length)return no("VALIDATION_ERROR");
   [rows[i],rows[j]]=[rows[j],rows[i]];rows.forEach((r,rank)=>{if(r.rank!==rank)put(s,"medicine",{...r,rank,revision:r.revision+1,updatedAt:at,updatedBy:actor},r,actor,at)});return ok({id:req.id});
  })
 }
 function list(t){return clone((state.records[t]||[]).filter(x=>!x.deletedAt))}
 function remaining(id){const m=find(state,"membership",id);if(!m)return [];return m.benefits.map(b=>({...clone(b),usedCount:list("benefitUse").filter(x=>x.membershipId===id&&x.benefitId===b.id).length,remaining:b.allowedCount-list("benefitUse").filter(x=>x.membershipId===id&&x.benefitId===b.id).length}))}
 function calendar(month,selected=[]){
  if(typeof month!=="string"||!date(month+"-01")||!unique(selected)||selected.some(x=>!knownCat(x)))return [];
  const rows=[...list("appointment").map(x=>({id:x.id,type:x.type,date:x.scheduled.date,time:x.scheduled.time,title:x.purposeText||x.purposes.map(p=>p.nameSnapshot).join("・")||x.hospitalNameSnapshot,catIds:scopeIds(x.scope)})),...list("examination").filter(x=>x.date.precision==="day"&&date(x.date.value)).map(x=>({id:x.id,type:x.type,date:x.date.value,time:null,title:x.title||x.typeNameSnapshot,catIds:[x.catId]})),...list("calendarEvent").map(x=>({id:x.id,type:x.type,date:x.eventDate,time:x.time,title:x.title,catIds:scopeIds(x.scope)})),...list("examinationPlan").filter(x=>x.plannedDate.precision==="day").map(x=>({id:x.id,type:x.type,date:x.plannedDate.value,time:null,title:x.title||x.typeNameSnapshot,catIds:[x.catId]})),...list("membership").filter(x=>x.expiryDate?.precision==="day").map(x=>({id:x.id,type:x.type,date:x.expiryDate.value,time:null,title:(x.courseName||"会員")+" 期限",catIds:[x.catId]}))];
  return rows.filter(x=>x.date.startsWith(month)&&(!selected.length||x.catIds.some(id=>selected.includes(id)))).sort((a,b)=>(a.date+(a.time||"")).localeCompare(b.date+(b.time||"")));
 }
 function search(t,q){return list(t).filter(x=>norm(q).trim().split(/\s+/).filter(Boolean).every(w=>norm([x.name,x.title,x.typeNameSnapshot,x.hospitalNameSnapshot,x.purposeText,x.courseName,text(x.body),text(x.memo),...(x.entries||[]).map(e=>text(e.body))].join(" ")).includes(w)))}
 return {mode:"SYNTHETIC_ONLY",save,link,unlink,createFromPlan,trashChange,moveRecord,appendConcern,editConcernEntry,useBenefits,list,remaining,calendar,search,text,statuses,snapshot:()=>clone(state),failNext:()=>{fault=true}};
}
const fixtureCats=[{id:"cat-a",name:"ソラ",color:"#6b8975"},{id:"cat-b",name:"スミ",color:"#8794b2"},{id:"cat-c",name:"ムギ",color:"#ba865c"}];
const fixtureHospitals=[{id:"hospital-a",name:"サンプル動物病院",primaryDoctorName:"サンプル先生"},{id:"hospital-b",name:"架空クリニック",primaryDoctorName:null}];
function seedMedical(api){
 const A="fixture-admin";let n=0;const add=(type,payload)=>{const r=api.save(A,{type,id:null,revision:0,operationId:"seed-"+ ++n,payload});if(!r.ok)throw Error(r.code);return r.data};
 const sc={mode:"selected",catIds:["cat-a"]},pd=(value,precision="day")=>({value,precision,estimated:false});
 const e=add("examinationType",{name:"血液検査",memo:"架空の検査種類"}),p=add("appointmentPurpose",{name:"定期診察",memo:""});add("medicine",{name:"サンプル薬",memo:"薬名マスタのみ"});
 add("examination",{catId:"cat-a",date:"2026-12-01",hospitalId:"hospital-a",examinationTypeId:e.id,title:"定期検査（架空）",body:"結果のメモ（架空）"});
 add("concern",{scope:sc,title:"食事の様子",body:"架空の観察メモ",status:"observing",statusReason:"",lineSent:false});
 add("appointment",{scope:{mode:"selected",catIds:["cat-a","cat-c"]},hospitalId:"hospital-a",date:"2026-12-28",time:"14:05",doctor:{kind:"primary",name:""},purposeIds:[p.id],purposeText:"",body:"架空の予約"});
 add("examinationPlan",{catId:"cat-c",hospitalId:null,examinationTypeId:e.id,plannedDate:pd("2027-01","month"),title:"次回検査",body:""});
 add("membership",{catId:"cat-a",hospitalId:"hospital-a",courseName:"サンプル会員",joinedDate:pd("2026-01-01"),renewalDate:null,expiryDate:pd("2026-12-31"),feeYen:null,membershipNo:"",previousMembershipId:null,benefits:[{id:null,name:"血液検査",examinationTypeId:e.id,allowedCount:2},{id:null,name:"診察特典",examinationTypeId:null,allowedCount:1}],body:""});
 add("calendarEvent",{scope:{mode:"none",catIds:[]},title:"自由予定（架空）",eventDate:"2026-12-25",time:null,body:""});
 return {e,p};
}
export {createMedical,fixtureCats,fixtureHospitals,seedMedical};
