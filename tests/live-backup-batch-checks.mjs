import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const source=readFileSync(new URL("../gas/live/OwnerSeed.gs",import.meta.url),"utf8");
const batch=runInNewContext(source+"\nliveBackupBatch_;",{});
function run({start=2,total=52,durations=[1000],budget=150000,max=8,errorAt=-1,stallAt=-1,completeAt=-1}={}){
 let clock=0,calls=0,progress=start;const d={nowMs:()=>clock};
 const result=batch(d,()=>{const at=calls++;clock+=durations[at%durations.length];if(at===errorAt)return {ok:false,code:"BUSY"};if(at!==stallAt)progress++;return {ok:true,code:"OK",data:{complete:at===completeAt||progress>=total,progress,total,sourceGeneration:339}}},budget,max);
 return {result,calls,progress,clock}
}
let t=run();assert.equal(t.calls,8);assert.equal(t.progress,10);assert.equal(t.result.batchSteps,8);
t=run({durations:[60000]});assert.equal(t.calls,2);assert.equal(t.clock,120000);
t=run({start:51});assert.equal(t.calls,1);assert.equal(t.result.data.complete,true);
t=run({errorAt:2});assert.equal(t.calls,3);assert.equal(t.progress,4);assert.equal(t.result.code,"BUSY");
t=run({stallAt:1});assert.equal(t.calls,2);assert.equal(t.progress,3);
t=run({durations:[170000]});assert.equal(t.calls,1);
console.log("Live backup batch: time budget, maximum steps, existing checkpoint continuation, completion, BUSY, stalled progress passed.");
