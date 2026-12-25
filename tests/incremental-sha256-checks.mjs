import assert from "node:assert/strict";
import {createHash,randomBytes} from "node:crypto";
import {createIncrementalSHA256,hashBlob} from "../src/app/incremental-sha256.mjs";
for(const size of [0,1,55,56,57,63,64,65,127,128,129,1024*1024+17]){
 const data=randomBytes(size),expected=createHash("sha256").update(data).digest("hex");
 const h=createIncrementalSHA256();for(let i=0;i<size;i+=37)h.update(data.subarray(i,i+37));assert.equal(h.digest(),expected);assert.throws(()=>h.digest(),/HASH_FINALIZED/);
}
const block=randomBytes(1024*1024),reference=createHash("sha256"),size=100*block.length+13;let reads=0,offsets=[];
const file={size,slice(a,b){assert.ok(b-a<=block.length);reads++;const v=block.subarray(0,b-a);reference.update(v);return new Blob([v])}};
assert.equal(await hashBlob(file,{progress:(n)=>offsets.push(n)}),reference.digest("hex"));assert.equal(reads,101);assert.equal(offsets.at(-1),size);
await assert.rejects(()=>hashBlob(file,{cancelled:()=>true}),/CANCELLED/);
console.log("Streaming SHA-256: boundary vectors, 100 MiB file via bounded slices, cancellation and final digest passed.");
