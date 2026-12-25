import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createLargeMediaController} from "../src/p03e/large-media-controller.mjs";
import {uploadLargeMedia} from "../src/app/large-media-client.mjs";
const docs=new Map();let version=0;const store={get:id=>docs.has(id)?structuredClone(docs.get(id)):null,commit:rows=>{for(const r of rows){assert.equal(docs.get(r.id)?.version??null,r.version);docs.set(r.id,{id:r.id,version:String(++version),value:structuredClone(r.value)})}}};
const files=new Map(),sessions=new Map(),adopted=new Map();let seq=0,writes=0,statusReads=0,lose=true;
const transfer={reserve:()=>"f"+ ++seq,start:m=>{sessions.set(m.fileId,{offset:0,h:createHash("sha256")});return "private-session-"+m.fileId},status:m=>{statusReads++;const s=sessions.get(m.fileId);return files.has(m.fileId)?{complete:true,offset:m.size,raw:files.get(m.fileId)}:{complete:false,offset:s.offset}},chunk:(m,u,o,b)=>{writes++;assert.equal(u,"private-session-"+m.fileId);const s=sessions.get(m.fileId);assert.equal(o,s.offset);s.h.update(b);s.offset+=b.length;if(s.offset===m.size){assert.equal(s.h.digest("hex"),m.sha256);files.set(m.fileId,{key:m.fileId,bytes:m.size,sha256:m.sha256})}if(lose){lose=false;throw Error("TRANSFER_OUTCOME_UNKNOWN")}return {complete:files.has(m.fileId),offset:s.offset,raw:files.get(m.fileId)}},completed:m=>files.get(m.fileId)??null};
const controller=createLargeMediaController({store,transfer,rootId:"private-root",checkPrivate:(root,raw)=>{assert.equal(root,"private-root");if(raw)assert.ok(files.has(raw.key))},verifyType:()=>true,adopt:m=>adopted.set(m.id,m),committed:()=>false,decode:s=>new Uint8Array(Buffer.from(s,"base64"))});
const actor="fixture-admin",call=async(a,p)=>{const z=controller.handle(actor,a,p);assert.ok(!JSON.stringify(z).includes("private-session"));return z};
const block=Buffer.alloc(256*1024,42),size=25*1024*1024+17;let maxRead=0;const file={size,slice(a,b){maxRead=Math.max(maxRead,b-a);assert.ok(b-a<=1024*1024);return new Blob([Buffer.alloc(b-a,42)])}};
const z=await uploadLargeMedia(file,{call,uploadId:"one",mime:"video/quicktime",name:"video.mov"});assert.ok(z.ok,z.code);assert.equal(z.data.size,size);assert.equal(writes,Math.ceil(size/block.length));assert.equal(statusReads,1);assert.equal(adopted.size,1);assert.equal(maxRead,1024*1024);assert.equal(seq,1);
const replay=await call("media.large.finish",{uploadId:"one"});assert.deepEqual(replay,z);assert.equal(adopted.size,1);assert.equal(seq,1);
assert.equal(controller.handle("fixture-member","media.large.status",{uploadId:"one"}).code,"NOT_FOUND");
const mismatch=await call("media.large.begin",{uploadId:"one",name:"other.mov",mime:"video/quicktime",size,sha256:z.data.sha256});assert.equal(mismatch.code,"OPERATION_MISMATCH");
for(const [mime,name] of [["application/pdf","large.pdf"],["image/jpeg","photo.jpg"],["audio/mp4","voice.m4a"]]){const r=await uploadLargeMedia(new Blob([block,block]),{call,uploadId:name.split(".")[0],mime,name});assert.ok(r.ok,r.code)}
console.log("Large media controller/client: >24 MiB video, bounded slices, lost response recovery, no duplicate originals, actor separation, PDF/image/audio path passed.");
