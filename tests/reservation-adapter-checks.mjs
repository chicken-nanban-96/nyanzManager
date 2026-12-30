import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const core=readFileSync(new URL("../src/reservation/all-availability.mjs",import.meta.url),"utf8").replace(/^export /gm,"").replaceAll("async function ","function ").replaceAll("await transport.","transport.").replaceAll("await loginSession(","loginSession(");
const adapter=readFileSync(new URL("../gas/live/ReservationCandidate.gs",import.meta.url),"utf8");
let authOK=false,fetches=[],props=new Map(),cache=new Map(),lockHeld=false,broken=false,uuid=0;
const sandbox={p03gServer_:()=>({handle:body=>{assert.equal(JSON.parse(body).action,"session.me");return JSON.stringify({ok:authOK})}}),LockService:{getScriptLock:()=>({tryLock:()=>{assert.equal(lockHeld,false);lockHeld=true;return true},releaseLock:()=>{assert.equal(lockHeld,true);lockHeld=false}})},CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})},Utilities:{getUuid:()=>String(++uuid)}};
const ctx=vm.createContext(sandbox);
vm.runInContext("const nyanzReservation_=(()=>{"+core+"\nreturn {hospitals,planSearch,searchAvailability,planHandoff,prepareWeekHandoff};})();\n"+adapter,ctx);
const days=["日","月","火","水","木","金","土"];
const weekHTML=week=>{const [y,m,d]=week.split("-").map(Number);return "<table><tr>"+days.map((w,i)=>{const dt=new Date(Date.UTC(y,m-1,d+i));return "<td>"+(dt.getUTCMonth()+1)+"/"+dt.getUTCDate()+"("+w+")</td>"}).join("")+"</tr><tr><td>09:00</td><td>○</td><td>×</td><td>△</td><td>－</td><td>×</td><td>×</td><td>○</td></tr></table>"};
const response=(text,headers={})=>({getResponseCode:()=>200,getContentText:()=>text,getAllHeaders:()=>headers});
sandbox.d={properties:{get:k=>props.get(k)||null},fetch:(url,opt)=>{
 assert.equal(lockHeld,false);fetches.push({url,opt});const u=new URL(url);
 assert.equal(u.origin,"https://www.wizoo.co.jp");assert.equal(opt.followRedirects,false);
 if(opt.method==="post"){assert.equal(new URLSearchParams(opt.payload).get("P"),"11");assert.equal(opt.headers.Cookie,"fixture=abc");return response("<p>login fixture</p>")}
 if(!u.search)return response('<input type=hidden name=S value="fixture-session">',{"Set-Cookie":"fixture=abc; Secure; HttpOnly"});
 if(broken)throw Error("network failed");
 const w=u.searchParams.get("VD").split("-").map((v,i)=>i===0?v:v.padStart(2,"0")).join("-");
 return response(weekHTML(w),{"Content-Type":"text/html; charset=UTF-8"});
}};
const criteria={hospital:"gyotoku",year:2027,month:1,days:[6],ng:[2,9,16,30],ok:[]};
function invoke(p=criteria,action="reservation.search"){sandbox.req=JSON.stringify({apiVersion:1,requestId:"fixture-req",action,auth:"a".repeat(43),payload:p});return JSON.parse(vm.runInContext("reservationRequest_(d,null,req)",ctx))}
assert.equal(invoke().code,"RESERVATION_DISABLED");assert.equal(fetches.length,0);
props.set("NYANZ_RESERVATION_ENABLE","YES");assert.equal(invoke().code,"UNAUTHENTICATED");assert.equal(fetches.length,0);
authOK=true;assert.equal(invoke().code,"CREDENTIALS_NOT_CONFIGURED");assert.equal(fetches.length,0);
props.set("NYANZ_RESERVATION_CHART_GYOTOKU","000000");props.set("NYANZ_RESERVATION_PIN_GYOTOKU","0000");
assert.equal(invoke({...criteria,unused:1}).code,"INVALID_CRITERIA");assert.equal(fetches.length,0);
const success=invoke();assert.equal(success.ok,true);assert.equal(success.data.complete,true);assert.equal(success.data.slots.length,1);assert.equal(success.data.slots[0].date,"2027-01-23");assert.equal(fetches.length,3);assert.equal(cache.size,0);
assert.ok(!JSON.stringify(success).includes("fixture-session"));assert.ok(!JSON.stringify(success).includes("000000"));
broken=true;const partial=invoke();assert.equal(partial.ok,true);assert.equal(partial.data.complete,false);assert.equal(partial.data.failedWeeks.length,1);assert.equal(partial.data.slots.length,0);
assert.equal(cache.size,0);assert.equal(lockHeld,false);
cache.set("nyanz-reservation-active-v1","other");const n=fetches.length;assert.equal(invoke().code,"RESERVATION_BUSY");assert.equal(fetches.length,n);cache.clear();
console.log("PASS: disabled/auth checks, private credentials, one login, scoped read-only requests, cookie forwarding, no leaked token, lock release, incomplete results");

broken=false;
const slot={hospital:"gyotoku",date:"2027-01-23",time:"09:00"};
authOK=false;const before=fetches.length;assert.equal(invoke(slot,"reservation.openWeek").code,"UNAUTHENTICATED");assert.equal(fetches.length,before);authOK=true;
const hand=invoke(slot,"reservation.openWeek");assert.equal(hand.ok,true);assert.equal(hand.data.level,"week");assert.equal(hand.data.week,"2027-01-17");const handUrl=new URL(hand.data.url);assert.equal(handUrl.origin,"https://www.wizoo.co.jp");assert.equal(handUrl.searchParams.get("S"),"fixture-session");assert.equal(handUrl.searchParams.get("PW"),null);assert.equal(handUrl.searchParams.get("P"),"40");assert.equal(fetches.length,before+3);
assert.equal(invoke({...slot,time:"10:00"},"reservation.openWeek").code,"SLOT_NO_LONGER_AVAILABLE");
broken=true;assert.equal(invoke(slot,"reservation.openWeek").code,"WEEK_CHECK_FAILED");
assert.equal(cache.size,0);assert.equal(lockHeld,false);
console.log("PASS: fresh authorized week handoff, selected time recheck, no PIN in link, unavailable and failed week handling");

broken=false;
assert.equal(invoke({...slot,pet:"other"},"reservation.openWeek").code,"INVALID_CRITERIA");
const withPet=invoke({...slot,pet:"myaa"},"reservation.openWeek");
assert.equal(withPet.ok,true);assert.equal(withPet.data.pet,"myaa");assert.equal(withPet.data.level,"week");
assert.equal(cache.size,0);
console.log("PASS: authenticated optional pet parameter and weekly fallback");
