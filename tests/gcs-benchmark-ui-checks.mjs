import assert from "node:assert/strict";import fs from "node:fs";import vm from "node:vm";import {webcrypto} from "node:crypto";
const dir=new URL("../src/gcs-benchmark/",import.meta.url);
const core=fs.readFileSync(new URL("benchmark.mjs",dir),"utf8");const code=fs.readFileSync(new URL("benchmark-v4.js",dir),"utf8");
assert.equal(code,'"use strict";\n(()=>{\n'+core.replace("export {validate,measure,SIZE};\n","")+"\n})();\n");
const elements=Object.fromEntries(["ticket","run","stop","output","status","ticketFile"].map(k=>[k,{value:"",disabled:true,textContent:"",events:{},addEventListener(n,f){this.events[n]=f}}]));
const makeUrl=(region,k,expired=false)=>{const d=new Date(Date.now()+(expired?-1200000:0)).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");return "https://storage.googleapis.com/nyanz-test-123-"+region+"/nyanz-bench-abcdefabcdefabcdefabcdef-"+k+".bin?x-goog-algorithm=GOOG4-RSA-SHA256&x-goog-signature="+"a".repeat(512)+"&x-goog-date="+d+"&x-goog-credential=test&x-goog-expires=600&x-goog-signedheaders=x-goog-if-generation-match"};
const payload=expired=>JSON.stringify(Object.fromEntries(["us-west1","asia-northeast1"].map(r=>[r,{read:makeUrl(r,"read",expired),write:makeUrl(r,"write",expired)}])));
class FileReader{readAsText(f){this.result=f.contents;this.onload()}}
let requests=0;const fakeFetch=async(u,o)=>{requests++;const range=o.headers?.Range,put=o.method==="PUT";return {status:put?200:range?206:200,body:put?null:new ReadableStream({start(c){c.enqueue(new Uint8Array(range?1048576:33554432));c.close()}})}};
vm.runInNewContext(code,{document:{getElementById:k=>elements[k]},FileReader,URL,Date,Uint8Array,crypto:webcrypto,fetch:fakeFetch,performance,AbortController,setTimeout,clearTimeout});
assert.equal(elements.run.disabled,false);assert.match(elements.status.textContent,/準備完了/);
await elements.run.events.click();assert.match(elements.status.textContent,/先に/);
elements.ticketFile.files=[{size:4096,contents:payload(true)}];await elements.ticketFile.events.change();await Promise.resolve();assert.match(elements.status.textContent,/有効期限/);
elements.ticketFile.files=[{size:4096,contents:payload(false)}];await elements.ticketFile.events.change();await Promise.resolve();assert.match(elements.status.textContent,/読み込み完了/);
await elements.run.events.click();assert.equal(requests,6);assert.match(elements.status.textContent,/測定終了/);assert.equal(JSON.parse(elements.output.textContent).length,2);
await elements.run.events.click();assert.equal(requests,6);console.log("benchmark UI: ready, missing file, expired, file import, start, six synthetic requests, replay blocked OK");
