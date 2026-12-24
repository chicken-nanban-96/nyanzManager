// One-time, owner-only cleanup of the already migrated live records.
// Add to the existing Apps Script project. Do not run setup or import again.
function nyanzCleanImportedBodies() {
 const result=nyanzCleanImportedBodies_(p03gLiveDeps_());
 console.log(JSON.stringify(result));return result;
}
function nyanzCleanImportedBodies_(d) {
 const no=code=>({ok:false,code});
 try {
  if(d.mode!=="LIVE_PRIVATE"||d.properties.get("P03L_INIT")!=="COMPLETE")return no("NOT_READY");
  const port=createDrivePort(d);
  const j=createP03gJournal_({mode:"LIVE_PRIVATE",backend:port,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,detectMedia:p03gDetectMedia_,compact:true,reuseParts:true,deferMedia:true,...p03gCapacityProfile_(d.properties)});
  const before=j.readCurrent({metadataOnly:true});if(!before.ok)return before;
  const {snapshot,generation,media}=before.data,at=new Date(d.nowMs()).toISOString();
  const plan=nyanzImportedBodyPlan_(snapshot,media,at);
  if(!plan.records)return {ok:true,code:"ALREADY_CLEAN",data:{records:0,removed:0,missing:0,generation}};
  const saved=j.commit(plan.snapshot,generation);if(!saved.ok)return saved;
  const checked=j.readCurrent({metadataOnly:true});if(!checked.ok)return checked;
  const sortedMedia=rows=>rows.slice().sort((a,b)=>a.id.localeCompare(b.id));
  if(checked.data.generation!==saved.data.generation||JSON.stringify(checked.data.snapshot)!==JSON.stringify(plan.snapshot)||JSON.stringify(sortedMedia(checked.data.media))!==JSON.stringify(sortedMedia(media)))return no("READBACK_MISMATCH");
  return {ok:true,code:"BODY_CLEANED",data:{records:plan.records,removed:plan.removed,missing:plan.missing,generation:saved.data.generation}};
 }catch{return no("CLEANUP_FAILED")}
}
function nyanzImportedBodyPlan_(original,media,at){
 const snapshot=JSON.parse(JSON.stringify(original)),byId=new Map(media.map(m=>[m.id,m]));let records=0,removed=0,missing=0;
 const basename=x=>{let s=String(x??"").trim();if(s.startsWith("<")&&s.endsWith(">"))s=s.slice(1,-1);try{s=decodeURIComponent(s)}catch{}return s.split("/").at(-1).normalize("NFC").toLowerCase()};
 const kind=(path,label="")=>{const ext=basename(path).split(".").at(-1);return ext==="pdf"?"PDF":/^(png|jpg|jpeg|gif|heic|heif|avif|webp|tiff?|bmp)$/.test(ext)?"画像":/^(mov|mp4|m4v|avi|webm|3gp)$/.test(ext)?"動画":/^(m4a|mp3|wav|aac)$/.test(ext)?"音声":/pdf/i.test(label)?"PDF":/写真|画像|image|photo/i.test(label)?"画像":/動画|video/i.test(label)?"動画":"添付資料"};
 const mimeKind=m=>m?.mime==="application/pdf"?"PDF":m?.mime?.startsWith("image/")?"画像":m?.mime?.startsWith("video/")?"動画":m?.mime?.startsWith("audio/")?"音声":"添付資料";
 const oldMissing="【元のメモに添付あり・原本未取得】";
 function clean(value,attachments,imported){
  const uses=new Map((attachments||[]).map(a=>[a.id,a])),names=new Set();
  for(const a of uses.values()){const m=byId.get(a.attachmentId);if(m)for(const n of [a.displayName,m.name])if(n)names.add(basename(n))}
  function text(raw,next){
   let changed=false;
   const out=String(raw).replace(/(!?)\[([^\]\r\n]*)\]\((<[^>\r\n]*>|[^)\r\n]+)\)([ \t　]*【元のメモに添付あり・原本未取得】)?|(<(?:img|attachment)\b[^>\r\n]*>)([ \t　]*【元のメモに添付あり・原本未取得】)?/gi,(whole,bang,label,ref,miss,tag,htmlMiss,offset,source)=>{
    if(tag){
     if(/\b(?:src|href)\s*=\s*["'](?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(tag))return whole;
     if(!htmlMiss&&!(imported&&/^<attachment\b/i.test(tag))&&!/\b(?:src|href)\s*=\s*["'](?:\.\/)?Attachments\//i.test(tag))return whole;
     changed=true;missing++;return "【添付資料 原本未取得】";
    }
    let path=ref.startsWith("<")?ref.slice(1,-1):ref;try{path=decodeURIComponent(path)}catch{}
    if(/^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/i.test(path))return whole;
    const exported=/(?:^|\/)Attachments\//i.test(path),name=basename(path),type=kind(path,label),matched=!!name&&names.has(name);
    if(!exported&&!(imported&&(matched||miss)))return whole;
    const adjacent=next&&byId.get(next.attachmentId),paired=exported&&adjacent&&mimeKind(adjacent)===type&&source.slice(offset+whole.length).trim()==="";
    changed=true;
    if(!miss&&(matched||paired)){removed++;return ""}
    missing++;return "【"+type+" 原本未取得】";
   });
   if(!changed)return raw;
   // An export-only line can be removed without leaving whitespace; do not
   // trim other lines or alter user text, dates, or formatting.
   return out;
  }
  if(typeof value==="string")return text(value,null);
  if(!value?.doc)return value;
  function walk(node){
   if(!Array.isArray(node.content))return node;
   const result=[];let changed=false;
   for(let i=0;i<node.content.length;i++){
    const n=node.content[i];
    if(n.type!=="text"){const child=walk(n);result.push(child);if(child!==n)changed=true;continue}
    let end=i,joined=n.text;
    // The importer emits the missing marker as a separate adjacent text node.
    while(end+1<node.content.length&&node.content[end+1].type==="text"&&JSON.stringify(node.content[end+1].marks||[])===JSON.stringify(n.marks||[])){joined+=node.content[++end].text}
    const following=node.content[end+1],next=following?.type==="attachment"?uses.get(following.attrs.useId):null,cleaned=text(joined,next);
    if(cleaned===joined)result.push(...node.content.slice(i,end+1));
    else{changed=true;if(cleaned.trim()||cleaned.includes("\n"))result.push({...n,text:cleaned})}
    i=end;
   }
   if(!changed)return node;
   return {...node,content:result.filter(n=>!(node.type==="doc"&&n.type==="paragraph"&&!n.content.length&& !node.content.includes(n)))};
  }
  const doc=walk(value.doc);return doc===value.doc?value:{...value,doc}
 }
 function editBody(obj,field,uses,imported){if(!Object.hasOwn(obj,field))return;obj[field]=clean(obj[field],uses,imported)}
 for(const [group,rows] of [["domain","shards"],["medical","records"],["notes","records"]]){
  const g=snapshot[group];let modified=false;
  for(const list of Object.values(g[rows])){
   for(let i=0;i<list.length;i++){
    const before=list[i],r=JSON.parse(JSON.stringify(before)),imported=!!r.importSource;
    editBody(r,"body",r.attachments||[],imported);editBody(r,"memo",r.attachments||[],imported);
    editBody(r,"commonBody",r.commonAttachments||[],imported);
    for(const c of r.cats||[])editBody(c,"body",c.attachments||[],imported);
    for(const e of r.entries||[])editBody(e,"body",e.attachments||[],imported);
    if(JSON.stringify(before)===JSON.stringify(r))continue;
    r.revision=before.revision+1;
    // Preserve imported clinical dates and original creation/update timestamps.
    // The cleanup has its own revision and timestamped history entry.
    list[i]=r;g.history.push({type:r.type,recordId:r.id,before,after:JSON.parse(JSON.stringify(r)),actor:"fixture-admin",at});records++;modified=true;
   }
  }
  if(modified)g.generation++;
 }
 return {snapshot,records,removed,missing};
}
