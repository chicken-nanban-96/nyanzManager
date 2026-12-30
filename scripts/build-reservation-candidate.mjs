// Separate candidate; does not alter the deployed package or its build.
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {join} from "node:path";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const anchor="return p03gServer_(d,{http:true}).handle(body);";
let base=read("gas/gcs-live-candidate/Code.gs");
if(base.split(anchor).length!==2)throw Error("RESERVATION_INTEGRATION_ANCHOR");
base=base.replace(anchor,'if(body.length<=8192&&(body.includes("reservation.search")||body.includes("reservation.openWeek"))){const reserved=reservationRequest_(d,e,body);if(reserved!==null)return reserved;}\n  '+anchor);
const core=read("src/reservation/all-availability.mjs").replace(/^export /gm,"").replaceAll("async function ","function ").replaceAll("await transport.","transport.").replaceAll("await loginSession(","loginSession(");
if(/\bawait\b|\basync\b/.test(core.replace(/\/\/[^\n]*/g,"")))throw Error("UNSUPPORTED_ASYNC_GAS");
const body=base+"\nconst nyanzReservation_=(()=>{\n"+core+"\nreturn {hospitals,planSearch,searchAvailability,planHandoff,prepareWeekHandoff};\n})();\n"+read("gas/live/ReservationCandidate.gs");
new Function(body);
const out=process.argv[2];if(!out)throw Error("USAGE: build-reservation-candidate.mjs OUT");
mkdirSync(out,{recursive:true});writeFileSync(join(out,"Code.gs"),body);writeFileSync(join(out,"appsscript.json"),read("gas/gcs-live-candidate/appsscript.json"));
console.log("Reservation GAS candidate built; disabled until explicitly configured");
