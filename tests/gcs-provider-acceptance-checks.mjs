import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const code=fs.readFileSync(new URL("../gas/live/GcsOwnerAcceptance.gs",import.meta.url),"utf8");
const ctx=vm.createContext({});
vm.runInContext(code,ctx);
assert.equal(typeof ctx.verifyNyanzGcsProviderAcceptance,"function");
// Deny before any provider traffic if migration still running or cutover complete.
const deps={properties:{get:k=>k==="P03L_GCS_STORAGE_MODE"?"GCS":null}};
let cloud=0;
Object.assign(ctx,{nfOwner_:fn=>fn(deps),nfGcsRequireApproved_:()=>({}),nfStore_:()=>({}),nfState_:()=>({}),nfGcsCandidatePort_:()=>({completed:()=>{cloud++}}),nfAssert_:(x,c)=>{if(!x)throw Error(c)},nfGcsWorkerState_:()=>({phase:"running"})});
assert.equal(ctx.verifyNyanzGcsProviderAcceptance().code,"GCS_ACCEPTANCE_STATE");
assert.equal(cloud,0);
deps.properties.get=()=>null;
assert.equal(ctx.verifyNyanzGcsProviderAcceptance().code,"GCS_ACCEPTANCE_STATE");
assert.equal(cloud,0);
ctx.nfGcsWorkerState_=()=>({phase:"paused"});ctx.nfGcsCheckCutoverCandidate_=()=>({ok:false});
assert.equal(ctx.verifyNyanzGcsProviderAcceptance().code,"GCS_NOT_READY");
assert.equal(ctx.verifyNyanzGcsProviderAcceptance().data.stage,"CHECK_PLAN");
assert.equal(cloud,0);
assert.ok(!/P03L_GCS_(?:REAL_TESTS_VERIFIED|CUTOVER_APPROVED)/.test(code));
console.log("PASS: acceptance syntax and early safety gates; real provider tests remain owner-only");

assert.equal(ctx.nfGcsProbeError_({message:"Address unavailable: https://private.invalid/token"}),"ADDRESS_UNAVAILABLE");
assert.equal(ctx.nfGcsProbeError_({message:"private credential text"}),"OTHER");
let options;const link={url:"https://storage.googleapis.com/test/path?X-Goog-Credential=a%2Fb"};const good=ctx.nfGcsSignedProbe_({fetch:(u,o)=>{assert.equal(u,link.url);options=o;return {getResponseCode:()=>206,getContent:()=>[1]}}},link,1);assert.equal(good.ok,true);assert.equal(options.escaping,false);assert.equal(options.headers.Range,"bytes=0-0");
assert.equal(ctx.nfGcsSignedProbe_({fetch:()=>{throw Error("Address unavailable: secret")}},link,1).detail,"ADDRESS_UNAVAILABLE");
assert.equal(ctx.nfGcsSignedProbe_({fetch:()=>({getResponseCode:()=>403})},link,1).code,"GCS_SIGNED_HTTP_403");

const diagDeps={nowMs:()=>1,hashBytes:()=>"digest",fetch:()=>({getResponseCode:()=>206,getContent:()=>[1],getAllHeaders:()=>({"Content-Range":"bytes 0-0/2"})})};
assert.equal(ctx.nfGcsDiagRequest_(diagDeps,"https://storage.googleapis.com/example",{},true,1,2,"digest").ok,true);
assert.equal(ctx.nfGcsDiagRequest_({...diagDeps,fetch:()=>{throw Error("Bandwidth quota exceeded: secret")}},"https://storage.googleapis.com/example",{},true,1,2,"digest").error,"BANDWIDTH_QUOTA");
assert.equal(ctx.nfGcsDiagRequest_({...diagDeps,fetch:()=>({getResponseCode:()=>403})},"https://storage.googleapis.com/example",{},true,1,2,"digest").status,403);
assert.equal(typeof ctx.diagnoseNyanzGcsTransport,"function");

assert.equal(typeof ctx.diagnoseNyanzGcsBinary,"function");
const details=ctx.nfGcsDetailedRead_(()=>{throw Error("Service error: UrlFetchApp") },"https://storage.googleapis.com/example",{},200,1,()=>"x","x",[]);
assert.equal(details.phase,"FETCH");
assert.equal(details.message,"Service error: UrlFetchApp");
const contentFail=ctx.nfGcsDetailedRead_(()=>({getResponseCode:()=>200,getContent:()=>{throw Error("content failure")}}),"https://storage.googleapis.com/example",{},200,1,()=>"x","x",[]);
assert.equal(contentFail.phase,"CONTENT");assert.equal(contentFail.status,200);
assert.equal(ctx.nfGcsDetailedRead_(()=>({getResponseCode:()=>200,getContent:()=>[1]}),"https://storage.googleapis.com/example",{},200,1,()=>"x","x",[]).ok,true);
const secret="https://storage.googleapis.com/signed?X-Goog-Signature=private";const redacted=ctx.nfGcsSafeProbeMessage_({message:"Failed "+secret+" Bearer private-token-value"},[secret,"private-token-value"]);assert.ok(!redacted.includes("private"));
