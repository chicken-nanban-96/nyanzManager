import {createLocalMedia} from "./media.mjs";
import {mediaChecks} from "./media-checks.mjs";
const rows=await mediaChecks(createLocalMedia);console.table(rows);if(rows.some(x=>!x.ok))process.exitCode=1;

import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createConnectedMedia} from "./connected-media.mjs";
const jpg=Uint8Array.of(255,216,255,0,255,217),id="local-fixture-admin-thumbnail",hex="ffd8ff00ffd9",digest=createHash("sha256").update(hex).digest("hex");
const original={id,name:"fixture.jpg",mime:"image/jpeg",ext:"jpg",size:1024*1024};
let calls=[],urls=0;const m=createConnectedMedia({uuid:()=>"x",makeURL:()=>"blob:"+(++urls),revokeURL:()=>{},run:fn=>fn(async(action,p)=>{calls.push(action);if(action==="media.thumbnail.get")return {ok:true,data:{id,mime:"image/jpeg",hex,sha256:digest}};throw Error("Unexpected "+action)})});
m.install([original]);const z=await m.preview(id);assert.equal(z.ok,true,z.code);assert.deepEqual(calls,["media.thumbnail.get"]);assert.equal(m.bytes(id),null);assert.ok(m.thumbnailUrl(id));m.clear();assert.equal(m.thumbnailUrl(id),null);
console.log("Connected thumbnail: large original preview uses only authenticated derivative.");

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
