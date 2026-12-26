import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createLargeMediaController} from "../src/p03e/large-media-controller.mjs";
import {uploadLargeMedia,sendToDrive} from "../src/app/large-media-client.mjs";
import {createConnectedMedia} from "../src/app/connected-media.mjs";
const docs=new Map(),sessions=new Map(),files=new Map(),adopted=new Map();let seq=0,version=0,sendCount=0,failOnce=true;
const actor="fixture-admin",origin="https://chicken-nanban-96.github.io",hash=b=>createHash("sha256").update(b).digest("hex");
const store={get:id=>docs.has(id)?structuredClone(docs.get(id)):null,commit:rows=>{for(const r of rows){assert.equal(docs.get(r.id)?.version??null,r.version);docs.set(r.id,{id:r.id,version:String(++version),value:structuredClone(r.value)})}}};
const transfer={
 reserve:()=>"file-"+ ++seq,
 start:(m,o)=>{const u="https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id="+m.fileId;sessions.set(u,{m,offset:0,parts:[],origin:o});return u},
 status:(m,u)=>{const x=sessions.get(u);assert.equal(x.m.fileId,m.fileId);return files.has(m.fileId)?{complete:true,offset:m.size,raw:files.get(m.fileId)}:{complete:false,offset:x.offset}},
 completed:m=>files.get(m.fileId)??null,
 chunk:()=>{throw Error("UNEXPECTED_GAS_BINARY")}
};
const controller=createLargeMediaController({store,transfer,rootId:"private-root",directOrigin:origin,checkPrivate:(root,raw)=>{assert.equal(root,"private-root");if(raw)assert.deepEqual(files.get(raw.key),raw)},verifyType:()=>true,adopt:m=>adopted.set(m.id,m),committed:()=>false,decode:()=>{throw Error("UNEXPECTED_BASE64")}});
assert.equal(controller.directUploads,true);
const calls=[];
const call=async(a,p)=>{calls.push(a);assert.ok(!Object.hasOwn(p,"base64"));const r=controller.handle(actor,a,p);if(a==="media.large.begin"&&r.ok){const uploadId=p.uploadId;assert.equal(controller.handle("fixture-member","media.large.status",{uploadId}).code,"NOT_FOUND");assert.equal(controller.handle(actor,"media.large.chunk",{uploadId,offset:0,base64:"AA=="}).code,"DIRECT_UPLOAD_REQUIRED")}return r};
const sendDirect=async(url,file,{offset,mime,progress})=>{
 const s=sessions.get(url);assert.ok(s);assert.equal(s.origin,origin);assert.equal(s.offset,offset);assert.equal(s.m.mime,mime);assert.ok(file instanceof Blob);sendCount++;
 // An interrupted first PUT retains a provider-confirmed offset. A later
 // request sends only the remaining bytes, without a GAS chunk call.
 const end=failOnce?Math.min(file.size,offset+256*1024):file.size;
 const b=Buffer.from(await file.slice(offset,end).arrayBuffer());s.parts.push(b);s.offset=end;progress(end);
 if(failOnce){failOnce=false;return 0}
 const raw={key:s.m.fileId,bytes:file.size,sha256:hash(Buffer.concat(s.parts))};assert.equal(raw.sha256,s.m.sha256);files.set(raw.key,raw);return 200
};
const blob=new Blob(["%PDF-1.7",new Uint8Array(25*1024*1024+9)],{type:"application/pdf"});
Object.defineProperty(blob,"name",{value:"exam.pdf"});
const progress=[];
const media=createConnectedMedia({run:fn=>fn(call),uuid:()=>"direct-one",sendDirect,makeURL:()=>"blob:fixture",revokeURL:()=>{}});
media.configure({maxFile:Number.MAX_SAFE_INTEGER,largeUploads:true,directUploads:true,nativeOriginals:true});
const z=await media.add(blob,{progress:p=>progress.push(p)});assert.ok(z.ok,z.code);assert.equal(z.data.size,blob.size);assert.equal(sendCount,2);assert.equal(seq,1);assert.equal(adopted.size,1);
assert.deepEqual(calls,["media.large.begin","media.large.finish","media.large.status","media.large.finish"]);assert.equal(progress.at(-1).n,blob.size);
assert.ok(!JSON.stringify(z).includes("upload_id"));assert.equal((await call("media.large.finish",{uploadId:"direct-one"})).ok,true);
const small=new Blob(["%PDF-1.7",new Uint8Array(32)],{type:"application/pdf"});
const smallMedia=createConnectedMedia({run:fn=>fn(call),uuid:()=>"direct-small",sendDirect,makeURL:()=>"blob:fixture",revokeURL:()=>{}});
smallMedia.configure({maxFile:Number.MAX_SAFE_INTEGER,largeUploads:true,directUploads:true,nativeOriginals:true});
const q=await smallMedia.add(small);assert.ok(q.ok,q.code);assert.equal(smallMedia.bytes(q.data.id).length,small.size);assert.equal(sendCount,3);
const old=controller.handle(actor,"media.large.begin",{uploadId:"old-one",name:"old.pdf",mime:"application/pdf",size:8,sha256:hash("%PDF-1.7")});assert.ok(old.ok);assert.ok(!Object.hasOwn(old.data,"sessionUrl"));
const bad=await uploadLargeMedia(small,{call:async(a,p)=>a==="media.large.begin"?{ok:true,data:{size:small.size,offset:0,complete:false,sessionUrl:"https://evil.example/upload?upload_id=x"}}:{ok:false,code:"UNEXPECTED"},uploadId:"evil",mime:"application/pdf",name:"a.pdf",direct:true,sendDirect:()=>{throw Error("UNSAFE_URL")}});assert.equal(bad.code,"DIRECT_UPLOAD_UNAVAILABLE");
// Browser adapter sends the original Blob in one PUT, no Base64 conversion,
// no app token or Authorization header. Resuming sends only its tail.
const original=globalThis.XMLHttpRequest,requests=[];
globalThis.XMLHttpRequest=class{
 constructor(){this.upload={};this.headers={};this.status=200}
 open(method,url){this.method=method;this.url=url}
 setRequestHeader(k,v){this.headers[k]=v}
 send(body){requests.push({method:this.method,url:this.url,headers:this.headers,body,withCredentials:this.withCredentials});this.upload.onprogress({loaded:body.size});this.onload()}
};
const url="https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=fixture";
assert.equal(await sendToDrive(url,small,{offset:0,mime:"application/pdf",progress:()=>{},cancelled:()=>false}),200);
assert.equal(requests[0].body,small);assert.equal(requests[0].method,"PUT");assert.equal(requests[0].withCredentials,false);assert.deepEqual(requests[0].headers,{"Content-Type":"application/pdf"});
assert.equal(await sendToDrive(url,small,{offset:8,mime:"application/pdf",progress:()=>{},cancelled:()=>false}),200);
assert.equal(requests[1].body.size,small.size-8);assert.equal(requests[1].headers["Content-Range"],"bytes 8-"+(small.size-1)+"/"+small.size);
if(original)globalThis.XMLHttpRequest=original;else delete globalThis.XMLHttpRequest;
console.log("Direct Drive upload: 25 MiB original and small PDF, interrupted PUT resume, no GAS binary calls, actor isolation, single-file URI, unsafe URL rejection, browser PUT body checks passed.");

