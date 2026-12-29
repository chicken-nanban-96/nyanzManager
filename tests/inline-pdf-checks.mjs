import assert from "node:assert/strict";
import {pageScale} from "../src/app/inline-pdf.mjs";
for(const [w,h] of [[595,842],[842,595],[300,9000],[9000,300],[10000,10000]]){const s=pageScale({width:w,height:h},720,3);assert.ok(s>0&&w*s<=2400.000001&&h*s<=2400.000001&&w*h*s*s<=4000000.01)}
assert.throws(()=>pageScale({width:0,height:10},340),/PDF_PAGE_SIZE/);
console.log("PASS: bounded single-page PDF rendering scale");
