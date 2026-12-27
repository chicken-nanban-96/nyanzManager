import {createLocalMedia} from "./media.mjs";
import {mediaChecks} from "./media-checks.mjs";
const rows=await mediaChecks(createLocalMedia);console.table(rows);if(rows.some(x=>!x.ok))process.exitCode=1;

import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createConnectedMedia} from "./connected-media.mjs";
const jpg=Uint8Array.of(255,216,255,0,255,217),id="local-fixture-admin-thumbnail",hex="ffd8ff00ffd9",digest=createHash("sha256").update(hex).digest("hex");
const original={id,name:"fixture.jpg",mime:"image/jpeg",ext:"jpg",size:2*1024*1024};
let calls=[],urls=0;const m=createConnectedMedia({uuid:()=>"x",makeURL:()=>"blob:"+(++urls),revokeURL:()=>{},run:fn=>fn(async(action,p)=>{calls.push(action);if(action==="media.thumbnail.get")return {ok:true,data:{id,mime:"image/jpeg",hex,sha256:digest}};throw Error("Unexpected "+action)})});
m.install([original]);const z=await m.preview(id);assert.equal(z.ok,true,z.code);assert.deepEqual(calls,["media.thumbnail.get"]);assert.equal(m.bytes(id),null);assert.ok(m.thumbnailUrl(id));m.clear();assert.equal(m.thumbnailUrl(id),null);
console.log("Connected thumbnail: large original preview uses only authenticated derivative.");
{
 let attempts=0;
 const transient=createConnectedMedia({uuid:()=>"x",makeURL:()=>"blob:thumb-retry",revokeURL:()=>{},run:fn=>fn(async(action,p)=>{
  assert.equal(action,"media.thumbnail.get");assert.equal(p.id,id);
  return ++attempts===1?{ok:false,code:"BUSY"}:{ok:true,data:{id,mime:"image/jpeg",hex,sha256:digest}};
 })});
 transient.configure({nativeOriginals:true});transient.install([original]);
 assert.equal((await transient.preview(id)).code,"BUSY");
 assert.equal((await transient.preview(id)).ok,true);
 assert.equal(attempts,2);assert.equal(transient.bytes(id),null);
 console.log("Connected thumbnail: transient busy is retryable without downloading original.");
}


import {createLocalNotifications} from "./local-notifications.mjs";
const root="https://chicken-nanban-96.github.io/nyanzManager-test/connected/",shown=[];
let permission="default",requests=0,registrations=0;
const registration={scope:root,showNotification:async(title,opts)=>{shown.push({title,...opts})}};
const n=createLocalNotifications({location:{href:root},navigator:{serviceWorker:{register:async(url,opts)=>{assert.equal(url,root+"sw.js");assert.equal(opts.scope,root);registrations++;return registration},ready:Promise.resolve(registration)}},Notification:{get permission(){return permission},requestPermission:async()=>{requests++;permission="granted";return permission}}});
assert.equal(n.supported(),true);assert.equal((await n.test()).ok,true);assert.equal(requests,1);assert.equal(shown.length,1);assert.equal(registrations,1);
n.observe("fixture-admin",[{id:"old",unread:true,enabled:true}]);assert.equal(shown.length,1);
n.observe("fixture-admin",[{id:"old",unread:true,enabled:true},{id:"new",unread:true,enabled:true},{id:"muted",unread:true,enabled:false}]);
await new Promise(r=>setTimeout(r,0));assert.equal(shown.length,2);assert.equal(shown[1].body,"新しいお知らせがあります。アプリで確認してください。");
n.observe("fixture-admin",[{id:"new",unread:true,enabled:true},{id:"muted",unread:true,enabled:false}]);await new Promise(r=>setTimeout(r,0));assert.equal(shown.length,2);
n.clear();n.observe("fixture-admin",[{id:"later",unread:true,enabled:true}]);await new Promise(r=>setTimeout(r,0));assert.equal(shown.length,2);
const unsupported=createLocalNotifications({location:{href:"https://example.invalid/"},navigator:{serviceWorker:{}},Notification:{}});assert.equal(unsupported.supported(),false);assert.equal((await unsupported.test()).code,"UNSUPPORTED");
console.log("Local notification: permission, scope, new-only delivery and logout checks passed.");

