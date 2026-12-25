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

// GAS-compatible arithmetic: compare against Node's independent RSA implementation at all supported key sizes.
for(const bits of [2048,3072,4096]){
 const pair=generateKeyPairSync("rsa",{modulusLength:bits,publicExponent:65537}),jwk={...pair.publicKey.export({format:"jwk"}),kid:"gas-"+bits,alg:"RS256",use:"sig"};
 const msg=enc({alg:"RS256",kid:jwk.kid})+"."+enc({sub:"gas-compat"}),signature=sign("RSA-SHA256",Buffer.from(msg),pair.privateKey),token=msg+"."+signature.toString("base64url");
 assert.equal(verify(token,[jwk],hash,decode),true);
 const altered=Buffer.from(signature);altered[altered.length-1]^=1;assert.throws(()=>verify(msg+"."+altered.toString("base64url"),[jwk],hash,decode),/TOKEN_SIGNATURE/);
 assert.throws(()=>verify(msg+"."+jwk.n,[jwk],hash,decode),/TOKEN_SIGNATURE/);
}
assert.ok(!/\b\d+n\b|\bBigInt\s*\(/.test(body),"GAS bundle must not use BigInt syntax");
assert.equal(fixtures({}).ok,false);
const props=new Map([["P03L_ENABLE","LIVE_PRIVATE"],["P03L_ROOT_ID","live-root"],["P03L_CAPACITY_PROFILE","large_trial"],["P03L_CLIENT_ID","123-test.apps.googleusercontent.com"],["P03L_CLIENT_SECRET","test-only-secret-123"],["P03L_SEED",randomBytes(32).toString("base64url")],["P03L_ADMIN_EMAIL","a.fixture@gmail.com"],["P03L_MEMBER_EMAIL",""]]),files=new Map();
let held=false,headFault=false;const owner="owner@example.invalid",rootId="live-root",meta=(id,name)=>({id,name,owner,private:true,editors:[],viewers:[],trashed:false});
const d={mode:"LIVE_PRIVATE",rootId,ownerEmail:owner,hash,hashBytes:hash,byteSize:Buffer.byteLength,uuid:randomUUID,nowMs:()=>Date.now(),sessionHash:x=>createHash("sha256").update(x).digest("base64url"),derive:(x,k)=>createHmac("sha256",k).update(x).digest("base64url"),decode,properties:{get:k=>props.get(k)??null,set:(k,v)=>{assert.ok(held);if(k==='P03L_HEAD'&&headFault){headFault=false;throw Error('WRITE_FAILED')}props.set(k,v)},remove:k=>{assert.ok(held);props.delete(k)}},lock:{tryLock(){if(held)return false;held=true;return true},releaseLock(){assert.ok(held);held=false}},drive:{folder:id=>meta(id,"NyanzManager-P03l-LIVE"),empty:()=>files.size===0,file:id=>files.get(id)?.meta,createJson(parent,name,value){assert.ok(held);const id=randomUUID(),m={...meta(id,name),parents:[parent],mimeType:"application/json",bytes:Buffer.byteLength(value)};files.set(id,{meta:m,value});return m},readText:id=>files.get(id)?.value}};
const moduleName=/\/\/ src\/app\/data\.mjs\nconst (M\d+)=/.exec(body)[1];
const model=new Function(body+"\nreturn "+moduleName+".createDemoData;")()({uuid:randomUUID});
const snapshot=model.snapshot();
for(const [group,rows,ops] of [["domain","shards","operations"],["medical","records","ops"],["notes","records","ops"]]){for(const k of Object.keys(snapshot[group][rows]))snapshot[group][rows][k]=[];snapshot[group][ops]={};snapshot[group].history=[];snapshot[group].conflicts=[];snapshot[group].generation=0}
for(const k of Object.keys(snapshot.notifications.inbox))snapshot.notifications.inbox[k]=[];snapshot.notifications.generation=0;snapshot.notifications.sequence=0;
const seed={schema:"nyanz-prepared-seed-v1",sourceSHA256:"a".repeat(64),snapshot,expected:[],sources:[]};
const req=()=>JSON.parse(request(d,{postData:{type:"text/plain",contents:JSON.stringify({apiVersion:1,requestId:"check",action:"view.load",payload:{}})}}));
assert.equal(req().code,"DISABLED");
held=true;assert.equal(step(d,seed,()=>{}).code,"BUSY");held=false;
assert.equal(step(d,seed,()=>{throw Error("no media")}).ok,true);
assert.equal(req().code,"DISABLED");
assert.equal(step(d,seed,()=>{}).code,"INITIALIZED_HTTP_DISABLED");
assert.equal(props.get("P03L_INIT"),"COMPLETE");assert.equal(props.get("P03L_HTTP_ENABLE"),"0");
assert.equal(step(d,seed,()=>{}).code,"INITIALIZED_HTTP_DISABLED");
assert.equal(step(d,{...seed,sourceSHA256:"b".repeat(64)},()=>{}).code,"ALREADY_INITIALIZED");
assert.equal(req().code,"DISABLED");assert.equal(held,false);
assert.equal(props.has("P03L_STAGE_HEAD"),false);assert.equal(props.has("P03L_SEED_STAGE_HEAD"),true);
const reconcile=new Function(body+"\nreturn liveReconcileMaintenanceTrigger_;")();
const keep={getHandlerFunction:()=>"other"},triggerRows=[keep,...Array.from({length:3},()=>({getHandlerFunction:()=>"tickNyanzLiveBackup"}))];
const script={getProjectTriggers:()=>triggerRows.slice(),deleteTrigger:t=>triggerRows.splice(triggerRows.indexOf(t),1),newTrigger:name=>({timeBased(){return this},everyMinutes(n){assert.equal(n,15);return this},create(){triggerRows.push({getHandlerFunction:()=>name})}})};
reconcile("tickNyanzLiveBackup",true,5,script);assert.equal(triggerRows.length,2);
reconcile("tickNyanzLiveBackup",false,5,script);assert.deepEqual(triggerRows,[keep]);
reconcile("runP03gNotifications",true,15,script);reconcile("runP03gNotifications",true,15,script);assert.equal(triggerRows.length,2);
console.log("Live candidate: RS256 verification, owner-only seed, idempotence, disabled HTTP and scoped trigger reconciliation checks passed.");

const t=()=>Math.floor(Date.now()/1000);let claims;
d.fetch=(url,opts)=>{
 if(url==="https://www.googleapis.com/oauth2/v3/certs")return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({keys:[key]})};
 assert.equal(url,"https://oauth2.googleapis.com/token");assert.equal(opts.followRedirects,false);
 const input=enc({alg:"RS256",kid:"test"})+"."+enc(claims);
 return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({id_token:input+"."+sign("RSA-SHA256",Buffer.from(input),privateKey).toString("base64url")})}
};
d.nativeOriginals=true;d.binaryTransfer={decode:s=>new Uint8Array(Buffer.from(s,"base64")),encode:b=>Buffer.from(b).toString("base64")};
d.drive.createBinary=(parent,name,mime,bytes)=>{assert.ok(held);const id=randomUUID(),m={...meta(id,name),parents:[parent],mimeType:mime,bytes:bytes.length};files.set(id,{meta:m,binary:new Uint8Array(bytes)});return m};d.drive.readBinary=id=>new Uint8Array(files.get(id).binary);
d.drive.renameBinary=(id,name)=>{assert.ok(held);files.get(id).meta.name=name};d.drive.readThumbnail=id=>files.get(id)?.binary?Uint8Array.from([255,216,255,0,255,217]):null;
d.drive.filesByName=(id,name)=>[...files.values()].filter(x=>x.meta.parents.includes(id)&&x.meta.name===name).map(x=>x.meta);

 // The owner must explicitly upgrade while HTTP is disabled. No migration on a user's first save.
 const optimize=new Function(body+"\nreturn liveOptimizeStorage_;")();
 props.set("P03L_NATIVE_SEED_COMPLETE","YES");
 const beforeOptimize=props.get("P03L_HEAD");
 props.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");
 assert.equal(optimize(d).code,"HTTP_MUST_BE_DISABLED");assert.equal(props.get("P03L_HEAD"),beforeOptimize);
 props.set("P03L_HTTP_ENABLE","0");
 let progress=optimize(d);assert.equal(progress.code,"OPTIMIZATION_PROGRESS");assert.ok(props.has("P03L_OPTIMIZE_CHECKPOINT"));assert.equal(props.get("P03L_HEAD"),beforeOptimize);
 const checkpoint=props.get("P03L_OPTIMIZE_CHECKPOINT");progress=optimize(d);assert.equal(progress.code,"OPTIMIZATION_PROGRESS");assert.notEqual(props.get("P03L_OPTIMIZE_CHECKPOINT"),checkpoint);assert.equal(props.get("P03L_HEAD"),beforeOptimize);
 headFault=true;let optimized=progress;
 for(let i=0;i<100&&optimized.code==="OPTIMIZATION_PROGRESS";i++){optimized=optimize(d);assert.equal(props.get("P03L_HEAD"),beforeOptimize)}
 assert.equal(optimized.code,"OUTCOME_UNKNOWN");assert.ok(props.has("P03L_OPTIMIZE_CHECKPOINT"));assert.equal(props.get("P03L_HEAD"),beforeOptimize);
 optimized=optimize(d);assert.equal(optimized.code,"STORAGE_OPTIMIZED");assert.equal(optimized.data.generation,JSON.parse(beforeOptimize).generation+1);
 assert.equal(props.has("P03L_OPTIMIZE_CHECKPOINT"),false);const optimizedHead=props.get("P03L_HEAD");assert.equal(optimize(d).code,"ALREADY_OPTIMIZED");assert.equal(props.get("P03L_HEAD"),optimizedHead);
 console.log("Resumable storage optimization: disabled guard, bounded progress, failed HEAD recovery, successful conversion, idempotence passed.");

