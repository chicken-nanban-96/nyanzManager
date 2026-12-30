// Read-only ALL animal hospital reservation search, derived from the owner's
// working Shortcuts. No patient data, credentials, session or raw pages logged.
export const hospitals=Object.freeze({
 gyotoku:Object.freeze({label:"行徳",url:"https://www.wizoo.co.jp/yoyaku/index.cgi",doctor:"1",menu:"24"}),
 shinkamagaya:Object.freeze({label:"新鎌ヶ谷",url:"https://www.wizoo.co.jp/yoyaku_shinkamagaya/index.cgi",doctor:"1",menu:"24"})
});
const weekdays=["日","月","火","水","木","金","土"];
const fail=code=>{throw Error(code)};
const date=(y,m,d)=>new Date(Date.UTC(y,m-1,d,12));
const iso=d=>d.toISOString().slice(0,10);
const plus=(d,n)=>new Date(d.getTime()+n*86400000);
const unique=a=>[...new Set(a)];
export function planSearch(input){
 const {hospital,year,month,days,ng=[],ok=[]}=input||{};
 if(!Object.hasOwn(hospitals,hospital)||!Number.isInteger(year)||year<2000||year>2100||!Number.isInteger(month)||month<1||month>12)fail("INVALID_CRITERIA");
 const count=date(year,month+1,0).getUTCDate();
 if(!Array.isArray(days)||days.some(x=>!Number.isInteger(x)||x<0||x>6)||!Array.isArray(ng)||!Array.isArray(ok)||[...ng,...ok].some(x=>!Number.isInteger(x)||x<1||x>count))fail("INVALID_CRITERIA");
 const allowed=[],weeks=new Set();
 for(let d=1;d<=count;d++){
  const t=date(year,month,d);
  if(ng.includes(d)||!days.includes(t.getUTCDay())&&!ok.includes(d))continue;
  allowed.push(iso(t));weeks.add(iso(plus(t,-t.getUTCDay())));
 }
 return {hospital,year,month,days:unique(days),ng:unique(ng),ok:unique(ok),allowed,weeks:[...weeks]};
}
function normalize(text){
 return String(text||"").replace(/[（]/g,"(").replace(/[）]/g,")").replace(/[‐-‒–—―−﹘﹣－ー]/g,"-").replace(/\u00a0/g," ");
}
function weekDate(key){
 if(typeof key!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(key))fail("INVALID_WEEK");
 const [y,m,d]=key.split("-").map(Number),t=date(y,m,d);
 if(iso(t)!==key||t.getUTCDay()!==0)fail("INVALID_WEEK");
 return t;
}
export function parseWeekText(raw,week,allowed){
 const text=normalize(raw);
 if(text.length>1000000)fail("INVALID_WEEK_PAGE");
 const re=/(\d{1,2})\/(\d{1,2})\s*\(\s*([日月火水木金土])\s*\)/g;
 const start=weekDate(week),expected=Array.from({length:7},(_,i)=>plus(start,i));let found=[],end=0,match;
 while((match=re.exec(text))&&found.length<7){
  found.push({m:+match[1],d:+match[2],w:match[3]});end=re.lastIndex;
 }
 if(found.length!==7||found.some((x,i)=>x.m!==expected[i].getUTCMonth()+1||x.d!==expected[i].getUTCDate()||x.w!==weekdays[expected[i].getUTCDay()]))fail("WEEK_DATE_MISMATCH");
 const row=/(\d{1,2}):(\d{2})([\s\S]*?)(?=\d{1,2}:\d{2}|$)/g;
 const wanted=new Set(allowed),slots=new Map(),seenTimes=new Set();let rows=0;
 while((match=row.exec(text.slice(end)))!==null){
  const h=+match[1],m=+match[2],tail=match[3];
  if(h>23||m>59)continue;
  // Match only contiguous leading calendar symbols, not symbols in footer prose.
  const leading=tail.match(/^\s*((?:[○〇△×-]\s*)+)/);
  if(!leading)continue;
  const marks=leading[1].match(/[○〇△×-]/g)||[];
  if(marks.length!==7)fail("WEEK_ROW_MISMATCH");
  const time=String(h).padStart(2,"0")+":"+String(m).padStart(2,"0");
  if(seenTimes.has(time))fail("WEEK_ROW_MISMATCH");seenTimes.add(time);rows++;
  marks.forEach((mark,i)=>{
   const day=iso(expected[i]);if(!wanted.has(day)||!["○","〇"].includes(mark))return;
   slots.set(day+" "+time,{date:day,time,weekday:weekdays[expected[i].getUTCDay()]});
  });
 }
 if(!rows)fail("WEEK_PARSE_FAILED");
 return [...slots.values()].sort((a,b)=>(a.date+" "+a.time).localeCompare(b.date+" "+b.time));
}
// Minimal HTML normalization for the existing table's text. No script execution,
// external assets, cookie or credential extraction from arbitrary URLs.
function decodeEntities(s){
 const named={nbsp:" ",amp:"&",lt:"<",gt:">",quot:'"',apos:"'",circle:"○",times:"×",minus:"-",ndash:"-",mdash:"-",bull:"•"};
 return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(all,k)=>{
  if(k[0]==="#"){const n=k[1].toLowerCase()==="x"?parseInt(k.slice(2),16):Number(k.slice(1));return n>=0&&n<=0x10ffff?String.fromCodePoint(n):" ";}
  return named[k.toLowerCase()]??all;
 });
}
export function htmlToScheduleText(html){
 if(typeof html!=="string"||html.length>2000000)fail("INVALID_WEEK_PAGE");
 return decodeEntities(html.replace(/<!--[\s\S]*?-->/g," ").replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi," ").replace(/<[^>]+>/g," ")).replace(/\s+/g," ");
}
function attributes(tag){
 const attrs={};const re=/([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+))/g;
 let m;while((m=re.exec(tag)))attrs[m[1].toLowerCase()]=decodeEntities(m[2]??m[3]??m[4]);
 return attrs;
}
export function extractSession(html){
 if(typeof html!=="string"||html.length>2000000)fail("LOGIN_PAGE_INVALID");
 const tokens=[...html.matchAll(/<input\b[^>]*>/gi)].map(m=>attributes(m[0])).filter(a=>a.name==="S").map(a=>a.value||"");
 const valid=unique(tokens.filter(s=>s.length>0&&s.length<=512&&!/[\s\x00-\x1f\x7f]/.test(s)));
 if(valid.length!==1)fail("SESSION_NOT_FOUND");return valid[0];
}
const encode=p=>Object.entries(p).map(([k,v])=>encodeURIComponent(k)+"="+encodeURIComponent(v)).join("&");
export function weeklyUrl(hospital,week,chartNo,session){
 const h=hospitals[hospital],d=weekDate(week);if(!h)fail("INVALID_CRITERIA");
 return h.url+"?"+encode({C:chartNo,P:"40",VD:d.getUTCFullYear()+"-"+(d.getUTCMonth()+1)+"-"+d.getUTCDate(),A:h.menu,D:h.doctor,S:session});
}
// Transport is server-side and injected. Credentials are supplied from a
// private secret store at runtime, never in client settings or the repository.
// Each request must be restricted to the exact configured HTTPS CGI endpoint,
// return decoded HTML, reject non-2xx and cross-origin redirects.
export async function searchAvailability(input,{credentials,transport}){
 const plan=planSearch(input),h=hospitals[plan.hospital];
 const response={hospital:plan.hospital,year:plan.year,month:plan.month,requestedWeeks:plan.weeks.length,checkedWeeks:[],failedWeeks:[],slots:[],complete:false};
 if(!plan.weeks.length)return {...response,complete:true};
 const chartNo=credentials?.chartNo,password=credentials?.password;
 if(typeof chartNo!=="string"||!/^\d{6}$/.test(chartNo)||typeof password!=="string"||!/^\d{4}$/.test(password))fail("CREDENTIALS_NOT_CONFIGURED");
 const session=await loginSession(h,{chartNo,password},transport);
 const slots=new Map();
 for(const week of plan.weeks){
  try{
   const html=await transport.get(weeklyUrl(plan.hospital,week,chartNo,session));
   const rows=parseWeekText(htmlToScheduleText(html),week,plan.allowed);
   for(const s of rows)slots.set(s.date+" "+s.time,s);
   response.checkedWeeks.push(week);
  }catch{response.failedWeeks.push(week)}
 }
 response.slots=[...slots.values()].sort((a,b)=>(a.date+" "+a.time).localeCompare(b.date+" "+b.time));
 response.complete=response.failedWeeks.length===0;
 return response;
}