import {prepareBackupZip,readZip} from "./zip.mjs";
{
 const raw=JSON.stringify({schemaVersion:2,mode:"SYNTHETIC_ONLY",memo:"架空メモ"}),enc=new TextEncoder(),snapshot=enc.encode(raw),bytes=Uint8Array.of(255,216,255,0,255,217),id="local-export-fixture",hash=b=>createHash("sha256").update(b).digest("hex");
 const meta={id,name:"fixture.jpg",mime:"image/jpeg",ext:"jpg",size:bytes.length,sha256:hash(bytes)},manifest={backupGeneration:0,sourceGeneration:3,createdAt:"2026-12-23T00:00:00Z",snapshotHash:hash(snapshot),mediaHash:hash(JSON.stringify([meta])),snapshotUnits:raw.length,snapshotBytes:snapshot.length,originals:1,media:[meta]};
 const makeCall=(bad=false,stale=false)=>{let count=0;return async(action,p)=>{if(action==="backup.exportManifest")return {ok:true,data:{...manifest,backupGeneration:stale&&count++?1:0}};if(action==="backup.exportSnapshot")return {ok:true,data:{generation:p.generation,offset:p.offset,text:raw,eof:true}};if(action==="backup.exportOriginal")return {ok:true,data:{generation:p.generation,id:p.id,offset:p.offset,hex:bad?"000000000000":Buffer.from(bytes).toString("hex"),eof:true}};throw Error(action)}};
 const z=await prepareBackupZip(makeCall());assert.equal(z.ok,true,z.code);const entries=readZip(new Uint8Array(await z.data.blob.arrayBuffer())),index=JSON.parse(new TextDecoder().decode(entries.get("manifest.json")));
 assert.equal(index.schema,"nyanz-backup-zip-v1");assert.equal(index.snapshot.sha256,hash(snapshot));assert.equal(hash(entries.get("media/"+id+".bin")),meta.sha256);assert.equal(hash(entries.get("data/snapshot.json")),index.snapshot.sha256);
 assert.equal((await prepareBackupZip(makeCall(true))).code,"INTEGRITY_ERROR");assert.equal((await prepareBackupZip(makeCall(false,true))).code,"STALE_GENERATION");
 console.log("Backup ZIP: verified snapshot and original, archive format, corruption and generation change checks passed.");
}

import {packetFromRows,editableDoc} from "./rich.mjs";
{
 const row={kind:"text",text:"本文",marks:["bold"],extraMarks:[{type:"highlight",attrs:{color:"#abcdef"}}]},a={kind:"attachment",id:"inline-a",attachmentId:"sample-photo",displayName:"原本",displayMode:"preview",previewSize:"medium"};
 const rows=[{type:"heading",level:3,nodes:[row]},{type:"orderedList",start:4,items:[{checked:false,blocks:[{type:"paragraph",indent:2,nodes:[row,{kind:"hardBreak"},a]},{type:"taskList",items:[{checked:true,blocks:[{type:"paragraph",nodes:[row]}]}]}]}]},{type:"standalone",nodes:[{...a,id:"standalone-a"}]}];
 const p=packetFromRows(rows,()=>"test-id");assert.deepEqual(editableDoc(p.value,p.attachments),p);assert.equal(p.value.doc.content[1].attrs.start,4);assert.equal(p.value.doc.content[1].content[0].content[1].content[0].attrs.checked,true);assert.equal(p.attachments[1].placement,"standalone");assert.equal(p.attachments[1].rank,0);assert.throws(()=>packetFromRows([{type:"heading",level:9,nodes:[row]}],()=>"x"));
 console.log("Structured rich editor: nested list, marks, breaks, inline and standalone references round trip.");
}

