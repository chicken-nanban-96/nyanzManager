// P08 synthetic notification planner and one-way ICS exporter.
// No external calendar, actual Push, secrets, or persistent storage.
const kinds=["appointment","examination_plan","membership_expiry","unused_benefit","concern","other_update","anniversary","backup_success","backup_failure","storage_warning"];
const enabledByDefault=new Set(["appointment","examination_plan","membership_expiry","unused_benefit","other_update","backup_failure","storage_warning"]);
const actors=["fixture-admin","fixture-member"];
const clone=x=>JSON.parse(JSON.stringify(x)),ok=data=>({ok:true,code:"OK",data}),no=code=>({ok:false,code});
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const validDate=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&s.slice(0,4)!=="0000"&&!isNaN(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
const validTime=s=>typeof s==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const validInstant=s=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s.replace(/Z$/,(s.includes(".")?"Z":".000Z"));
const summary={appointment:"通院予約があります",examination_plan:"検査予定があります",membership_expiry:"会員期限が近づいています",unused_benefit:"未使用の特典があります",concern:"気になることを確認してください",other_update:"共有記録が更新されました",anniversary:"記念日のお知らせ",backup_success:"バックアップが完了しました",backup_failure:"バックアップを確認してください",storage_warning:"保存容量を確認してください"};
function createNotifications({uuid=()=>crypto.randomUUID(),now=()=>new Date().toISOString()}={}){
 let settings=Object.fromEntries(actors.map(a=>[a,{revision:1,kinds:Object.fromEntries(kinds.map(k=>[k,{appEnabled:enabledByDefault.has(k),pushEnabled:false,leadMinutes:0}]))}]));
 let rows=[],ops=new Map();
 function getSettings(actor){return actors.includes(actor)?ok(clone(settings[actor])):no("UNAUTHENTICATED")}
 function configure(actor,req){
  if(!actors.includes(actor))return no("UNAUTHENTICATED");
  if(!exact(req,["operationId","revision","kind","value"])||!id(req.operationId)||!kinds.includes(req.kind)||!exact(req.value,["appEnabled","pushEnabled","leadMinutes"])||typeof req.value.appEnabled!=="boolean"||typeof req.value.pushEnabled!=="boolean"||!Number.isSafeInteger(req.value.leadMinutes)||req.value.leadMinutes<0||req.value.leadMinutes>525600)return no("VALIDATION_ERROR");
  const key=actor+"|"+req.operationId,sig=JSON.stringify(req),old=ops.get(key);if(old)return old.sig===sig?ok(clone(old.data)):no("OPERATION_MISMATCH");
  const s=settings[actor];if(s.revision!==req.revision)return no("STALE_REVISION");
  const next=clone(s);next.kinds[req.kind]=clone(req.value);next.revision++;settings[actor]=next;ops.set(key,{sig,data:next});return ok(clone(next))
 }
 // Called only by the simulated scheduler with fixture events, not a public API.
 function run(events,at=now()){
  if(!validInstant(at)||!Array.isArray(events)||events.some(e=>!exact(e,["eventId","kind","occursAt","target","sourceActor"])||!id(e.eventId)||!kinds.includes(e.kind)||!validInstant(e.occursAt)||!(e.target===null||exact(e.target,["type","id"])&&id(e.target.type)&&id(e.target.id))||!(e.sourceActor===null||actors.includes(e.sourceActor))))return no("VALIDATION_ERROR");
  const added=[];for(const e of events)for(const userId of actors){
   if(e.kind==="other_update"&&e.sourceActor===userId)continue;
   const pref=settings[userId].kinds[e.kind];if(!pref.appEnabled&&!pref.pushEnabled)continue;
   const due=Date.parse(e.occursAt)-pref.leadMinutes*60000;if(due>Date.parse(at))continue;
   const dedupeKey=e.kind+":"+e.eventId+":"+e.occursAt;
   if(rows.some(n=>n.userId===userId&&n.dedupeKey===dedupeKey))continue;
   const row={id:uuid(),userId,kind:e.kind,dedupeKey,target:clone(e.target),createdAt:at,scheduledAt:new Date(due).toISOString(),readAt:null,summary:summary[e.kind],delivery:{appState:pref.appEnabled?"available":"disabled",pushState:pref.pushEnabled?"not_implemented":"disabled"}};
   rows.push(row);added.push(row.id)
  }return ok({created:added.length})
 }
 function list(actor){return actors.includes(actor)?ok(clone(rows.filter(n=>n.userId===actor&&n.delivery.appState==="available").reverse())):no("UNAUTHENTICATED")}
 function markRead(actor,notificationId){
  if(!actors.includes(actor))return no("UNAUTHENTICATED");const n=rows.find(n=>n.id===notificationId&&n.userId===actor&&n.delivery.appState==="available");if(!n)return no("NOT_FOUND");n.readAt=n.readAt||now();return ok(clone(n))
 }
 function markAll(actor){if(!actors.includes(actor))return no("UNAUTHENTICATED");for(const n of rows)if(n.userId===actor&&n.delivery.appState==="available"&&!n.readAt)n.readAt=now();return ok({unread:0})}
 return {mode:"SYNTHETIC_ONLY",getSettings,configure,run,list,markRead,markAll,unread:a=>list(a).ok?list(a).data.filter(n=>!n.readAt).length:null,snapshot:()=>clone({settings,rows})};
}
function exportICS(event,{stamp="2026-12-21T00:00:00Z",encode}={}){
 if(!exact(event,["id","date","time","title","description"])||!id(event.id)||!validDate(event.date)||!(event.time===null||validTime(event.time))||typeof event.title!=="string"||!event.title.trim()||event.title.length>500||typeof event.description!=="string"||event.description.length>10000||!validInstant(stamp)||typeof encode!=="function")throw Error("VALIDATION_ERROR");
 const esc=s=>s.replace(/[\r\n]+/g,"\\n").replace(/\\(?!n)/g,"\\\\").replace(/;/g,"\\;").replace(/,/g,"\\,");
 // Escape backslashes first, then newline, separator characters.
 const safe=s=>s.replace(/\\/g,"\\\\").replace(/\r\n|\r|\n/g,"\\n").replace(/;/g,"\\;").replace(/,/g,"\\,");
 const dt=new Date(stamp).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
 const date=event.date.replace(/-/g,""),start=event.time===null?"DTSTART;VALUE=DATE:"+date:"DTSTART:"+new Date(event.date+"T"+event.time+":00+09:00").toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
 const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Nyanz Manager//Synthetic Calendar//JA","CALSCALE:GREGORIAN","BEGIN:VEVENT","UID:"+event.id+"@nyanz-manager.invalid","DTSTAMP:"+dt,start,"SUMMARY:"+safe(event.title),"DESCRIPTION:"+safe(event.description),"END:VEVENT","END:VCALENDAR"];
 function fold(line){let out="",part="";for(const c of line){if(encode(part+c).length>75){out+=part+"\r\n";part=" "+c}else part+=c}return out+part}
 return lines.map(fold).join("\r\n")+"\r\n";
}
export {createNotifications,exportICS,kinds};