async function loginSession(h,{chartNo,password},transport){
 try{
  const page=await transport.get(h.url),session=extractSession(page);
  const login=await transport.post(h.url,encode({C:chartNo,PW:password,P:"11",S:session}));
  if(typeof login!=="string"||login.length>2000000)fail("LOGIN_FAILED");
  return session;
 }catch{fail("LOGIN_FAILED")}
}
export function planHandoff(input){
 const {hospital,date:key,time,pet,adjacent}=input||{};
 if(adjacent!==undefined&&(adjacent!==true||pet!=="koshi"))fail("INVALID_CRITERIA");
 if(pet!==undefined&&!["myaa","koshi"].includes(pet))fail("INVALID_CRITERIA");
 if(!Object.hasOwn(hospitals,hospital)||typeof key!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(key)||typeof time!=="string"||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))fail("INVALID_CRITERIA");
 const [y,m,d]=key.split("-").map(Number),dt=date(y,m,d);
 if(y<2000||y>2100||iso(dt)!==key)fail("INVALID_CRITERIA");
 return {hospital,date:key,time,week:iso(plus(dt,-dt.getUTCDay())),...(pet===undefined?{}:{pet}),...(adjacent?{adjacent:true}:{})};
}
// Fresh session only for a user-selected, still-available slot.
// URL is returned only through the authenticated response, never stored
// or logged by the app. The hospital may reject it in another browser.
// Diagnostics are fixed enums/booleans only; never expose page text or session values.
function navigationShape(html){
 const clean=String(html||"").replace(/<!--[\s\S]*?-->/g,"").replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,"");
 const text=htmlToScheduleText(clean).normalize("NFKC").replace(/\s+/g,"");
 const petPage=/ペットを選択してください/.test(text),reasonPage=/来院理由を選択してください/.test(text);
 const controls=[];
 const allowed=["C","P","AD","AT","A","D","S","PET","VD","T","ID","N","PN","PID","AN","ANIMAL","PETNO"];
 const shape=(tag,a,label)=>{
  const name=String(label||"").normalize("NFKC").replace(/\s+/g,"");
  if(!["みゃー","ミャー","こし"].includes(name))return;
  const href=String(a.href||""),on=String(a.onclick||"");
  const keys=[...href.matchAll(/[?&]([A-Za-z][A-Za-z0-9_]{0,19})=/g)].map(m=>allowed.includes(m[1])?m[1]:"OTHER");
  const action=href.match(/[?&]P=(\d{1,3})(?:&|$)/)?.[1]||null;
  controls.push({tag,pet:name==="こし"?"koshi":"myaa",href:!!href,onclick:!!on,keys:[...new Set(keys)].slice(0,16),action,type:["submit","button","hidden"].includes(a.type)?a.type:null,handler:/^\s*(?:window\.)?location(?:\.href)?\s*=/.test(on)?"location":on?"other":"none"});
 };
 if(petPage&&!reasonPage){
  for(const m of clean.matchAll(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi))shape(m[1].toLowerCase(),attributes(m[2]),htmlToScheduleText(m[3]));
  for(const m of clean.matchAll(/<input\b([^>]*)>/gi)){const a=attributes(m[1]);shape("input",a,a.value)}
 }
 return {petPage,reasonPage,menuLabel:/予約項目/.test(text),doctorLabel:/担当医/.test(text),dateLabel:/予約日時/.test(text),doctorMatches:/荻野直孝/.test(text),menuMatches:/レギュラーチェック/.test(text),controls:controls.slice(0,6)};
}
export async function prepareWeekHandoff(input,{credentials,transport}){
 let p=planHandoff(input);const h=hospitals[p.hospital],chartNo=credentials?.chartNo,password=credentials?.password;
 if(typeof chartNo!=="string"||!/^\d{6}$/.test(chartNo)||typeof password!=="string"||!/^\d{4}$/.test(password))fail("CREDENTIALS_NOT_CONFIGURED");
 const session=await loginSession(h,{chartNo,password},transport);
 const url=weeklyUrl(p.hospital,p.week,chartNo,session);
 let slots,html;
 try{html=await transport.get(url);slots=parseWeekText(htmlToScheduleText(html),p.week,[p.date])}catch{fail("WEEK_CHECK_FAILED")}
 if(!slots.some(x=>x.time===p.time)){
  if(!p.adjacent)fail("SLOT_NO_LONGER_AVAILABLE");
  const [hr,min]=p.time.split(":").map(Number),n=hr*60+min+30;
  const next=n<1440?String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0"):null;
  if(!next||!slots.some(x=>x.time===next))fail("NO_ADJACENT_SLOT");
  p={...p,time:next};
 }
 const circleDetail={};let slotUrl=findSlotAnchor(html,p,chartNo,session,circleDetail,!!p.pet);
 // Follow only the actual selected-circle link, and only for an explicitly
 // selected pet. Do not follow the pet link on the server: the browser
 // will navigate there once, on the owner's click.
 let petUrl=null,diagnostic={circle:slotUrl?"verified":"unrecognized",petPage:slotUrl&&p.pet?"not_checked":"not_reached",circleDetail};
 if(slotUrl&&p.pet){
  try{
   const petPage=await transport.get(slotUrl),shape=navigationShape(petPage);
   const exact=petPageMatches(petPage,p);
   diagnostic={...diagnostic,petPage:"unrecognized",shape:{...shape,slotMatches:exact}};
   if(exact){petUrl=findPetNavigation(petPage,p,chartNo,session,slotUrl);diagnostic.petPage=petUrl?"verified":"unrecognized"}
   // P50 requires the actual pre-confirmation screen to prove date/time/menu/doctor.
   if(circleDetail.observedP50&&!exact){slotUrl=null;diagnostic.circle="unrecognized"}
  }catch{diagnostic.petPage="request_failed";if(circleDetail.observedP50){slotUrl=null;diagnostic.circle="unrecognized"}}
 }
 return {hospital:p.hospital,date:p.date,time:p.time,week:p.week,...(p.pet?{pet:p.pet}:{}),url:petUrl||slotUrl||url,level:petUrl?"pet":slotUrl?"slot":"week",diagnostic};
}

