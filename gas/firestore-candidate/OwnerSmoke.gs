// Owner-only synthetic end-to-end candidate. No WebApp, no production data.
// Separate new GAS project with its own private folder; no existing IDs accepted.
function runNyanzFirestoreCandidateSmoke(){
 const p=PropertiesService.getScriptProperties(),name="NyanzManager-P03f-SYNTHETIC";
 try{
  if(p.getProperty("P03F_ENABLE")!=="SYNTHETIC_ONLY"||p.getProperty("NYANZ_FS_CANDIDATE_ENABLE")!=="SYNTHETIC_ONLY")throw Error("DISABLED");
  const project=p.getProperty("NYANZ_FS_CANDIDATE_PROJECT"),namespace=p.getProperty("NYANZ_FS_CANDIDATE_NAMESPACE");
  const d=p03fGasDependencies_();d.nowMs=()=>Date.now();d.nativeOriginals=true;
  d.hashBytes=b=>Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,Array.from(b,v=>v>127?v-256:v)).map(x=>(x&255).toString(16).padStart(2,"0")).join("");
  if(!d.rootId||d.drive.folder(d.rootId).name!==name)throw Error("UNSAFE_ROOT");
  const enabled=()=>p.getProperty("NYANZ_FS_CANDIDATE_ENABLE")==="SYNTHETIC_ONLY"&&p.getProperty("P03F_ENABLE")==="SYNTHETIC_ONLY"&&p.getProperty("NYANZ_FS_CANDIDATE_PROJECT")===project&&p.getProperty("NYANZ_FS_CANDIDATE_NAMESPACE")===namespace;
  const store=nyanzFirestorePort_.createFirestoreTransport({project,namespace,request:({method,url,body})=>{
   const options={method,headers:{Authorization:"Bearer "+ScriptApp.getOAuthToken()},muteHttpExceptions:true};
   if(body!==undefined){options.contentType="application/json";options.payload=JSON.stringify(body)}
   const response=UrlFetchApp.fetch(url,options);return {status:response.getResponseCode(),text:response.getContentText()}
  }});
  if(store.get("head")||store.get("initialized"))throw Error("ALREADY_INITIALIZED");
  const result=p03fRunOwnerSmoke_(d,createDrivePort,options=>{
   const journalPort=nyanzFirestorePort_.createFirestoreJournalPort({store,drivePort:options.port,hash:d.hash,byteSize:d.byteSize,enabled});
   return createP03fServer_({...options,journalPort,recordOriented:true,compact:true,reuseParts:true,deferMedia:true,deltaViews:true})
  });
  console.log(JSON.stringify(result));return result;
 }catch(e){const code=/^[A-Z0-9_]{1,60}$/.test(e?.message||"")?e.message:"CANDIDATE_STOPPED";const result={ok:false,code};console.log(JSON.stringify(result));return result}
}
