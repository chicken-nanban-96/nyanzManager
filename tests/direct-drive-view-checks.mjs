// Both household identities use the same direct-view route. Only missing
// authorized readers are granted normal, permanent file-level access.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const code=readFileSync(new URL("../gas/live-native/Code.gs",import.meta.url),"utf8");
const owner="owner@gmail.com",admin="admin@gmail.com",member="member@gmail.com",ref={key:"file-123",bytes:100,sha256:"a".repeat(64)},m={id:"local-file",mime:"video/mp4",size:100,sha256:ref.sha256};
const members=[{userId:"fixture-admin",role:"admin",state:"active",subject:"admin-sub",verifiedEmail:admin},{userId:"fixture-member",role:"member",state:"active",subject:"member-sub",verifiedEmail:member}];
const both=["fixture-admin","fixture-member"];
let viewers=[],grants=0,checksums=0,metadataReads=0,mode="normal";
const ctx={DriveApp:{getFileById(id){assert.equal(id,ref.key);return {addViewers(emails){grants++;assert.ok(emails.every(x=>[admin,member].includes(x)));if(mode==="deny")throw Error("denied");viewers.push(...emails);if(mode==="lost")throw Error("response lost")}}}}};
runInNewContext(code,ctx);
const meta=()=>({id:ref.key,owner,private:true,trashed:false,editors:[],viewers:viewers.slice(),parents:["root"],mimeType:m.mime,bytes:m.size});
const d={ownerEmail:owner,rootId:"root",properties:{get:k=>k==="P03L_AUTH"?JSON.stringify({members}):null},drive:{file:id=>{assert.equal(id,ref.key);return meta()}}};
const port={getOriginalMeta(r,x){metadataReads++;assert.equal(r,ref);assert.equal(x,m);const f=meta();if(!ctx.nfOriginalPrivate_(d,"root",f))throw Error("INTEGRITY_ERROR");return f},verifyOriginal(r,x){checksums++;return r===ref&&x===m}};
const open=(actor,readers=both)=>ctx.nfOpenOriginal_(d,port,ref,m,actor,readers);
assert.equal(open("fixture-admin").data.driveId,ref.key);assert.equal(grants,1);assert.deepEqual(viewers,[admin,member]);assert.equal(checksums,1);
assert.equal(open("fixture-member").ok,true);assert.equal(open("fixture-admin").ok,true);assert.equal(grants,1);assert.equal(checksums,1);assert.equal(metadataReads,3);
assert.equal(ctx.nfOriginalPrivate_(d,"root",meta()),true);assert.equal(ctx.nfOriginalPrivate_(d,"archive",meta()),false);
viewers.push("unknown@gmail.com");assert.equal(open("fixture-member").code,"INTEGRITY_ERROR");assert.equal(grants,1);viewers.pop();
assert.equal(ctx.nfOriginalPrivate_(d,"root",{...meta(),private:false}),false);assert.equal(ctx.nfOriginalPrivate_(d,"root",{...meta(),editors:[admin]}),false);
viewers=[];assert.equal(open("fixture-admin",["fixture-admin"]).ok,true);assert.deepEqual(viewers,[admin]);assert.throws(()=>open("fixture-member",["fixture-admin"]),/FORBIDDEN/);
viewers=[];mode="deny";assert.equal(open("fixture-member").code,"DIRECT_PERMISSION_UNAVAILABLE");assert.equal(viewers.length,0);
mode="lost";assert.equal(open("fixture-member").ok,true);assert.deepEqual(viewers,[admin,member]);
mode="normal";viewers=[];delete members[1].verifiedEmail;assert.equal(open("fixture-admin").ok,true);assert.deepEqual(viewers,[admin]);assert.equal(open("fixture-member").code,"DIRECT_LOGIN_REQUIRED");
members[1].verifiedEmail=member;assert.equal(open("fixture-member").ok,true);assert.deepEqual(viewers,[admin,member]);
viewers=[];members[0].verifiedEmail=owner;assert.equal(open("fixture-admin").ok,true);assert.deepEqual(viewers,[member]);assert.equal(open("fixture-member").ok,true);
assert.equal(open("unknown").code,"DIRECT_LOGIN_REQUIRED");
console.log("Household direct view: one-time permanent named reader grant, no repeated grant or digest check, same route for both users, private record ACL, deny and lost-response handling, no timer or leases.");