props.set("P03L_HTTP_ENABLE","LIVE_PRIVATE");
const call=(action,payload={},auth)=>JSON.parse(request(d,{postData:{type:"text/plain",contents:JSON.stringify({apiVersion:1,requestId:randomUUID(),action,payload,...(auth?{auth}:{})})}}));
function login(email,sub){
 const verifier=randomBytes(32).toString("base64url"),c=call("session.challenge",{codeChallenge:d.sessionHash(verifier)});assert.equal(c.ok,true,c.code);
 claims={iss:"https://accounts.google.com",aud:"123-test.apps.googleusercontent.com",exp:t()+3600,iat:t(),nonce:c.data.nonce,email_verified:true,email,sub};
 return call("session.login",{state:c.data.state,code:"fixture-code",verifier});
}
assert.equal(call("view.load").ok,false);
const realFetch=d.fetch;for(const [upstream,expected] of [["invalid_client","AUTH_TOKEN_CLIENT"],["invalid_grant","AUTH_TOKEN_GRANT"]]){d.fetch=()=>({getResponseCode:()=>400,getContentText:()=>JSON.stringify({error:upstream,error_description:"do not expose this"})});assert.equal(login("a.fixture@gmail.com","test-a").code,expected)}d.fetch=realFetch;
const badVerifier=randomBytes(32).toString("base64url"),badChallenge=call("session.challenge",{codeChallenge:d.sessionHash(badVerifier)});assert.equal(call("session.login",{state:badChallenge.data.state,code:"fixture-code",verifier:randomBytes(32).toString("base64url")}).code,"AUTH_CHALLENGE");
const a=login("a.fixture@gmail.com","test-a");assert.equal(a.ok,true,a.code);
const token=a.data.session;
assert.equal(login("b.fixture@gmail.com","test-b").ok,false);
const invite=new Function(body+"\nreturn liveInviteMember_;")();props.set("P03L_MEMBER_EMAIL","b.fixture@gmail.com");assert.equal(invite(d).code,"MEMBER_INVITED");
const b=login("b.fixture@gmail.com","test-b");assert.equal(b.ok,true,b.code);props.set("P03L_MEMBER_EMAIL","other.fixture@gmail.com");assert.equal(invite(d).ok,false);props.delete("P03L_MEMBER_EMAIL");
assert.equal(login("outside@gmail.com","test-c").ok,false);
const z=call("record.create",{operationId:"live-create-cat",type:"cat",fields:{name:"保存試験猫",birth:null,arrival:null,death:null,memo:"original"}},token);assert.equal(z.ok,true,z.code);
const item=z.data?.item??z.data;
const v=call("view.load",{},b.data.session);assert.equal(v.ok,true,v.code);assert.ok(JSON.stringify(v).includes("保存試験猫"));
assert.equal(props.has("P03L_STAGE_HEAD"),false);
console.log("Live candidate: signed login, outsider rejection and shared save/readback passed.");

