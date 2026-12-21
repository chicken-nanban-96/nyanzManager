import {mediaStore} from "./media.mjs?v=0.1.15";
import {makeZip,readZip} from "./zip.mjs";
import {createRetention} from "../p07/retention.mjs?v=0.1.30";
import {createImportModel} from "../p09/import-model.mjs";
const clone=x=>JSON.parse(JSON.stringify(x));
function createMaintenance(data,{uuid=()=>crypto.randomUUID(),now=()=>new Date().toISOString(),digest=async b=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join(""),encode=s=>new TextEncoder().encode(s),decode=b=>new TextDecoder("utf-8",{fatal:true}).decode(b)}={}){
 const actor=data.actor,make=()=>createRetention({uuid,now,digest,encode,decode}),imports=createImportModel();let bundle=null,preview=null,job=null;const imported=new Map();
 function mediaIds(value){const ids=new Set();function walk(x){if(!x||typeof x!=="object")return;if(typeof x.attachmentId==="string")ids.add(x.attachmentId);for(const v of Object.values(x))walk(v)}walk(value);return [...ids]}
 function projection(){
  const all=data.allRecords(),ids=new Set(all.map(r=>r.id)),media=new Map();
  const retain=id=>{if(media.has(id))return;const bytes=mediaStore.bytes(id)||(["sample-photo","sample-pdf","sample-video"].includes(id)?encode("SYNTHETIC REFERENCE ONLY: "+id):null);if(!bytes)throw Error("UNSUPPORTED_MEDIA");media.set(id,{id,bytes})};
  const project=r=>{
   const attachmentIds=mediaIds(r);attachmentIds.forEach(retain);
   const refs=[r.catId,r.hospitalId,r.examinationTypeId,r.folderId,r.parentId,r.previousMembershipId,r.membershipId,r.from?.id,r.to?.id,r.type==="tagAssignment"?r.target?.id:null,...(r.cats||[]).map(x=>x.catId),...(r.scope?.catIds||[]),...(r.tagIds||[]),...(r.purposes||[]).map(x=>x.purposeId),...(r.benefits||[]).map(x=>x.examinationTypeId)].filter(Boolean);
   if(refs.some(id=>!ids.has(id)))throw Error("INVALID_REFERENCE");
   return {id:r.id,type:r.type,revision:r.revision,title:data.title(r)||data.names[r.type]||r.type,body:clone(r),attachmentIds,refs:[...new Set(refs)],deletedAt:r.deletedAt??null,deletedBy:r.deletedBy??null};
  };
  const rows=all.map(project),archive=data.archiveHistory(),history=archive.history.map(h=>({...h,before:h.before?project(h.before):null,after:h.after?project(h.after):null})),conflicts=archive.conflicts;
  for(const id of mediaIds(conflicts))retain(id);
  return {rows,media:[...media.values()],history,conflicts};
 }
 async function backup(){const x=make(),p=projection(),s=await x.seed(p.rows,p.media,{personal:data.settings()},p.conflicts,p.history);if(!s.ok)return s;const b=await x.backup(actor);if(b.ok){bundle=b.data;preview=null}return b.ok?{ok:true,data:summary()}:b}
 function summary(){return bundle?{manifest:clone(bundle.manifest),count:bundle.manifest.entries.length,bytes:bundle.manifest.entries.reduce((n,x)=>n+x.byteSize,0)}:null}
 async function verify(){if(!bundle)return {ok:false,code:"NO_BACKUP"};return (await make().verify(bundle)).ok?{ok:true}:{ok:false,code:"VERIFY_FAILED"}}
 async function restorePreview(){if(!bundle)return {ok:false,code:"NO_BACKUP"};const sandbox=make(),p=await sandbox.previewRestore(actor,bundle);if(!p.ok)return p;const z=await sandbox.restore(actor,bundle,null,p.data.baseGeneration);if(z.ok)preview={restored:z.data.restored,records:sandbox.list(actor).data.length,trash:sandbox.list(actor,true).data.length,history:sandbox.snapshot().history.length,conflicts:sandbox.snapshot().conflicts.length};return z.ok?{ok:true,data:clone(preview)}:z}
 function importStart(){
  const sourceHash="a".repeat(64),sourcePath="sample/notes.md",entries=[{path:sourcePath,size:1000,compressedSize:500,sha256:"b".repeat(64),type:"file"}];
  const o=imports.open(actor,{sourceHash,entries});if(!o.ok)return o;job=o.data.jobId;
  const samples=["# 2026/12/01\nソラの架空メモ 4.3kg\n\n原文の空行を保持。","# 日付不明\n架空の観察記録\n![資料](missing.pdf)"];
  for(let i=0;i<samples.length;i++){const r=imports.stage(actor,job,{sourcePath,index:i,text:samples[i],classification:"safe",catNames:data.list("cat").map(x=>x.name)});if(!r.ok)return r}
  imports.stage(actor,job,{sourcePath,index:2,text:"",classification:"exclude"});return {ok:true,data:importList()}
 }
 function importList(){if(!job)return null;const r=imports.list(actor,job);return r.ok?{...r.data,candidates:r.data.candidates.map(c=>({...c,actualRecordId:imported.get(c.id)||null}))}:null}
 function review(id,{skip=false,allowMissing=false}={}){const c=importList()?.candidates.find(x=>x.id===id);if(!c)return {ok:false,code:"NOT_FOUND"};return imports.review(actor,job,id,{revision:c.revision,type:"unclassified",fields:{},allowMissing,skip})}
 function commit(id){const c=importList()?.candidates.find(x=>x.id===id);if(!c||!["approved","imported"].includes(c.state))return {ok:false,code:"NOT_APPROVED"};if(imported.has(id))return {ok:true,data:{id:imported.get(id)}};
  // Preserve original text in a real app note; classification and attachments remain unlinked.
  const r=data.save("note",{title:"移行・未整理（架空）",scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:c.originalText},null,"migration-"+id);
  if(!r.ok)return r;const z=imports.commit(actor,job,[id]);if(!z.ok)return z;imported.set(id,r.item.id);return {ok:true,data:{id:r.item.id}}
 }
 async function zip(){if(!bundle)return {ok:false,code:"NO_BACKUP"};const pinned=bundle,v=await make().verify(pinned);if(!v.ok)return v;const entries=new Map(pinned.entries);entries.set("manifest.json",encode(JSON.stringify(pinned.manifest,null,2)));return {ok:true,data:makeZip(entries,encode)}}
 async function zipRoundTrip(){const z=await zip();if(!z.ok)return z;try{const entries=readZip(z.data,decode),manifest=JSON.parse(decode(entries.get("manifest.json")));entries.delete("manifest.json");const restored={manifest,entries},sandbox=make(),v=await sandbox.verify(restored);if(!v.ok)return v;const p=await sandbox.previewRestore(actor,restored);if(!p.ok)return p;const result=await sandbox.restore(actor,restored,null,p.data.baseGeneration);return result.ok?{ok:true,data:{restored:result.data.restored,history:sandbox.snapshot().history.length,conflicts:sandbox.snapshot().conflicts.length,bytes:z.data.length}}:result}catch{return {ok:false,code:"INVALID_ZIP"}}}
 return {backup,summary,verify,zip,zipRoundTrip,restorePreview,preview:()=>clone(preview),importStart,importList,review,commit};
}
export {createMaintenance};
