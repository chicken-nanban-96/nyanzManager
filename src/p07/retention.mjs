// P07 synthetic retention and backup model. No real Drive, real secrets or external storage.
// Only fixture records and byte arrays; physical destruction deliberately not implemented.
function createRetention({uuid=()=>crypto.randomUUID(),now=()=>new Date().toISOString(),digest,encode,decode,limitBytes=15*1024**3}){
 const clone=x=>JSON.parse(JSON.stringify(x)),ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code});
 const A="fixture-admin",B="fixture-member",actorOK=a=>[A,B].includes(a);
 const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
 const obj=x=>x&&typeof x==="object"&&!Array.isArray(x),exact=(x,k)=>obj(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
 const types=["cat","hospital","visit","chartNumber","examination","concern","appointment","membership","examinationPlan","calendarEvent","note","medicine","folder","tag","template","benefitUse","examinationType","appointmentPurpose","relation","tagAssignment"];
 const secret=/^(?:password|clientSecret|accessToken|refreshToken|idToken|sessionToken|session|seed|secret|privateKey|authorization|serverSideSessionRef|pushSubscription|oauth|token)$/i;
 function safe(x,depth=0){if(depth>32)return false;if(x===null||typeof x==="boolean"||typeof x==="string")return true;if(typeof x==="number")return Number.isFinite(x);if(Array.isArray(x))return x.every(y=>safe(y,depth+1));return obj(x)&&Object.keys(x).every(k=>!secret.test(k)&&!["__proto__","prototype","constructor"].includes(k)&&safe(x[k],depth+1))}
 const hash=async b=>{const h=await digest(new Uint8Array(b));if(typeof h!=="string"||!/^[0-9a-f]{64}$/.test(h))throw Error("HASH");return h};
 let state={generation:0,records:[],history:[],conflicts:[],settings:{},ops:{}},originals=new Map(),busy=false,fault=false;
 const target=(s,x)=>s.records.find(r=>r.id===x);
 const validRecord=r=>exact(r,["id","type","revision","title","body","attachmentIds","refs","deletedAt","deletedBy"])&&id(r.id)&&types.includes(r.type)&&Number.isSafeInteger(r.revision)&&r.revision>0&&typeof r.title==="string"&&safe(r.body)&&Array.isArray(r.attachmentIds)&&r.attachmentIds.every(id)&&new Set(r.attachmentIds).size===r.attachmentIds.length&&Array.isArray(r.refs)&&r.refs.every(id)&&new Set(r.refs).size===r.refs.length&&(r.deletedAt===null?r.deletedBy===null:typeof r.deletedAt==="string"&&actorOK(r.deletedBy));
 function archiveMedia(value){const out=new Set();function walk(x){if(!x||typeof x!=="object")return;if(typeof x.attachmentId==="string")out.add(x.attachmentId);if(Array.isArray(x.attachmentIds))for(const id of x.attachmentIds)out.add(id);for(const v of Object.values(x))walk(v)}walk(value);return [...out]}
 function validHistory(history,records){return Array.isArray(history)&&history.every(h=>obj(h)&&id(h.recordId)&&records.some(r=>r.id===h.recordId)&&[h.before,h.after].every(r=>r===null||validRecord(r)&&r.id===h.recordId)&&!!h.after&&safe(h))}
 async function seed(records,media=[],settings={},conflicts=[],history=[]){
  if(state.generation||!Array.isArray(records)||!records.every(validRecord)||new Set(records.map(r=>r.id)).size!==records.length||!safe(settings)||!Array.isArray(conflicts)||!safe(conflicts)||!validHistory(history,records))return no("VALIDATION_ERROR");
  const m=new Map();for(const x of media){if(!id(x.id)||m.has(x.id)||!(x.bytes instanceof Uint8Array)||!x.bytes.length)return no("VALIDATION_ERROR");m.set(x.id,{id:x.id,bytes:new Uint8Array(x.bytes),sha256:await hash(x.bytes)})}
  if(records.some(r=>r.attachmentIds.some(x=>!m.has(x))||r.refs.some(x=>!records.some(y=>y.id===x))))return no("INVALID_REFERENCE");
  if(archiveMedia([history,conflicts]).some(x=>!m.has(x)))return no("INVALID_REFERENCE");
  originals=m;state={generation:1,records:clone(records),history:clone(history),conflicts:clone(conflicts),settings:clone(settings),ops:{}};return ok({generation:1})
 }
 function change(actor,req,kind){
  if(!actorOK(actor))return no("UNAUTHENTICATED");
  if(!exact(req,["operationId","targets"])||!id(req.operationId)||!Array.isArray(req.targets)||!req.targets.length||req.targets.some(x=>!exact(x,["id","revision"])||!id(x.id)||!Number.isSafeInteger(x.revision))||new Set(req.targets.map(x=>x.id)).size!==req.targets.length)return no("VALIDATION_ERROR");
  const signature=JSON.stringify({actor,kind,req});
  if(Object.hasOwn(state.ops,req.operationId)){const x=state.ops[req.operationId];return x.signature===signature?clone(x.result):no("OPERATION_MISMATCH")}
  if(busy)return no("BUSY");
  const next=clone(state),rows=req.targets.map(x=>target(next,x.id));if(rows.some((r,i)=>!r||r.revision!==req.targets[i].revision||!!r.deletedAt!==(kind==="restore")))return no("STALE_REVISION");
  if(kind==="restore"&&rows.some(r=>r.refs.some(x=>!target(next,x)||target(next,x).deletedAt&&!rows.some(y=>y.id===x))))return no("DEPENDENCY_MISSING");
  const at=now();for(const r of rows){const before=clone(r);r.revision++;r.deletedAt=kind==="delete"?at:null;r.deletedBy=kind==="delete"?actor:null;next.history.push({id:uuid(),recordId:r.id,action:kind,before,after:clone(r),actor,at,operationId:req.operationId})}
  next.generation++;const result=ok({generation:next.generation,ids:rows.map(x=>x.id)});Object.defineProperty(next.ops,req.operationId,{value:{signature,result},enumerable:true,writable:true,configurable:true});
  if(fault){fault=false;return no("WRITE_FAILED")}state=next;return result;
 }
 function list(actor,trash=false){return actorOK(actor)?ok(clone(state.records.filter(r=>!!r.deletedAt===trash))):no("UNAUTHENTICATED")}
 function purgePlan(actor,targetIds){
  if(actor!==A)return no("FORBIDDEN");
  if(!Array.isArray(targetIds)||!targetIds.length||new Set(targetIds).size!==targetIds.length||targetIds.some(x=>!target(state,x)?.deletedAt))return no("VALIDATION_ERROR");
  const candidates=[...new Set(state.records.filter(r=>targetIds.includes(r.id)).flatMap(r=>r.attachmentIds))];
  const held=new Set(state.records.filter(r=>!targetIds.includes(r.id)).flatMap(r=>r.attachmentIds));
  for(const h of state.history)for(const r of [h.before,h.after])for(const x of r?.attachmentIds||[])held.add(x);
  // Unknown conflict/recovery references prevent any physical destruction.
  return ok({records:[...targetIds],held:candidates.filter(x=>held.has(x)),unverified:candidates.filter(x=>!held.has(x)),physicalDeletionAllowed:false,reason:"HISTORY_RECOVERY_BACKUP_POLICY_REQUIRED"});
 }
 function capacity(){let originalBytes=0,trashOnlyBytes=0,sharedTrashBytes=0;for(const [id,m] of originals){originalBytes+=m.bytes.length;const live=state.records.some(r=>!r.deletedAt&&r.attachmentIds.includes(id)),trash=state.records.some(r=>r.deletedAt&&r.attachmentIds.includes(id));if(trash&&!live)trashOnlyBytes+=m.bytes.length;if(trash&&live)sharedTrashBytes+=m.bytes.length}const jsonBytes=encode(JSON.stringify(state)).length;return {limitBytes,originalBytes,jsonBytes,appUniqueBytes:originalBytes+jsonBytes,trashOnlyBytes,sharedTrashBytes,accountUsedBytes:null}}
 async function backup(actor){
  if(actor!==A)return no("FORBIDDEN");
  const pinned=clone(state),media=[...originals.values()].map(x=>({...x,bytes:new Uint8Array(x.bytes)}));
  const data={records:pinned.records,history:pinned.history,conflicts:pinned.conflicts,settings:pinned.settings};
  if(!safe(data))return no("SECRET_FIELD");
  const entries=new Map([["data/records.json",encode(JSON.stringify(data.records))],["data/history.json",encode(JSON.stringify(data.history))],["data/conflicts.json",encode(JSON.stringify(data.conflicts))],["data/settings.json",encode(JSON.stringify(data.settings))]]);
  for(const m of media)entries.set("media/"+m.id+".bin",m.bytes);
  const meta=[];for(const [path,b] of entries)meta.push({path,byteSize:b.length,sha256:await hash(b)});
  const manifest={formatVersion:1,schemaVersion:1,backupId:uuid(),generation:pinned.generation,createdAt:now(),entries:meta};
  return ok({manifest,entries});
 }
 async function verify(bundle){
  try{
   const m=bundle.manifest,e=bundle.entries;if(!exact(m,["formatVersion","schemaVersion","backupId","generation","createdAt","entries"])||m.formatVersion!==1||m.schemaVersion!==1||!id(m.backupId)||!Number.isSafeInteger(m.generation)||m.generation<1||!(e instanceof Map)||!Array.isArray(m.entries)||m.entries.length!==e.size||new Set(m.entries.map(x=>x.path)).size!==m.entries.length)return no("INVALID_BACKUP");
   const fixed=["data/records.json","data/history.json","data/conflicts.json","data/settings.json"];
   if(fixed.some(p=>!e.has(p)))return no("INVALID_BACKUP");
   for(const x of m.entries){if(!exact(x,["path","byteSize","sha256"])||!fixed.includes(x.path)&&!/^media\/[A-Za-z0-9_-]{1,100}\.bin$/.test(x.path))return no("INVALID_PATH");const b=e.get(x.path);if(!(b instanceof Uint8Array)||b.length!==x.byteSize||await hash(b)!==x.sha256)return no("HASH_MISMATCH")}
   const parsed=Object.fromEntries(fixed.map(p=>[p.slice(5,-5),JSON.parse(decode(e.get(p)))]));
   if(!safe(parsed)||!Array.isArray(parsed.records)||!parsed.records.every(validRecord)||new Set(parsed.records.map(x=>x.id)).size!==parsed.records.length||!Array.isArray(parsed.history)||!Array.isArray(parsed.conflicts)||!obj(parsed.settings))return no("INVALID_BACKUP");
   if(parsed.records.some(r=>r.refs.some(x=>!parsed.records.some(y=>y.id===x))||r.attachmentIds.some(x=>!e.has("media/"+x+".bin"))))return no("INVALID_REFERENCE");
   if(!validHistory(parsed.history,parsed.records)||archiveMedia([parsed.history,parsed.conflicts]).some(x=>!e.has("media/"+x+".bin")))return no("INVALID_REFERENCE");
   return ok({parsed,manifest:clone(m)});
  }catch{return no("INVALID_BACKUP")}
 }
 async function previewRestore(actor,bundle,ids=null){
  if(actor!==A)return no("FORBIDDEN");const v=await verify(bundle);if(!v.ok)return v;
  const src=v.data.parsed.records;if(ids!==null&&(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(x=>!src.some(r=>r.id===x))))return no("VALIDATION_ERROR");
  const wanted=new Set(ids===null?src.map(x=>x.id):ids);let changed=true;while(changed){changed=false;for(const r of src.filter(x=>wanted.has(x.id)))for(const ref of r.refs)if(!wanted.has(ref)){wanted.add(ref);changed=true}}
  const rows=src.filter(r=>wanted.has(r.id)),collisions=rows.filter(r=>target(state,r.id)).map(r=>r.id);
  return ok({selected:rows.map(x=>x.id),dependencies:ids===null?[]:rows.filter(x=>!ids.includes(x.id)).map(x=>x.id),collisions,baseGeneration:state.generation,full:ids===null,canRestore:collisions.length===0});
 }
 async function restore(actor,bundle,selection,expectedGeneration){
  if(actor!==A)return no("FORBIDDEN");if(busy)return no("BUSY");busy=true;
  try{const p=await previewRestore(actor,bundle,selection);if(!p.ok)return p;if(expectedGeneration!==state.generation)return no("STALE_GENERATION");if(!p.data.canRestore)return no("COLLISION");
   const v=await verify(bundle);if(!v.ok)return v;const data=v.data.parsed,rows=data.records.filter(r=>p.data.selected.includes(r.id)),next=clone(state),media=new Map(originals);
   const needed=new Set([...rows.flatMap(r=>r.attachmentIds),...archiveMedia([data.history.filter(h=>p.data.selected.includes(h.recordId)),data.conflicts.filter(h=>p.data.selected.includes(h.recordId))])]);if(selection===null)for(const k of bundle.entries.keys())if(k.startsWith("media/"))needed.add(k.slice(6,-4));
   for(const id of needed){const b=bundle.entries.get("media/"+id+".bin"),h=await hash(b),old=media.get(id);if(old&&old.sha256!==h)return no("COLLISION");media.set(id,{id,bytes:new Uint8Array(b),sha256:h})}
   next.records.push(...clone(rows));if(selection===null){if(state.records.length||state.history.length||state.conflicts.length||Object.keys(state.settings).length)return no("FULL_RESTORE_REQUIRES_EMPTY");next.history=clone(data.history);next.conflicts=clone(data.conflicts);next.settings=clone(data.settings)}
   else{next.history.push(...clone(data.history.filter(h=>p.data.selected.includes(h.recordId))));next.conflicts.push(...clone(data.conflicts.filter(h=>p.data.selected.includes(h.recordId))))}
   next.generation++;if(fault){fault=false;return no("WRITE_FAILED")}state=next;originals=media;return ok({generation:next.generation,restored:rows.length});
  }finally{busy=false}
 }
 function csv(){const esc=x=>{let s=String(x??"");if(/^[\s\u0000-\u001f]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};return ["id,type,title,revision,deletedAt",...state.records.map(r=>[r.id,r.type,r.title,r.revision,r.deletedAt].map(esc).join(","))].join("\r\n")}
 return {mode:"SYNTHETIC_ONLY",seed,list,softDelete:(a,q)=>change(a,q,"delete"),restoreTrash:(a,q)=>change(a,q,"restore"),purgePlan,capacity,backup,verify,previewRestore,restore,csv,snapshot:()=>clone(state),failNext:()=>fault=true};
}
export {createRetention};