const change={operationId:"live-cat-edit",target:{type:"cat",id:item.id},expectedRevision:item.revision,fields:{name:"変更後の猫",birth:null,arrival:null,death:null,memo:"test"}};
headFault=true;const oldHead=props.get("P03L_HEAD");assert.equal(call("record.update",change,token).code,"OUTCOME_UNKNOWN");assert.equal(props.get("P03L_HEAD"),oldHead);
const revised=call("record.update",change,token);assert.equal(revised.ok,true,revised.code);assert.equal(call("record.update",change,token).data.revision,revised.data.revision);assert.equal(call("record.update",{...change,operationId:"live-cat-stale"},b.data.session).code,"CONFLICT");
const upload=call("media.begin",{uploadId:"live-image",name:"fixture.jpg",mime:"image/jpeg",size:6},token);assert.equal(upload.ok,true,upload.code);
const id=upload.data.id;assert.equal(call("media.chunk",{id,offset:0,hex:"ffd8ff00ffd9"},token).ok,true);assert.equal(call("media.finish",{id},token).ok,true);
const hospital=call("record.create",{operationId:"live-hospital-media",type:"hospital",fields:{name:"架空病院",isPrimary:false,primaryDoctorName:"",memo:{value:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[{type:"attachment",attrs:{useId:"live-use"}}]}]}},attachments:[{id:"live-use",attachmentId:id,placement:"inline",displayMode:"card",previewSize:"medium"}]}}},token);
assert.equal(hospital.ok,true,hospital.code);assert.equal(call("media.info",{id},b.data.session).data.size,6);assert.equal(call("media.read",{id,offset:0,length:6},b.data.session).data.hex,"ffd8ff00ffd9");assert.equal(props.has("P03L_STAGE_HEAD"),true);
console.log("Live candidate: failed HEAD write, idempotent retry, stale update and hospital media readback passed.");

