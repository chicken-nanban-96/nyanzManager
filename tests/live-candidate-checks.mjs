import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash,generateKeyPairSync,sign,randomUUID,randomBytes,createHmac} from "node:crypto";
import {buildLiveGas} from "../scripts/build-live-gas.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const body=buildLiveGas(read("gas/p03g/Code.gs"),read("gas/live/OwnerSeed.gs"),read("gas/live/VerifyToken.gs"));
const {verify,step,request,fixtures,make}=new Function(body+"\nreturn {verify:liveVerifyJwt_,step:liveSeedStep_,request:p03gRequest_,fixtures:p03gInitialize_,make:()=>{const s=p03gServer_;return s}}")();
const hash=x=>createHash("sha256").update(x).digest("hex"),enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url"),decode=x=>Buffer.from(x,"base64url").toString("utf8");
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048,publicExponent:65537}),key={...publicKey.export({format:"jwk"}),kid:"test",alg:"RS256",use:"sig"},input=enc({alg:"RS256",kid:"test"})+"."+enc({sub:"test"}),jwt=input+"."+sign("RSA-SHA256",Buffer.from(input),privateKey).toString("base64url");
assert.equal(verify(jwt,[key],hash,decode),true);
assert.throws(()=>verify(jwt.replace(input,enc({alg:"RS256",kid:"test"})+"."+enc({sub:"tampered"})),[key],hash,decode),/TOKEN_SIGNATURE/);
assert.throws(()=>verify(jwt,[{...key,kid:"other"}],hash,decode),/TOKEN_KEY/);
assert.throws(()=>verify(jwt,[key,key],hash,decode),/TOKEN_KEY/);
assert.equal(fixtures({}).ok,false);
const props=new Map([["P03L_ENABLE","LIVE_PRIVATE"],["P03L_ROOT_ID","live-root"],["P03L_CAPACITY_PROFILE","large_trial"],["P03L_CLIENT_ID","123-test.apps.googleusercontent.com"],["P03L_CLIENT_SECRET","test-only-secret-123"],["P03L_SEED",randomBytes(32).toString("base64url")],["P03L_ADMIN_EMAIL","a.fixture@gmail.com"],["P03L_MEMBER_EMAIL","b.fixture@gmail.com"]]),files=new Map();
let held=false;const owner="owner@example.invalid",rootId="live-root",meta=(id,name)=>({id,name,owner,private:true,editors:[],viewers:[],trashed:false});
const d={mode:"LIVE_PRIVATE",rootId,ownerEmail:owner,hash,hashBytes:hash,byteSize:Buffer.byteLength,uuid:randomUUID,nowMs:()=>Date.now(),sessionHash:x=>createHash("sha256").update(x).digest("base64url"),derive:(x,k)=>createHmac("sha256",k).update(x).digest("base64url"),decode,properties:{get:k=>props.get(k)??null,set:(k,v)=>{assert.ok(held);props.set(k,v)},remove:k=>{assert.ok(held);props.delete(k)}},lock:{tryLock(){if(held)return false;held=true;return true},releaseLock(){assert.ok(held);held=false}},drive:{folder:id=>meta(id,"NyanzManager-P03l-LIVE"),empty:()=>files.size===0,file:id=>files.get(id)?.meta,createJson(parent,name,value){assert.ok(held);const id=randomUUID(),m={...meta(id,name),parents:[parent],mimeType:"application/json",bytes:Buffer.byteLength(value)};files.set(id,{meta:m,value});return m},readText:id=>files.get(id)?.value}};
const moduleName=/\/\/ src\/app\/data\.mjs\nconst (M\d+)=/.exec(body)[1];
const model=new Function(body+"\nreturn "+moduleName+".createDemoData;")()({uuid:randomUUID});
const snapshot=model.snapshot();
for(const [group,rows,ops] of [["domain","shards","operations"],["medical","records","ops"],["notes","records","ops"]]){for(const k of Object.keys(snapshot[group][rows]))snapshot[group][rows][k]=[];snapshot[group][ops]={};snapshot[group].history=[];snapshot[group].conflicts=[];snapshot[group].generation=0}
for(const k of Object.keys(snapshot.notifications.inbox))snapshot.notifications.inbox[k]=[];snapshot.notifications.generation=0;snapshot.notifications.sequence=0;
const seed={schema:"nyanz-prepared-seed-v1",sourceSHA256:"a".repeat(64),snapshot,expected:[],sources:[]};
const req=()=>JSON.parse(request(d,{postData:{type:"text/plain",contents:JSON.stringify({apiVersion:1,requestId:"check",action:"view.load",payload:{}})}}));
assert.equal(req().code,"DISABLED");
assert.equal(step(d,seed,()=>{throw Error("no media")}).ok,true);
assert.equal(req().code,"DISABLED");
assert.equal(step(d,seed,()=>{}).code,"INITIALIZED_HTTP_DISABLED");
assert.equal(props.get("P03L_INIT"),"COMPLETE");assert.equal(props.get("P03L_HTTP_ENABLE"),"0");
assert.equal(step(d,seed,()=>{}).code,"INITIALIZED_HTTP_DISABLED");
assert.equal(step(d,{...seed,sourceSHA256:"b".repeat(64)},()=>{}).code,"ALREADY_INITIALIZED");
assert.equal(req().code,"DISABLED");assert.equal(held,false);
assert.equal(props.has("P03L_STAGE_HEAD"),false);assert.equal(props.has("P03L_SEED_STAGE_HEAD"),true);
console.log("Live candidate: RS256 verification, owner-only seed, idempotence, and disabled HTTP checks passed.");

