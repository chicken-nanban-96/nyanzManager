// Synthetic Markdown/ZIP migration; bulk registration preserves verified attachment bytes.
import {archivePath,scanMarkdown} from "../p09/import.mjs";
import {readImportZip,openImportZip,MAX_INPUT,MAX_ENTRY,MAX_ENTRIES,MAX_ARCHIVE,MAX_ARCHIVE_ENTRIES,MAX_ORIGINAL} from "../p09/import-archive.mjs";
import {detectMedia} from "./media.mjs";
const no=code=>({ok:false,code}),clone=x=>JSON.parse(JSON.stringify(x)),encoder=new TextEncoder();
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
const secretLike=s=>/(?:password|passwd|api[_ -]?key|secret|token|パスワード|暗証番号|認証情報|秘密鍵)\s*[:：=]|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:ghp_|github_pat_|sk_live_|AKIA)[A-Za-z0-9_]{12,}/i.test(s);
function createConnectedImport(data,{digest=sha}={}){
 let items=[],meta=null,originals=new Map(),epoch=0,busy=false,batching=false;
 function clear(){epoch++;items=[];meta=null;originals.clear()}
 function available(){return data.mode==="CONNECTED_SYNTHETIC_ONLY"&&data.state().phase==="ready"}
 function list(){return meta?{...meta,candidates:clone(items)}:null}
 async function load(file){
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
   const inventory={items:[...entries].map(([path,x])=>({path,byteSize:x.byteSize,compressedBytes:x.compressedBytes}))};
   const eligible=new Map();let textUnits=0;
   async function supported(path){
    if(eligible.has(path))return eligible.get(path);
    const x=entries.get(path);if(!x||x.byteSize<1||x.byteSize>MAX_ORIGINAL)return false;
    const ok=!!detectMedia(await x.read());eligible.set(path,ok);return ok;
   }
   const aliases=Object.fromEntries(data.list("cat").map(c=>[c.name,c.id])),next=[],referenced=new Set();
   for(const [sourcePath,entry] of entries){
    if(!sourcePath.toLowerCase().endsWith(".md"))continue;
    if(e!==epoch||!available()||data.actor!==actor)return no("CANCELLED");
    if(entry.byteSize>MAX_ENTRY)return no("IMPORT_NOTE_SIZE_LIMIT");
    const sourceBytes=await entry.read(),raw=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(sourceBytes);
    textUnits+=raw.length;if(textUnits>16*1024*1024)return no("IMPORT_TEXT_LIMIT");
    const sourceHash=await digest(sourceBytes);
    const parsed=scanMarkdown({sourcePath,raw,inventory,aliases,sourceHash,reviewedForSecrets:true});
    if(!parsed.ok)return no(parsed.code);
    for(const c of raw===""?[{start:0,end:0,raw:"",date:null,catIds:[],weights:[],attachments:[],flags:[]}]:parsed.data.candidates){
     if(next.length>=(lazy?MAX_ARCHIVE_ENTRIES:MAX_ENTRIES))return no("IMPORT_CANDIDATE_LIMIT");
     for(const a of c.attachments)if(a.status==="found")referenced.add(a.path);
     const blocked=secretLike(c.raw)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(c.raw)||c.raw.length>50000;
     // A candidate blocked by the local safety screen exposes neither text nor metadata.
     if(blocked){next.push({id:"blocked-"+next.length,state:"blocked"});continue}
     const id="migration-"+await digest(encoder.encode(JSON.stringify([sourcePath,c.start,c.end,c.raw])));
     let canAttach=c.attachments.length>0&&!c.flags.includes("LINK_REVIEW");for(const a of c.attachments)if(a.status!=="found"||!(await supported(a.path)))canAttach=false;
     next.push({id,sourcePath,fileModifiedAt:entry.fileModifiedAt??null,start:c.start,raw:c.raw,date:c.date,catIds:c.catIds,weights:c.weights,attachments:c.attachments,flags:c.flags,requiresTextOnly:c.attachments.length>0||c.flags.includes("LINK_REVIEW"),canAttach:!!canAttach,state:"unreviewed",recordId:null});
    }
   }
   if(!next.length)return no("NO_MARKDOWN");
   if(e!==epoch||!available()||data.actor!==actor)return no("CANCELLED");
   items=next;originals=entries;meta={entryCount:entries.size,sourceBytes:file.size,actor,unmatched:[...entries.keys()].filter(p=>!p.toLowerCase().endsWith(".md")&&!referenced.has(p))};return {ok:true,data:list()};
  }catch(err){return no(["ZIP_SIZE_LIMIT","INVALID_ZIP","UNSAFE_ENTRY","ZIP_NAME_ENCODING","AMBIGUOUS_PATH","ZIP_CRC_MISMATCH","ZIP_SIZE_MISMATCH","ENTRY_SIZE_LIMIT"].includes(err.message)?err.message:"IMPORT_READ_FAILED")}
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
 async function commitOne(id,bulk=false){
  if(!available()||meta?.actor!==data.actor)return no("REFRESH_REQUIRED");if(busy)return no("BUSY");
  const row=items.find(x=>x.id===id);
  if(!row||!["approved","imported"].includes(row.state))return no("REVIEW_REQUIRED");
  if(row.state==="imported")return {ok:true,data:{id:row.recordId}};
  const e=epoch;busy=true;
  try{
   // Stable source-block operation ID survives page reloads, network ambiguity and
   // retries. Existing gateway rejects reuse for another actor or different payload.
   let body=row.raw;
   if(bulk&&row.requiresTextOnly){
    if(!row.canAttach)return no("ATTACHMENT_REVIEW_REQUIRED");
    const attachments=[],paragraphs=[{type:"paragraph",content:[]}];let cursor=0;
    const append=text=>{const lines=text.split("\n");for(let j=0;j<lines.length;j++){if(j)paragraphs.push({type:"paragraph",content:[]});if(lines[j])paragraphs.at(-1).content.push({type:"text",text:lines[j]})}};
    for(const [index,a] of row.attachments.entries()){
     const original=originals.get(a.path);if(!original)return no("MISSING_ATTACHMENT");const b=await original.read();
     const hash=await digest(b),uploadId="imp-"+await digest(encoder.encode(JSON.stringify([a.path,hash])));
     if(e!==epoch||!available())return no("CANCELLED");
     const z=await data.media.add({name:a.path.split("/").at(-1),size:b.length,type:"application/octet-stream",importActor:meta.actor,arrayBuffer:async()=>b.slice().buffer},{stableUploadId:uploadId});
     if(e!==epoch)return no("CANCELLED");if(!z.ok)return z;
     const useId=row.id+"-"+index,end=a.offset-row.start+a.length;
     if(end<cursor||end>row.raw.length)return no("INVALID_ATTACHMENT_POSITION");
     append(row.raw.slice(cursor,end));cursor=end;
     attachments.push({id:useId,attachmentId:z.data.id,placement:"inline",displayMode:"preview",previewSize:"medium",displayName:a.path.split("/").at(-1)});
     paragraphs.at(-1).content.push({type:"attachment",attrs:{useId}});
    }
    append(row.raw.slice(cursor));body={value:{editorSchemaVersion:1,doc:{type:"doc",content:paragraphs}},attachments};
   }
   const title=bulk?(row.sourcePath.split("/").at(-1).replace(/\.md$/i,"").slice(0,200)||"移行・未整理（架空）"):"移行・未整理（架空）";
   let folderId=null;
   if(bulk){const f=await ensureFolder(row.sourcePath,e);if(!f.ok)return f;folderId=f.data}
   if(e!==epoch||!available())return no("REFRESH_REQUIRED");
   const z=await data.save("note",{title,scope:{mode:"none",catIds:[]},hospitalId:null,folderId,tagIds:[],body},null,row.id);
   if(e!==epoch)return no("CANCELLED");
   if(!z.ok)return z;
   const recordId=z.item?.id??z.data?.id;if(typeof recordId!=="string")return no("INVALID_RESPONSE");
   row.state="imported";row.recordId=recordId;return {...z,data:{id:recordId}};
  }catch(err){return no(["ZIP_CRC_MISMATCH","ZIP_SIZE_MISMATCH","ENTRY_SIZE_LIMIT","INVALID_ZIP"].includes(err.message)?err.message:"IMPORT_READ_FAILED")}finally{busy=false}
 }
 function summary(){
  return {total:items.length,imported:items.filter(x=>x.state==="imported").length,blocked:items.filter(x=>x.state==="blocked").length,attachmentsPending:items.filter(x=>x.state!=="imported"&&x.state!=="blocked"&&x.requiresTextOnly&&!x.canAttach).length,remaining:items.filter(x=>x.state!=="imported"&&x.state!=="blocked"&&(!x.requiresTextOnly||x.canAttach)).length,unmatched:meta?.unmatched.length??0};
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
    if(row.state==="imported"||row.state==="blocked"||row.requiresTextOnly&&!row.canAttach)continue;
    row.state="approved";
    const z=await commitOne(row.id,true);
    if(e!==epoch)return no("CANCELLED");
    if(!z.ok)return result(z.code);
    try{onProgress(summary())}catch{}
    if(z.refreshRequired||!available())return result("REFRESH_REQUIRED");
   }
   const s=summary();return result(s.imported===s.total&&s.unmatched===0?"OK":"IMPORT_INCOMPLETE");
  }finally{batching=false}
 }
 return {load,list,review,commit,commitAll,summary,clear};
}
export {createConnectedImport};
