import assert from "node:assert/strict";
import {makeFlow,nextPet,requestFor,matchesResponse,launched,confirmed,unsuccessful,cancellationNeeded,finishSingle,restoreFlow,completionData,calendarFile} from "../src/app/reservation-flow.mjs";
const first={hospital:"gyotoku",date:"2027-01-16",time:"17:00",pet:"myaa"};
let f=makeFlow("both","fixture");assert.equal(nextPet(f),"myaa");
f=launched(f,first);assert.equal(f.phase,"pending");assert.equal(f.confirmed.length,0);
f=confirmed(f);assert.equal(f.phase,"second");assert.deepEqual(requestFor(f),{...first,pet:"koshi",adjacent:true});
const same={...first,pet:"koshi"},next={...same,time:"17:30"};
assert.ok(matchesResponse(requestFor(f),same));assert.ok(matchesResponse(requestFor(f),next));assert.ok(!matchesResponse(requestFor(f),{...next,time:"18:00"}));
const done=confirmed(launched(f,next));assert.equal(done.phase,"done");assert.equal(completionData(done).start,"2027-01-16T17:00:00+09:00");assert.equal(completionData(done).reservationUrl,"https://www.wizoo.co.jp/yoyaku/");assert.ok(completionData(done).message.includes("ねこ：みゃー / こし"));assert.equal(completionData(done).title,"猫病院（ALL動物病院 行徳：みゃー / こし）");assert.equal(completionData(done).durationMinutes,0);assert.equal(completionData(done).remarks,"");assert.ok(!completionData(done).message.includes("荻野先生"));assert.ok(calendarFile(done,new Date("2026-12-30T00:00:00Z")).includes("DTSTART:20270116T080000Z"));
assert.equal(restoreFlow(JSON.stringify(done)).phase,"done");
let retry=unsuccessful(launched(f,same));assert.equal(retry.phase,"second");assert.deepEqual(requestFor(retry),next);
retry=unsuccessful(launched(retry,next));assert.equal(retry.phase,"cancel");assert.equal(finishSingle(retry).phase,"done");assert.equal(cancellationNeeded(f).phase,"cancel");
for(const mode of ["myaa","koshi"]){const single=makeFlow(mode,"test");assert.equal(confirmed(launched(single,{...first,pet:mode})).phase,"done")}
assert.equal(restoreFlow(JSON.stringify({...done,confirmed:[first,{...next,time:"18:00"}]})),null);
console.log("PASS: booking order, explicit confirmation, same/next, cancellation, single-cat, restored flow, earliest calendar date");
