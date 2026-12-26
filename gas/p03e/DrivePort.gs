// Dedicated synthetic-only Drive port. No browser entry point. Never use an existing data root.
function createDrivePort({properties,drive,lock,uuid,byteSize,ownerEmail,rootId,mode,keyPrefix="P03E_",expectedRootName="NyanzManager-P03e-SYNTHETIC",filePrefix="p03e-",fastGuard=false,reuseCreatedMeta=false,nativeOriginals=false,lazyDriveRoot=false,reuseVerifiedOriginalMeta=false,allowOriginalReaders=null}){
 if(!/^[A-Z][A-Z0-9_]{2,50}_$/.test(keyPrefix)||!/^NyanzManager-[A-Za-z0-9-]+-SYNTHETIC$/.test(expectedRootName)||!/^p[a-z0-9-]+-$/.test(filePrefix))throw Error("INVALID_CONFIG");
 const KEY=Object.fromEntries(Object.entries({enable:"ENABLE",root:"ROOT_ID",head:"HEAD",auth:"AUTH",initialized:"INITIALIZED",stage:"STAGE_HEAD",stageInitialized:"STAGE_INITIALIZED"}).map(([k,v])=>[k,keyPrefix+v]));
 const validId=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
 const guard=()=>{if(mode!=="SYNTHETIC_ONLY"||properties.get(KEY.enable)!=="SYNTHETIC_ONLY"||properties.get(KEY.root)!==rootId||!validId(rootId)||typeof ownerEmail!=="string"||!ownerEmail)throw Error("DISABLED")};
 const privateOwned=o=>o&&o.owner===ownerEmail&&o.private===true&&Array.isArray(o.editors)&&!o.editors.length&&Array.isArray(o.viewers)&&!o.viewers.length;
 let held=false,root=null,createdMeta=null;
 function requireLock(){if(!held)throw Error("LOCK_REQUIRED");if(!fastGuard)guard()}
 function verifyRoot(){const r=drive.folder(rootId);if(!privateOwned(r)||r.id!==rootId||r.trashed||r.name!==expectedRootName)throw Error("UNSAFE_ROOT");return r}
 function requireDriveRoot(){requireLock();if(!root)root=verifyRoot();return root}
 function withLock(fn){guard();if(held||!lock.tryLock(3000))throw Error("BUSY");held=true;createdMeta=new Map();try{guard();if(!lazyDriveRoot)root=verifyRoot();return fn()}finally{createdMeta.clear();createdMeta=null;root=null;held=false;lock.releaseLock()}}
 function checkFile(f,key){if(!privateOwned(f)||f.trashed||f.id!==key||f.mimeType!=="application/json"||!Array.isArray(f.parents)||f.parents.length!==1||f.parents[0]!==root.id||typeof f.name!=="string"||!f.name.startsWith(filePrefix)||!f.name.endsWith(".json")||!validId(f.name.slice(filePrefix.length,-5)))throw Error("INTEGRITY_ERROR");return f}
 function putBlob(value){requireDriveRoot();if(typeof value!=="string"||byteSize(value)>2*1024*1024)throw Error("SIZE_LIMIT");const id=uuid();if(!validId(id))throw Error("INTEGRITY_ERROR");const f=drive.createJson(root.id,filePrefix+id+".json",value);if(!validId(f.id))throw Error("INTEGRITY_ERROR");checkFile(f,f.id);if(reuseCreatedMeta)createdMeta.set(f.id,f);return f.id}
 function getBlob(key){requireDriveRoot();if(!validId(key))throw Error("INTEGRITY_ERROR");// Only a freshly created file already verified under this lock can reuse metadata. Always read its actual bytes.
 const f=checkFile(createdMeta.get(key)||drive.file(key),key);if(!Number.isSafeInteger(f.bytes)||f.bytes<0||f.bytes>2*1024*1024)throw Error("INTEGRITY_ERROR");const content=drive.readText(key);if(typeof content!=="string"||byteSize(content)!==f.bytes)throw Error("INTEGRITY_ERROR");return content}
 function parse(key){const raw=properties.get(key);if(raw===null)return null;if(typeof raw!=="string"||byteSize(raw)>8000)throw Error("INTEGRITY_ERROR");try{return JSON.parse(raw)}catch{throw Error("INTEGRITY_ERROR")}}
 function store(key,value){const text=JSON.stringify(value);if(byteSize(text)>8000)throw Error("SIZE_LIMIT");properties.set(key,text)}
 function readHead(){requireLock();const h=parse(KEY.head);if(h===null&&properties.get(KEY.initialized)!==null)throw Error("INTEGRITY_ERROR");return h}
 function writeHead(value){requireLock();if(!value||!Number.isSafeInteger(value.generation)||value.generation<0)throw Error("INTEGRITY_ERROR");
 const old=readHead();if(old===null&&value.generation!==0||old!==null&&value.generation!==old.generation+1)throw Error("INTEGRITY_ERROR");
 // Initialization marker first: if publication fails, stop rather than silently recreate.
 if(old===null)properties.set(KEY.initialized,"YES");store(KEY.head,value)}
 function readAuth(){requireLock();const s=parse(KEY.auth);if(!s)throw Error("INTEGRITY_ERROR");return s}
 function writeAuth(s){requireLock();store(KEY.auth,s)}
 function readStageHead(){requireLock();const h=parse(KEY.stage);if(h===null&&properties.get(KEY.stageInitialized)!==null)throw Error("INTEGRITY_ERROR");return h}
 function writeStageHead(value){requireLock();const old=readStageHead();if(!value||!Number.isSafeInteger(value.generation)||value.generation!==(old?old.generation+1:1))throw Error("INTEGRITY_ERROR");if(old===null)properties.set(KEY.stageInitialized,"YES");store(KEY.stage,value)}
 // Derived thumbnails are regenerable private files, not journal generations.
 // A deterministic name binds the derivative to an immutable original.
 function derivedName(key){if(!/^[a-f0-9]{64}$/.test(key))throw Error("VALIDATION_ERROR");return filePrefix+"thumb-"+key+".json"}
 function readDerived(key){
  requireDriveRoot();if(typeof drive.filesByName!=="function")throw Error("NOT_IMPLEMENTED");
  const name=derivedName(key),rows=drive.filesByName(root.id,name);
  if(!Array.isArray(rows)||rows.length>1)throw Error("INTEGRITY_ERROR");
  if(!rows.length)return null;const f=checkFile(rows[0],rows[0].id);
  if(f.name!==name||!Number.isSafeInteger(f.bytes)||f.bytes<1||f.bytes>110000)throw Error("INTEGRITY_ERROR");
  const raw=drive.readText(f.id);if(typeof raw!=="string"||byteSize(raw)!==f.bytes)throw Error("INTEGRITY_ERROR");return raw;
 }
 function writeDerived(key,value){
  requireDriveRoot();if(typeof value!=="string"||byteSize(value)>110000)throw Error("SIZE_LIMIT");
  const old=readDerived(key);if(old!==null)return old;
  const name=derivedName(key),f=drive.createJson(root.id,name,value);checkFile(f,f.id);
  if(f.name!==name||readDerived(key)!==value)throw Error("INTEGRITY_ERROR");return value;
 }
 function inventory(limit=1000){
  requireDriveRoot();if(!Number.isSafeInteger(limit)||limit<1||limit>2000||typeof drive.inventory!=="function")throw Error("NOT_IMPLEMENTED");return drive.inventory(root.id,limit);
 }
 // Raw originals are immutable private Drive files; JSON contains references only.
 function validNamedOriginal(name,ext){return typeof name==="string"&&name.length<=180&&!/[\x00-\x1f\x7f\\/:*?"<>|]/.test(name)&&/__[a-f0-9]{12}\.[a-z0-9]{1,8}$/.test(name)&&name.endsWith("."+ext)}
 function originalFile(f,key,m){
  if(!(privateOwned(f)||typeof allowOriginalReaders==="function"&&allowOriginalReaders(f))||f.trashed||f.id!==key||!Array.isArray(f.parents)||f.parents.length!==1||f.parents[0]!==root.id||f.mimeType!==m.mime||f.bytes!==m.size||typeof f.name!=="string"||!f.name.endsWith("."+m.ext)||!(f.name.startsWith(filePrefix+"raw-")&&validId(f.name.slice((filePrefix+"raw-").length,-m.ext.length-1))||validNamedOriginal(f.name,m.ext)))throw Error("INTEGRITY_ERROR");
  return f
 }
 function verifiedOriginalFile(ref,m){const f=originalFile(createdMeta.get(ref.key)||drive.file(ref.key),ref.key,m);if(reuseVerifiedOriginalMeta)createdMeta.set(ref.key,f);return f}
 function putOriginal(m,bytes){
  requireDriveRoot();if(!m||!Number.isSafeInteger(m.size)||m.size<1||m.size>24*1024*1024||!(bytes instanceof Uint8Array)||bytes.length!==m.size||!/^[a-f0-9]{64}$/.test(m.sha256)||!/^[a-z0-9]{1,8}$/.test(m.ext)||typeof m.mime!=="string")throw Error("INTEGRITY_ERROR");
  const name=filePrefix+"raw-"+uuid()+"."+m.ext,f=drive.createBinary(root.id,name,m.mime,bytes);
  if(!validId(f.id))throw Error("INTEGRITY_ERROR");originalFile(f,f.id,m);if(reuseCreatedMeta)createdMeta.set(f.id,f);
  return {key:f.id,bytes:m.size,sha256:m.sha256}
 }
 function getOriginal(ref,m){
  requireDriveRoot();if(!ref||!validId(ref.key)||ref.bytes!==m.size||ref.sha256!==m.sha256)throw Error("INTEGRITY_ERROR");
  verifiedOriginalFile(ref,m);
  const bytes=drive.readBinary(ref.key);if(!(bytes instanceof Uint8Array)||bytes.length!==m.size)throw Error("INTEGRITY_ERROR");return bytes
 }
 function getOriginalMeta(ref,m){requireDriveRoot();if(!ref||!validId(ref.key)||ref.bytes!==m.size||ref.sha256!==m.sha256)throw Error("INTEGRITY_ERROR");return verifiedOriginalFile(ref,m)}
 function verifyOriginal(ref,m){requireDriveRoot();if(!ref||!validId(ref.key)||ref.bytes!==m.size||ref.sha256!==m.sha256)throw Error("INTEGRITY_ERROR");if(typeof drive.checksum!=="function")return false;verifiedOriginalFile(ref,m);const sum=drive.checksum(ref.key);if(sum===null)return false;if(sum!==m.sha256)throw Error("INTEGRITY_ERROR");return true}
 function getOriginalForDisplay(ref,m){if(!verifyOriginal(ref,m))return null;const bytes=drive.readBinary(ref.key);if(!(bytes instanceof Uint8Array)||bytes.length!==m.size)throw Error("INTEGRITY_ERROR");return bytes}
 function getOriginalThumbnail(ref,m){requireDriveRoot();if(!ref||!validId(ref.key)||ref.bytes!==m.size||ref.sha256!==m.sha256)throw Error("INTEGRITY_ERROR");originalFile(drive.file(ref.key),ref.key,m);if(typeof drive.readThumbnail!=="function")return null;return drive.readThumbnail(ref.key)}
 function renameOriginal(ref,m,name){requireDriveRoot();if(!ref||!validId(ref.key)||ref.bytes!==m.size||ref.sha256!==m.sha256||!validNamedOriginal(name,m.ext))throw Error("INTEGRITY_ERROR");const before=reuseVerifiedOriginalMeta?verifiedOriginalFile(ref,m):originalFile(drive.file(ref.key),ref.key,m);if(before.name===name)return false;if(typeof drive.renameBinary!=="function")throw Error("NOT_IMPLEMENTED");drive.renameBinary(ref.key,name);createdMeta.delete(ref.key);if(!reuseVerifiedOriginalMeta){const after=originalFile(drive.file(ref.key),ref.key,m);if(after.name!==name)throw Error("WRITE_FAILED")}return true}
 if(nativeOriginals&&[drive.createBinary,drive.readBinary].some(f=>typeof f!=="function"))throw Error("INVALID_CONFIG");
 return {withLock,putBlob,getBlob,readHead,writeHead,readAuth,writeAuth,readStageHead,writeStageHead,readDerived,writeDerived,inventory,...(nativeOriginals?{putOriginal,getOriginal,getOriginalMeta,getOriginalThumbnail,...(typeof drive.checksum==="function"?{verifyOriginal,getOriginalForDisplay}:{}),...(typeof drive.renameBinary==="function"?{renameOriginal}:{})}:{})};
}

// GAS binding. Run only in a NEW manually configured test project. No doGet/doPost.
function p03eGasDependencies_(){
 const p=PropertiesService.getScriptProperties(),ownerEmail=Session.getEffectiveUser().getEmail();
 const props={get:k=>p.getProperty(k),set:(k,v)=>p.setProperty(k,v),remove:k=>p.deleteProperty(k)};
 // Reuse only the Drive service handles inside this execution, not file contents or permission decisions.
 const handles=new Map(),folders=new Map();
 const file=id=>{if(!handles.has(id))handles.set(id,DriveApp.getFileById(id));return handles.get(id)};
 const folder=id=>{if(!folders.has(id))folders.set(id,DriveApp.getFolderById(id));return folders.get(id)};
 const email=u=>u?u.getEmail():"";
 const meta=o=>({id:o.getId(),name:o.getName(),owner:email(o.getOwner()),private:o.getSharingAccess()===DriveApp.Access.PRIVATE,editors:o.getEditors().map(email).filter(x=>x!==ownerEmail),viewers:o.getViewers().map(email).filter(x=>x!==ownerEmail),trashed:o.isTrashed()});
 const fileMeta=f=>{const parents=[],it=f.getParents();while(it.hasNext())parents.push(it.next().getId());return {...meta(f),parents,mimeType:f.getMimeType(),bytes:f.getSize()}};
 const byteSize=s=>Utilities.newBlob(s,"application/json").getBytes().length;
 const hex=s=>Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8).map(x=>(x&255).toString(16).padStart(2,"0")).join("");
 const sessionHash=s=>Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,s,Utilities.Charset.UTF_8)).replace(/=+$/,"");
 return {properties:props,ownerEmail,rootId:p.getProperty("P03E_ROOT_ID"),mode:p.getProperty("P03E_ENABLE"),lock:LockService.getScriptLock(),uuid:()=>Utilities.getUuid(),byteSize,hash:hex,sessionHash,now:()=>Math.floor(Date.now()/1000),drive:{
 folder:id=>meta(folder(id)),
 empty:id=>{const f=folder(id);return !f.getFiles().hasNext()&&!f.getFolders().hasNext()},
 file:id=>fileMeta(file(id)),
 inventory:(id,limit)=>{const it=folder(id).getFiles(),items=[];while(it.hasNext()&&items.length<limit){const f=it.next();items.push({id:f.getId(),name:f.getName(),bytes:f.getSize(),trashed:f.isTrashed()})}return {items,complete:!it.hasNext()}},
 filesByName:(id,name)=>{const it=folder(id).getFilesByName(name),rows=[];while(it.hasNext()&&rows.length<2){const f=it.next();handles.set(f.getId(),f);rows.push(fileMeta(f))}return rows},
 createJson:(id,name,text)=>{const x=folder(id).createFile(Utilities.newBlob(text,"application/json",name)),m=fileMeta(x);handles.set(m.id,x);return m},
 createBinary:(id,name,mime,bytes)=>{const signed=new Int8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength),x=folder(id).createFile(Utilities.newBlob(Array.from(signed),mime,name)),m=fileMeta(x);handles.set(m.id,x);return m},
 readBinary:id=>new Uint8Array(file(id).getBlob().getBytes()),
 readThumbnail:id=>{const blob=file(id).getThumbnail();if(!blob)return null;const bytes=new Uint8Array(blob.getBytes());return bytes.length<=128*1024?bytes:null},
 renameBinary:(id,name)=>{file(id).setName(name)},
 readText:id=>file(id).getBlob().getDataAsString("UTF-8")
 }};
}