const nativeBytes=new Uint8Array(1024*1024);nativeBytes.set([255,216,255]);nativeBytes.set([255,217],nativeBytes.length-2);
const nativePayload={uploadId:"native-1m",name:"native.jpg",mime:"image/jpeg",size:nativeBytes.length,sha256:hash(nativeBytes),base64:Buffer.from(nativeBytes).toString("base64")};
const beforeRaw=[...files.values()].filter(f=>f.binary).length;
const n=call("media.upload",nativePayload,token);assert.equal(n.ok,true,n.code);assert.equal(call("media.upload",nativePayload,token).data.id,n.data.id);assert.equal([...files.values()].filter(f=>f.binary).length,beforeRaw+1);
assert.equal(call("media.readNative",{id:n.data.id},b.data.session).ok,false);
const nc=call("record.create",{operationId:"native-hospital",type:"hospital",fields:{name:"native-original-hospital",isPrimary:false,primaryDoctorName:"",memo:{value:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[{type:"attachment",attrs:{useId:"native-use"}}]}]}},attachments:[{id:"native-use",attachmentId:n.data.id,placement:"inline",displayMode:"card",previewSize:"medium"}]}}},token);assert.equal(nc.ok,true,nc.code);
assert.equal([...files.values()].filter(f=>f.binary).length,beforeRaw+1,"formal save must reuse original");
const nativeStored=[...files.values()].find(f=>f.binary?.length===1024*1024);assert.match(nativeStored.meta.name,/病院.*画像01__[a-f0-9]{12}\.jpg$/);const nt=call("media.thumbnail.get",{id:n.data.id},b.data.session);assert.equal(nt.ok,true,nt.code);assert.equal(nt.data.hex,"ffd8ff00ffd9");assert.equal(call("media.thumbnail.get",{id:n.data.id}).ok,false);
const nr=call("media.readNative",{id:n.data.id},b.data.session);assert.equal(nr.ok,true,nr.code);assert.equal(nr.data.sha256,nativePayload.sha256);assert.equal(nr.data.base64,nativePayload.base64);assert.equal(call("media.readNative",{id:n.data.id}).ok,false);
for(const mib of [5,10,21]){
 const bytes=new Uint8Array(mib*1024*1024);bytes.set([255,216,255]);bytes.set([255,217],bytes.length-2);
 const payload={uploadId:"native-"+mib+"m",name:"native-"+mib+".jpg",mime:"image/jpeg",size:bytes.length,sha256:hash(bytes),base64:Buffer.from(bytes).toString("base64")};
 const count=[...files.values()].filter(f=>f.binary).length;
 const z=call("media.upload",payload,token);assert.equal(z.ok,true,z.code);assert.equal([...files.values()].filter(f=>f.binary).length,count+1);
 const a=call("record.create",{operationId:"native-hospital-"+mib,type:"hospital",fields:{name:"native-original-"+mib,isPrimary:false,primaryDoctorName:"",memo:{value:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[{type:"attachment",attrs:{useId:"native-use-"+mib}}]}]}},attachments:[{id:"native-use-"+mib,attachmentId:z.data.id,placement:"inline",displayMode:"card",previewSize:"medium"}]}}},token);assert.equal(a.ok,true,a.code);assert.equal([...files.values()].filter(f=>f.binary).length,count+1);
 const q=call("media.readNative",{id:z.data.id},b.data.session);assert.equal(q.ok,true,q.code);assert.equal(q.data.base64,payload.base64);
 console.log("Native original: "+mib+" MiB single upload, single raw file, formal reference and single read verified.");
}
console.log("Native original: 1 MiB one request upload, one raw file, idempotent staging, shared read and authorization passed.");
const due=new Function(body+"\nreturn liveBackupDue_;")(),now=Date.now(),baseStatus={requestedAt:null,schedule:"weekly",lastStep:null,lastCheckedAt:now};
assert.equal(due(baseStatus,now),false);assert.equal(due({...baseStatus,lastCheckedAt:null},now),true);
assert.equal(due({...baseStatus,lastCheckedAt:now-7*86400000},now),true);assert.equal(due({...baseStatus,schedule:"off",lastCheckedAt:null},now),false);
assert.equal(due({...baseStatus,schedule:"off",requestedAt:now},now),true);assert.equal(due({...baseStatus,lastStep:{at:now,code:"OK",complete:false}},now),true);
assert.equal(due({...baseStatus,lastStep:{at:now,code:"BUSY",complete:false},lastCheckedAt:null},now),false);
console.log("Live candidate: owner schedule due checks passed.");

