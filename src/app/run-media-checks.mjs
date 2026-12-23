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
