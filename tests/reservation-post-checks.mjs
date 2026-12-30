import assert from "node:assert/strict";
import {manualCompletionData} from "../src/app/reservation-post.mjs";
import {calendarFileForData} from "../src/app/reservation-flow.mjs";
const a={id:"a",revision:1,hospitalId:"h",hospital:"ALL動物病院 行徳",date:"2027-01-16",time:"17:30",cats:["こし"],doctor:"荻野先生",purpose:"定期受診"};
const b={...a,id:"b",time:"17:00",cats:["みゃー"]};
const d=manualCompletionData([a,b]);assert.equal(d.start,"2027-01-16T17:00:00+09:00");assert.equal(d.appointments.length,2);assert.ok(d.message.includes("みゃー 17:00"));assert.ok(d.message.includes("こし 17:30"));assert.ok(calendarFileForData(d).includes("DTSTART:20270116T080000Z"));assert.equal(manualCompletionData([a]).title,"こし 通院");assert.throws(()=>manualCompletionData([a,{...b,hospitalId:"other"}]),/DIFFERENT_VISIT/);console.log("PASS: manual appointments and automatic booking share completion data, earliest time and calendar output");
