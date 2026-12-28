import assert from "node:assert/strict";
import {validate,measure,SIZE} from "../src/gcs-benchmark/benchmark.mjs";
const ticket=Object.fromEntries(["us-west1","asia-northeast1"].map(r=>[r,Object.fromEntries(["read","write"].map(k=>[k,"https://storage.googleapis.com/nyanz-test-123-"+r+"/nyanz-bench-"+"a".repeat(24)+"-"+k+".bin?X-Goog-Algorithm=GOOG4-RSA-SHA256&X-Goog-Date=20261228T000000Z&X-Goog-Credential=test&X-Goog-Signature="+"ab".repeat(256)+"&X-Goog-Expires=600&X-Goog-SignedHeaders="+(k==="write"?"content-type%3Bhost%3Bx-goog-if-generation-match":"host")]))]));
assert.deepEqual(validate(ticket),ticket);
const lower=Object.fromEntries(Object.entries(ticket).map(([r,v])=>[r,Object.fromEntries(Object.entries(v).map(([k,u])=>[k,u.replace(/([?&])(X-Goog-[A-Za-z-]+)=/g,(_,sep,name)=>sep+name.toLowerCase()+"=")]))]));
assert.deepEqual(validate(lower),lower);
assert.deepEqual(validate("\uFEFF"+JSON.stringify(lower)),lower);
const dup=structuredClone(lower);dup["us-west1"].read+="&X-Goog-Expires=600";assert.throws(()=>validate(dup),/DUPLICATE_PARAM/);const wrong=structuredClone(ticket);wrong["us-west1"].read=wrong["us-west1"].read.replace("nyanz-test-","nyanz-live-");assert.throws(()=>validate(wrong));
let calls=[],clock=0;
const rows=await measure(lower,{clock:()=>++clock,random:{getRandomValues:b=>b.fill(7)},fetcher:async(url,o)=>{
 calls.push({url,method:o.method});assert.equal(o.credentials,"omit");assert.equal(o.redirect,"error");
 if(o.method==="PUT"){assert.equal(o.headers["x-goog-if-generation-match"],"0");assert.equal(o.body.byteLength,SIZE);return {status:200}}
 const size=o.headers?.Range?1024**2:SIZE;
 return new Response(new Uint8Array(size),{status:o.headers?.Range?206:200})
}});
assert.equal(calls.length,6);assert.equal(calls[0].url,lower["us-west1"].read);assert.equal(rows.length,2);assert.ok(rows.every(r=>r.range&&r.download&&r.upload&&!r.error));assert.ok(!JSON.stringify(rows).includes("https://"));
console.log("PASS: synthetic-only region test, fixed request count/size, private URL allowlist and safe report");
