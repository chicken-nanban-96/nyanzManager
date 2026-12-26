// Verify generated GAS direct viewing against a fake Drive permissions endpoint.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const code=readFileSync(new URL("../gas/live-native/Code.gs",import.meta.url),"utf8");
const ctx={ScriptApp:{getOAuthToken:()=>"fixture-token"}};
runInNewContext(code,ctx);
const now=1798246800000,owner="owner@gmail.com",email="member@gmail.com",ref={key:"file-123",bytes:100,sha256:"a".repeat(64)},m={id:"local-file",mime:"video/mp4",size:100,sha256:ref.sha256};
const ownerRow={id:"owner-1",type:"user",role:"owner",emailAddress:owner},members=[{userId:"fixture-admin",role:"admin",state:"active",subject:"owner-sub",verifiedEmail:owner},{userId:"fixture-member",role:"member",state:"active",subject:"member-sub",verifiedEmail:email}];
let rows=[ownerRow],writes=0,deletes=0,mode="normal";
const d={ownerEmail:owner,rootId:"root",nowMs:()=>now,properties:{get:k=>k==="P03L_AUTH"?JSON.stringify({members}):null},fetch(url,opts){
 assert.ok(url.startsWith("https://www.googleapis.com/drive/v3/files/file-123/permissions"));assert.equal(opts.headers.Authorization,"Bearer fixture-token");
 let data=null,status=200;
 if(opts.method==="get")data={permissions:rows};
 else if(opts.method==="post"){writes++;const p=JSON.parse(opts.payload);assert.equal(p.type,"user");assert.equal(p.role,"reader");assert.equal(p.emailAddress,email);assert.ok(url.includes("sendNotificationEmail=false"));if(mode==="deny")status=403;else {const x={id:"reader-1",...p};if(mode==="ignore-expiry")delete x.expirationTime;rows.push(x);data=x}}
 else if(opts.method==="patch"){writes++;const p=JSON.parse(opts.payload);rows.find(x=>x.id==="reader-1").expirationTime=p.expirationTime;data=rows.find(x=>x.id==="reader-1")}
 else if(opts.method==="delete"){deletes++;rows=rows.filter(x=>x.id!=="reader-1");status=204}
 else throw Error("Unexpected method");
 return {getResponseCode:()=>status,getContentText:()=>JSON.stringify(data)};
}};
const port={verifyOriginal:(r,x)=>r===ref&&x===m},open=actor=>ctx.nfOpenOriginal_(d,port,ref,m,actor);
assert.equal(open("fixture-admin").data.driveId,ref.key);assert.equal(writes,0);
assert.equal(open("fixture-member").data.driveId,ref.key);assert.equal(writes,1);assert.equal(rows.length,2);assert.equal(Date.parse(rows[1].expirationTime),now+1800000);
assert.equal(open("fixture-member").ok,true);assert.equal(writes,1);
const meta={id:ref.key,owner,private:true,trashed:false,editors:[],viewers:[email],parents:["root"]};
assert.equal(ctx.nfOriginalPrivate_(d,"root",meta),true);
assert.equal(ctx.nfOriginalPrivate_(d,"archive",meta),false);
assert.equal(ctx.nfOriginalPrivate_(d,"root",{...meta,viewers:["unknown@gmail.com"]}),false);
rows.push({id:"public",type:"anyone",role:"reader"});
assert.throws(()=>open("fixture-member"),/UNSAFE_PERMISSION/);rows.pop();
rows[1].expirationTime=new Date(now+30000).toISOString();assert.equal(open("fixture-member").ok,true);assert.equal(writes,2);
rows=[ownerRow];mode="deny";assert.equal(open("fixture-member").code,"DIRECT_PERMISSION_UNAVAILABLE");assert.equal(rows.length,1);
mode="ignore-expiry";assert.equal(open("fixture-member").code,"DIRECT_PERMISSION_UNAVAILABLE");assert.equal(deletes,1);assert.equal(rows.length,1);
delete members[1].verifiedEmail;assert.equal(open("fixture-member").code,"DIRECT_LOGIN_REQUIRED");
assert.equal(open("unknown").code,"DIRECT_LOGIN_REQUIRED");
console.log("Direct Drive viewer: owner no grant, member file-only expiring grant, reuse and renewal, unsafe ACL rejection, no permanent fallback, no login leakage passed.");
