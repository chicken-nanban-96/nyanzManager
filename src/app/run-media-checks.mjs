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
