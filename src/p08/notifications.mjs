function createNotifications({members=["fixture-admin","fixture-member"],now=()=>Date.now(),initialState=null}={}){
 const kinds={appointment:true,examination_plan:true,membership_expiry:true,unused_benefit:true,concern:false,other_update:true,anniversary:false,backup_success:false,backup_failure:true,storage_warning:true};
 const summaries={appointment:"通院予約があります",examination_plan:"検査予定があります",membership_expiry:"会員期限のお知らせ",unused_benefit:"未利用特典のお知らせ",concern:"気になることを確認してください",other_update:"共有記録が更新されました",anniversary:"記念日のお知らせ",backup_success:"バックアップが完了しました",backup_failure:"バックアップに失敗しました",storage_warning:"保存容量のお知らせ"};
 const timed=new Set(["appointment","examination_plan","membership_expiry","unused_benefit","concern","anniversary"]);
 const clone=x=>JSON.parse(JSON.stringify(x)),ok=data=>({ok:true,data}),fail=code=>({ok:false,code}),valid=id=>typeof id==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(id),has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 if(!Array.isArray(members)||members.some(m=>!valid(m))||new Set(members).size!==members.length)throw Error("INVALID_MEMBERS");
 const defaults=()=>Object.fromEntries(Object.entries(kinds).map(([k,on])=>[k,{app:on,push:false,leadMinutes:0}]));
 const settings=new Map(members.map(m=>[m,defaults()])),inbox=new Map(members.map(m=>[m,new Map()]));let sequence=0,generation=0;
 const snapshot=()=>({generation,sequence,settings:Object.fromEntries([...settings].map(([u,s])=>[u,clone(s)])),inbox:Object.fromEntries([...inbox].map(([u,m])=>[u,clone([...m.values()])]))});
 if(initialState){
  const s=initialState,keys=x=>x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===members.length&&members.every(m=>has(x,m));
  if(!Number.isSafeInteger(s.generation)||s.generation<0||!Number.isSafeInteger(s.sequence)||s.sequence<0||!keys(s.settings)||!keys(s.inbox))throw Error("INTEGRITY_ERROR");
  const ids=new Set();
  for(const user of members){
   const prefs=s.settings[user],rows=s.inbox[user];
   if(!prefs||Object.keys(prefs).length!==Object.keys(kinds).length||!Object.keys(kinds).every(k=>has(prefs,k))||!setMany(user,prefs).ok||!Array.isArray(rows))throw Error("INTEGRITY_ERROR");
   for(const n of rows){
    if(!n||n.userId!==user||!has(kinds,n.kind)||typeof n.dedupeKey!=="string"||!n.dedupeKey.startsWith(n.kind+":")||!valid(n.dedupeKey.slice(n.kind.length+1))||!/^notification-[1-9][0-9]*$/.test(n.id)||Number(n.id.slice(13))>s.sequence||ids.has(n.id)||inbox.get(user).has(n.dedupeKey)||!Number.isFinite(Date.parse(n.createdAt))||!Number.isFinite(Date.parse(n.scheduledAt))||n.readAt!==null&&!Number.isFinite(Date.parse(n.readAt))||!["available","disabled"].includes(n.delivery?.appState)||!["not_connected","disabled"].includes(n.delivery?.pushState)||n.summary!==summaries[n.kind]||n.target!==null&&(!valid(n.target?.id)||!valid(n.target?.type)))throw Error("INTEGRITY_ERROR");
    ids.add(n.id);inbox.get(user).set(n.dedupeKey,clone(n))
   }
  }
  sequence=s.sequence;generation=s.generation;
 }
 function getSettings(user){return settings.has(user)?ok(clone(settings.get(user))):fail("FORBIDDEN")}
 function set(user,kind,patch){if(!settings.has(user))return fail("FORBIDDEN");if(!has(kinds,kind)||!patch||typeof patch!=="object"||Array.isArray(patch)||Object.keys(patch).some(k=>!["app","push","leadMinutes"].includes(k)))return fail("INVALID_SETTING");
 const next={...settings.get(user)[kind],...patch};if(typeof next.app!=="boolean"||typeof next.push!=="boolean"||!Number.isInteger(next.leadMinutes)||next.leadMinutes<0||next.leadMinutes>525600||(!timed.has(kind)&&next.leadMinutes!==0))return fail("INVALID_SETTING");if(JSON.stringify(settings.get(user)[kind])!==JSON.stringify(next)){settings.get(user)[kind]=next;generation++}return ok(clone(next))}
 function setMany(user,patches){if(!settings.has(user))return fail("FORBIDDEN");if(!patches||typeof patches!=="object"||Array.isArray(patches)||Object.keys(patches).some(k=>!has(kinds,k)))return fail("INVALID_SETTING");const before=clone(settings.get(user)),g=generation;for(const [k,p] of Object.entries(patches)){const r=set(user,k,p);if(!r.ok){settings.set(user,before);generation=g;return r}}return getSettings(user)}
 function reset(user){if(!settings.has(user))return fail("FORBIDDEN");if(JSON.stringify(settings.get(user))!==JSON.stringify(defaults())){settings.set(user,defaults());generation++}return getSettings(user)}
 // Internal scheduler only. Input is synthetic, already-authorized event candidates.
 function generate(events,{daily=false,includeNextDue=false}={}){if(!Array.isArray(events))return fail("INVALID_EVENTS");const t=now();if(!Number.isFinite(t))return fail("INVALID_TIME");
 for(const e of events){if(!e||!has(kinds,e.kind)||!valid(e.occurrenceId)||!Number.isSafeInteger(e.at)||Math.abs(e.at)>8640000000000000||!Array.isArray(e.recipients)||e.recipients.some(m=>!settings.has(m))||(e.kind==="other_update"&&!settings.has(e.actor))||(e.target!=null&&(!valid(e.target.id)||!valid(e.target.type))))return fail("INVALID_EVENT")}
 let count=0,nextDue=null;for(const e of events){for(const user of new Set(e.recipients)){if(e.kind==="other_update"&&user===e.actor)continue;const s=settings.get(user)[e.kind],due=e.at-s.leadMinutes*60000,key=e.kind+":"+e.occurrenceId;
 if(!s.app&&!s.push||inbox.get(user).has(key))continue;
 if(daily&&timed.has(e.kind)?Math.floor((t+9*3600000)/86400000)<Math.floor((due+9*3600000)/86400000):t<due){if(includeNextDue&&timed.has(e.kind)&&(nextDue===null||due<nextDue))nextDue=due;continue;}
 inbox.get(user).set(key,{id:"notification-"+ ++sequence,userId:user,kind:e.kind,dedupeKey:key,target:e.target?{id:e.target.id,type:e.target.type}:null,createdAt:new Date(t).toISOString(),scheduledAt:new Date(due).toISOString(),readAt:null,delivery:{appState:s.app?"available":"disabled",pushState:s.push?"not_connected":"disabled"},summary:summaries[e.kind]});count++}}
 if(count)generation++;return ok({count,...(includeNextDue?{nextDue}:{})})}
 function list(user,unreadOnly=false){if(!inbox.has(user))return fail("FORBIDDEN");const all=[...inbox.get(user).values()].filter(n=>n.delivery.appState==="available");return ok({items:clone(all.filter(n=>!unreadOnly||!n.readAt).reverse()),unreadCount:all.filter(n=>!n.readAt).length})}
 function mark(user,id){if(!inbox.has(user))return fail("FORBIDDEN");const n=[...inbox.get(user).values()].find(n=>n.id===id&&n.delivery.appState==="available");if(!n)return fail("NOT_FOUND");if(!n.readAt){n.readAt=new Date(now()).toISOString();generation++}return ok(clone(n))}
 function markAll(user){if(!inbox.has(user))return fail("FORBIDDEN");for(const n of inbox.get(user).values())if(n.delivery.appState==="available"&&!n.readAt){n.readAt=new Date(now()).toISOString();generation++}return list(user)}
 return {getSettings,set,setMany,reset,generate,list,mark,markAll,snapshot};
}

