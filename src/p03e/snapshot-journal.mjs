// Offline integration prototype. Trusted server-generated fixture snapshots ONLY.
// No client endpoint, no auth/session state, no Drive calls, no real user records.
const groups={domain:["cat","hospital","visit","chartNumber"],medical:["medicine","examinationType","appointmentPurpose","examination","concern","appointment","membership","examinationPlan","calendarEvent","benefitUse","relation"],notes:["folder","tag","template","note"]};
const clone=x=>JSON.parse(JSON.stringify(x)),plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x),exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x),gen=x=>Number.isSafeInteger(x)&&x>=0,actors=["fixture-admin","fixture-member"],digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
function validateSnapshot(s){
 if(!exact(s,["schemaVersion","mode","domain","medical","notes","notifications"])||s.schemaVersion!==2||s.mode!=="SYNTHETIC_ONLY")throw Error("SCHEMA_MISMATCH");
 const map=new Map();
 const n=s.notifications;if(!exact(n,["generation","sequence","settings","inbox"])||!gen(n.generation)||!gen(n.sequence)||!exact(n.settings,actors)||!exact(n.inbox,actors))throw Error("INTEGRITY_ERROR");
 const nids=new Set();for(const a of actors){if(!plain(n.settings[a])||!Array.isArray(n.inbox[a]))throw Error("INTEGRITY_ERROR");for(const [k,p] of Object.entries(n.settings[a])){if(!exact(p,["app","push","leadMinutes"])||typeof p.app!=="boolean"||typeof p.push!=="boolean"||!gen(p.leadMinutes)||p.leadMinutes>525600)throw Error("INTEGRITY_ERROR")}for(const r of n.inbox[a]){if(!plain(r)||r.userId!==a||!id(r.id)||nids.has(r.id)||!id(r.kind)||!plain(r.delivery)||!Number.isFinite(Date.parse(r.createdAt))||r.readAt!==null&&!Number.isFinite(Date.parse(r.readAt)))throw Error("INTEGRITY_ERROR");nids.add(r.id)}}
 for(const [k,types] of Object.entries(groups)){
  const m=s[k],rows=k==="domain"?"shards":"records",ops=k==="domain"?"operations":"ops";
  if(!exact(m,["generation",rows,"history","conflicts",ops,...(k==="notes"?["settings"]:[])])||!gen(m.generation)||!exact(m[rows],types)||!Array.isArray(m.history)||!Array.isArray(m.conflicts)||!plain(m[ops]))throw Error("INTEGRITY_ERROR");
  for(const t of types){
   if(!Array.isArray(m[rows][t]))throw Error("INTEGRITY_ERROR");
   for(const r of m[rows][t]){if(!plain(r)||r.type!==t||!id(r.id)||map.has(r.id)||!gen(r.revision)||r.revision<1||!actors.includes(r.createdBy)||!actors.includes(r.updatedBy))throw Error("INTEGRITY_ERROR");map.set(r.id,r)}
  }
  for(const [op,entry] of Object.entries(m[ops])){if(!id(op)||!plain(entry)||typeof entry.signature!=="string"||!plain(entry.result))throw Error("INTEGRITY_ERROR");let sig;try{sig=JSON.parse(entry.signature)}catch{throw Error("INTEGRITY_ERROR")}if(!actors.includes(sig.actor))throw Error("INTEGRITY_ERROR")}
 }
 if(!exact(s.notes.settings,actors))throw Error("INTEGRITY_ERROR");
 for(const a of actors){const p=s.notes.settings[a];if(!plain(p)||!gen(p.revision)||!plain(p.appearance)||!Array.isArray(p.favorites)||!Array.isArray(p.notePins))throw Error("INTEGRITY_ERROR")}
 const ref=(v,t)=>{if(v==null)return;if(!id(v)||!map.has(v)||t&&map.get(v).type!==t)throw Error("INVALID_REFERENCE")};
 for(const r of map.values()){
  ref(r.catId,"cat");ref(r.hospitalId,"hospital");ref(r.examinationTypeId,"examinationType");ref(r.folderId,"folder");ref(r.parentId,"folder");ref(r.previousMembershipId,"membership");ref(r.membershipId,"membership");
  for(const c of r.cats||[])ref(c.catId,"cat");for(const c of r.scope?.catIds||[])ref(c,"cat");for(const t of r.tagIds||[])ref(t,"tag");for(const p of r.purposes||[])ref(p.purposeId,"appointmentPurpose");for(const b of r.benefits||[])ref(b.examinationTypeId,"examinationType");
  if(r.type==="relation"){if(!r.from||!r.to)throw Error("INVALID_REFERENCE");ref(r.from.id,r.from.type);ref(r.to.id,r.to.type)}
  if(r.type==="benefitUse"&&!map.get(r.membershipId)?.benefits.some(b=>b.id===r.benefitId))throw Error("INVALID_REFERENCE");
 }
 for(const k of Object.keys(groups))for(const h of s[k].history){if(!plain(h)||!id(h.recordId)||!map.has(h.recordId)||h.after?.id!==h.recordId||h.after?.type!==map.get(h.recordId).type||h.before&&h.before.id!==h.recordId)throw Error("INTEGRITY_ERROR")}
 // Only named fixture references: local originals need their own transactional port first.
 function walk(x){if(!x||typeof x!=="object")return;if(Object.hasOwn(x,"attachmentId")&&!["sample-photo","sample-pdf","sample-video"].includes(x.attachmentId))throw Error("MEDIA_NOT_CONNECTED");for(const v of Object.values(x))walk(v)}
 walk(s);return true;
}
function createSnapshotJournal({backend,hash,byteSize,mode,maxBytes=2*1024*1024}){
 if(mode!=="SYNTHETIC_ONLY")throw Error("DISABLED");
 const ok=data=>({ok:true,data}),no=code=>({ok:false,code}),kinds=[...Object.keys(groups),"notifications"];
 const code=e=>["BUSY","INTEGRITY_ERROR","INVALID_REFERENCE","SCHEMA_MISMATCH","MEDIA_NOT_CONNECTED","SIZE_LIMIT","WRITE_FAILED"].includes(e.message)?e.message:"MAINTENANCE";
 function read(ref){if(!exact(ref,["key","sha256","bytes"])||!id(ref.key)||!digest(ref.sha256)||!gen(ref.bytes)||ref.bytes>maxBytes)throw Error("INTEGRITY_ERROR");const t=backend.getBlob(ref.key);if(typeof t!=="string"||byteSize(t)!==ref.bytes||hash(t)!==ref.sha256)throw Error("INTEGRITY_ERROR");return t}
 function put(v){const t=JSON.stringify(v),bytes=byteSize(t);if(bytes>maxBytes)throw Error("SIZE_LIMIT");const ref={key:backend.putBlob(t),sha256:hash(t),bytes};if(read(ref)!==t)throw Error("INTEGRITY_ERROR");return ref}
 function load(){const h=backend.readHead();if(!exact(h,["generation","manifest"])||!gen(h.generation))throw Error("INTEGRITY_ERROR");const m=JSON.parse(read(h.manifest));if(!exact(m,["schemaVersion","generation","parts"])||m.schemaVersion!==2||m.generation!==h.generation||!exact(m.parts,kinds))throw Error("INTEGRITY_ERROR");const s={schemaVersion:2,mode:"SYNTHETIC_ONLY"};for(const k of kinds){const part=JSON.parse(read(m.parts[k]));if(!exact(part,["kind","generation","state"])||part.kind!==k||part.generation!==h.generation)throw Error("INTEGRITY_ERROR");s[k]=part.state}validateSnapshot(s);return {generation:h.generation,snapshot:s}}
 function locked(fn){try{return backend.withLock(fn)}catch(e){return no(code(e))}}
 function publish(s,generation){validateSnapshot(s);const parts={};for(const k of kinds)parts[k]=put({kind:k,generation,state:s[k]});const h={generation,manifest:put({schemaVersion:2,generation,parts})};try{backend.writeHead(h)}catch{try{if(JSON.stringify(backend.readHead())===JSON.stringify(h)){load();return ok({generation})}}catch{}return no("OUTCOME_UNKNOWN")}try{if(JSON.stringify(backend.readHead())!==JSON.stringify(h))return no("OUTCOME_UNKNOWN");load()}catch{return no("OUTCOME_UNKNOWN")}return ok({generation})}
 function initialize(s){return locked(()=>backend.readHead()===null?publish(s,0):no("ALREADY_INITIALIZED"))}
 function readCurrent(){return locked(()=>ok(load()))}
 // Called only with trusted model-generated state, not a client-supplied snapshot.
 function commit(s,expectedGeneration){return locked(()=>{const old=load();if(!gen(expectedGeneration)||old.generation!==expectedGeneration)return no("STALE_GENERATION");validateSnapshot(s);for(const k of kinds)if(s[k].generation<old.snapshot[k].generation)return no("STALE_GENERATION");if(JSON.stringify(s)===JSON.stringify(old.snapshot))return ok({generation:old.generation});return publish(s,old.generation+1)})}
 return {initialize,readCurrent,commit};
}
export {validateSnapshot,createSnapshotJournal};
