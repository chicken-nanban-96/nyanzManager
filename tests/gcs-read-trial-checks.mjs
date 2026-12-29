import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {createConnectedMedia} from "../src/app/connected-media.mjs";
const m={id:"local-fixture-admin-fixture",mime:"video/mp4",name:"a.mp4",ext:"mp4",size:96*1024*1024},now=Math.floor(Date.now()/1000),object="gcs-"+"a".repeat(64),url="https://storage.googleapis.com/fixture-bucket/"+object+"?X-Goog-Algorithm=GOOG4-RSA-SHA256&X-Goog-Credential=fixture&X-Goog-Date=20261228T000000Z&X-Goog-Expires=300&X-Goog-SignedHeaders=host&generation=1&X-Goog-Signature="+"ab".repeat(256);
let calls=[],revoked=[],bad=false;
const media=createConnectedMedia({signedLinks:true,uuid:()=>"unused",run:fn=>fn(async(action,payload)=>{calls.push(action);assert.equal(action,"media.openDrive");assert.equal(payload.id,m.id);return {ok:true,data:{id:m.id,mime:m.mime,size:m.size,url:bad?url.replace("storage.googleapis.com","other.invalid"):url,expiresAt:now+300}}}),revokeURL:x=>revoked.push(x),makeURL:()=>{throw Error("Must not construct Blob")}});
media.configure({maxFile:1024**3,largeUploads:true,directView:true});media.install([m]);assert.equal(media.signedAvailable(m.id),true);assert.equal(media.authorizeDirect,undefined);assert.ok((await media.load(m.id)).ok);assert.equal(media.url(m.id),url);assert.equal(media.bytes(m.id),null);assert.deepEqual(calls,["media.openDrive"]);assert.ok((await media.load(m.id)).ok);assert.equal(calls.length,1);media.forgetSigned(m.id);bad=true;assert.equal((await media.load(m.id)).code,"GCS_INVALID_RESPONSE");assert.equal(media.url(m.id),null);bad=false;assert.ok((await media.load(m.id)).ok);media.clear();assert.equal(media.url(m.id),null);assert.deepEqual(revoked,[]);
const src=readFileSync(new URL("../gas/live/GcsCandidate.gs",import.meta.url),"utf8"),hash=x=>createHash("sha256").update(x).digest("hex"),raw={key:"drive-original",bytes:m.size,sha256:"b".repeat(64)},meta={...m,sha256:raw.sha256},key="gcs-"+hash(JSON.stringify([m.id,raw.key,meta.sha256])),e={id:m.id,key,source:raw,size:m.size,mime:m.mime,sha256:meta.sha256},proof={kind:"gcsProof",entry:e,state:{phase:"ready",offset:m.size,object:{key,bytes:m.size,sha256:meta.sha256,generation:"1"}}};
const cfg={bucket:"fixture-bucket",signer:"fixture@fixture-project.iam.gserviceaccount.com"},p=new Map([["P03L_GCS_CANDIDATE_BUCKET",cfg.bucket],["P03L_GCS_CANDIDATE_SIGNER",cfg.signer],["P03L_GCS_MIGRATION_APPROVED","YES"]]);let count=0,reserved=0,docs=new Map([["gcs-migration-plan",{value:{kind:"gcsMigrationPlan",config:cfg}}],["gcs-proof-"+key,{value:proof}]]),d={hash,nowMs:()=>Date.now(),properties:{get:k=>p.get(k)??null}};
const portfn=new Function("nfAssert_","nfSame_","nfOk_","nfNo_","nyanzGcsPort_","nyanzGcsMigration_",src+"\nnfGcsReserveCandidate_=(d,s,k,n)=>{if(k!=='serve')throw Error('bad kind');s.reserve(n)};return nfGcsReadTrialPort_;")((x,c)=>{if(!x)throw Error(c)},(a,b)=>JSON.stringify(a)===JSON.stringify(b),data=>({ok:true,data}),code=>({ok:false,code}),{createGcsObjectPort:()=>({signedGet:(spec,obj)=>{count++;assert.equal(obj.key,key);return {url,expiresAt:now+300}}})},{});
const store={get:k=>docs.get(k),getMany:keys=>keys.map(k=>docs.get(k)),reserve:n=>reserved+=n},drive={openOriginal:()=>({ok:true,data:{driveId:"drive-original"}})};assert.equal(portfn(d,store,drive),drive);p.set("P03L_GCS_READ_TRIAL","YES");const trial=portfn(d,store,drive);assert.equal(trial.openOriginal(raw,meta,"fixture-member",["fixture-admin"]).code,"NOT_FOUND");assert.equal(count,0);assert.equal(trial.openOriginal(raw,meta,"fixture-member",["fixture-admin","fixture-member"]).data.url,url);assert.equal(reserved,m.size);assert.equal(count,1);const oldReserve=store.reserve;store.reserve=()=>{throw Error("GCS_BUDGET_LIMIT")};assert.equal(trial.openOriginal(raw,meta,"fixture-admin",["fixture-admin"]).code,"GCS_BUDGET_LIMIT");store.reserve=oldReserve;docs.delete("gcs-proof-"+key);assert.equal(trial.openOriginal(raw,meta,"fixture-admin",["fixture-admin"]).data.driveId,"drive-original");assert.equal(count,1);
console.log("PASS: native signed media URL, no extra Google authorization, URL disposal, ACL, quota reservation, disabled-by-default read trial");