{
 const small={...original,size:jpg.length,sha256:createHash("sha256").update(jpg).digest("hex")};
 const big=new Uint8Array(2*1024*1024);big.set(jpg.subarray(0,3));big.set([255,217],big.length-2);
 const meta={...original,id:"local-fixture-admin-large-image",size:big.length,sha256:createHash("sha256").update(big).digest("hex")};
 let reads=0,puts=0,batches=0,stored=false,uploads=0;
 const thumb={id:meta.id,mime:"image/jpeg",hex,sha256:digest};
 const payload=m=>({...m,base64:Buffer.from(m.id===small.id?jpg:big).toString("base64")});
 const call=async(action,p)=>{
  if(action==="media.upload"){uploads++;return {ok:true,data:meta}}
  if(action==="media.readNative"){reads++;return {ok:true,data:payload(p.id===small.id?small:meta)}}
  if(action==="media.thumbnail.get")return stored?{ok:true,data:thumb}:{ok:false,code:"THUMBNAIL_NOT_FOUND"};
  if(action==="media.thumbnail.put"){puts++;stored=true;return {ok:true,data:thumb}}
  if(action==="media.preview.batch"){batches++;return {ok:true,data:{items:p.ids.map(id=>id===small.id?{id,original:true,ok:true,data:payload(small)}:{id,original:false,ok:true,data:thumb})}}}
  throw Error(action);
 };
 let previewUrls=0;const fresh=()=>createConnectedMedia({uuid:()=>"x",makeThumbnail:async()=>jpg,makeURL:()=> "blob:preview-"+(++previewUrls),revokeURL:()=>{},run:fn=>fn(call)});
 const a=fresh();a.configure({nativeOriginals:true,batchPreview:true});a.install([small,meta]);
 const batch=await a.previewMany([small.id,meta.id]);assert.ok(batch.get(small.id).ok);assert.ok(batch.get(meta.id).ok);assert.equal(batches,1);assert.equal(reads,0);assert.equal(puts,0);assert.deepEqual(a.bytes(small.id),jpg);assert.equal(a.bytes(meta.id),null);
 assert.equal((await a.previewMany([small.id,meta.id])).get(small.id).ok,true);assert.equal(batches,1);assert.ok(a.thumbnailUrl(small.id));assert.ok(a.url(small.id));assert.notEqual(a.thumbnailUrl(small.id),a.url(small.id));
 const b=fresh();b.configure({nativeOriginals:true});b.install([small]);assert.ok((await b.preview(small.id)).ok);assert.equal(reads,1);assert.equal(puts,0);assert.equal(b.thumbnailNeedsSync(small.id),false);
 const c=fresh();c.configure({nativeOriginals:true});assert.ok((await c.add(new Blob([big],{type:"image/jpeg"}))).ok);c.install([meta]);assert.ok(c.thumbnailNeedsSync(meta.id));assert.ok((await c.preview(meta.id)).ok);assert.equal(puts,1);assert.equal(uploads,1);
 const d=fresh();d.configure({nativeOriginals:true});d.install([meta]);assert.ok((await d.preview(meta.id)).ok);assert.equal(reads,1);assert.equal(puts,1);
 const retryCalls=[];let recoveryUrls=0;const recovery=createConnectedMedia({uuid:()=>"x",makeURL:()=>"blob:recovered-"+(++recoveryUrls),revokeURL:()=>{},run:fn=>fn(async(action,p)=>{retryCalls.push(action);if(action==="media.preview.batch")return {ok:false,code:"OUTCOME_UNKNOWN"};return call(action,p)})});
 recovery.configure({nativeOriginals:true,batchPreview:true});recovery.install([small,meta]);const recovered=await recovery.previewMany([small.id,meta.id]);assert.ok(recovered.get(small.id).ok);assert.ok(recovered.get(meta.id).ok);assert.deepEqual(retryCalls,["media.preview.batch","media.readNative","media.thumbnail.get"]);assert.ok(recovery.thumbnailUrl(small.id));assert.ok(recovery.url(small.id));assert.notEqual(recovery.thumbnailUrl(small.id),recovery.url(small.id));
 console.log("Original small-image display, batched previews, no duplicate small-image fetch, larger-image thumbnail sync and reuse passed.");
}

{
 const oldLimits={maxFile:24*1024*1024,nativeOriginals:true},newLimits={maxFile:Number.MAX_SAFE_INTEGER,nativeOriginals:true,largeUploads:true};
 const size=25*1024*1024+17,blob=new Blob(["%PDF-1.7",new Uint8Array(size-8)],{type:"application/pdf"}),file={name:"large.pdf",size,type:blob.type,arrayBuffer:()=>{throw Error("WHOLE_FILE_READ")},slice:(a,b)=>blob.slice(a,b)};
 let probes=0,uploads=0,offset=0,spec=null;
 const media=createConnectedMedia({uuid:()=>"capability-test",makeURL:()=>"blob:large",revokeURL:()=>{},refreshLimits:async()=>{probes++;return {ok:true,data:newLimits}},run:fn=>fn(async(action,p)=>{
  if(action==="media.large.begin"){uploads++;spec=p;return {ok:true,data:{id:"local-fixture-admin-capability-test",size,offset,chunkBytes:2*1024*1024,complete:false}}}
  if(action==="media.large.chunk"){assert.equal(p.offset,offset);offset+=Buffer.from(p.base64,"base64").length;return {ok:true,data:{id:"local-fixture-admin-capability-test",size,offset,chunkBytes:2*1024*1024,complete:offset===size}}}
  if(action==="media.large.finish")return {ok:true,data:{id:"local-fixture-admin-capability-test",name:spec.name,mime:spec.mime,ext:"pdf",size,sha256:spec.sha256}};
  throw Error(action)
 })});media.configure(oldLimits);
 const z=await media.add(file);assert.ok(z.ok,z.code);assert.equal(probes,1);assert.equal(uploads,1);assert.equal(offset,size);
 const rejected=createConnectedMedia({uuid:()=>"x",refreshLimits:async()=>({ok:true,data:oldLimits}),run:()=>{throw Error("MUST_NOT_UPLOAD")}});rejected.configure(oldLimits);
 const r=await rejected.add(file);assert.equal(r.code,"FILE_SIZE");assert.deepEqual(r.detail,{fileBytes:size,maxFile:oldLimits.maxFile,largeUploads:false});
 assert.equal((await rejected.add(new Blob([]))).code,"EMPTY_FILE");
 assert.equal((await rejected.add({size:1})).code,"FILE_READ_UNSUPPORTED");
 console.log("Attachment capability refresh: stale 24 MiB limit corrected before sending; old backend and empty file distinguished.");
}