// Find an actual navigational anchor in the exact selected schedule cell.
// We never invent action codes, run inline JavaScript, or submit a form.
// Unknown layouts deliberately fall back to the confirmed weekly URL.
function slotDateMatches(raw,wanted){
 const s=String(raw||"");let m=s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T]00:00(?::00)?)?$/)||s.match(/^(\d{4})(\d{2})(\d{2})$/);
 return !!m&&m[1]+"-"+m[2].padStart(2,"0")+"-"+m[3].padStart(2,"0")===wanted;
}
function slotTimeMatches(raw,wanted){
 const s=String(raw||"");let m=s.match(/^(\d{1,2})[:-](\d{2})(?::00)?$/)||s.match(/^(\d{1,2})(\d{2})$/)||s.match(/^(\d{2})(\d{2})00$/);
 if(m&&m[1].padStart(2,"0")+":"+m[2]===wanted)return true;
 // Some old CGI forms encode the time as minutes after midnight.
 if(/^\d{1,4}$/.test(s)){const [h,min]=wanted.split(":").map(Number);return Number(s)===h*60+min}
 return false;
}
// Extract table rows with HTML's optional end tags and nested layout tables.
function scheduleTables(html){
 const tables=[],stack=[];let pos=0;
 const re=/<\/?(?:table|tr|td|th)\b[^>]*>/gi;
 function closeCell(t,i){if(t.cell){const body=html.slice(t.cell.start,i);t.row.push({attrs:t.cell.attrs,html:body,text:normalize(htmlToScheduleText(body)).trim()});t.cell=null}}
 function closeRow(t,i){closeCell(t,i);if(t.row){t.rows.push(t.row);t.row=null}}
 for(const m of html.matchAll(re)){
  const tag=m[0].match(/^<(\/?)([a-z]+)/i),name=tag[2].toLowerCase(),closing=!!tag[1],i=m.index;
  if(name==="table"){
   if(!closing){if(stack.length)stack[stack.length-1].nested=true;stack.push({rows:[],row:null,cell:null,nested:false})}
   else if(stack.length){const t=stack.pop();closeRow(t,i);if(!t.nested)tables.push(t.rows)}
   continue;
  }
  const t=stack[stack.length-1];if(!t)continue;
  if(name==="tr"){if(closing)closeRow(t,i);else{closeRow(t,i);t.row=[]}}
  else if(closing)closeCell(t,i);
  else if(t.row){closeCell(t,i);t.cell={start:i+m[0].length,attrs:attributes(m[0])}}
 }
 return tables;
}
export function findSlotAnchor(html,selection,chartNo,session,detail={},allowOpaque=false){
 if(typeof html!=="string"||html.length>2000000)return null;
 const p=planHandoff(selection),h=hospitals[p.hospital],base=h.url,week=weekDate(p.week);
 const dayOffset=Math.round((date(...p.date.split("-").map(Number))-week)/86400000);
 if(dayOffset<0||dayOffset>6)return null;
 const clean=html.replace(/<!--[\s\S]*?-->/g,"").replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,"");
 const targets=[];Object.assign(detail,{headers:0,rows:0,circles:0,anchors:0,route:"none",fields:"none",dateMatches:false,timeMatches:false,observedP50:false});
 const eight=cs=>cs.length===8&&!cs.some(c=>c.attrs.rowspan&&c.attrs.rowspan!=="1"||c.attrs.colspan&&c.attrs.colspan!=="1");
 for(const rr of scheduleTables(clean)){
  const header=rr.findIndex(cells=>eight(cells)&&cells.slice(1).every((c,j)=>{const dt=plus(week,j),m=c.text.replace(/\s+/g,"").match(/^(\d{1,2})\/(\d{1,2})\(([日月火水木金土])\)$/);return m&&+m[1]===dt.getUTCMonth()+1&&+m[2]===dt.getUTCDate()&&m[3]===weekdays[j]}));
  if(header<0)continue;detail.headers++;
  for(const cells of rr.slice(header+1)){
   if(!eight(cells))continue;const m=cells[0].text.match(/^(\d{1,2}):(\d{2})$/);
   if(!m||String(+m[1]).padStart(2,"0")+":"+m[2]!==p.time)continue;detail.rows++;
   const cell=cells[dayOffset+1];if(!/^[○〇]$/.test(cell.text))continue;detail.circles++;
   const anchors=[...cell.html.matchAll(/<a\b([^>]*)>([\s\S]*?)(?:<\/a\s*>|$)/gi)].filter(m=>/^[○〇]$/.test(htmlToScheduleText(m[2]).trim()));
   detail.anchors+=anchors.length;if(anchors.length!==1)continue;
   const a=attributes(anchors[0][1]);if(a.target&&a.target!=="_self"||a.download!==undefined){detail.route="target";continue}
   const href=String(a.href||"").trim(),path=base.slice("https://www.wizoo.co.jp".length);let query=null;
   for(const start of [base+"?",path+"?","index.cgi?","./index.cgi?","?"])if(href.startsWith(start)){query=href.slice(start.length);break}
   if(!query||query.length>1500||!/^[A-Za-z0-9_.~%=&+:\/\-]+$/.test(query)){detail.route="href";continue}
   const fields=Object.create(null);let valid=true;
   try{for(const pair of query.split("&")){const k=pair.split("=")[0],v=pair.slice(k.length+1);if(!/^[A-Za-z][A-Za-z0-9_]{0,19}$/.test(k)||Object.hasOwn(fields,k)||!pair.includes("=")||/^(PW|password|pin)$/i.test(k)){valid=false;break}fields[k]=decodeURIComponent(v.replace(/\+/g," "))}}catch{valid=false}
   if(!valid){detail.route="query";continue}
   if(fields.C!==chartNo||fields.S!==session){detail.route="session";continue}
   if(!/^\d{1,3}$/.test(fields.P||"")||["11","40"].includes(fields.P)){detail.route="action";continue}
   if(fields.A!==undefined&&fields.A!==h.menu||fields.D!==undefined&&fields.D!==h.doctor){detail.route="menu_doctor";continue}
   if(a.onclick||fields.P==="50"){
    detail.observedP50=fields.P==="50";detail.fields=Object.keys(fields).sort().join(",")==="A,AD,AT,C,D,P,S"?"exact":"different";
    if(!detail.observedP50||detail.fields!=="exact"||fields.A!==h.menu||fields.D!==h.doctor){detail.route="p50_fields";continue}
    detail.dateMatches=slotDateMatches(fields.AD,p.date);detail.timeMatches=slotTimeMatches(fields.AT,p.time);
    if(!detail.dateMatches||!detail.timeMatches){
     detail.route="date_time";
     // Real-site encodings may differ. Only the exact observed P50 route,
     // with bounded numeric date/time fields and a selected pet, may be
     // inspected server-side; the returned page must prove the slot.
     if(!allowOpaque||!/^[0-9/:. T-]{1,24}$/.test(fields.AD||"")||!/^[0-9/:. T-]{1,24}$/.test(fields.AT||""))continue;
     // Reject known-format mismatches rather than trying a different slot.
     if(!detail.dateMatches&&(/^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}$|^\d{8}$/.test(fields.AD)))continue;
     if(!detail.timeMatches&&(/^\d{1,2}[:-]\d{2}(?::00)?$|^\d{3,4}$|^\d{6}$/.test(fields.AT)))continue;
    }
   }
   detail.route="candidate";targets.push({url:base+"?"+query,p50:fields.P==="50"});
  }
 }
 if(targets.length!==1){if(targets.length>1)detail.route="ambiguous";return null}
 detail.observedP50=targets[0].p50;
 return targets[0].url;
}