// Foreground and visible-image preview never silently revert to the old binary
// transport when the direct read trial is disabled or a proof is missing.
{
 const pdf={...m,id:"local-pdf",mime:"application/pdf",name:"fixture.pdf",ext:"pdf",size:3565158},pic={...m,id:"local-image",mime:"image/jpeg",name:"fixture.jpg",ext:"jpg",size:200000};
 let actions=[],stages=[],available=false;
 const runner=fn=>fn(async(action,p)=>{actions.push(action);if(action==="media.openDrive"){const x=p.id===pdf.id?pdf:pic;return {ok:true,data:available?{id:x.id,mime:x.mime,size:x.size,url,expiresAt:Math.floor(Date.now()/1000)+300}:{id:x.id,mime:x.mime,driveId:"old-drive"}}}if(action==="media.thumbnail.get")return {ok:false,code:"THUMBNAIL_NOT_FOUND"};if(action==="media.readNative")return {ok:false,code:"TEST_LEGACY"};throw Error(action)});
 const c=createConnectedMedia({signedLinks:true,run:runner,previewRun:runner,uuid:()=>"unused",makeURL:()=>{throw Error("unexpected bytes")}});
 c.configure({maxFile:1024**3,largeUploads:true,directView:true,nativeOriginals:true,batchPreview:true});c.install([pdf,pic]);
 assert.equal((await c.load(pdf.id,undefined,x=>stages.push(x.phase))).code,"GCS_DIRECT_UNAVAILABLE");
 assert.deepEqual(actions,["media.openDrive"]);assert.deepEqual(stages,["prepare","link"]);
 available=true;actions=[];stages=[];assert.ok((await c.load(pdf.id,undefined,x=>stages.push(x.phase))).ok);assert.deepEqual(actions,["media.openDrive"]);assert.deepEqual(stages,["prepare","link","direct"]);assert.equal(c.bytes(pdf.id),null);
 actions=[];assert.ok((await c.previewMany([pic.id])).get(pic.id).ok);assert.deepEqual(actions,["media.openDrive"]);assert.equal(c.bytes(pic.id),null);
 actions=[];assert.equal((await c.load(pdf.id,undefined,()=>{},undefined,{legacy:true})).code,"TEST_LEGACY");assert.deepEqual(actions,["media.readNative"]);
 c.clear();c.configure({maxFile:1024**3,largeUploads:true,nativeOriginals:true,directView:false});c.install([pdf]);actions=[];assert.equal((await c.load(pdf.id)).code,"GCS_DIRECT_UNAVAILABLE");assert.deepEqual(actions,[]);assert.equal(c.signedAvailable(pdf.id),true)
}
console.log("PASS: 3.4 MiB PDF direct route, explicit-only legacy, small-image direct preview and unavailable route reporting");