const t=()=>Math.floor(Date.now()/1000);let claims;
d.fetch=(url,opts)=>{
 if(url==="https://www.googleapis.com/oauth2/v3/certs")return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({keys:[key]})};
 assert.equal(url,"https://oauth2.googleapis.com/token");assert.equal(opts.followRedirects,false);
 const input=enc({alg:"RS256",kid:"test"})+"."+enc(claims);
 return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({id_token:input+"."+sign("RSA-SHA256",Buffer.from(input),privateKey).toString("base64url")})}
};
d.drive.filesByName=(id,name)=>[...files.values()].filter(x=>x.meta.parents.includes(id)&&x.meta.name===name).map(x=>x.meta);
props.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");
const call=(action,payload={},auth)=>JSON.parse(request(d,{postData:{type:"text/plain",contents:JSON.stringify({apiVersion:1,requestId:randomUUID(),action,payload,...(auth?{auth}:{})})}}));
function login(email,sub){
 const verifier=randomBytes(32).toString("base64url"),c=call("session.challenge",{codeChallenge:d.sessionHash(verifier)});assert.equal(c.ok,true,c.code);
 claims={iss:"https://accounts.google.com",aud:"123-test.apps.googleusercontent.com",exp:t()+3600,iat:t(),nonce:c.data.nonce,email_verified:true,email,sub};
 return call("session.login",{state:c.data.state,code:"fixture-code",verifier});
}
assert.equal(call("view.load").ok,false);
const a=login("a.fixture@gmail.com","test-a");assert.equal(a.ok,true,a.code);
const token=a.data.session;
const b=login("b.fixture@gmail.com","test-b");assert.equal(b.ok,true,b.code);
assert.equal(login("outside@gmail.com","test-c").ok,false);
const z=call("record.create",{operationId:"live-create-cat",type:"cat",fields:{name:"保存試験猫",birth:null,arrival:null,death:null,memo:"original"}},token);assert.equal(z.ok,true,z.code);
const item=z.data?.item??z.data;
const v=call("view.load",{},b.data.session);assert.equal(v.ok,true,v.code);assert.ok(JSON.stringify(v).includes("保存試験猫"));
assert.equal(props.has("P03L_STAGE_HEAD"),false);
console.log("Live candidate: signed login, outsider rejection and shared save/readback passed.");
