import assert from "node:assert/strict";
import {createHash,webcrypto} from "node:crypto";
import {createConnectedMedia} from "../src/app/connected-media.mjs";
if(!globalThis.crypto)Object.defineProperty(globalThis,"crypto",{value:webcrypto});
const MiB=1024*1024,unit=2*1024*1024,size=25*MiB+13;
const mov=new Uint8Array(16);new DataView(mov.buffer).setUint32(0,16);mov.set(Buffer.from("ftypqt  "),4);
const createFile=(name,type,header,tail=new Uint8Array())=>{
 const blob=new Blob([header,new Uint8Array(size-header.length-tail.length),tail],{type});
 const f={name,type,size:blob.size,async arrayBuffer(){throw Error("WHOLE_FILE_READ")},slice(a,b){assert.ok(b-a<=2*MiB);return blob.slice(a,b)}};return {f,blob};
};
let seq=0,largeCalls=0,smallCalls=0,open=null,revoked=[],download=null,corrupt=false,readLengths=[],maxAccepted=24*MiB;
const call=async(a,p)=>{
 if(a==="media.large.begin"){largeCalls++;open={...p,offset:0,h:createHash("sha256"),id:"local-fixture-admin-"+p.uploadId};return {ok:true,data:{id:open.id,size:open.size,offset:0,chunkBytes:unit,complete:false}}}
 if(a==="media.large.chunk"){assert.equal(open.uploadId,p.uploadId);assert.equal(open.offset,p.offset);const b=Buffer.from(p.base64,"base64");assert.ok(b.length<=unit);open.h.update(b);open.offset+=b.length;return {ok:true,data:{id:open.id,size:open.size,offset:open.offset,chunkBytes:unit,complete:open.offset===open.size}}}
 if(a==="media.large.finish"){assert.equal(open.h.digest("hex"),open.sha256);return {ok:true,data:{id:open.id,name:open.name,size:open.size,mime:open.mime,ext:open.name.split(".").at(-1),sha256:open.sha256}}}
 if(a==="media.readLarge"){readLengths.push(p.length);if(p.length>maxAccepted)return {ok:false,code:"OUTCOME_UNKNOWN"};const m=download,bytes=new Uint8Array(await m.blob.slice(p.offset,p.offset+p.length).arrayBuffer());if(corrupt)bytes[0]^=1;return {ok:true,data:{...m.meta,offset:p.offset,base64:Buffer.from(bytes).toString("base64"),eof:p.offset+p.length===m.meta.size}}}
 if(a==="media.upload"){smallCalls++;return {ok:true,data:{id:"local-fixture-admin-small",name:p.name,size:p.size,mime:p.mime,ext:"pdf"}}}
 throw Error(a)
};
const media=createConnectedMedia({run:fn=>fn(call),uuid:()=>"id-"+ ++seq,makeURL:(b,m)=>{assert.ok(b.size||b.length);return "blob:test-"+seq},revokeURL:u=>revoked.push(u)});
const {f,blob}=createFile("clip.mov","video/quicktime",mov);
media.configure({maxFile:24*MiB,nativeOriginals:true});assert.equal((await media.add(f)).code,"FILE_SIZE");assert.equal(largeCalls,0);
assert.throws(()=>media.configure({maxFile:Number.MAX_SAFE_INTEGER,nativeOriginals:true}),/INVALID_MEDIA_LIMIT/);
media.configure({maxFile:Number.MAX_SAFE_INTEGER,nativeOriginals:true,largeUploads:true});
const progress=[],v=await media.add(f,{progress:x=>progress.push(x)});assert.ok(v.ok,v.code);assert.equal(v.data.size,size);assert.equal(media.get(v.data.id).mime,"video/quicktime");assert.equal(media.bytes(v.data.id),null);assert.ok(media.url(v.data.id));assert.ok(progress.some(x=>x.phase==="upload"&&x.n===size));
const pdf=createFile("large.pdf","application/pdf",Buffer.from("%PDF-1.7")).f;assert.ok((await media.add(pdf)).ok);assert.equal(media.url(v.data.id),null);
const jpg=createFile("exam.jpg","image/jpeg",Uint8Array.of(255,216,255),Uint8Array.of(255,217)).f;assert.ok((await media.add(jpg,{imageOnly:true})).ok);
assert.equal((await media.add(f,{imageOnly:true})).code,"MEDIA_TYPE");
const small=new Blob(["%PDF-1.7"],{type:"application/pdf"});assert.ok((await media.add(small)).ok);assert.equal(smallCalls,1);assert.equal(largeCalls,3);
download={meta:v.data,blob};media.install([v.data]);media.configure({maxFile:Number.MAX_SAFE_INTEGER,nativeOriginals:true,largeUploads:true,rangeReadLimit:24*MiB});const received=[];assert.ok((await media.load(v.data.id,undefined,p=>received.push(p))).ok);assert.deepEqual(readLengths,[24*MiB,size-24*MiB]);assert.equal(received[0].n,0);assert.equal(received.at(-1).n,size);assert.ok(media.url(v.data.id));media.evict(v.data.id);media.install([v.data]);readLengths=[];maxAccepted=8*MiB;assert.ok((await media.load(v.data.id)).ok);assert.deepEqual(readLengths,[24*MiB,8*MiB,8*MiB,8*MiB,size-24*MiB]);media.evict(v.data.id);media.install([v.data]);corrupt=true;assert.equal((await media.load(v.data.id)).code,"INTEGRITY_ERROR");assert.equal(media.url(v.data.id),null);media.clear();assert.ok(revoked.length>=3);console.log("Connected attachment UI: feature-gated 25 MiB MOV/PDF/JPEG; bounded reads, old small-file path, image-only rejection and URL cleanup passed.");
