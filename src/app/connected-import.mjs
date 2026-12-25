// Synthetic Markdown/ZIP migration; bulk registration preserves verified attachment bytes.
import {archivePath,scanMarkdown} from "../p09/import.mjs";
import {readImportZip,openImportZip,MAX_INPUT,MAX_ENTRY,MAX_ENTRIES,MAX_ARCHIVE,MAX_ARCHIVE_ENTRIES,MAX_ORIGINAL} from "../p09/import-archive.mjs";
import {detectMedia} from "./media.mjs";
const no=code=>({ok:false,code}),clone=x=>JSON.parse(JSON.stringify(x)),encoder=new TextEncoder();
const manifestPath="nyanz-import-manifest.json",exact=(x,keys)=>!!x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const sourceDate=x=>x===null||typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
async function readSourceManifest(entries){
 const result=new Map(),entry=entries.get(manifestPath);if(!entry)return result;
 if(entry.byteSize>2*1024*1024)throw Error("IMPORT_MANIFEST_INVALID");
 let obj;try{obj=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(await entry.read()))}catch{throw Error("IMPORT_MANIFEST_INVALID")}
 if(!exact(obj,["schema","notes"])||obj.schema!=="nyanz-import-v1"||!Array.isArray(obj.notes)||obj.notes.length>10000)throw Error("IMPORT_MANIFEST_INVALID");
 for(const n of obj.notes){
  if(!exact(n,["path","sha256","title","createdAt","updatedAt"])||archivePath(n.path)!==n.path||!n.path.toLowerCase().endsWith(".md")||!entries.has(n.path)||result.has(n.path)||typeof n.sha256!=="string"||!/^[a-f0-9]{64}$/.test(n.sha256)||typeof n.title!=="string"||!n.title||n.title.length>1024||/[\u0000-\u001f\u007f]/.test(n.title)||!sourceDate(n.createdAt)||!sourceDate(n.updatedAt)||n.createdAt!==null&&n.updatedAt!==null&&n.createdAt>n.updatedAt)throw Error("IMPORT_MANIFEST_INVALID");
  result.set(n.path,n);
 }
 return result;
}
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
const secretLike=s=>/(?:^|\n)[ \t]*(?:ID|PW|ログインID|ユーザーID|パスワード)[ \t]*[:=]/i.test(s.normalize("NFKC"))||/(?:password|passwd|api[_ -]?key|secret|token|パスワード|暗証番号|認証情報|秘密鍵)\s*[:：=]|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:ghp_|github_pat_|sk_live_|AKIA)[A-Za-z0-9_]{12,}/i.test(s);
// Explicit credential-note titles require review even when the body lacks labels.
const credentialTitle=s=>typeof s==="string"&&s.normalize("NFKC").split("/").some(p=>/(?:アカウント(?:情報)?|ログイン(?:情報|設定)|認証情報|パスワード(?:一覧|管理)?)(?:\.[a-z0-9]+)?$/i.test(p.trim()));
// AppleDouble companion data is not a medical original. Only classify an
// unreferenced, paired v2 sidecar with Finder metadata and an empty resource fork.
// Unknown entries, nonempty resource forks and unpaired files remain unmatched.
async function pairedMetadata(path,entries,referenced){
 const parts=path.split("/"),name=parts.at(-1);
 if(!name.startsWith("._")||name.length<=2||referenced.has(path))return false;
 const target=[...(parts[0]==="__MACOSX"?parts.slice(1,-1):parts.slice(0,-1)),name.slice(2)].join("/");
 const entry=entries.get(path);
 if(!entries.has(target)||entry.byteSize<82||entry.byteSize>1024*1024)return false;
 const b=await entry.read(),v=new DataView(b.buffer,b.byteOffset,b.byteLength);
 if(v.getUint32(0)!==0x00051607||v.getUint32(4)!==0x00020000||v.getUint16(24)!==2)return false;
 const fields=new Map();
 for(let i=0;i<2;i++){const p=26+i*12,id=v.getUint32(p),offset=v.getUint32(p+4),length=v.getUint32(p+8);if(fields.has(id)||offset<50||offset+length>b.length)return false;fields.set(id,{offset,length})}
 const finder=fields.get(9),resource=fields.get(2);
 return !!finder&&!!resource&&finder.offset===50&&finder.length>=32&&finder.offset+finder.length===b.length&&resource.offset===b.length&&resource.length===0;
}
function createConnectedImport(data,{digest=sha}={}){
 let items=[],meta=null,originals=new Map(),epoch=0,busy=false,batching=false,queue=null,queueRunning=false;
 function clearCurrent(){items=[];meta=null;originals.clear()}
 function clear(){epoch++;queue=null;clearCurrent()}
 function available(){return data.mode==="CONNECTED_SYNTHETIC_ONLY"&&data.state().phase==="ready"}
 function list({offset=0,limit=items.length,unmatchedLimit=10000}={}){if(!meta)return null;const {unmatched,...other}=meta;return {...clone(other),unmatched:unmatched.slice(0,unmatchedLimit),candidateCount:items.length,candidates:clone(items.slice(offset,offset+limit))}}
 async function loadOne(file,{onProgress=()=>{}}={}){
  if(!available())return no("REFRESH_REQUIRED");if(busy||batching)return no("BUSY");
  if(!file||typeof file.name!=="string"||!Number.isSafeInteger(file.size)||file.size<0||file.size>MAX_ARCHIVE||typeof file.arrayBuffer!=="function")return no("IMPORT_SIZE_LIMIT");
  const lower=file.name.toLowerCase();if(!lower.endsWith(".md")&&!lower.endsWith(".zip"))return no("IMPORT_FILE_TYPE");
  busy=true;const e=epoch,actor=data.actor;
  try{
   let entries;
   const lazy=lower.endsWith(".zip")&&typeof file.slice==="function";
   if(lazy)entries=await openImportZip(file);
   else{
    if(file.size>MAX_INPUT)return no("IMPORT_SIZE_LIMIT");
    const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length!==file.size)return no("IMPORT_SIZE_MISMATCH");
    let old;if(lower.endsWith(".zip"))old=await readImportZip(bytes);
    else{const p=archivePath(file.name);if(!p||p.includes("/")||/[:%?#]/.test(p)||bytes.length>MAX_ENTRY)return no("UNSAFE_ENTRY");old=new Map([[p,{bytes,compressedBytes:bytes.length}]])}
    entries=new Map([...old].map(([p,x])=>[p,{byteSize:x.bytes.length,compressedBytes:x.compressedBytes,fileModifiedAt:null,read:async()=>x.bytes}]));
   }
   const metadata=await readSourceManifest(entries);
   const inventory={items:[...entries].map(([path,x])=>({path,byteSize:x.byteSize,compressedBytes:x.compressedBytes}))};
   const eligible=new Map(),limits=typeof data.mediaLimits==="function"?data.mediaLimits():{maxFile:12*1024*1024,maxCommittedBytes:24*1024*1024,maxCommittedCount:100};let textUnits=0;
   async function supported(path){
    if(eligible.has(path))return eligible.get(path);
    const x=entries.get(path);if(!x||x.byteSize<1||x.byteSize>Math.min(MAX_ORIGINAL,limits.maxFile))return false;
    const ok=!!detectMedia(await x.read());eligible.set(path,ok);return ok;
   }
   const aliases=Object.fromEntries(data.list("cat").map(c=>[c.name,c.id])),next=[],referenced=new Set();
   const noteFileCount=[...entries.keys()].filter(p=>p.toLowerCase().endsWith(".md")).length;let readNotes=0;
   for(const [sourcePath,entry] of entries){
    if(!sourcePath.toLowerCase().endsWith(".md"))continue;
    if(e!==epoch||!available()||data.actor!==actor)return no("CANCELLED");
    if(entry.byteSize>MAX_ENTRY)return no("IMPORT_NOTE_SIZE_LIMIT");
    const sourceBytes=await entry.read(),raw=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(sourceBytes);
    textUnits+=raw.length;if(textUnits>16*1024*1024)return no("IMPORT_TEXT_LIMIT");
    const sourceHash=await digest(sourceBytes),provided=metadata.get(sourcePath);
    if(provided&&provided.sha256!==sourceHash)return no("IMPORT_MANIFEST_MISMATCH");
    const originalTitle=provided?.title??(sourcePath.split("/").at(-1).replace(/\.md$/i,"")||"移行・未整理（架空）");
    const visitSource=/(?:病院[メめ][モも]|診察[メめ][モも]|通院記録|診療記録)/.test(originalTitle)||/^#{1,6}[ \t　]+[▼●・]?[ \t　]*診察[メめ][モも][ \t　]*\r?$/m.test(raw);
    const parsed=scanMarkdown({sourcePath,raw,inventory,aliases,sourceHash,reviewedForSecrets:true,visitSource,sourceTitle:originalTitle});
    if(!parsed.ok)return no(parsed.code);
    for(const c of raw===""?[{start:0,end:0,raw:"",date:null,catIds:[],weights:[],attachments:[],flags:[]}]:parsed.data.candidates){
     if(next.length>=(lazy?MAX_ARCHIVE_ENTRIES:MAX_ENTRIES))return no("IMPORT_CANDIDATE_LIMIT");
     for(const a of c.attachments)if(a.status==="found")referenced.add(a.path);
     const blocked=credentialTitle(sourcePath)||credentialTitle(originalTitle)||secretLike(c.raw)||secretLike(sourcePath)||secretLike(originalTitle)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(c.raw)||c.raw.length>50000;
     // A candidate blocked by the local safety screen exposes neither text nor metadata.
     if(blocked){next.push({id:"blocked-"+next.length,state:"blocked"});continue}
     const id="migration-"+await digest(encoder.encode(JSON.stringify([sourcePath,c.start,c.end,c.raw])));
     for(const a of c.attachments)a.attachable=a.status==="found"&&await supported(a.path);
     const canAttach=c.attachments.length>0&&c.attachments.every(a=>a.attachable)&&!c.flags.includes("LINK_REVIEW");
     next.push({id,sourcePath,importSource:{path:sourcePath,sourceHash,start:c.start,end:c.end,originalTitle,createdAt:provided?.createdAt??null,updatedAt:provided?.updatedAt??null,fileModifiedAt:entry.fileModifiedAt??null},fileModifiedAt:entry.fileModifiedAt??null,start:c.start,raw:c.raw,date:c.date,catIds:c.catIds,explicitCatIds:c.explicitCatIds??[],weights:c.weights,visitPlan:c.visitPlan??null,medicalPlan:c.medicalPlan??null,recordType:c.visitPlan?"visit":c.medicalPlan?.kind??"note",attachments:c.attachments,flags:c.flags,requiresTextOnly:c.attachments.length>0||c.flags.includes("LINK_REVIEW"),canAttach:!!canAttach,state:"unreviewed",recordId:null});
    }
    readNotes++;try{onProgress({readNotes,noteFileCount})}catch{}
   }
   if(e!==epoch||!available()||data.actor!==actor)return no("CANCELLED");
   const allOriginalPaths=[...entries.keys()].filter(p=>p!==manifestPath&&!p.toLowerCase().endsWith(".md")),originalPaths=[],archiveMetadata=[],unmatched=[];
   for(const p of allOriginalPaths){
    if(e!==epoch||!available()||data.actor!==actor)return no("CANCELLED");
    if(await pairedMetadata(p,entries,referenced))archiveMetadata.push(p);else originalPaths.push(p);
   }
   // Preserve an unlinked original as its own note, never guess its parent
   // note. A reference from a blocked or incomplete note is not an orphan.
   for(const sourcePath of originalPaths.filter(p=>!referenced.has(p))){
    if(e!==epoch||!available()||data.actor!==actor)return no("CANCELLED");
    if(credentialTitle(sourcePath)||secretLike(sourcePath)){if(next.length>=(lazy?MAX_ARCHIVE_ENTRIES:MAX_ENTRIES))return no("IMPORT_CANDIDATE_LIMIT");next.push({id:"blocked-"+next.length,state:"blocked"});continue}
    if(!(await supported(sourcePath))){unmatched.push(sourcePath);continue}
    if(next.length>=(lazy?MAX_ARCHIVE_ENTRIES:MAX_ENTRIES))return no("IMPORT_CANDIDATE_LIMIT");
    const entry=entries.get(sourcePath),sourceHash=await digest(await entry.read()),originalTitle=sourcePath.split("/").at(-1),id="migration-file-"+await digest(encoder.encode(JSON.stringify([sourcePath,sourceHash])));
    next.push({id,sourcePath,orphanOriginal:true,importSource:{path:sourcePath,sourceHash,start:0,end:0,originalTitle,createdAt:null,updatedAt:null,fileModifiedAt:entry.fileModifiedAt??null},fileModifiedAt:entry.fileModifiedAt??null,start:0,raw:"",date:null,catIds:[],weights:[],attachments:[{path:sourcePath,status:"found",attachable:true,offset:0,length:0,token:""}],flags:[],requiresTextOnly:true,canAttach:true,state:"unreviewed",recordId:null});
   }
   if(!next.length&&!unmatched.length)return no("NO_MARKDOWN");
   const sourceKey=x=>JSON.stringify([x.path,x.sourceHash,x.start,x.end]);
   const knownSources=new Map((typeof data.allRecords==="function"?data.allRecords():data.list("note")).filter(n=>n.importSource).map(n=>[sourceKey(n.importSource),n]));
   const drugNames=new Set(data.list("medicine").map(r=>r.name.normalize("NFKC").trim().toLowerCase()));
   for(const row of next)if(row.importSource){
    const prior=knownSources.get(sourceKey(row.importSource));row.resumeCandidate=!!prior;
    if(prior){row.recordType=prior.type;continue}
    if(["appointment","examinationPlan"].includes(row.recordType)){
     const name=row.medicalPlan.hospitalName,match=name?data.list("hospital").filter(h=>h.name.normalize("NFKC").trim()===name.normalize("NFKC").trim()):[];
     if(name&&match.length!==1||row.recordType==="appointment"&&!name){row.recordType="note";row.scheduleReview=true}
    }
    if(row.recordType==="medicine"){const name=row.medicalPlan.name.normalize("NFKC").trim().toLowerCase();if(drugNames.has(name)){row.recordType="note";row.duplicateMedicine=true}else drugNames.add(name)}
   }
   const requiredPaths=new Set(next.filter(r=>r.state!=="blocked").flatMap(r=>r.attachments.filter(a=>a.attachable).map(a=>a.path)));
   const sum=paths=>[...paths].reduce((n,p)=>n+entries.get(p).byteSize,0);
   const requiredBytes=sum(requiredPaths),capacity={noteFileCount,archiveMetadataCount:archiveMetadata.length,archiveMetadataBytes:sum(archiveMetadata),originalCount:originalPaths.length,originalBytes:sum(originalPaths),requiredCount:requiredPaths.size,requiredBytes,largestOriginalBytes:originalPaths.reduce((n,p)=>Math.max(n,entries.get(p).byteSize),0),serverOriginalCountLimit:limits.maxCommittedCount,serverOriginalBytesLimit:limits.maxCommittedBytes,serverOriginalFileLimit:limits.maxFile,exceedsCurrentServer:requiredPaths.size>limits.maxCommittedCount||requiredBytes>limits.maxCommittedBytes};
   items=next;originals=entries;meta={entryCount:entries.size,sourceBytes:file.size,actor,capacity,unmatched};return {ok:true,data:list({limit:30,unmatchedLimit:50})};
  }catch(err){return no(["ZIP_SIZE_LIMIT","INVALID_ZIP","UNSAFE_ENTRY","ZIP_NAME_ENCODING","AMBIGUOUS_PATH","ZIP_CRC_MISMATCH","ZIP_SIZE_MISMATCH","ENTRY_SIZE_LIMIT","IMPORT_MANIFEST_INVALID"].includes(err.message)?err.message:"IMPORT_READ_FAILED")}
  finally{busy=false}
 }
 function review(id,{confirmed=false,allowTextOnly=false,skip=false}={}){
  if(!available()||meta?.actor!==data.actor||busy||batching)return no("REFRESH_REQUIRED");
  const row=items.find(x=>x.id===id);if(!row||["imported","blocked"].includes(row.state))return no("NOT_REVIEWABLE");
  if(skip){row.state="skipped";return {ok:true}}
  if(confirmed!==true)return no("SECRET_REVIEW_REQUIRED");
  if(row.requiresTextOnly&&allowTextOnly!==true)return no("ATTACHMENT_REVIEW_REQUIRED");
  row.state="approved";return {ok:true}
 }
 async function ensureFolder(sourcePath,e){
  const parts=sourcePath.split("/").slice(0,-1);let parentId=null;
  for(const [index,name] of parts.entries()){
   if(!name.trim()||name.trim()!==name||name.length>200)return no("IMPORT_FOLDER_NAME");
   if(e!==epoch||!available())return no("REFRESH_REQUIRED");
   const matches=data.list("folder").filter(f=>f.parentId===parentId&&f.name===name);
   if(matches.length>1)return no("IMPORT_FOLDER_AMBIGUOUS");
   if(matches.length===1){parentId=matches[0].id;continue}
   const op="import-folder-"+await digest(encoder.encode(JSON.stringify([parts.slice(0,index+1),parentId])));
   if(e!==epoch||!available())return no("REFRESH_REQUIRED");
   const z=await data.save("folder",{name,parentId},null,op);
   if(e!==epoch)return no("CANCELLED");if(!z.ok)return z;
   if(z.refreshRequired||!available())return no("REFRESH_REQUIRED");
   const id=z.item?.id??z.data?.id;
   const saved=data.get("folder",id);
   if(!saved||saved.name!==name||saved.parentId!==parentId)return no("IMPORT_FOLDER_CHANGED");
   parentId=id;
  }
  return {ok:true,data:parentId};
 }
 // Read-back verification uses the authoritative save result and the current
 // connected projection. It deliberately does not overwrite later user edits.
 // Every available original is matched to its stable reference; this is not
 // a substitute for a separate full-byte readback on the actual Drive.
 function verifyStored(row,type,record,expected){
  if(!record||record.type!==type||JSON.stringify(record.importSource)!==JSON.stringify(row.importSource))return false;
  const text=(ranges,uncertain=false)=>{
   let out="";
   for(const range of ranges){let cursor=range.start;for(const a of row.attachments){const at=a.offset-row.start,end=at+a.length;
    if(at<range.start||at>=range.end&&!(row.orphanOriginal&&at===0))continue;
    out+=row.raw.slice(cursor,end);cursor=end;if(!a.attachable)out+=" 【元のメモに添付あり・原本未取得】";
   }out+=row.raw.slice(cursor,range.end)}
   if(uncertain&&!row.attachments.length&&row.flags.includes("LINK_REVIEW"))out+="\n【元のメモに添付の可能性あり・原本未確認】";
   return out;
  };
  const actual=type==="visit"?[...(record.commonAttachments??[]),...(record.cats??[]).flatMap(c=>c.attachments??[])]:record.attachments??[];
  if(JSON.stringify(actual.map(a=>[a.id,a.attachmentId]).sort())!==JSON.stringify(expected.slice().sort()))return false;
  if(type==="visit"){
   const v=row.visitPlan;if(!v||record.date?.value!==v.date||record.cats?.length!==v.cats.length||data.text(record.commonBody)!==text(v.commonRanges,true))return false;
   return v.cats.every(c=>{const x=record.cats.find(y=>y.catId===c.catId);return x&&x.weightGrams===c.weightGrams&&(x.regularCheck??null)===c.regularCheck&&data.text(x.body)===text(c.ranges)});
  }
  if(data.text(type==="medicine"?record.memo:record.body)!==text([{start:0,end:row.raw.length}],true))return false;
  const p=row.medicalPlan;
  if(type==="examination")return !!p&&record.catId===p.catId&&record.date?.value===p.date&&JSON.stringify(record.importPeriod??null)===JSON.stringify(p.period??null);
  if(type==="appointment")return !!p&&record.scheduled?.date===p.date&&record.scheduled?.time===p.time&&JSON.stringify(record.scope?.catIds)===JSON.stringify(p.catIds);
  if(type==="examinationPlan")return !!p&&record.catId===p.catId&&record.plannedDate?.value===p.date;
  return true;
 }
 function acknowledge(row,record,expected,bulk){
  row.recordId=record?.id??null;
  if(!bulk){row.verification="legacy";return true}
  if(!verifyStored(row,row.recordType,record,expected)){row.verification="mismatch";return false}
  row.verification="verified";
  if(available()){
   const current=data.get(row.recordType,record.id);
   row.currentState=!current?"not_visible":current.revision===record.revision?"same":"edited";
  }else row.currentState="refresh_required";
  return true;
 }
 async function commitOne(id,bulk=false){
  if(!available()||meta?.actor!==data.actor)return no("REFRESH_REQUIRED");if(busy)return no("BUSY");
  const row=items.find(x=>x.id===id);
  if(!row||!["approved","imported"].includes(row.state))return no("REVIEW_REQUIRED");
  if(row.state==="imported")return {ok:true,data:{id:row.recordId}};
  const e=epoch;busy=true;
  try{
   // Stable source-block operation ID survives page reloads, network ambiguity and
   // retries. Existing gateway rejects reuse for another actor or different payload.
   const type=bulk?row.recordType||"note":"note";let body=row.raw;const uploaded=[];
   // A candidate may contain more originals than fit in the server's temporary
   // upload area. Commit each original to an owner-private import checkpoint
   // first; preserve the candidate as ONE record and keep the original bytes.
   const draftId="import-stage-"+row.id,paths=new Set(row.attachments.filter(a=>a.attachable).map(a=>a.path));
   const limits=typeof data.mediaLimits==="function"?data.mediaLimits():{},stageLimit=limits.maxStageBytes??24*1024*1024;
   const existing=()=>data.importCheckpoints?.items?.().find(x=>x.id===draftId);
   let checkpoint=bulk?existing():null;
   const checkpointValid=r=>r?.value?.kind==="migration-media-v1"&&r.value.operationId===row.id&&Array.isArray(r.value.originals)&&r.value.originals.every(a=>typeof a?.attachmentId==="string"&&a.attachmentId.startsWith("local-"+meta.actor+"-imp-"));
   if(checkpoint&&!checkpointValid(checkpoint))return no("OPERATION_MISMATCH");
   const useCheckpoint=bulk&&(!!checkpoint||[...paths].reduce((n,p)=>n+(originals.get(p)?.byteSize??0),0)>stageLimit);
   if(useCheckpoint&&(!data.importCheckpoints?.save||!data.importCheckpoints?.remove))return no("IMPORT_STAGE_UNAVAILABLE");
   async function keepOriginal(attachmentId){
    if(!useCheckpoint)return;
    const saved=existing();if(saved&&!checkpointValid(saved))throw Error("OPERATION_MISMATCH");
    if(saved?.value.originals.some(a=>a.attachmentId===attachmentId)){checkpoint=saved;return}
    const value={kind:"migration-media-v1",operationId:row.id,originals:[...(saved?.value.originals??[]),{attachmentId}]};
    const z=await data.importCheckpoints.save(draftId,saved?.revision??0,value);
    if(!z.ok)throw Error(z.code);if(e!==epoch||!available()||z.refreshRequired)throw Error("REFRESH_REQUIRED");
    checkpoint=existing();if(!checkpointValid(checkpoint)||!checkpoint.value.originals.some(a=>a.attachmentId===attachmentId))throw Error("IMPORT_STAGE_UNVERIFIED");
   }
   async function finishCheckpoint(){
    const saved=bulk?existing():null;
    if(!saved)return {ok:true};
    if(!checkpointValid(saved))return no("OPERATION_MISMATCH");
    if(e!==epoch||!available())return no("REFRESH_REQUIRED");
    const z=await data.importCheckpoints.remove(draftId,saved.revision);
    if(z.ok&&z.refreshRequired)return {...z,refreshRequired:true};
    return z;
   }
   // Only the authoritative successful operation result can prove a prior import.
   // Do not overwrite edits or resurrect deleted notes on resume.
   if(bulk&&row.resumeCandidate&&typeof data.operationStatus==="function"){
    const prior=await data.operationStatus(row.id);if(e!==epoch)return no("CANCELLED");
    if(!prior.ok&&prior.code!=="NOT_FOUND")return prior;
    if(prior.ok){const saved=prior.data?.result;if(!saved?.ok)return no("OPERATION_MISMATCH");const n=saved.data;
     if(n?.type!==type||typeof n.id!=="string"||JSON.stringify(n.importSource)!==JSON.stringify(row.importSource))return no("OPERATION_MISMATCH");
     const expected=[];for(const [index,a] of row.attachments.entries()){if(!a.attachable)continue;const entry=originals.get(a.path);if(!entry)return no("MISSING_ATTACHMENT");const h=await digest(await entry.read()),uploadId="imp-"+await digest(encoder.encode(JSON.stringify([a.path,h])));expected.push([row.id+"-"+index,"local-"+meta.actor+"-"+uploadId])}
     const actual=type==="visit"?[...n.commonAttachments,...n.cats.flatMap(c=>c.attachments)]:n.attachments??[];if(JSON.stringify(actual.map(a=>[a.id,a.attachmentId]).sort())!==JSON.stringify(expected.sort()))return no("OPERATION_MISMATCH");
     if(e!==epoch||!available())return no("CANCELLED");if(!acknowledge(row,n,expected,true))return no("IMPORT_VERIFY_FAILED");const finished=await finishCheckpoint();if(!finished.ok||finished.refreshRequired)return finished.refreshRequired?no("REFRESH_REQUIRED"):finished;row.state="imported";row.recordId=n.id;row.recordType=type;return {ok:true,data:{id:n.id},resumed:true};
    }
   }
   async function buildBody(ranges,markUncertain=false){
    const attachments=[],paragraphs=[{type:"paragraph",content:[]}];
    const append=text=>{const lines=text.split("\n");for(let j=0;j<lines.length;j++){if(j)paragraphs.push({type:"paragraph",content:[]});if(lines[j])paragraphs.at(-1).content.push({type:"text",text:lines[j]})}};
    for(const range of ranges){
     let cursor=range.start;
     for(const [index,a] of row.attachments.entries()){
      const at=a.offset-row.start,end=at+a.length;
      if(at<range.start||at>=range.end&&!(row.orphanOriginal&&at===0))continue;
      if(end<cursor||end>range.end)throw Error("INVALID_ATTACHMENT_POSITION");
      append(row.raw.slice(cursor,end));cursor=end;
      if(!a.attachable){append(" 【元のメモに添付あり・原本未取得】");continue}
      const original=originals.get(a.path);if(!original)throw Error("MISSING_ATTACHMENT");const b=await original.read();
      const hash=await digest(b),uploadId="imp-"+await digest(encoder.encode(JSON.stringify([a.path,hash])));
      if(e!==epoch||!available())throw Error("CANCELLED");
      const z=await data.media.add({name:a.path.split("/").at(-1),size:b.length,type:"application/octet-stream",importActor:meta.actor,arrayBuffer:async()=>b.slice().buffer},{stableUploadId:uploadId});
      if(e!==epoch)throw Error("CANCELLED");if(!z.ok)throw Error(z.code);
      if(useCheckpoint)await keepOriginal(z.data.id);
      const useId=row.id+"-"+index;
      uploaded.push([useId,z.data.id]);
      attachments.push({id:useId,attachmentId:z.data.id,placement:"inline",displayMode:"preview",previewSize:"medium",displayName:a.path.split("/").at(-1)});
      paragraphs.at(-1).content.push({type:"attachment",attrs:{useId}});
     }
     append(row.raw.slice(cursor,range.end));
    }
    if(markUncertain&&!row.attachments.length&&row.flags.includes("LINK_REVIEW"))append("\n【元のメモに添付の可能性あり・原本未確認】");
    return {value:{editorSchemaVersion:1,doc:{type:"doc",content:paragraphs}},attachments};
   }
   let fields;
   if(type==="visit"){
    const v=row.visitPlan,cats=[];
    for(const c of v.cats){const {ranges,...other}=c;cats.push({...other,body:await buildBody(ranges)})}
    // Only identify a hospital from the source title, never a hospital mentioned in clinical prose.
    const hospitals=data.list("hospital").filter(h=>h.name&&row.importSource.originalTitle.includes(h.name));
    fields={date:v.date,hospitalId:hospitals.length===1?hospitals[0].id:null,doctorKind:"none",doctorName:"",cats,commonBody:await buildBody(v.commonRanges,true),importSource:row.importSource};
   }else if(["examination","concern","medicine","appointment","examinationPlan"].includes(type)){
    const v=row.medicalPlan;if(!v)return no("OPERATION_MISMATCH");
    if(row.requiresTextOnly)body=await buildBody([{start:0,end:row.raw.length}],true);
    if(type==="examination"||type==="examinationPlan"){
     const matches=data.list("examinationType").filter(x=>x.name.normalize("NFKC")===v.examName.normalize("NFKC"));if(matches.length>1)return no("IMPORT_EXAM_TYPE_AMBIGUOUS");let exam=matches[0];
     if(!exam){const op="import-examtype-"+await digest(encoder.encode(v.examName.normalize("NFKC")));const z=await data.save("examinationType",{name:v.examName,memo:""},null,op);if(!z.ok)return z;if(z.refreshRequired||!available())return no("REFRESH_REQUIRED");exam=z.item??z.data;if(!exam?.id)return no("INVALID_RESPONSE")}
     const hospitals=data.list("hospital").filter(h=>h.name&&row.importSource.originalTitle.includes(h.name));
     const suffix=v.date;
     if(type==="examinationPlan"){
      const hs=v.hospitalName?data.list("hospital").filter(h=>h.name.normalize("NFKC").trim()===v.hospitalName.normalize("NFKC").trim()):[];
      if(v.hospitalName&&hs.length!==1)return no("IMPORT_HOSPITAL_CHANGED");
      fields={catId:v.catId,hospitalId:hs[0]?.id??null,examinationTypeId:exam.id,plannedDate:{value:v.date,precision:"day",estimated:false},title:(v.examName+" "+v.date).slice(0,200),body,importSource:row.importSource};
     }else fields={catId:v.catId,date:v.date,hospitalId:hospitals.length===1?hospitals[0].id:null,examinationTypeId:exam.id,title:(v.examName+" "+suffix).slice(0,200),body,importSource:row.importSource,...(v.period?{importPeriod:v.period}:{})};
    }else if(type==="appointment"){
     const hs=data.list("hospital").filter(h=>h.name.normalize("NFKC").trim()===v.hospitalName.normalize("NFKC").trim());if(hs.length!==1)return no("IMPORT_HOSPITAL_CHANGED");
     fields={scope:{mode:"selected",catIds:v.catIds},hospitalId:hs[0].id,date:v.date,time:v.time,doctor:{kind:"none",name:""},purposeIds:[],purposeText:"",body,importSource:row.importSource};
    }else if(type==="concern")fields={scope:{mode:v.catIds.length?"selected":"none",catIds:v.catIds},title:(v.title||v.name).slice(0,200),body,status:"unconfirmed",statusReason:"",lineSent:false,importSource:row.importSource};
    else fields={name:v.name.slice(0,200),memo:body,importSource:row.importSource};
   }else{
    if(bulk&&row.requiresTextOnly)body=await buildBody([{start:0,end:row.raw.length}],true);
    const title=bulk?((row.orphanOriginal?"未関連資料："+row.importSource.originalTitle:row.duplicateMedicine?"お薬資料："+row.medicalPlan.name:row.importSource.originalTitle).slice(0,200)||"移行・未整理（架空）"):"移行・未整理（架空）";
    let folderId=null;if(bulk){const f=await ensureFolder(row.sourcePath,e);if(!f.ok)return f;folderId=f.data}
    const ids=bulk?row.explicitCatIds??[]:[];fields={title,scope:{mode:ids.length?"selected":"none",catIds:ids},hospitalId:null,folderId,tagIds:[],body,...(bulk?{importSource:row.importSource}:{})};
   }
   if(e!==epoch||!available())return no("REFRESH_REQUIRED");
   const z=await data.save(type,fields,null,row.id);
   if(e!==epoch)return no("CANCELLED");
   if(!z.ok)return z;
   const record=z.item??z.data,recordId=record?.id;if(typeof recordId!=="string")return no("INVALID_RESPONSE");
   row.recordType=type;if(bulk)row.resumeCandidate=true;
   if(!acknowledge(row,record,uploaded,bulk))return no("IMPORT_VERIFY_FAILED");
   // Keep the confirmed record even if cleanup needs a later retry. Re-enter
   // through the operation ledger rather than sending a new record mutation.
   if(bulk)row.resumeCandidate=true;
   if(!z.refreshRequired&&available()){
    const finished=await finishCheckpoint();if(!finished.ok||finished.refreshRequired)return finished.refreshRequired?no("REFRESH_REQUIRED"):finished;
   }else if(useCheckpoint)return no("REFRESH_REQUIRED");
   row.state="imported";row.recordId=recordId;row.recordType=type;return {...z,data:{id:recordId}};
  }catch(err){return no(typeof err.message==="string"&&/^[A-Z][A-Z0-9_]{1,70}$/.test(err.message)?err.message:"IMPORT_READ_FAILED")}finally{busy=false}
 }
 function summary(){
  const open=items.filter(x=>x.state!=="blocked"),imported=open.filter(x=>x.state==="imported"),byType={};
  for(const r of imported)byType[r.recordType]=(byType[r.recordType]||0)+1;
  return {total:items.length,imported:imported.length,blocked:items.length-open.length,attachmentsPending:open.filter(x=>x.requiresTextOnly&&!x.canAttach).length,remaining:open.length-imported.length,unmatched:meta?.unmatched.length??0,verified:imported.filter(r=>r.verification==="verified").length,verificationFailed:open.filter(r=>r.verification==="mismatch").length,edited:imported.filter(r=>r.currentState==="edited").length,notVisible:imported.filter(r=>r.currentState==="not_visible").length,attachmentReferences:open.reduce((n,r)=>n+r.attachments.length,0),missingReferences:open.reduce((n,r)=>n+r.attachments.filter(a=>!a.attachable).length,0),uncertainReferences:open.filter(r=>!r.attachments.length&&r.flags.includes("LINK_REVIEW")).length,byType};
 }
 async function commit(id){return batching?no("BUSY"):commitOne(id)}
 async function commitAll({confirmed=false,onProgress=()=>{}}={}){
  if(!available()||meta?.actor!==data.actor)return no("REFRESH_REQUIRED");
  if(busy||batching)return no("BUSY");if(confirmed!==true)return no("SECRET_REVIEW_REQUIRED");
  const e=epoch,actor=data.actor;batching=true;
  const result=(code)=>({ok:code==="OK",code,data:summary()});
  try{
   for(const row of items){
    if(e!==epoch||!available()||data.actor!==actor)return result("REFRESH_REQUIRED");
    if(row.state==="imported"||row.state==="blocked")continue;
    row.state="approved";
    const z=await commitOne(row.id,true);
    if(e!==epoch)return no("CANCELLED");
    if(!z.ok)return result(z.code);
    try{onProgress(summary())}catch{}
    if(z.refreshRequired||!available())return result("REFRESH_REQUIRED");
   }
   const s=summary();return result(s.imported===s.total&&s.unmatched===0&&s.attachmentsPending===0?"OK":"IMPORT_INCOMPLETE");
  }finally{batching=false}
 }
 // File-backed multi-archive queue: retain File handles, not all archive contents.
 // At most one archive is indexed/previewed at a time. Stable per-record operation
 // IDs provide idempotent recovery when the same files are selected again.
 async function load(file,options={}){
  if(queueRunning)return no("BUSY");
  const z=await loadOne(file,options);if(z.ok)queue=null;return z;
 }
 function batchState(){
  if(!queue)return null;
  return {fileCount:queue.files.length,index:queue.index,loaded:queue.loaded,completed:queue.results.length,results:clone(queue.results)};
 }
 async function loadMany(files,{onProgress=()=>{}}={}){
  if(queueRunning||busy||batching)return no("BUSY");
  if(!Array.isArray(files)||!files.length||files.length>100||files.some(f=>!f||typeof f.name!=="string"||!/\.(?:zip|md)$/i.test(f.name)||!Number.isSafeInteger(f.size)||f.size<0||f.size>MAX_ARCHIVE||typeof f.arrayBuffer!=="function"))return no("IMPORT_FILE_TYPE");
  if(files.length===1)return load(files[0],{onProgress});
  queueRunning=true;const e=epoch;
  try{
   const z=await loadOne(files[0],{onProgress:p=>onProgress({...p,fileIndex:0,fileCount:files.length})});
   if(e!==epoch)return no("CANCELLED");
   if(z.ok)queue={files:[...files],index:0,loaded:true,results:[]};
   return z;
  }finally{queueRunning=false}
 }
 async function commitBatch({confirmed=false,onProgress=()=>{},onReadProgress=()=>{}}={}){
  if(!queue)return commitAll({confirmed,onProgress});
  if(!available())return no("REFRESH_REQUIRED");if(queueRunning||busy||batching)return no("BUSY");if(confirmed!==true)return no("SECRET_REVIEW_REQUIRED");
  const q=queue,e=epoch,actor=data.actor;queueRunning=true;
  const valid=()=>queue===q&&e===epoch&&available()&&data.actor===actor;
  const result=code=>({ok:code==="OK",code,data:batchState()});
  try{
   while(q.index<q.files.length){
    if(!valid())return result("REFRESH_REQUIRED");
    if(!q.loaded){
     clearCurrent();
     const loaded=await loadOne(q.files[q.index],{onProgress:p=>onReadProgress({...p,fileIndex:q.index,fileCount:q.files.length})});
     if(!valid())return result("REFRESH_REQUIRED");if(!loaded.ok)return result(loaded.code);
     q.loaded=true;
    }
    const z=await commitAll({confirmed:true,onProgress:s=>onProgress({...s,fileIndex:q.index,fileCount:q.files.length})});
    if(!valid())return result("REFRESH_REQUIRED");
    // Missing originals/blocked candidates remain visible in the file result,
    // but do not stop unrelated archives. Unknown writes and hard errors stop.
    if(!z.ok&&(z.code!=="IMPORT_INCOMPLETE"||z.data?.remaining!==0))return result(z.code);
    q.results.push({index:q.index,code:z.code,...summary()});q.index++;
    if(q.index<q.files.length){q.loaded=false;clearCurrent()}
   }
   return result(q.results.some(r=>r.code!=="OK")?"IMPORT_INCOMPLETE":"OK");
  }finally{queueRunning=false}
 }
 function report(){
  if(!meta&&!queue)return null;
  const batch=batchState();
  // Keep only aggregate rows for completed archives, not every source body.
  // The current archive has per-candidate source/record references for checking.
  return {schema:"nyanz-import-audit-v1",generatedAt:new Date().toISOString(),scope:"source-and-record-reference-check",originalBytesReReadAfterSave:false,fileCount:batch?.fileCount??1,completedFiles:batch?.completed??(summary().remaining===0?1:0),completed:batch?.results??[],current:meta?{fileIndex:batch?Math.min(batch.index,batch.fileCount-1):0,summary:summary(),records:items.map(r=>r.state==="blocked"?{state:"blocked"}:{sourcePath:r.sourcePath,sourceStart:r.importSource.start,sourceEnd:r.importSource.end,recordType:r.recordType,recordId:r.recordId,state:r.state,verification:r.verification??null,currentState:r.currentState??null,missingReferences:r.attachments.filter(a=>!a.attachable).length})}:null};
 }
 return {load,loadMany,batchState,commitBatch,list,review,commit,commitAll,summary,report,clear};
}
export {createConnectedImport};
