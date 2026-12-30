// Read-only external search. Authentication goes through the existing session.me
// handler; external HTTP runs after that handler releases the record lock.
function reservationRequest_(d,e,body){
 const reply=(code,id=null,data)=>JSON.stringify({apiVersion:1,requestId:id,ok:code==="OK",code,...(data===undefined?{}:{data})});
 let r;try{r=JSON.parse(body)}catch{return reply("VALIDATION_ERROR")}
 if(!["reservation.search","reservation.openWeek"].includes(r?.action))return null;
 const handoff=r.action==="reservation.openWeek";
 const id=typeof r.requestId==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(r.requestId)?r.requestId:null;
 if(!id||r.apiVersion!==1||Object.keys(r).sort().join(",")!=="action,apiVersion,auth,payload,requestId"||typeof r.auth!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(r.auth))return reply("VALIDATION_ERROR",id);
 const p=d.properties;
 if(p.get("NYANZ_RESERVATION_ENABLE")!=="YES")return reply("RESERVATION_DISABLED",id);
 let auth;try{auth=JSON.parse(p03gServer_(d,{http:true}).handle(JSON.stringify({apiVersion:1,requestId:id,action:"session.me",auth:r.auth,payload:{}})))}catch{return reply("UNAUTHENTICATED",id)}
 if(auth?.ok!==true)return reply("UNAUTHENTICATED",id);
 let plan;try{if(!r.payload||!(handoff?["date,hospital,time","date,hospital,pet,time","adjacent,date,hospital,pet,time"]:["days,hospital,month,ng,ok,year"]).includes(Object.keys(r.payload).sort().join(",")))throw Error("INVALID_CRITERIA");plan=handoff?nyanzReservation_.planHandoff(r.payload):nyanzReservation_.planSearch(r.payload)}catch{return reply("INVALID_CRITERIA",id)}
 if(!handoff&&!plan.weeks.length)return reply("OK",id,{hospital:plan.hospital,year:plan.year,month:plan.month,requestedWeeks:0,checkedWeeks:[],failedWeeks:[],slots:[],complete:true});
 const chartNo=p.get("NYANZ_RESERVATION_CHART_"+plan.hospital.toUpperCase()),password=p.get("NYANZ_RESERVATION_PIN_"+plan.hospital.toUpperCase());
 if(!/^\d{6}$/.test(chartNo||"")||!/^\d{4}$/.test(password||""))return reply("CREDENTIALS_NOT_CONFIGURED",id);
 // Short lease across household users; no data lock held during external HTTP.
 const lock=LockService.getScriptLock(),cache=CacheService.getScriptCache(),key="nyanz-reservation-active-v1",lease=Utilities.getUuid();
 if(!lock.tryLock(1000))return reply("RESERVATION_BUSY",id);
 try{if(cache.get(key))return reply("RESERVATION_BUSY",id);cache.put(key,lease,120)}finally{lock.releaseLock()}
 try{
  const base=nyanzReservation_.hospitals[plan.hospital].url,cookies={};
  function request(url,method,body){
   if(url!==base&&!(method==="get"&&url.startsWith(base+"?")))throw Error("INVALID_URL");
   const headers={Accept:"text/html"};const cookie=Object.entries(cookies).map(([k,v])=>k+"="+v).join("; ");if(cookie)headers.Cookie=cookie;
   const opt={method,headers,followRedirects:false,muteHttpExceptions:true,validateHttpsCertificates:true};if(method==="post"){opt.contentType="application/x-www-form-urlencoded";opt.payload=body}
   const response=d.fetch(url,opt);if(response.getResponseCode()!==200)throw Error("HTTP");
   const h=response.getAllHeaders(),set=Object.entries(h).find(([k])=>k.toLowerCase()==="set-cookie")?.[1];
   for(const c of Array.isArray(set)?set:typeof set==="string"?[set]:[]){const m=String(c).match(/^([A-Za-z0-9_-]{1,100})=([^;\r\n]{0,1024})/);if(m)cookies[m[1]]=m[2]}
   const contentType=String(Object.entries(h).find(([k])=>k.toLowerCase()==="content-type")?.[1]||"");
   const charset=contentType.match(/charset\s*=\s*["']?([A-Za-z0-9_-]+)/i)?.[1];
   let text=response.getContentText(charset||"UTF-8");
   if(!charset){const meta=text.match(/charset\s*=\s*["']?([A-Za-z0-9_-]+)/i)?.[1];if(meta&&!/^utf-?8$/i.test(meta))text=response.getContentText(meta);else if(text.includes("\ufffd"))text=response.getContentText("Shift_JIS")}
   if(text.length>2000000)throw Error("RESPONSE_TOO_LARGE");return text;
  }
  const options={credentials:{chartNo,password},transport:{get:url=>request(url,"get"),post:(url,body)=>request(url,"post",body)}};
  const data=handoff?nyanzReservation_.prepareWeekHandoff(r.payload,options):nyanzReservation_.searchAvailability(plan,options);
  return reply("OK",id,data);
 }catch(e){return reply(["LOGIN_FAILED","CREDENTIALS_NOT_CONFIGURED","INVALID_CRITERIA","WEEK_CHECK_FAILED","SLOT_NO_LONGER_AVAILABLE","NO_ADJACENT_SLOT"].includes(e?.message)?e.message:"RESERVATION_FAILED",id)}
 finally{if(lock.tryLock(1000)){try{if(cache.get(key)===lease)cache.remove(key)}finally{lock.releaseLock()}}}
}
