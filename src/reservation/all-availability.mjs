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
 const attrs={};const re=/([A-Za-z_:][-A-Za-z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+))/g;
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
 const {hospital,date:key,time}=input||{};
 if(!Object.hasOwn(hospitals,hospital)||typeof key!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(key)||typeof time!=="string"||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))fail("INVALID_CRITERIA");
 const [y,m,d]=key.split("-").map(Number),dt=date(y,m,d);
 if(y<2000||y>2100||iso(dt)!==key)fail("INVALID_CRITERIA");
 return {hospital,date:key,time,week:iso(plus(dt,-dt.getUTCDay()))};
}
// Fresh session only for a user-selected, still-available slot.
// URL is returned only through the authenticated response, never stored
// or logged by the app. The hospital may reject it in another browser.
export async function prepareWeekHandoff(input,{credentials,transport}){
 const p=planHandoff(input),h=hospitals[p.hospital],chartNo=credentials?.chartNo,password=credentials?.password;
 if(typeof chartNo!=="string"||!/^\d{6}$/.test(chartNo)||typeof password!=="string"||!/^\d{4}$/.test(password))fail("CREDENTIALS_NOT_CONFIGURED");
 const session=await loginSession(h,{chartNo,password},transport);
 const url=weeklyUrl(p.hospital,p.week,chartNo,session);
 let slots;
 try{const html=await transport.get(url);slots=parseWeekText(htmlToScheduleText(html),p.week,[p.date])}catch{fail("WEEK_CHECK_FAILED")}
 if(!slots.some(x=>x.time===p.time))fail("SLOT_NO_LONGER_AVAILABLE");
 return {hospital:p.hospital,date:p.date,time:p.time,week:p.week,url,level:"week"};
}