// Only the pre-confirmation pet-selection screen is eligible. Require all
// identifying labels and the exact date/time/doctor/menu before extracting
// a unique control labelled with the selected pet. No guesses at action IDs,
// no executable script, no POST or final-confirmation control.
function verifiedStepHref(href,h,chartNo,session,previousAction){
 const base=h.url,path=base.slice("https://www.wizoo.co.jp".length);let query=null;
 for(const start of [base+"?",path+"?","index.cgi?","./index.cgi?","?"])if(String(href||"").startsWith(start)){query=href.slice(start.length);break}
 if(!query||query.length>1500||!/^[A-Za-z0-9_.~%=&+:\/\-]+$/.test(query))return null;
 const fields=Object.create(null);
 try{for(const pair of query.split("&")){const k=pair.split("=")[0],v=pair.slice(k.length+1);if(!/^[A-Za-z][A-Za-z0-9_]{0,19}$/.test(k)||Object.hasOwn(fields,k)||!pair.includes("=")||/^(PW|password|pin)$/i.test(k))return null;fields[k]=decodeURIComponent(v.replace(/\+/g," "))}}catch{return null}
 if(fields.C!==chartNo||fields.S!==session||!/^\d{1,3}$/.test(fields.P||"")||["11","40",previousAction].includes(fields.P))return null;
 if(fields.A!==undefined&&fields.A!==h.menu||fields.D!==undefined&&fields.D!==h.doctor)return null;
 return base+"?"+query;
}
function petPageMatches(html,p){
 if(typeof html!=="string"||html.length>2000000)return false;
 const clean=html.replace(/<!--[\s\S]*?-->/g,"").replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,"");
 const text=htmlToScheduleText(clean).normalize("NFKC"),compact=text.replace(/\s+/g,"");
 if(!/ペットを選択してください/.test(compact)||/来院理由を選択してください|予約を確定する|予約完了|予約が完了/.test(compact))return false;
 if(!/(?:\[予約項目\]|予約項目[:：]?)レギュラーチェック/.test(compact)||!/(?:\[担当医\]|担当医[:：]?)荻野直孝/.test(compact))return false;
 const dt=text.match(/(?:\[予約日時\]|予約日時\s*[:：]?)\s*(\d{4})[/-](\d{1,2})[/-](\d{1,2})\s+(\d{1,2}):(\d{2})/);
 if(!dt)return false;
 const k=dt[1]+"-"+dt[2].padStart(2,"0")+"-"+dt[3].padStart(2,"0"),time=dt[4].padStart(2,"0")+":"+dt[5];
 return k===p.date&&time===p.time;
}
export function findPetNavigation(html,selection,chartNo,session,slotUrl){
 const p=planHandoff(selection),h=hospitals[p.hospital];if(!p.pet||!petPageMatches(html,p))return null;
 const clean=html.replace(/<!--[\s\S]*?-->/g,"").replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,"");
 const prior=String(slotUrl).match(/[?&]P=(\d{1,3})(?:&|$)/)?.[1];if(!prior)return null;
 const isPet=s=>{const label=String(s||"").normalize("NFKC").replace(/\s+/g,"");return p.pet==="myaa"?["ミャー","みゃー"].includes(label):label==="こし"};
 const matches=[];
 // Ordinary links, and buttons with a single literal location assignment.
 // The latter is parsed as data only; no arbitrary JavaScript is run.
 const literal=s=>{const m=String(s||"").match(/^\s*(?:window\.)?location(?:\.href)?\s*=\s*(['"])([^'"]+)\1\s*;?\s*(?:return\s+false\s*;?)?$/);return m?m[2]:null};
 const push=href=>{const u=verifiedStepHref(href,h,chartNo,session,prior);if(u)matches.push(u)};
 for(const m of clean.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)){
  const a=attributes(m[1]);if(!isPet(htmlToScheduleText(m[2]))||a.download!==undefined||a.target&&a.target!=="_self")continue;
  if(a.onclick){const href=literal(a.onclick);if(href&&(!a.href||a.href==="#"))push(href)}else push(a.href);
 }
 for(const m of clean.matchAll(/<input\b([^>]*)>/gi)){const a=attributes(m[1]);if((a.type||"").toLowerCase()==="button"&&isPet(a.value))push(literal(a.onclick))}
 for(const m of clean.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button\s*>/gi)){const a=attributes(m[1]);if((a.type||"").toLowerCase()==="button"&&isPet(htmlToScheduleText(m[2])))push(literal(a.onclick))}
 // GET forms with a single explicit submit control and hidden fields only.
 // POST forms, extra editable fields, scripts, duplicate names and unknown
 // submit destinations are intentionally left to the official page.
 for(const m of clean.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form\s*>/gi)){
  const f=attributes(m[1]);if((f.method||"get").toLowerCase()!=="get"||f.onsubmit||f.target&&f.target!=="_self")continue;
  const base=h.url,path=base.slice("https://www.wizoo.co.jp".length),action=f.action||"";
  if(!["",base,path,"index.cgi","./index.cgi"].includes(action)||/<(?:select|textarea|fieldset)\b/i.test(m[2]))continue;
  const fields=Object.create(null),submits=[];let valid=true;
  const add=(name,value)=>{if(!/^[A-Za-z][A-Za-z0-9_]{0,19}$/.test(name||"")||Object.hasOwn(fields,name)||/^(PW|password|pin)$/i.test(name)){valid=false;return}fields[name]=value||""};
  for(const input of m[2].matchAll(/<input\b([^>]*)>/gi)){const a=attributes(input[1]),type=(a.type||"text").toLowerCase();if(a.onclick||a.formaction||a.formmethod||/\bdisabled\b/i.test(input[1])){valid=false;break}if(type==="hidden")add(a.name,a.value);else if(type==="submit")submits.push({a,label:a.value});else{valid=false;break}}
  for(const btn of m[2].matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button\s*>/gi)){const a=attributes(btn[1]);if((a.type||"submit").toLowerCase()!=="submit"||a.onclick||a.formaction||a.formmethod||/\bdisabled\b/i.test(btn[1])){valid=false;break}submits.push({a,label:htmlToScheduleText(btn[2])})}
  const chosen=submits.filter(b=>isPet(b.label));if(!valid||chosen.length!==1)continue;
  const a=chosen[0].a;if(a.name)add(a.name,a.value);if(valid)push(base+"?"+encode(fields));
 }
 return matches.length===1?matches[0]:null;
}
