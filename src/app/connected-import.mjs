// Local-only review of synthetic Markdown/ZIP; only individually approved text is sent.
import {archivePath,scanMarkdown} from "../p09/import.mjs";
import {readImportZip,MAX_INPUT,MAX_ENTRY,MAX_ENTRIES} from "../p09/import-archive.mjs";
const no=code=>({ok:false,code}),clone=x=>JSON.parse(JSON.stringify(x)),encoder=new TextEncoder();
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
const secretLike=s=>/(?:password|passwd|api[_ -]?key|secret|token|パスワード|暗証番号|認証情報|秘密鍵)\s*[:：=]|-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:ghp_|github_pat_|sk_live_|AKIA)[A-Za-z0-9_]{12,}/i.test(s);
function createConnectedImport(data,{digest=sha}={}){
 let items=[],meta=null,epoch=0,busy=false,batching=false;
 function clear(){epoch++;items=[];meta=null}
 function available(){return data.mode==="CONNECTED_SYNTHETIC_ONLY"&&data.state().phase==="ready"}
 function list(){return meta?{...meta,candidates:clone(items)}:null}
 async function load(file){
  if(!available())return no("REFRESH_REQUIRED");if(busy||batching)return no("BUSY");
  if(!file||typeof file.name!=="string"||!Number.isSafeInteger(file.size)||file.size<1||file.size>MAX_INPUT||typeof file.arrayBuffer!=="function")return no("IMPORT_SIZE_LIMIT");
  const lower=file.name.toLowerCase();if(!lower.endsWith(".md")&&!lower.endsWith(".zip"))return no("IMPORT_FILE_TYPE");
  busy=true;const e=epoch,actor=data.actor;
  try{
   const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length!==file.size)return no("IMPORT_SIZE_MISMATCH");
   let entries;
   if(lower.endsWith(".zip"))entries=await readImportZip(bytes);
   else{const p=archivePath(file.name);if(!p||p.includes("/")||/[:%?#]/.test(p)||bytes.length>MAX_ENTRY)return no("UNSAFE_ENTRY");entries=new Map([[p,{bytes,compressedBytes:bytes.length}]])}
   const inventory={items:[...entries].map(([path,x])=>({path,byteSize:x.bytes.length,compressedBytes:x.compressedBytes}))};
   const aliases=Object.fromEntries(data.list("cat").map(c=>[c.name,c.id])),next=[];
   for(const [sourcePath,entry] of entries){
    if(!sourcePath.toLowerCase().endsWith(".md"))continue;
    const raw=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(entry.bytes);
    const sourceHash=await digest(entry.bytes);
    const parsed=scanMarkdown({sourcePath,raw,inventory,aliases,sourceHash,reviewedForSecrets:true});
    if(!parsed.ok)return no(parsed.code);
    for(const c of parsed.data.candidates){
     if(next.length>=MAX_ENTRIES)return no("IMPORT_CANDIDATE_LIMIT");
     const blocked=secretLike(c.raw)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(c.raw)||c.raw.length>50000;
     // A candidate blocked by the local safety screen exposes neither text nor metadata.
     if(blocked){next.push({id:"blocked-"+next.length,state:"blocked"});continue}
     const id="migration-"+await digest(encoder.encode(JSON.stringify([sourcePath,c.start,c.end,c.raw])));
     next.push({id,sourcePath,raw:c.raw,date:c.date,catIds:c.catIds,weights:c.weights,attachments:c.attachments,flags:c.flags,requiresTextOnly:c.attachments.length>0||c.flags.includes("LINK_REVIEW"),state:"unreviewed",recordId:null});
    }
   }
   if(!next.length)return no("NO_MARKDOWN");
   if(e!==epoch||!available()||data.actor!==actor)return no("CANCELLED");
   items=next;meta={entryCount:entries.size,sourceBytes:bytes.length,actor};return {ok:true,data:list()};
  }catch(err){return no(["ZIP_SIZE_LIMIT","INVALID_ZIP","UNSAFE_ENTRY","ZIP_NAME_ENCODING","AMBIGUOUS_PATH","ZIP_CRC_MISMATCH","ZIP_SIZE_MISMATCH"].includes(err.message)?err.message:"IMPORT_READ_FAILED")}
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
 async function commitOne(id){
  if(!available()||meta?.actor!==data.actor)return no("REFRESH_REQUIRED");if(busy)return no("BUSY");
  const row=items.find(x=>x.id===id);
  if(!row||!["approved","imported"].includes(row.state))return no("REVIEW_REQUIRED");
  if(row.state==="imported")return {ok:true,data:{id:row.recordId}};
  const e=epoch;busy=true;
  try{
   // Stable source-block operation ID survives page reloads, network ambiguity and
   // retries. Existing gateway rejects reuse for another actor or different payload.
   const z=await data.save("note",{title:"移行・未整理（架空）",scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:row.raw},null,row.id);
   if(e!==epoch)return no("CANCELLED");
   if(!z.ok)return z;
   const recordId=z.item?.id??z.data?.id;if(typeof recordId!=="string")return no("INVALID_RESPONSE");
   row.state="imported";row.recordId=recordId;return {...z,data:{id:recordId}};
  }finally{busy=false}
 }
 function summary(){
  return {total:items.length,imported:items.filter(x=>x.state==="imported").length,blocked:items.filter(x=>x.state==="blocked").length,attachmentsPending:items.filter(x=>x.state!=="imported"&&x.state!=="blocked"&&x.requiresTextOnly).length,remaining:items.filter(x=>x.state!=="imported"&&x.state!=="blocked"&&!x.requiresTextOnly).length};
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
    if(row.state==="imported"||row.state==="blocked"||row.requiresTextOnly)continue;
    row.state="approved";
    const z=await commitOne(row.id);
    if(e!==epoch)return no("CANCELLED");
    if(!z.ok)return result(z.code);
    try{onProgress(summary())}catch{}
    if(z.refreshRequired||!available())return result("REFRESH_REQUIRED");
   }
   const s=summary();return result(s.imported===s.total?"OK":"IMPORT_INCOMPLETE");
  }finally{batching=false}
 }
 return {load,list,review,commit,commitAll,summary,clear};
}
export {createConnectedImport};
