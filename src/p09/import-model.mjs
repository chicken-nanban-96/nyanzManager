function createImportModel({members=["fixture-admin","fixture-member"]}={}){
 const jobs=new Map(),committed=new Map();let seq=0;
 const ok=data=>({ok:true,data}),fail=code=>({ok:false,code}),copy=x=>JSON.parse(JSON.stringify(x)),hash=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
 const allowed=new Set(["visit","examination","concern","note","unclassified"]);
 function path(s){if(typeof s!=="string"||!s||s.length>1024||/[\x00-\x1f\x7f\\:%?#]/.test(s)||s.startsWith("/")||s.split("/").some(x=>!x||x==="."||x===".."))return null;return s.normalize("NFC")}
 function inventory(entries,{maxBytes=2*1024**3,maxEntries=50000,maxRatio=200}={}){
  if(!Array.isArray(entries)||entries.length>maxEntries)return fail("ENTRY_LIMIT");const map=new Map();let total=0;
  for(const e of entries){const p=path(e?.path);if(!p||map.has(p)||e.type!=="file"||!Number.isSafeInteger(e.size)||e.size<0||!Number.isSafeInteger(e.compressedSize)||e.compressedSize<0||e.size>Math.max(1,e.compressedSize)*maxRatio||!hash(e.sha256))return fail("UNSAFE_ENTRY");total+=e.size;if(total>maxBytes)return fail("SIZE_LIMIT");map.set(p,{path:p,size:e.size,sha256:e.sha256})}return ok({entries:[...map.values()],total})}
 function open(user,{sourceHash,entries}){if(!members.includes(user))return fail("FORBIDDEN");if(!hash(sourceHash))return fail("INVALID_HASH");const inv=inventory(entries);if(!inv.ok)return inv;const old=[...jobs.values()].find(j=>j.user===user&&j.sourceHash===sourceHash);if(old){if(JSON.stringify(old.entries)!==JSON.stringify(inv.data.entries))return fail("SOURCE_MISMATCH");return ok({jobId:old.id,resumed:true})}
 const id="job-"+ ++seq;jobs.set(id,{id,user,sourceHash,entries:inv.data.entries,blocks:new Map(),excluded:0});return ok({jobId:id,resumed:false})}
 const get=(u,id)=>jobs.get(id)?.user===u?jobs.get(id):null;
 function stage(user,id,{sourcePath,index,text,classification,catNames=[]}){const j=get(user,id);if(!j)return fail("FORBIDDEN");const p=path(sourcePath);if(!p||!p.toLowerCase().endsWith(".md")||!j.entries.some(e=>e.path===p)||!Number.isSafeInteger(index)||index<0||!["safe","exclude","uncertain"].includes(classification))return fail("INVALID_BLOCK");
 const key=JSON.stringify([p,index]);if(j.blocks.has(key)){const existing=j.blocks.get(key);return existing.state==="excluded"&&classification==="exclude"?ok({excluded:true,resumed:true}):existing.originalText===text&&classification==="safe"?ok(copy(existing)):fail("BLOCK_MISMATCH")}
 if(classification==="uncertain")return fail("SCREENING_REQUIRED");if(classification==="exclude"){j.blocks.set(key,{state:"excluded"});j.excluded++;return ok({excluded:true})}
 if(typeof text!=="string"||text.length>1000000||!Array.isArray(catNames)||catNames.some(x=>typeof x!=="string"||!x))return fail("INVALID_BLOCK");
 // Conservative secondary screen only; explicit human/isolated screening required.
 if(/(?:password|passwd|api[_ -]?key|secret|token|パスワード|暗証番号|認証情報)\s*[:：=]/i.test(text))return fail("SCREENING_REQUIRED");
 const headings=[...text.matchAll(/^\s{0,3}#{1,6}[ \t]+([^\r\n]+)/gm)].map(m=>m[1]);
 const dates=headings.flatMap(s=>[...s.matchAll(/(?:\d{4}[年/.-]\d{1,2}(?:[月/.-]\d{1,2}日?)?|\d{1,2}月\d{1,2}日)[?？]?/g)].map(m=>m[0]));
 const cats=catNames.filter(x=>text.includes(x));
 const weights=[...text.matchAll(/(\d+(?:\.\d+)?)\s*(kg|g)(?![A-Za-z])/gi)].map(m=>({raw:m[0],offset:m.index}));
 const base=p.includes("/")?p.slice(0,p.lastIndexOf("/")+1):"";
 const attachments=[...text.matchAll(/!?\[[^\]\r\n]*\]\(([^)\r\n]+)\)/g)].map(m=>{let ref=m[1],decoded;try{decoded=decodeURIComponent(ref)}catch{decoded=""}const np=path(base+decoded);const local=decoded&&!/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(decoded)&&!decoded.split("/").includes("..");const match=local&&np?j.entries.find(e=>e.path===np):null;return {sourceRef:ref,placementKey:String(m.index),normalizedRelativePath:local?np:null,state:match?"matched":"missing",sourceHash:match?.sha256??null}});
 const uncertainties=["分類・日付・猫・病院は確認が必要"];if(!dates.length)uncertainties.push("日付不明");if(!cats.length)uncertainties.push("猫不明");if(attachments.some(x=>x.state==="missing"))uncertainties.push("欠落参照あり");
 const originKey=JSON.stringify([j.sourceHash,p,index]);const c={id:"candidate-"+ ++seq,sourceBlockKey:key,originKey,sourceOrder:index,originalText:text,proposedType:"unclassified",proposedFields:{dates,cats,weights},uncertainties,attachments,state:"unreviewed",revision:1,duplicateOf:committed.get(originKey)?.targetRef??null};
 j.blocks.set(key,c);return ok(copy(c))}
 function list(user,id){const j=get(user,id);if(!j)return fail("FORBIDDEN");return ok({candidates:copy([...j.blocks.values()].filter(c=>c.state!=="excluded")),excluded:j.excluded})}
 function review(user,id,cid,{revision,type,fields={},allowMissing=false,skip=false}){const j=get(user,id);if(!j)return fail("FORBIDDEN");const c=[...j.blocks.values()].find(x=>x.id===cid);if(!c)return fail("NOT_FOUND");if(c.state==="imported"||c.revision!==revision)return fail("STALE_REVISION");if(!allowed.has(type)||typeof allowMissing!=="boolean"||typeof skip!=="boolean"||!fields||typeof fields!=="object"||Array.isArray(fields))return fail("INVALID_REVIEW");if(!skip&&!allowMissing&&c.attachments.some(x=>x.state==="missing"))return fail("MISSING_ATTACHMENTS");c.reviewed={type,fields:copy(fields),allowMissing};c.state=skip?"skipped":"approved";c.revision++;return ok(copy(c))}
 function commit(user,id,cids){const j=get(user,id);if(!j)return fail("FORBIDDEN");if(!Array.isArray(cids)||new Set(cids).size!==cids.length)return fail("INVALID_SELECTION");const cs=cids.map(cid=>[...j.blocks.values()].find(x=>x.id===cid));if(cs.some(c=>!c||!["approved","imported"].includes(c.state)))return fail("NOT_APPROVED");const results=[];
 for(const c of cs){const existing=committed.get(c.originKey);if(existing){c.state="imported";c.targetRef=existing.targetRef;results.push({id:c.id,state:"already_imported",targetRef:c.targetRef});continue}const targetRef={type:c.reviewed.type,id:"record-"+ ++seq};committed.set(c.originKey,{targetRef,originalText:c.originalText,attachments:copy(c.attachments)});c.state="imported";c.targetRef=targetRef;results.push({id:c.id,state:"imported",targetRef})}return ok(results)}
 return {inventory,open,stage,list,review,commit};
}
export {createImportModel};
