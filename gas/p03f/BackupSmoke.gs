// Owner-only smoke. Backups and restore are separate new private roots.
function p03fBackupTargets_(deps){
 const p=deps.properties,archiveId=p.get("P03F_BACKUP_ROOT_ID"),restoreId=p.get("P03F_RESTORE_ROOT_ID"),sourceId=deps.rootId;
 if(![sourceId,archiveId,restoreId].every(x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x))||new Set([sourceId,archiveId,restoreId]).size!==3)throw Error("UNSAFE_ROOT");
 const make=(rootId,keyPrefix,expectedRootName,filePrefix)=>createDrivePort({...deps,rootId,keyPrefix,expectedRootName,filePrefix});
 return {archiveId,restoreId,archive:make(archiveId,"P03F_BACKUP_","NyanzManager-P03f-Backup-SYNTHETIC","p03f-backup-"),restore:make(restoreId,"P03F_RESTORE_","NyanzManager-P03f-Restore-SYNTHETIC","p03f-restore-"),source:createDrivePort(deps)};
}
function p03fBackupPreflight_(deps){
 const t=p03fBackupTargets_(deps);
 const check=(port,root,prefix)=>port.withLock(()=>{
  for(const k of ["HEAD","AUTH","INITIALIZED","STAGE_HEAD","STAGE_INITIALIZED"])if(deps.properties.get(prefix+k)!==null)throw Error("ALREADY_INITIALIZED");
  if(deps.drive.empty(root)!==true)throw Error("ROOT_NOT_EMPTY");
 });
 check(t.archive,t.archiveId,"P03F_BACKUP_");check(t.restore,t.restoreId,"P03F_RESTORE_");return t;
}
function p03fRunBackupSmoke_(deps){
 const checks=[],test=(name,fn)=>{let ok=false;try{ok=fn()===true}catch{}checks.push({name,ok});if(!ok)throw Error("TEST_STOPPED")};
 const total=5;
 try{
  const t=p03fBackupPreflight_(deps);
  if(deps.properties.get("P03F_RUN")!=="COMPLETE"||deps.properties.get("P03F_AUTH")!==null)throw Error("SOURCE_NOT_READY");
  const cfg={mode:"SYNTHETIC_ONLY",hash:deps.hash,hashBytes:deps.hashBytes,byteSize:deps.byteSize,detectMedia:p03fDetectMedia_};
  const src=createP03fJournal_({...cfg,backend:t.source});
  const dst=createP03fJournal_({...cfg,backend:{...t.restore,withLock:fn=>t.restore.withLock(()=>{if(t.restore.readHead()===null&&deps.drive.empty(t.restoreId)!==true)throw Error("UNSAFE_ROOT");return fn()})}});
  const backup=createP03fBackup_({...cfg,sourceId:deps.rootId,archiveId:t.archiveId,archivePort:t.archive,emptyArchive:()=>deps.drive.empty(t.archiveId),now:()=>new Date(deps.nowMs()).toISOString()});
  const before=src.readCurrent();if(!before.ok)throw Error("SOURCE_NOT_READY");
  let captured,restored;
  test("別フォルダの独立バックアップ",()=>{captured=backup.capture(src);return captured.ok&&captured.data.sourceGeneration===before.data.generation&&captured.data.originals===before.data.media.length});
  test("検証・再実行で同じ世代を維持",()=>{const a=backup.verify(),b=backup.capture(src);return a.ok&&b.ok&&a.data.snapshotHash===captured.data.snapshotHash&&b.data.backupGeneration===captured.data.backupGeneration});
  test("空の別フォルダへ隔離復元",()=>{restored=backup.restoreIsolated({destinationId:t.restoreId,destinationJournal:dst});return restored.ok&&restored.data.snapshotHash===captured.data.snapshotHash&&restored.data.mediaHash===captured.data.mediaHash});
  test("元データ不変・復元した記録と原本一致",()=>{const a=src.readCurrent(),b=dst.readCurrent();return a.ok&&b.ok&&a.data.generation===before.data.generation&&JSON.stringify(a.data.snapshot)===JSON.stringify(before.data.snapshot)&&JSON.stringify(b.data.snapshot)===JSON.stringify(before.data.snapshot)&&a.data.media.length===b.data.media.length&&a.data.media.every(m=>{const n=b.data.media.find(x=>x.id===m.id);return n&&deps.hashBytes(m.bytes)===deps.hashBytes(n.bytes)})});
  test("元領域上書き拒否・再復元拒否・認証情報なし",()=>backup.restoreIsolated({destinationId:deps.rootId,destinationJournal:src}).code==="UNSAFE_ROOT"&&backup.restoreIsolated({destinationId:t.restoreId,destinationJournal:dst}).code==="ALREADY_INITIALIZED"&&deps.properties.get("P03F_BACKUP_AUTH")===null&&deps.properties.get("P03F_RESTORE_AUTH")===null);
 }catch{if(!checks.length)checks.push({name:"実行前条件",ok:false})}
 return {ok:checks.length===total&&checks.every(x=>x.ok),passed:checks.filter(x=>x.ok).length,total,checks};
}
function p03fRunAllSmoke_(deps){
 try{p03fBackupPreflight_(deps)}catch{return {ok:false,code:"BACKUP_PREFLIGHT_FAILED"}}
 const source=p03fRunOwnerSmoke_(deps);
 if(!source.ok)return {ok:false,source};
 const backup=p03fRunBackupSmoke_(deps);return {ok:source.ok&&backup.ok,source,backup};
}
function runP03fAllSmoke(){
 try{
  const deps=p03fGasDependencies_();
  deps.nowMs=()=>Date.now();
  deps.hashBytes=bytes=>Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,Array.from(bytes,b=>b>127?b-256:b)).map(x=>(x&255).toString(16).padStart(2,"0")).join("");
  const r=p03fRunAllSmoke_(deps);console.log(JSON.stringify(r));return r;
 }catch{const r={ok:false,code:"TEST_STOPPED"};console.log(JSON.stringify(r));return r}
}
