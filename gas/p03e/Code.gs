// GENERATED owner-only test bundle: copy Code.gs only, not DrivePort.gs. Never deploy as web app.
// Dedicated synthetic-only Drive port. No browser entry point. Never use an existing data root.
function createDrivePort({properties,drive,lock,uuid,byteSize,ownerEmail,rootId,mode}){
 const KEY={enable:"P03E_ENABLE",root:"P03E_ROOT_ID",head:"P03E_HEAD",auth:"P03E_AUTH",initialized:"P03E_INITIALIZED"};
 const validId=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
 const guard=()=>{if(mode!=="SYNTHETIC_ONLY"||properties.get(KEY.enable)!=="SYNTHETIC_ONLY"||properties.get(KEY.root)!==rootId||!validId(rootId)||typeof ownerEmail!=="string"||!ownerEmail)throw Error("DISABLED")};
 const privateOwned=o=>o&&o.owner===ownerEmail&&o.private===true&&Array.isArray(o.editors)&&!o.editors.length&&Array.isArray(o.viewers)&&!o.viewers.length;
 let held=false,root=null;
 function requireLock(){guard();if(!held)throw Error("LOCK_REQUIRED")}
 function verifyRoot(){const r=drive.folder(rootId);if(!privateOwned(r)||r.id!==rootId||r.trashed||r.name!=="NyanzManager-P03e-SYNTHETIC")throw Error("UNSAFE_ROOT");return r}
 function withLock(fn){guard();if(held||!lock.tryLock(3000))throw Error("BUSY");held=true;try{guard();root=verifyRoot();return fn()}finally{root=null;held=false;lock.releaseLock()}}
 function checkFile(f,key){if(!privateOwned(f)||f.trashed||f.id!==key||f.mimeType!=="application/json"||!Array.isArray(f.parents)||f.parents.length!==1||f.parents[0]!==root.id||!/^p03e-[A-Za-z0-9_-]+\.json$/.test(f.name))throw Error("INTEGRITY_ERROR");return f}
 function putBlob(value){requireLock();if(typeof value!=="string"||byteSize(value)>2*1024*1024)throw Error("SIZE_LIMIT");const id=uuid();if(!validId(id))throw Error("INTEGRITY_ERROR");const f=drive.createJson(root.id,"p03e-"+id+".json",value);if(!validId(f.id))throw Error("INTEGRITY_ERROR");checkFile(f,f.id);return f.id}
 function getBlob(key){requireLock();if(!validId(key))throw Error("INTEGRITY_ERROR");const f=checkFile(drive.file(key),key);if(!Number.isSafeInteger(f.bytes)||f.bytes<0||f.bytes>2*1024*1024)throw Error("INTEGRITY_ERROR");const content=drive.readText(key);if(typeof content!=="string"||byteSize(content)!==f.bytes)throw Error("INTEGRITY_ERROR");return content}
 function parse(key){const raw=properties.get(key);if(raw===null)return null;if(typeof raw!=="string"||byteSize(raw)>8000)throw Error("INTEGRITY_ERROR");try{return JSON.parse(raw)}catch{throw Error("INTEGRITY_ERROR")}}
 function store(key,value){const text=JSON.stringify(value);if(byteSize(text)>8000)throw Error("SIZE_LIMIT");properties.set(key,text)}
 function readHead(){requireLock();const h=parse(KEY.head);if(h===null&&properties.get(KEY.initialized)!==null)throw Error("INTEGRITY_ERROR");return h}
 function writeHead(value){requireLock();if(!value||!Number.isSafeInteger(value.generation)||value.generation<0)throw Error("INTEGRITY_ERROR");
 const old=readHead();if(old===null&&value.generation!==0||old!==null&&value.generation!==old.generation+1)throw Error("INTEGRITY_ERROR");
 // Initialization marker first: if publication fails, stop rather than silently recreate.
 if(old===null)properties.set(KEY.initialized,"YES");store(KEY.head,value)}
 function readAuth(){requireLock();const s=parse(KEY.auth);if(!s)throw Error("INTEGRITY_ERROR");return s}
 function writeAuth(s){requireLock();store(KEY.auth,s)}
 return {withLock,putBlob,getBlob,readHead,writeHead,readAuth,writeAuth};
}