{
 const jpg=new Uint8Array([255,216,255,224,0,0,255,217]),hex=Buffer.from(jpg).toString("hex"),digest=hash(hex);
 const header=Buffer.from([0,0,0,20,102,116,121,112,113,116,32,32,0,0,0,0,113,116,32,32]);
 const video=new Blob([header,new Uint8Array(25*1024*1024)],{type:"video/quicktime"});
 Object.defineProperty(video,"name",{value:"cat.mov"});
 let local=0,puts=0,gets=0,saved=null;const previewCall=async(a,p)=>{
  if(a==="media.thumbnail.put"){puts++;assert.equal(p.hex,hex);saved={id:p.id,mime:"image/jpeg",hex,sha256:digest};return {ok:true,data:saved}}
  if(a==="media.thumbnail.get"){gets++;return saved?{ok:true,data:saved}:{ok:false,code:"THUMBNAIL_NOT_FOUND"}}
  assert.ok(!a.startsWith("media.read"),"Thumbnail must not download video original");return call(a,p)
 };
 const make=(name)=>createConnectedMedia({run:fn=>fn(previewCall),uuid:()=>name,sendDirect,makeVideoThumbnail:async(source,mime)=>{local++;assert.equal(mime,"video/quicktime");assert.ok(source===video||source==="blob:video");return jpg},makeURL:()=>"blob:video",revokeURL:()=>{}});
 const a=make("direct-video");a.configure({maxFile:Number.MAX_SAFE_INTEGER,largeUploads:true,directUploads:true,nativeOriginals:true});
 const r=await a.add(video);assert.ok(r.ok,r.code);assert.equal(local,1);assert.ok(a.thumbnailUrl(r.data.id));assert.equal(puts,0);
 a.install([r.data]);assert.ok(a.thumbnailNeedsSync(r.data.id));assert.ok((await a.preview(r.data.id)).ok);assert.equal(puts,1);assert.equal(gets,0);
 const b=make("second-video");b.install([r.data]);assert.ok((await b.preview(r.data.id)).ok);assert.equal(gets,1);assert.equal(local,1);assert.equal(puts,1);
 saved=null;const c=make("old-video");c.install([r.data]);const missing=await c.preview(r.data.id);assert.equal(missing.code,"THUMBNAIL_NOT_FOUND");assert.equal(local,1);assert.equal(puts,1);
 console.log("Video thumbnails: local original frame, shared JPEG, second-device reuse, and no implicit full video download passed.");
}