const journalModule=/\/\/ src\/p03e\/snapshot-journal\.mjs\nconst (M\d+)=/.exec(body)[1],planNames=new Function(body+"\nreturn "+journalModule+".originalNamePlan;")();
const nameMedia=[{id:"local-pdf-a",mime:"application/pdf",ext:"pdf"},{id:"local-pdf-b",mime:"application/pdf",ext:"pdf"},{id:"local-image",mime:"image/jpeg",ext:"jpg"},{id:"local-shared",mime:"video/mp4",ext:"mp4"}],nameSnapshot={domain:{shards:{cat:[{id:"c1",type:"cat",name:"猫A"},{id:"c2",type:"cat",name:"猫B"}],visit:[{id:"v1",type:"visit",date:{value:"2026-12-20"},cats:[{catId:"c1",attachments:[{attachmentId:"local-pdf-a"},{attachmentId:"local-pdf-b"},{attachmentId:"local-image"}]},{catId:"c2",attachments:[]}],commonAttachments:[{attachmentId:"local-shared"}]}]},history:[]},medical:{records:{},history:[]},notes:{records:{},history:[]}};
const named=planNames(nameSnapshot,nameMedia,hash);assert.match(named.get("local-pdf-a"),/^2026-12-20_猫A_診察記録_PDF01__[a-f0-9]{12}\.pdf$/);assert.match(named.get("local-pdf-b"),/_PDF02__/);assert.match(named.get("local-image"),/_画像01__/);assert.match(named.get("local-shared"),/^2026-12-20_猫A・猫B_診察記録_共通_動画01__/);assert.equal(new Set(named.values()).size,4);
const orphan=planNames({domain:{shards:{cat:[]},history:[]},medical:{records:{},history:[]},notes:{records:{},history:[]}},nameMedia,hash);assert.match(orphan.get("local-pdf-a"),/^日付不明_関連資料_PDF__/);console.log("Context naming: visit date, individual cat, media ordinal, shared files and fallback verified.");

