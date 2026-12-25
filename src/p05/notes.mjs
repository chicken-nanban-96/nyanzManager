// P05 synthetic notes, classification and personal settings. No real auth or storage.
function createNotes({uuid=()=>crypto.randomUUID(),now=()=>new Date().toISOString(),catIds=["cat-a","cat-b","cat-c"],hospitalIds=["hospital-a"],sharedRefs=[],richCodec=null,initialState=null,recordCounts=null}={}){
 const clone=x=>JSON.parse(JSON.stringify(x)),ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code});
 const actors=["fixture-admin","fixture-member"],validActor=a=>actors.includes(a);
 const obj=x=>x&&typeof x==="object"&&!Array.isArray(x),exact=(x,k)=>obj(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
 const str=(x,max=50000)=>typeof x==="string"&&x.length<=max,name=x=>str(x,200)&&!!x.trim();
 const unique=x=>Array.isArray(x)&&new Set(x).size===x.length;
 const sourceDate=x=>x===null||typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
 const sourceOK=x=>exact(x,["path","sourceHash","start","end","originalTitle","createdAt","updatedAt","fileModifiedAt"])&&str(x.path,1024)&&!!x.path&&!/[\u0000-\u001f\u007f\\:%?#]/.test(x.path)&&x.path.split("/").every(p=>p&&p!=="."&&p!=="..")&&(x.path.toLowerCase().endsWith(".md")||x.start===0&&x.end===0)&&typeof x.sourceHash==="string"&&/^[a-f0-9]{64}$/.test(x.sourceHash)&&Number.isSafeInteger(x.start)&&x.start>=0&&Number.isSafeInteger(x.end)&&x.end>=x.start&&str(x.originalTitle,1024)&&!!x.originalTitle&&!/[\u0000-\u001f\u007f]/.test(x.originalTitle)&&sourceDate(x.createdAt)&&sourceDate(x.updatedAt)&&sourceDate(x.fileModifiedAt)&&(x.createdAt===null||x.updatedAt===null||x.createdAt<=x.updatedAt);
 const richInput=v=>!!richCodec&&richCodec.validate(v);
 const bodyOK=v=>typeof v==="string"&&v.length<=50000||richInput(v);
 const bodyText=v=>typeof v==="string"?v:richCodec?.plain(v.value)??"";
 const uses=v=>richInput(v)?clone(v.attachments):[];
 const rich=s=>richInput(s)?clone(s.value):({editorSchemaVersion:1,doc:{type:"doc",content:s.split("\n").map(t=>({type:"paragraph",content:t?[{type:"text",text:t}]:[]}))}});
 const text=r=>r?.doc&&richCodec?richCodec.plain(r):r?.doc?.content?.map(p=>(p.content||[]).map(x=>x.text||"").join("")).join("\n")||"";
 const norm=s=>String(s??"").normalize("NFKC").toLowerCase();
 const scope=x=>exact(x,["mode","catIds"])&&unique(x.catIds)&&x.catIds.every(id=>catIds.includes(id))&&(x.mode==="selected"?x.catIds.length>0:["all","none"].includes(x.mode)&&x.catIds.length===0);
 const features=["home","concerns","add","calendar","menu","visits","examinations","notes","appointments","membership","medicine","hospitals","search"];
 const homeKeys=["cats","appointments","concerns","booking","shortcuts","membership","recent"];
 const shortcutKeys=["visits","examinations","notes","membership","medicine","appointments","concerns","calendar","hospitals","plans","events"];
 const profileKeys=["basics","chart","photos","previous","next","concerns","shortcuts","recent","materials"];
 const defaultSettings=()=>({revision:1,bottomNav:["home","concerns","add","calendar","menu"],homeSections:homeKeys.map((key,rank)=>({key,visible:rank<5,rank})),profileSections:profileKeys.map((key,rank)=>({key,visible:true,rank})),recordFormats:{visit:"full",examination:"material"},startMode:"home",lastRoute:"home",appearance:{theme:"natural_simple",colorMode:"system",fontSize:"standard",bodyFontSize:"standard",density:"standard",thumbnailSize:"standard",dateFormat:"slash",weekday:true,relativeDate:true},favorites:[],notePins:[],searchHistory:[],savedSearches:[]});
 let state=initialState?clone(initialState):{generation:0,records:{folder:[],tag:[],template:[],note:[],tagAssignment:[]},settings:Object.fromEntries(actors.map(a=>[a,defaultSettings()])),history:[],conflicts:[],ops:{}},fault=false;
 if(!Object.hasOwn(state.records,"tagAssignment"))state.records.tagAssignment=[];
 const active=(s,t,id)=>s.records[t]?.find(r=>r.id===id&&!r.deletedAt);
 const refs=(s,target)=>exact(target,["type","id"])&&(target.type==="note"?!!active(s,"note",target.id):sharedRefs.some(x=>x.type===target.type&&x.id===target.id));
 const same=(a,b)=>a.type===b.type&&a.id===b.id;
 function apply(actor,op,request,fn){
  if(!validActor(actor))return no("UNAUTHENTICATED");
  if(typeof op!=="string"||!/^[a-zA-Z0-9_-]{1,100}$/.test(op))return no("VALIDATION_ERROR");
  const signature=JSON.stringify({actor,request});
  if(Object.hasOwn(state.ops,op)){const old=state.ops[op];return old.signature===signature?clone(old.result):no("OPERATION_MISMATCH")}
  const next=clone(state),r=fn(next,now());if(!r.ok&&r.code!=="CONFLICT")return r;
  next.generation++;Object.defineProperty(next.ops,op,{value:{signature,result:r},enumerable:true,writable:true,configurable:true});
  if(fault){fault=false;return no("WRITE_FAILED")}state=next;return clone(r);
 }
 function put(s,t,item,old,actor,at){s.records[t]=s.records[t].filter(r=>r.id!==item.id).concat(item);s.history.push({type:t,recordId:item.id,before:old?clone(old):null,after:clone(item),actor,at})}
 function update(s,t,old,fields,actor,at){const item={...old,...fields,revision:old.revision+1,updatedAt:at,updatedBy:actor};put(s,t,item,old,actor,at);return item}
 function fields(s,t,p,old){
  if(t==="folder"){
   if(!exact(p,["name","parentId"])||!name(p.name)||!(p.parentId===null||active(s,"folder",p.parentId)))return null;
   let id=p.parentId;const seen=new Set();while(id!==null){if(id===old?.id||seen.has(id))return null;seen.add(id);const x=active(s,"folder",id);if(!x)return null;id=x.parentId}
   return {name:p.name.trim(),parentId:p.parentId,rank:old?.rank??s.records.folder.length};
  }
  if(t==="tag"){
   if(!exact(p,["name","color"])||!name(p.name)||!(p.color===null||typeof p.color==="string"&&/^#[0-9a-fA-F]{6}$/.test(p.color)))return null;
   return {name:p.name.trim(),color:p.color,rank:old?.rank??s.records.tag.length};
  }
  if(t==="template"){
   if(!exact(p,["name","body"])||!name(p.name)||!bodyOK(p.body))return null;
   return {name:p.name.trim(),body:rich(p.body),attachments:uses(p.body),rank:old?.rank??s.records.template.length};
  }
  if(t==="note"){
   if(!(exact(p,["title","scope","hospitalId","folderId","tagIds","body"])||!old&&exact(p,["title","scope","hospitalId","folderId","tagIds","body","importSource"])&&sourceOK(p.importSource))||!str(p.title,200)||!bodyOK(p.body)||!scope(p.scope)||!(p.hospitalId===null||hospitalIds.includes(p.hospitalId))||!(p.folderId===null||active(s,"folder",p.folderId))||!unique(p.tagIds)||p.tagIds.some(id=>!active(s,"tag",id)))return null;
   // Draft can be title-only or body-only. Empty note creation is a provisional rule.
   if(!p.title.trim()&&!bodyText(p.body).trim()&&!uses(p.body).length)return null;
   return {...clone(p),...(old?.importSource?{importSource:clone(old.importSource)}:{}),body:rich(p.body),attachments:uses(p.body),rank:old?.rank??recordCounts?.note??s.records.note.length};
  }
  return null;
 }
 function save(actor,req){
  if(!exact(req,["type","id","revision","operationId","payload"])||!Object.hasOwn(state.records,req.type)||!(req.id===null||typeof req.id==="string")||!Number.isSafeInteger(req.revision)||req.revision<0)return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{
   const t=req.type,old=req.id===null?null:active(s,t,req.id);if(req.id!==null&&!old)return no("NOT_FOUND");if(!old&&req.revision!==0)return no("VALIDATION_ERROR");
   const f=fields(s,t,req.payload,old);if(!f)return no("VALIDATION_ERROR");
   if(old&&old.revision!==req.revision){const c={id:uuid(),type:t,recordId:old.id,current:clone(old),draft:clone(req.payload),actor,at};s.conflicts.push(c);return {ok:false,code:"CONFLICT",data:c}}
   const item={...f,id:old?.id||uuid(),type:t,schemaVersion:1,revision:(old?.revision||0)+1,createdAt:old?.createdAt||at,createdBy:old?.createdBy||actor,updatedAt:at,updatedBy:actor,deletedAt:null,deletedBy:null};put(s,t,item,old,actor,at);return ok(item);
  });
 }
 function removeFolder(actor,req){
  if(!exact(req,["operationId","id","revision"]))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{
   const f=active(s,"folder",req.id);if(!f)return no("NOT_FOUND");if(f.revision!==req.revision)return no("STALE_REVISION");
   // Provisional: child folders move to the removed folder's parent, direct notes to unclassified.
   for(const child of [...s.records.folder].filter(x=>!x.deletedAt&&x.parentId===f.id))update(s,"folder",child,{parentId:f.parentId},actor,at);
   for(const n of [...s.records.note].filter(x=>!x.deletedAt&&x.folderId===f.id))update(s,"note",n,{folderId:null},actor,at);
   update(s,"folder",f,{deletedAt:at,deletedBy:actor},actor,at);return ok({id:f.id});
  });
 }
 function tagAssignment(actor,target){if(!validActor(actor))return no("UNAUTHENTICATED");return ok(clone(state.records.tagAssignment.find(r=>same(r.target,target))||null))}
 function setRecordTags(actor,req){
  if(!exact(req,["operationId","revision","target","tagIds"])||!Number.isSafeInteger(req.revision)||req.revision<0||!unique(req.tagIds)||!req.target||req.target.type==="note"||!refs(state,req.target))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{
   if(req.tagIds.some(id=>!active(s,"tag",id)))return no("VALIDATION_ERROR");
   const old=s.records.tagAssignment.find(r=>same(r.target,req.target));
   if(req.revision!==(old?.revision??0))return no("STALE_REVISION");
   const item=old?{...old,tagIds:clone(req.tagIds),revision:old.revision+1,updatedAt:at,updatedBy:actor}:{id:uuid(),type:"tagAssignment",schemaVersion:1,target:clone(req.target),tagIds:clone(req.tagIds),revision:1,createdAt:at,createdBy:actor,updatedAt:at,updatedBy:actor,deletedAt:null,deletedBy:null};
   put(s,"tagAssignment",item,old,actor,at);return ok(item);
  })
 }
 function mergeTags(actor,req){
  if(!exact(req,["operationId","sourceId","targetId","sourceRevision","targetRevision"])||req.sourceId===req.targetId)return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{
   const from=active(s,"tag",req.sourceId),to=active(s,"tag",req.targetId);if(!from||!to)return no("NOT_FOUND");if(from.revision!==req.sourceRevision||to.revision!==req.targetRevision)return no("STALE_REVISION");
   if(s.records.tagAssignment.some(x=>x.tagIds.includes(from.id)&&!refs(s,x.target))||s.records.note.some(x=>x.deletedAt&&x.tagIds.includes(from.id)))return no("DEPENDENCY_EXISTS");
   for(const x of s.records.tagAssignment.filter(x=>x.tagIds.includes(from.id)))update(s,"tagAssignment",x,{tagIds:[...new Set(x.tagIds.map(id=>id===from.id?to.id:id))]},actor,at);
   for(const n of [...s.records.note].filter(x=>!x.deletedAt&&x.tagIds.includes(from.id)))update(s,"note",n,{tagIds:[...new Set(n.tagIds.map(id=>id===from.id?to.id:id))]},actor,at);
   for(const p of Object.values(s.settings)){for(const q of p.savedSearches||[])q.filters.tagIds=[...new Set(q.filters.tagIds.map(id=>id===from.id?to.id:id))];p.revision++}update(s,"tag",from,{deletedAt:at,deletedBy:actor},actor,at);return ok({id:to.id});
  });
 }
 function duplicate(actor,req){
  if(!exact(req,["operationId","id","revision"]))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{const n=active(s,"note",req.id);if(!n)return no("NOT_FOUND");if(n.revision!==req.revision)return no("STALE_REVISION");const item={...clone(n),id:uuid(),revision:1,createdAt:at,updatedAt:at,createdBy:actor,updatedBy:actor,rank:s.records.note.length};put(s,"note",item,null,actor,at);return ok(item)});
 }
 function trashChange(actor,req,restore=false){
  if(!exact(req,["operationId","id","revision"])||typeof req.id!=="string"||!Number.isSafeInteger(req.revision))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,{trash:restore,req},(s,at)=>{
   const r=s.records.note.find(x=>x.id===req.id);if(!r||r.revision!==req.revision||!!r.deletedAt!==restore)return no("STALE_REVISION");
   if(restore&&((r.folderId&&!active(s,"folder",r.folderId))||r.tagIds.some(id=>!active(s,"tag",id))||(r.scope.catIds||[]).some(id=>!catIds.includes(id))||(r.hospitalId&&!hospitalIds.includes(r.hospitalId))))return no("DEPENDENCY_MISSING");
   const item={...r,revision:r.revision+1,deletedAt:restore?null:at,deletedBy:restore?null:actor,updatedAt:at,updatedBy:actor};put(s,"note",item,r,actor,at);return ok(item)
  })
 }
 function list(actor,type){return validActor(actor)&&Object.hasOwn(state.records,type)?ok(clone(state.records[type].filter(x=>!x.deletedAt))):no("FORBIDDEN")}
 function settings(actor){return validActor(actor)?ok(clone(state.settings[actor])):no("UNAUTHENTICATED")}
 function changeSettings(actor,req){
  if(!exact(req,["operationId","revision","patch"])||!obj(req.patch))return no("VALIDATION_ERROR");
  const allowed=["bottomNav","homeSections","homeShortcuts","profileSections","recordFormats","startMode","lastRoute","appearance","savedSearches","userProfile"];
  if(Object.keys(req.patch).some(k=>!allowed.includes(k)))return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s)=>{
   const old=s.settings[actor];if(req.revision!==old.revision)return no("STALE_REVISION");
   const p=req.patch;
   if(Object.hasOwn(p,"bottomNav")&&(!unique(p.bottomNav)||p.bottomNav.length!==5||p.bottomNav[0]!=="home"||p.bottomNav[4]!=="menu"||p.bottomNav.some(k=>!features.includes(k))))return no("VALIDATION_ERROR");
   if(Object.hasOwn(p,"homeSections")&&(!Array.isArray(p.homeSections)||p.homeSections.length!==homeKeys.length||!unique(p.homeSections.map(x=>x?.key))||!unique(p.homeSections.map(x=>x?.rank))||p.homeSections.some(x=>!exact(x,["key","visible","rank"])||!homeKeys.includes(x.key)||typeof x.visible!=="boolean"||!Number.isInteger(x.rank)||x.rank<0||x.rank>=homeKeys.length)))return no("VALIDATION_ERROR");
   if(Object.hasOwn(p,"homeShortcuts")&&(!Array.isArray(p.homeShortcuts)||p.homeShortcuts.length>shortcutKeys.length||!unique(p.homeShortcuts)||p.homeShortcuts.some(k=>!shortcutKeys.includes(k))))return no("VALIDATION_ERROR");
   if(Object.hasOwn(p,"profileSections")&&(!Array.isArray(p.profileSections)||p.profileSections.length!==profileKeys.length||!unique(p.profileSections.map(x=>x?.key))||!unique(p.profileSections.map(x=>x?.rank))||p.profileSections.some(x=>!exact(x,["key","visible","rank"])||!profileKeys.includes(x.key)||typeof x.visible!=="boolean"||!Number.isInteger(x.rank)||x.rank<0||x.rank>=profileKeys.length)))return no("VALIDATION_ERROR");
   if(Object.hasOwn(p,"recordFormats")&&(!exact(p.recordFormats,["visit","examination"])||!["full","list","card"].includes(p.recordFormats.visit)||!["material","list","full"].includes(p.recordFormats.examination)))return no("VALIDATION_ERROR");
   if(Object.hasOwn(p,"startMode")&&!["home","resume"].includes(p.startMode)||Object.hasOwn(p,"lastRoute")&&!features.includes(p.lastRoute))return no("VALIDATION_ERROR");
   if(Object.hasOwn(p,"userProfile")){
    const u=p.userProfile;
    if(!exact(u,u?.kind==="photo"?["displayName","kind","emoji","attachmentId"]:["displayName","kind","emoji"])||!str(u.displayName,40)||!u.displayName.trim()||/[\x00-\x1f\x7f]/.test(u.displayName)||!["none","emoji","photo"].includes(u.kind)||!str(u.emoji,32)||/[\x00-\x1f\x7f]/.test(u.emoji))return no("VALIDATION_ERROR");
    if(u.kind==="photo"?u.emoji!==""||typeof u.attachmentId!=="string"||!u.attachmentId.startsWith("local-")||!richCodec?.isImage(u.attachmentId):Object.hasOwn(u,"attachmentId")||u.kind==="none"&&u.emoji!==""||u.kind==="emoji"&&(!u.emoji.trim()||Array.from(u.emoji).length>12))return no("VALIDATION_ERROR");
   }
   if(Object.hasOwn(p,"appearance")){
    const a=p.appearance;if(!obj(a)||Object.keys(a).some(k=>!Object.hasOwn(old.appearance,k)))return no("VALIDATION_ERROR");
    const enums={theme:["natural_simple","natural","simple","dark"],colorMode:["system","light","dark"],fontSize:["small","standard","large"],bodyFontSize:["small","standard","large"],density:["compact","standard","comfortable"],thumbnailSize:["small","standard","large"],dateFormat:["slash","hyphen","japanese"]};
    for(const [k,v] of Object.entries(a))if(enums[k]?!enums[k].includes(v):typeof v!=="boolean")return no("VALIDATION_ERROR");
   }
   if(Object.hasOwn(p,"savedSearches")){
    const a=p.savedSearches,keys=["hospitalId","from","to","type","tagIds"];
    if(!Array.isArray(a)||a.length>30||!unique(a.map(x=>x?.id))||a.some(x=>!exact(x,["id","name","keywords","catIds","filters"])||!name(x.id)||!name(x.name)||!str(x.keywords,1000)||!unique(x.catIds)||x.catIds.some(id=>!catIds.includes(id))||!exact(x.filters,keys)||!str(x.filters.hospitalId,100)||x.filters.hospitalId&&!hospitalIds.includes(x.filters.hospitalId)||!str(x.filters.type,100)||!unique(x.filters.tagIds)||x.filters.tagIds.some(id=>!active(s,"tag",id))||!["from","to"].every(k=>x.filters[k]===""||typeof x.filters[k]==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x.filters[k])&&Number.isFinite(Date.parse(x.filters[k]+"T00:00:00Z"))&&new Date(x.filters[k]+"T00:00:00Z").toISOString().slice(0,10)===x.filters[k])||x.filters.from&&x.filters.to&&x.filters.from>x.filters.to))return no("VALIDATION_ERROR");
   }
   const next={...old,...clone(p),appearance:{...old.appearance,...p.appearance},revision:old.revision+1};s.settings[actor]=next;return ok(next);
  });
 }
 function mark(actor,req){
  if(!exact(req,["operationId","revision","kind","target","enabled"])||!["favorite","pin"].includes(req.kind)||typeof req.enabled!=="boolean")return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{
   const old=s.settings[actor];if(req.revision!==old.revision)return no("STALE_REVISION");if(!refs(s,req.target)||req.kind==="pin"&&req.target.type!=="note")return no("VALIDATION_ERROR");
   const next=clone(old);
   if(req.kind==="favorite"){next.favorites=next.favorites.filter(x=>!same(x.target,req.target));if(req.enabled)next.favorites.push({target:clone(req.target),rank:next.favorites.length,addedAt:at});next.favorites.forEach((x,i)=>x.rank=i)}
   else {next.notePins=next.notePins.filter(x=>x.noteId!==req.target.id);if(req.enabled)next.notePins.push({noteId:req.target.id,rank:next.notePins.length});next.notePins.forEach((x,i)=>x.rank=i)}
   next.revision++;s.settings[actor]=next;return ok(next);
  });
 }
 function moveRecord(actor,req){
 if(!exact(req,["operationId","revision","type","id","direction"])||!["folder","note","tag","template"].includes(req.type)||![-1,1].includes(req.direction))return no("VALIDATION_ERROR");
 return apply(actor,req.operationId,req,(s,at)=>{const r=active(s,req.type,req.id);if(!r)return no("NOT_FOUND");if(r.revision!==req.revision)return no("STALE_REVISION");const a=s.records[req.type].filter(x=>!x.deletedAt&&(req.type!=="folder"||x.parentId===r.parentId)).sort((a,b)=>a.rank-b.rank||a.id.localeCompare(b.id)),i=a.findIndex(x=>x.id===r.id),j=i+req.direction;if(j<0||j>=a.length)return no("VALIDATION_ERROR");[a[i],a[j]]=[a[j],a[i]];a.forEach((x,k)=>{if(x.rank!==k)update(s,req.type,x,{rank:k},actor,at)});return ok({id:r.id})})}
 function removeTag(actor,req){if(!exact(req,["operationId","id","revision"]))return no("VALIDATION_ERROR");return apply(actor,req.operationId,req,(s,at)=>{const r=active(s,"tag",req.id);if(!r)return no("NOT_FOUND");if(r.revision!==req.revision)return no("STALE_REVISION");if(s.records.note.some(n=>n.deletedAt&&n.tagIds.includes(r.id))||s.records.tagAssignment.some(x=>x.tagIds.includes(r.id)&&!refs(s,x.target)))return no("DEPENDENCY_EXISTS");for(const x of s.records.tagAssignment.filter(x=>x.tagIds.includes(r.id)))update(s,"tagAssignment",x,{tagIds:x.tagIds.filter(id=>id!==r.id)},actor,at);for(const n of s.records.note.filter(x=>!x.deletedAt&&x.tagIds.includes(r.id)))update(s,"note",n,{tagIds:n.tagIds.filter(id=>id!==r.id)},actor,at);for(const p of Object.values(s.settings)){for(const q of p.savedSearches||[])q.filters.tagIds=q.filters.tagIds.filter(id=>id!==r.id);p.revision++}update(s,"tag",r,{deletedAt:at,deletedBy:actor},actor,at);return ok({id:r.id})})}
 function removeTemplate(actor,req){if(!exact(req,["operationId","id","revision"]))return no("VALIDATION_ERROR");return apply(actor,req.operationId,req,(s,at)=>{const r=active(s,"template",req.id);if(!r)return no("NOT_FOUND");if(r.revision!==req.revision)return no("STALE_REVISION");update(s,"template",r,{deletedAt:at,deletedBy:actor},actor,at);return ok({id:r.id})})}
 function moveFavorite(actor,req){if(!exact(req,["operationId","revision","target","direction"])||![-1,1].includes(req.direction))return no("VALIDATION_ERROR");return apply(actor,req.operationId,req,s=>{const p=s.settings[actor];if(req.revision!==p.revision)return no("STALE_REVISION");if(!refs(s,req.target))return no("NOT_FOUND");const a=p.favorites,i=a.findIndex(x=>same(x.target,req.target)),j=i+req.direction;if(i<0||j<0||j>=a.length)return no("VALIDATION_ERROR");[a[i],a[j]]=[a[j],a[i]];a.forEach((x,k)=>x.rank=k);p.revision++;return ok(p)})}
 function query(actor,{keywords="",folderId,tagIds=[],catFilter=[],tagMode="all",sort="recent"}={}){
  if(!validActor(actor))return no("UNAUTHENTICATED");
  if(!str(keywords,1000)||!unique(tagIds)||!unique(catFilter)||tagIds.some(x=>!active(state,"tag",x))||catFilter.some(x=>!catIds.includes(x))||!["all","any"].includes(tagMode)||!["recent","manual"].includes(sort)||!(folderId===undefined||folderId===null||active(state,"folder",folderId)))return no("VALIDATION_ERROR");
  const pins=state.settings[actor].notePins.map(x=>x.noteId);
  const rows=state.records.note.filter(n=>!n.deletedAt&&(folderId===undefined||n.folderId===folderId)&&(!tagIds.length||(tagMode==="all"?tagIds.every(x=>n.tagIds.includes(x)):tagIds.some(x=>n.tagIds.includes(x))))&&(!catFilter.length||n.scope.mode==="all"||n.scope.mode==="selected"&&catFilter.some(x=>n.scope.catIds.includes(x)))&&norm(keywords).trim().split(/\s+/).filter(Boolean).every(w=>norm([n.title,text(n.body),...n.tagIds.map(id=>active(state,"tag",id)?.name||"")].join(" ")).includes(w)));
  return ok(clone(rows.sort((a,b)=>Number(pins.includes(b.id))-Number(pins.includes(a.id))||(pins.includes(a.id)&&pins.includes(b.id)?pins.indexOf(a.id)-pins.indexOf(b.id):0)||(sort==="manual"?a.rank-b.rank:b.updatedAt.localeCompare(a.updatedAt))||a.rank-b.rank)));
 }
 function rememberSearch(actor,req){
  if(!exact(req,["operationId","revision","keywords"])||!str(req.keywords,1000)||!req.keywords.trim())return no("VALIDATION_ERROR");
  return apply(actor,req.operationId,req,(s,at)=>{const x=s.settings[actor];if(x.revision!==req.revision)return no("STALE_REVISION");x.searchHistory=[{keywords:req.keywords,filters:{},usedAt:at},...x.searchHistory.filter(y=>norm(y.keywords)!==norm(req.keywords))].slice(0,30);x.revision++;return ok(x)});
 }
 return {mode:"SYNTHETIC_ONLY",save,trashChange,list,removeFolder,mergeTags,duplicate,settings,changeSettings,mark,moveFavorite,moveRecord,removeTag,removeTemplate,tagAssignment,setRecordTags,query,rememberSearch,text,snapshot:()=>clone(state),failNext:()=>{fault=true}};
}
export {createNotes};