// A missing thumbnail of an explicitly opened GCS video is generated once,
// using its existing signed URL, then stored using the shared preview API.
{
 const actions=[],decodes=[],jpeg=new Uint8Array([255,216,255,0,255,217]),h=Buffer.from(jpeg).toString("hex");
 const runner=fn=>fn(async(action,p)=>{
  actions.push(action);
  if(action==="media.openDrive")return {ok:true,data:{id:m.id,mime:m.mime,size:m.size,url,expiresAt:Math.floor(Date.now()/1000)+300}};
  if(action==="media.thumbnail.get")return {ok:false,code:"THUMBNAIL_NOT_FOUND"};
  if(action==="media.thumbnail.put"){assert.equal(p.hex,h);return {ok:true,data:{id:m.id,mime:"image/jpeg",hex:h,sha256:hash(h)}}}
  throw Error("unexpected "+action)
 });
 const c=createConnectedMedia({signedLinks:true,run:runner,previewRun:runner,uuid:()=>"unused",makeVideoThumbnail:async(source,mime)=>{decodes.push([source,mime]);return jpeg},makeURL:()=>"blob:thumb",revokeURL:()=>{}});
 c.configure({maxFile:1024**3,largeUploads:true,directView:true});c.install([m]);
 assert.ok((await c.load(m.id)).ok);
 assert.equal(decodes.length,0);
 assert.ok((await c.generateOpenedVideoThumbnail(m.id)).ok);
 assert.deepEqual(decodes,[[url,m.mime]]);
 assert.equal(c.thumbnailUrl(m.id),"blob:thumb");assert.equal(c.thumbnailNeedsSync(m.id),false);
 assert.deepEqual(actions,["media.openDrive","media.thumbnail.get","media.thumbnail.put"]);
 assert.ok((await c.generateOpenedVideoThumbnail(m.id)).ok);assert.equal(decodes.length,1);assert.equal(actions.length,3);
 c.clear();
}
console.log("PASS: opened GCS video thumbnail generation and shared reuse without a GAS binary read");

{
 const images=[{...m,id:"local-small-photo",mime:"image/jpeg",name:"small.jpg",ext:"jpg",size:100000},{...m,id:"local-large-photo",mime:"image/png",name:"large.png",ext:"png",size:8*1024*1024},{...m,id:"local-heic-photo",mime:"image/heic",name:"photo.heic",ext:"heic",size:3*1024*1024}],actions=[];
 const runner=fn=>fn(async(action,p)=>{actions.push(action);assert.equal(action,"media.openDrive");const x=images.find(i=>i.id===p.id);return {ok:true,data:{id:x.id,mime:x.mime,size:x.size,url,expiresAt:Math.floor(Date.now()/1000)+300}}});
 const c=createConnectedMedia({signedLinks:true,run:runner,previewRun:runner,uuid:()=>"unused",makeThumbnail:()=>{throw Error("no image conversion")},makeURL:()=>{throw Error("no image bytes")},revokeURL:()=>{}});
 c.configure({maxFile:1024**3,largeUploads:true,directView:true,batchPreview:true});c.install(images);
 const out=await c.previewMany(images.map(x=>x.id));for(const x of images){assert.equal(out.get(x.id).data.url,url);assert.equal(c.thumbnailUrl(x.id),url);assert.equal(c.thumbnailNeedsSync(x.id),false);assert.equal(c.bytes(x.id),null)}
 assert.deepEqual(actions,["media.openDrive","media.openDrive","media.openDrive"]);
 await c.previewMany(images.map(x=>x.id));assert.equal(actions.length,3);
 c.clear();c.configure({maxFile:1024**3,largeUploads:true,directView:false,batchPreview:true});c.install(images);
 assert.equal((await c.preview(images[1].id)).code,"GCS_DIRECT_UNAVAILABLE");
 assert.equal(actions.length,3);
}
console.log("PASS: original-quality signed photo previews irrespective of size, without derivatives or GAS binary reads");