function calendarIcs({id,title,start,end,allDay=false,stamp="2026-12-21T00:00:00Z"}){
 const fail=code=>({ok:false,code}),validId=typeof id==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(id);
 if(!validId||typeof title!=="string"||!title.trim()||title.length>500||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(title)||typeof allDay!=="boolean")return fail("INVALID_EVENT");
 const utc=s=>{if(typeof s!=="string"||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:Z|[+-]\d\d:\d\d)$/.test(s))return null;const m=s.match(/^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d):(\d\d)/);if(!day(m[1])||+m[2]>23||+m[3]>59||+m[4]>59)return null;const d=new Date(s);return Number.isFinite(+d)?d.toISOString().replace(/[-:]/g,"").replace(".000",""):null};
 const day=s=>typeof s==="string"&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s?s.replace(/-/g,""):null;
 const a=allDay?day(start):utc(start),b=allDay?day(end):utc(end),d=utc(stamp);
 if(!a||!b||!d||b<=a)return fail("INVALID_DATE");
 const esc=s=>s.replace(/\\/g,"\\\\").replace(/\r\n|\r|\n/g,"\\n").replace(/;/g,"\\;").replace(/,/g,"\\,");
 function fold(line){let out=[],part="",bytes=0;for(const c of line){const p=c.codePointAt(0),n=p<128?1:p<2048?2:p<65536?3:4;if(bytes+n>75){out.push(part);part=" ";bytes=1}part+=c;bytes+=n}out.push(part);return out.join("\r\n")}
 const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Nyanz Manager//Fixture//JA","CALSCALE:GREGORIAN","BEGIN:VEVENT","UID:"+id+"@nyanzmanager.invalid","DTSTAMP:"+d,(allDay?"DTSTART;VALUE=DATE:":"DTSTART:")+a,(allDay?"DTEND;VALUE=DATE:":"DTEND:")+b,"SUMMARY:"+esc(title),"END:VEVENT","END:VCALENDAR"];
 return {ok:true,data:lines.map(fold).join("\r\n")+"\r\n"};
}
export {createNotifications,calendarIcs};
