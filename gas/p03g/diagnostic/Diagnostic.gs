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
