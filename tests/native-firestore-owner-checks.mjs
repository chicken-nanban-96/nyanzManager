// Execute the actual generated owner GAS rehearsal against simulated Google APIs.
import assert from "node:assert/strict";
import {createHash,randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {fakeNativeFirestore} from "./fake-native-firestore.mjs";
const props=new Map([["NYANZ_FS_REHEARSAL_PROJECT","nyanz-lab-fixture"]]),files=new Map(),folders=new Map(),triggers=[],stores=new Map(),user={getEmail:()=>"fixture@example.invalid"};
const iter=values=>{const a=[...values];let i=0;return {hasNext:()=>i<a.length,next:()=>a[i++]}};
const bytes=v=>typeof v==="string"?Buffer.from(v):Buffer.from(v),signed=v=>[...v].map(x=>x>127?x-256:x);
const blob=(v,mime="application/octet-stream",name="blob")=>({getBytes:()=>signed(bytes(v)),getDataAsString:()=>bytes(v).toString("utf8"),getContentType:()=>mime,getName:()=>name});
const common=(id,name)=>({getId:()=>id,getName:()=>name,getOwner:()=>user,getSharingAccess:()=>"PRIVATE",getEditors:()=>[],getViewers:()=>[],isTrashed:()=>false});
function folder(name){const id=randomUUID(),f={...common(id,name),getFiles:()=>iter([...files.values()].filter(x=>x.parent===id)),getFolders:()=>iter([]),getFilesByName:n=>iter([...files.values()].filter(x=>x.parent===id&&x.getName()===n)),createFile(b){const key=randomUUID(),raw=bytes(b.getBytes());let n=b.getName();const x={...common(key,n),parent:id,getName:()=>n,setName:v=>{n=v},getParents:()=>iter([f]),getMimeType:b.getContentType,getSize:()=>raw.length,getBlob:()=>blob(raw,b.getContentType(),n),getThumbnail:()=>null};files.set(key,x);return x}};folders.set(id,f);return f}
function lock(){let held=false;return {tryLock(){if(held)return false;held=true;return true},releaseLock(){assert.ok(held);held=false}}}
const scriptLock=lock(),userLock=lock(),reports=[];
const ctx={console:{log:x=>{try{reports.push(JSON.parse(x))}catch{}}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)??null,setProperty:(k,v)=>{props.set(k,String(v))},deleteProperty:k=>props.delete(k)})},LockService:{getScriptLock:()=>scriptLock,getUserLock:()=>userLock},Session:{getEffectiveUser:()=>user},Utilities:{newBlob:blob,computeDigest:(_alg,v)=>signed(createHash("sha256").update(bytes(v)).digest()),DigestAlgorithm:{SHA_256:"sha256"},Charset:{UTF_8:"utf8"},base64EncodeWebSafe:v=>bytes(v).toString("base64url"),base64Encode:v=>bytes(v).toString("base64"),base64Decode:v=>signed(Buffer.from(v,"base64")),getUuid:randomUUID,formatDate:()=>"2026-12-25"},DriveApp:{Access:{PRIVATE:"PRIVATE"},createFolder:folder,getFolderById:id=>folders.get(id),getFileById:id=>files.get(id)},ScriptApp:{getOAuthToken:()=>"synthetic-token",getProjectTriggers:()=>triggers.slice(),deleteTrigger:t=>triggers.splice(triggers.indexOf(t),1),newTrigger:handler=>({timeBased(){return this},everyMinutes(){return this},create(){const t={getHandlerFunction:()=>handler};triggers.push(t);return t}})},UrlFetchApp:{fetch(url,opts){const body=opts.payload?JSON.parse(opts.payload):undefined,path=body?.writes?.[0]?.update?.name??body?.documents?.[0]??url;const ns=body?.structuredQuery?.from?.[0]?.collectionId??path.match(/\/documents\/(native_[a-z0-9]+)\//)?.[1];assert.ok(ns,path);if(!stores.has(ns))stores.set(ns,fakeNativeFirestore("nyanz-lab-fixture",ns));const q=stores.get(ns).request({method:opts.method,url,body});return {getResponseCode:()=>q.status,getContentText:()=>q.text}}}};
const src=readFileSync(new URL("../gas/firestore-native/Code.gs",import.meta.url),"utf8");
runInNewContext(src,ctx);
const oldTrigger={getHandlerFunction:()=>"tickNyanzFirestoreRehearsal"};triggers.push(oldTrigger,{getHandlerFunction:()=>"tickNyanzNativeQuick"},{getHandlerFunction:()=>"tickNyanzNativeQuick"});assert.equal(ctx.auditNyanzNativeQuickTriggers().counts.tickNyanzNativeQuick,2);
let report=ctx.startNyanzNativeQuick();
for(let i=0;i<10&&!report.complete;i++){assert.ok(report.ok,JSON.stringify(report));report=ctx.tickNyanzNativeQuick()}
assert.ok(report.ok&&report.complete,JSON.stringify(report));assert.equal(triggers.length,0);assert.equal(stores.size,1);assert.equal(folders.size,1);
assert.equal(report.apiCalls.view.query,1);assert.equal(report.apiCalls.detail.batchGet,1);
for(const p of ["visitUpdate","noteCreate","noteUpdate"]){assert.equal(report.apiCalls[p].query,1);assert.ok(report.apiCalls[p].readDocuments<40,JSON.stringify(report.apiCalls[p]));assert.equal(report.apiCalls[p].commit,1);assert.equal(report.apiCalls[p].writeDocuments,5)}
const other={getHandlerFunction:()=>"unrelatedJob"};triggers.push(other,{getHandlerFunction:()=>"tickNyanzNativeQuick"},oldTrigger);assert.ok(ctx.startNyanzNativeQuick().complete);assert.deepEqual(triggers,[other]);ctx.stopNyanzNativeQuick();assert.deepEqual(triggers,[other]);
console.log("Native quick generated GAS: existing lab project, 100 rows, no legacy metadata I/O, one query and one commit per edit, automatic completion passed.");