// GAS binding. Run only in a NEW manually configured test project. No doGet/doPost.
function p03eGasDependencies_(){
 const p=PropertiesService.getScriptProperties(),ownerEmail=Session.getEffectiveUser().getEmail();
 const props={get:k=>p.getProperty(k),set:(k,v)=>p.setProperty(k,v),remove:k=>p.deleteProperty(k)};
 const email=u=>u?u.getEmail():"";
 const meta=o=>({id:o.getId(),name:o.getName(),owner:email(o.getOwner()),private:o.getSharingAccess()===DriveApp.Access.PRIVATE,editors:o.getEditors().map(email).filter(x=>x!==ownerEmail),viewers:o.getViewers().map(email).filter(x=>x!==ownerEmail),trashed:o.isTrashed()});
 const fileMeta=f=>{const parents=[],it=f.getParents();while(it.hasNext())parents.push(it.next().getId());return {...meta(f),parents,mimeType:f.getMimeType(),bytes:f.getSize()}};
 const byteSize=s=>Utilities.newBlob(s,"application/json").getBytes().length;
 const hex=s=>Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8).map(x=>(x&255).toString(16).padStart(2,"0")).join("");
 const sessionHash=s=>Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8)).replace(/=+$/,"");
 return {properties:props,ownerEmail,rootId:p.getProperty("P03E_ROOT_ID"),mode:p.getProperty("P03E_ENABLE"),lock:LockService.getScriptLock(),uuid:()=>Utilities.getUuid(),byteSize,hash:hex,sessionHash,now:()=>Math.floor(Date.now()/1000),drive:{
 folder:id=>meta(DriveApp.getFolderById(id)),
 empty:id=>{const f=DriveApp.getFolderById(id);return !f.getFiles().hasNext()&&!f.getFolders().hasNext()},
 file:id=>fileMeta(DriveApp.getFileById(id)),
 createJson:(id,name,text)=>fileMeta(DriveApp.getFolderById(id).createFile(Utilities.newBlob(text,"application/json",name))),
 readText:id=>DriveApp.getFileById(id).getBlob().getDataAsString("UTF-8")
 }};
}

