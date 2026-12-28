import {richCodec as defaultRichCodec,createRichCodec} from "./rich.mjs?v=0.1.16";
import {createP03,fixture as seedP03} from "../p03/domain-v012.mjs?v=0.1.21";
import {createMedical,seedMedical} from "../p04/medical.mjs?v=0.1.26";
import {createNotes} from "../p05/notes.mjs?v=0.1.31";
import {createNotifications,calendarIcs} from "../p08/notifications.mjs?v=0.1.27";
function createAppData({createP03,seedP03,createMedical,seedMedical,createNotes,createNotifications,calendarIcs,uuid,now=()=>new Date().toISOString(),initialState=null,actor="fixture-admin",richCodec=defaultRichCodec,recordCounts=null}){
 if(!["fixture-admin","fixture-member"].includes(actor)||!initialState&&actor!=="fixture-admin")throw Error("DISABLED");
 const A=actor,B=A==="fixture-admin"?"fixture-member":"fixture-admin";let seedIds=initialState?[]:["cat-a","cat-b","cat-c","hospital-a","visit-a","visit-b"];const next=()=>seedIds.shift()||uuid();
 let domain=createP03({uuid:next,now,actor:A,richCodec,initialState:initialState?.domain??null}),stagedDomain=null;if(!initialState)seedP03(domain);
 const cats=[],hospitals=[],catIds=[],hospitalIds=[],sharedRefs=[];
 function sync(){cats.splice(0,cats.length,...domain.list("cat"));hospitals.splice(0,hospitals.length,...domain.list("hospital"));catIds.splice(0,catIds.length,...cats.map(x=>x.id));hospitalIds.splice(0,hospitalIds.length,...hospitals.map(x=>x.id))}
 sync();const medical=createMedical({uuid,now,cats,hospitals,richCodec,resolveExternal:(type,id)=>(stagedDomain||domain).list(type).find(r=>r.id===id),initialState:initialState?.medical??null,recordCounts});if(!initialState)seedMedical(medical);
 const notes=createNotes({uuid,now,catIds,hospitalIds,sharedRefs,richCodec,initialState:initialState?.notes??null,recordCounts}),notifications=createNotifications({now:()=>Date.parse(now()),initialState:initialState?.notifications??null});
 const core=["cat","hospital","visit","chartNumber"],med=["benefitUse","examination","concern","appointment","membership","examinationPlan","calendarEvent","medicine","examinationType","appointmentPurpose"],note=["note","folder","tag","template","tagAssignment"],visible=["cat","visit","examination","concern","appointment","membership","examinationPlan","calendarEvent","note","medicine","hospital"];
 function list(t){return core.includes(t)?domain.list(t).sort((a,b)=>t==="cat"?a.rank-b.rank:0):med.includes(t)?medical.list(t).sort((a,b)=>t==="medicine"?a.rank-b.rank||a.id.localeCompare(b.id):0):note.includes(t)?notes.list(A,t).data.sort((a,b)=>a.rank-b.rank||a.id.localeCompare(b.id)):[]}
 function get(t,id){return list(t).find(x=>x.id===id)}
 function syncRefs(){sharedRefs.splice(0,sharedRefs.length,...visible.filter(t=>t!=="note").flatMap(t=>list(t).map(x=>({type:t,id:x.id}))))}
 syncRefs();
 if(!initialState){const add=(t,p)=>save(t,p);
 const f=add("folder",{name:"サンプルフォルダ",parentId:null}).item;
 add("tag",{name:"日常",color:"#6b8975"});
 add("note",{title:"日々の記録（架空）",scope:{mode:"all",catIds:[]},hospitalId:null,folderId:f.id,tagIds:[],body:"自由に記録を残せます。\nこれは架空のサンプルです。"});}
 function save(type,payload,old=null,operationId=uuid()){
 if(old&&["visit","concern","examination","appointment","examinationPlan"].includes(type)){
  const nextIds=type==="visit"?payload.cats?.map(x=>x.catId):["examination","examinationPlan"].includes(type)?[payload.catId]:payload.scope?.mode==="all"?catIds:payload.scope?.catIds;
  if(Array.isArray(nextIds))for(const rel of relations(old)){
   const ref=rel.from.id===old.id?rel.to:rel.from,other=get(ref.type,ref.id);if(!other)continue;
   if(!ids(other).some(id=>nextIds.includes(id)))return {ok:false,code:"LINKED_CAT_MISMATCH"};
   if(payload.hospitalId&&other.hospitalId&&payload.hospitalId!==other.hospitalId)return {ok:false,code:"LINKED_HOSPITAL_MISMATCH"};
   if(rel.kind==="plan_examination"&&payload.examinationTypeId!==other.examinationTypeId)return {ok:false,code:"LINKED_EXAM_MISMATCH"};
  }
 }
 const req={type,id:old?.id??null,revision:old?.revision??0,operationId,payload};
 const r=core.includes(type)?domain.save(req):med.includes(type)?medical.save(A,req):note.includes(type)?notes.save(A,req):{ok:false,code:"NOT_IMPLEMENTED"};
 if(r.ok){sync();syncRefs();return {ok:true,item:r.item??r.data}}return r}
 const names={tagAssignment:"タグ付与",benefitUse:"特典利用記録",cat:"猫",hospital:"病院",chartNumber:"診察券番号",visit:"診察記録",examination:"検査記録",concern:"気になること",appointment:"通院予約",membership:"健康診断・会員",examinationPlan:"検査予定",calendarEvent:"自由予定",note:"自由メモ",medicine:"お薬",folder:"フォルダ",tag:"タグ",template:"テンプレート",examinationType:"検査種類",appointmentPurpose:"予約目的"};
 const ids=r=>r.type==="benefitUse"?[get("membership",r.membershipId)?.catId].filter(Boolean):r.type==="cat"?[r.id]:r.cats?r.cats.map(c=>c.catId):r.catId?[r.catId]:r.scope?.mode==="all"?[...catIds]:r.scope?.catIds??[];
 const date=r=>r.type==="examination"&&r.importSource&&!r.date?.value?"":r.usedDate??r.date?.value??r.scheduled?.date??r.eventDate??(r.type==="examinationPlan"?(r.plannedDate?.value??"") : r.type==="membership"?(r.expiryDate?.value??""):r.updatedAt?.slice(0,10)??"");
 const title=r=>r.type==="benefitUse"?(get("membership",r.membershipId)?.benefits.find(b=>b.id===r.benefitId)?.nameSnapshot||"特典")+"（"+r.usedDate+"）":r.type==="chartNumber"?(get("hospital",r.hospitalId)?.name??"病院")+" / "+r.number:r.type==="visit"?`${date(r)}　${r.hospitalNameSnapshot}`:r.title||r.name||r.courseName||r.purposeText||r.purposes?.map(p=>p.nameSnapshot).join("・")||r.typeNameSnapshot||r.hospitalNameSnapshot||names[r.type];
 const text=r=>typeof r==="string"?r:domain.text(r);
 const body=r=>[text(r.body??r.memo??r.commonBody),...(r.cats??[]).map(c=>text(c.body)),...(r.entries??[]).map(c=>text(c.body))].filter(Boolean).join("\n");
 const attachmentTexts=r=>[...(r.photos||[]),...(r.attachments||[]),...(r.lineAttachments||[]),...(r.commonAttachments||[]),...(r.cats||[]).flatMap(c=>c.attachments||[]),...(r.entries||[]).flatMap(e=>e.attachments||[])].flatMap(a=>[a.displayName,a.description]);
 const normalize=s=>String(s??"").normalize("NFKC").toLowerCase();
 function tagAssignment(r){return r&&r.type!=="note"&&visible.includes(r.type)?notes.tagAssignment(A,{type:r.type,id:r.id}).data:null}
 function recordTags(r){return r.type==="note"?r.tagIds||[]:tagAssignment(r)?.tagIds||[]}
 function setRecordTags(r,tagIds,revision,operationId=uuid()){if(!r||r.type==="note"||!visible.includes(r.type)||!get(r.type,r.id))return {ok:false,code:"VALIDATION_ERROR"};return notes.setRecordTags(A,{operationId,revision,target:{type:r.type,id:r.id},tagIds})}
 // A short-lived lookup index for a query; never cache across a record mutation.
 const queryTerms=q=>normalize(q).trim().split(/\s+/).filter(Boolean);
 function queryIndex(){return {cat:new Map(list("cat").map(r=>[r.id,r.name])),tag:new Map(list("tag").map(r=>[r.id,r.name])),assigned:new Map(list("tagAssignment").map(r=>[r.target.type+"|"+r.target.id,r.tagIds]))}}
 const indexedTags=(r,index)=>!index?recordTags(r):r.type==="note"?r.tagIds||[]:index.assigned.get(r.type+"|"+r.id)||[];
 function matchesIndexed(r,selected,terms,index){
  const catKeys=ids(r);
  if(selected.length&&!catKeys.some(x=>selected.includes(x)))return false;
  // Empty keyword searches do not need to serialize or normalize any body.
  if(!terms.length)return true;
  const name=(type,id)=>index?index[type].get(id):get(type,id)?.name;
  const haystack=normalize([title(r),date(r),body(r),r.breed,r.coat,text(r.medicalHistory),text(r.allergies),r.address,r.hours,r.closedDays,r.statusReason,r.lineSent?"LINE済み":"",...attachmentTexts(r),r.hospitalNameSnapshot,r.typeNameSnapshot,r.doctor?.nameSnapshot,...indexedTags(r,index).map(id=>name("tag",id)),...catKeys.map(id=>name("cat",id))].join(" "));
  return terms.every(w=>haystack.includes(w));
 }
 function matches(r,selected=[],query=""){return matchesIndexed(r,selected,queryTerms(query),null)}
 function filterRecords(records,selected=[],query=""){const terms=queryTerms(query),index=terms.length?queryIndex():null;return records.filter(r=>matchesIndexed(r,selected,terms,index))}
 function medicalList(type,selected=[],query="",filters={}){if(!["visit","examination"].includes(type))return [];const {from="",to="",hospitalId="",examTypeId=""}=filters;const terms=queryTerms(query),index=terms.length?queryIndex():null;return list(type).filter(r=>matchesIndexed(r,selected,terms,index)&&(!from||(date(r)||r.importPeriod?.end||"")>=from)&&(!to||!!(date(r)||r.importPeriod?.start)&&(date(r)||r.importPeriod.start)<=to)&&(!hospitalId||r.hospitalId===hospitalId)&&(!examTypeId||type==="examination"&&r.examinationTypeId===examTypeId)).sort((a,b)=>date(b).localeCompare(date(a))||b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id))}
 function search(selected=[],q="",filters={}){const {hospitalId="",from="",to="",type="",tagIds=[]}=filters;const terms=queryTerms(q),index=terms.length||tagIds.length?queryIndex():null;return visible.filter(t=>!type||type===t).flatMap(t=>list(t)).filter(r=>{const d=date(r),lo=d.length===4?d+"-01-01":d.length===7?d+"-01":d,hi=d.length===4?d+"-12-31":d.length===7?d+"-31":d;const range=r.type==="examination"&&!d?r.importPeriod:null;return (!hospitalId||r.hospitalId===hospitalId||r.type==="hospital"&&r.id===hospitalId)&&(!from||(hi||range?.end)&&(hi||range.end)>=from)&&(!to||(lo||range?.start)&&(lo||range.start)<=to)&&(!tagIds.length||tagIds.every(id=>indexedTags(r,index).includes(id)))&&matchesIndexed(r,selected,terms,index)}).sort((a,b)=>date(b).localeCompare(date(a)))}
 function rememberSearch(q,operationId=uuid(),expectedRevision=settings().revision){if(!q.trim())return {ok:true};return notes.rememberSearch(A,{operationId,revision:expectedRevision,keywords:q})}
 function saveSearch(name,q,selected,filters){if(filters.type&&!visible.includes(filters.type))return {ok:false,code:"VALIDATION_ERROR"};return updateSettings({savedSearches:[...settings().savedSearches,{id:uuid(),name:name.trim(),keywords:q,catIds:selected,filters}]})}
 function removeSearch(id){return updateSettings({savedSearches:settings().savedSearches.filter(x=>x.id!==id)})}
 function removeTemplate(r,operationId=uuid()){if(!r||r.type!=="template")return {ok:false,code:"NOT_FOUND"};return notes.removeTemplate(A,{id:r.id,revision:r.revision,operationId})}
 function moveRecord(r,direction,operationId=uuid()){if(!r)return {ok:false,code:"NOT_FOUND"};return (r.type==="medicine"?medical:notes).moveRecord(A,{type:r.type,id:r.id,revision:r.revision,direction,operationId})}
 function removeTag(r,operationId=uuid()){if(!r||r.type!=="tag"||tagImpact(r.id).blocked)return {ok:false,code:"DEPENDENCY_EXISTS"};return notes.removeTag(A,{id:r.id,revision:r.revision,operationId})}
 function moveFavorite(r,direction,operationId=uuid(),expectedRevision=settings().revision){return notes.moveFavorite(A,{operationId,revision:expectedRevision,target:{type:r.type,id:r.id},direction})}
 function duplicateNote(r,operationId=uuid()){if(!r||r.type!=="note")return {ok:false,code:"NOT_FOUND"};const z=notes.duplicate(A,{operationId,id:r.id,revision:r.revision});if(z.ok){syncRefs();return {ok:true,item:z.data}}return z}
 function folderName(id){const seen=new Set(),names=[];while(id&&!seen.has(id)){seen.add(id);const f=get("folder",id);if(!f)break;names.unshift(f.name);id=f.parentId}return names.join(" / ")}
 function noteQuery(params={}){const z=notes.query(A,{...params,keywords:""});return z.ok?{...z,data:filterRecords(z.data,[],params.keywords||"")}:z}
 function anniversaries(month,selected=[]){
  if(!/^\d{4}-\d{2}$/.test(month)||!Number.isFinite(Date.parse(month+"-01T00:00:00Z")))return [];
  const year=month.slice(0,4),out=[];for(const c of list("cat").filter(c=>!selected.length||selected.includes(c.id)))for(const [key,label] of [["birth","誕生日"],["arrival","お迎え記念日"],["death","命日"]]){
   const p=c[key];if(p?.precision!=="day"||!p.value||p.value.slice(0,4)>year)continue;
   const d=year+p.value.slice(4),time=Date.parse(d+"T00:00:00Z");if(!d.startsWith(month)||!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==d)continue;
   out.push({id:c.id,type:"cat",kind:"anniversary",date:d,time:null,title:c.name+"の"+label+(p.estimated?"（推定）":""),catIds:[c.id],occurrenceKey:key})
  }return out
 }
 function calendar(month,selected=[],kinds=[]){
  const events=[...medical.calendar(month,selected).map(e=>{const r=get(e.type,e.id),status=e.type==="examinationPlan"?planStatus(r):e.type==="appointment"&&relations(r).some(x=>x.kind==="appointment_visit")?"診察記録あり":"";return {...e,kind:e.type,status}}),...list("visit").filter(r=>date(r).startsWith(month)&&matches(r,selected)).map(r=>({id:r.id,type:"visit",kind:"visit",date:date(r),time:null,title:"診察",catIds:ids(r)})),...anniversaries(month,selected)];
  return events.filter(e=>!kinds.length||kinds.includes(e.kind)).sort((a,b)=>(a.date+(a.time||"")).localeCompare(b.date+(b.time||""))||a.title.localeCompare(b.title))
 }
 function calendarPartial(month,selected=[],kinds=[]){return [...list("examinationPlan").filter(r=>r.plannedDate?.precision==="month"&&r.plannedDate.value===month&&matches(r,selected)&&(!kinds.length||kinds.includes("examinationPlan"))),...list("membership").filter(r=>r.expiryDate?.precision==="month"&&r.expiryDate.value===month&&matches(r,selected)&&(!kinds.length||kinds.includes("membership")))]}

 const trashTypes=["visit","examination","concern","appointment","examinationPlan","calendarEvent","note","chartNumber","medicine","benefitUse"];
 function archiveHistory(){const snapshots=[domain.snapshot(),medical.snapshot(),notes.snapshot()];return {history:snapshots.flatMap(s=>s.history||[]),conflicts:snapshots.flatMap(s=>s.conflicts||[]).map(c=>({...c,recordId:c.recordId??c.current?.id??null}))}}
 function catMaterials(id){const out=[];for(const r of search([id]).filter(x=>x.type!=="cat")){const groups=r.type==="visit"?[...(r.commonAttachments||[]),...(r.cats||[]).filter(c=>c.catId===id).flatMap(c=>c.attachments||[])]:[...(r.attachments||[]),...(r.lineAttachments||[]),...(r.entries||[]).flatMap(e=>e.attachments||[])];for(const a of groups)out.push({record:r,attachment:a})}return out}
 function allRecords(){return [...Object.values(domain.snapshot().shards).flat(),...Object.values(medical.snapshot().records).flat(),...Object.values(notes.snapshot().records).flat()]}
 function trash(){return allRecords().filter(r=>trashTypes.includes(r.type)&&r.deletedAt)}
 function trashChange(r,restore=false,operationId=uuid()){
  if(!r||!trashTypes.includes(r.type))return {ok:false,code:"NOT_IMPLEMENTED"};if(!restore&&relations(r).length)return {ok:false,code:"DEPENDENCY_EXISTS"};
  const q={id:r.id,revision:r.revision,operationId};
  const z=["visit","chartNumber"].includes(r.type)?domain.trashChange(q,restore,r.type):r.type==="note"?notes.trashChange(A,q,restore):medical.trashChange(A,{...q,type:r.type},restore);if(z.ok)syncRefs();return z
 }
 function partialPlans(month,selected=[]){return list("examinationPlan").filter(r=>r.plannedDate?.precision==="month"&&r.plannedDate.value===month&&matches(r,selected))}
 function exportCalendar(r,duration=60){if(!r||!["appointment","calendarEvent","examinationPlan"].includes(r.type))return {ok:false,code:"INVALID_EVENT"};const day=date(r);if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day+"T00:00:00Z")))return {ok:false,code:"DATE_REQUIRED"};const clock=r.scheduled?.time??r.time??null;let start=day,end=new Date(Date.parse(day+"T00:00:00Z")+86400000).toISOString().slice(0,10);
 if(clock){if(!Number.isInteger(duration)||duration<1||duration>1440)return {ok:false,code:"INVALID_DURATION"};start=day+"T"+clock+":00+09:00";if(!Number.isFinite(Date.parse(start)))return {ok:false,code:"INVALID_DATE"};end=new Date(Date.parse(start)+duration*60000).toISOString().replace(/\.\d{3}Z$/,"Z")}
 return calendarIcs({id:r.type+"-"+r.id,title:"にゃんまね（架空） "+title(r),start,end,allDay:!clock,stamp:now().replace(/\.\d{3}Z$/,"Z")})}
 function notificationPreview({daily=false,includeNextDue=false}={}){
 const t=Date.parse(now()),due=[],dayTime=d=>Date.parse(d+"T09:00:00+09:00");
 const add=(kind,r,at,key)=>{if(!Number.isFinite(at)||at<t-86400000)return;const safe=String(key).replace(/[^A-Za-z0-9_-]/g,"-");if(safe.length>100)return;due.push({kind,occurrenceId:safe,at,recipients:[A,B],target:{type:r.type,id:r.id}})};
 for(const r of list("appointment").filter(r=>!relations(r).some(x=>x.kind==="appointment_visit")))add("appointment",r,Date.parse(r.scheduled.date+"T"+r.scheduled.time+":00+09:00"),r.id+"-"+r.scheduled.date+"-"+r.scheduled.time);
 for(const r of list("examinationPlan"))if(r.plannedDate?.precision==="day"&&planStatus(r)!=="実施済み")add("examination_plan",r,dayTime(r.plannedDate.value),r.id+"-"+r.plannedDate.value);
 for(const r of list("membership"))if(r.expiryDate?.precision==="day"){const at=dayTime(r.expiryDate.value);add("membership_expiry",r,at,r.id+"-"+r.expiryDate.value);if(medical.remaining(r.id).some(b=>b.remaining>0))add("unused_benefit",r,at,r.id+"-"+r.expiryDate.value)}
 const localYear=Number(new Date(t+9*3600000).toISOString().slice(0,4));for(const y of [localYear,localYear+1])for(let m=1;m<=12;m++)for(const e of anniversaries(y+"-"+String(m).padStart(2,"0")))add("anniversary",get("cat",e.id),dayTime(e.date),e.id+"-"+e.occurrenceKey+"-"+e.date);
 return notifications.generate(due,{daily,includeNextDue})}
 function catAppearance(r,fields,operationId=uuid()){if(!r||r.type!=="cat")return {ok:false,code:"INVALID_CAT"};const z=domain.catAppearance({id:r.id,revision:r.revision,operationId,...fields});if(z.ok){sync();syncRefs()}return z}
 const relationKinds={appointment_visit:["appointment","visit"],visit_examination:["visit","examination"],visit_concern:["visit","concern"],plan_appointment:["examinationPlan","appointment"],plan_examination:["examinationPlan","examination"],benefit_examination:["benefitUse","examination"]};
 function relations(r){return medical.list("relation").filter(x=>(x.from.type===r.type&&x.from.id===r.id)||(x.to.type===r.type&&x.to.id===r.id))}
 function compatible(r,other,kind){if(!r||!other)return false;const pair=relationKinds[kind],a=r.type===pair?.[0]?r:other,b=a===r?other:r;if(a.type!==pair?.[0]||b.type!==pair?.[1])return false;
  if(kind==="benefit_examination"){const m=get("membership",a.membershipId),benefit=m?.benefits.find(x=>x.id===a.benefitId);return !!m&&!!benefit&&m.catId===b.catId&&m.hospitalId===b.hospitalId&&a.usedDate===b.date.value&&(!benefit.examinationTypeId||benefit.examinationTypeId===b.examinationTypeId)}
  return ids(a).some(id=>ids(b).includes(id))&&(!a.hospitalId||!b.hospitalId||a.hospitalId===b.hospitalId)&&(kind!=="plan_examination"||a.examinationTypeId===b.examinationTypeId)}
 function planStatus(r){const links=relations(r);return links.some(x=>x.kind==="plan_examination")?"実施済み":links.some(x=>x.kind==="plan_appointment")?"予約登録済み":"未実施"}
 function createFromPlan(planId,planRevision,type,payload,operationId=uuid()){const z=medical.createFromPlan(A,{operationId,planId,planRevision,type,payload});if(z.ok){syncRefs();return {ok:true,item:z.data}}return z}
 function visitFromAppointment(sourceId,sourceRevision,payload,operationId=uuid()){
  const a=get("appointment",sourceId);if(!a||a.revision!==sourceRevision)return {ok:false,code:"STALE_REVISION"};
  if(typeof operationId!=="string"||!/^[A-Za-z0-9_-]{1,90}$/.test(operationId))return {ok:false,code:"VALIDATION_ERROR"};
  if(!payload||payload.hospitalId!==a.hospitalId||!Array.isArray(payload.cats)||!payload.cats.some(c=>ids(a).includes(c.catId)))return {ok:false,code:"APPOINTMENT_MISMATCH"};
  if(Object.hasOwn(payload,"primaryDoctorSnapshot"))return {ok:false,code:"VALIDATION_ERROR"};
  const p={...payload};if(p.doctorKind==="primary"&&a.doctor?.kind==="primary"&&a.doctor.nameSnapshot)p.primaryDoctorSnapshot=a.doctor.nameSnapshot;
  const stage=createP03({uuid:next,now,actor:A,richCodec,initialState:domain.snapshot()}),z=stage.save({type:"visit",id:null,revision:0,operationId,payload:p});
  if(!z.ok)return z;
  const existing=relations(a).filter(x=>x.kind==="appointment_visit");
  if(existing.some(x=>x.to.id===z.item.id))return {ok:true,item:get("visit",z.item.id)};
  if(existing.length)return {ok:false,code:"APPOINTMENT_ALREADY_LINKED"};
  stagedDomain=stage;
  try{const l=medical.link(A,{operationId:operationId+"-link",kind:"appointment_visit",from:{type:"appointment",id:a.id,revision:a.revision},to:{type:"visit",id:z.item.id,revision:z.item.revision}});if(!l.ok)return l;domain=stage;sync();syncRefs();return {ok:true,item:z.item}}finally{stagedDomain=null}
 }
 function link(r,other,kind,operationId=uuid()){const pair=relationKinds[kind];if(!r||!other||!pair)return {ok:false,code:"VALIDATION_ERROR"};const [a,b]=r.type===pair[0]?[r,other]:[other,r],ref=x=>({type:x.type,id:x.id,revision:x.revision});return medical.link(A,{operationId,kind,from:ref(a),to:ref(b)})}
 function concernParts(visit,concernId){
  if(!visit||visit.type!=="visit"||!relations(visit).some(x=>x.kind==="visit_concern"&&x.to.id===concernId))return [];
  const c=get("concern",concernId);if(!c||!ids(visit).some(id=>ids(c).includes(id)))return [];
  return [{id:"main",label:"元の記録",text:[c.title,text(c.body)].filter(Boolean).join("\n")},...(c.entries||[]).map(e=>({id:e.id,label:e.occurredAt||"日付未指定",text:text(e.body)}))].filter(x=>x.text.trim());
 }
 function concernExcerpt(visit,concernId,partId){const c=get("concern",concernId),p=concernParts(visit,concernId).find(x=>x.id===partId);return p?{ok:true,data:"【気になること："+c.title+" / "+p.label+"】\n"+p.text}:{ok:false,code:"NOT_FOUND"}}
 function unlink(r,operationId=uuid()){return medical.unlink(A,{operationId,id:r.id,revision:r.revision})}
 function historyFor(type,id){const snapshot=core.includes(type)?domain.snapshot():med.includes(type)?medical.snapshot():note.includes(type)?notes.snapshot():null;return (snapshot?.history||[]).filter(h=>h.type===type&&h.recordId===id).reverse()}
 function folderImpact(id){const r=allRecords();return {notes:r.filter(x=>x.type==="note"&&!x.deletedAt&&x.folderId===id).length,children:r.filter(x=>x.type==="folder"&&!x.deletedAt&&x.parentId===id).length,blocked:r.some(x=>x.type==="note"&&x.deletedAt&&x.folderId===id)}}
 function tagImpact(id){const r=allRecords(),assignments=r.filter(x=>x.type==="tagAssignment"&&x.tagIds.includes(id)),notes=r.filter(x=>x.type==="note"&&!x.deletedAt&&x.tagIds.includes(id)).length;return {notes,records:notes+assignments.filter(x=>get(x.target.type,x.target.id)).length,blocked:r.some(x=>x.type==="note"&&x.deletedAt&&x.tagIds.includes(id))||assignments.some(x=>!get(x.target.type,x.target.id))}}
 function removeFolder(r,operationId=uuid()){if(!r||r.type!=="folder"||folderImpact(r.id).blocked)return {ok:false,code:"DEPENDENCY_EXISTS"};return notes.removeFolder(A,{id:r.id,revision:r.revision,operationId})}
 function mergeTags(from,to,operationId=uuid()){if(!from||!to||from.type!=="tag"||to.type!=="tag"||tagImpact(from.id).blocked)return {ok:false,code:"DEPENDENCY_EXISTS"};return notes.mergeTags(A,{sourceId:from.id,targetId:to.id,sourceRevision:from.revision,targetRevision:to.revision,operationId})}
 function settings(){return notes.settings(A).data}
 function publicProfile(id){return [A,B].includes(id)?notes.settings(id).data.userProfile??null:null}
 function setMark(r,kind,enabled,revision,operationId=uuid()){return notes.mark(A,{operationId,revision,kind,target:{type:r.type,id:r.id},enabled})}
 function mark(r,kind){const s=settings(),enabled=kind==="pin"?!s.notePins.some(x=>x.noteId===r.id):!s.favorites.some(x=>x.target.type===r.type&&x.target.id===r.id);return notes.mark(A,{operationId:uuid(),revision:s.revision,kind,target:{type:r.type,id:r.id},enabled})}
 function updateSettings(patch,revision=settings().revision,operationId=uuid()){return notes.changeSettings(A,{operationId,revision,patch})}
 if(!initialState)notifications.generate([{kind:"other_update",occurrenceId:"fixture-update",at:Date.parse(now()),recipients:[A,B],actor:B,target:{type:"note",id:list("note")[0].id}}]);
 function snapshot(){return {schemaVersion:2,mode:"SYNTHETIC_ONLY",domain:domain.snapshot(),medical:medical.snapshot(),notes:notes.snapshot(),notifications:notifications.snapshot()}}
 return {mode:"SYNTHETIC_ONLY",snapshot,list,get,save,recordTags,tagAssignment,setRecordTags,catAppearance,relationKinds,relations,link,unlink,compatible,planStatus,createFromPlan,visitFromAppointment,concernParts,concernExcerpt,historyFor,folderImpact,tagImpact,removeFolder,mergeTags,partialPlans,exportCalendar,notificationPreview,allRecords,catMaterials,archiveHistory,trash,trashTypes,trashChange,remaining:id=>medical.remaining(id),benefitUses:id=>medical.list("benefitUse").filter(x=>x.membershipId===id),appendConcern:(r,body,occurredAt,operationId)=>medical.appendConcern(A,{id:r.id,revision:r.revision,body,occurredAt,operationId}),editConcernEntry:(r,entryId,body,occurredAt,operationId)=>medical.editConcernEntry(A,{id:r.id,revision:r.revision,entryId,body,occurredAt,operationId}),useBenefits:(r,benefitIds,usedDate,memo,operationId,expectedRevision=null)=>medical.useBenefits(A,{membershipId:r.id,benefitIds,usedDate,memo,operationId,expectedRevision}),names,visible,ids,date,title,text,body,matches,filterRecords,medicalList,search,calendar,calendarPartial,settings,publicProfile,mark,setMark,updateSettings,latest:id=>domain.latest(id),notifications,actor:A,otherActor:B,noteQuery,rememberSearch,saveSearch,removeSearch,moveFavorite,moveRecord,removeTag,removeTemplate,duplicateNote,folderName};
}
export function createDemoData({uuid=()=>crypto.randomUUID(),now,initialState=null,actor="fixture-admin",mediaLookup=null,recordCounts=null}={}){if(initialState&&(initialState.schemaVersion!==2||initialState.mode!=="SYNTHETIC_ONLY"))throw Error("SCHEMA_MISMATCH");return createAppData({createP03,seedP03,createMedical,seedMedical,createNotes,createNotifications,calendarIcs,uuid,now,initialState,actor,recordCounts,richCodec:mediaLookup?createRichCodec(mediaLookup):defaultRichCodec})}
