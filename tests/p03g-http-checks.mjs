import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash,createHmac,randomUUID,randomBytes} from "node:crypto";
const source=readFileSync(new URL("../gas/p03g/Code.gs",import.meta.url),"utf8");
const {initialize,request,stop}=new Function(source+"\nreturn {initialize:p03gInitialize_,request:p03gRequest_,stop:p03gStop_};")();
const hash=x=>createHash("sha256").update(x).digest("hex"),sessionHash=x=>createHash("sha256").update(x).digest("base64url"),encode=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const owner="fixture@example.invalid",rootId="p03g-root",clientId="1234-fixture.apps.googleusercontent.com",clientSecret="synthetic-test-only-secret",redirectUri="https://chicken-nanban-96.github.io/nyanzManager-test/connected/";
function setup(){
 const props=new Map([["P03G_ENABLE","SYNTHETIC_ONLY"],["P03G_ROOT_ID",rootId],["P03G_CLIENT_ID",clientId],["P03G_CLIENT_SECRET",clientSecret],["P03G_SEED",randomBytes(32).toString("base64url")],["P03G_ADMIN_EMAIL","fixture.admin@gmail.com"],["P03G_MEMBER_EMAIL","fixture.member@gmail.com"],["P03F_ENABLE","preserve"]]),files=new Map();
 let held=false,unsafe=false,fail=false,fetches=0,claims=null;
 const t=Date.parse("2026-12-22T00:00:00Z"),guard=()=>{if(!held)throw Error("LOCK_REQUIRED")},meta=(id,name)=>({id,name,owner,private:!unsafe,editors:[],viewers:[],trashed:false});
 const d={mode:"SYNTHETIC_ONLY",rootId,ownerEmail:owner,hash,hashBytes:hash,sessionHash,byteSize:Buffer.byteLength,nowMs:()=>t,uuid:randomUUID,
 properties:{get:k=>props.get(k)??null,set(k,v){guard();props.set(k,v)},remove(k){guard();props.delete(k)}},
 lock:{tryLock(){if(held)return false;held=true;return true},releaseLock(){guard();held=false}},
 drive:{folder:id=>meta(id,"NyanzManager-P03g-SYNTHETIC"),empty:id=>files.size===0,file:id=>files.get(id)?.meta,createJson(parent,name,value){guard();if(fail)throw Error("WRITE_FAILED");const id=randomUUID(),m={...meta(id,name),parents:[parent],mimeType:"application/json",bytes:Buffer.byteLength(value)};files.set(id,{meta:m,value});return m},readText:id=>files.get(id)?.value},
 derive:(v,seed)=>createHmac("sha256",seed).update(v).digest("base64url"),
 decode:s=>Buffer.from(s,"base64url").toString("utf8"),
 fetch:(url,opts)=>{guard();fetches++;assert.equal(url,"https://oauth2.googleapis.com/token");assert.equal(opts.followRedirects,false);assert.equal(opts.validateHttpsCertificates,true);assert.equal(opts.payload.client_secret,clientSecret);assert.equal(opts.payload.redirect_uri,redirectUri);assert.equal(opts.payload.grant_type,"authorization_code");assert.equal(opts.payload.client_id,clientId);assert.ok(opts.payload.code_verifier);return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({id_token:encode({alg:"RS256",kid:"fixture"})+"."+encode(claims)+".fixture"})}}
 };
 const call=(action,payload={},token)=>JSON.parse(request(d,{postData:{type:"text/plain",contents:JSON.stringify({apiVersion:1,requestId:randomUUID(),action,payload,...(token===undefined?{}:{auth:token})})}}));
 function login(email="fixture.admin@gmail.com",sub="subject-a"){
  const verifier=randomBytes(32).toString("base64url"),c=call("session.challenge",{codeChallenge:sessionHash(verifier)});assert.equal(c.ok,true,c.code);
  assert.equal(c.data.redirectUri,redirectUri);
  claims={iss:"https://accounts.google.com",aud:clientId,exp:t/1000+3600,iat:t/1000,nonce:c.data.nonce,email_verified:true,email,sub};
  return call("session.login",{state:c.data.state,code:"fixture-code",verifier});
 }
 return {d,props,files,call,login,enable:()=>props.set("P03G_HTTP_ENABLE","SYNTHETIC_ONLY"),unsafe:()=>unsafe=true,fail:()=>fail=true,held:()=>held,fetches:()=>fetches};
}
const rows=[],test=(name,fn)=>{try{fn();rows.push({name,ok:true})}catch(e){rows.push({name,ok:false,error:e.message})}};
test("HTTP初期値無効・所有者初期化のみ・旧名前空間維持",()=>{const x=setup();assert.equal(x.call("session.challenge",{codeChallenge:"a".repeat(43)}).code,"DISABLED");assert.equal(initialize(x.d).ok,true);assert.equal(x.props.get("P03G_INIT"),"COMPLETE");assert.equal(x.props.has("P03G_HTTP_ENABLE"),false);assert.equal(x.props.has("P03G_ADMIN_EMAIL"),false);assert.equal(x.props.get("P03F_ENABLE"),"preserve");assert.equal(x.call("session.challenge",{codeChallenge:"a".repeat(43)}).code,"DISABLED");const n=x.files.size;assert.equal(initialize(x.d).ok,false);assert.equal(x.files.size,n)});
test("非空・共有root・先行HTTP有効化を拒否",()=>{const a=setup();a.files.set("unrelated",{});assert.equal(initialize(a.d).ok,false);assert.equal(a.props.has("P03G_INIT"),false);const b=setup();b.unsafe();assert.equal(initialize(b.d).ok,false);const c=setup();c.enable();assert.equal(initialize(c.d).ok,false);assert.equal(c.files.size,0)});
test("初期化途中失敗は再初期化せずHTTP拒否",()=>{const x=setup();x.fail();assert.equal(initialize(x.d).ok,false);assert.equal(x.props.get("P03G_INIT"),"STARTED");x.enable();assert.equal(x.call("session.challenge",{codeChallenge:"a".repeat(43)}).code,"DISABLED");assert.equal(initialize(x.d).ok,false);assert.equal(x.held(),false)});
test("固定TLS交換・許可2名の記録共有・第三者拒否",()=>{const x=setup();assert.equal(initialize(x.d).ok,true);x.enable();const a=x.login(),b=x.login("fixture.member@gmail.com","subject-b");assert.equal(a.ok,true,a.code);assert.equal(b.ok,true,b.code);assert.equal(x.login("outsider@gmail.com","outsider").code,"FORBIDDEN");const r=x.call("record.create",{operationId:"p03g-card",type:"chartNumber",fields:{catId:"cat-a",hospitalId:"hospital-a",number:"0012"}},a.data.session);assert.equal(r.ok,true,r.code);assert.equal(x.call("record.get",{target:{type:"chartNumber",id:r.data.id}},b.data.session).data.item.number,"0012");assert.equal(x.fetches(),3);assert.equal(x.call("initializeP03g",{},a.data.session).code,"NOT_IMPLEMENTED");assert.equal(x.call("disableP03g",{},a.data.session).code,"NOT_IMPLEMENTED")});
test("GET相当・query・非text/plain・過大body・未認証拒否",()=>{const x=setup();assert.equal(initialize(x.d).ok,true);x.enable();const e={postData:{type:"text/plain",contents:"{}"}};for(const event of [{...e,queryString:"x=1"},{...e,pathInfo:"test"},{postData:{type:"application/json",contents:"{}"}},{}])assert.equal(JSON.parse(request(x.d,event)).code,"VALIDATION_ERROR");assert.equal(JSON.parse(request(x.d,{postData:{type:"text/plain;charset=UTF-8",contents:"x".repeat(524289)}})).code,"PAYLOAD_TOO_LARGE");assert.equal(x.call("record.list",{type:"cat"},"a".repeat(43)).code,"SESSION_EXPIRED");assert.equal(x.fetches(),0)});
test("緊急停止は全セッション失効・元記録保持",()=>{const x=setup();assert.equal(initialize(x.d).ok,true);x.enable();const a=x.login();assert.equal(a.ok,true,a.code);const head=x.props.get("P03G_HEAD"),count=x.files.size;assert.equal(stop(x.d.properties,x.d.lock).ok,true);assert.equal(x.props.has("P03G_HTTP_ENABLE"),false);assert.equal(JSON.parse(x.props.get("P03G_AUTH")).sessions.length,0);assert.equal(x.call("session.me",{},a.data.session).code,"DISABLED");assert.equal(x.props.get("P03G_HEAD"),head);assert.equal(x.files.size,count);x.enable();assert.equal(x.call("session.me",{},a.data.session).code,"SESSION_EXPIRED")});
console.table(rows);if(rows.some(x=>!x.ok))process.exitCode=1;
