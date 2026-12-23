// P03a synthetic-only model. No network, Drive, browser storage or production fallback.
function createP03({now=()=>new Date().toISOString(),uuid=()=>crypto.randomUUID(),actor="fixture-admin",initialState=null,richCodec=null}={}){
 const clone=x=>JSON.parse(JSON.stringify(x)),types=["cat","hospital","visit","chartNumber"];
 const date=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
 const partial=p=>{if(p===null)return true;if(!p||typeof p.estimated!=="boolean")return false;return p.precision==="unknown"?p.value===null:p.precision==="day"?date(p.value):p.precision==="month"?typeof p.value==="string"&&date(p.value+"-01"):p.precision==="year"?typeof p.value==="string"&&/^\d{4}$/.test(p.value)&&p.value!=="0000":false};
 const plain=o=>o&&typeof o==="object"&&!Array.isArray(o);
 const exact=(o,keys)=>plain(o)&&Object.keys(o).every(k=>keys.includes(k))&&keys.every(k=>Object.hasOwn(o,k));
 const sourceDate=x=>x===null||typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
 const sourceOK=x=>exact(x,["path","sourceHash","start","end","originalTitle","createdAt","updatedAt","fileModifiedAt"])&&(typeof x.path==="string"&&x.path.length<=1024)&&!!x.path&&!/[\u0000-\u001f\u007f\\:%?#]/.test(x.path)&&x.path.split("/").every(p=>p&&p!=="."&&p!=="..")&&x.path.toLowerCase().endsWith(".md")&&typeof x.sourceHash==="string"&&/^[a-f0-9]{64}$/.test(x.sourceHash)&&Number.isSafeInteger(x.start)&&x.start>=0&&Number.isSafeInteger(x.end)&&x.end>=x.start&&(typeof x.originalTitle==="string"&&x.originalTitle.length<=1024)&&!!x.originalTitle&&!/[\u0000-\u001f\u007f]/.test(x.originalTitle)&&sourceDate(x.createdAt)&&sourceDate(x.updatedAt)&&sourceDate(x.fileModifiedAt)&&(x.createdAt===null||x.updatedAt===null||x.createdAt<=x.updatedAt);
 const name=v=>typeof v==="string"&&v.trim().length>0&&v.length<=200;
 const memo=v=>typeof v==="string"&&v.length<=50000;
 const richInput=v=>!!richCodec&&richCodec.validate(v);
 const bodyOK=v=>typeof v==="string"&&v.length<=50000||richInput(v);
 const bodyText=v=>typeof v==="string"?v:richCodec?.plain(v.value)??"";
 const uses=v=>richInput(v)?clone(v.attachments):[];
 const rich=s=>richInput(s)?clone(s.value):({editorSchemaVersion:1,doc:{type:"doc",content:s.split("\n").map(t=>({type:"paragraph",content:t?[{type:"text",text:t}]:[] }))}});
 const text=r=>r?.doc&&richCodec?richCodec.plain(r):r?.doc?.content?.map(p=>(p.content||[]).map(x=>x.text||"").join("")).join("\n")||"";
 const norm=s=>String(s??"").normalize("NFKC").toLowerCase();
 const alive=r=>!r.deletedAt;
 let state=initialState?clone(initialState):{generation:0,shards:{cat:[],hospital:[],visit:[],chartNumber:[]},history:[],conflicts:[],operations:{}},fault=false;
 if(!Array.isArray(state.shards.chartNumber))state.shards.chartNumber=[];
 const get=(s,type,id)=>s.shards[type]?.find(r=>r.id===id);
 const active=(s,type,id)=>{const r=get(s,type,id);return r&&alive(r)?r:null};
 const fail=code=>({ok:false,code});
 function validate(s,type,p,old){
  if(type==="cat"){
   const base=["name","birth","arrival","death","memo"],optional=["sex","breed","coat","neutered","microchip","medicalHistory","allergies","photos","representativeUseId","photoFraming"];if(!plain(p)||Object.keys(p).some(k=>!base.includes(k)&&!optional.includes(k))||base.some(k=>!Object.hasOwn(p,k))||!name(p.name)||![p.birth,p.arrival,p.death].every(partial)||!memo(p.memo))return null;
   const extra={};for(const k of optional.filter(k=>!["photos","representativeUseId","photoFraming"].includes(k))){if(!Object.hasOwn(p,k)){if(old&&Object.hasOwn(old,k))extra[k]=clone(old[k]);continue}const v=p[k];if(k==="sex"){if(!["male","female","unknown"].includes(v))return null;extra[k]=v}else if(k==="neutered"){if(v!==null&&typeof v!=="boolean")return null;extra[k]=v}else if(k==="medicalHistory"||k==="allergies"){if(!memo(v))return null;extra[k]=rich(v)}else{if(typeof v!=="string"||v.length>200)return null;extra[k]=v.trim()}}const photos=Object.hasOwn(p,"photos")?p.photos:old?.photos||[],representativeUseId=Object.hasOwn(p,"representativeUseId")?p.representativeUseId:old?.representativeUseId??photos?.[0]?.id??null,photoFraming=Object.hasOwn(p,"photoFraming")?p.photoFraming:old?.photoFraming||{mode:"cover",position:"center"};
   if(!Array.isArray(photos)||photos.length&&(!richCodec?.isImage||!photos.every(a=>a?.placement==="standalone"&&richCodec.isImage(a.attachmentId))||!richCodec.validate({value:rich(""),attachments:photos}))||!(photos.length?photos.some(a=>a.id===representativeUseId):representativeUseId===null)||!exact(photoFraming,["mode","position"])||!["cover","contain"].includes(photoFraming.mode)||!["center","top","bottom","left","right"].includes(photoFraming.position))return null;
   return {...p,...extra,name:p.name.trim(),memo:rich(p.memo),color:old?.color||["#6b8975","#ba865c","#8794b2"][s.shards.cat.length%3],rank:old?.rank??s.shards.cat.length,photos:clone(photos),representativeUseId,photoFraming:clone(photoFraming),photoShape:old?.photoShape||"rounded"};
  }
  if(type==="hospital"){
   const base=["name","isPrimary","primaryDoctorName","memo"],optional=["address","phone","officialUrl","reservationUrl","hours","closedDays","reservationInstructions"];if(!plain(p)||Object.keys(p).some(k=>!base.includes(k)&&!optional.includes(k))||base.some(k=>!Object.hasOwn(p,k))||!name(p.name)||typeof p.isPrimary!=="boolean"||typeof p.primaryDoctorName!=="string"||p.primaryDoctorName.length>200||!bodyOK(p.memo)||typeof p.memo==="string"&&(old?.attachments||[]).some(a=>a.placement==="inline"))return null;
   const extra={};for(const k of optional){if(!Object.hasOwn(p,k)){if(old&&Object.hasOwn(old,k))extra[k]=clone(old[k]);continue}const v=p[k];if(k==="reservationInstructions"){if(!memo(v))return null;extra[k]=rich(v);continue}if(typeof v!=="string"||v.length>1000)return null;const t=v.trim();if(["officialUrl","reservationUrl"].includes(k)&&t&&!/^https:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::443)?(?:\/[a-z0-9._~!$&'()*+,;=:@%/-]*)?$/i.test(t))return null;if(k==="phone"&&t&&!/^[0-9+() -]{3,40}$/.test(t))return null;extra[k]=t}
   return {...p,...extra,name:p.name.trim(),primaryDoctorName:p.primaryDoctorName.trim()||null,memo:rich(p.memo),attachments:typeof p.memo==="string"?clone(old?.attachments||[]):uses(p.memo)};
  }
  if(type==="chartNumber"){
   if(!exact(p,["catId","hospitalId","number"])||!active(s,"cat",p.catId)||!active(s,"hospital",p.hospitalId)||typeof p.number!=="string"||!p.number.trim()||p.number.length>200||/[\x00-\x1f\x7f]/.test(p.number)||old&&(old.catId!==p.catId||old.hospitalId!==p.hospitalId)||s.shards.chartNumber.some(x=>alive(x)&&x.id!==old?.id&&x.catId===p.catId&&x.hospitalId===p.hospitalId))return null;
   return {catId:p.catId,hospitalId:p.hospitalId,number:p.number.trim()};
  }
  if(type==="visit"){
   const source=old?.importSource??p?.importSource,keys=["date","hospitalId","doctorKind","doctorName","cats","commonBody",...(Object.hasOwn(p??{},"primaryDoctorSnapshot")?["primaryDoctorSnapshot"]:[]),...(Object.hasOwn(p??{},"importSource")?["importSource"]:[])];
   if(!exact(p,keys)||Object.hasOwn(p,"importSource")&&(!!old||!sourceOK(p.importSource))||(Object.hasOwn(p,"primaryDoctorSnapshot")&&(p.doctorKind!=="primary"||!name(p.primaryDoctorSnapshot)))||!date(p.date)||!["primary","other","none"].includes(p.doctorKind)||typeof p.doctorName!=="string"||p.doctorName.length>200||!bodyOK(p.commonBody)||!Array.isArray(p.cats)||p.cats.length===0||new Set(p.cats.map(c=>c?.catId)).size!==p.cats.length)return null;
   const h=active(s,"hospital",p.hospitalId);if(!h&&!(source&&p.hospitalId===null)||!h&&p.doctorKind==="primary")return null;
   if(p.cats.some(c=>!(exact(c,["catId","weightGrams","body"])||exact(c,["catId","weightGrams","body","regularCheck"]))||Object.hasOwn(c,"regularCheck")&&![null,"爪切り","肛門腺絞り","耳掃除","歯磨き"].includes(c.regularCheck)||!active(s,"cat",c.catId)||!(c.weightGrams===null||Number.isSafeInteger(c.weightGrams)&&c.weightGrams>0)||!bodyOK(c.body)))return null;
   const doctor=p.doctorKind==="none"?null:{kind:p.doctorKind,nameSnapshot:p.doctorKind==="primary"?(old?.hospitalId===h.id&&old?.doctor?.kind==="primary"?old.doctor.nameSnapshot:p.primaryDoctorSnapshot??h.primaryDoctorName):(p.doctorName.trim()||null)};
   if(p.doctorKind==="primary"&&!doctor.nameSnapshot)return null;
   return {date:{value:p.date,precision:"day",estimated:false},hospitalId:h?.id??null,hospitalNameSnapshot:h?(old?.hospitalId===h.id?old.hospitalNameSnapshot:h.name):"病院未特定",...(source?{importSource:clone(source)}:{}),doctor,cats:p.cats.map(c=>({...c,regularCheck:Object.hasOwn(c,"regularCheck")?c.regularCheck:old?.cats?.find(x=>x.catId===c.catId)?.regularCheck??null,body:rich(c.body),attachments:uses(c.body)})),commonBody:rich(p.commonBody),commonAttachments:uses(p.commonBody)};
  }
  return null;
 }
 function save(req){
  if(!exact(req,["operationId","type","id","revision","payload"])||!types.includes(req.type)||typeof req.operationId!=="string"||!/^[a-zA-Z0-9_-]{1,100}$/.test(req.operationId)||!(req.id===null||typeof req.id==="string")||!Number.isSafeInteger(req.revision)||req.revision<0)return fail("VALIDATION_ERROR");
  const signature=JSON.stringify({actor,req}),prior=Object.hasOwn(state.operations,req.operationId)?state.operations[req.operationId]:null;
  if(Object.hasOwn(state.operations,req.operationId))return prior.signature===signature?clone(prior.result):fail("OPERATION_MISMATCH");
  const next=clone(state),old=req.id===null?null:get(next,req.type,req.id);
  if(req.id!==null&&(!old||!alive(old)))return fail("NOT_FOUND");
  if(req.id===null&&req.revision!==0)return fail("VALIDATION_ERROR");
  const fields=validate(next,req.type,req.payload,old);if(!fields)return fail("VALIDATION_ERROR");
  const time=now();let result;
  if(old&&old.revision!==req.revision){
   const conflict={id:uuid(),type:req.type,recordId:old.id,baseRevision:req.revision,current:clone(old),draft:clone(req.payload),createdAt:time,createdBy:actor};
   next.conflicts.push(conflict);result={ok:false,code:"CONFLICT",conflict};
  }else{
   const item={...fields,id:old?.id||uuid(),type:req.type,schemaVersion:1,revision:(old?.revision||0)+1,createdAt:old?.createdAt||time,createdBy:old?.createdBy||actor,updatedAt:time,updatedBy:actor,deletedAt:null,deletedBy:null,tagIds:old?.tagIds||[]};
   if(old)next.history.push({recordId:old.id,type:req.type,before:clone(old),after:clone(item),at:time,actor});
   next.shards[req.type]=next.shards[req.type].filter(r=>r.id!==item.id).concat(item);
   if(req.type==="hospital"&&item.isPrimary)next.shards.hospital=next.shards.hospital.map(r=>{if(r.id===item.id||!r.isPrimary||!alive(r))return r;const changed={...r,isPrimary:false,revision:r.revision+1,updatedAt:time,updatedBy:actor};next.history.push({recordId:r.id,type:"hospital",before:clone(r),after:clone(changed),at:time,actor});return changed});
   result={ok:true,code:"OK",item};
  }
  next.generation++;Object.defineProperty(next.operations,req.operationId,{value:{signature,result},enumerable:true,writable:true,configurable:true});
  if(fault){fault=false;return fail("SIMULATED_WRITE_FAILURE")}
  state=next;return clone(result);
 }
 function catAppearance(req){
  if(!exact(req,["operationId","id","revision","color","photoShape","rank"])||typeof req.operationId!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(req.operationId)||!["#6b8975","#ba865c","#8794b2","#b66d79","#977eb4","#498e99","#b49a43","#6b6b6b"].includes(req.color)||!["round","square","rounded"].includes(req.photoShape)||!Number.isSafeInteger(req.rank)||req.rank<0)return fail("VALIDATION_ERROR");
  const signature=JSON.stringify({actor,appearance:req}),prior=Object.hasOwn(state.operations,req.operationId)?state.operations[req.operationId]:null;
  if(prior)return prior.signature===signature?clone(prior.result):fail("OPERATION_MISMATCH");
  const next=clone(state),old=active(next,"cat",req.id),peer=next.shards.cat.find(r=>alive(r)&&r.rank===req.rank);
  if(!old||old.revision!==req.revision||!peer)return fail("STALE_REVISION");
  const at=now(),change=(r,fields)=>{const item={...r,...fields,revision:r.revision+1,updatedAt:at,updatedBy:actor};next.history.push({recordId:r.id,type:"cat",before:clone(r),after:clone(item),at,actor});next.shards.cat=next.shards.cat.map(x=>x.id===r.id?item:x);return item};
  if(peer.id!==old.id)change(peer,{rank:old.rank});const item=change(old,{color:req.color,photoShape:req.photoShape,rank:req.rank});next.generation++;
  const result={ok:true,code:"OK",item};Object.defineProperty(next.operations,req.operationId,{value:{signature,result},enumerable:true,writable:true,configurable:true});if(fault){fault=false;return fail("SIMULATED_WRITE_FAILURE")}state=next;return clone(result)
 }
 function trashChange(req,restore=false,type="visit"){
  if(!["visit","chartNumber"].includes(type))return fail("VALIDATION_ERROR");
  if(!exact(req,["operationId","id","revision"])||!/^[A-Za-z0-9_-]{1,100}$/.test(req.operationId)||typeof req.id!=="string"||!Number.isSafeInteger(req.revision))return fail("VALIDATION_ERROR");
  const signature=JSON.stringify({actor,trash:restore,type,req}),prior=Object.hasOwn(state.operations,req.operationId)?state.operations[req.operationId]:null;
  if(prior)return prior.signature===signature?clone(prior.result):fail("OPERATION_MISMATCH");
  const next=clone(state),old=get(next,type,req.id);if(!old||old.revision!==req.revision||!!old.deletedAt!==restore)return fail("STALE_REVISION");
  if(restore&&(!(type==="visit"&&old.importSource&&old.hospitalId===null)&&!active(next,"hospital",old.hospitalId)||(type==="visit"?old.cats.some(c=>!active(next,"cat",c.catId)):!active(next,"cat",old.catId))))return fail("DEPENDENCY_MISSING");
  if(restore&&type==="chartNumber"&&next.shards.chartNumber.some(x=>alive(x)&&x.id!==old.id&&x.catId===old.catId&&x.hospitalId===old.hospitalId))return fail("DUPLICATE_CHART_NUMBER");
  const at=now(),item={...old,revision:old.revision+1,deletedAt:restore?null:at,deletedBy:restore?null:actor,updatedAt:at,updatedBy:actor};
  next.shards[type]=next.shards[type].map(r=>r.id===item.id?item:r);next.history.push({recordId:item.id,type,before:clone(old),after:clone(item),at,actor});next.generation++;
  const result={ok:true,code:"OK",item};Object.defineProperty(next.operations,req.operationId,{value:{signature,result},enumerable:true,writable:true,configurable:true});if(fault){fault=false;return fail("SIMULATED_WRITE_FAILURE")}state=next;return clone(result)
 }
 const list=type=>types.includes(type)?clone(state.shards[type].filter(alive)):[];
 const visits=(ids=[],q="")=>list("visit").filter(v=>(!ids.length||v.cats.some(c=>ids.includes(c.catId)))&&norm(q).trim().split(/\s+/).filter(Boolean).every(w=>norm([v.date.value,v.hospitalNameSnapshot,v.doctor?.nameSnapshot,text(v.commonBody),...v.cats.flatMap(c=>[get(state,"cat",c.catId)?.name,text(c.body)])].join(" ")).includes(w))).sort((a,b)=>b.date.value.localeCompare(a.date.value)||b.updatedAt.localeCompare(a.updatedAt)||b.id.localeCompare(a.id));
 const latest=id=>{for(const v of visits([id])){const c=v.cats.find(c=>c.catId===id);if(c.weightGrams!==null)return {date:v.date.value,weightGrams:c.weightGrams}}return null};
 const weight=s=>{s=norm(s).trim();if(!s)return null;if(!/^\d+(\.\d{1,3})?$/.test(s))throw Error("体重は小数第3位まで");const g=Math.round(Number(s)*1000);if(!Number.isSafeInteger(g)||g<=0)throw Error("体重は正の数値");return g};
 return {mode:"SYNTHETIC_MEMORY_ONLY",save,catAppearance,trashChange,list,visits,latest,text,weight,partial,snapshot:()=>clone(state),failNext:()=>{fault=true}};
}
function fixture(api){
 const add=(type,payload,n)=>{const r=api.save({operationId:"seed-"+n,type,id:null,revision:0,payload});if(!r.ok)throw Error(r.code);return r.item};
 const pd=(value,precision="day",estimated=false)=>({value,precision,estimated});
 const a=add("cat",{name:"ソラ",birth:pd("2017","year",true),arrival:pd("2018-04","month"),death:null,memo:"架空のプロフィール"},1);
 const b=add("cat",{name:"スミ",birth:null,arrival:null,death:pd("2025-06-10"),memo:"大切な思い出の記録（架空）"},2);
 const c=add("cat",{name:"ムギ",birth:pd("2020-05-01"),arrival:null,death:null,memo:"架空のプロフィール"},3);
 const h=add("hospital",{name:"サンプル動物病院",isPrimary:true,primaryDoctorName:"サンプル先生",memo:"架空の病院"},4);
 add("visit",{date:"2026-12-01",hospitalId:h.id,doctorKind:"primary",doctorName:"",cats:[{catId:a.id,weightGrams:4300,body:"定期診察（架空）"},{catId:c.id,weightGrams:5100,body:"健康相談（架空）"}],commonBody:"2匹で受診"},5);
 add("visit",{date:"2025-05-02",hospitalId:h.id,doctorKind:"other",doctorName:"",cats:[{catId:b.id,weightGrams:3900,body:"過去の診察（架空）"}],commonBody:""},6);
 return {a,b,c,h};
}
export {createP03,fixture};