const cleanupSource=read("gas/live/Cleanup.gs"),cleanup=new Function(body+"\n"+cleanupSource+"\nreturn nyanzCleanImportedBodies_;")();
const importedPdf=new Uint8Array(Buffer.from("%PDF-1.4\n% one time cleanup fixture\n%%EOF"));
const importedMedia=call("media.upload",{uploadId:"cleanup-pdf",name:"apple-original.pdf",mime:"application/pdf",size:importedPdf.length,sha256:hash(importedPdf),base64:Buffer.from(importedPdf).toString("base64")},token);assert.equal(importedMedia.ok,true,importedMedia.code);
const tokenText="![PDF](Attachments/apple-original.pdf)",missingText="![画像](Attachments/missing.jpg)",externalText="[病院](https://example.invalid/Attachments/keep.pdf)";
const richCleanup={value:{editorSchemaVersion:1,doc:{type:"doc",content:[{type:"paragraph",content:[{type:"text",text:"検査結果：問題なし"}]},{type:"paragraph",content:[{type:"text",text:tokenText},{type:"attachment",attrs:{useId:"cleanup-use"}}]},{type:"paragraph",content:[{type:"text",text:missingText},{type:"text",text:" 【元のメモに添付あり・原本未取得】"}]},{type:"paragraph",content:[{type:"text",text:externalText}]}]}},attachments:[{id:"cleanup-use",attachmentId:importedMedia.data.id,placement:"inline",displayMode:"preview",previewSize:"medium",displayName:"apple-original.pdf"}]};
const importedNote=call("record.create",{operationId:"cleanup-note",type:"note",fields:{title:"移行整理の架空メモ",scope:{mode:"none",catIds:[]},hospitalId:null,folderId:null,tagIds:[],body:richCleanup,importSource:{path:"fixture.md",sourceHash:"a".repeat(64),start:0,end:100,originalTitle:"fixture",createdAt:null,updatedAt:null,fileModifiedAt:null}}},token);
assert.equal(importedNote.ok,true,importedNote.code);const cleanupId=importedNote.data.id,original=call("record.get",{target:{type:"note",id:cleanupId}},token).data.item;
const result=cleanup(d);assert.equal(result.ok,true,result.code);assert.equal(result.data.records,1);assert.equal(result.data.removed,1);assert.equal(result.data.missing,1);
const after=call("record.get",{target:{type:"note",id:cleanupId}},token).data.item;assert.equal(after.revision,original.revision+1);assert.equal(after.updatedAt,original.updatedAt);assert.deepEqual(after.importSource,original.importSource);assert.deepEqual(after.attachments,original.attachments);assert.ok(!JSON.stringify(after.body).includes("Attachments/apple-original.pdf"));assert.ok(JSON.stringify(after.body).includes("画像 原本未取得"));assert.ok(JSON.stringify(after.body).includes(externalText));assert.ok(JSON.stringify(after.body).includes("検査結果：問題なし"));assert.ok(JSON.stringify(after.body).includes("cleanup-use"));
assert.equal(call("media.readNative",{id:importedMedia.data.id},token).data.base64,Buffer.from(importedPdf).toString("base64"));assert.equal(cleanup(d).code,"ALREADY_CLEAN");console.log("One-time live body cleanup: current record, missing marker, external links, revision, attachment bytes and idempotence passed.");
