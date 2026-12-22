// Mock of the GAS owner-only package, not a deployed service.
function gasPackageChecks({bundle,hash,hashBytes,sessionHash,byteSize}){
 const rows=[],test=(name,fn)=>{try{rows.push({name,ok:!!fn()})}catch(e){rows.push({name,ok:false,error:e.message})}};
 const {run,runAll}=new Function(bundle+"\nreturn {run:p03fRunOwnerSmoke_,runAll:p03fRunAllSmoke_};")();
 function setup(all=false){
  const rootId="p03f-root",ownerEmail="fixture@example.invalid",props=new Map([["P03F_ENABLE","SYNTHETIC_ONLY"],["P03F_ROOT_ID",rootId]]),files=new Map();
  if(all)for(const [prefix,id] of [["P03F_BACKUP_","archive"],["P03F_RESTORE_","restore"]]){props.set(prefix+"ROOT_ID",id);props.set(prefix+"ENABLE","SYNTHETIC_ONLY")}
  let locked=false,seq=0,unsafe=false,fail=false;
  const meta=(id,name)=>({id,name,owner:ownerEmail,private:!unsafe,editors:[],viewers:[],trashed:false});
  const deps={mode:"SYNTHETIC_ONLY",rootId,ownerEmail,hash,hashBytes,sessionHash,byteSize,nowMs:()=>Date.parse("2026-12-21T12:00:00Z"),uuid:()=>"fixture-"+ ++seq,
   properties:{get:k=>props.get(k)??null,set(k,v){if(!locked)throw Error("LOCK_REQUIRED");props.set(k,v)},remove(k){if(!locked)throw Error("LOCK_REQUIRED");props.delete(k)}},
   lock:{tryLock(){if(locked)return false;locked=true;return true},releaseLock(){if(!locked)throw Error("LOCK_REQUIRED");locked=false}},
   drive:{folder:id=>meta(id,id==="archive"?"NyanzManager-P03f-Backup-SYNTHETIC":id==="restore"?"NyanzManager-P03f-Restore-SYNTHETIC":"NyanzManager-P03f-SYNTHETIC"),empty:id=>![...files.values()].some(f=>!f.meta||f.meta.parents[0]===id),file:id=>files.get(id)?.meta,createJson(parent,name,text){if(fail)throw Error("WRITE_FAILED");const id="file-"+ ++seq,m={...meta(id,name),parents:[parent],mimeType:"application/json",bytes:byteSize(text)};files.set(id,{meta:m,text});return m},readText:id=>files.get(id)?.text}};
  return {deps,props,files,unsafe:()=>unsafe=true,fail:()=>fail=true,locked:()=>locked};
 }
 test("生成コードにWeb入口なし・旧プロパティ名なし",()=>!/\bfunction\s+do(?:Get|Post)\b/.test(bundle)&&!bundle.includes("P03E_ROOT_ID")&&bundle.includes("P03F_ROOT_ID"));
 test("所有者試験14/14・認証後始末・旧設定を維持",()=>{const x=setup();x.props.set("P03E_ENABLE","keep");const r=run(x.deps);if(!r.ok)throw Error(JSON.stringify(r));return r.passed===14&&x.props.get("P03F_RUN")==="COMPLETE"&&!x.props.has("P03F_AUTH")&&x.props.get("P03E_ENABLE")==="keep"&&!x.locked()});
 test("再実行拒否・既存原本不変",()=>{const x=setup();if(!run(x.deps).ok)return false;const n=x.files.size,head=x.props.get("P03F_HEAD");return !run(x.deps).ok&&x.files.size===n&&x.props.get("P03F_HEAD")===head&&!x.props.has("P03F_AUTH")});
 test("非空root拒否",()=>{const x=setup();x.files.set("existing",{});return !run(x.deps).ok&&x.files.size===1&&!x.props.has("P03F_RUN")&&!x.props.has("P03F_AUTH")});
 test("共有root・無効設定拒否",()=>{const x=setup();x.unsafe();const a=run(x.deps);const y=setup();y.props.delete("P03F_ENABLE");return !a.ok&&!run(y.deps).ok&&x.files.size===0&&y.files.size===0});
 test("失敗時も一時認証削除、再初期化防止",()=>{const x=setup();x.fail();const a=run(x.deps);return !a.ok&&x.props.get("P03F_RUN")==="STOPPED"&&!x.props.has("P03F_AUTH")&&!run(x.deps).ok&&!x.locked()});
 test("単一所有者実行で保存14/14・別領域保全5/5",()=>{const x=setup(true),r=runAll(x.deps);if(!r.ok)throw Error(JSON.stringify(r));return r.source.passed===14&&r.backup.passed===5&&x.props.has("P03F_HEAD")&&x.props.has("P03F_BACKUP_HEAD")&&x.props.has("P03F_RESTORE_HEAD")&&!x.props.has("P03F_AUTH")&&!x.props.has("P03F_BACKUP_AUTH")&&!x.props.has("P03F_RESTORE_AUTH")&&!x.locked()});
 test("重複・非空・無効な保全先は元領域を初期化する前に停止",()=>{const a=setup(true);a.props.set("P03F_BACKUP_ROOT_ID",a.deps.rootId);const b=setup(true);b.files.set("unrelated",{meta:{parents:["archive"]}});const c=setup(true);c.props.delete("P03F_RESTORE_ENABLE");return [a,b,c].every(x=>runAll(x.deps).code==="BACKUP_PREFLIGHT_FAILED"&&!x.props.has("P03F_RUN")&&!x.props.has("P03F_HEAD")&&!x.locked())});
 test("統合試験再実行はすべての既存データを保持",()=>{const x=setup(true);if(!runAll(x.deps).ok)return false;const before=JSON.stringify([...x.props]),n=x.files.size;return !runAll(x.deps).ok&&JSON.stringify([...x.props])===before&&x.files.size===n});
 return rows;
}
export {gasPackageChecks};
