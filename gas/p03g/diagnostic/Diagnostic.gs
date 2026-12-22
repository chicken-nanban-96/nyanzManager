// Owner-run read-only preflight. Add as a separate .gs file to the isolated P03g project.
// Never prints property values, account addresses, folder IDs, or exception text.
function diagnoseP03g(){
 const out={};
 try{
  const d=p03gLiveDeps_(),p=d.properties,gmail=x=>typeof x==="string"&&x.length<=254&&/^[a-z0-9._+%-]+@gmail\.com$/.test(x);
  const id=p.get("P03G_CLIENT_ID"),secret=p.get("P03G_CLIENT_SECRET"),seed=p.get("P03G_SEED");
  const a=(p.get("P03G_ADMIN_EMAIL")||"").trim().toLowerCase(),b=(p.get("P03G_MEMBER_EMAIL")||"").trim().toLowerCase();
  out.enable=p.get("P03G_ENABLE")==="SYNTHETIC_ONLY";
  out.clientId=/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(id||"");
  out.clientSecret=typeof secret==="string"&&secret.length>=12&&secret.length<=512;
  out.seed=/^[-_A-Za-z0-9]{43}$/.test(seed||"");
  out.adminGmail=gmail(a);out.memberGmail=gmail(b);out.distinctEmails=!!a&&!!b&&a!==b;
  out.httpDisabled=p.get("P03G_HTTP_ENABLE")===null;
  out.existingMarkers=["INIT","AUTH","HEAD","INITIALIZED","STAGE_HEAD","STAGE_INITIALIZED"].filter(k=>p.get("P03G_"+k)!==null);
  out.rootIdFormat=typeof d.rootId==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(d.rootId);
  out.effectiveOwnerAvailable=typeof d.ownerEmail==="string"&&!!d.ownerEmail;
  if(out.rootIdFormat&&out.httpDisabled){
   if(d.lock.tryLock(3000)){
    out.lock=true;
    try{
     const r=d.drive.folder(d.rootId);
     out.rootAccessible=true;
     out.rootIdMatches=r.id===d.rootId;
     out.rootName=r.name==="NyanzManager-P03g-SYNTHETIC";
     out.rootOwnerMatches=out.effectiveOwnerAvailable&&r.owner===d.ownerEmail;
     out.rootPrivate=r.private===true;
     out.rootNoOtherEditors=Array.isArray(r.editors)&&r.editors.length===0;
     out.rootNoOtherViewers=Array.isArray(r.viewers)&&r.viewers.length===0;
     out.rootNotTrashed=r.trashed===false;
     out.rootEmpty=d.drive.empty(d.rootId)===true;
    }catch{out.rootReadFailed=true}
    finally{d.lock.releaseLock()}
   }else out.lock=false;
  }
 }catch{out.diagnosticReadFailed=true}
 console.log(JSON.stringify(out));return out;
}


// Owner-only read-only inspection, with per-method failure labels.
// Exception messages can contain identifiers; classify without printing them.
function diagnoseP03gDrive(){
 const out={};
 function probe(k,fn){
  try{const v=fn();out[k]="OK";return v}
  catch(e){
   const s=String(e&&e.message||"");
   out[k]=/scope|authorization|permission.*required|not have permission to call|承認|権限.*必要/i.test(s)?"AUTHORIZATION_REQUIRED":/not found|no item|does not exist|見つか|存在し/i.test(s)?"NOT_FOUND_OR_NO_ACCESS":/access denied|permission|アクセス.*拒否/i.test(s)?"ACCESS_DENIED":/unexpected|internal|server error|予期しない/i.test(s)?"SERVICE_ERROR":/not a function/i.test(s)?"METHOD_UNAVAILABLE":"OTHER_ERROR";
   return undefined
  }
 }
 try{
  const p=PropertiesService.getScriptProperties(),id=p.getProperty("P03G_ROOT_ID");
  out.httpDisabled=p.getProperty("P03G_HTTP_ENABLE")===null;
  out.existingMarkers=["INIT","AUTH","HEAD","INITIALIZED","STAGE_HEAD","STAGE_INITIALIZED"].filter(k=>p.getProperty("P03G_"+k)!==null);
  const effective=probe("effectiveUser",()=>Session.getEffectiveUser().getEmail());
  if(out.httpDisabled&&typeof id==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(id)){
   const folder=probe("getFolderById",()=>DriveApp.getFolderById(id));
   if(folder){
    const name=probe("getName",()=>folder.getName());if(name!==undefined)out.nameMatches=name==="NyanzManager-P03g-SYNTHETIC";
    const owner=probe("getOwner",()=>folder.getOwner());
    if(owner){const email=probe("ownerEmail",()=>owner.getEmail());if(email!==undefined)out.ownerMatches=!!effective&&email===effective}
    const access=probe("getSharingAccess",()=>folder.getSharingAccess());if(access!==undefined)out.private=access===DriveApp.Access.PRIVATE;
    const editors=probe("getEditors",()=>folder.getEditors().map(u=>u.getEmail()).filter(x=>x!==effective));if(editors!==undefined)out.noOtherEditors=editors.length===0;
    const viewers=probe("getViewers",()=>folder.getViewers().map(u=>u.getEmail()).filter(x=>x!==effective));if(viewers!==undefined)out.noOtherViewers=viewers.length===0;
    const trashed=probe("isTrashed",()=>folder.isTrashed());if(trashed!==undefined)out.notTrashed=trashed===false;
    const fid=probe("getId",()=>folder.getId());if(fid!==undefined)out.idMatches=fid===id;
    const empty=probe("empty",()=>!folder.getFiles().hasNext()&&!folder.getFolders().hasNext());if(empty!==undefined)out.rootEmpty=empty;
   }
  }
 }catch{out.diagnosticFailed=true}
 console.log(JSON.stringify(out));return out;
}
