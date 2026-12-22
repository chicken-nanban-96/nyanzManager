// Integration boundary. Synthetic fixtures only; no HTTP deployment or real account mapping.
import {createP02b} from "../p02b/core.mjs";
import {createSnapshotJournal} from "./snapshot-journal.mjs";
import {createCommandGateway} from "./command-gateway.mjs";
import {createStagingStore} from "./staging-store.mjs";
import {createDemoData} from "../app/data.mjs";
import {detectMedia} from "../app/media.mjs";

const plain=x=>!!x&&typeof x==="object"&&!Array.isArray(x);
const own=(x,k)=>Object.hasOwn(x,k);
const ident=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const clone=x=>JSON.parse(JSON.stringify(x));
const no=code=>({ok:false,code});
const authActions=["session.challenge","session.login","session.me","session.logout","admin.members"];
const anonymous=["session.challenge","session.login"];
const volatileMedia=["media.begin","media.chunk","media.finish","media.discard"];
function createSyntheticServer({mode,port,hash,hashBytes,byteSize,authEnv,uuid,now=()=>Date.now(),allowVolatileMedia=false}){
 if(mode!=="SYNTHETIC_ONLY"||!port||!authEnv||[hash,hashBytes,byteSize,uuid,now,authEnv.hash,authEnv.equal].some(f=>typeof f!=="function"))throw Error("DISABLED");
 let requestHeld=false,journalHeld=false;
 const requireRequest=()=>{if(!requestHeld)throw Error("LOCK_REQUIRED")};
 function withRequest(fn){
  if(requestHeld)throw Error("BUSY");
  return port.withLock(()=>{requestHeld=true;try{return fn()}finally{requestHeld=false}});
 }
 const backend={
  withLock(fn){requireRequest();if(journalHeld)throw Error("BUSY");journalHeld=true;try{return fn()}finally{journalHeld=false}},
  putBlob(v){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return port.putBlob(v)},
  getBlob(k){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return port.getBlob(k)},
  readHead(){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return port.readHead()},
  writeHead(v){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return port.writeHead(v)}
 };
 const checkAuth=s=>{
  if(!plain(s)||!Number.isSafeInteger(s.seq)||s.seq<0||!Array.isArray(s.challenges)||!Array.isArray(s.sessions)||!Array.isArray(s.members)||s.members.length!==2)throw Error("STATE");
  for(const [id,role] of [["fixture-admin","admin"],["fixture-member","member"]]){
   if(s.members.filter(u=>plain(u)&&u.userId===id&&u.role===role).length!==1)throw Error("STATE");
  }
 };
 const auth=createP02b({...authEnv,now:()=>Math.floor(now()/1000),uuid,tx(fn){
  requireRequest();const old=port.readAuth();checkAuth(old);const next=clone(old),result=fn(next);checkAuth(next);
  if(JSON.stringify(old)!==JSON.stringify(next))port.writeAuth(next);return result;
 }});
 const journal=createSnapshotJournal({backend,mode,hash,hashBytes,byteSize,detectMedia});
 const staging=typeof port.readStageHead==="function"&&typeof port.writeStageHead==="function"?createStagingStore({port,mode,hash,byteSize,detectMedia}):null;
 const gateway=createCommandGateway({auth,journal,mode,byteSize,detectMedia,staging,now,withRequestLock(fn){requireRequest();return fn()},makeData:(initialState,actor,mediaLookup)=>createDemoData({initialState,actor,mediaLookup,uuid,now:()=>new Date(now()).toISOString()})});
 // Owner-only method. Never exposed through the request router.
 function initializeFixtures(){try{return withRequest(()=>{checkAuth(port.readAuth());const data=createDemoData({uuid,now:()=>new Date(now()).toISOString()});return journal.initialize(data.snapshot())})}catch(e){return no(e.message==="BUSY"?"BUSY":"MAINTENANCE")}}
 function handle(body){
  let requestId=null;
  const reply=result=>JSON.stringify({apiVersion:1,requestId,...result});
  try{
   if(typeof body!=="string")return reply(no("VALIDATION_ERROR"));
   if(body.length>524288||byteSize(body)>524288)return reply(no("PAYLOAD_TOO_LARGE"));
   let r;try{r=JSON.parse(body)}catch{return reply(no("VALIDATION_ERROR"))}
   if(!plain(r)||!ident(r.requestId))return reply(no("VALIDATION_ERROR"));requestId=r.requestId;
   const unauth=anonymous.includes(r.action),keys=unauth?["apiVersion","requestId","action","payload"]:["apiVersion","requestId","action","auth","payload"];
   if(r.apiVersion!==1||typeof r.action!=="string"||!plain(r.payload)||Object.keys(r).length!==keys.length||!keys.every(k=>own(r,k)))return reply(no("VALIDATION_ERROR"));
   if(!unauth&&(typeof r.auth!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(r.auth)))return reply(no("UNAUTHENTICATED"));
   const result=withRequest(()=>{
    if(authActions.includes(r.action))return auth.dispatch(r);
    if(!staging&&!allowVolatileMedia&&volatileMedia.includes(r.action)){const a=auth.dispatch({apiVersion:1,action:"session.me",auth:r.auth,payload:{}});return a.ok?no("STAGING_NOT_CONNECTED"):a}
    return gateway.dispatch(r);
   });
   return reply(result);
  }catch(e){return reply(no(e.message==="BUSY"?"BUSY":"MAINTENANCE"))}
 }
 return {handle,initializeFixtures};
}
export {createSyntheticServer};
