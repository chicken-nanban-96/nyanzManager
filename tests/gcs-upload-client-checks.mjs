import assert from "node:assert/strict";
import {uploadLargeMedia} from "../src/app/large-media-client.mjs";
const size=16*1024*1024+1,sha256="a".repeat(64),file=new Blob([new Uint8Array(size)]),session="https://storage.googleapis.com/upload/storage/v1/b/fixture-bucket/o?uploadType=resumable&upload_id=abc",name="x.mp4",mime="video/mp4";
let writes=0,finishes=0,progress=[];
const invoke=async (action,p)=>{
 if(action==="media.large.begin")return {ok:true,data:{size,offset:0,complete:false,sessionUrl:session}};
 assert.equal(action,"media.large.finish");finishes++;
 return finishes<=2?{ok:false,code:"GCS_VERIFY_PENDING",data:{verifiedBytes:finishes*8*1024*1024,size}}:{ok:true,data:{id:"local-fixture-admin-x",name,mime,size,sha256}}
};
const r=await uploadLargeMedia(file,{call:invoke,uploadId:"x",name,mime,knownHash:sha256,direct:true,sendDirect:async(u,f)=>{assert.equal(u,session);assert.equal(f,file);writes++;return 200},progress:x=>progress.push(x)});
assert.ok(r.ok);assert.equal(writes,1);assert.equal(finishes,3);assert.deepEqual(progress.filter(x=>x.phase==="verify").map(x=>x.n),[8*1024*1024,16*1024*1024]);
const bad=await uploadLargeMedia(file,{call:async a=>a==="media.large.begin"?{ok:true,data:{size,offset:0,complete:false,sessionUrl:session.replace("storage.googleapis.com","evil.invalid")}}:assert.fail("finish"),uploadId:"x",name,mime,knownHash:sha256,direct:true,sendDirect:async()=>assert.fail("upload")});
assert.equal(bad.code,"DIRECT_UPLOAD_UNAVAILABLE");console.log("PASS: GCS upload URI allowlist and no retransmission during bounded verification");

let offset=0,checked=0;
const chunkResult=await uploadLargeMedia(file,{call:async (a,p)=>{
 if(a==="media.large.begin")return {ok:true,data:{size,offset:0,complete:false,chunkBytes:2*1024*1024}};
 if(a==="media.large.chunk"){assert.equal(p.offset,offset);offset+=Buffer.from(p.base64,"base64").length;return {ok:true,data:{size,offset,complete:offset===size,chunkBytes:2*1024*1024}}}
 if(a==="media.large.finish"){checked++;return checked<=2?{ok:false,code:"GCS_VERIFY_PENDING",data:{verifiedBytes:checked*8*1024*1024,size}}:{ok:true,data:{id:"local-fixture-admin-x",name,mime,size,sha256}}}
 assert.fail(a)
},uploadId:"x",name,mime,knownHash:sha256,direct:false});
assert.ok(chunkResult.ok);assert.equal(offset,size);assert.equal(checked,3);
