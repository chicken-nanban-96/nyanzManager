function backupChecks({createDemoData,createSnapshotJournal,createIndependentBackup,createDrivePort,detectMedia,hash,hashBytes,byteSize}){
 const rows=[],test=(name,fn)=>{try{rows.push({name,ok:!!fn()})}catch(e){rows.push({name,ok:false,error:e.message})}};
 let seq=0;const uuid=()=>"fixture-"+ ++seq,now=()=>"2026-12-21T12:00:00Z",owner="fixture@example.invalid";
 function setup(heic=false,maxOriginalBytes=12*1024*1024,nativeOriginals=false){
  let held=false;
  function port(rootId,keyPrefix,expectedRootName,filePrefix){
   const props=new Map([[keyPrefix+"ENABLE","SYNTHETIC_ONLY"],[keyPrefix+"ROOT_ID",rootId]]),files=new Map();let failure=null;
   const meta=(id,name)=>({id,name,owner,private:true,editors:[],viewers:[],trashed:false});
   const assert=()=>{if(!held)throw Error("LOCK_REQUIRED")};
   const empty=()=>files.size===0;
   const p=createDrivePort({mode:"SYNTHETIC_ONLY",ownerEmail:owner,rootId,keyPrefix,expectedRootName,filePrefix,byteSize,uuid,nativeOriginals,
    properties:{get:k=>props.get(k)??null,set(k,v){assert();if(failure===k){failure=null;throw Error("WRITE_FAILED")}props.set(k,v)}},
    lock:{tryLock(){if(held)return false;held=true;return true},releaseLock(){assert();held=false}},
    drive:{folder:id=>meta(id,expectedRootName),file:id=>files.get(id)?.meta,createJson(parent,name,text){assert();if(failure==="blob"){failure=null;throw Error("WRITE_FAILED")}const id=uuid(),m={...meta(id,name),parents:[parent],mimeType:"application/json",bytes:byteSize(text)};files.set(id,{meta:m,text});return m},createBinary(parent,name,mime,bytes){assert();const id=uuid(),m={...meta(id,name),parents:[parent],mimeType:mime,bytes:bytes.length};files.set(id,{meta:m,binary:new Uint8Array(bytes)});return m},readBinary:id=>new Uint8Array(files.get(id).binary),readText:id=>files.get(id)?.text}
   });
   const journal=createSnapshotJournal({mode:"SYNTHETIC_ONLY",backend:{...p,withLock:fn=>p.withLock(()=>{if(p.readHead()===null&&!empty())throw Error("UNSAFE_ROOT");return fn()})},hash,hashBytes,byteSize,detectMedia});
   return {p,journal,props,files,empty,fail:k=>failure=k,head:()=>JSON.parse(props.get(keyPrefix+"HEAD")||"null")};
  }
  const src=port("source","P03E_","NyanzManager-P03e-SYNTHETIC","p03e-"),arc=port("archive","P03E_BACKUP_","NyanzManager-P03e-Backup-SYNTHETIC","p03e-backup-"),dst=port("restore","P03E_RESTORE_","NyanzManager-P03e-Restore-SYNTHETIC","p03e-restore-");
  const original={id:"local-fixture-admin-backup",...(heic?{name:"fixture.heic",mime:"image/heic",ext:"heic",bytes:Uint8Array.from([0,0,0,16,102,116,121,112,104,101,105,99,0,0,0,0])}:{name:"fixture.jpg",mime:"image/jpeg",ext:"jpg",bytes:Uint8Array.from([255,216,255,0,255,217])})};
  const seed=createDemoData({uuid,now}),a=createDemoData({uuid,now,initialState:seed.snapshot(),mediaLookup:id=>id===original.id?original:null});
  const body={value:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[{type:"attachment",attrs:{useId:"fixture-use"}}]}]}},attachments:[{id:"fixture-use",attachmentId:original.id,placement:"inline",displayMode:"card",previewSize:"medium"}]};
  const fields={title:"架空バックアップ",scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body};
  const r=a.save("note",fields,null,"backup-note");if(!r.ok)throw Error(r.code);
  if(!a.save("note",{...fields,body:"更新済み"},r.item,"backup-note-update").ok)throw Error("UPDATE");
  const snapshot=a.snapshot();snapshot.drafts={generation:1,owners:{"fixture-admin":{},"fixture-member":{draft:{id:"draft",revision:1,value:{attachmentId:original.id,text:"架空下書き"},updatedAt:now()}}}};
  const z=src.journal.initialize(snapshot,id=>id===original.id?original:null);if(!z.ok)throw Error(z.code);
  src.props.set("P03E_AUTH","DO-NOT-BACK-UP-AUTH");
  const archive=createIndependentBackup({mode:"SYNTHETIC_ONLY",sourceId:"source",archiveId:"archive",archivePort:arc.p,emptyArchive:arc.empty,hash,hashBytes,byteSize,detectMedia,now,maxOriginalBytes});
  const update=()=>{const x=src.journal.readCurrent(),d=createDemoData({uuid,now,initialState:x.data.snapshot});const r=d.save("chartNumber",{catId:"cat-a",hospitalId:"hospital-a",number:"0042"},null,"backup-next");if(!r.ok)throw Error(r.code);const z=src.journal.commit(d.snapshot(),x.data.generation);if(!z.ok)throw Error(z.code);return z};
  return {src,arc,dst,archive,original,update,held:()=>held};
 }
 test("別領域バックアップ・履歴/下書き/原本/個人設定/操作台帳保持、認証除外",()=>{const x=setup(),r=x.archive.capture(x.src.journal);if(!r.ok)throw Error(r.code);const v=x.archive.verify(),z=x.archive.restoreIsolated({destinationId:"restore",destinationJournal:x.dst.journal});if(!z.ok)throw Error(z.code);const a=x.src.journal.readCurrent().data,b=x.dst.journal.readCurrent().data;return v.ok&&r.data.originals===1&&z.data.snapshotHash===r.data.snapshotHash&&JSON.stringify(a.snapshot)===JSON.stringify(b.snapshot)&&String(b.media[0].bytes)===String(x.original.bytes)&&b.snapshot.notes.history.length>0&&b.snapshot.notes.ops["backup-note"]&&b.snapshot.drafts.owners["fixture-member"].draft.value.text==="架空下書き"&&![...x.arc.files.values(),...x.dst.files.values()].some(v=>v.text.includes("DO-NOT-BACK-UP-AUTH"))&&!x.held()});
 test("完了バックアップのZIP取得用データは世代固定・原本照合・読取専用",()=>{
  const x=setup(),r=x.archive.capture(x.src.journal);if(!r.ok)return false;const n=x.arc.files.size,m=x.archive.exportManifest();if(!m.ok||m.data.backupGeneration!==0||m.data.originals!==1||m.data.media[0].id!==x.original.id)return false;
  const s=x.archive.exportSnapshot(0,0),a=x.archive.exportOriginal(0,x.original.id,0);
  if(!s.ok||!s.data.eof||hash(s.data.text)!==m.data.snapshotHash||s.data.text.includes("DO-NOT-BACK-UP-AUTH")||!a.ok||!a.data.eof||a.data.hex!==Array.from(x.original.bytes,b=>b.toString(16).padStart(2,"0")).join("")||x.arc.files.size!==n)return false;
  if(x.archive.exportSnapshot(0,1).ok||x.archive.exportOriginal(0,x.original.id,1).ok||x.archive.exportOriginal(1,x.original.id,0).code!=="STALE_GENERATION")return false;
  x.update();return x.archive.capture(x.src.journal).ok&&x.archive.exportSnapshot(0,0).code==="STALE_GENERATION";
 });
 test("HEIC原本を変換せず独立バックアップ・復元",()=>{const x=setup(true),r=x.archive.capture(x.src.journal);if(!r.ok)throw Error(r.code);const z=x.archive.restoreIsolated({destinationId:"restore",destinationJournal:x.dst.journal});if(!z.ok)throw Error(z.code);const m=x.dst.journal.readCurrent().data.media[0];return m.mime==="image/heic"&&m.ext==="heic"&&String(m.bytes)===String(x.original.bytes)});
 test("同世代再実行で重複なし・次世代バックアップ・元データ変更なし",()=>{const x=setup(),a=x.archive.capture(x.src.journal),n=x.arc.files.size;if(!a.ok||!x.archive.capture(x.src.journal).ok||x.arc.files.size!==n)return false;x.update();const before=x.src.head(),b=x.archive.capture(x.src.journal);return b.ok&&b.data.sourceGeneration===1&&b.data.backupGeneration===1&&x.arc.files.size>n&&JSON.stringify(before)===JSON.stringify(x.src.head())&&x.archive.verify().ok});
 test("分割バックアップは原本単位・中断再開・確定後のみ公開",()=>{const x=setup(true),source=x.src.journal;
  const old=source.readCurrent,originalRead=source.readOriginal;let fullReads=0,oneReads=0;
  const bounded={readCurrent:o=>{if(!o?.metadataOnly){fullReads++;throw Error("FULL_READ")}return old(o)},readOriginal:(...a)=>{oneReads++;return originalRead(...a)}};
  const a=x.archive.captureStep(bounded);if(!a.ok||a.data.complete||x.arc.head()!==null)return false;
  const b=x.archive.captureStep(bounded);if(!b.ok||b.data.progress!==1||x.arc.head()!==null)return false;
  const c=x.archive.captureStep(bounded);if(!c.ok||!c.data.complete||c.data.originals!==1||oneReads!==1||fullReads)return false;
  if(!x.archive.verifyIndex().ok||!x.archive.verifyOriginal(x.original.id).ok)return false;
  const d=x.archive.captureStep(bounded);if(!d.ok||!d.data.complete||d.data.backupGeneration!==0)return false;
  x.update();const head=x.arc.head();if(!x.archive.captureStep(bounded).ok||!x.archive.captureStep(bounded).ok||oneReads!==1||JSON.stringify(head)!==JSON.stringify(x.arc.head()))return false;
  const e=x.archive.captureStep(bounded);return e.ok&&e.data.complete&&e.data.backupGeneration===1&&x.archive.verify().ok&&x.archive.restoreIsolated({destinationId:"restore",destinationJournal:x.dst.journal}).ok;
 });
 test("バックアップ途中の通常保存でも開始時の世代を確定できる",()=>{const x=setup(),j=x.src.journal;const a=x.archive.captureStep(j);if(!a.ok||a.data.complete)return false;x.update();const b=x.archive.captureStep(j),c=x.archive.captureStep(j);if(!b.ok||b.data.progress!==1||!c.ok||!c.data.complete||c.data.sourceGeneration!==0)return false;const d=x.archive.captureStep(j),e=x.archive.captureStep(j),f=x.archive.captureStep(j);return d.ok&&e.ok&&f.ok&&f.data.complete&&f.data.sourceGeneration===1&&x.archive.verify().ok});
 test("2MiB超のメタデータを分割して独立保存・復元",()=>{const x=setup(),cur=x.src.journal.readCurrent(),model=createDemoData({uuid,now,initialState:cur.data.snapshot});
 for(let i=0;i<36;i++){const r=model.save("note",{title:"架空大容量 "+i,scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:"猫の架空記録".repeat(5000)},null,"large-backup-"+i);if(!r.ok)throw Error(r.code)}
 const s=model.snapshot();if(byteSize(JSON.stringify(s.notes))<=2*1024*1024)return false;const z=x.src.journal.commit(s,cur.data.generation);if(!z.ok)throw Error(z.code);
 for(let i=0;i<4;i++){const r=x.archive.captureStep(x.src.journal);if(!r.ok)throw Error(r.code);if(r.data.complete)break}
 const a=x.archive.verify();if(!a.ok)throw Error(a.code);const r=x.archive.restoreIsolated({destinationId:"restore",destinationJournal:x.dst.journal});if(!r.ok)throw Error(r.code);return JSON.stringify(x.src.journal.readCurrent().data.snapshot)===JSON.stringify(x.dst.journal.readCurrent().data.snapshot);
 });
 test("13MiB×3超の原本を個別に保全・別領域へ段階復元",()=>{
  const x=setup(false,24*1024*1024),cfg={mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,compact:true,deferMedia:true,maxCommittedBytes:64*1024*1024,maxCommittedCount:200,maxOriginalBytes:24*1024*1024};
  const source=createSnapshotJournal({...cfg,backend:x.src.p}),dest=createSnapshotJournal({...cfg,backend:x.dst.p}),cur=source.readCurrent({metadataOnly:true}),s=cur.data.snapshot,size=13*1024*1024,bytes=new Uint8Array(size);
  bytes.set([255,216,255]);bytes.set([255,217],size-2);
  const ids=["local-large-backup-a","local-large-backup-b","local-large-backup-c"],cat=s.domain.shards.cat[0];cat.photos=ids.map((id,i)=>({id:"large-use-"+i,attachmentId:id,placement:"standalone",displayMode:"preview",previewSize:"medium",rank:i}));cat.representativeUseId="large-use-0";
  const z=source.commit(s,cur.data.generation,id=>({id,name:id+".jpg",mime:"image/jpeg",ext:"jpg",bytes}));if(!z.ok)throw Error(z.code);
  let done=false;for(let i=0;i<7;i++){const r=x.archive.captureStep(source);if(!r.ok)throw Error(r.code);if(r.data.complete){done=true;break}}if(!done||x.archive.verify().code!=="SIZE_LIMIT")return false;
  const opts={destinationId:"restore",destinationJournal:dest,emptyDestination:x.dst.empty};if(x.archive.restoreStep({...opts,destinationId:"source"}).code!=="UNSAFE_ROOT")return false;
  done=false;for(let i=0;i<7;i++){const r=x.archive.restoreStep(opts);if(!r.ok)throw Error(r.code);if(r.data.complete){done=true;break}if(x.dst.head()!==null)return false}
  if(!done||!x.archive.restoreStep(opts).data.complete)return false;
  const after=dest.readCurrent({metadataOnly:true});if(!after.ok||JSON.stringify(after.data.snapshot)!==JSON.stringify(s)||after.data.media.length!==4||dest.readCurrent().code!=="SIZE_LIMIT")return false;
  return ids.every(id=>String(dest.readOriginalRange(id,0,size-2,2).data.bytes)==="255,217")&&x.archive.verifyIndex().ok;
 });
 test("選択復元は依存マスタ・履歴原本を保全し、未選択データを混ぜない",()=>{
  const x=setup(),src=x.src.journal,cur=src.readCurrent(),model=createDemoData({uuid,now,initialState:cur.data.snapshot});
  const tag=model.save("tag",{name:"架空タグ",color:"#123456"},null,"selection-tag");if(!tag.ok)throw Error(tag.code);
  const folder=model.save("folder",{name:"架空フォルダ",parentId:null},null,"selection-folder");if(!folder.ok)throw Error(folder.code);
  const n=model.list("note").find(v=>v.title==="架空バックアップ");const edit=model.save("note",{title:n.title,scope:{mode:"selected",catIds:["cat-a"]},hospitalId:null,folderId:folder.item.id,tagIds:[tag.item.id],body:"更新済み"},n,"selection-edit");if(!edit.ok)throw Error(edit.code);
  const z=src.commit(model.snapshot(),cur.data.generation);if(!z.ok)throw Error(z.code);
  const capture=x.archive.capture(src);if(!capture.ok)throw Error(capture.code);
  const p=x.archive.previewSelection([n.id]);if(!p.ok)throw Error(p.code);if(!p.data.dependencies.includes("cat-a")||!p.data.dependencies.includes(folder.item.id)||!p.data.dependencies.includes(tag.item.id)||p.data.originals!==1)return false;
  const dest=createSnapshotJournal({mode:"SYNTHETIC_ONLY",hash,hashBytes,byteSize,detectMedia,backend:x.dst.p,compact:true,deferMedia:true});
  const opts={destinationId:"restore",destinationJournal:dest,emptyDestination:x.dst.empty,selection:[n.id]};
  if(!x.archive.restoreStep(opts).ok)return false;const wrong=x.archive.restoreStep({...opts,selection:["cat-b"]});if(wrong.code!=="RESTORE_MISMATCH")return false;
  const r=x.archive.restoreStep(opts);if(!r.ok||!r.data.complete)return false;const a=dest.readCurrent();if(!a.ok)return false;
  const s=a.data.snapshot,restored=createDemoData({uuid,now,initialState:s});return restored.list("note").length===1&&restored.list("cat").map(v=>v.id).join(",")==="cat-a"&&restored.get("note",n.id).folderId===folder.item.id&&s.notes.history.some(h=>h.recordId===n.id)&&a.data.media.length===1&&!s.drafts&&Object.keys(s.notes.ops).length===0;
 });
 test("保存領域が壊れても独立バックアップから復元",()=>{const x=setup(),a=x.archive.capture(x.src.journal);if(!a.ok)return false;x.src.files.clear();if(x.src.journal.readCurrent().ok)return false;const r=x.archive.restoreIsolated({destinationId:"restore",destinationJournal:x.dst.journal});return r.ok&&r.data.snapshotHash===a.data.snapshotHash&&x.dst.journal.readCurrent().ok});
 test("元/バックアップ領域への復元・使用済み復元先拒否",()=>{const x=setup();if(!x.archive.capture(x.src.journal).ok)return false;if(x.archive.restoreIsolated({destinationId:"source",destinationJournal:x.src.journal}).code!=="UNSAFE_ROOT"||x.archive.restoreIsolated({destinationId:"archive",destinationJournal:x.dst.journal}).code!=="UNSAFE_ROOT")return false;if(!x.archive.restoreIsolated({destinationId:"restore",destinationJournal:x.dst.journal}).ok)return false;const h=x.dst.head();return x.archive.restoreIsolated({destinationId:"restore",destinationJournal:x.dst.journal}).code==="ALREADY_INITIALIZED"&&JSON.stringify(h)===JSON.stringify(x.dst.head())});
 test("非空の未初期化バックアップ・復元領域を拒否",()=>{const x=setup();x.arc.files.set("unrelated",{text:"existing"});if(x.archive.capture(x.src.journal).code!=="ROOT_NOT_EMPTY"||x.arc.files.size!==1)return false;const y=setup();if(!y.archive.capture(y.src.journal).ok)return false;y.dst.files.set("unrelated",{text:"existing"});return !y.archive.restoreIsolated({destinationId:"restore",destinationJournal:y.dst.journal}).ok&&y.dst.files.size===1});
 test("途中の保存失敗では前のバックアップを保持・再試行可能",()=>{const x=setup(),a=x.archive.capture(x.src.journal);if(!a.ok)return false;x.update();x.arc.fail("blob");if(x.archive.capture(x.src.journal).code!=="WRITE_FAILED"||x.archive.verify().data.snapshotHash!==a.data.snapshotHash)return false;x.arc.fail("P03E_BACKUP_HEAD");const b=x.archive.capture(x.src.journal);return b.code==="OUTCOME_UNKNOWN"&&x.archive.verify().data.sourceGeneration===0&&x.archive.capture(x.src.journal).data.sourceGeneration===1});
 test("原本/manifest改変を拒否し復元先に書き込まない",()=>{const x=setup();if(!x.archive.capture(x.src.journal).ok)return false;const m=JSON.parse(x.arc.files.get(x.arc.head().manifest.key).text),f=x.arc.files.get(m.media[0].chunks[0].key);f.text=f.text.replace("ffd8","0000");return x.archive.verify().code==="INTEGRITY_ERROR"&&!x.archive.restoreIsolated({destinationId:"restore",destinationJournal:x.dst.journal}).ok&&x.dst.files.size===0});
 test("独立バックアップ・復元も原本バイナリで保存し、改変を拒否",()=>{
  const x=setup(false,12*1024*1024,true),a=x.archive.capture(x.src.journal);if(!a.ok)return false;
  const raw=files=>[...files.values()].filter(f=>f.binary);if(raw(x.src.files).length!==1||raw(x.arc.files).length!==1)return false;
  const restored=x.archive.restoreIsolated({destinationId:"restore",destinationJournal:x.dst.journal});if(!restored.ok||raw(x.dst.files).length!==1)return false;
  const m=x.dst.journal.readCurrent();if(!m.ok||String(m.data.media[0].bytes)!==String(raw(x.src.files)[0].binary))return false;
  raw(x.arc.files)[0].binary[0]^=255;return x.archive.verify().code==="INTEGRITY_ERROR";
 });
 return rows;
}
export {backupChecks};
