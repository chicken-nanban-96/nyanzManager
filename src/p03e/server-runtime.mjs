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
function createSyntheticServer({mode,port,hash,hashBytes,byteSize,authEnv,uuid,now=()=>Date.now(),allowVolatileMedia=false,authPolicy="FIXTURE",reuseParts=false,compact=false}){
 if(mode!=="SYNTHETIC_ONLY"||!["FIXTURE","GOOGLE_BOUND"].includes(authPolicy)||!port||!authEnv||[hash,hashBytes,byteSize,uuid,now,authEnv.hash,authEnv.equal].some(f=>typeof f!=="function"))throw Error("DISABLED");
 let requestHeld=false,journalHeld=false,requestCache=null,cachedUnits=0;
 const requireRequest=()=>{if(!requestHeld)throw Error("LOCK_REQUIRED")};
 function withRequest(fn){
  if(requestHeld)throw Error("BUSY");
  return port.withLock(()=>{requestHeld=true;requestCache=new Map();cachedUnits=0;try{return fn()}finally{requestCache.clear();requestCache=null;cachedUnits=0;requestHeld=false}});
 }
 const backend={
  withLock(fn){requireRequest();if(journalHeld)throw Error("BUSY");journalHeld=true;try{return fn()}finally{journalHeld=false}},
  putBlob(v){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return port.putBlob(v)},
  // Immutable JSON blobs: reuse only within the same physical lock. Every request starts cold.
  // New writes still require an actual Drive read-back; never cache an unverified put.
  getBlob(k){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");if(requestCache.has(k))return requestCache.get(k);const raw=port.getBlob(k);if(typeof raw==="string"&&cachedUnits+raw.length<=4*1024*1024){requestCache.set(k,raw);cachedUnits+=raw.length}return raw},
  readHead(){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return port.readHead()},
  writeHead(v){requireRequest();if(!journalHeld)throw Error("LOCK_REQUIRED");return port.writeHead(v)}
 };
 // GOOGLE_BOUND is a dedicated synthetic-only OAuth integration candidate:
 // unlike the owner smoke, every active principal must have a verified subject.
 const bound=authPolicy==="GOOGLE_BOUND",cfg=authEnv.config;
 if(bound&&(!cfg||typeof cfg.clientId!=="string"||!/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(cfg.clientId)||typeof cfg.redirectUri!=="string"||!/^https:\/\/[A-Za-z0-9.-]+\/[A-Za-z0-9_./-]+$/.test(cfg.redirectUri)||typeof authEnv.derive!=="function"||typeof authEnv.exchange!=="function"))throw Error("DISABLED");
 const opaque=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{43}$/.test(x),digest=x=>opaque(x)||!bound&&typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
 const subject=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,255}$/.test(x);
 const email=x=>typeof x==="string"&&x.length<=254&&/^[a-z0-9._+%-]+@gmail\.com$/.test(x);
 const ts=x=>Number.isSafeInteger(x)&&x>=0,unique=a=>new Set(a).size===a.length;
 const checkAuth=s=>{
  if(!plain(s)||!ts(s.seq)||!Array.isArray(s.challenges)||s.challenges.length>8||!Array.isArray(s.sessions)||s.sessions.length>32||!Array.isArray(s.members)||s.members.length!==2)throw Error("STATE");
  for(const [id,role] of [["fixture-admin","admin"],["fixture-member","member"]]){
   if(s.members.filter(u=>plain(u)&&u.userId===id&&u.role===role).length!==1)throw Error("STATE");
  }
  for(const u of s.members){
   if(!["invited","active","disabled"].includes(u.state)||typeof u.displayName!=="string"||!u.displayName.trim()||u.displayName.length>100||own(u,"subject")&&!subject(u.subject))throw Error("STATE");
   if(u.state==="invited"&&(own(u,"subject")||!email(u.email)||!ts(u.inviteExpires)))throw Error("STATE");
   if(bound&&u.state==="active"&&(!subject(u.subject)||own(u,"email")||own(u,"inviteExpires")))throw Error("STATE");
  }
  if(!unique(s.members.filter(u=>u.subject).map(u=>u.subject))||!unique(s.members.filter(u=>u.state==="invited").map(u=>u.email)))throw Error("STATE");
  for(const c of s.challenges)if(!plain(c)||!digest(c.stateHash)||!opaque(c.nonce)||!opaque(c.codeChallenge)||!ts(c.expires))throw Error("STATE");
  if(!unique(s.challenges.map(c=>c.stateHash)))throw Error("STATE");
  for(const x of s.sessions)if(!plain(x)||!digest(x.tokenHash)||!ts(x.last)||!ts(x.expires)||x.last>=x.expires||!s.members.some(u=>u.userId===x.userId&&u.state!=="invited"))throw Error("STATE");
  if(!unique(s.sessions.map(x=>x.tokenHash)))throw Error("STATE");
  if(own(s,"window")&&(!plain(s.window)||!ts(s.window.start)||!ts(s.window.count)||s.window.count>12))throw Error("STATE");
 };
 const auth=createP02b({...authEnv,now:()=>Math.floor(now()/1000),uuid,tx(fn){
  requireRequest();const old=port.readAuth();checkAuth(old);const next=clone(old),result=fn(next);checkAuth(next);
  if(JSON.stringify(old)!==JSON.stringify(next))port.writeAuth(next);return result;
 }});
 const journal=createSnapshotJournal({backend,mode,hash,hashBytes,byteSize,detectMedia,reuseParts,compact});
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
