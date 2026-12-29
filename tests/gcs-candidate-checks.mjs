import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createIncrementalSHA256} from "../src/app/incremental-sha256.mjs";
import {createGcsObjectPort} from "../src/p03e/gcs-object-port.mjs";
import {inventory,initial,step,cutoverChanges,reserveUsage,limits} from "../src/p03e/gcs-migration.mjs";
import {signedOriginal} from "../src/app/gcs-signed-media.mjs";
const hash=x=>createHash("sha256").update(x).digest("hex"),enc=x=>Buffer.from(x).toString("base64"),hex=x=>Buffer.from(x,"base64").toString("hex");
const bytes=Uint8Array.from({length:600001},(_,i)=>i%251),digest=hash(bytes),head={id:"head",version:"h",value:{kind:"head",format:"native-v3",generation:9,mediaCount:1,mediaBytes:bytes.length,shape:{a:1}}};
const m={id:"local-fixture-admin-a",name:"fixture.mp4",mime:"video/mp4",ext:"mp4",size:bytes.length,sha256:digest,raw:{key:"drive-original",bytes:bytes.length,sha256:digest}};
const rows=[{id:"m-"+m.id,version:"v1",value:{kind:"media",value:m,order:1024,access:["fixture-admin","fixture-member"]}}],entry=inventory(head,rows,hash).entries[0];
const h=createIncrementalSHA256();h.update(bytes.subarray(0,65));const cp=h.checkpoint(),h2=createIncrementalSHA256(cp);h2.update(bytes.subarray(65));assert.equal(h2.digest(),digest);assert.throws(()=>createIncrementalSHA256({...cp,total:66}));
const bucket="nyanz-test-123-us-west1",signer="nyanz-gcs-test@fixture-project.iam.gserviceaccount.com",startUrl="https://storage.googleapis.com/upload/storage/v1/b/"+bucket+"/o",session=startUrl+"?uploadType=resumable&upload_id=fixture",clock=Date.parse("2026-12-28T00:00:00Z");
let saved=null,uploaded=0,signed=0,requests=0,corrupt=false,lastRangeUrl=null;
const meta=()=>({bucket,name:entry.key,size:String(bytes.length),contentType:m.mime,metadata:{nyanzSha256:digest},generation:"123456",crc32c:"AAAAAA=="});
const response=(status,body=null,headers={})=>({status,text:body?JSON.stringify(body):"",headers});
const gcs=createGcsObjectPort({bucket,signer,hash,base64Text:enc,base64Hex:hex,now:()=>clock,request:r=>{
 requests++;
 if(r.url.startsWith("https://iamcredentials.googleapis.com/")){assert.equal(r.authenticated,true);const s=Buffer.from(JSON.parse(r.text).payload,"base64").toString();assert.match(s,/GOOG4-RSA-SHA256\n20261228T000000Z\n20261228\/auto\/storage\/goog4_request\n[a-f0-9]{64}/);signed++;return response(200,{signedBlob:Buffer.alloc(256,1).toString("base64")})}
 if(r.method==="post"){assert.ok(r.url.includes("ifGenerationMatch=0"));assert.equal(JSON.parse(r.text).cacheControl,"private, no-store");assert.equal(r.authenticated,true);return response(200,null,{Location:session})}
 if(r.method==="put"){assert.equal(r.url,session);assert.equal(r.authenticated,false);if(r.headers["Content-Range"].startsWith("bytes */"))return saved?response(200,meta()):response(308,null,uploaded?{Range:"bytes=0-"+(uploaded-1)}:{});const p=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers["Content-Range"]);assert.equal(Number(p[1]),uploaded);assert.deepEqual(r.bytes,bytes.slice(uploaded,uploaded+r.bytes.length));uploaded+=r.bytes.length;if(uploaded===bytes.length){saved=bytes.slice();return response(200,meta())}return response(308,null,{Range:"bytes=0-"+(uploaded-1)})}
 if(r.headers?.Range){lastRangeUrl=r.url;assert.ok(r.url.includes("generation=123456"));if(r.url.includes("response-content-type"))assert.equal(r.url,"https://storage.googleapis.com/"+bucket+"/"+entry.key+"?generation=123456&response-content-type=application%2Foctet-stream");const [a,b]=r.headers.Range.slice(6).split("-").map(Number),out=saved.slice(a,b+1);if(corrupt&&a===0)out[0]^=1;return {...response(206,null,{"Content-Range":"bytes "+a+"-"+b+"/"+bytes.length}),bytes:out}}
 return saved?response(200,meta()):response(404);
}});
const source={verify:(r,e)=>r.key===m.raw.key&&r.sha256===e.sha256,range:(r,o,n)=>bytes.slice(o,o+n)};
let state=initial(entry),charged={copy:0,verify:0};const args={source,gcs,chunkSize:256*1024,reserve:(k,n)=>charged[k]+=n};
for(let i=0;i<20&&state.phase!=="ready";i++)state=JSON.parse(JSON.stringify(step(entry,state,args)));
assert.equal(state.phase,"ready");assert.equal(charged.copy,bytes.length);assert.equal(charged.verify,bytes.length);assert.equal(uploaded,bytes.length);
let next=cutoverChanges(head,rows,[{entry,state}],hash);assert.equal(next.length,2);assert.equal(next[0].value.value.raw.key,entry.key);assert.equal(next[0].value.value.id,m.id);assert.equal(next[0].value.order,1024);assert.deepEqual(next[0].value.access,rows[0].value.access);assert.equal(next[1].value.generation,10);assert.equal(m.raw.key,"drive-original");
assert.throws(()=>cutoverChanges(head,rows,[{entry,state:{...state,phase:"verify"}}],hash),/GCS_UNVERIFIED/);assert.throws(()=>inventory({...head,value:{...head.value,mediaBytes:1}},rows,hash));
corrupt=true;let bad=initial(entry);assert.throws(()=>{for(let i=0;i<10;i++)bad=step(entry,bad,args)},/GCS_HASH_MISMATCH/);corrupt=false;
const link=gcs.signedGet(entry,state.object);assert.equal(signed,1);assert.ok(link.url.includes("generation=123456"));assert.ok(!link.url.includes("drive-original"));const data={id:m.id,mime:m.mime,size:m.size,...link};assert.equal(signedOriginal(data,m,clock/1000).url,link.url);assert.equal(signedOriginal({...data,url:link.url.replace("storage.googleapis.com","example.com")},m,clock/1000),null);assert.equal(signedOriginal(data,m,clock/1000+301),null);
let usage=reserveUsage(null,{month:"2026-12",kind:"test",bytes:limits.testTransfer-1,limit:limits.testTransfer});assert.throws(()=>reserveUsage(usage,{month:"2026-12",kind:"test",bytes:2,limit:limits.testTransfer}),/GCS_BUDGET_LIMIT/);assert.equal(reserveUsage(usage,{month:"2027-01",kind:"test",bytes:2,limit:limits.testTransfer}).counts.test,2);
console.log("PASS: SHA checkpoint, resumable migration, independent digest, CAS plan, keyless signature format, URL allowlist, quota reservation; no cloud calls",requests);

const heic={...entry,mime:"image/heic"},heicObject=state.object;
assert.deepEqual(gcs.range(heic,heicObject,0,17),bytes.slice(0,17));
assert.equal(lastRangeUrl,"https://storage.googleapis.com/"+bucket+"/"+entry.key+"?generation=123456&response-content-type=application%2Foctet-stream");
assert.deepEqual(gcs.range(entry,state.object,0,17),bytes.slice(0,17));
assert.equal(lastRangeUrl,"https://storage.googleapis.com/storage/v1/b/"+bucket+"/o/"+entry.key+"?alt=media&generation=123456");
const nativeLink=gcs.signedGet(heic,heicObject);
assert.equal(new URL(nativeLink.url).searchParams.has("response-content-type"),false);
const gasLink=gcs.signedGet(heic,heicObject,{binaryProbe:true});
assert.equal(new URL(gasLink.url).searchParams.get("response-content-type"),"application/octet-stream");
assert.throws(()=>gcs.signedGet(entry,state.object,{binaryProbe:true}),/GCS_INVALID_SIGN/);
