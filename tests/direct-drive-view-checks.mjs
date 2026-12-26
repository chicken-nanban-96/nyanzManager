// Consumer Drive ACLs do not offer expirationTime. Exercise both household
// identities as nonowners in the same route, and independently test owner ACL.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const code=readFileSync(new URL("../gas/live-native/Code.gs",import.meta.url),"utf8");
let triggers=[],workerBlocked=false;
const ctx={ScriptApp:{getOAuthToken:()=>"fixture-token",getProjectTriggers:()=>triggers.slice(),newTrigger(name){if(workerBlocked)throw Error("denied");return {timeBased(){return this},everyMinutes(n){assert.equal(n,5);return this},create(){triggers.push({getHandlerFunction:()=>name})}}}}};
runInNewContext(code,ctx);
let now=1798246800000;
const owner="owner@gmail.com",admin="admin@gmail.com",email="member@gmail.com",ref={key:"file-123",bytes:100,sha256:"a".repeat(64)},m={id:"local-file",mime:"video/mp4",size:100,sha256:ref.sha256};
const ownerRow={id:"owner-1",type:"user",role:"owner",emailAddress:owner},members=[{userId:"fixture-admin",role:"admin",state:"active",subject:"admin-sub",verifiedEmail:admin},{userId:"fixture-member",role:"member",state:"active",subject:"member-sub",verifiedEmail:email}];
let rows=[ownerRow],writes=0,deletes=0,mode="normal",seq=0;
const props=new Map(),leaseKey="P03L_DIRECT_VIEW_LEASES";
const d={ownerEmail:owner,rootId:"root",nowMs:()=>now,properties:{get:k=>k==="P03L_AUTH"?JSON.stringify({members}):props.get(k)??null,set:(k,v)=>props.set(k,v),remove:k=>props.delete(k)},drive:{file:id=>({id,owner,parents:["root"],mimeType:m.mime})},fetch(url,opts){
 assert.ok(url.startsWith("https://www.googleapis.com/drive/v3/files/file-123/permissions"));assert.equal(opts.headers.Authorization,"Bearer fixture-token");
 let data=null,status=200;
 if(opts.method==="get"){if(mode==="list-deny")status=403;else data={permissions:rows}}
 else if(opts.method==="post"){writes++;const p=JSON.parse(opts.payload);assert.equal(p.type,"user");assert.equal(p.role,"reader");assert.ok([admin,email].includes(p.emailAddress));assert.ok(!("expirationTime" in p));assert.ok(url.includes("sendNotificationEmail=false"));assert.ok(JSON.parse(props.get(leaseKey)).some(x=>x.file===ref.key&&x.email===p.emailAddress));if(mode==="deny")status=403;else {const x={id:"reader-"+(++seq),...p};rows.push(x);data=x;if(mode==="lost")throw Error("response lost")}}
 else if(opts.method==="delete"){deletes++;if(mode==="delete-deny")status=403;else{const id=url.split("/").at(-1);rows=rows.filter(x=>x.id!==id);status=204}}
 else throw Error("Unexpected method");
 return {getResponseCode:()=>status,getContentText:()=>JSON.stringify(data)};
}};
const port={verifyOriginal:(r,x)=>r===ref&&x===m},open=actor=>ctx.nfOpenOriginal_(d,port,ref,m,actor),leaseRows=()=>JSON.parse(props.get(leaseKey)||"[]");
assert.equal(open("fixture-admin").data.driveId,ref.key);assert.equal(open("fixture-member").data.driveId,ref.key);assert.equal(writes,2);assert.equal(rows.length,3);assert.equal(leaseRows().length,2);assert.equal(triggers.length,1);assert.ok(leaseRows().every(x=>x.until===now+1800000));
assert.equal(open("fixture-member").ok,true);assert.equal(writes,2);
const meta={id:ref.key,owner,private:true,trashed:false,editors:[],viewers:[admin,email],parents:["root"]};
assert.equal(ctx.nfOriginalPrivate_(d,"root",meta),true);
assert.equal(ctx.nfOriginalPrivate_(d,"archive",meta),false);
rows.push({id:"public",type:"anyone",role:"reader"});assert.throws(()=>open("fixture-member"),/UNSAFE_PERMISSION/);assert.equal(ctx.nfOriginalPrivate_(d,"root",meta),false);rows.pop();
rows.push({id:"untracked",type:"user",role:"reader",emailAddress:"unknown@gmail.com"});assert.equal(ctx.nfOriginalPrivate_(d,"root",meta),false);rows.pop();
now+=1800001;mode="delete-deny";assert.equal(ctx.nfRevokeViewLeases_(d).data.failed,2);assert.equal(leaseRows().length,2);
mode="normal";assert.equal(ctx.nfRevokeViewLeases_(d).data.removed,2);assert.equal(rows.length,1);assert.equal(leaseRows().length,0);
mode="deny";assert.equal(open("fixture-member").code,"DIRECT_PERMISSION_UNAVAILABLE");assert.equal(rows.length,1);assert.equal(leaseRows().length,1);
mode="lost";assert.equal(open("fixture-member").ok,true);assert.equal(rows.length,2);assert.equal(leaseRows()[0].permission,rows[1].id);
mode="normal";members[1].state="disabled";assert.equal(ctx.nfRevokeViewLeases_(d).data.removed,1);assert.equal(rows.length,1);assert.equal(open("fixture-member").code,"DIRECT_LOGIN_REQUIRED");members[1].state="active";
members[0].verifiedEmail=owner;assert.equal(open("fixture-admin").ok,true);assert.equal(leaseRows().length,0);assert.equal(rows.length,1);
mode="list-deny";assert.throws(()=>open("fixture-admin"),/DIRECT_ACL_READ_FAILED/);mode="normal";
triggers=[];workerBlocked=true;assert.throws(()=>open("fixture-member"),/DIRECT_LEASE_WORKER/);assert.equal(rows.length,1);assert.equal(leaseRows().length,0);
delete members[1].verifiedEmail;assert.equal(open("fixture-member").code,"DIRECT_LOGIN_REQUIRED");
console.log("Consumer Drive: same nonowner route for both roles, tracked reader grants without expirationTime, response-loss recovery, scheduled revocation, disabled-user revocation, unsafe ACL rejection and no grant without cleanup worker passed.");