function createGateway({backend,makeDomain,hash,sessionHash=hash,byteSize,uuid,now,mode}){
 if(mode!=="SYNTHETIC_ONLY")throw Error("DISABLED");
 const ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code}),own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
 const exact=(o,keys)=>plain(o)&&Object.keys(o).length===keys.length&&keys.every(k=>own(o,k));
 const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
 const digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
 const types=["cat","hospital","visit"],keys=[...types,"history","conflicts","operations"];
 const limit=2*1024*1024;
 function put(value){const text=JSON.stringify(value);if(byteSize(text)>limit)throw Error("SIZE_LIMIT");const key=backend.putBlob(text);if(!id(key))throw Error("INTEGRITY_ERROR");const ref={key,sha256:hash(text),bytes:byteSize(text)};if(!digest(ref.sha256)||read(ref)!==text)throw Error("INTEGRITY_ERROR");return ref}
 function read(ref){if(!exact(ref,["key","sha256","bytes"])||!id(ref.key)||!digest(ref.sha256)||!Number.isSafeInteger(ref.bytes)||ref.bytes<0||ref.bytes>limit)throw Error("INTEGRITY_ERROR");const text=backend.getBlob(ref.key);if(typeof text!=="string"||byteSize(text)!==ref.bytes||hash(text)!==ref.sha256)throw Error("INTEGRITY_ERROR");return text}
 function load(){const head=backend.readHead();if(!exact(head,["generation","manifest"])||!Number.isSafeInteger(head.generation)||head.generation<0)throw Error("INTEGRITY_ERROR");
 const m=JSON.parse(read(head.manifest));if(!exact(m,["schemaVersion","generation","shards"])||m.schemaVersion!==1||m.generation!==head.generation||!exact(m.shards,keys))throw Error("INTEGRITY_ERROR");
 const parts={};for(const k of keys){const shard=JSON.parse(read(m.shards[k]));if(!exact(shard,["generation","kind","records"])||shard.generation!==m.generation||shard.kind!==k||!Array.isArray(shard.records))throw Error("INTEGRITY_ERROR");parts[k]=shard.records}
 const operations=Object.create(null);for(const v of parts.operations){if(!exact(v,["id","entry"])||!id(v.id)||own(operations,v.id)||!plain(v.entry))throw Error("INTEGRITY_ERROR");operations[v.id]=v.entry}
 return {head,state:{generation:m.generation,shards:Object.fromEntries(types.map(t=>[t,parts[t]])),history:parts.history,conflicts:parts.conflicts,operations}}}
 function prepare(state){const shards={};for(const k of keys){const records=types.includes(k)?state.shards[k]:k==="operations"?Object.entries(state.operations).map(([id,entry])=>({id,entry})):state[k];shards[k]=put({generation:state.generation,kind:k,records})}
 return {generation:state.generation,manifest:put({schemaVersion:1,generation:state.generation,shards})}}
 // Owner-only initialization, never dispatched. A missing head during normal use is an error.
 function initialize(){return locked(()=>{if(backend.readHead()!==null)return no("ALREADY_INITIALIZED");const head=prepare({generation:0,shards:{cat:[],hospital:[],visit:[]},history:[],conflicts:[],operations:{}});backend.writeHead(head);return ok({generation:0})})}
 function locked(fn){try{return backend.withLock(fn)}catch(e){return no(["BUSY","SIZE_LIMIT","INTEGRITY_ERROR","WRITE_FAILED"].includes(e.message)?e.message:"MAINTENANCE")}}
 function authenticate(token){if(typeof token!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(token))return no("UNAUTHENTICATED");
 const t=now(),s=backend.readAuth();if(!plain(s)||!Array.isArray(s.sessions)||!Array.isArray(s.members)||!Number.isSafeInteger(t))return no("MAINTENANCE");
 const h=sessionHash(token),equal=(x,y)=>{if(typeof x!=="string"||typeof y!=="string"||x.length!==y.length)return false;let d=0;for(let i=0;i<x.length;i++)d|=x.charCodeAt(i)^y.charCodeAt(i);return d===0},sessions=s.sessions.filter(v=>equal(v.tokenHash,h));if(sessions.length!==1)return no("SESSION_EXPIRED");const session=sessions[0];
 if(!Number.isSafeInteger(session.last)||!Number.isSafeInteger(session.expires)||session.last>t||session.expires<=t||session.last+1800<=t)return no("SESSION_EXPIRED");
 const users=s.members.filter(u=>u.userId===session.userId);if(users.length!==1)return no("FORBIDDEN");const u=users[0];if(!id(u.userId)||u.state!=="active"||!["admin","member"].includes(u.role))return no("FORBIDDEN");
 // Refresh the same authoritative auth state under the same lock BEFORE record side effects.
 session.last=t;backend.writeAuth(s);return ok({userId:u.userId,role:u.role})}
 function dispatch(r){if(!exact(r,["apiVersion","requestId","action","auth","payload"])||r.apiVersion!==1||!id(r.requestId)||!plain(r.payload)||typeof r.action!=="string")return no("VALIDATION_ERROR");
 if(!["record.list","record.get","record.create","record.update","operation.status"].includes(r.action))return no("NOT_IMPLEMENTED");
 return locked(()=>{const a=authenticate(r.auth);if(!a.ok)return a;const actor=a.data.userId,p=r.payload;
 const loaded=load(),state=loaded.state,api=makeDomain({initialState:state,actor,uuid,now:()=>new Date(now()*1000).toISOString()});
 if(r.action==="record.list"){if(!exact(p,["type"])||!types.includes(p.type))return no("VALIDATION_ERROR");return ok({generation:state.generation,items:api.list(p.type)})}
 if(r.action==="record.get"){if(!exact(p,["target"])||!exact(p.target,["type","id"])||!types.includes(p.target.type)||!id(p.target.id))return no("VALIDATION_ERROR");const item=api.list(p.target.type).find(x=>x.id===p.target.id);return item?ok({record:item,generation:state.generation}):no("NOT_FOUND")}
 if(r.action==="operation.status"){if(!exact(p,["operationId"])||!id(p.operationId))return no("VALIDATION_ERROR");const entry=own(state.operations,p.operationId)?state.operations[p.operationId]:null;if(!entry)return no("NOT_FOUND");let sig;try{sig=JSON.parse(entry.signature)}catch{return no("INTEGRITY_ERROR")}if(sig.actor!==actor)return no("NOT_FOUND");return ok({operationId:p.operationId,result:entry.result})}
 let req;
 if(r.action==="record.create"){if(!exact(p,["operationId","type","fields"])||!types.includes(p.type)||!id(p.operationId)||!plain(p.fields))return no("VALIDATION_ERROR");req={operationId:p.operationId,type:p.type,id:null,revision:0,payload:p.fields}}
 else{if(!exact(p,["operationId","target","expectedRevision","fields"])||!id(p.operationId)||!exact(p.target,["type","id"])||!types.includes(p.target.type)||!id(p.target.id)||!Number.isSafeInteger(p.expectedRevision)||p.expectedRevision<1||!plain(p.fields))return no("VALIDATION_ERROR");req={operationId:p.operationId,type:p.target.type,id:p.target.id,revision:p.expectedRevision,payload:p.fields}}
 // Only full editable field replacement in this prototype, not production partial changes.
 const result=api.save(req),next=api.snapshot();
 if(next.generation===state.generation)return result;
 if(next.generation!==state.generation+1||(!result.ok&&result.code!=="CONFLICT"))return no("INTEGRITY_ERROR");
 let head;try{head=prepare(next)}catch(e){return no(["SIZE_LIMIT","INTEGRITY_ERROR"].includes(e.message)?e.message:"WRITE_FAILED")}
 // No second write or rollback on ambiguous pointer outcome. Resolve from committed ledger.
 try{backend.writeHead(head)}catch{try{if(JSON.stringify(backend.readHead())===JSON.stringify(head)){load();return result}}catch{}return no("OUTCOME_UNKNOWN")}
 try{if(JSON.stringify(backend.readHead())!==JSON.stringify(head))return no("OUTCOME_UNKNOWN");load()}catch{return no("OUTCOME_UNKNOWN")}
 return result})
 }
 return {initialize,dispatch};
}

