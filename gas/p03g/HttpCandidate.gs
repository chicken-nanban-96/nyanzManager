// P03g separate synthetic-only, live OAuth/HTTP candidate. No production mode.
// Never deploy before owner review, dedicated root and isolated project.
const P03G_REDIRECT_="https://chicken-nanban-96.github.io/nyanzManager-test/connected/";
const P03G_KEYS_=["INIT","AUTH","HEAD","INITIALIZED","STAGE_HEAD","STAGE_INITIALIZED"];
// Legacy enabled value remains readable during upgrade; any other value fails closed.
function p03gHttpEnabled_(p){return ["1","SYNTHETIC_ONLY"].includes(p.get("P03G_HTTP_ENABLE"))}
function p03gConfig_(p){
 const clientId=p.get("P03G_CLIENT_ID"),clientSecret=p.get("P03G_CLIENT_SECRET"),seed=p.get("P03G_SEED");
 if(!/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId||"")||typeof clientSecret!=="string"||clientSecret.length<12||clientSecret.length>512||!/^[-_A-Za-z0-9]{43}$/.test(seed||""))throw Error("NOT_CONFIGURED");
 return {clientId,clientSecret,seed,redirectUri:P03G_REDIRECT_};
}
function p03gServer_(d,{http=false}={}){
 const p=d.properties,config=p03gConfig_(p),original=createDrivePort({...d,fastGuard:true});
 const port={...original,withLock:fn=>original.withLock(()=>{
  if(http&&(!p03gHttpEnabled_(p)||p.get("P03G_INIT")!=="COMPLETE"))throw Error("DISABLED");
  return fn();
 })};
 return createP03gServer_({mode:"SYNTHETIC_ONLY",authPolicy:"GOOGLE_BOUND",reuseParts:true,compact:true,deferMedia:true,cacheAuth:true,port,hash:d.hash,hashBytes:d.hashBytes,byteSize:d.byteSize,uuid:d.uuid,now:d.nowMs,authEnv:{config,hash:d.sessionHash,equal:(a,b)=>{if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0},derive:x=>d.derive(x,config.seed),exchange:(code,verifier)=>p03gDirectExchange_({fetch:d.fetch,decode:d.decode},config,code,verifier)}});
}
function p03gInitialize_(d){
 const p=d.properties,port=createDrivePort(d),gmail=x=>typeof x==="string"&&x.length<=254&&/^[a-z0-9._+%-]+@gmail\.com$/.test(x);
 try{
  p03gConfig_(p);
  port.withLock(()=>{
   const a=(p.get("P03G_ADMIN_EMAIL")||"").trim().toLowerCase(),b=(p.get("P03G_MEMBER_EMAIL")||"").trim().toLowerCase();
   if(p.get("P03G_HTTP_ENABLE")!==null||P03G_KEYS_.some(k=>p.get("P03G_"+k)!==null)||d.drive.empty(d.rootId)!==true||!gmail(a)||!gmail(b)||a===b)throw Error("UNSAFE_INITIALIZATION");
   p.set("P03G_INIT","STARTED");
   const expires=Math.floor(d.nowMs()/1000)+7*86400;
   port.writeAuth({seq:0,challenges:[],sessions:[],members:[{userId:"fixture-admin",role:"admin",state:"invited",displayName:"架空管理者",email:a,inviteExpires:expires},{userId:"fixture-member",role:"member",state:"invited",displayName:"架空利用者",email:b,inviteExpires:expires}]});
   p.remove("P03G_ADMIN_EMAIL");p.remove("P03G_MEMBER_EMAIL");
  });
  const z=p03gServer_(d).initializeFixtures();if(!z.ok)throw Error("INITIALIZATION_FAILED");
  port.withLock(()=>{if(p.get("P03G_INIT")!=="STARTED"||p.get("P03G_HTTP_ENABLE")!==null||port.readHead()?.generation!==0)throw Error("UNSAFE_INITIALIZATION");p.set("P03G_HTTP_ENABLE","0");p.set("P03G_INIT","COMPLETE")});
  return {ok:true,code:"INITIALIZED_HTTP_DISABLED"};
 }catch{return {ok:false,code:"INITIALIZATION_STOPPED"}}
}
function p03gRequest_(d,e){
 const response=(code,requestId=null)=>JSON.stringify({apiVersion:1,requestId,ok:false,code});
 const p=d.properties;
 try{
  if(p.get("P03G_ENABLE")!=="SYNTHETIC_ONLY"||!p03gHttpEnabled_(p)||p.get("P03G_INIT")!=="COMPLETE")return response("DISABLED");
  if(!e||e.queryString||e.pathInfo||typeof e.postData?.type!=="string"||!/^text\/plain(?:;\s*charset=utf-8)?$/i.test(e.postData.type)||typeof e.postData.contents!=="string")return response("VALIDATION_ERROR");
  const body=e.postData.contents;
  if(body.length>524288||d.byteSize(body)>524288)return response("PAYLOAD_TOO_LARGE");
  return p03gServer_(d,{http:true}).handle(body);
 }catch{return response("MAINTENANCE")}
}
function p03gLiveDeps_(){
 const d=p03gGasDependencies_(),b64=b=>Utilities.base64EncodeWebSafe(b).replace(/=+$/,"");
 d.nowMs=()=>Date.now();
 d.hashBytes=b=>Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,Array.from(b,x=>x>127?x-256:x)).map(x=>(x&255).toString(16).padStart(2,"0")).join("");
 d.derive=(value,seed)=>b64(Utilities.computeHmacSha256Signature(value,seed,Utilities.Charset.UTF_8));
 d.fetch=(url,opts)=>UrlFetchApp.fetch(url,opts);
 d.decode=s=>Utilities.newBlob(Utilities.base64DecodeWebSafe(s+"=".repeat((4-s.length%4)%4))).getDataAsString("UTF-8");
 return d;
}
function p03gJson_(s){return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.JSON)}
function doGet(){return p03gJson_(JSON.stringify({apiVersion:1,ok:false,code:"P03G_SYNTHETIC_ONLY"}))}
function doPost(e){
 const start=Date.now();let action="other";const timing={};
 try{const raw=e?.postData?.contents;if(typeof raw==="string"&&raw.length<=524288){const a=JSON.parse(raw)?.action;if(["session.challenge","session.login","session.logout","view.load","record.create","record.update","draft.save","draft.list","draft.submit","operation.status"].includes(a))action=a}}catch{}
 try{
  const d=p03gLiveDeps_();
  // Fixed categories only; no property values, file IDs, tokens, or payloads.
  for(const [group,keys] of [["properties",["get","set","remove"]],["drive",["folder","file","createJson","readText"]]])for(const key of keys){
   const fn=d[group][key],metric=group+"."+key;
   d[group][key]=(...args)=>{const t=Date.now(),m=timing[metric]||(timing[metric]={count:0,ms:0});m.count++;try{return fn(...args)}finally{m.ms+=Date.now()-t}};
  }
  return p03gJson_(p03gRequest_(d,e))
 }catch{return p03gJson_(JSON.stringify({apiVersion:1,requestId:null,ok:false,code:"MAINTENANCE"}))}finally{console.log(JSON.stringify({action,durationMs:Date.now()-start,timing}))}
}
function initializeP03g(){const r=p03gInitialize_(p03gLiveDeps_());console.log(JSON.stringify(r));return r}
// Owner-only emergency stop. First disable HTTP under the same physical lock,
// then invalidate every challenge/session. Preserve all records and member bindings.
function p03gStop_(p,lock){
 if(!lock.tryLock(5000))return {ok:false,code:"BUSY"};
 try{
  p.set("P03G_HTTP_ENABLE","0");
  const raw=p.get("P03G_AUTH");if(raw){const s=JSON.parse(raw);if(!s||!Array.isArray(s.sessions)||!Array.isArray(s.challenges))throw Error("STATE");s.sessions=[];s.challenges=[];p.set("P03G_AUTH",JSON.stringify(s))}
  return {ok:true,code:"HTTP_DISABLED"};
 }catch{return {ok:false,code:"STOP_STATE_REVIEW_REQUIRED"}}finally{lock.releaseLock()}
}
function disableP03g(){const d=p03gGasDependencies_(),r=p03gStop_(d.properties,d.lock);console.log(JSON.stringify(r));return r}