// P03a synthetic-only model. No network, Drive, browser storage or production fallback.
function createP03({now=()=>new Date().toISOString(),uuid=()=>crypto.randomUUID(),actor="fixture-admin",initialState=null,richCodec=null}={}){
 const clone=x=>JSON.parse(JSON.stringify(x)),types=["cat","hospital","visit"];
 const date=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
 const partial=p=>{if(p===null)return true;if(!p||typeof p.estimated!=="boolean")return false;return p.precision==="unknown"?p.value===null:p.precision==="day"?date(p.value):p.precision==="month"?typeof p.value==="string"&&date(p.value+"-01"):p.precision==="year"?typeof p.value==="string"&&/^\d{4}$/.test(p.value)&&p.value!=="0000":false};
 const plain=o=>o&&typeof o==="object"&&!Array.isArray(o);
 const exact=(o,keys)=>plain(o)&&Object.keys(o).every(k=>keys.includes(k))&&keys.every(k=>Object.hasOwn(o,k));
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
 let state=initialState?clone(initialState):{generation:0,shards:{cat:[],hospital:[],visit:[]},history:[],conflicts:[],operations:{}},fault=false;
 const get=(s,type,id)=>s.shards[type]?.find(r=>r.id===id);
 const active=(s,type,id)=>{const r=get(s,type,id);return r&&alive(r)?r:null};
 const fail=code=>({ok:false,code});
 function validate(s,type,p,old){
  if(type==="cat"){
   if(!exact(p,["name","birth","arrival","death","memo"])||!name(p.name)||![p.birth,p.arrival,p.death].every(partial)||!memo(p.memo))return null;
   return {...p,name:p.name.trim(),memo:rich(p.memo),color:old?.color||["#6b8975","#ba865c","#8794b2"][s.shards.cat.length%3],rank:old?.rank??s.shards.cat.length,photos:old?.photos||[],photoShape:old?.photoShape||"round"};
  }
  if(type==="hospital"){
   if(!exact(p,["name","isPrimary","primaryDoctorName","memo"])||!name(p.name)||typeof p.isPrimary!=="boolean"||typeof p.primaryDoctorName!=="string"||p.primaryDoctorName.length>200||!memo(p.memo))return null;
   return {...p,name:p.name.trim(),primaryDoctorName:p.primaryDoctorName.trim()||null,memo:rich(p.memo),attachments:[]};
  }
  if(type==="visit"){
   if(!exact(p,["date","hospitalId","doctorKind","doctorName","cats","commonBody"])||!date(p.date)||!["primary","other","none"].includes(p.doctorKind)||typeof p.doctorName!=="string"||p.doctorName.length>200||!bodyOK(p.commonBody)||!Array.isArray(p.cats)||p.cats.length===0||new Set(p.cats.map(c=>c?.catId)).size!==p.cats.length)return null;
   const h=active(s,"hospital",p.hospitalId);if(!h)return null;
   if(p.cats.some(c=>!exact(c,["catId","weightGrams","body"])||!active(s,"cat",c.catId)||!(c.weightGrams===null||Number.isSafeInteger(c.weightGrams)&&c.weightGrams>0)||!bodyOK(c.body)))return null;
   const doctor=p.doctorKind==="none"?null:{kind:p.doctorKind,nameSnapshot:p.doctorKind==="primary"?(old?.hospitalId===h.id&&old?.doctor?.kind==="primary"?old.doctor.nameSnapshot:h.primaryDoctorName):(p.doctorName.trim()||null)};
   if(p.doctorKind==="primary"&&!doctor.nameSnapshot)return null;
   return {date:{value:p.date,precision:"day",estimated:false},hospitalId:h.id,hospitalNameSnapshot:old?.hospitalId===h.id?old.hospitalNameSnapshot:h.name,doctor,cats:p.cats.map(c=>({...c,body:rich(c.body),attachments:uses(c.body)})),commonBody:rich(p.commonBody),commonAttachments:uses(p.commonBody)};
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
 const list=type=>types.includes(type)?clone(state.shards[type].filter(alive)):[];
 const visits=(ids=[],q="")=>list("visit").filter(v=>(!ids.length||v.cats.some(c=>ids.includes(c.catId)))&&norm(q).trim().split(/\s+/).filter(Boolean).every(w=>norm([v.date.value,v.hospitalNameSnapshot,v.doctor?.nameSnapshot,text(v.commonBody),...v.cats.flatMap(c=>[get(state,"cat",c.catId)?.name,text(c.body)])].join(" ")).includes(w))).sort((a,b)=>b.date.value.localeCompare(a.date.value)||b.updatedAt.localeCompare(a.updatedAt)||b.id.localeCompare(a.id));
 const latest=id=>{for(const v of visits([id])){const c=v.cats.find(c=>c.catId===id);if(c.weightGrams!==null)return {date:v.date.value,weightGrams:c.weightGrams}}return null};
 const weight=s=>{s=norm(s).trim();if(!s)return null;if(!/^\d+(\.\d{1,3})?$/.test(s))throw Error("体重は小数第3位まで");const g=Math.round(Number(s)*1000);if(!Number.isSafeInteger(g)||g<=0)throw Error("体重は正の数値");return g};
 return {mode:"SYNTHETIC_MEMORY_ONLY",save,list,visits,latest,text,weight,partial,snapshot:()=>clone(state),failNext:()=>{fault=true}};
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

// Owner-run test. No browser entry point. Uses only fixed synthetic records.
function runDriveSmoke(deps,makePort,makeGateway,makeDomain){
 const p=deps.properties,key="P03E_RUN",authKey="P03E_AUTH",headKey="P03E_HEAD",marker="P03E_INITIALIZED";
 const results=[];const out=()=>({ok:results.length===8&&results.every(x=>x.ok),passed:results.filter(x=>x.ok).length,total:8,checks:results});
 const test=(name,fn)=>{let ok=false;try{ok=fn()===true}catch{}results.push({name,ok});if(!ok)throw Error("STOP")};
 const backend=makePort(deps),runId=deps.uuid(),token=deps.sessionHash("owner-smoke|"+runId+"|"+deps.uuid()),actor="fixture-admin";
 let started=false;
 try{
 backend.withLock(()=>{
  if(p.get(key)!==null||p.get(authKey)!==null)throw Error("ACTIVE_OR_STALE_TEST");
  if(p.get(headKey)===null&&p.get(marker)===null&&deps.drive.empty(deps.rootId)!==true)throw Error("ROOT_NOT_EMPTY");
  p.set(key,runId);started=true;
  const t=deps.now();backend.writeAuth({members:[{userId:actor,role:"admin",state:"active"}],sessions:[{tokenHash:deps.sessionHash(token),userId:actor,last:t,expires:t+1800}]});
 });
 const newApi=()=>makeGateway({backend:makePort(deps),makeDomain,hash:deps.hash,sessionHash:deps.sessionHash,byteSize:deps.byteSize,uuid:deps.uuid,now:deps.now,mode:"SYNTHETIC_ONLY"});
 const api=newApi(),call=(g,action,payload,auth=token)=>g.dispatch({apiVersion:1,requestId:"smoke",action,auth,payload});
 const save=(type,operationId,fields)=>call(api,"record.create",{type,operationId,fields});
 let cat,hospital,visit;
 test("専用Drive初期化",()=>{const r=api.initialize();return r.ok||r.code==="ALREADY_INITIALIZED"});
 test("未認証操作拒否",()=>call(api,"record.list",{type:"cat"},"!").code==="UNAUTHENTICATED");
 test("架空猫保存",()=>{cat=save("cat","p03e-smoke-cat",{name:"架空猫・保存試験",birth:null,arrival:null,death:null,memo:"試験専用"});return cat.ok});
 test("架空病院保存",()=>{hospital=save("hospital","p03e-smoke-hospital",{name:"架空動物病院",isPrimary:true,primaryDoctorName:"架空先生",memo:"試験専用"});return hospital.ok});
 test("架空診察保存",()=>{visit=save("visit","p03e-smoke-visit",{date:"2026-12-21",hospitalId:hospital.item.id,doctorKind:"primary",doctorName:"",cats:[{catId:cat.item.id,weightGrams:4300,body:"架空の診察"}],commonBody:"試験専用"});return visit.ok});
 test("別ゲートウェイで永続データ取得",()=>{const r=call(newApi(),"record.get",{target:{type:"visit",id:visit.item.id}});return r.ok&&r.data.record.cats[0].weightGrams===4300});
 test("同一操作再送の重複防止",()=>{const r=save("cat","p03e-smoke-cat",{name:"架空猫・保存試験",birth:null,arrival:null,death:null,memo:"試験専用"});return r.ok&&r.item.id===cat.item.id});
 test("操作台帳から確定結果取得",()=>{const r=call(newApi(),"operation.status",{operationId:"p03e-smoke-visit"});return r.ok&&r.data.result.item.id===visit.item.id});
 }catch{if(results.length===0)results.push({name:"実行前条件",ok:false})}
 finally{if(started){try{backend.withLock(()=>{if(p.get(key)!==runId)throw Error("RUN_CHANGED");p.remove(authKey);p.remove(key)})}catch{results.push({name:"一時認証の後始末",ok:false})}}}
 return out()
}
function runP03eSmoke(){
 try{const r=runDriveSmoke(p03eGasDependencies_(),createDrivePort,createGateway,createP03);console.log(JSON.stringify(r));return r}
 catch{const r={ok:false,code:"TEST_STOPPED"};console.log(JSON.stringify(r));return r}
}
